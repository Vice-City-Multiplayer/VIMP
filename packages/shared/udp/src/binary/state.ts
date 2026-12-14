import { Malformed, Reader, Writer } from './bytes';
import { Bag, hasKeys, isBag, merge, readExtras, sameCode, writeExtras } from './extras';
import { ACTIONS, actionCode, angleCode, angleValue, healthCode, healthValue, hexCode, hexValue, positionCode, positionValue, speedCode, speedValue, vectorCode } from './quant';
import { readVehicle, sameVehicle, vehicleCode, VehicleCode, vehicleValue, writeVehicle } from './vehicle';

export const BIT_P = 1 << 0;
export const BIT_H = 1 << 1;
export const BIT_M = 1 << 2;
export const BIT_VEH = 1 << 3;
export const BIT_A = 1 << 4;
export const BIT_SP = 1 << 5;
export const BIT_HP = 1 << 6;
export const BIT_AR = 1 << 7;
export const BIT_W = 1 << 8;
export const BIT_DEAD = 1 << 9;
export const BIT_AIM = 1 << 10;
export const BIT_FIRE = 1 << 11;
export const BIT_EXT = 1 << 12;
export const BIT_INTRO = 1 << 13;
const FIELD_BITS = BIT_FIRE | BIT_DEAD | BIT_AIM | BIT_W | BIT_AR | BIT_HP | BIT_SP | BIT_A | BIT_VEH | BIT_M | BIT_H | BIT_P;
const ANGLE_STEPS = 65536;
const HALF_TURN = 32768;

type Code = number | bigint | boolean | number[] | VehicleCode;

interface Field{
    bit: number;
    key: string;
    code(value: unknown): Code | null;
    write(writer: Writer, code: Code, base: Code | null): void;
    read(reader: Reader, base: Code | null): Code;
    value(code: Code): unknown;
    same(a: Code, b: Code): boolean;
}

const plain = (bit: number, key: string, code: (value: unknown) => Code | null, write: (writer: Writer, code: Code) => void, read: (reader: Reader) => Code, value: (code: Code) => unknown): Field => ({
    bit,
    key,
    code,
    write: (writer, each) => write(writer, each),
    read: (reader) => read(reader),
    value,
    same: sameCode
});

const flag = (bit: number, key: string): Field => plain(bit, key, (value) => (value === true ? true : null), () => undefined, () => true, () => true);

const failAction = (): never => {
    throw new Malformed('action');
};

const wrapped = (diff: number) => ((((diff + HALF_TURN) % ANGLE_STEPS) + ANGLE_STEPS) % ANGLE_STEPS) - HALF_TURN;

const FIELDS: Field[] = [
    {
        bit: BIT_P,
        key: 'p',
        code: (value) => vectorCode(value, positionCode),
        write: (writer, code, base) => (code as number[]).forEach((each, at) => (base === null ? writer.i24(each) : writer.zigzag(each - (base as number[])[at]!))),
        read: (reader, base) => [0, 1, 2].map((at) => (base === null ? reader.i24() : (base as number[])[at]! + reader.zigzag())),
        value: (code) => (code as number[]).map(positionValue),
        same: sameCode
    },
    {
        bit: BIT_H,
        key: 'h',
        code: angleCode,
        write: (writer, code, base) => (base === null ? writer.u16(code as number) : writer.zigzag(wrapped((code as number) - (base as number)))),
        read: (reader, base) => (base === null ? reader.u16() : (((base as number) + reader.zigzag()) % ANGLE_STEPS + ANGLE_STEPS) % ANGLE_STEPS),
        value: (code) => angleValue(code as number),
        same: sameCode
    },
    plain(BIT_M, 'm', hexCode, (writer, code) => writer.varint(code as bigint), (reader) => reader.big(), (code) => hexValue(code as bigint)),
    {
        bit: BIT_VEH,
        key: 'veh',
        code: vehicleCode,
        write: (writer, code, base) => writeVehicle(writer, code as VehicleCode, base as VehicleCode | null),
        read: (reader, base) => readVehicle(reader, base as VehicleCode | null),
        value: (code) => vehicleValue(code as VehicleCode),
        same: (a, b) => sameVehicle(a as VehicleCode, b as VehicleCode) && !hasKeys((a as VehicleCode).extra)
    },
    plain(BIT_A, 'a', actionCode, (writer, code) => writer.u8(code as number), (reader) => reader.u8(), (code) => ACTIONS[code as number] ?? failAction()),
    plain(BIT_SP, 'sp', speedCode, (writer, code) => writer.u8(code as number), (reader) => reader.u8(), (code) => speedValue(code as number)),
    plain(BIT_HP, 'hp', healthCode, (writer, code) => writer.small(code as number), (reader) => reader.small(), (code) => healthValue(code as number)),
    plain(BIT_AR, 'ar', healthCode, (writer, code) => writer.small(code as number), (reader) => reader.small(), (code) => healthValue(code as number)),
    plain(BIT_W, 'w', hexCode, (writer, code) => writer.varint(code as bigint), (reader) => reader.big(), (code) => hexValue(code as bigint)),
    flag(BIT_DEAD, 'dead'),
    plain(BIT_AIM, 'aim', (value) => vectorCode(value, positionCode), (writer, code) => (code as number[]).forEach((each) => writer.i24(each)), (reader) => [reader.i24(), reader.i24(), reader.i24()], (code) => (code as number[]).map(positionValue)),
    flag(BIT_FIRE, 'fire')
];

const KNOWN_KEYS = new Set(FIELDS.map((field) => field.key));

export interface Prepared{
    mask: number;
    same: number;
    body: Uint8Array;
}

export const prepareState = (state: Bag, base: Bag | null): Prepared | null => {
    const extras: Bag = {};
    for(const key of Object.keys(state)) if(!KNOWN_KEYS.has(key) && state[key] !== undefined) extras[key] = state[key];
    const body = new Writer();
    let mask = 0;
    let same = 0;
    for(const field of FIELDS){
        const value = state[field.key];
        if(value === undefined) continue;
        const code = field.code(value);
        if(code === null){
            extras[field.key] = value;
            continue;
        }
        const baseCode = base === null || base[field.key] === undefined ? null : field.code(base[field.key]);
        mask |= field.bit;
        if(baseCode !== null && field.same(code, baseCode)){
            same |= field.bit;
            continue;
        }
        field.write(body, code, baseCode);
    }
    if(hasKeys(extras)){
        mask |= BIT_EXT;
        writeExtras(body, extras);
    }
    return { mask, same, body: body.bytes().slice() };
};

const baseFor = (field: Field, base: Bag | null): Code | null => (base === null || base[field.key] === undefined ? null : field.code(base[field.key]));

export const readState = (reader: Reader, base: Bag | null, intro?: (reader: Reader) => void): Bag => {
    const mask = reader.small();
    if(mask >= BIT_INTRO * 2 || ((mask & BIT_INTRO) !== 0 && !intro)) throw new Malformed('state mask');
    if((mask & BIT_INTRO) !== 0) intro?.(reader);
    const same = base === null ? 0 : reader.small();
    if((same & ~mask & FIELD_BITS) !== 0 || (same & (BIT_EXT | BIT_INTRO)) !== 0) throw new Malformed('same mask');
    const out: Bag = {};
    for(const field of FIELDS){
        if((mask & field.bit) === 0) continue;
        const baseCode = baseFor(field, base);
        if((same & field.bit) !== 0){
            if(baseCode === null) throw new Malformed('same without base');
            out[field.key] = field.value(baseCode);
        }else{
            out[field.key] = field.value(field.read(reader, baseCode));
        }
    }
    if(mask & BIT_EXT) merge(out, readExtras(reader));
    return out;
};

export const writePrepared = (writer: Writer, prepared: Prepared, delta: boolean, extraMask = 0) => {
    writer.small(prepared.mask | extraMask);
    if(delta) writer.small(prepared.same);
    writer.raw(prepared.body);
};

export const isComplete = (state: Bag) => Array.isArray(state.p) && typeof state.h === 'number' && typeof state.m === 'string' && isBag(state);
