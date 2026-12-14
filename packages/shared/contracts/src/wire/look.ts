import { ModelKey } from './messages';
import { tags } from 'typia';

export const MAX_COMPONENT_VALUES = 24;
export const MAX_PROP_VALUES = 16;

export type LookValue = number & tags.Type<'int32'> & tags.Minimum<-1> & tags.Maximum<1000>;

export interface Look{
    m: ModelKey;
    c: LookValue[] & tags.MaxItems<24>;
    p: LookValue[] & tags.MaxItems<16>;
}

export interface LookMessage{
    t: 'look';
    look: Look;
}

export interface LookRequest{
    t: 'lookreq';
    id: number & tags.Type<'uint32'>;
}

export interface LookReply{
    t: 'look';
    id: number;
    lv: number;
    look: Look;
}

export type LookAction = { a: 'look'; look: Look };
