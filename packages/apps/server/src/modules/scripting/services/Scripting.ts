import { HostEvent, RelayHost } from '../contracts/host';
import { ResourceStatus, ScriptingLog, ScriptingOptions } from '../contracts/resource';
import { CONFIG_FILE, readDefinition } from './definition';
import { ScriptOp } from '../contracts/ops';
import { isScriptOp } from './ops';
import ResourceRuntime from './ResourceRuntime';
import { deliveryOf, snapshotOf } from './snapshot';
import Storage from './Storage';
import Tunables from './Tunables';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const BUILT_IN = new Set(['playerJoin', 'playerLeave', 'playerChat', 'playerCommand', 'playerHit', 'playerDeath', 'playerUiEvent', 'entityCreated', 'entityDestroyed', 'ownerChanged', 'tick', 'resourceStart', 'resourceStop', 'tunablesChanged']);
const NAME = /^[A-Za-z0-9._-]{1,64}$/;
const MAX_CONFIG_BYTES = 256 * 1024;
export const ENTITY_BLOCK = 1_000_000;

export const defaultOptions = (resources: string): ScriptingOptions => ({
    dataDir: join(resources, '..', 'data'),
    tunablesFile: join(resources, '..', 'tunables.json'),
    tickRate: 5,
    callTimeoutMs: 1000,
    loadTimeoutMs: 3000,
    eventTimeoutMs: 500,
    watchdogMs: 5000,
    memoryMb: 128,
    opsPerSecond: 2000
});

export default class Scripting{
    #host: RelayHost;
    #root: string;
    #log: ScriptingLog;
    #options: ScriptingOptions;
    #runtimes = new Map<string, ResourceRuntime>();
    #errors = new Map<string, string>();
    #storages = new Map<string, Storage>();
    #commands = new Map<string, string>();
    #made = new Map<number, string>();
    #blocks = 0;
    #entityBases = new Map<string, number>();
    #unsubscribe: (() => void) | null = null;
    #tunables: Tunables;
    #unwatch: (() => void) | null = null;

    constructor(host: RelayHost, root: string, log: ScriptingLog, options: Partial<ScriptingOptions> = {}){
        this.#host = host;
        this.#root = root;
        this.#log = log;
        this.#options = { ...defaultOptions(root), ...options };
        this.#tunables = new Tunables(this.#options.tunablesFile, log);
    }

    get tunables(){
        return this.#tunables;
    }

    async start(){
        this.#unsubscribe ??= this.#host.onEvent((event) => this.#deliver(event));
        this.#tunables.start();
        this.#unwatch ??= this.#tunables.onChange((keys) => {
            const values = this.#tunables.values();
            for(const runtime of this.#runtimes.values()) void runtime.tunables(values, keys);
        });
        await this.refresh();
    }

    async stop(){
        this.#unsubscribe?.();
        this.#unsubscribe = null;
        this.#unwatch?.();
        this.#unwatch = null;
        this.#tunables.stop();
        for(const name of Array.from(this.#runtimes.keys())) await this.stopResource(name);
    }

    async refresh(){
        const names = this.#scan();
        await Promise.all(names.filter((name) => !this.#runtimes.has(name)).map((name) => this.startResource(name)));
    }

    status(): ResourceStatus[]{
        const running = [...this.#runtimes.values()].map((runtime) => ({ name: runtime.name, state: runtime.state, error: runtime.error }));
        const failed = [...this.#errors].filter(([name]) => !this.#runtimes.has(name)).map(([name, error]) => ({ name, state: 'failed' as const, error }));
        return [...running, ...failed].sort((a, b) => a.name.localeCompare(b.name));
    }

    async startResource(name: string): Promise<boolean>{
        if(!NAME.test(name)) return false;
        if(this.#runtimes.get(name)?.state === 'running') return true;
        const result = readDefinition(this.#root, name);
        if(!result.ok){
            this.#errors.set(name, result.error);
            this.#log(`resource "${name}" has an invalid ${'resource.json'}: ${result.error}`);
            return false;
        }
        if(result.definition.server.length === 0){
            this.#log(`resource "${name}" has no server scripts`);
            return false;
        }
        this.#errors.delete(name);
        const storage = this.#storages.get(name) ?? new Storage(this.#options.dataDir, name, this.#log);
        this.#storages.set(name, storage);
        const entityBase = ++this.#blocks * ENTITY_BLOCK;
        this.#entityBases.set(name, entityBase);
        const runtime = new ResourceRuntime(result.definition, this.#options, {
            configs: this.#configs(),
            storage: storage.data,
            tunables: () => this.#tunables.values(),
            players: () => this.#host.players().map((player, _index, all) => snapshotOf(player, all)),
            entityBase,
            entities: () => this.#entitiesOf(name),
            onOp: (source, op) => this.#op(source, op)
        }, this.#log);
        this.#runtimes.set(name, runtime);
        if(!await runtime.start()){
            this.#runtimes.delete(name);
            this.#errors.set(name, runtime.error ?? 'failed to start');
            this.#forget(name);
            return false;
        }
        this.#log(`resource "${name}" started (${result.definition.server.length} scripts)`);
        await this.#broadcast('resourceStart', [name]);
        return true;
    }

    async stopResource(name: string): Promise<boolean>{
        const runtime = this.#runtimes.get(name);
        if(runtime === undefined) return false;
        await this.#broadcast('resourceStop', [name]);
        this.#host.destroyEntitiesBy?.(name);
        for(const [id, maker] of Array.from(this.#made)) if(maker === name) this.#made.delete(id);
        this.#runtimes.delete(name);
        await runtime.stop();
        this.#storages.get(name)?.flush();
        this.#forget(name);
        this.#log(`resource "${name}" stopped`);
        return true;
    }

    async restartResource(name: string): Promise<boolean>{
        await this.stopResource(name);
        return this.startResource(name);
    }

    #scan(): string[]{
        if(this.#root === '' || !existsSync(this.#root)) return [];
        return readdirSync(this.#root, { withFileTypes: true })
            .filter((entry) => entry.isDirectory() && NAME.test(entry.name))
            .map((entry) => entry.name)
            .filter((name) => {
                const result = readDefinition(this.#root, name);
                if(!result.ok){
                    this.#errors.set(name, result.error);
                    this.#log(`resource "${name}" has an invalid resource.json: ${result.error}`);
                    return false;
                }
                return result.definition.server.length > 0;
            })
            .sort();
    }

    #configs(): Record<string, unknown>{
        const configs: Record<string, unknown> = {};
        for(const name of this.#scan()){
            try{
                const raw = readFileSync(join(this.#root, name, CONFIG_FILE), 'utf8');
                if(raw.length <= MAX_CONFIG_BYTES) configs[name] = JSON.parse(raw);
            }catch{
                continue;
            }
        }
        return configs;
    }

    #forget(name: string){
        for(const [command, owner] of Array.from(this.#commands)){
            if(owner !== name) continue;
            this.#commands.delete(command);
            this.#host.unregisterCommand?.(command);
        }
    }

    async #broadcast(ev: string, args: unknown[]){
        await Promise.all([...this.#runtimes.values()].map((runtime) => runtime.call(ev, args, false)));
    }

    async #deliver(event: HostEvent): Promise<boolean>{
        const delivery = deliveryOf(event, this.#host.players());
        const results = await Promise.all([...this.#runtimes.values()].map((runtime) => runtime.call(delivery.ev, delivery.args, delivery.cancellable)));
        return delivery.cancellable && results.some(Boolean);
    }

    #op(source: ResourceRuntime, raw: unknown){
        if(!isScriptOp(raw)){
            this.#log(`[${source.name}] ignored an invalid call: ${JSON.stringify(raw)?.slice(0, 200)}`);
            return;
        }
        const op = raw;
        switch(op.op){
            case 'log':
                this.#log(`[${source.name}] ${op.level === 'log' ? '' : `${op.level}: `}${op.text}`);
                return;
            case 'broadcast':
                this.#host.broadcastChat(op.text);
                return;
            case 'world':
                this.#host.setWorld(op.change);
                return;
            case 'emit':
                if(BUILT_IN.has(op.name)) return;
                void this.#broadcast(op.name, op.args);
                return;
            case 'store':
                this.#storages.get(source.name)?.set(op.key, op.value);
                return;
            case 'command':
                this.#command(source, op.name, op.help);
                return;
            case 'tunable':
                this.#setTunable(source, op.key, op.value);
                return;
            case 'ecreate':
            case 'edestroy':
            case 'emove':
                this.#entity(source, op);
                return;
            default:
                break;
        }
        if(this.#host.player(op.id) === undefined) return;
        if(op.op === 'msg') this.#host.systemMessage(op.id, op.text);
        else if(op.op === 'kick') this.#host.kick(op.id, op.reason);
        else if(op.op === 'act') this.#host.sendAction(op.id, op.action);
        else if(op.op === 'look') this.#host.setLook(op.id, op.look);
        else this.#host.sendUi(op.id, op.message);
    }

    #entitiesOf(name: string){
        const list = this.#host.entities?.() ?? [];
        return list.filter((entity) => this.#made.get(entity.id) === name);
    }

    #entity(source: ResourceRuntime, op: Extract<ScriptOp, { op: 'ecreate' | 'edestroy' | 'emove' }>){
        if(op.op === 'ecreate'){
            const base = Math.floor(op.id / ENTITY_BLOCK) * ENTITY_BLOCK;
            const mine = this.#made.get(op.id) === undefined && this.#entityBases.get(source.name) === base;
            if(!mine || this.#host.createEntity?.({ id: op.id, type: op.ty, model: op.m, p: op.p, h: op.h, fixed: op.fixed === true, maker: source.name }) !== true){
                this.#log(`[${source.name}] could not create entity ${op.id}`);
                return;
            }
            this.#made.set(op.id, source.name);
            return;
        }
        if(this.#made.get(op.id) !== source.name) return;
        if(op.op === 'edestroy'){
            this.#host.destroyEntity?.(op.id);
            this.#made.delete(op.id);
        }else{
            this.#host.moveEntity?.(op.id, op.p, op.h);
        }
    }

    #setTunable(source: ResourceRuntime, key: string, json: string){
        let result: { ok: boolean; error?: string };
        try{
            result = this.#tunables.set(key, JSON.parse(json));
        }catch{
            result = { ok: false, error: 'the value is not valid JSON' };
        }
        if(result.ok) return;
        this.#log(`[${source.name}] tunables.set("${key}") refused: ${result.error ?? 'unknown error'}`);
        // the script already applied the value locally: give it the real ones back
        void source.tunables(this.#tunables.values(), []);
    }

    #command(source: ResourceRuntime, name: string, help: string){
        const owner = this.#commands.get(name);
        if(owner !== undefined && owner !== source.name){
            this.#log(`[${source.name}] command /${name} is already registered by "${owner}"`);
            return;
        }
        this.#commands.set(name, source.name);
        this.#host.registerCommand(name, help);
    }
}
