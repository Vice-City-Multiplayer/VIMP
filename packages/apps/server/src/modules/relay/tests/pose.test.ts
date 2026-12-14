import FakeClient from '../../../../tests/fake-client';
import { defaultSettings } from '../../../shared/settings';
import GameServer from '../services/GameServer';
import { PlayerState } from '@vimp/contracts/wire/messages';
import { afterEach, describe, expect, it } from 'vitest';

const silent = () => undefined;

describe('pose relay', () => {
    let server: GameServer;
    const clients: FakeClient[] = [];

    const join = async (name: string) => {
        const client = new FakeClient(server.port);
        clients.push(client);
        client.send({ t: 'hello', v: 1, name });
        const { id } = await client.next('welcome');
        return { client, id };
    };

    afterEach(async () => {
        for(const client of clients.splice(0)) client.close();
        await server.stop();
    });

    const relayed = async (state: Partial<PlayerState>) => {
        server = new GameServer({ ...defaultSettings, host: '127.0.0.1', port: 0, resources: '', max: 16 }, silent);
        await server.start();
        const ana = await join('Ana');
        const bo = await join('Bo');
        ana.client.send({ t: 'st', s: 1, st: { p: [1, 2, 3], h: 0, m: '1', ...state } });
        return bo.client.next('snap', (message) => message.pl.length > 0).then((snap) => snap.pl[0]);
    };

    it('relays the pose fields', async () => {
        const state = { a: 'cover', cv: 'left', ab: -12.5, bd: { v: 4, s: 2, d: 1 } } as const;
        expect(await relayed(state)).toMatchObject(state);
    });

    it.each(['crouch', 'aim', 'enter', 'exit', 'ragdoll', 'roll', 'reload', 'melee'] as const)('relays the %s action', async (a) => {
        expect((await relayed({ a })).a).toBe(a);
    });

    it('drops states with out of range pose fields', async () => {
        server = new GameServer({ ...defaultSettings, host: '127.0.0.1', port: 0, resources: '', max: 16 }, silent);
        await server.start();
        const ana = await join('Ana');
        const bo = await join('Bo');
        ana.client.send({ t: 'st', s: 1, st: { p: [1, 2, 3], h: 0, m: '1', ab: 400 } });
        ana.client.send({ t: 'st', s: 2, st: { p: [1, 2, 3], h: 0, m: '1', cv: 'sideways' } });
        ana.client.send({ t: 'st', s: 3, st: { p: [1, 2, 3], h: 0, m: '1', bd: { s: 99 } } });
        await expect(bo.client.next('snap', (message) => message.pl.length > 0)).rejects.toThrow('no snap');
    });
});
