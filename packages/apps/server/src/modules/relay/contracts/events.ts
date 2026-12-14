import { Look } from '@vimp/contracts/wire/look';
import { PlayerState } from '@vimp/contracts/wire/messages';
import { EntityView } from './entity';

export interface HostPlayer{
    id: number;
    name: string;
    host: string;
    port: number;
    state: PlayerState | null;
    kills: number;
    deaths: number;
    joinedAt: number;
    look?: Look | null;
}

export interface Cancellable{
    cancel(): void;
}

export type GameEvent =
    | { type: 'join'; player: HostPlayer }
    | { type: 'leave'; player: HostPlayer; why: string }
    | ({ type: 'chat'; player: HostPlayer; text: string } & Cancellable)
    | ({ type: 'command'; player: HostPlayer; name: string; args: string[] } & Cancellable)
    | ({ type: 'hit'; attacker: HostPlayer; victim: HostPlayer; weapon: string; damage: number; head: boolean } & Cancellable)
    | { type: 'death'; victim: HostPlayer; killer: HostPlayer | null; weapon: string | null }
    | { type: 'uiEvent'; player: HostPlayer; id: string; item?: number; closed?: boolean }
    | { type: 'entityCreated'; entity: EntityView }
    | { type: 'entityDestroyed'; entity: EntityView }
    | { type: 'ownerChanged'; entity: EntityView; owner: HostPlayer | null; previous: HostPlayer | null }
    | { type: 'tick'; dt: number };

export type GameEventType = GameEvent['type'];

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

export type GameEventDraft = DistributiveOmit<GameEvent, 'cancel'>;

export type GameListener = (event: GameEvent) => boolean | void | Promise<boolean | void>;
