import { tags } from 'typia';

export type MasterUrl = string & tags.MaxLength<255> & tags.Pattern<'^https?://[^\\s]+$'>;

export interface Profile{
    name: string;
    vodkaDir: string | null;
    nametags: boolean;
    masters: string[];
}

export interface ProfileUpdate{
    name?: string & tags.MaxLength<24> & tags.Pattern<'^[^\\u0000-\\u001f\\u007f]*$'>;
    vodkaDir?: (string & tags.MaxLength<260>) | null;
    nametags?: boolean;
    masters?: MasterUrl[] & tags.MaxItems<8>;
}
