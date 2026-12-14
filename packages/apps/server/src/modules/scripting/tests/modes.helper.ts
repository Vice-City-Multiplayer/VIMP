import { createScripting } from '..';
import { HostPlayer } from '../contracts/host';
import FakeHost from './FakeHost';
import { makeRoot } from './fixtures';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PlayerState } from '@vimp/contracts/wire/messages';

const EXAMPLES = join(__dirname, '..', '..', '..', '..', '..', '..', '..', 'examples', 'resources');

const SPY = `for(const name of ['economy:add', 'arena:team']) vimp.on(name, (...args) => console.log('EVT ' + name + ' ' + JSON.stringify(args)));`;

export interface UiEl{
    k: string;
    text: string;
    items: string[];
    [key: string]: unknown;
}

export interface Booted{
    host: FakeHost;
    logs: string[];
    root: string;
    stop: () => Promise<void>;
    // replaces tunables.json; the running resources pick it up through the file watcher
    setTunables: (values: Record<string, unknown>) => void;
    add: (id: number, name: string, position?: [number, number, number], vehicle?: { bh?: number; eh?: number } | null) => HostPlayer;
    ui: (id: number, uiId: string) => UiEl | undefined;
    toasts: (id?: number) => string[];
    actions: (id: number, kind: string) => Record<string, unknown>[];
    command: (player: HostPlayer, name: string, args?: string[]) => Promise<void>;
    emitted: (name: string) => unknown[][];
}

/** Copies an example resource into a temporary root, applies a config override and a fast tick, and starts it. */
export const bootExample = async (name: string, override: Record<string, unknown> = {}, tunables?: Record<string, unknown>): Promise<Booted> => {
    const base = makeRoot();
    const root = join(base, 'resources');
    cpSync(join(EXAMPLES, name), join(root, name), { recursive: true });
    const configFile = join(root, name, 'config.json');
    const config = { ...JSON.parse(readFileSync(configFile, 'utf8')), ...override };
    writeFileSync(configFile, JSON.stringify(config));
    const manifestFile = join(root, name, 'resource.json');
    writeFileSync(manifestFile, JSON.stringify({ ...JSON.parse(readFileSync(manifestFile, 'utf8')), tickRate: 50 }));
    if(tunables !== undefined) writeFileSync(join(base, 'tunables.json'), JSON.stringify(tunables));
    mkdirSync(join(root, 'spy'));
    writeFileSync(join(root, 'spy', 'resource.json'), JSON.stringify({ server: ['main.js'] }));
    writeFileSync(join(root, 'spy', 'main.js'), SPY);
    const host = new FakeHost();
    const logs: string[] = [];
    const scripting = createScripting(host, root, (line) => logs.push(line), { tickRate: 50, callTimeoutMs: 500 });
    await scripting.start();
    const toasts = (id?: number) => host.uis
        .filter((entry) => (id === undefined || entry.id === id) && entry.message.t === 'ui' && entry.message.op === 'set' && entry.message.el.k === 'toast')
        .map((entry) => (entry.message.t === 'ui' && entry.message.op === 'set' && entry.message.el.k === 'toast' ? entry.message.el.text : ''));
    return {
        host,
        logs,
        root,
        setTunables: (values) => writeFileSync(join(base, 'tunables.json'), JSON.stringify(values)),
        stop: async () => {
            await scripting.stop();
            rmSync(base, { recursive: true, force: true });
        },
        add: (id, playerName, position = [0, 0, 0], vehicle = null) => {
            const state: PlayerState = { p: position, h: 0, m: 'abc', hp: 100 };
            if(vehicle !== null) state.veh = { m: 'aa', p: position, r: [0, 0, 0], x: { bh: vehicle.bh ?? 1000, eh: vehicle.eh ?? 1000 } };
            const player = host.add(id, playerName, state);
            return player;
        },
        ui: (id, uiId) => {
            const found = [...host.uis].reverse().find((entry) => entry.id === id && entry.message.t === 'ui' && 'id' in entry.message && entry.message.id === uiId);
            return found !== undefined && found.message.t === 'ui' && found.message.op === 'set' ? (found.message.el as unknown as UiEl) : undefined;
        },
        toasts,
        actions: (id, kind) => host.actions.filter((entry) => entry.id === id && entry.action.a === kind).map((entry) => entry.action as unknown as Record<string, unknown>),
        command: async (player, commandName, args = []) => {
            await host.emit({ type: 'command', player, name: commandName, args });
        },
        emitted: (event) => logs.filter((line) => line.startsWith('[spy] EVT ' + event + ' ')).map((line) => JSON.parse(line.slice(('[spy] EVT ' + event + ' ').length)) as unknown[])
    };
};

/** Puts a player in (or out of) a vehicle at a position, as the relay would after a state update. */
export const place = (player: HostPlayer, position: [number, number, number], vehicle: { bh?: number; eh?: number } | null | undefined = undefined) => {
    const state = player.state as PlayerState;
    state.p = position;
    if(vehicle === undefined){
        if(state.veh) state.veh.p = position;
        return;
    }
    if(vehicle === null) delete state.veh;
    else state.veh = { m: 'aa', p: position, r: [0, 0, 0], x: { bh: vehicle.bh ?? 1000, eh: vehicle.eh ?? 1000 } };
};
