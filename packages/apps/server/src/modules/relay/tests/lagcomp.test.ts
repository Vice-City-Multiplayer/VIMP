import History, { HISTORY_MAX, positionIn } from '../services/History';
import LagComp, { DEFAULT_RTT_MS, MAX_REWIND_MS, MAX_RTT_MS, RTT_SLACK_MS, rewindFor, rewindLimit } from '../services/LagComp';
import { describe, expect, it } from 'vitest';

describe('History', () => {
    it('interpolates between two records and clamps outside them', () => {
        const history = new History();
        history.record(1, 1000, [0, 0, 0]);
        history.record(1, 1100, [10, 0, 0]);
        expect(history.at(1, 1050)).toEqual([5, 0, 0]);
        expect(history.at(1, 900)).toEqual([0, 0, 0]);
        expect(history.at(1, 5000)).toEqual([10, 0, 0]);
        expect(history.at(2, 1000)).toBeNull();
    });

    it('keeps one second and no more than the cap', () => {
        const history = new History();
        for(let t = 0; t <= 3000; t += 10) history.record(1, t, [t, 0, 0]);
        expect(history.size(1)).toBeLessThanOrEqual(HISTORY_MAX);
        expect(history.at(1, 1000)).toEqual([2000, 0, 0]);
        expect(history.at(1, 3000)).toEqual([3000, 0, 0]);
    });

    it('ignores records that arrive older than the newest and replaces equal times', () => {
        const history = new History();
        history.record(1, 100, [1, 0, 0]);
        history.record(1, 50, [9, 0, 0]);
        history.record(1, 100, [2, 0, 0]);
        expect(history.size(1)).toBe(1);
        expect(history.at(1, 100)).toEqual([2, 0, 0]);
    });

    it('finds the right pair in a long track', () => {
        const track = Array.from({ length: 20 }, (_, index) => ({ t: index * 100, p: [index * 10, 0, 0] as [number, number, number] }));
        expect(positionIn(track, 1250)?.[0]).toBeCloseTo(125);
        expect(positionIn([], 5)).toBeNull();
    });

    it('forgets a player', () => {
        const history = new History();
        history.record(1, 1, [0, 0, 0]);
        history.forget(1);
        expect(history.at(1, 1)).toBeNull();
    });
});

describe('rewind bounds', () => {
    it('is zero without a timestamp and for the future', () => {
        expect(rewindFor(10_000, 1000, undefined, 50)).toBe(0);
        expect(rewindFor(10_000, 1000, 9500, 50)).toBe(0);
        expect(rewindFor(10_000, 1000, Number.NaN, 50)).toBe(0);
    });

    it('follows the claimed time when it is plausible', () => {
        expect(rewindFor(10_000, 1000, 8850, 120)).toBe(150);
    });

    it('clamps a timestamp from the far past to the rtt bound and to 250 ms', () => {
        expect(rewindFor(100_000, 0, 1, 40)).toBe(40 + RTT_SLACK_MS);
        expect(rewindFor(100_000, 0, 1, 300)).toBe(MAX_REWIND_MS);
        expect(rewindFor(100_000, 0, 1, 99_999)).toBe(MAX_REWIND_MS);
        expect(rewindFor(100_000, 0, 1, undefined)).toBe(DEFAULT_RTT_MS + RTT_SLACK_MS);
        expect(rewindLimit(-5)).toBe(RTT_SLACK_MS);
        expect(MAX_RTT_MS + RTT_SLACK_MS).toBeGreaterThan(MAX_REWIND_MS);
    });
});

describe('LagComp', () => {
    it('rewinds a victim to where the shooter saw them', () => {
        const lag = new LagComp(1000);
        lag.setRtt(1, 100);
        for(let t = 0; t <= 400; t += 50) lag.record(2, 5000 + t, [t / 10, 0, 0]);
        const now = 5400;
        const rewind = lag.rewind(1, now, lag.serverTime(5200));
        expect(rewind).toBe(200);
        expect(lag.positionAt(2, now, rewind)).toEqual([20, 0, 0]);
        expect(lag.positionAt(2, now, 0)).toEqual([40, 0, 0]);
    });

    it('does not let a far-past timestamp reach further back than the limit', () => {
        const lag = new LagComp(0);
        lag.setRtt(1, 60);
        for(let t = 0; t <= 1000; t += 50) lag.record(2, 10_000 + t, [t, 0, 0]);
        const rewind = lag.rewind(1, 11_000, 0);
        expect(rewind).toBe(160);
        expect(lag.positionAt(2, 11_000, rewind)).toEqual([840, 0, 0]);
    });

    it('forgets rtt and history together and ignores junk rtts', () => {
        const lag = new LagComp(0);
        lag.setRtt(1, Number.NaN);
        lag.setRtt(1, 5000);
        expect(lag.rewind(1, 1000, 0)).toBe(MAX_REWIND_MS);
        lag.record(1, 5, [1, 1, 1]);
        lag.forget(1);
        expect(lag.positionAt(1, 5, 0)).toBeNull();
        expect(lag.rewind(1, 1000, 0)).toBe(DEFAULT_RTT_MS + RTT_SLACK_MS);
    });
});
