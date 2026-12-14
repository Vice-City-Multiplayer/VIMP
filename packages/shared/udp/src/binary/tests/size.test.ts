import { describe, expect, it } from 'vitest';
import { ClientCodec } from '../client';
import { Bag } from '../extras';
import { MAX_DATAGRAM } from '../frames';
import { PeerCodec } from '../peer';
import { prepareState } from '../state';

const stateAt = (step: number): Bag => ({
    p: [1234.567 + step * 0.31, -2345.678 + step * 0.17, 12.5],
    h: 123.456 + step,
    m: '5e9a1c7f',
    a: 'run',
    sp: 4.2,
    hp: 100,
    ar: 25,
    w: '1b2c3d4e',
    aim: [1240.1, -2340.2, 14.3]
});

const carState = (step: number): Bag => ({
    p: [1234.567 + step * 3, -2345.678, 12.5],
    h: 77.7,
    m: '5e9a1c7f',
    hp: 100,
    veh: { m: 'a1b2c3d4', p: [1234.567 + step * 3, -2345.678, 12.5], r: [1.5, 0.25, 77.7], s: -1 }
});

describe('sizes', () => {
    it('shrinks a steady st at least 4x against JSON', () => {
        const client = new ClientCodec();
        const peer = new PeerCodec();
        let binary = 0;
        let json = 0;
        const rows: string[] = [];
        for(let seq = 1; seq <= 60; seq++){
            const message = { t: 'st', s: seq, st: stateAt(seq) };
            const frame = client.write(message)!;
            peer.read(frame);
            if(seq % 4 === 0) client.read(peer.ackFrame()!);
            if(seq > 20){
                binary += frame.length;
                json += JSON.stringify(message).length;
            }
        }
        rows.push(`st on foot: ${(binary / 40).toFixed(1)} B binary, ${(json / 40).toFixed(1)} B JSON, ${(json / binary).toFixed(1)}x`);
        expect(json / binary).toBeGreaterThanOrEqual(4);
        const full = new ClientCodec().write({ t: 'st', s: 1, st: stateAt(1) })!;
        rows.push(`st full: ${full.length} B vs ${JSON.stringify({ t: 'st', s: 1, st: stateAt(1) }).length} B JSON`);
        expect(JSON.stringify({ t: 'st', s: 1, st: stateAt(1) }).length / full.length).toBeGreaterThanOrEqual(3.5);
        console.log(rows.join('\n'));
    });

    it('shrinks a vehicle st at least 4x against JSON', () => {
        const client = new ClientCodec();
        const peer = new PeerCodec();
        let binary = 0;
        let json = 0;
        for(let seq = 1; seq <= 60; seq++){
            const message = { t: 'st', s: seq, st: carState(seq) };
            const frame = client.write(message)!;
            peer.read(frame);
            if(seq % 4 === 0) client.read(peer.ackFrame()!);
            if(seq > 20){
                binary += frame.length;
                json += JSON.stringify(message).length;
            }
        }
        console.log(`st in car: ${(binary / 40).toFixed(1)} B binary, ${(json / 40).toFixed(1)} B JSON, ${(json / binary).toFixed(1)}x`);
        expect(json / binary).toBeGreaterThanOrEqual(4);
    });

    it('shrinks snap players at least 4x and fits six players with margin', () => {
        const peer = new PeerCodec();
        const players = Array.from({ length: 6 }, (_, at) => ({ id: at + 1, name: `Player${at + 1}`, state: at % 2 === 0 ? stateAt(at) : carState(at) }));
        const sources = players.map((player) => ({ id: player.id, name: player.name, prepared: prepareState(player.state, null)! }));
        const first = peer.snaps(sources, 0);
        const steady = peer.snaps(sources, 33);
        expect(steady).toHaveLength(1);
        expect(first).toHaveLength(1);
        const json = JSON.stringify({ t: 'snap', pl: players.map((player) => ({ id: player.id, n: player.name, ...player.state })) });
        console.log(`snap of 6: ${first[0]!.length} B with names, ${steady[0]!.length} B steady, ${json.length} B JSON, ${(json.length / steady[0]!.length).toFixed(1)}x, ${((steady[0]!.length - 6) / 6).toFixed(1)} B per player`);
        expect(json.length / steady[0]!.length).toBeGreaterThanOrEqual(4);
        expect(first[0]!.length).toBeLessThan(MAX_DATAGRAM / 2);
    });
});
