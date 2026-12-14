import { tags } from 'typia';

export const POSE_ACTIONS = ['crouch', 'aim', 'cover', 'enter', 'exit', 'ragdoll', 'roll', 'reload', 'melee'] as const;

export const COVER_SIDES = ['left', 'right', 'high', 'low'] as const;

export type PoseAction = typeof POSE_ACTIONS[number];
export type CoverSide = typeof COVER_SIDES[number];
export type AimPitch = number & tags.Minimum<-90> & tags.Maximum<90>;

export interface Boarding{
    v?: number & tags.Type<'uint32'>;
    s?: number & tags.Type<'int32'> & tags.Minimum<-1> & tags.Maximum<15>;
    d?: number & tags.Type<'uint32'> & tags.Maximum<15>;
}
