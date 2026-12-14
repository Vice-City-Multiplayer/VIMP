import { createScripting } from '..';
import Scripting from '../services/Scripting';
import FakeHost from './FakeHost';
import { makeRoot, until, writeResource } from './fixtures';
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, describe, expect, it } from 'vitest';

describe('vehicle scripting', () => {
    const base = makeRoot();
    let runs = 0;
    let host: FakeHost;
    let logs: string[];
    let scripting: Scripting;

    afterAll(() => rmSync(base, { recursive: true, force: true }));

    afterEach(async () => {
        await scripting.stop();
    });

    const boot = async (script: string) => {
        const root = join(base, `run${++runs}`, 'resources');
        mkdirSync(root, { recursive: true });
        host = new FakeHost();
        logs = [];
        scripting = createScripting(host, root, (line) => logs.push(line), { callTimeoutMs: 200, loadTimeoutMs: 500, eventTimeoutMs: 1000, tickRate: 50 });
        await scripting.start();
        writeResource(root, 'cars', { 'resource.json': JSON.stringify({ server: ['main.js'] }), 'main.js': script });
        await scripting.startResource('cars');
    };

    it('exposes the vehicle extras and the seats read-only', async () => {
        await boot(`vimp.on('playerJoin', (p) => { const v = p.vehicle; console.log('veh', JSON.stringify([v.colour, v.plate, v.bodyHealth, v.doors, v.owner, v.occupants])); });`);
        const ana = host.add(1, 'Ana', { p: [0, 0, 0], h: 0, m: 'a', veh: { m: 'ff', p: [0, 0, 0], r: [0, 0, 0], s: -1, x: { c: [3, 4], pl: 'VIMP', bh: 900, d: 5 } } });
        host.add(2, 'Bo', { p: [0, 0, 0], h: 0, m: 'a', veh: { m: 'ff', p: [0, 0, 0], r: [0, 0, 0], o: 1, s: 0 } });
        await host.emit({ type: 'join', player: ana });
        await until(() => logs.some((line) => line.includes('veh')));
        expect(logs.join('\n')).toContain('veh [[3,4],"VIMP",900,5,1,[{"id":1,"seat":-1},{"id":2,"seat":0}]]');
    });

    it('turns vehicleSet into a vehicleset action', async () => {
        await boot(`vimp.on('playerJoin', (p) => { p.vehicleSet({ colour: 12, rgb: '#ff0000', plate: 'ABCDEFGHIJ', bodyHealth: 500, doors: 3, fix: true }); });`);
        const ana = host.add(1, 'Ana');
        await host.emit({ type: 'join', player: ana });
        await until(() => host.actions.length > 0);
        expect(host.actions[0]?.action).toEqual({ a: 'vehicleset', c: [12, 12], k: ['ff0000', 'ff0000'], pl: 'ABCDEFGH', bh: 500, d: 3, fix: true });
    });
});
