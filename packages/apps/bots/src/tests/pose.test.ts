import { POSE_CYCLE, POSE_SECONDS, poseAt, poseFields } from '../pose';
import { describe, expect, it } from 'vitest';

describe('pose cycle', () => {
    it('walks the cycle and staggers bots', () => {
        expect(POSE_CYCLE.map((_, slot) => poseAt(slot * POSE_SECONDS, 0))).toEqual([...POSE_CYCLE]);
        expect(poseAt(0, 1)).toBe(POSE_CYCLE[1]);
        expect(poseAt(POSE_SECONDS * POSE_CYCLE.length, 0)).toBe(POSE_CYCLE[0]);
        expect(poseAt(-3, 0)).toBe(POSE_CYCLE[0]);
    });

    it('fills plausible fields', () => {
        expect(poseFields('crouch', 0, 0)).toEqual({ a: 'crouch' });
        expect(Math.abs(poseFields('aim', 1, 0).ab ?? 99)).toBeLessThanOrEqual(35);
        expect(poseFields('cover', 0, 0).cv).toBe('left');
        expect(poseFields('enter', 0, 0, 7)).toEqual({ a: 'enter', bd: { v: 7, s: 0 } });
        expect(poseFields('exit', 0, 0)).toEqual({ a: 'exit', bd: { s: 0 } });
    });
});
