import FakeClient from '../../../../tests/fake-client';
import { defaultSettings } from '../../../shared/settings';
import GameServer from '../../relay/services/GameServer';
import { createScripting } from '../index';
import Scripting from '../services/Scripting';
import FakeHost from './FakeHost';
import { makeRoot, until, writeResource } from './fixtures';
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, describe, expect, it } from 'vitest';

describe('scripted entities', () => {
    const base = makeRoot();
    let runs = 0;
    let host: FakeHost;
    let logs: string[];
    let scripting: Scripting;
    let root = '';

    afterAll(() => rmSync(base, { recursive: true, force: true }));
    afterEach(async () => {
        await scripting.stop();
    });

    const boot = async (script: string, name = 'cars') => {
        root = join(base, `run${++runs}`, 'resources');
        mkdirSync(root, { recursive: true });
        host = new FakeHost();
        logs = [];
        scripting = createScripting(host, root, (line) => logs.push(line), { callTimeoutMs: 200, loadTimeoutMs: 500, eventTimeoutMs: 1000, tickRate: 50 });
        await scripting.start();
        writeResource(root, name, { 'resource.json': JSON.stringify({ server: ['main.js'] }), 'main.js': script });
        await scripting.startResource(name);
    };

    it('creates vehicles, objects and peds with distinct ids and wire shapes', async () => {
        await boot(`
            const car = vimp.createVehicle('abc', [1, 2, 3], 90);
            const crate = vimp.createObject(0xff, [4, 5, 6], undefined, { fixed: true });
            const ped = vimp.createPed('c0de', [7, 8, 9], 10);
            console.log('ids', car.id, crate.id, ped.id, car.type, crate.type, ped.type, car.owner);
        `);
        await until(() => host.made.size === 3);
        const [car, crate, ped] = [...host.made.values()];
        expect(car).toMatchObject({ type: 'veh', model: 'abc', p: [1, 2, 3], h: 90, maker: 'cars' });
        expect(crate).toMatchObject({ type: 'obj', model: 'ff', h: 0, fixed: true });
        expect(ped).toMatchObject({ type: 'ped', model: 'c0de', h: 10, fixed: false });
        expect(new Set([car?.id, crate?.id, ped?.id]).size).toBe(3);
        expect(logs.some((line) => line.includes('veh obj ped null'))).toBe(true);
    });

    it('moves and destroys only its own entities', async () => {
        await boot(`
            const car = vimp.createVehicle('abc', [0, 0, 0], 0);
            vimp.registerCommand('go', () => { car.setPosition(9, 8, 7, 45); });
            vimp.registerCommand('bye', () => { car.destroy(); });
        `);
        await until(() => host.made.size === 1);
        const id = [...host.made.keys()][0] as number;
        const ana = host.add(1, 'Ana');

        await host.emit({ type: 'command', player: ana, name: 'go', args: [] });
        await until(() => host.moves.length === 1);
        expect(host.moves[0]).toEqual({ id, position: [9, 8, 7], heading: 45 });

        await host.emit({ type: 'command', player: ana, name: 'bye', args: [] });
        await until(() => host.made.size === 0);
    });

    it('gives each resource its own id block', async () => {
        await boot(`
            vimp.createVehicle('abc', [0, 0, 0], 0);
        `);
        await until(() => host.made.size === 1);
        writeResource(root, 'thief', { 'resource.json': JSON.stringify({ server: ['main.js'] }), 'main.js': 'vimp.createVehicle("aa", [1, 1, 1], 0);' });
        await scripting.startResource('thief');
        await until(() => host.made.size === 2);
        const ids = [...host.made.keys()];
        expect(Math.floor((ids[0] as number) / 1_000_000)).not.toBe(Math.floor((ids[1] as number) / 1_000_000));
    });

    it('removes a resource\'s entities when it stops', async () => {
        await boot('vimp.createVehicle("abc", [0, 0, 0], 0); vimp.createObject("ab", [0, 0, 0], 0);');
        await until(() => host.made.size === 2);
        await scripting.stopResource('cars');
        expect(host.made.size).toBe(0);
    });

    it('delivers ownerChanged and entityDestroyed with live entity and player objects', async () => {
        await boot(`
            const car = vimp.createVehicle('abc', [0, 0, 0], 0);
            vimp.on('ownerChanged', (entity, owner, previous) => console.log('owner', entity.id === car.id, owner && owner.name, previous && previous.name, car.owner && car.owner.name));
            vimp.on('entityDestroyed', (entity) => console.log('gone', entity.id === car.id, entity.destroyed));
            vimp.on('entityCreated', (entity) => console.log('made', entity.type));
        `);
        await until(() => host.made.size === 1);
        const id = [...host.made.keys()][0] as number;
        const ana = host.add(1, 'Ana');
        const view = { id, type: 'veh' as const, model: 'abc', position: [0, 0, 0] as [number, number, number], heading: 0, owner: 1 };
        host.owners.set(id, 1);

        await host.emit({ type: 'entityCreated', entity: view });
        await host.emit({ type: 'ownerChanged', entity: view, owner: ana, previous: null });
        await until(() => logs.some((line) => line.includes('owner true Ana null Ana')));
        expect(logs.some((line) => line.includes('made veh'))).toBe(true);

        await host.emit({ type: 'entityDestroyed', entity: view });
        await until(() => logs.some((line) => line.includes('gone true true')));
    });

    it('lists entities and finds them by id through the api', async () => {
        await boot(`
            const car = vimp.createVehicle('abc', [0, 0, 0], 0);
            setInterval(() => console.log('count', vimp.entities().length, vimp.getEntity(car.id) === car, vimp.getEntity(12345) === undefined), 20);
        `);
        await until(() => logs.some((line) => line.includes('count 1 true true')));
    });
});

describe('scripted entities on a real relay', () => {
    const base = makeRoot();
    let server: GameServer;
    let scripting: Scripting;
    const clients: FakeClient[] = [];

    afterAll(() => rmSync(base, { recursive: true, force: true }));
    afterEach(async () => {
        for(const client of clients.splice(0)) client.close();
        await scripting.stop();
        await server.stop();
    });

    const connect = async (name: string, x: number) => {
        const client = new FakeClient(server.port);
        clients.push(client);
        client.send({ t: 'hello', v: 1, name });
        const { id } = await client.next('welcome');
        client.send({ t: 'st', s: 1, st: { p: [x, 0, 0], h: 0, m: '1' } });
        return { client, id };
    };

    it('runs the whole loop: script spawns, nearest player controls, others follow, script sees the owner', async () => {
        const dir = join(base, 'resources');
        mkdirSync(dir, { recursive: true });
        writeResource(dir, 'cars', {
            'resource.json': JSON.stringify({ server: ['main.js'] }),
            'main.js': `
                const car = vimp.createVehicle('abc', [0, 0, 0], 90);
                vimp.on('ownerChanged', (entity, owner) => console.log('owner is', owner && owner.name));
                vimp.registerCommand('lift', () => car.setPosition(0, 0, 50));
            `
        });
        const lines: string[] = [];
        server = new GameServer({ ...defaultSettings, host: '127.0.0.1', port: 0, resources: dir, max: 8 }, () => undefined);
        await server.start();
        scripting = createScripting(server.relayHost, dir, (line) => lines.push(line));
        await scripting.start();
        const ana = await connect('Ana', 50);
        const bo = await connect('Bo', 300);

        const create = await ana.client.next('entcreate');
        expect(create).toMatchObject({ ty: 'veh', m: 'abc', r: [0, 0, 90] });
        expect(await ana.client.next('ctrl')).toMatchObject({ id: create.id, own: true, g: 0 });
        await bo.client.next('entcreate');
        await until(() => lines.some((line) => line.includes('owner is Ana')));

        bo.client.send({ t: 'entst', id: create.id, st: { p: [1, 1, 1], r: [0, 0, 0] } });
        ana.client.send({ t: 'entst', id: create.id, g: 0, st: { p: [10, 0, 0], r: [0, 0, 80], v: [5, 0, 0] } });
        const moved = await bo.client.next('ent');
        expect(moved.es[0]).toMatchObject({ id: create.id, p: [10, 0, 0], r: [0, 0, 80], v: [5, 0, 0] });
        expect(moved.ts).toBeGreaterThanOrEqual(0);

        ana.client.send({ t: 'chat', text: '/lift' });
        const lift = await ana.client.next('ent', (message) => message.es.some((snap) => snap.tp === true));
        expect(lift.es[0]).toMatchObject({ p: [0, 0, 50], tp: true, g: 1 });
    });
});
