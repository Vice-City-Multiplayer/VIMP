import { createScripting } from '..';
import Scripting from '../services/Scripting';
import FakeHost from './FakeHost';
import { makeRoot, until, writeResource } from './fixtures';
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, describe, expect, it } from 'vitest';

describe('scripting looks', () => {
    const base = makeRoot();
    let scripting: Scripting;
    let runs = 0;

    afterAll(() => rmSync(base, { recursive: true, force: true }));

    afterEach(async () => {
        await scripting.stop();
    });

    const boot = async (script: string) => {
        const root = join(base, `run${++runs}`, 'resources');
        mkdirSync(root, { recursive: true });
        const host = new FakeHost();
        const logs: string[] = [];
        scripting = createScripting(host, root, (line) => logs.push(line), { callTimeoutMs: 200, loadTimeoutMs: 500, eventTimeoutMs: 1000, tickRate: 50 });
        await scripting.start();
        writeResource(root, 'looks', { 'resource.json': JSON.stringify({ server: ['main.js'] }), 'main.js': script });
        await scripting.startResource('looks');
        return { host, logs };
    };

    it('turns setLook and setModel into host looks and reads getLook', async () => {
        const { host, logs } = await boot(`
            vimp.on('playerJoin', (player) => {
                player.setLook({ m: 'AB', c: [3, 1], p: [0, 2] });
                player.setModel(0xff);
                console.log('look', JSON.stringify(player.getLook()));
            });
        `);
        const ana = host.add(1, 'Ana');
        ana.look = { m: 'cd', c: [1, 2], p: [] };

        await host.emit({ type: 'join', player: ana });
        await until(() => host.looks.length === 2);

        expect(host.looks).toEqual([
            { id: 1, look: { m: 'AB', c: [3, 1], p: [0, 2] } },
            { id: 1, look: { m: 'ff', c: [], p: [] } }
        ]);
        expect(logs.some((line) => line.includes('look {"m":"cd","c":[1,2],"p":[]}'))).toBe(true);
    });

    it('drops looks the contract refuses', async () => {
        const { host } = await boot(`
            vimp.on('playerJoin', (player) => {
                player.setLook({ m: 'zz', c: [1, 2], p: [] });
                player.setLook({ m: 'ab', c: [99999, 2], p: [] });
                player.setLook({ m: 'ab', c: [], p: [] });
            });
        `);
        await host.emit({ type: 'join', player: host.add(1, 'Ana') });
        await until(() => host.looks.length >= 1);
        expect(host.looks).toEqual([{ id: 1, look: { m: 'ab', c: [], p: [] } }]);
    });
});
