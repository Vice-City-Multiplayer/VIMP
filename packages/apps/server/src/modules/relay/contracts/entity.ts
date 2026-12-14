import { EntityType, Rotation } from '@vimp/contracts/wire/entity';
import { ModelKey, Vector } from '@vimp/contracts/wire/messages';

export interface Entity{
    id: number;
    type: EntityType;
    model: ModelKey;
    p: Vector;
    r: Rotation;
    v?: Vector;
    w?: Vector;
    fixed: boolean;
    owner: number | null;
    driver: number | null;
    ownedAt: number;
    gen: number;
    rev: number;
    sentRev: number;
    sentAt: number;
    teleported: boolean;
    stateAt: number;
    maker: string | null;
}

export interface EntityView{
    id: number;
    type: EntityType;
    model: string;
    position: Vector;
    heading: number;
    owner: number | null;
}

export interface Candidate{
    id: number;
    p: Vector;
}
