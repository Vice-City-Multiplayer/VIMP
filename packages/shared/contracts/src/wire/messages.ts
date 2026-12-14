import { EntityClientMessage, EntityServerMessage } from './entity';
import { VimpVersion } from './version';
import { AimPitch, Boarding, CoverSide, PoseAction } from './pose';
import { LookAction, LookMessage, LookReply, LookRequest } from './look';
import { tags } from 'typia';
import { VehicleExtras, VehicleSetAction } from './vehicle';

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
export type MoveAction = 'idle' | 'walk' | 'run' | 'sprint' | 'jump' | 'fall' | 'swim' | 'climb' | PoseAction;
export type WeaponKey = ModelKey;
export type Health = number & tags.Minimum<0> & tags.Maximum<1000>;
export type Damage = number & tags.Minimum<0> & tags.Maximum<1000>;
export type UiId = string & tags.Pattern<'^[A-Za-z0-9_.:-]{1,64}$'>;
export type Rgba = string & tags.Pattern<'^[0-9a-fA-F]{8}$'>;
export type ScreenUnit = number & tags.Minimum<0> & tags.Maximum<1>;
export type UiText = string & tags.MaxLength<240>;
export type ChatText = string & tags.MinLength<1> & tags.MaxLength<120> & tags.Pattern<'^[^\\u0000-\\u001f\\u007f]*\\S[^\\u0000-\\u001f\\u007f]*$'>;

export interface VehicleState{
    m: ModelKey;
    p: Vector;
    r: Vector;
    o?: Counter;
    s?: Seat;
    x?: VehicleExtras;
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
    hp?: Health;
    ar?: Health;
    w?: WeaponKey;
    dead?: boolean;
    aim?: Vector;
    fire?: boolean;
    cv?: CoverSide;
    ab?: AimPitch;
    bd?: Boarding;
    lv?: Counter;
}

export interface HelloMessage{
    t: 'hello';
    v: Counter;
    name: Nickname;
    pw?: string & tags.MaxLength<64>;
    v2?: boolean;
}

export interface StateMessage{
    t: 'st';
    s: Counter;
    st: PlayerState;
}

export interface PingMessage{
    t: 'ping';
    c: number & tags.Type<'uint64'>;
    rtt?: number & tags.Minimum<0> & tags.Maximum<10000>;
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

export interface HitRequest{
    t: 'hit';
    id: Counter;
    w: WeaponKey;
    dmg: Damage;
    head?: boolean;
    ts?: number & tags.Minimum<0> & tags.Maximum<9007199254740991>;
}

export interface DeathReport{
    t: 'dead';
    by?: Counter;
    w?: WeaponKey;
}

export interface UiEventRequest{
    t: 'uie';
    id: UiId;
    item?: number & tags.Type<'uint32'> & tags.Maximum<63>;
    closed?: boolean;
}

export type ClientMessage = HelloMessage | StateMessage | PingMessage | ByeMessage | InfoRequest | ChatRequest | HitRequest | DeathReport | UiEventRequest | LookMessage | LookRequest | EntityClientMessage;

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
    bin?: number;
}

export interface DenyMessage{
    t: 'deny';
    reason: string;
}

export interface SnapMessage{
    t: 'snap';
    ts?: number;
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
    ts?: number;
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

export type RosterEntry = [Counter, string & tags.MaxLength<32>, Coordinate, Coordinate, Coordinate];

export interface RosterMessage{
    t: 'roster';
    g: Counter;
    ms: Counter;
    n: Counter;
    o: Counter;
    pl: RosterEntry[] & tags.MaxItems<40>;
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
    need?: VimpVersion;
}

export interface DamageMessage{
    t: 'dmg';
    by: number;
    w: WeaponKey;
    dmg: Damage;
    head?: boolean;
}

export interface KillMessage{
    t: 'kill';
    id: number;
    by?: number;
    w?: WeaponKey;
}

export type PlayerAction =
    | { a: 'notify'; text: UiText }
    | { a: 'tp'; p: Vector; h?: number & tags.Minimum<-360> & tags.Maximum<360> }
    | { a: 'health'; hp?: Health; ar?: Health }
    | { a: 'weapon'; w: WeaponKey; ammo: number & tags.Type<'uint32'> & tags.Maximum<9999>; equip?: boolean }
    | { a: 'strip' }
    | { a: 'freeze'; on: boolean }
    | { a: 'vehicle'; m: ModelKey; p?: Vector; h?: number & tags.Minimum<-360> & tags.Maximum<360> }
    | VehicleSetAction
    | { a: 'revive'; p?: Vector; h?: number & tags.Minimum<-360> & tags.Maximum<360> }
    | { a: 'kill' }
    | LookAction;

export type ActionMessage = { t: 'act' } & PlayerAction;

export type UiAlign = 'l' | 'c' | 'r';

export type UiElement =
    | { k: 'text'; x: ScreenUnit; y: ScreenUnit; text: UiText; size?: number & tags.Minimum<0.005> & tags.Maximum<0.1>; color?: Rgba; align?: UiAlign }
    | { k: 'rect'; x: ScreenUnit; y: ScreenUnit; w: ScreenUnit; h: ScreenUnit; color: Rgba }
    | { k: 'bar'; x: ScreenUnit; y: ScreenUnit; w: ScreenUnit; h: ScreenUnit; v: ScreenUnit; color?: Rgba; back?: Rgba }
    | { k: 'menu'; title: UiText; items: (string & tags.MaxLength<80>)[] & tags.MinItems<1> & tags.MaxItems<20>; sel?: number & tags.Type<'uint32'> & tags.Maximum<19> }
    | { k: 'toast'; text: UiText; ms?: number & tags.Type<'uint32'> & tags.Minimum<500> & tags.Maximum<30000>; color?: Rgba };

export type UiMessage =
    | { t: 'ui'; op: 'set'; id: UiId; el: UiElement }
    | { t: 'ui'; op: 'del'; id: UiId }
    | { t: 'ui'; op: 'clear' };

export type ServerMessage = WelcomeMessage | DenyMessage | SnapMessage | JoinMessage | LeftMessage | PongMessage | InfoMessage | ChatMessage | WorldMessage | SystemMessage | RosterMessage | DamageMessage | KillMessage | ActionMessage | UiMessage | LookReply | EntityServerMessage;
