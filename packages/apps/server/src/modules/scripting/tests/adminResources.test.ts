import { createScripting } from '..';
import Scripting from '../services/Scripting';
import FakeHost from './FakeHost';
import { makeRoot, until, writeResource } from './fixtures';
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, describe, expect, it } from 'vitest';

const EXAMPLES = join(__dirname, '..', '..', '..', '..', '..', '..', '..', 'examples', 'resources');

const ADMIN_CONFIG = {
    roles: { admin: ['Root'], mod: ['Mia'] },
    chat: { maxMessages: 3, windowMs: 60000, repeatLimit: 1, repeatWindowMs: 60000, exemptStaff: true, blockedWords: ['badword'] }
};

describe('admin and welcome resources', () => {
    const base = makeRoot();
    let runs = 0;
    let root = '';
    let host: FakeHost;
    let logs: string[];
    let scripting: Scripting;

    afterAll(() => rmSync(base, { recursive: true, force: true }));
    afterEach(async () => {
        await scripting.stop();
    });

    const prepare = () => {
        root = join(base, `run${++runs}`, 'resources');
        mkdirSync(root, { recursive: true });
        for(const name of ['admin', 'welcome']) cpSync(join(EXAMPLES, name), join(root, name), { recursive: true });
        writeFileSync(join(root, 'admin', 'config.json'), JSON.stringify(ADMIN_CONFIG));
    };

    const boot = async () => {
        host = new FakeHost();
        logs = [];
        scripting = createScripting(host, root, (line) => logs.push(line), { callTimeoutMs: 500, loadTimeoutMs: 2000, tickRate: 50 });
        await scripting.start();
    };

    const fresh = async () => {
        prepare();
        await boot();
    };

    const say = (id: number, text: string) => host.emit({ type: 'chat', player: host.roster.get(id)!, text });
    const run = async (id: number, name: string, args: string[] = []) => {
        const before = host.systems.length;
        await host.emit({ type: 'command', player: host.roster.get(id)!, name, args });
        return before;
    };
    const told = (id: number, part: string) => host.systems.some((entry) => entry.id === id && entry.text.includes(part));

    it('answers no permission to plain players and protects admins from mods', async () => {
        await fresh();
        host.add(1, 'Root');
        host.add(2, 'Mia');
        host.add(3, 'Pete');
        for(const id of [1, 2, 3]) await host.emit({ type: 'join', player: host.roster.get(id)! });

        await run(3, 'kick', ['Mia']);
        await until(() => told(3, 'no permission'));
        await run(3, 'ban', ['Mia']);
        await run(3, 'mute', ['Mia']);
        await run(3, 'bring', ['Mia']);
        await run(3, 'goto', ['Mia']);
        await run(3, 'setrole', ['Pete', 'admin']);
        await until(() => host.systems.filter((entry) => entry.id === 3 && entry.text.includes('no permission')).length === 6);
        expect(host.kicks).toEqual([]);
        expect(host.actions).toEqual([]);

        await run(2, 'kick', ['Root']);
        await run(2, 'ban', ['Root']);
        await run(2, 'mute', ['Root']);
        await run(2, 'bring', ['Root']);
        await until(() => host.systems.filter((entry) => entry.id === 2 && entry.text.includes('protected')).length === 4);
        await run(2, 'setrole', ['Pete', 'admin']);
        await until(() => told(2, 'no permission'));
        expect(host.kicks).toEqual([]);

        await run(2, 'kick', ['Pete', 'being', 'loud']);
        await until(() => host.kicks.length === 1);
        expect(host.kicks[0]).toEqual({ id: 3, reason: 'Kicked: being loud' });
        expect(logs.some((line) => line.includes('Mia (mod) kicked Pete: being loud'))).toBe(true);
    });

    it('lets an admin set roles at runtime and lists staff', async () => {
        await fresh();
        host.add(1, 'Root');
        host.add(2, 'Pete');
        for(const id of [1, 2]) await host.emit({ type: 'join', player: host.roster.get(id)! });

        await run(1, 'setrole', ['Pete', 'mod']);
        await until(() => told(2, 'Your role is now mod'));
        await run(2, 'staff');
        await until(() => told(2, 'Root (admin), Pete (mod)'));
        await run(1, 'setrole', ['Pete', 'player']);
        await until(() => told(2, 'Your role is now player'));
        await run(2, 'kick', ['Root']);
        await until(() => told(2, 'no permission'));
        await run(1, 'setrole', ['Pete', 'boss']);
        await until(() => told(1, 'Usage: /setrole'));
    });

    it('keeps bans in storage and kicks the banned player on rejoin, even after a restart', async () => {
        await fresh();
        host.add(1, 'Root');
        host.add(2, 'Pete');
        for(const id of [1, 2]) await host.emit({ type: 'join', player: host.roster.get(id)! });

        await run(1, 'ban', ['Pete', 'cheating']);
        await until(() => host.kicks.length === 1);
        expect(host.kicks[0].reason).toBe('Banned permanently: cheating');
        await host.emit({ type: 'leave', player: host.roster.get(2)!, why: 'kicked' });
        host.roster.delete(2);

        const again = host.add(5, 'pete');
        await host.emit({ type: 'join', player: again });
        await until(() => host.kicks.length === 2);
        expect(host.kicks[1]).toEqual({ id: 5, reason: 'Banned permanently: cheating' });

        await scripting.stop();
        await boot();
        const third = host.add(6, 'Pete');
        await host.emit({ type: 'join', player: third });
        await until(() => host.kicks.length === 1);
        expect(host.kicks[0].id).toBe(6);

        host.add(1, 'Root');
        await run(1, 'unban', ['Pete']);
        await until(() => told(1, 'no longer banned'));
        host.roster.delete(6);
        await host.emit({ type: 'join', player: host.add(7, 'Pete') });
        await run(1, 'unban', ['Pete']);
        await until(() => told(1, 'is not banned'));
        expect(host.kicks).toHaveLength(1);
    });

    it('bans offline names with a duration that expires', async () => {
        await fresh();
        host.add(1, 'Root');
        await host.emit({ type: 'join', player: host.roster.get(1)! });
        await run(1, 'ban', ['Ghost', '1', 'afk']);
        await until(() => told(1, 'Ghost is banned for another 1 min'));
        await host.emit({ type: 'join', player: host.add(2, 'Ghost') });
        await until(() => host.kicks.length === 1);
        expect(host.kicks[0].reason).toBe('Banned for another 1 min: afk');

        await scripting.stop();
        writeFileSync(join(root, '..', 'data', 'admin.json'), JSON.stringify({ bans: { ghost: { name: 'Ghost', reason: 'afk', by: 'Root', until: Date.now() - 1000 } } }));
        await boot();
        await host.emit({ type: 'join', player: host.add(3, 'Ghost') });
        await run(3, 'staff');
        await until(() => told(3, 'No staff online'));
        expect(host.kicks).toEqual([]);
    });

    it('cancels chat from muted players until unmuted', async () => {
        await fresh();
        host.add(1, 'Mia');
        host.add(2, 'Pete');
        for(const id of [1, 2]) await host.emit({ type: 'join', player: host.roster.get(id)! });

        expect(await say(2, 'hello')).toBe(false);
        await run(1, 'mute', ['Pete', '5', 'trolling']);
        await until(() => told(2, 'You were muted for another 5 min: trolling'));
        expect(await say(2, 'anyone there?')).toBe(true);
        await until(() => told(2, 'You are muted'));
        expect(await say(1, 'staff can talk')).toBe(false);

        await run(1, 'unmute', ['Pete']);
        await until(() => told(2, 'You can talk again'));
        expect(await say(2, 'thanks')).toBe(false);
    });

    it('filters spam, repeated text and blocked words, with a reason', async () => {
        await fresh();
        host.add(1, 'Mia');
        host.add(2, 'Pete');
        for(const id of [1, 2]) await host.emit({ type: 'join', player: host.roster.get(id)! });

        expect(await say(2, 'first')).toBe(false);
        expect(await say(2, 'FIRST  ')).toBe(true);
        await until(() => told(2, 'do not repeat'));
        expect(await say(2, 'second')).toBe(false);
        expect(await say(2, 'third')).toBe(false);
        expect(await say(2, 'fourth')).toBe(true);
        await until(() => told(2, 'Slow down'));

        expect(await say(1, 'you badword!')).toBe(false);
        for(let i = 0; i < 6; i++) expect(await say(1, `staff line ${i}`)).toBe(false);

        host.add(3, 'Sam');
        await host.emit({ type: 'join', player: host.roster.get(3)! });
        expect(await say(3, 'what a badword!')).toBe(true);
        await until(() => told(3, 'not allowed'));
        expect(await say(3, 'badwords are fine as a different word')).toBe(false);
    });

    it('forgets spam history when a player leaves', async () => {
        await fresh();
        host.add(2, 'Pete');
        await host.emit({ type: 'join', player: host.roster.get(2)! });
        for(const text of ['a', 'b', 'c']) await say(2, text);
        expect(await say(2, 'd')).toBe(true);
        await host.emit({ type: 'leave', player: host.roster.get(2)!, why: 'left' });
        host.roster.delete(2);
        await host.emit({ type: 'join', player: host.add(2, 'Pete') });
        expect(await say(2, 'again')).toBe(false);
    });

    it('teleports staff to targets and targets to staff', async () => {
        await fresh();
        host.add(1, 'Mia', { p: [10, 20, 30], h: 45, m: 'abc', hp: 80 });
        host.add(2, 'Pete', { p: [100, 200, 300], h: 180, m: 'abc', hp: 80 });
        for(const id of [1, 2]) await host.emit({ type: 'join', player: host.roster.get(id)! });

        await run(1, 'goto', ['Pete']);
        await until(() => host.actions.length === 1);
        expect(host.actions[0]).toEqual({ id: 1, action: { a: 'tp', p: [101.5, 200, 300], h: 180 } });
        await run(1, 'tp', ['Pete']);
        await until(() => host.actions.length === 2);
        await run(1, 'bring', ['Pete']);
        await until(() => host.actions.length === 3);
        expect(host.actions[2]).toEqual({ id: 2, action: { a: 'tp', p: [11.5, 20, 30], h: 45 } });

        await run(2, 'goto', ['Mia']);
        await until(() => told(2, 'no permission'));
        await run(1, 'goto', ['Nobody']);
        await until(() => told(1, 'No player matches'));
        expect(host.actions).toHaveLength(3);
    });

    it('answers the admin:isStaff handshake for other resources', async () => {
        await fresh();
        writeResource(root, 'world', {
            'resource.json': JSON.stringify({ server: ['main.js'] }),
            'main.js': `
                vimp.on('admin:staff', (id, name, role) => console.log('staff-reply', id, name, role));
                vimp.on('resourceStart', (name) => {
                    if(name !== 'world') return;
                    vimp.emit('admin:isStaff', 'r1', 'Root');
                    vimp.emit('admin:isStaff', 'r2', 'Mia');
                    vimp.emit('admin:isStaff', 'r3', 'Pete');
                });
            `
        });
        await scripting.startResource('world');
        await until(() => ['r1 Root admin', 'r2 Mia mod', 'r3 Pete null'].every((part) => logs.some((line) => line.includes(`staff-reply ${part}`))));
    });

    it('welcomes players with a toast, a chat line and a menu, and remembers them', async () => {
        await fresh();
        const ana = host.add(1, 'Ana');
        await host.emit({ type: 'join', player: ana });
        await until(() => host.uis.length >= 2);
        const toast = host.uis.find((entry) => entry.message.t === 'ui' && entry.message.op === 'set' && entry.message.el.k === 'toast');
        expect(toast?.message).toMatchObject({ el: { k: 'toast', text: expect.stringContaining('Welcome to the server, Ana') } });
        const menu = host.uis.find((entry) => entry.message.t === 'ui' && entry.message.op === 'set' && entry.message.el.k === 'menu');
        expect(menu?.message).toMatchObject({ id: 'welcome', el: { k: 'menu', items: ['Rules', 'Commands', 'Keys', 'Close'] } });
        expect(told(1, 'for the first time, Ana')).toBe(true);

        await host.emit({ type: 'ui', player: ana, id: 'welcome', item: 2 });
        await until(() => told(1, 'T opens the chat'));
        expect(told(1, 'Hold Shift to see the player list')).toBe(true);
        expect(host.systems.some((entry) => entry.text.includes('F4'))).toBe(false);

        host.uis.length = 0;
        host.systems.length = 0;
        await host.emit({ type: 'leave', player: ana, why: 'left' });
        await host.emit({ type: 'join', player: ana });
        await until(() => host.uis.length >= 2);
        expect(told(1, 'for the first time')).toBe(false);
        expect(told(1, 'Welcome, Ana! 1 online')).toBe(true);
        expect(host.uis.some((entry) => entry.message.t === 'ui' && entry.message.op === 'set' && entry.message.el.k === 'menu')).toBe(true);

        await run(1, 'rules');
        await until(() => told(1, '1. Be respectful'));
    });
});
