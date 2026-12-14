import { Malformed, Reader, Writer } from './bytes';
import { Bag, hasKeys, isBag, merge, readExtras, sameCode, writeExtras } from './extras';
import { angleCode, angleValue, counterCode, hexCode, hexValue, positionCode, positionValue, seatCode, seatValue, vectorCode } from './quant';

const O = 1;
const S = 2;
const EXT = 4;
const SAME_MODEL = 8;
const DELTA_POSITION = 16;
const NULL = 32;
const KNOWN = ['m', 'p', 'r', 'o', 's'];

export interface VehicleCode{
    isNull: boolean;
    m: bigint;
    p: number[];
    r: number[];
    o?: number;
    s?: number;
    extra: Bag;
}

const NULL_CODE: VehicleCode = { isNull: true, m: 0n, p: [], r: [], extra: {} };

export const vehicleCode = (value: unknown): VehicleCode | null => {
    if(value === null) return NULL_CODE;
    if(!isBag(value)) return null;
    const m = hexCode(value.m);
    const p = vectorCode(value.p, positionCode);
    const r = vectorCode(value.r, angleCode);
    if(m === null || p === null || r === null) return null;
    const code: VehicleCode = { isNull: false, m, p, r, extra: {} };
    for(const key of ['o', 's']){
        if(value[key] === undefined) continue;
        const each = key === 'o' ? counterCode(value[key]) : seatCode(value[key]);
        if(each === null) return null;
        code[key as 'o' | 's'] = each;
    }
    for(const key of Object.keys(value)) if(!KNOWN.includes(key)) code.extra[key] = value[key];
    return code;
};

export const sameVehicle = (a: VehicleCode, b: VehicleCode) => sameCode(a, b);

export const writeVehicle = (writer: Writer, code: VehicleCode, base: VehicleCode | null) => {
    if(code.isNull) return writer.small(NULL);
    const live = base !== null && !base.isNull ? base : null;
    const sameModel = live !== null && live.m === code.m;
    const delta = live !== null && live.p.length === 3;
    let mask = (code.o === undefined ? 0 : O) | (code.s === undefined ? 0 : S) | (hasKeys(code.extra) ? EXT : 0);
    if(sameModel) mask |= SAME_MODEL;
    if(delta) mask |= DELTA_POSITION;
    writer.small(mask);
    if(!sameModel) writer.varint(code.m);
    code.p.forEach((each, at) => (delta ? writer.zigzag(each - (live as VehicleCode).p[at]!) : writer.i24(each)));
    for(const each of code.r) writer.u16(each);
    if(code.o !== undefined) writer.small(code.o);
    if(code.s !== undefined) writer.small(code.s);
    if(mask & EXT) writeExtras(writer, code.extra);
};

export const readVehicle = (reader: Reader, base: VehicleCode | null): VehicleCode => {
    const mask = reader.small();
    if(mask === NULL) return NULL_CODE;
    if(mask > 0x1f) throw new Malformed('vehicle mask');
    const live = base !== null && !base.isNull ? base : null;
    if(((mask & SAME_MODEL) !== 0 || (mask & DELTA_POSITION) !== 0) && live === null) throw new Malformed('vehicle without base');
    const m = (mask & SAME_MODEL) !== 0 ? (live as VehicleCode).m : reader.big();
    const p = [0, 1, 2].map((at) => ((mask & DELTA_POSITION) !== 0 ? (live as VehicleCode).p[at]! + reader.zigzag() : reader.i24()));
    const r = [reader.u16(), reader.u16(), reader.u16()];
    const code: VehicleCode = { isNull: false, m, p, r, extra: {} };
    if(mask & O) code.o = reader.u32();
    if(mask & S) code.s = reader.small();
    if(mask & EXT) code.extra = readExtras(reader);
    if(code.s !== undefined && code.s > 16) throw new Malformed('seat');
    return code;
};

export const vehicleValue = (code: VehicleCode): Bag | null => {
    if(code.isNull) return null;
    const out: Bag = { m: hexValue(code.m), p: code.p.map(positionValue), r: code.r.map(angleValue) };
    if(code.o !== undefined) out.o = code.o;
    if(code.s !== undefined) out.s = seatValue(code.s);
    return merge(out, code.extra);
};
