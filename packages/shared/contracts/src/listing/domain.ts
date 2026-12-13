import { tags } from 'typia';

export type ServerAddress = string & tags.MaxLength<255> & tags.Pattern<'^[A-Za-z0-9.-]+(:[0-9]{1,5})?$'>;

export interface Listing{
    address: string;
    name: string;
    desc: string;
    players: number;
    max: number;
    version: string;
    locked: boolean;
    seenAt: string;
}

export type PublicHost = string & tags.MinLength<1> & tags.MaxLength<253> & tags.Pattern<'^[A-Za-z0-9.-]+$'>;

export interface AnnounceInput{
    port: number & tags.Type<'uint32'> & tags.Minimum<1> & tags.Maximum<65535>;
    host?: PublicHost;
}

export interface Announced{
    address: string;
}
