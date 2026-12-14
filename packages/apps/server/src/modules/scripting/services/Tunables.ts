import { ScriptingLog } from '../contracts/resource';
import { changedKeys, checkValue, MAX_TUNABLES_BYTES, parseTunables, setPath, TunableValues, validKey } from './tunableTree';
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, watch, writeFileSync, FSWatcher } from 'node:fs';
import { basename, dirname } from 'node:path';

const DEBOUNCE_MS = 100;
const RETRY_MS = 250;
const WRITES_PER_SECOND = 20;

export type SetResult = { ok: true } | { ok: false; error: string };

type Read = { state: 'missing' } | { state: 'bad'; error: string } | { state: 'ok'; raw: string; values: TunableValues };

// The server-side file of balance values, tunables.json. Reads are validated: a broken file is logged and the
// previous values stay. Changes made by hand are picked up by a directory watch, changes made through set() are
// written atomically (temporary file, then rename).
export default class Tunables{
    #file: string;
    #log: ScriptingLog;
    #values: TunableValues = new Map();
    #raw: string | null = null;
    #badRaw: string | null = null;
    #watcher: FSWatcher | null = null;
    #timer: NodeJS.Timeout | null = null;
    #listeners = new Set<(keys: string[]) => void>();
    #writes: number[] = [];

    constructor(file: string, log: ScriptingLog){
        this.#file = file;
        this.#log = log;
    }

    get file(){
        return this.#file;
    }

    start(){
        this.#refresh(true);
        if(this.#file === '' || this.#watcher !== null) return;
        try{
            const name = basename(this.#file);
            const dir = dirname(this.#file);
            if(!existsSync(dir)) return;
            this.#watcher = watch(dir, { persistent: false }, (_event, changed) => {
                if(changed === null || changed === undefined || changed.toString() === name) this.#schedule();
            });
            this.#watcher.on('error', (error) => this.#log(`tunables: watching stopped (${error.message}), use "tunables reload"`));
        }catch(error){
            this.#log(`tunables: cannot watch ${this.#file} (${(error as Error).message}), use "tunables reload"`);
        }
    }

    stop(){
        if(this.#timer !== null) clearTimeout(this.#timer);
        this.#timer = null;
        this.#watcher?.close();
        this.#watcher = null;
    }

    values(): Record<string, unknown>{
        return Object.fromEntries(this.#values);
    }

    get(key: string): unknown{
        return this.#values.get(key);
    }

    onChange(listener: (keys: string[]) => void){
        this.#listeners.add(listener);
        return () => {
            this.#listeners.delete(listener);
        };
    }

    // Re-reads the file now; returns the changed keys, or null when it could not be read.
    reload(): string[] | null{
        return this.#refresh(true);
    }

    set(key: string, value: unknown): SetResult{
        if(this.#file === '') return { ok: false, error: 'tunables are disabled' };
        if(!validKey(key)) return { ok: false, error: `bad key "${String(key).slice(0, 60)}"` };
        const bad = typeof value === 'object' && value !== null && !Array.isArray(value) ? 'set one key at a time, not a group' : checkValue(value);
        if(bad !== null) return { ok: false, error: bad };
        const now = Date.now();
        this.#writes = this.#writes.filter((at) => now - at < 1000);
        if(this.#writes.length >= WRITES_PER_SECOND) return { ok: false, error: 'too many writes, slow down' };
        const read = this.#read();
        if(read.state === 'bad') return { ok: false, error: `tunables.json is broken (${read.error}), fix it first` };
        let tree: Record<string, unknown> = {};
        if(read.state === 'ok') tree = JSON.parse(read.raw.replace(/^﻿/, '')) as Record<string, unknown>;
        const problem = setPath(tree, key, value);
        if(problem !== null) return { ok: false, error: problem };
        const text = `${JSON.stringify(tree, null, 4)}\n`;
        if(Buffer.byteLength(text) > MAX_TUNABLES_BYTES || !parseTunables(text).ok) return { ok: false, error: `the file would pass ${MAX_TUNABLES_BYTES / 1024} KB or its limits` };
        try{
            mkdirSync(dirname(this.#file), { recursive: true });
            const temporary = `${this.#file}.tmp`;
            writeFileSync(temporary, text);
            renameSync(temporary, this.#file);
        }catch(error){
            return { ok: false, error: `could not write the file (${(error as Error).message})` };
        }
        this.#writes.push(now);
        this.#refresh(true);
        return { ok: true };
    }

    #schedule(){
        if(this.#timer !== null) clearTimeout(this.#timer);
        this.#timer = setTimeout(() => {
            this.#timer = null;
            this.#refresh(false);
        }, DEBOUNCE_MS);
        this.#timer.unref();
    }

    #read(): Read{
        if(this.#file === '') return { state: 'missing' };
        let raw: string;
        try{
            if(statSync(this.#file).size > MAX_TUNABLES_BYTES) return { state: 'bad', error: `larger than ${MAX_TUNABLES_BYTES / 1024} KB` };
            raw = readFileSync(this.#file, 'utf8');
        }catch(error){
            if((error as NodeJS.ErrnoException).code === 'ENOENT') return { state: 'missing' };
            return { state: 'bad', error: (error as Error).message };
        }
        const parsed = parseTunables(raw);
        return parsed.ok ? { state: 'ok', raw, values: parsed.values } : { state: 'bad', error: parsed.error };
    }

    // `final` false is the watcher path: a file that looks broken or missing is looked at once more shortly after,
    // because editors and copies can be caught half way.
    #refresh(final: boolean): string[] | null{
        const read = this.#read();
        if(read.state === 'ok'){
            this.#badRaw = null;
            if(read.raw === this.#raw) return [];
            this.#raw = read.raw;
            return this.#apply(read.values);
        }
        if(!final){
            this.#timer = setTimeout(() => {
                this.#timer = null;
                this.#refresh(true);
            }, RETRY_MS);
            this.#timer.unref();
            return null;
        }
        if(read.state === 'missing'){
            this.#badRaw = null;
            if(this.#raw === null) return [];
            this.#log('tunables: tunables.json was removed, using the fallbacks of the resources');
            this.#raw = null;
            return this.#apply(new Map());
        }
        if(read.error !== this.#badRaw){
            this.#badRaw = read.error;
            this.#log(`tunables: tunables.json is broken (${read.error}), keeping the previous values`);
        }
        return null;
    }

    #apply(next: TunableValues): string[]{
        const keys = changedKeys(this.#values, next);
        this.#values = next;
        if(keys.length > 0){
            this.#log(`tunables: ${keys.length} changed (${keys.slice(0, 5).join(', ')}${keys.length > 5 ? ', ...' : ''})`);
            for(const listener of this.#listeners) listener(keys);
        }
        return keys;
    }
}
