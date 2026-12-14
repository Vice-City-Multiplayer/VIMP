import { Candidate, Entity } from '../contracts/entity';
import { Vector } from '@vimp/contracts/wire/messages';

export const OWN_RANGE = 500;
export const HANDOVER_MARGIN = 100;
export const MIN_HOLD_MS = 3000;
export const DRIVE_RANGE = 30;

export const gap = (a: Vector, b: Vector) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

export const nearest = (at: Vector, candidates: Candidate[], within: number): { id: number; d: number } | null => {
    let best: { id: number; d: number } | null = null;
    for(const candidate of candidates){
        const d = gap(at, candidate.p);
        if(d <= within && (best === null || d < best.d || (d === best.d && candidate.id < best.id))) best = { id: candidate.id, d };
    }
    return best;
};

export const chooseOwner = (entity: Pick<Entity, 'p' | 'owner' | 'driver' | 'ownedAt' | 'fixed'>, candidates: Candidate[], now: number): number | null => {
    if(entity.fixed) return null;
    const driver = candidates.find((candidate) => candidate.id === entity.driver);
    if(driver !== undefined && gap(entity.p, driver.p) <= OWN_RANGE) return driver.id;
    const best = nearest(entity.p, candidates, OWN_RANGE);
    if(best === null) return null;
    const current = candidates.find((candidate) => candidate.id === entity.owner);
    if(current === undefined) return best.id;
    const held = gap(entity.p, current.p);
    if(held > OWN_RANGE) return best.id;
    if(best.id === current.id || now - entity.ownedAt < MIN_HOLD_MS) return current.id;
    return best.d + HANDOVER_MARGIN < held ? best.id : current.id;
};
