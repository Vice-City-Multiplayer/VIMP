export const MAX_TUNABLES_BYTES = 256 * 1024;
export const MAX_TUNABLE_KEYS = 2000;
const MAX_STRING = 1000;
const MAX_ITEMS = 256;
const MAX_DEPTH = 6;
const KEY = /^[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+)*$/;
const FORBIDDEN = new Set(['__proto__', 'constructor', 'prototype']);

export type TunableValues = Map<string, unknown>;

export type ParseResult = { ok: true; values: TunableValues } | { ok: false; error: string };

const isPlain = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

export const validKey = (key: string): boolean =>
    typeof key === 'string' && key.length <= 128 && KEY.test(key) && !key.split('.').some((part) => FORBIDDEN.has(part));

// A value a tunable can hold: number, string, boolean, or an array of those (arrays may nest arrays and plain
// objects of the same kinds, e.g. a list of prizes). null and non-finite numbers are refused.
export const checkValue = (value: unknown, depth = 0): string | null => {
    if(typeof value === 'number') return Number.isFinite(value) ? null : 'numbers must be finite';
    if(typeof value === 'boolean') return null;
    if(typeof value === 'string') return value.length <= MAX_STRING ? null : `strings are limited to ${MAX_STRING} characters`;
    if(depth >= MAX_DEPTH) return 'nested too deeply';
    if(Array.isArray(value)){
        if(value.length > MAX_ITEMS) return `arrays are limited to ${MAX_ITEMS} items`;
        for(const item of value){
            const error = checkValue(item, depth + 1);
            if(error !== null) return error;
        }
        return null;
    }
    if(isPlain(value) && depth > 0){
        const entries = Object.entries(value);
        if(entries.length > MAX_ITEMS) return `objects are limited to ${MAX_ITEMS} entries`;
        for(const [name, item] of entries){
            if(name.length > 64 || FORBIDDEN.has(name)) return `bad property name "${name.slice(0, 20)}"`;
            const error = checkValue(item, depth + 1);
            if(error !== null) return error;
        }
        return null;
    }
    return value === null ? 'null is not allowed' : 'only numbers, strings, booleans and arrays are allowed';
};

const flatten = (tree: Record<string, unknown>, prefix: string, out: TunableValues, depth: number): string | null => {
    if(depth > 8) return `"${prefix}" is nested too deeply`;
    for(const [name, value] of Object.entries(tree)){
        const key = prefix === '' ? name : `${prefix}.${name}`;
        if(!validKey(key)) return `bad key "${String(key).slice(0, 60)}" (letters, digits, "_", "-" and dots, at most 128 characters)`;
        if(isPlain(value)){
            const error = flatten(value, key, out, depth + 1);
            if(error !== null) return error;
            continue;
        }
        const error = checkValue(value);
        if(error !== null) return `"${key}": ${error}`;
        out.set(key, value);
        if(out.size > MAX_TUNABLE_KEYS) return `more than ${MAX_TUNABLE_KEYS} values`;
    }
    return null;
};

export const parseTunables = (raw: string): ParseResult => {
    if(Buffer.byteLength(raw) > MAX_TUNABLES_BYTES) return { ok: false, error: `larger than ${MAX_TUNABLES_BYTES / 1024} KB` };
    let tree: unknown;
    try{
        tree = JSON.parse(raw.replace(/^﻿/, ''));
    }catch(error){
        return { ok: false, error: `not valid JSON (${(error as Error).message})` };
    }
    if(!isPlain(tree)) return { ok: false, error: 'the top level must be an object' };
    const values: TunableValues = new Map();
    const error = flatten(tree, '', values, 0);
    return error === null ? { ok: true, values } : { ok: false, error };
};

export const changedKeys = (before: TunableValues, after: TunableValues): string[] => {
    const keys: string[] = [];
    for(const [key, value] of after) if(!before.has(key) || JSON.stringify(before.get(key)) !== JSON.stringify(value)) keys.push(key);
    for(const key of before.keys()) if(!after.has(key)) keys.push(key);
    return keys.sort();
};

// Writes `value` at the dotted `key` inside the parsed file: onto an existing flat key when there is one, otherwise
// into the nested objects, which are created on the way. Returns an error text or null.
export const setPath = (tree: Record<string, unknown>, key: string, value: unknown): string | null => {
    let node = tree;
    let rest = key.split('.');
    for(;;){
        const joined = rest.join('.');
        if(Object.hasOwn(node, joined)){
            if(isPlain(node[joined])) return `"${key}" is a group of values, set one of its keys`;
            node[joined] = value;
            return null;
        }
        const [head, ...tail] = rest;
        if(tail.length === 0){
            node[head] = value;
            return null;
        }
        const child = node[head];
        if(child === undefined) node[head] = {};
        else if(!isPlain(child)) return `"${head}" already holds a value, not a group`;
        node = node[head] as Record<string, unknown>;
        rest = tail;
    }
};
