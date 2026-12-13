import { ScriptingLog } from '../contracts/resource';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const MAX_BYTES = 1024 * 1024;
const FLUSH_MS = 250;

export default class Storage{
    #file: string;
    #name: string;
    #log: ScriptingLog;
    #data: Record<string, unknown> = {};
    #timer: NodeJS.Timeout | null = null;

    constructor(dir: string, name: string, log: ScriptingLog){
        this.#file = join(dir, `${name}.json`);
        this.#name = name;
        this.#log = log;
        this.#load();
    }

    get data(){
        return this.#data;
    }

    set(key: string, json: string | null){
        if(key === '__proto__') return;
        if(json === null) delete this.#data[key];
        else this.#data[key] = JSON.parse(json);
        if(JSON.stringify(this.#data).length > MAX_BYTES){
            delete this.#data[key];
            this.#log(`[${this.#name}] storage is full (${MAX_BYTES} bytes): "${key}" was not saved`);
            return;
        }
        this.#timer ??= setTimeout(() => this.flush(), FLUSH_MS);
        this.#timer.unref();
    }

    flush(){
        if(this.#timer !== null) clearTimeout(this.#timer);
        this.#timer = null;
        try{
            mkdirSync(dirname(this.#file), { recursive: true });
            const temporary = `${this.#file}.tmp`;
            writeFileSync(temporary, JSON.stringify(this.#data));
            renameSync(temporary, this.#file);
        }catch(error){
            this.#log(`[${this.#name}] storage could not be written (${(error as Error).message})`);
        }
    }

    #load(){
        if(!existsSync(this.#file)) return;
        try{
            const raw: unknown = JSON.parse(readFileSync(this.#file, 'utf8'));
            if(typeof raw === 'object' && raw !== null && !Array.isArray(raw)) this.#data = raw as Record<string, unknown>;
        }catch(error){
            this.#log(`[${this.#name}] storage file ignored (${(error as Error).message})`);
        }
    }
}
