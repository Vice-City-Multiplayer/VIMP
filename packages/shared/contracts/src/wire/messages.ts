import { SixmVersion } from './version';
import { tags } from 'typia';

export const PROTOCOL_VERSION = 1;
export const DEFAULT_GAME_PORT = 7788;
export const DEFAULT_MASTER_PORT = 7787;
export const MAX_PACKET_BYTES = 8192;

export type Coordinate = number & tags.Minimum<-100000> & tags.Maximum<100000>;
export type Vector = [Coordinate, Coordinate, Coordinate];
export type ModelKey = string & tags.Pattern<'^[0-9a-fA-F]{1,16}$'>;
export type Nickname = string & tags.MinLength<1> & tags.MaxLength<24> & tags.Pattern<'^[^\\u0000-\\u001f\\u007f]*\\S[^\\u0000-\\u001f\\u007f]*$'>;
export type Counter = number & tags.Type<'uint32'>;
export type ClockTime = string & tags.Pattern<'^([01][0-9]|2[0-3]):[0-5][0-9]$'>;
export type ClockSpeed = number & tags.Minimum<0> & tags.Maximum<3600>;
export type WeatherName = string & tags.Pattern<'^[A-Za-z0-9_]{1,32}$'>;
export type Speed = number & tags.Minimum<0> & tags.Maximum<1000>;
export type Seat = number & tags.Type<'int32'> & tags.Minimum<-1> & tags.Maximum<15>;
export type MoveAction = 'idle' | 'walk' | 'run' | 'sprint' | 'jump' | 'fall' | 'swim' | 'climb';
export type ChatText = string & tags.MinLength<1> & tags.MaxLength<120> & tags.Pattern<'^[^\\u0000-\\u001f\\u007f]*\\S[^\\u0000-\\u001f\\u007f]*$'>;

export interface VehicleState{
    m: ModelKey;
    p: Vector;
    r: Vector;
    o?: Counter;
    s?: Seat;
}

export interface SpawnPoint{
    p: Vector;
    h: number & tags.Minimum<-360> & tags.Maximum<360>;
}

export interface PlayerState{
    p: Vector;
    h: number & tags.Minimum<-3600> & tags.Maximum<3600>;
    m: ModelKey;
    veh?: VehicleState | null;
    a?: MoveAction;
    sp?: Speed;
}

export interface HelloMessage{
    t: 'hello';
    v: Counter;
    name: Nickname;
    pw?: string & tags.MaxLength<64>;
}

export interface StateMessage{
    t: 'st';
    s: Counter;
    st: PlayerState;
}

export interface PingMessage{
    t: 'ping';
    c: number & tags.Type<'uint64'>;
}

export interface ByeMessage{
    t: 'bye';
}

export interface InfoRequest{
    t: 'info';
    n?: Counter;
}

export interface ChatRequest{
    t: 'chat';
    text: ChatText;
}

export type ClientMessage = HelloMessage | StateMessage | PingMessage | ByeMessage | InfoRequest | ChatRequest;

export interface SnapPlayer extends PlayerState{
    id: number;
    n: string;
}

export interface WelcomeMessage{
    t: 'welcome';
    id: number;
    server: string;
    motd: string;
    spawn?: SpawnPoint;
}

export interface DenyMessage{
    t: 'deny';
    reason: string;
}

export interface SnapMessage{
    t: 'snap';
    pl: SnapPlayer[];
}

export interface JoinMessage{
    t: 'join';
    id: number;
    name: string;
}

export interface LeftMessage{
    t: 'left';
    id: number;
    name: string;
}

export interface PongMessage{
    t: 'pong';
    c: number;
}

export interface ChatMessage{
    t: 'chat';
    id: number;
    name: string;
    text: string;
}

export interface WorldMessage{
    t: 'world';
    clock?: number & tags.Minimum<0> & tags.ExclusiveMaximum<86400>;
    rate: ClockSpeed;
    weather?: WeatherName;
}

export interface SystemMessage{
    t: 'sys';
    text: string;
}

export interface InfoMessage{
    t: 'info';
    n?: number;
    name: string & tags.MaxLength<64>;
    desc: string & tags.MaxLength<200>;
    players: number & tags.Type<'uint32'>;
    max: number & tags.Type<'uint32'>;
    ver: string & tags.MaxLength<32>;
    proto: number;
    pw: boolean;
    names: (string & tags.MaxLength<32>)[] & tags.MaxItems<64>;
    res?: number & tags.Type<'uint32'>;
    need?: SixmVersion;
}

export type ServerMessage = WelcomeMessage | DenyMessage | SnapMessage | JoinMessage | LeftMessage | PongMessage | InfoMessage | ChatMessage | WorldMessage | SystemMessage;
