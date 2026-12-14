import { Look } from '@vimp/contracts/wire/look';
import { PlayerState } from '@vimp/contracts/wire/messages';
import { VehicleExtras } from '@vimp/contracts/wire/vehicle';

export interface Player{
    id: number;
    key: string;
    name: string;
    host: string;
    port: number;
    seenAt: number;
    lastSeq: number;
    state: PlayerState | null;
    vx?: VehicleExtras;
    vxModel?: string;
    tokens: number;
    chattedAt: number;
    health: number;
    armour: number;
    weapon: string | null;
    dead: boolean;
    diedAt: number;
    kills: number;
    deaths: number;
    joinedAt: number;
    hitTokens: number;
    hitAt: number;
    look?: Look | null;
    lv?: number;
    lookAt?: number;
}
