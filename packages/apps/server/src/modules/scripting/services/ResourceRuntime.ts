import { ResourceDefinition, ResourceState, ScriptingLog, ScriptingOptions } from '../contracts/resource';
import { CONTEXT_SOURCE } from './sandbox/contextSource';
import { WORKER_SOURCE } from './sandbox/workerSource';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';

export interface RuntimeInit{
    configs: Record<string, unknown>;
    storage: Record<string, unknown>;
    tunables: () => Record<string, unknown>;
    players: () => unknown[];
    entityBase: number;
    entities: () => unknown[];
    onOp: (runtime: ResourceRuntime, op: unknown) => void;
}

interface Pending{
    resolve: (cancelled: boolean) => void;
    timer: NodeJS.Timeout;
}

const STOP_GRACE_MS = 1000;
const PING_MS = 1000;

export default class ResourceRuntime{
    #definition: ResourceDefinition;
    #options: ScriptingOptions;
    #init: RuntimeInit;
    #log: ScriptingLog;
    #worker: Worker | null = null;
    #state: ResourceState = 'stopped';
    #error: string | null = null;
    #pending = new Map<number, Pending>();
    #seq = 0;
    #ticking = false;
    #tickAt = 0;
    #intervals: NodeJS.Timeout[] = [];
    #lastPong = 0;
    #budget = 0;
    #budgetAt = 0;
    #dropped = 0;
    #ready: ((ok: boolean) => void) | null = null;

    constructor(definition: ResourceDefinition, options: ScriptingOptions, init: RuntimeInit, log: ScriptingLog){
        this.#definition = definition;
        this.#options = options;
        this.#init = init;
        this.#log = log;
    }

    get name(){
        return this.#definition.name;
    }

    get definition(){
        return this.#definition;
    }

    get state(){
        return this.#state;
    }

    get error(){
        return this.#error;
    }

    start(): Promise<boolean>{
        let files: { name: string; code: string }[];
        try{
            files = this.#definition.server.map((file) => ({ name: file, code: readFileSync(join(this.#definition.dir, file), 'utf8') }));
        }catch(error){
            this.#fail(`cannot read scripts (${(error as Error).message})`);
            return Promise.resolve(false);
        }
        this.#state = 'starting';
        this.#error = null;
        const worker = new Worker(WORKER_SOURCE, {
            eval: true,
            env: {},
            stdout: false,
            stderr: false,
            resourceLimits: { maxOldGenerationSizeMb: this.#options.memoryMb, maxYoungGenerationSizeMb: 16, stackSizeMb: 2 },
            workerData: {
                name: this.name,
                files,
                contextSource: CONTEXT_SOURCE,
                init: { name: this.name, configs: this.#init.configs, storage: this.#init.storage, tunables: this.#init.tunables(), entityBase: this.#init.entityBase },
                callTimeout: this.#options.callTimeoutMs,
                loadTimeout: this.#options.loadTimeoutMs
            }
        });
        this.#worker = worker;
        worker.on('message', (message: unknown) => this.#message(worker, message));
        worker.on('error', (error: Error) => this.#fail(`crashed (${error.message})`, worker));
        worker.on('exit', () => {
            if(this.#worker === worker) this.#fail('worker exited unexpectedly', worker);
        });
        return new Promise((resolve) => {
            const timer = setTimeout(() => this.#fail('did not finish loading in time', worker), this.#options.loadTimeoutMs + 5000);
            this.#ready = (ok) => {
                clearTimeout(timer);
                this.#ready = null;
                resolve(ok);
            };
        });
    }

    call(ev: string, args: unknown[], cancellable: boolean): Promise<boolean>{
        return this.#send({ k: 'ev', ev, args, cancellable, players: this.#init.players(), entities: this.#init.entities() }, cancellable);
    }

    // new tunable values; `keys` are the ones that changed (empty: only a resync, no event)
    tunables(values: Record<string, unknown>, keys: string[]): Promise<boolean>{
        return this.#send({ k: 'tunables', values, keys }, false);
    }

    async stop(){
        const worker = this.#worker;
        if(worker === null){
            this.#state = this.#state === 'failed' ? 'failed' : 'stopped';
            return;
        }
        this.#worker = null;
        this.#state = 'stopped';
        this.#clearIntervals();
        this.#settle();
        await Promise.race([worker.terminate(), new Promise((resolve) => setTimeout(resolve, STOP_GRACE_MS))]);
    }

    #send(payload: object, wait: boolean): Promise<boolean>{
        const worker = this.#worker;
        if(worker === null || this.#state !== 'running') return Promise.resolve(false);
        const rid = ++this.#seq;
        worker.postMessage({ t: 'in', rid, payload: JSON.stringify(payload) });
        return new Promise((resolve) => {
            const timer = setTimeout(() => {
                this.#pending.delete(rid);
                resolve(false);
            }, wait ? this.#options.eventTimeoutMs : this.#options.callTimeoutMs * 2);
            this.#pending.set(rid, { resolve, timer });
        });
    }

    #settle(){
        for(const pending of this.#pending.values()){
            clearTimeout(pending.timer);
            pending.resolve(false);
        }
        this.#pending.clear();
    }

    #message(worker: Worker, message: unknown){
        if(worker !== this.#worker || typeof message !== 'object' || message === null || !('t' in message)) return;
        if(message.t === 'ready') this.#running();
        else if(message.t === 'pong') this.#lastPong = Date.now();
        else if(message.t === 'fatal') this.#fail(String('text' in message ? message.text : 'failed'), worker);
        else if(message.t === 'op' && 'op' in message) this.#op(message.op);
        else if(message.t === 'done' && 'rid' in message && typeof message.rid === 'number') this.#done(message.rid, 'result' in message ? message.result : null);
    }

    #running(){
        this.#state = 'running';
        this.#lastPong = Date.now();
        const rate = this.#definition.tickRate ?? this.#options.tickRate;
        if(rate > 0) this.#intervals.push(setInterval(() => this.#tick(), Math.round(1000 / rate)));
        this.#intervals.push(setInterval(() => this.#watch(), PING_MS));
        for(const interval of this.#intervals) interval.unref();
        this.#tickAt = Date.now();
        this.#ready?.(true);
    }

    #tick(){
        if(this.#ticking) return;
        const now = Date.now();
        const dt = now - this.#tickAt;
        this.#tickAt = now;
        this.#ticking = true;
        void this.#send({ k: 'tick', dt, players: this.#init.players(), entities: this.#init.entities() }, false).then(() => {
            this.#ticking = false;
        });
    }

    #watch(){
        const worker = this.#worker;
        if(worker === null) return;
        worker.postMessage({ t: 'ping' });
        if(Date.now() - this.#lastPong > this.#options.watchdogMs) this.#fail('stopped answering and was terminated', worker);
    }

    #done(rid: number, result: unknown){
        const pending = this.#pending.get(rid);
        if(pending === undefined) return;
        this.#pending.delete(rid);
        clearTimeout(pending.timer);
        let cancelled = false;
        if(typeof result === 'string'){
            try{
                const parsed: unknown = JSON.parse(result);
                cancelled = typeof parsed === 'object' && parsed !== null && 'c' in parsed && parsed.c === true;
            }catch{
                cancelled = false;
            }
        }
        pending.resolve(cancelled);
    }

    #op(op: unknown){
        const now = Date.now();
        if(now - this.#budgetAt >= 1000){
            if(this.#dropped > 0) this.#log(`[${this.name}] dropped ${this.#dropped} calls: more than ${this.#options.opsPerSecond} per second`);
            this.#budgetAt = now;
            this.#budget = 0;
            this.#dropped = 0;
        }
        if(++this.#budget > this.#options.opsPerSecond){
            this.#dropped++;
            return;
        }
        this.#init.onOp(this, op);
    }

    #clearIntervals(){
        for(const interval of this.#intervals) clearInterval(interval);
        this.#intervals = [];
    }

    #fail(reason: string, worker?: Worker){
        if(worker !== undefined && worker !== this.#worker) return;
        const current = this.#worker;
        this.#worker = null;
        this.#state = 'failed';
        this.#error = reason;
        this.#clearIntervals();
        this.#settle();
        this.#log(`resource "${this.name}" failed: ${reason}`);
        if(current !== null) void current.terminate();
        this.#ready?.(false);
    }
}
