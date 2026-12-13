const VERSION = /^v?(\d+)\.(\d+)\.(\d+)/;

const partsOf = (version: string) => VERSION.exec(version.trim())?.slice(1).map(Number) ?? null;

export const cleanVersion = (version: string) => partsOf(version)?.join('.') ?? null;

export const isNewer = (candidate: string, current: string) => {
    const next = partsOf(candidate);
    const now = partsOf(current);
    if(next === null || now === null) return false;
    const index = next.findIndex((part, position) => part !== now[position]);
    return index !== -1 && next[index] > now[index];
};
