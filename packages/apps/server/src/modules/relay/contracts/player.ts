import { PlayerState } from '@vodka-mp/contracts/wire/messages';

export interface Player{
    id: number;
    key: string;
    name: string;
    host: string;
    port: number;
    seenAt: number;
    lastSeq: number;
    state: PlayerState | null;
    tokens: number;
}
