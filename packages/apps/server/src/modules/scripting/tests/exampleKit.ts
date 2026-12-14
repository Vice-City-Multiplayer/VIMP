import { createScripting } from '..';
import FakeHost from './FakeHost';
import { makeRoot, until, writeResource } from './fixtures';
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const EXAMPLES = join(__dirname, '..', '..', '..', '..', '..', '..', '..', 'examples', 'resources');

// A tiny resource for tests: `/emit <event> <args...>` raises a custom event (numbers become numbers) and every
// event listed in `watch` is written to the chat as `EV <event> <json args>`.
const probe = (watch: string[]) => `
for(const ev of ${JSON.stringify(watch)}){
    vimp.on(ev, (...args) => vimp.broadcast('EV ' + ev + ' ' + JSON.stringify(args)));
}
vimp.registerCommand('emit', (player, args) => {
    vimp.emit(args[0], ...args.slice(1).map((word) => (/^-?[0-9]+$/.test(word) ? Number(word) : word === 'null' ? null : word)));
});
`;

export interface KitOptions{
    resources: string[];
    // reuse the folder of an earlier kit (same data), nothing is copied again
    base?: string;
    watch?: string[];
    // merged over the example config.json of a resource
    config?: Record<string, Record<string, unknown>>;
    // script run before the resource's own files, in the same scope (e.g. to seed Math.random)
    prelude?: Record<string, string>;
    extra?: Record<string, Record<string, string>>;
    // written to tunables.json (next to the resources folder) before the scripting starts
    tunables?: Record<string, unknown>;
}

export const startKit = async (options: KitOptions) => {
    const base = options.base ?? makeRoot();
    const root = join(base, 'resources');
    if(options.base === undefined){
        for(const name of options.resources) cpSync(join(EXAMPLES, name), join(root, name), { recursive: true });
        for(const [name, patch] of Object.entries(options.config ?? {})){
            const file = join(root, name, 'config.json');
            writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), ...patch }));
        }
        for(const [name, code] of Object.entries(options.prelude ?? {})){
            const file = join(root, name, 'resource.json');
            const definition = JSON.parse(readFileSync(file, 'utf8'));
            writeFileSync(join(root, name, 'prelude.js'), code);
            writeFileSync(file, JSON.stringify({ ...definition, server: ['prelude.js', ...definition.server] }));
        }
        for(const [name, files] of Object.entries(options.extra ?? {})) writeResource(root, name, files);
        if(options.tunables !== undefined) writeFileSync(join(base, 'tunables.json'), JSON.stringify(options.tunables));
        writeResource(root, 'probe', {
            'resource.json': JSON.stringify({ version: '1.0.0', server: ['main.js'] }),
            'main.js': probe(options.watch ?? [])
        });
    }
    const host = new FakeHost();
    const logs: string[] = [];
    const scripting = createScripting(host, root, (line) => logs.push(line), { tickRate: 50 });
    await scripting.start();

    const events = (name: string): unknown[][] => host.chats
        .filter((line) => line.startsWith(`EV ${name} `))
        .map((line) => JSON.parse(line.slice(`EV ${name} `.length)) as unknown[]);

    return {
        host,
        logs,
        root,
        base,
        tunablesFile: join(base, 'tunables.json'),
        setTunables: (values: Record<string, unknown>) => writeFileSync(join(base, 'tunables.json'), JSON.stringify(values)),
        events,
        join: async (id: number, name: string, state?: Parameters<FakeHost['add']>[2]) => {
            const player = host.add(id, name, state);
            await host.emit({ type: 'join', player });
            return player;
        },
        leave: async (id: number) => {
            const player = host.roster.get(id);
            if(player === undefined) return;
            await host.emit({ type: 'leave', player, why: 'quit' });
            host.roster.delete(id);
        },
        command: async (id: number, name: string, ...args: string[]) => {
            const player = host.roster.get(id);
            if(player === undefined) throw new Error('no such player');
            await host.emit({ type: 'command', player, name, args });
        },
        emit: async (id: number, event: string, ...args: (string | number | null)[]) => {
            const player = host.roster.get(id);
            if(player === undefined) throw new Error('no such player');
            await host.emit({ type: 'command', player, name: 'emit', args: [event, ...args.map(String)] });
        },
        said: (id: number) => host.systems.filter((entry) => entry.id === id).map((entry) => entry.text),
        waitEvents: (name: string, count: number) => until(() => events(name).length >= count),
        stop: async (keep = false) => {
            await scripting.stop();
            if(!keep) rmSync(base, { recursive: true, force: true });
        }
    };
};

export const pause = (ms = 150) => new Promise((resolve) => setTimeout(resolve, ms));

export { until };
