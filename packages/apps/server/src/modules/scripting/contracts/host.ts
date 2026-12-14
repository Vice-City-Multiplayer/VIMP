import { Look } from '@vimp/contracts/wire/look';
import { ClockTime, PlayerAction, PlayerState, UiMessage, WeatherName } from '@vimp/contracts/wire/messages';

export interface HostPlayer{
    id: number;
    name: string;
    state: PlayerState | null;
    look?: Look | null;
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
    | { type: 'ui'; player: HostPlayer; id: string; item?: number; closed?: boolean };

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
}
