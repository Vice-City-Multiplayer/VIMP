import { describe, expect, it } from 'vitest';
import { ClientCodec } from '../client';
import { MAGIC, readClientFrame, readServerFrame } from '../frames';
import { PeerCodec } from '../peer';
import { CASES, encodeVector } from './vectorCases';

let seed = 12345;
const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
};

const garbage = (length: number) => {
    const bytes = Buffer.alloc(length);
    for(let at = 0; at < length; at++) bytes[at] = Math.floor(random() * 256);
    if(length > 0 && random() < 0.8) bytes[0] = MAGIC;
    if(length > 1 && random() < 0.8) bytes[1] = [1, 2, 3, 4, 5, 0x10, 0x11, 0x12, 0x13][Math.floor(random() * 9)]!;
    if(length > 2 && random() < 0.7) bytes[2] = Math.floor(random() * 4);
    return bytes;
};

const feed = (packet: Buffer) => {
    expect(() => readClientFrame(packet, () => undefined)).not.toThrow();
    expect(() => readServerFrame(packet, () => ({ id: 1, n: 'x' }))).not.toThrow();
    expect(() => new PeerCodec().read(packet)).not.toThrow();
    expect(() => new ClientCodec().read(packet)).not.toThrow();
};

describe('hostile input', () => {
    it('never throws on random garbage', () => {
        for(let round = 0; round < 4000; round++) feed(garbage(Math.floor(random() * 80)));
    });

    it('never throws on truncated or bit-flipped valid frames', () => {
        for(const vector of CASES){
            const good = encodeVector(vector)!;
            for(let cut = 0; cut < good.length; cut++) feed(good.subarray(0, cut));
            for(let round = 0; round < 60; round++){
                const copy = Buffer.from(good);
                copy[Math.floor(random() * copy.length)] ^= 1 << Math.floor(random() * 8);
                feed(copy);
            }
        }
    });

    it('rejects truncations of every case', () => {
        for(const vector of CASES){
            if(vector.context.base) continue;
            const good = encodeVector(vector)!;
            for(let cut = 3; cut < good.length; cut++){
                const part = good.subarray(0, cut);
                const read = vector.kind === 'st' || vector.kind === 'client' ? readClientFrame(part, () => undefined) : readServerFrame(part, () => ({ id: 1, n: 'x' }));
                expect(read).toBeNull();
            }
        }
    });

    it('rejects absurd counts without allocating', () => {
        const huge = Buffer.from([MAGIC, 0x10, 0, 0, 0xff, 0xff, 0xff, 0xff, 0x0f]);
        expect(readServerFrame(huge, () => undefined)).toBeNull();
        const names = Buffer.from([MAGIC, 0x11, 0, 0xff, 0xff, 0xff, 0x7f]);
        expect(readServerFrame(names, () => undefined)).toBeNull();
        const roster = Buffer.from([MAGIC, 0x13, 0, 1, 1, 1, 1, 0xff, 0xff, 0x7f]);
        expect(readServerFrame(roster, () => undefined)).toBeNull();
    });

    it('rejects varints that overflow', () => {
        const overflow = Buffer.from([MAGIC, 0x01, 0, 0xff, 0xff, 0xff, 0xff, 0xff, 0x01]);
        expect(readClientFrame(overflow, () => undefined)).toBeNull();
        const long = Buffer.from([MAGIC, 0x02, 0, ...Array.from({ length: 12 }, () => 0x80), 0x01]);
        expect(readClientFrame(long, () => undefined)).toBeNull();
    });

    it('does not let extras poison the prototype', () => {
        const frame = encodeVector({ name: 'x', kind: 'client', context: {}, message: { t: 'chat', text: 'hi' } })!;
        const body = Buffer.from('{"__proto__":{"polluted":true},"x":1}');
        const evil = Buffer.concat([frame.subarray(0, 2), Buffer.from([1]), frame.subarray(3), Buffer.from([body.length]), body]);
        const read = readClientFrame(evil, () => undefined);
        expect(read).toEqual({ t: 'chat', text: 'hi', x: 1 });
        expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    });

    it('rejects binary frames whose JSON extras are not an object', () => {
        const frame = encodeVector({ name: 'x', kind: 'client', context: {}, message: { t: 'chat', text: 'hi' } })!;
        const evil = Buffer.concat([frame.subarray(0, 2), Buffer.from([1]), frame.subarray(3), Buffer.from([2, 0x5b, 0x5d])]);
        expect(readClientFrame(evil, () => undefined)).toBeNull();
    });
});
