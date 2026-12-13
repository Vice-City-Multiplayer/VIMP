import { PlayerState } from '@vimp/contracts/wire/messages';
import { Recorder, Trace, durationOf, loadTrace, saveTrace, stateAt } from '../trace';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const foot = (x: number, h = 0): PlayerState => ({ p: [x, 0, 5], h, m: '1', a: 'run', sp: 4 });

const trace = (samples: Array<[number, PlayerState]>): Trace => ({ v: 1, name: 't', samples: samples.map(([t, st]) => ({ t, st })) });

describe('trace playback', () => {
    it('interpolates positions and the heading the short way round', () => {
        const run = trace([[0, foot(0, 350)], [1000, foot(10, 10)]]);

        const half = stateAt(run, 500)!;
        expect(half.p).toEqual([5, 0, 5]);
        expect(half.h).toBeCloseTo(0, 5);
        expect(stateAt(run, 250)!.a).toBe('run');
    });

    it('loops when the time passes the end', () => {
        const run = trace([[0, foot(0)], [1000, foot(10)]]);

        expect(durationOf(run)).toBe(1000);
        expect(stateAt(run, 1500)!.p[0]).toBeCloseTo(5);
        expect(stateAt(run, -500)!.p[0]).toBeCloseTo(5);
    });

    it('turns a recorded vehicle ride into a driver of its own car', () => {
        const car = (x: number, o?: number): PlayerState => ({ p: [x, 0, 5], h: 0, m: '1', veh: { m: 'cafe', p: [x, 0, 5], r: [0, 0, 90], ...(o === undefined ? {} : { o, s: 0 }) } });
        const run = trace([[0, car(0, 7)], [1000, car(20, 7)]]);

        const state = stateAt(run, 500)!;
        expect(state.veh).toEqual({ m: 'cafe', p: [10, 0, 5], r: [0, 0, 90], s: -1 });
        expect(state.p).toEqual([10, 0, 5]);
    });

    it('wraps rotation across 0 and 360', () => {
        const car = (z: number): PlayerState => ({ p: [0, 0, 0], h: 0, m: '1', veh: { m: 'cafe', p: [0, 0, 0], r: [0, 0, z] } });

        expect(stateAt(trace([[0, car(350)], [1000, car(10)]]), 500)!.veh!.r[2]).toBeCloseTo(0, 5);
    });

    it('has nothing to play without samples', () => {
        expect(stateAt({ v: 1, name: 'x', samples: [] }, 100)).toBeNull();
    });
});

describe('recording', () => {
    it('skips samples that are too close in time or where the player did not move', () => {
        const recorder = new Recorder();
        recorder.add(foot(0), 1000);
        recorder.add(foot(5), 1010);
        recorder.add(foot(0), 1040);
        recorder.add(foot(0), 1100);
        recorder.add(foot(3), 1140);

        const saved = recorder.finish('p');
        expect(saved.samples.map((sample) => sample.t)).toEqual([0, 140]);
        expect(saved.samples[1].st.p[0]).toBe(3);
    });

    it('saves and loads a trace, and refuses a bad file', () => {
        const dir = mkdtempSync(join(tmpdir(), 'vimp-bots-'));
        const path = join(dir, 'a.json');
        saveTrace(path, trace([[0, foot(0)], [500, foot(2)]]));

        expect(loadTrace(path).samples).toHaveLength(2);
        saveTrace(path, trace([[0, foot(0)]]));
        expect(() => loadTrace(path)).toThrow(/at least two samples/);
    });
});
