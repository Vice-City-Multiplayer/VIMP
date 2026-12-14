import { Bag } from '../extras';
import { NameEntry, readClientFrame, readServerFrame, SnapSlot, writeClientMessage, writeNames, writeServerMessage, writeAck, writeSnap, writeState } from '../frames';
import { prepareState } from '../state';

export interface Vector{
    name: string;
    kind: 'st' | 'client' | 'server' | 'snap' | 'names' | 'ack';
    context: Bag;
    message: Bag;
    hex?: string;
}

const base = { p: [100.5, -200.25, 30.015625], h: 90, m: '1f2e3d4c', a: 'run', sp: 4.25, hp: 100, ar: 50.5, w: '7e2c6a0f' };
const car = { m: 'a1b2c3', p: [10, 20, 30.5], r: [0, 0, 180], o: 3, s: 0 };

export const CASES: Vector[] = [
    { name: 'st minimal', kind: 'st', context: {}, message: { t: 'st', s: 1, st: { p: [0, 0, 0], h: 0, m: '0' } } },
    { name: 'st full', kind: 'st', context: {}, message: { t: 'st', s: 70000, st: { ...base, dead: true, fire: true, aim: [101, -200, 31.5] } } },
    { name: 'st negative origin', kind: 'st', context: {}, message: { t: 'st', s: 2, st: { p: [-99999.5, 99999.984375, -0.015625], h: 359.9945068359375, m: 'ffffffffffffffff' } } },
    { name: 'st in vehicle', kind: 'st', context: {}, message: { t: 'st', s: 3, st: { p: [10, 20, 30.5], h: 180, m: '1f2e3d4c', veh: car } } },
    { name: 'st vehicle null', kind: 'st', context: {}, message: { t: 'st', s: 4, st: { p: [1, 2, 3], h: 11.25, m: '5', veh: null } } },
    { name: 'st with extras', kind: 'st', context: {}, message: { t: 'st', s: 5, st: { p: [1, 2, 3], h: 11.25, m: 'AB', sp: 40, dead: false, ped: { x: 1, tags: ['a'] }, veh: { m: 'a', p: [0, 0, 0], r: [0, 0, 0], extra: 1 } }, note: 'top' } },
    { name: 'st delta moving', kind: 'st', context: { base: { seq: 6, st: base } }, message: { t: 'st', s: 8, st: { ...base, p: [100.75, -200, 30.015625], h: 91.0546875, sp: 5 } } },
    { name: 'st delta still', kind: 'st', context: { base: { seq: 9, st: base } }, message: { t: 'st', s: 10, st: { ...base } } },
    { name: 'st delta changes', kind: 'st', context: { base: { seq: 11, st: base } }, message: { t: 'st', s: 13, st: { p: [100.5, -200.25, 30.015625], h: 90, m: '1f2e3d4c', hp: 90, fire: true } } },
    { name: 'st delta vehicle', kind: 'st', context: { base: { seq: 14, st: { p: [10, 20, 30.5], h: 180, m: '1f2e3d4c', veh: car } } }, message: { t: 'st', s: 15, st: { p: [10, 21, 30.5], h: 180, m: '1f2e3d4c', veh: { ...car, p: [10.25, 21, 30.5], r: [45, 90, 225] } } } },
    { name: 'ping', kind: 'client', context: {}, message: { t: 'ping', c: 123456789 } },
    { name: 'chat up', kind: 'client', context: {}, message: { t: 'chat', text: 'hello world' } },
    { name: 'pong', kind: 'server', context: {}, message: { t: 'pong', c: 4294967296 } },
    { name: 'chat down', kind: 'server', context: {}, message: { t: 'chat', id: 7, name: 'Ana', text: 'héllo' } },
    { name: 'roster', kind: 'server', context: {}, message: { t: 'roster', g: 3, ms: 2000, n: 2, o: 0, pl: [[1, 'Ana', 10.5, -20.1, 3], [2, 'Bo', -99999.9, 0, 12.3]] } },
    {
        name: 'snap with intros',
        kind: 'snap',
        context: { ack: 70000, slots: [{ idx: 1, intro: true }, { idx: 2, intro: true }], table: [] },
        message: { t: 'snap', pl: [{ id: 5, n: 'Ana', ...base }, { id: 9, n: 'Bo', p: [1, 2, 3], h: 45, m: '7', veh: car }] }
    },
    {
        name: 'snap known players',
        kind: 'snap',
        context: { ack: 0, slots: [{ idx: 2, intro: false }, { idx: 300, intro: false }], table: [{ idx: 2, id: 9, n: 'Bo' }, { idx: 300, id: 11, n: 'Cy' }] },
        message: { t: 'snap', pl: [{ id: 9, n: 'Bo', p: [1, 2.5, 3], h: 45, m: '7', dead: true }, { id: 11, n: 'Cy', p: [5, 6, 7], h: 0, m: '1', a: 'idle', sp: 0 }] }
    },
    { name: 'names', kind: 'names', context: {}, message: { t: 'names', pl: [{ idx: 1, id: 5, n: 'Ana' }, { idx: 2, id: 9, n: 'Bo' }] } },
    { name: 'ack', kind: 'ack', context: {}, message: { t: 'ack', ack: 123 } }
];

const slotsOf = (vector: Vector): SnapSlot[] => {
    const slots = vector.context.slots as Array<{ idx: number; intro: boolean }>;
    return (vector.message.pl as Bag[]).map((player, at) => {
        const { id, n, ...state } = player;
        return { idx: slots[at]!.idx, intro: slots[at]!.intro ? { id: id as number, n: n as string } : null, prepared: prepareState(state, null)! };
    });
};

export const encodeVector = (vector: Vector): Buffer | null => {
    const message = vector.message;
    switch(vector.kind){
        case 'st': {
            const rest = Object.fromEntries(Object.entries(message).filter(([key]) => !['t', 's', 'st'].includes(key)));
            const given = vector.context.base as { seq: number; st: Bag } | undefined;
            return writeState(message.s as number, message.st as Bag, given?.seq ?? null, given?.st ?? null, rest);
        }
        case 'client':
            return writeClientMessage(message);
        case 'server':
            return writeServerMessage(message);
        case 'snap':
            return writeSnap(vector.context.ack as number, slotsOf(vector));
        case 'names':
            return writeNames(message.pl as NameEntry[]);
        default:
            return writeAck(message.ack as number);
    }
};

export const decodeVector = (vector: Vector, packet: Buffer): Bag | null => {
    switch(vector.kind){
        case 'st':
        case 'client': {
            const given = vector.context.base as { seq: number; st: Bag } | undefined;
            return readClientFrame(packet, (seq) => (given && given.seq === seq ? given.st : undefined));
        }
        case 'snap': {
            const table = new Map((vector.context.table as NameEntry[]).map((entry) => [entry.idx, entry]));
            const frame = readServerFrame(packet, (idx) => table.get(idx)) as Bag | null;
            return frame && { t: frame.t, pl: frame.pl, ack: frame.ack };
        }
        default:
            return readServerFrame(packet, () => undefined);
    }
};

export const expectedDecode = (vector: Vector): Bag => (vector.kind === 'snap' ? { ...vector.message, ack: vector.context.ack } : vector.message);
