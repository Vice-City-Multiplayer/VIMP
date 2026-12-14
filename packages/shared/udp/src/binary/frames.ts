import { Malformed, Reader, Writer } from './bytes';
import { Bag, hasKeys, merge, readExtras, writeExtras } from './extras';
import { counterCode, tenthCode, tenthValue } from './quant';
import { BIT_INTRO, isComplete, Prepared, prepareState, readState, writePrepared } from './state';

export const MAGIC = 0xb2;
export const MAX_DATAGRAM = 1200;
export const BINARY_VERSION = 2;
export const T_ST = 0x01;
export const T_PING = 0x02;
export const T_PONG = 0x03;
export const T_CHAT_UP = 0x04;
export const T_CHAT_DOWN = 0x05;
export const T_SNAP = 0x10;
export const T_NAMES = 0x11;
export const T_ACK = 0x12;
export const T_ROSTER = 0x13;
export const F_EXT = 1;
export const F_DELTA = 2;
const HEADER_BYTES = 3;
const NAME_BYTES = 128;
const CHAT_BYTES = 512;
const ROSTER_NAME_BYTES = 128;

export interface NameEntry{
    idx: number;
    id: number;
    n: string;
}

export interface SnapSlot{
    idx: number;
    intro: { id: number; n: string } | null;
    prepared: Prepared;
}

export type ServerFrame =
    | { t: 'snap'; ack: number; pl: Bag[]; learned: NameEntry[] }
    | { t: 'names'; pl: NameEntry[] }
    | { t: 'ack'; ack: number }
    | Bag;

export const isBinary = (packet: Uint8Array) => packet.length >= HEADER_BYTES && packet[0] === MAGIC;

const start = (type: number) => {
    const writer = new Writer();
    writer.u8(MAGIC);
    writer.u8(type);
    writer.u8(0);
    return writer;
};

const finish = (writer: Writer, flags: number, extras: Bag | null): Buffer | null => {
    let all = flags;
    if(extras !== null && hasKeys(extras)){
        writeExtras(writer, extras);
        all |= F_EXT;
    }
    writer.patch(2, all);
    return writer.length > MAX_DATAGRAM ? null : Buffer.from(writer.bytes());
};

const restOf = (message: Bag, known: string[]): Bag => {
    const extras: Bag = {};
    for(const key of Object.keys(message)) if(!known.includes(key) && message[key] !== undefined) extras[key] = message[key];
    return extras;
};

const guarded = <T>(work: () => T): T | null => {
    try{
        return work();
    }catch(error){
        if(error instanceof Malformed) return null;
        throw error;
    }
};

const open = (packet: Uint8Array, allow: number[]) => {
    if(!isBinary(packet)) throw new Malformed('not binary');
    const type = packet[1] as number;
    const flags = packet[2] as number;
    if(!allow.includes(type) || (flags & ~(F_EXT | F_DELTA)) !== 0) throw new Malformed('header');
    return { type, flags, reader: new Reader(packet, HEADER_BYTES) };
};

const close = (reader: Reader, flags: number, into: Bag) => {
    if(flags & F_EXT) merge(into, readExtras(reader));
    if(reader.left !== 0) throw new Malformed('trailing bytes');
    return into;
};

export const writeState = (seq: number, state: Bag, baseSeq: number | null, base: Bag | null, extras: Bag = {}): Buffer | null => guarded(() => {
    if(counterCode(seq) === null) return null;
    const delta = baseSeq !== null && base !== null && baseSeq !== seq;
    const prepared = prepareState(state, delta ? base : null);
    if(prepared === null) return null;
    const writer = start(T_ST);
    writer.small(seq);
    if(delta) writer.small((seq - (baseSeq as number)) >>> 0);
    writePrepared(writer, prepared, delta);
    return finish(writer, delta ? F_DELTA : 0, extras);
});

export const writeClientMessage = (message: Bag): Buffer | null => guarded(() => {
    if(message.t === 'ping'){
        if(!Number.isSafeInteger(message.c) || (message.c as number) < 0) return null;
        const writer = start(T_PING);
        writer.small(message.c as number);
        return finish(writer, 0, restOf(message, ['t', 'c']));
    }
    if(message.t === 'chat' && typeof message.text === 'string'){
        const writer = start(T_CHAT_UP);
        writer.text(message.text);
        return finish(writer, 0, restOf(message, ['t', 'text']));
    }
    return null;
});

export const readClientFrame = (packet: Uint8Array, lookup: (seq: number) => Bag | undefined): Bag | null => guarded(() => {
    const { type, flags, reader } = open(packet, [T_ST, T_PING, T_CHAT_UP]);
    if(type === T_PING) return close(reader, flags, { t: 'ping', c: reader.small() });
    if(type === T_CHAT_UP) return close(reader, flags, { t: 'chat', text: reader.text(CHAT_BYTES) });
    const s = reader.u32();
    let base: Bag | null = null;
    if(flags & F_DELTA){
        const back = reader.u32();
        base = back === 0 ? null : lookup((s - back) >>> 0) ?? null;
        if(base === null) throw new Malformed('unknown base');
    }
    const st = readState(reader, base);
    if(!isComplete(st)) throw new Malformed('incomplete state');
    return close(reader, flags & ~F_DELTA, { t: 'st', s, st });
});

export const writeServerMessage = (message: Bag): Buffer | null => guarded(() => {
    if(message.t === 'pong'){
        if(!Number.isSafeInteger(message.c) || (message.c as number) < 0) return null;
        const writer = start(T_PONG);
        writer.small(message.c as number);
        return finish(writer, 0, restOf(message, ['t', 'c']));
    }
    if(message.t === 'chat' && typeof message.text === 'string' && typeof message.name === 'string' && counterCode(message.id) !== null){
        const writer = start(T_CHAT_DOWN);
        writer.small(message.id as number);
        writer.text(message.name);
        writer.text(message.text);
        return finish(writer, 0, restOf(message, ['t', 'id', 'name', 'text']));
    }
    if(message.t === 'roster') return writeRoster(message);
    return null;
});

const writeRoster = (message: Bag): Buffer | null => {
    const entries = message.pl;
    if(!Array.isArray(entries)) return null;
    const head = ['g', 'ms', 'n', 'o'].map((key) => counterCode(message[key]));
    if(head.includes(null)) return null;
    const writer = start(T_ROSTER);
    for(const value of head) writer.small(value as number);
    writer.small(entries.length);
    for(const entry of entries){
        if(!Array.isArray(entry) || entry.length !== 5 || counterCode(entry[0]) === null || typeof entry[1] !== 'string') return null;
        const tenths = [2, 3, 4].map((at) => tenthCode(entry[at]));
        if(tenths.includes(null)) return null;
        writer.small(entry[0]);
        writer.text(entry[1]);
        for(const tenth of tenths) writer.zigzag(tenth as number);
    }
    return finish(writer, 0, restOf(message, ['t', 'g', 'ms', 'n', 'o', 'pl']));
};

export const slotSize = (slot: SnapSlot) => {
    const probe = new Writer();
    probe.small(slot.idx);
    probe.small(slot.prepared.mask | (slot.intro === null ? 0 : BIT_INTRO));
    if(slot.intro){
        probe.small(slot.intro.id);
        probe.text(slot.intro.n);
    }
    return probe.length + slot.prepared.body.length;
};

export const writeSnap = (ack: number, slots: SnapSlot[], extras: Bag = {}): Buffer | null => guarded(() => {
    const writer = start(T_SNAP);
    writer.small(ack);
    writer.small(slots.length);
    for(const slot of slots){
        writer.small(slot.idx);
        writer.small(slot.prepared.mask | (slot.intro === null ? 0 : BIT_INTRO));
        if(slot.intro){
            writer.small(slot.intro.id);
            writer.text(slot.intro.n);
        }
        writer.raw(slot.prepared.body);
    }
    return finish(writer, 0, extras);
});

export const writeNames = (entries: NameEntry[]): Buffer | null => guarded(() => {
    const writer = start(T_NAMES);
    writer.small(entries.length);
    for(const entry of entries){
        writer.small(entry.idx);
        writer.small(entry.id);
        writer.text(entry.n);
    }
    return finish(writer, 0, null);
});

export const nameSize = (entry: NameEntry) => {
    const probe = new Writer();
    probe.small(entry.idx);
    probe.small(entry.id);
    probe.text(entry.n);
    return probe.length;
};

export const writeAck = (ack: number): Buffer | null => guarded(() => {
    const writer = start(T_ACK);
    writer.small(ack);
    return finish(writer, 0, null);
});

const readSnap = (reader: Reader, flags: number, resolve: (idx: number) => { id: number; n: string } | undefined): ServerFrame => {
    const ack = reader.u32();
    const count = reader.small();
    if(count > reader.left) throw new Malformed('count');
    const pl: Bag[] = [];
    const learned: NameEntry[] = [];
    for(let at = 0; at < count; at++){
        const idx = reader.small();
        let intro: { id: number; n: string } | undefined;
        const state = readState(reader, null, (inner) => {
            intro = { id: inner.u32(), n: inner.text(NAME_BYTES) };
        });
        if(intro) learned.push({ idx, id: intro.id, n: intro.n });
        const who = intro ?? resolve(idx);
        if(who) pl.push({ id: who.id, n: who.n, ...state });
    }
    const out: ServerFrame = { t: 'snap', ack, pl, learned };
    return close(reader, flags, out) as ServerFrame;
};

export const readServerFrame = (packet: Uint8Array, resolve: (idx: number) => { id: number; n: string } | undefined): ServerFrame | null => guarded(() => {
    const { type, flags, reader } = open(packet, [T_SNAP, T_NAMES, T_ACK, T_PONG, T_CHAT_DOWN, T_ROSTER]);
    switch(type){
        case T_SNAP:
            return readSnap(reader, flags, resolve);
        case T_NAMES: {
            const count = reader.small();
            if(count > reader.left) throw new Malformed('count');
            const pl: NameEntry[] = [];
            for(let at = 0; at < count; at++) pl.push({ idx: reader.small(), id: reader.u32(), n: reader.text(NAME_BYTES) });
            return close(reader, flags, { t: 'names', pl }) as ServerFrame;
        }
        case T_ACK:
            return close(reader, flags, { t: 'ack', ack: reader.u32() }) as ServerFrame;
        case T_PONG:
            return close(reader, flags, { t: 'pong', c: reader.small() });
        case T_CHAT_DOWN:
            return close(reader, flags, { t: 'chat', id: reader.u32(), name: reader.text(NAME_BYTES), text: reader.text(CHAT_BYTES) });
        default: {
            const g = reader.u32();
            const ms = reader.u32();
            const n = reader.u32();
            const o = reader.u32();
            const count = reader.small();
            if(count > reader.left) throw new Malformed('count');
            const pl: unknown[] = [];
            for(let at = 0; at < count; at++){
                const id = reader.u32();
                const name = reader.text(ROSTER_NAME_BYTES);
                pl.push([id, name, tenthValue(reader.zigzag()), tenthValue(reader.zigzag()), tenthValue(reader.zigzag())]);
            }
            return close(reader, flags, { t: 'roster', g, ms, n, o, pl });
        }
    }
});

