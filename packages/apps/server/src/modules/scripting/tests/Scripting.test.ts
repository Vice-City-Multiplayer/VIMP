import { createScripting } from '..';
import Scripting from '../services/Scripting';
import FakeHost from './FakeHost';
import { makeRoot, until, writeResource } from './fixtures';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, describe, expect, it } from 'vitest';

const manifest = (server: string[], extra: object = {}) => JSON.stringify({ server, ...extra });

describe('Scripting', () => {
    const base = makeRoot();
    let root = '';
    let runs = 0;
    let host: FakeHost;
    let logs: string[];
    let scripting: Scripting;

    const boot = async (name: string, script: string, extra: object = {}, files: Record<string, string> = {}) => {
        writeResource(root, name, { 'resource.json': manifest(['main.js'], extra), 'main.js': script, ...files });
        await scripting.startResource(name);
    };

    afterAll(() => rmSync(base, { recursive: true, force: true }));

    afterEach(async () => {
        await scripting.stop();
    });

    const fresh = async (options = {}) => {
        root = join(base, `run${++runs}`, 'resources');
        mkdirSync(root, { recursive: true });
        host = new FakeHost();
        logs = [];
        scripting = createScripting(host, root, (line) => logs.push(line), { callTimeoutMs: 200, loadTimeoutMs: 500, eventTimeoutMs: 1000, tickRate: 50, ...options });
        await scripting.start();
    };

    it('delivers join and chat events with live player objects and honours cancel()', async () => {
        await fresh();
        await boot('chatty', `
            vimp.on('playerJoin', (p) => console.log('joined', p.name, p.position.join(','), p.health));
            vimp.on('playerChat', (p, text, cancel) => { if(text.includes('bad')) cancel(); });
        `);
        const ana = host.add(1, 'Ana');

        await host.emit({ type: 'join', player: ana });
        await until(() => logs.some((line) => line.includes('joined Ana 1,2,3 80')));

        expect(await host.emit({ type: 'chat', player: ana, text: 'hello' })).toBe(false);
        expect(await host.emit({ type: 'chat', player: ana, text: 'a bad word' })).toBe(true);
    });

    it('registers commands with the host and runs them, cancelling the default handling', async () => {
        await fresh();
        await boot('cmds', `
            vimp.registerCommand('Pos', (player, args) => player.message('at ' + player.position.join(' ') + ' ' + args.join('+')), { help: 'show position' });
        `);
        const ana = host.add(1, 'Ana');

        expect(host.commands.get('pos')).toBe('show position');
        expect(await host.emit({ type: 'command', player: ana, name: 'POS', args: ['x', 'y'] })).toBe(true);
        expect(host.systems).toEqual([{ id: 1, text: 'at 1 2 3 x+y' }]);
        expect(await host.emit({ type: 'command', player: ana, name: 'other', args: [] })).toBe(false);
        await scripting.stopResource('cmds');
        expect(host.commands.has('pos')).toBe(false);
    });

    it('lets playerCommand listeners cancel unknown commands', async () => {
        await fresh();
        await boot('watch', `vimp.on('playerCommand', (p, name, args, cancel) => { if(name === 'secret') cancel(); });`);
        const ana = host.add(1, 'Ana');

        expect(await host.emit({ type: 'command', player: ana, name: 'secret', args: [] })).toBe(true);
        expect(await host.emit({ type: 'command', player: ana, name: 'nope', args: [] })).toBe(false);
    });

    it('turns player methods and ui calls into host actions', async () => {
        await fresh();
        await boot('acts', `
            vimp.on('playerJoin', (p) => {
                p.notify('hi');
                p.teleport(1, 2, 3, 90);
                p.setHealth(100);
                p.setArmour(50);
                p.giveWeapon(0x1b06d571, 30);
                p.removeWeapons();
                p.freeze(true);
                p.spawnVehicle('ABC', [1, 2, 3]);
                p.revive();
                p.kill();
                p.message('welcome');
                p.ui.set('bar', { k: 'bar', x: 0.1, y: 0.1, w: 0.2, h: 0.02, v: 0.5 });
                p.ui.menu('m', 'Title', ['a', 'b']);
                p.ui.toast('toast!');
                p.ui.remove('bar');
                p.ui.clear();
                p.kick('bye');
                vimp.broadcast('all');
                vimp.setTime('12:30', 10);
                vimp.setWeather('RAIN');
                p.setHealth(NaN);
            });
        `);
        const ana = host.add(1, 'Ana');
        await host.emit({ type: 'join', player: ana });
        await until(() => host.kicks.length > 0 && host.worlds.length === 2);

        expect(host.actions.map((entry) => entry.action)).toEqual([
            { a: 'notify', text: 'hi' },
            { a: 'tp', p: [1, 2, 3], h: 90 },
            { a: 'health', hp: 100 },
            { a: 'health', ar: 50 },
            { a: 'weapon', w: '1b06d571', ammo: 30, equip: true },
            { a: 'strip' },
            { a: 'freeze', on: true },
            { a: 'vehicle', m: 'ABC', p: [1, 2, 3] },
            { a: 'revive' },
            { a: 'kill' }
        ]);
        expect(host.systems).toEqual([{ id: 1, text: 'welcome' }]);
        expect(host.uis.map((entry) => entry.message)).toEqual([
            { t: 'ui', op: 'set', id: 'bar', el: { k: 'bar', x: 0.1, y: 0.1, w: 0.2, h: 0.02, v: 0.5 } },
            { t: 'ui', op: 'set', id: 'm', el: { k: 'menu', title: 'Title', items: ['a', 'b'] } },
            { t: 'ui', op: 'set', id: 'toast', el: { k: 'toast', text: 'toast!' } },
            { t: 'ui', op: 'del', id: 'bar' },
            { t: 'ui', op: 'clear' }
        ]);
        expect(host.kicks).toEqual([{ id: 1, reason: 'bye' }]);
        expect(host.chats).toEqual(['all']);
        expect(host.worlds).toEqual([{ time: '12:30', speed: 10 }, { weather: 'RAIN' }]);
        expect(logs.some((line) => line.includes('ignored an invalid call'))).toBe(true);
    });

    it('feeds hit, death and ui events and ticks with player state', async () => {
        await fresh();
        await boot('events', `
            vimp.on('playerHit', (a, v, w, d, head) => console.log('hit', a.name, v.name, w, d, head));
            vimp.on('playerDeath', (v, k, w) => console.log('death', v.name, k && k.name, w));
            vimp.on('playerUiEvent', (p, id, item, closed) => console.log('ui', p.name, id, item, closed));
            vimp.on('playerLeave', (p, why) => console.log('left', p.name, why));
            let seen = false;
            vimp.on('tick', (dt) => { if(!seen && vimp.players().length === 2){ seen = true; console.log('tick', vimp.getPlayer('bo').id, vimp.getPlayer(1).name, typeof dt); } });
        `);
        const ana = host.add(1, 'Ana');
        const bob = host.add(2, 'Bob', null);

        await host.emit({ type: 'hit', attacker: ana, victim: bob, weapon: 'aa', damage: 25, head: true });
        await host.emit({ type: 'death', victim: bob, killer: ana, weapon: 'aa' });
        await host.emit({ type: 'death', victim: bob, killer: null });
        await host.emit({ type: 'ui', player: ana, id: 'menu', item: 2 });
        await host.emit({ type: 'leave', player: ana, why: 'timeout' });

        await until(() => logs.some((line) => line.includes('left Ana timeout')) && logs.some((line) => line.includes('tick 2 Ana number')));
        expect(logs.some((line) => line.includes('hit Ana Bob aa 25 true'))).toBe(true);
        expect(logs.some((line) => line.includes('death Bob Ana aa'))).toBe(true);
        expect(logs.some((line) => line.includes('death Bob null null'))).toBe(true);
        expect(logs.some((line) => line.includes('ui Ana menu 2 false'))).toBe(true);
    });

    it('routes vimp.emit between resources and reports resourceStart', async () => {
        await fresh();
        await boot('listener', `
            vimp.on('score', (who, n) => console.log('score', who, n));
            vimp.on('resourceStart', (name) => console.log('started', name));
        `);
        await boot('sender', `setTimeout(() => vimp.emit('score', 'ana', 3), 10); vimp.on('resourceStart', () => vimp.emit('resourceStart', 'forged'));`);

        await until(() => logs.some((line) => line.includes('score ana 3')));
        expect(logs.some((line) => line.includes('started sender'))).toBe(true);
        expect(logs.some((line) => line.includes('forged'))).toBe(false);
    });

    it('kills an infinite loop, logs it and keeps the host and other resources alive', async () => {
        await fresh();
        await boot('good', `vimp.on('ping', () => console.log('pong'));`);
        await boot('loopy', `vimp.on('playerJoin', () => { for(;;){} });`);
        const ana = host.add(1, 'Ana');
        const started = Date.now();

        await host.emit({ type: 'join', player: ana });
        await until(() => logs.some((line) => line.includes('"loopy" failed: an event handler ran longer than the time limit')));

        expect(Date.now() - started).toBeLessThan(3000);
        expect(scripting.status()).toEqual([
            { name: 'good', state: 'running', error: null },
            { name: 'loopy', state: 'failed', error: expect.stringContaining('time limit') }
        ]);
        await scripting.refresh();
        host.listeners.forEach(() => undefined);
        expect(await host.emit({ type: 'chat', player: ana, text: 'still alive' })).toBe(false);
    });

    it('kills a loop that runs at load time and a microtask loop', async () => {
        await fresh();
        await boot('loadloop', `while(true){}`);
        await boot('microloop', `vimp.on('playerJoin', () => { const spin = () => Promise.resolve().then(spin); spin(); });`);
        await host.emit({ type: 'join', player: host.add(1, 'Ana') });

        await until(() => logs.some((line) => line.includes('"loadloop"')) && logs.some((line) => line.includes('"microloop"')));
        expect(scripting.status().every((entry) => entry.state === 'failed')).toBe(true);
    });

    it('reports a script that throws at load without crashing, and handler errors without stopping', async () => {
        await fresh();
        await boot('syntax', `this is not javascript`);
        await boot('throws', `vimp.on('playerJoin', () => { throw new Error('boom'); }); vimp.on('playerJoin', () => console.log('second ran'));`);
        await host.emit({ type: 'join', player: host.add(1, 'Ana') });

        await until(() => logs.some((line) => line.includes('second ran')));
        expect(logs.some((line) => line.includes('"syntax" failed: could not load'))).toBe(true);
        expect(logs.some((line) => line.includes('boom'))).toBe(true);
        expect(scripting.status().find((entry) => entry.name === 'throws')?.state).toBe('running');
    });

    it('gives scripts no way to reach node', async () => {
        await fresh();
        await boot('jail', `
            const probes = {
                require: typeof require,
                process: typeof process,
                module: typeof module,
                buffer: typeof Buffer,
                global: typeof global,
                fetch: typeof fetch
            };
            let escape = 'blocked';
            try{ escape = String(this.constructor.constructor('return typeof process')()); }catch(e){ escape = 'blocked'; }
            let fn = 'blocked';
            try{ fn = String((() => {}).constructor('return typeof process')()); }catch(e){ fn = 'blocked'; }
            let ev = 'blocked';
            try{ ev = String(eval('typeof process')); }catch(e){ ev = 'blocked'; }
            let trace = 'blocked';
            try{ Error.prepareStackTrace = () => 1; }catch(e){} trace = typeof Error.prepareStackTrace;
            console.log('probe', JSON.stringify(probes), escape, fn, ev, trace);
        `);

        await until(() => logs.some((line) => line.includes('probe')));
        const line = logs.find((entry) => entry.includes('probe')) ?? '';
        expect(line).toContain('{"require":"undefined","process":"undefined","module":"undefined","buffer":"undefined","global":"undefined","fetch":"undefined"} blocked blocked blocked undefined');
    });

    it('clears timers when a resource stops', async () => {
        await fresh();
        await boot('timed', `
            let n = 0;
            setInterval(() => { n++; console.log('beat', n); }, 20);
            const gone = setTimeout(() => console.log('cancelled ran'), 20);
            clearTimeout(gone);
        `);
        await until(() => logs.some((line) => line.includes('beat 2')));
        await scripting.stopResource('timed');
        const count = logs.filter((line) => line.includes('beat')).length;
        await new Promise((resolve) => setTimeout(resolve, 150));

        expect(logs.filter((line) => line.includes('beat')).length).toBe(count);
        expect(logs.some((line) => line.includes('cancelled ran'))).toBe(false);
    });

    it('restarts a resource and runs resourceStop first', async () => {
        await fresh();
        await boot('cycle', `vimp.on('resourceStop', (name) => vimp.broadcast('stop ' + name)); vimp.broadcast('boot');`);
        await until(() => host.chats.includes('boot'));
        await scripting.restartResource('cycle');
        await until(() => host.chats.filter((text) => text === 'boot').length === 2);

        expect(host.chats).toContain('stop cycle');
    });

    it('reads config.json and persists storage to data/', async () => {
        await fresh();
        await boot('conf', `
            const config = vimp.getConfig();
            const old = vimp.storage.get('visits') || 0;
            vimp.storage.set('visits', old + 1);
            vimp.storage.set('name', config.motto);
            console.log('conf', config.motto, old, JSON.stringify(vimp.getConfig('nothing')), vimp.storage.keys().join());
        `, {}, { 'config.json': JSON.stringify({ motto: 'hi' }) });
        await until(() => logs.some((line) => line.includes('conf hi 0 null visits,name')));
        await scripting.stopResource('conf');

        expect(JSON.parse(readFileSync(join(root, '..', 'data', 'conf.json'), 'utf8'))).toEqual({ visits: 1, name: 'hi' });
        await scripting.startResource('conf');
        await until(() => logs.some((line) => line.includes('conf hi 1 ')));
    });

    it('reports a bad resource.json and keeps going', async () => {
        await fresh();
        writeResource(root, 'broken', { 'resource.json': '{"server":["missing.js"]}' });
        await scripting.refresh();

        expect(scripting.status().find((entry) => entry.name === 'broken')).toMatchObject({ state: 'failed', error: expect.stringContaining('does not exist') });
        expect(logs.some((line) => line.includes('"broken" has an invalid'))).toBe(true);
    });

    it('drops calls beyond the per-second budget', async () => {
        await fresh({ opsPerSecond: 10 });
        await boot('flood', `vimp.on('playerJoin', () => { for(let i = 0; i < 100; i++) vimp.broadcast('x' + i); });`);
        await host.emit({ type: 'join', player: host.add(1, 'Ana') });
        await until(() => host.chats.length > 0);
        await new Promise((resolve) => setTimeout(resolve, 100));

        expect(host.chats.length).toBeLessThan(15);
    });
});
