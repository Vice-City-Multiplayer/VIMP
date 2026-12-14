import { createScripting } from '..';
import { runConsole } from '../services/console';
import { parseTunables } from '../services/tunableTree';
import Scripting from '../services/Scripting';
import FakeHost from './FakeHost';
import { makeRoot, until, writeResource } from './fixtures';
import { mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, describe, expect, it } from 'vitest';

const SCRIPT = `
vimp.on('tunablesChanged', (keys) => vimp.broadcast('CHG ' + JSON.stringify(keys)));
vimp.registerCommand('t', (player, args) => vimp.broadcast('GET ' + JSON.stringify(vimp.tunables.get(args[0], 'fb'))));
vimp.registerCommand('all', () => vimp.broadcast('ALL ' + JSON.stringify(vimp.tunables.all())));
vimp.registerCommand('s', (player, args) => {
    try{
        vimp.tunables.set(args[0], JSON.parse(args[1]));
        vimp.broadcast('SET ' + JSON.stringify(vimp.tunables.get(args[0])));
    }catch(error){
        vimp.broadcast('ERR ' + error.message);
    }
});
vimp.registerCommand('emit', () => vimp.emit('tunablesChanged', ['fake']));
`;

describe('tunables', () => {
    const base = makeRoot();
    let runs = 0;
    let dir = '';
    let file = '';
    let host: FakeHost;
    let logs: string[];
    let scripting: Scripting;

    afterAll(() => rmSync(base, { recursive: true, force: true }));
    afterEach(async () => {
        await scripting.stop();
    });

    const boot = async (initial?: string) => {
        dir = join(base, `run${++runs}`);
        const root = join(dir, 'resources');
        mkdirSync(root, { recursive: true });
        file = join(dir, 'tunables.json');
        if(initial !== undefined) writeFileSync(file, initial);
        writeResource(root, 'tun', { 'resource.json': JSON.stringify({ server: ['main.js'] }), 'main.js': SCRIPT });
        host = new FakeHost();
        logs = [];
        scripting = createScripting(host, root, (line) => logs.push(line), { tickRate: 0, tunablesFile: file });
        await scripting.start();
        host.add(1, 'Ann');
    };

    const say = async (name: string, ...args: string[]) => {
        await host.emit({ type: 'command', player: host.roster.get(1)!, name, args });
    };

    const last = (prefix: string) => host.chats.filter((line) => line.startsWith(prefix)).at(-1);

    it('loads nested and flat keys and answers get with a fallback', async () => {
        await boot(JSON.stringify({ economy: { killReward: 250, pay: { max: 9 } }, 'race.prizes': [{ amount: 1 }], name: 'x', on: true }));
        await say('t', 'economy.killReward');
        expect(last('GET')).toBe('GET 250');
        await say('t', 'economy.pay.max');
        expect(last('GET')).toBe('GET 9');
        await say('t', 'race.prizes');
        expect(last('GET')).toBe('GET [{"amount":1}]');
        await say('t', 'missing.key');
        expect(last('GET')).toBe('GET "fb"');
        await say('all');
        expect(JSON.parse(last('ALL')!.slice(4))).toEqual({ 'economy.killReward': 250, 'economy.pay.max': 9, 'race.prizes': [{ amount: 1 }], name: 'x', on: true });
    });

    it('works without a file and falls back everywhere', async () => {
        await boot();
        await say('t', 'a.b');
        expect(last('GET')).toBe('GET "fb"');
        expect(logs.some((line) => line.includes('broken'))).toBe(false);
    });

    it('hot reloads when the file changes and fires tunablesChanged with the changed keys', async () => {
        await boot(JSON.stringify({ a: 1, b: { c: 2 }, gone: 5 }));
        writeFileSync(file, JSON.stringify({ a: 1, b: { c: 3 }, added: true }));
        await until(() => last('CHG') !== undefined);
        expect(JSON.parse(last('CHG')!.slice(4))).toEqual(['added', 'b.c', 'gone']);
        await say('t', 'b.c');
        expect(last('GET')).toBe('GET 3');
        await say('t', 'gone');
        expect(last('GET')).toBe('GET "fb"');
    });

    it('picks up a file created after the server started', async () => {
        await boot();
        writeFileSync(file, '{"late": 7}');
        await until(() => last('CHG') !== undefined);
        await say('t', 'late');
        expect(last('GET')).toBe('GET 7');
    });

    it('keeps the previous values when the file is broken and recovers when it is fixed', async () => {
        await boot('{"a": 1}');
        writeFileSync(file, '{"a": 2,');
        await until(() => logs.some((line) => line.includes('broken')));
        await say('t', 'a');
        expect(last('GET')).toBe('GET 1');
        expect(host.chats.some((line) => line.startsWith('CHG'))).toBe(false);
        writeFileSync(file, '{"a": 2}');
        await until(() => last('CHG') !== undefined);
        await say('t', 'a');
        expect(last('GET')).toBe('GET 2');
    });

    it('treats invalid values as a broken file', async () => {
        await boot('{"a": 1}');
        writeFileSync(file, '{"a": null}');
        await until(() => logs.some((line) => line.includes('broken')));
        await say('t', 'a');
        expect(last('GET')).toBe('GET 1');
        expect(parseTunables('{"a": [1, "x", [true]]}').ok).toBe(true);
        expect(parseTunables('{"a b": 1}').ok).toBe(false);
        expect(parseTunables('{"__proto__": 1}').ok).toBe(false);
        expect(parseTunables('[1]').ok).toBe(false);
        expect(parseTunables(`{"a": "${'x'.repeat(300 * 1024)}"}`).ok).toBe(false);
    });

    it('set writes the file atomically, updates the script at once and fires the event once', async () => {
        await boot(JSON.stringify({ economy: { killReward: 100 } }));
        await say('s', 'economy.killReward', '300');
        expect(last('SET')).toBe('SET 300');
        await until(() => existsSync(file) && JSON.parse(readFileSync(file, 'utf8')).economy.killReward === 300);
        await until(() => last('CHG') !== undefined);
        expect(JSON.parse(last('CHG')!.slice(4))).toEqual(['economy.killReward']);
        await say('s', 'new.group.value', '[1,2]');
        expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ economy: { killReward: 300 }, new: { group: { value: [1, 2] } } });
        expect(existsSync(`${file}.tmp`)).toBe(false);
        await new Promise((resolve) => setTimeout(resolve, 400));
        expect(host.chats.filter((line) => line.startsWith('CHG')).length).toBe(2);
    });

    it('set creates the file when there is none and writes onto an existing flat key', async () => {
        await boot();
        await say('s', 'x.y', '1');
        await until(() => existsSync(file));
        expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ x: { y: 1 } });
        writeFileSync(file, '{"flat.key": 1}');
        await until(() => last('CHG') !== undefined);
        await say('s', 'flat.key', '2');
        await until(() => JSON.parse(readFileSync(file, 'utf8'))['flat.key'] === 2);
    });

    it('rejects bad keys and values in the script and does not touch the file', async () => {
        await boot('{"a": 1}');
        await say('s', 'bad key', '1');
        expect(last('ERR')).toContain('bad tunable key');
        await say('s', 'a', 'null');
        expect(last('ERR')).toContain('bad tunable value');
        await say('s', 'a', '{"x":1}');
        expect(last('ERR')).toContain('bad tunable value');
        expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ a: 1 });
    });

    it('refuses to set over a broken file and gives the script the real values back', async () => {
        await boot('{"a": 1}');
        writeFileSync(file, '{"a": ');
        await until(() => logs.some((line) => line.includes('broken')));
        await say('s', 'a', '5');
        await until(() => logs.some((line) => line.includes('refused')));
        // the script applied 5 at once; the server's resync puts the real value back
        const end = Date.now() + 3000;
        for(;;){
            await say('t', 'a');
            if(last('GET') === 'GET 1') break;
            expect(Date.now()).toBeLessThan(end);
            await new Promise((resolve) => setTimeout(resolve, 20));
        }
    });

    it('does not let scripts raise tunablesChanged themselves', async () => {
        await boot();
        await say('emit');
        await new Promise((resolve) => setTimeout(resolve, 100));
        expect(last('CHG')).toBeUndefined();
    });

    it('serves the console commands', async () => {
        await boot('{"a": {"b": 1}, "s": "text"}');
        expect(await runConsole(scripting, 'tunables')).toEqual(['a.b = 1', 's = "text"']);
        expect(await runConsole(scripting, 'tunable get a.b')).toEqual(['a.b = 1']);
        expect((await runConsole(scripting, 'tunable get nope'))[0]).toContain('not set');
        expect(await runConsole(scripting, 'tunable set s "two words"')).toEqual(['s = "two words"']);
        const refused = await runConsole(scripting, 'tunable set a.b {oops');
        expect(refused[0]).toContain('usage');
        const bad = await runConsole(scripting, 'tunable set a.b null');
        expect(bad[0]).toContain('refused');
        expect(JSON.parse(readFileSync(file, 'utf8')).s).toBe('two words');
        writeFileSync(file, '{"z": 1}');
        expect((await runConsole(scripting, 'tunables reload'))[0]).toContain('3 changed');
        expect(await runConsole(scripting, 'tunables')).toEqual(['z = 1']);
    });

    it('a resource started later sees the current values', async () => {
        await boot('{"a": 4}');
        writeResource(join(dir, 'resources'), 'later', { 'resource.json': JSON.stringify({ server: ['main.js'] }), 'main.js': "vimp.on('resourceStart', (n) => { if(n === 'later') vimp.broadcast('LATER ' + vimp.tunables.get('a')); });" });
        await scripting.startResource('later');
        await until(() => last('LATER') !== undefined);
        expect(last('LATER')).toBe('LATER 4');
    });
});
