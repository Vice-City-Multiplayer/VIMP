import { tags } from 'typia';

export const RESOURCES_PATH = '/resources';
export const RESOURCE_FILE = 'resource.json';
export const MAX_RESOURCE_BYTES = 512 * 1024 * 1024;

export type ResourceName = string & tags.Pattern<'^[A-Za-z0-9._-]{1,64}$'>;
export type ResourcePath = string & tags.MinLength<1> & tags.MaxLength<260>;
export type Sha256 = string & tags.Pattern<'^[0-9a-f]{64}$'>;

export interface ResourceFile{
    path: ResourcePath;
    sha256: Sha256;
    size: number & tags.Type<'uint32'>;
}

export interface Resource{
    name: ResourceName;
    version: string & tags.MaxLength<32>;
    files: ResourceFile[] & tags.MaxItems<256>;
}

export interface ResourceManifest{
    resources: Resource[] & tags.MaxItems<64>;
}

const SEGMENT = /^[A-Za-z0-9._ -]+$/;

export const isSafePath = (path: string) => {
    const segments = path.split('/');
    return segments.every((segment) => SEGMENT.test(segment) && segment !== '.' && segment !== '..' && segment.trim() === segment);
};
