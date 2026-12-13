import { tags } from 'typia';

export interface HostSettings{
    name: string & tags.MinLength<1> & tags.MaxLength<48>;
    desc: string & tags.MaxLength<200>;
    port: number & tags.Type<'uint32'> & tags.Minimum<1024> & tags.Maximum<65535>;
    max: number & tags.Type<'uint32'> & tags.Minimum<2> & tags.Maximum<32>;
    password: string & tags.MaxLength<64>;
    announce: boolean;
}

export interface Hosting{
    running: boolean;
    settings: HostSettings;
    players: string[];
    log: string[];
}
