import { CoverSide, PoseAction } from '@vimp/contracts/wire/pose';
import { PlayerState } from '@vimp/contracts/wire/messages';

export const POSE_CYCLE: readonly PoseAction[] = ['crouch', 'aim', 'cover', 'enter', 'exit'];
export const POSE_SECONDS = 5;
const SIDES: readonly CoverSide[] = ['left', 'right', 'high', 'low'];
const PITCH_SWING = 35;

export const poseAt = (seconds: number, index: number): PoseAction => {
    const slot = Math.floor(Math.max(0, seconds) / POSE_SECONDS) + index;
    return POSE_CYCLE[slot % POSE_CYCLE.length];
};

export const poseFields = (action: PoseAction, seconds: number, index: number, buddy?: number): Partial<PlayerState> => {
    if(action === 'aim') return { a: 'aim', ab: Math.round(Math.sin(seconds + index) * PITCH_SWING * 10) / 10, w: 'a1' };
    if(action === 'cover') return { a: 'cover', cv: SIDES[(Math.floor(seconds / POSE_SECONDS) + index) % SIDES.length] };
    if(action === 'enter' || action === 'exit') return { a: action, bd: buddy === undefined ? { s: 0 } : { v: buddy, s: 0 } };
    return { a: action };
};
