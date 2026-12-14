import { describe, expect, it } from 'vitest';
import { Bag } from '../extras';
import { PeerCodec } from '../peer';
import { prepareState } from '../state';

const PLAYERS = 2000;
const NEARBY = 40;
const BUDGET_MS = 3000;

const stateOf = (id: number): Bag => ({ p: [id * 3.5, id * -1.25, 20], h: id % 360, m: '5e9a1c7f', a: 'run', sp: 4.2, hp: 100, ar: 10, w: '1b2c3d4e' });

describe('load', () => {
    it('encodes snapshots for 2000 players within budget', () => {
        const started = performance.now();
        const prepared = Array.from({ length: PLAYERS }, (_, at) => ({ id: at + 1, name: `P${at + 1}`, prepared: prepareState(stateOf(at), null)! }));
        let bytes = 0;
        let frames = 0;
        for(let round = 0; round < 2; round++){
            for(let recipient = 0; recipient < PLAYERS; recipient++){
                const peer = peers[recipient] ?? (peers[recipient] = new PeerCodec());
                const picks = Array.from({ length: NEARBY }, (_, at) => prepared[(recipient + at + 1) % PLAYERS]!);
                for(const frame of peer.snaps(picks, round * 33)){
                    bytes += frame.length;
                    frames++;
                }
            }
        }
        const elapsed = performance.now() - started;
        console.log(`2000 recipients x ${NEARBY} players x 2 ticks: ${elapsed.toFixed(0)} ms, ${frames} frames, ${(bytes / frames).toFixed(0)} B each`);
        expect(elapsed).toBeLessThan(BUDGET_MS);
    });
});

const peers: PeerCodec[] = [];
