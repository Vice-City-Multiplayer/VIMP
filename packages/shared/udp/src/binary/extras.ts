import { Malformed, Reader, Writer } from './bytes';

export type Bag = Record<string, unknown>;

export const MAX_EXTRAS_BYTES = 1024;

export const isBag = (value: unknown): value is Bag => typeof value === 'object' && value !== null && !Array.isArray(value);

export const merge = (target: Bag, extras: Bag) => {
    for(const [key, value] of Object.entries(extras)) if(key !== '__proto__') target[key] = value;
    return target;
};

const canonical = (value: unknown): unknown => {
    if(Array.isArray(value)) return value.map(canonical);
    if(!isBag(value)) return value;
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])]));
};

export const writeExtras = (writer: Writer, extras: Bag) => writer.text(JSON.stringify(canonical(extras)));

export const readExtras = (reader: Reader): Bag => {
    let parsed: unknown;
    try{
        parsed = JSON.parse(reader.text(MAX_EXTRAS_BYTES));
    }catch(error){
        if(error instanceof Malformed) throw error;
        throw new Malformed('bad extras');
    }
    if(!isBag(parsed)) throw new Malformed('extras not an object');
    return parsed;
};

export const hasKeys = (bag: Bag) => Object.keys(bag).length > 0;

export const sameCode = (a: unknown, b: unknown): boolean => {
    if(a === b) return true;
    if(Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((item, at) => sameCode(item, b[at]));
    if(isBag(a) && isBag(b)){
        const keys = Object.keys(a);
        return keys.length === Object.keys(b).length && keys.every((key) => sameCode(a[key], b[key]));
    }
    return false;
};
