import { tags } from 'typia';

export const MINIMUM_VIMP_VERSION = '0.5.0';

export type VimpVersion = string & tags.MaxLength<16> & tags.Pattern<'^\\d{1,4}\\.\\d{1,4}\\.\\d{1,4}$'>;

const VERSION = /^v?(\d+)\.(\d+)\.(\d+)/;

const partsOf = (version: string) => VERSION.exec(version.trim())?.slice(1).map(Number) ?? null;

export const compareVersions = (a: string, b: string) => {
    const left = partsOf(a) ?? [0, 0, 0];
    const right = partsOf(b) ?? [0, 0, 0];
    const index = left.findIndex((part, position) => part !== right[position]);
    return index === -1 ? 0 : Math.sign((left[index] ?? 0) - (right[index] ?? 0));
};

export const isOlderThan = (version: string, needed: string) => compareVersions(version, needed) < 0;

export const higherVersion = (a: string, b: string) => compareVersions(a, b) >= 0 ? a : b;
