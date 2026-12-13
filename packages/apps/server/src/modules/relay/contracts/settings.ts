import { ClockSpeed, ClockTime, SpawnPoint, WeatherName } from '@vimp/contracts/wire/messages';
import { VimpVersion } from '@vimp/contracts/wire/version';
import { tags } from 'typia';

export interface WorldSettings{
    time?: ClockTime | null;
    speed?: ClockSpeed;
    weather?: WeatherName | null;
}

export interface RelaySettings{
    name: string & tags.MinLength<1> & tags.MaxLength<48>;
    desc: string & tags.MaxLength<200>;
    motd: string & tags.MaxLength<200>;
    host: string;
    port: number & tags.Type<'uint32'> & tags.Maximum<65535>;
    max: number & tags.Type<'uint32'> & tags.Minimum<1> & tags.Maximum<2000>;
    password: string & tags.MaxLength<64>;
    masters: (string & tags.Pattern<'^https?://[^\\s]+$'>)[];
    publicHost: string & tags.MaxLength<253> & tags.Pattern<'^[A-Za-z0-9.-]*$'>;
    resources: string & tags.MaxLength<260>;
    spawn: SpawnPoint | null;
    world: WorldSettings | null;
    need: VimpVersion | null;
    pvp?: boolean;
}

export type RelayLog = (line: string) => void;
