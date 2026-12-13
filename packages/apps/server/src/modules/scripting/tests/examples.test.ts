import { createScripting } from '..';
import FakeHost from './FakeHost';
import { makeRoot, until } from './fixtures';
import { cpSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

const EXAMPLES = join(__dirname, '..', '..', '..', '..', '..', '..', '..', 'examples', 'resources');

describe('example resources', () => {
    const base = makeRoot();
    const root = join(base, 'resources');
    afterAll(() => rmSync(base, { recursive: true, force: true }));

    it('hello and deathmatch run end to end', async () => {
        cpSync(EXAMPLES, root, { recursive: true });
        writeFileSync(join(root, 'deathmatch', 'config.json'), JSON.stringify({ weapon: '1b06d571', ammo: 50, respawnMs: 50, spawn: [5, 6, 7] }));
        const host = new FakeHost();
        const logs: string[] = [];
        const scripting = createScripting(host, root, (line) => logs.push(line), { tickRate: 50 });
        await scripting.start();

        const ana = host.add(1, 'Ana');
        const bob = host.add(2, 'Bob');
        await host.emit({ type: 'join', player: ana });
        await host.emit({ type: 'join', player: bob });
        await until(() => host.systems.some((entry) => entry.id === 2 && entry.text.includes('Free for all')));
        expect(host.systems.some((entry) => entry.text.startsWith('Welcome to the server, Bob'))).toBe(true);

        await host.emit({ type: 'command', player: ana, name: 'pos', args: [] });
        await until(() => host.systems.some((entry) => entry.text.startsWith('You are at 1.0, 2.0, 3.0')));

        await host.emit({ type: 'death', victim: bob, killer: ana, weapon: 'aa' });
        await until(() => host.actions.some((entry) => entry.id === 2 && entry.action.a === 'revive'));
        expect(host.actions.find((entry) => entry.action.a === 'revive')?.action).toEqual({ a: 'revive', p: [5, 6, 7] });
        expect(host.chats).toContain('Ana killed Bob');
        expect(host.uis.some((entry) => entry.message.t === 'ui' && entry.message.op === 'set' && entry.message.el.k === 'text' && entry.message.el.text === 'Kills: 1')).toBe(true);

        await host.emit({ type: 'command', player: ana, name: 'heal', args: [] });
        await until(() => host.actions.some((entry) => entry.action.a === 'notify'));
        expect(logs.filter((line) => line.includes('error'))).toEqual([]);
        await scripting.stop();
    });
});
