import FakeClient from '../../../../tests/fake-client';
import { defaultSettings } from '../../../shared/settings';
import GameServer from '../services/GameServer';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const silent = () => undefined;

describe('roster broadcast', () => {
    let server: GameServer;
    const clients: FakeClient[] = [];

    const join = async (name: string) => {
        const created = new FakeClient(server.port);
        clients.push(created);
        created.send({ t: 'hello', v: 1, name, pw: '' });
        const welcome = await created.next('welcome');
        return { client: created, id: welcome.id };
    };

    beforeEach(async () => {
        server = new GameServer({ ...defaultSettings, host: '127.0.0.1', port: 0, name: 'Test', max: 5, password: '' }, silent);
        await server.start();
    });

    afterEach(async () => {
        for(const each of clients.splice(0)) each.close();
        await server.stop();
    });

    it('tells every player about everyone after welcome', async () => {
        const ana = await join('Ana');
        const bo = await join('Bo');
        ana.client.send({ t: 'st', s: 1, st: { p: [1.26, 2, 3], h: 0, m: 'a' } });

        const roster = await bo.client.next('roster');

        expect(roster).toMatchObject({ n: 2, o: 0, ms: 2000 });
        expect(roster.pl.map((entry) => entry[0])).toEqual([ana.id, bo.id]);
        expect((await ana.client.next('roster')).n).toBe(2);
    });

    it('stays silent for a lone player', async () => {
        const ana = await join('Ana');

        expect(await ana.client.quiet('roster', 150)).toBe(true);
    });
});
