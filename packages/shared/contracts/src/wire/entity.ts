import { Coordinate, Counter, ModelKey, Vector } from './messages';
import { tags } from 'typia';

export type EntityType = 'veh' | 'obj' | 'ped';
export type Degrees = number & tags.Minimum<-100000> & tags.Maximum<100000>;
export type Rotation = [Degrees, Degrees, Degrees];

export interface EntityState{
    p: Vector;
    r: Rotation;
    v?: Vector;
    w?: Vector;
}

export interface EntityStateMessage{
    t: 'entst';
    id: Counter;
    g?: Counter;
    st: EntityState;
}

export interface EntityDriveMessage{
    t: 'entdrv';
    id: Counter;
    on: boolean;
}

export type EntityClientMessage = EntityStateMessage | EntityDriveMessage;

export interface EntityCreateMessage{
    t: 'entcreate';
    id: number;
    ty: EntityType;
    m: ModelKey;
    p: [Coordinate, Coordinate, Coordinate];
    r: Rotation;
    fx?: boolean;
    dr?: number;
}

export interface EntityDeleteMessage{
    t: 'entdel';
    id: number;
}

export interface EntitySnap{
    id: number;
    p: Vector;
    r: Rotation;
    v?: Vector;
    w?: Vector;
    tp?: boolean;
    g?: number;
    dr?: number;
}

export interface EntityBatchMessage{
    t: 'ent';
    ts?: number;
    es: EntitySnap[];
}

export interface ControlMessage{
    t: 'ctrl';
    id: number;
    own: boolean;
    g?: number;
}

export type EntityServerMessage = EntityCreateMessage | EntityDeleteMessage | EntityBatchMessage | ControlMessage;
