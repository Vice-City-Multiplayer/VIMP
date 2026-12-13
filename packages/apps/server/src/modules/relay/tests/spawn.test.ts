import FakeClient from '../../../../tests/fake-client';
import { defaultSettings, settingsFrom } from '../../../shared/settings';
import GameServer from '../services/GameServer';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const SPAWN = { p: [-1034.5, -2733.2, 13.8] as [number, number, number], h: 90 };

const silent = () => undefined;

describe('spawn point', () => {
    const server = new GameServer({ ...defaultSettings, host: '127.0.0.1', port: 0, resources: '', spawn: SPAWN }, silent);

    beforeAll(async () => {
        await server.start();
    });

    afterAll(async () => {
        await server.stop();
    });

    it('tells every player where to spawn', async () => {
        const ana = new FakeClient(server.port);
        ana.send({ t: 'hello', v: 1, name: 'Ana' });

        expect(await ana.next('welcome')).toMatchObject({ spawn: SPAWN });
        ana.close();
    });

    it('reads the spawn point from server.json', () => {
        expect(settingsFrom(JSON.stringify({ spawn: SPAWN }), 'server.json').spawn).toEqual(SPAWN);
        expect(() => settingsFrom(JSON.stringify({ spawn: { p: [0, 0], h: 0 } }), 'server.json')).toThrow(/spawn/);
    });
});
