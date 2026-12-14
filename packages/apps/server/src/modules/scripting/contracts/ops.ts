import { EntityType } from '@vimp/contracts/wire/entity';
import { Look } from '@vimp/contracts/wire/look';
import { ClockSpeed, ClockTime, Counter, ModelKey, PlayerAction, UiMessage, Vector, WeatherName } from '@vimp/contracts/wire/messages';
import { tags } from 'typia';

type Line = string & tags.MaxLength<400>;
type CommandName = string & tags.Pattern<'^[a-z0-9_-]{1,32}$'>;
type EventName = string & tags.MinLength<1> & tags.MaxLength<64>;
type StoreKey = string & tags.MinLength<1> & tags.MaxLength<128>;
type TunableKey = string & tags.MaxLength<128> & tags.Pattern<'^[A-Za-z0-9_-]+(\\.[A-Za-z0-9_-]+)*$'>;

export type ScriptOp =
    | { op: 'log'; level: 'log' | 'warn' | 'error'; text: string & tags.MaxLength<4000> }
    | { op: 'msg'; id: Counter; text: Line }
    | { op: 'broadcast'; text: Line }
    | { op: 'kick'; id: Counter; reason: string & tags.MaxLength<200> }
    | { op: 'act'; id: Counter; action: PlayerAction }
    | { op: 'ui'; id: Counter; message: UiMessage }
    | { op: 'look'; id: Counter; look: Look }
    | { op: 'world'; change: { time?: ClockTime; speed?: ClockSpeed; weather?: WeatherName } }
    | { op: 'command'; name: CommandName; help: string & tags.MaxLength<120> }
    | { op: 'emit'; name: EventName; args: unknown[] & tags.MaxItems<16> }
    | { op: 'store'; key: StoreKey; value: string | null }
    | { op: 'tunable'; key: TunableKey; value: string & tags.MaxLength<16384> }
    | { op: 'ecreate'; id: Counter; ty: EntityType; m: ModelKey; p: Vector; h: number & tags.Minimum<-3600> & tags.Maximum<3600>; fixed?: boolean }
    | { op: 'edestroy'; id: Counter }
    | { op: 'emove'; id: Counter; p: Vector; h?: number & tags.Minimum<-3600> & tags.Maximum<3600> };
