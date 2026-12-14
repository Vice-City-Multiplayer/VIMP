import { EntityType } from '@vimp/contracts/wire/entity';
import { Look } from '@vimp/contracts/wire/look';
import { ClockTime, ModelKey, PlayerAction, PlayerState, UiMessage, Vector, WeatherName } from '@vimp/contracts/wire/messages';

export interface HostPlayer{
    id: number;
    name: string;
    state: PlayerState | null;
    look?: Look | null;
}

export interface HostEntity{
    id: number;
    type: EntityType;
    model: string;
    position: Vector;
    heading: number;
    owner: number | null;
}

export interface HostEntitySpec{
    id: number;
    type: EntityType;
    model: ModelKey;
    p: Vector;
    h: number;
    fixed?: boolean;
    maker?: string;
}

export interface WorldChange{
    time?: ClockTime;
    speed?: number;
    weather?: WeatherName;
}

export type HostEvent =
    | { type: 'join'; player: HostPlayer }
    | { type: 'leave'; player: HostPlayer; why: string }
    | { type: 'chat'; player: HostPlayer; text: string }
    | { type: 'command'; player: HostPlayer; name: string; args: string[] }
    | { type: 'hit'; attacker: HostPlayer | null; victim: HostPlayer; weapon: string; damage: number; head: boolean }
    | { type: 'death'; victim: HostPlayer; killer: HostPlayer | null; weapon?: string }
    | { type: 'ui'; player: HostPlayer; id: string; item?: number; closed?: boolean }
    | { type: 'entityCreated'; entity: HostEntity }
    | { type: 'entityDestroyed'; entity: HostEntity }
    | { type: 'ownerChanged'; entity: HostEntity; owner: HostPlayer | null; previous: HostPlayer | null };

export type HostEventListener = (event: HostEvent) => boolean | void | Promise<boolean | void>;

export interface RelayHost{
    players(): HostPlayer[];
    player(id: number): HostPlayer | undefined;
    sendAction(id: number, action: PlayerAction): void;
    sendUi(id: number, message: UiMessage): void;
    setLook(id: number, look: Look): void;
    broadcastChat(text: string): void;
    systemMessage(id: number, text: string): void;
    kick(id: number, reason: string): void;
    setWorld(change: WorldChange): void;
    onEvent(listener: HostEventListener): () => void;
    registerCommand(name: string, help: string): void;
    unregisterCommand?(name: string): void;
    createEntity?(spec: HostEntitySpec): boolean;
    destroyEntity?(id: number): boolean;
    moveEntity?(id: number, position: Vector, heading?: number): boolean;
    destroyEntitiesBy?(maker: string): void;
    entities?(): HostEntity[];
}
