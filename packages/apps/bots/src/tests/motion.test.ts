import { actionOf, headingOf, onCircle, ringSpot } from '../motion';
import { describe, expect, it } from 'vitest';

describe('bot motion', () => {
    it('walks a circle at the asked speed and faces where it goes', () => {
        const start = onCircle([0, 0, 10], 10, 1, 0);
        const later = onCircle([0, 0, 10], 10, 1, 1);
        expect(start).toEqual({ p: [10, 0, 10], h: 0 });
        expect(Math.hypot(later.p[0] - start.p[0], later.p[1] - start.p[1])).toBeCloseTo(1, 1);
        expect(headingOf(later.p[0] - start.p[0], later.p[1] - start.p[1])).toBeCloseTo(2.9, 0);
    });

    it('uses the game heading: 0 is north, 90 is west', () => {
        expect(headingOf(0, 1)).toBeCloseTo(0);
        expect(headingOf(-1, 0)).toBeCloseTo(90);
        expect(headingOf(1, 0)).toBeCloseTo(270);
    });

    it('spreads bots on a ring', () => {
        expect(ringSpot([0, 0, 0], 0, 4, 2)).toEqual([2, 0, 0]);
        expect(ringSpot([0, 0, 0], 1, 4, 2)).toEqual([0, 2, 0]);
    });

    it('names the gait from the speed', () => {
        expect([0, 1.4, 4, 7].map(actionOf)).toEqual(['idle', 'walk', 'run', 'sprint']);
    });
});
