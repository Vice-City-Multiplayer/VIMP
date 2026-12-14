import { Candidate } from '../contracts/entity';
import { chooseOwner, DRIVE_RANGE, HANDOVER_MARGIN, MIN_HOLD_MS, nearest, OWN_RANGE } from '../services/Ownership';
import { describe, expect, it } from 'vitest';

const at = (id: number, x: number): Candidate => ({ id, p: [x, 0, 0] });
const entity = (extra: Partial<Parameters<typeof chooseOwner>[0]> = {}) => ({ p: [0, 0, 0] as [number, number, number], owner: null, driver: null, ownedAt: 0, fixed: false, ...extra });

describe('chooseOwner', () => {
    it('picks the nearest player inside the range and nobody beyond it', () => {
        expect(chooseOwner(entity(), [at(1, 300), at(2, 100)], 0)).toBe(2);
        expect(chooseOwner(entity(), [at(1, OWN_RANGE + 1)], 0)).toBeNull();
        expect(chooseOwner(entity(), [], 0)).toBeNull();
    });

    it('breaks ties by the lower id', () => {
        expect(nearest([0, 0, 0], [at(5, 10), at(3, -10)], 100)?.id).toBe(3);
    });

    it('never gives a fixed entity an owner', () => {
        expect(chooseOwner(entity({ fixed: true }), [at(1, 1)], 0)).toBeNull();
    });

    it('keeps the owner against a slightly closer player (hysteresis)', () => {
        const held = entity({ owner: 1, ownedAt: 0 });
        expect(chooseOwner(held, [at(1, 200), at(2, 150)], MIN_HOLD_MS * 2)).toBe(1);
    });

    it('hands over when the challenger is closer by the margin and the hold time passed', () => {
        const held = entity({ owner: 1, ownedAt: 0 });
        const candidates = [at(1, 300), at(2, 300 - HANDOVER_MARGIN - 1)];
        expect(chooseOwner(held, candidates, MIN_HOLD_MS - 1)).toBe(1);
        expect(chooseOwner(held, candidates, MIN_HOLD_MS)).toBe(2);
    });

    it('does not flap when two players hover around the same distance', () => {
        let owner: number | null = 1;
        let ownedAt = 0;
        const switches: number[] = [];
        for(let now = 0; now < 60_000; now += 500){
            const wobble = Math.sin(now / 700) * 40;
            const next = chooseOwner(entity({ owner, ownedAt }), [at(1, 200 + wobble), at(2, 200 - wobble)], now);
            if(next !== owner){
                owner = next;
                ownedAt = now;
                switches.push(now);
            }
        }
        expect(switches).toEqual([]);
    });

    it('migrates immediately when the owner leaves or drifts out of range', () => {
        const held = entity({ owner: 1, ownedAt: 10_000 });
        expect(chooseOwner(held, [at(2, 400)], 10_001)).toBe(2);
        expect(chooseOwner(held, [at(1, OWN_RANGE + 50), at(2, 450)], 10_001)).toBe(2);
        expect(chooseOwner(held, [at(1, OWN_RANGE + 50)], 10_001)).toBeNull();
    });

    it('lets the driver own the vehicle even when someone else is nearer', () => {
        const driven = entity({ owner: 2, driver: 1, ownedAt: 0 });
        expect(chooseOwner(driven, [at(1, DRIVE_RANGE), at(2, 1)], 100)).toBe(1);
        expect(chooseOwner(entity({ driver: 9 }), [at(2, 1)], 100)).toBe(2);
    });
});
