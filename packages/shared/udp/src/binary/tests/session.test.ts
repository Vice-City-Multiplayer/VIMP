import { describe, expect, it } from 'vitest';
import { ClientCodec } from '../client';
import { Bag } from '../extras';
import { MAX_DATAGRAM } from '../frames';
import { PeerCodec } from '../peer';
import { prepareState } from '../state';

const stateAt = (step: number, extra: Bag = {}): Bag => ({ p: [100 + step * 0.25, -50, 20], h: 90, m: '1f2e3d4c', a: 'run', sp: 4.25, hp: 100, ...extra });

const source = (id: number, name: string, state: Bag) => ({ id, name, prepared: prepareState(state, null)! });

describe('st stream', () => {
    it('falls back to full states until the server acks, then sends deltas', () => {
        const client = new ClientCodec();
        const peer = new PeerCodec();
        const sizes: number[] = [];
        for(let seq = 1; seq <= 12; seq++){
            const message = { t: 'st', s: seq, st: stateAt(seq) };
            const frame = client.write(message)!;
            sizes.push(frame.length);
            expect(peer.read(frame)).toEqual(message);
            if(seq === 4) for(const packet of peer.snaps([source(2, 'Bo', stateAt(0))], 0)) client.read(packet);
        }
        expect(sizes[0]).toBeGreaterThan(sizes[11]!);
        expect(client.baseSeq).toBe(4);
        expect(sizes[11]).toBeLessThan(16);
    });

    it('recovers when a delta references a state the server never saw', () => {
        const client = new ClientCodec();
        const peer = new PeerCodec();
        peer.read(client.write({ t: 'st', s: 1, st: stateAt(1) })!);
        const lost = client.write({ t: 'st', s: 2, st: stateAt(2) })!;
        client.read(peer.ackFrame()!);
        expect(lost.length).toBeGreaterThan(0);
        const delta = client.write({ t: 'st', s: 3, st: stateAt(3) })!;
        expect(peer.read(delta)).toEqual({ t: 'st', s: 3, st: stateAt(3) });
        const fresh = new PeerCodec();
        expect(fresh.read(delta)).toBeNull();
        const full = new ClientCodec().write({ t: 'st', s: 4, st: stateAt(4) })!;
        expect(fresh.read(full)).toEqual({ t: 'st', s: 4, st: stateAt(4) });
    });

    it('wraps sequences at 2^32', () => {
        const client = new ClientCodec();
        const peer = new PeerCodec();
        for(const seq of [0xfffffffe, 0xffffffff, 0, 1]){
            const message = { t: 'st', s: seq, st: stateAt(1) };
            expect(peer.read(client.write(message)!)).toEqual(message);
            client.read(peer.ackFrame()!);
        }
        expect(peer.ack).toBe(1);
    });
});

describe('snap stream', () => {
    it('sends a name once and resolves it afterwards', () => {
        const peer = new PeerCodec();
        const client = new ClientCodec();
        const first = peer.snaps([source(5, 'Ana', stateAt(1))], 0);
        const second = peer.snaps([source(5, 'Ana', stateAt(2))], 33);
        expect(second[0]!.length).toBeLessThan(first[0]!.length);
        expect((client.read(first[0]!) as Bag).pl).toEqual([{ id: 5, n: 'Ana', ...stateAt(1) }]);
        expect((client.read(second[0]!) as Bag).pl).toEqual([{ id: 5, n: 'Ana', ...stateAt(2) }]);
    });

    it('skips a player whose introduction was lost until the names frame arrives', () => {
        const peer = new PeerCodec();
        const client = new ClientCodec();
        peer.snaps([source(5, 'Ana', stateAt(1))], 0);
        const [later] = peer.snaps([source(5, 'Ana', stateAt(2))], 33);
        expect((client.read(later!) as Bag).pl).toEqual([]);
        const [names] = peer.names(5000);
        expect(client.read(names!)).toBeNull();
        expect((client.read(later!) as Bag).pl).toHaveLength(1);
    });

    it('splits many players over datagrams under the limit', () => {
        const peer = new PeerCodec();
        const client = new ClientCodec();
        const sources = Array.from({ length: 80 }, (_, at) => source(at + 1, `Player${at}`, stateAt(at, { veh: { m: 'a1b2c3', p: [at, 2, 3], r: [0, 0, 90], s: 0 } })));
        const frames = peer.snaps(sources, 0);
        expect(frames.length).toBeGreaterThan(1);
        for(const frame of frames) expect(frame.length).toBeLessThanOrEqual(MAX_DATAGRAM);
        const seen = frames.flatMap((frame) => (client.read(frame) as Bag).pl as Bag[]);
        expect(seen).toHaveLength(80);
    });

    it('passes unknown player fields through the extras blob', () => {
        const peer = new PeerCodec();
        const client = new ClientCodec();
        const state = stateAt(1, { skin: { hat: 3 }, mood: 'calm' });
        const [frame] = peer.snaps([source(5, 'Ana', state)], 0);
        expect((client.read(frame!) as Bag).pl).toEqual([{ id: 5, n: 'Ana', ...state }]);
    });
});
