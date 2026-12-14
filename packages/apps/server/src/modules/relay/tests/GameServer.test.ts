import FakeClient from '../../../../tests/fake-client';
import { defaultSettings } from '../../../shared/settings';
import GameServer from '../services/GameServer';
import { MINIMUM_VIMP_VERSION } from '@vimp/contracts/wire/version';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const MAX_PLAYERS = 3;
const SETTLE_MS = 50;

const silent = () => undefined;

describe('GameServer', () => {
    let server: GameServer;
    const clients: FakeClient[] = [];

    const client = () => {
        const created = new FakeClient(server.port);
        clients.push(created);
        return created;
    };

    const joined = async (name: string) => {
        const created = client();
        created.send({ t: 'hello', v: 1, name, pw: 'pw' });
        const welcome = await created.next('welcome');
        return { client: created, id: welcome.id };
    };

    beforeEach(async () => {
        server = new GameServer({ ...defaultSettings, host: '127.0.0.1', port: 0, name: 'Test', max: MAX_PLAYERS, password: 'pw' }, silent);
        await server.start();
    });

    afterEach(async () => {
        for(const each of clients.splice(0)) each.close();
        await server.stop();
    });

    it('relays one player to the others', async () => {
        const ana = await joined('Ana');
        const bo = await joined('Bo');

        ana.client.send({ t: 'st', s: 1, st: { p: [1, 2, 3], h: 90, m: 'abc', veh: { m: 'ff', p: [1, 2, 3], r: [0, 0, 45] } } });
        const snap = await bo.client.next('snap', (message) => message.pl.length > 0);

        expect(snap.pl).toEqual([{ id: ana.id, n: 'Ana', p: [1, 2, 3], h: 90, m: 'abc', veh: { m: 'ff', p: [1, 2, 3], r: [0, 0, 45] } }]);
    });

    it('relays the movement and the shared vehicle seat', async () => {
        const ana = await joined('Ana');
        const bo = await joined('Bo');
        const state = { p: [1, 2, 3], h: 90, m: 'abc', a: 'sprint', sp: 6.5, veh: { m: 'ff', p: [1, 2, 3], r: [0, 0, 45], o: bo.id, s: 0 } };

        ana.client.send({ t: 'st', s: 1, st: state });
        const snap = await bo.client.next('snap', (message) => message.pl.length > 0);

        expect(snap.pl).toEqual([{ id: ana.id, n: 'Ana', ...state }]);
    });

    it('drops states with an unknown movement or seat', async () => {
        const ana = await joined('Ana');
        const bo = await joined('Bo');
        ana.client.send({ t: 'st', s: 1, st: { p: [1, 0, 0], h: 0, m: 'a', a: 'walk', sp: 1.2 } });
        await bo.client.next('snap', (message) => message.pl[0]?.p[0] === 1);

        ana.client.send({ t: 'st', s: 2, st: { p: [2, 0, 0], h: 0, m: 'a', a: 'fly' } });
        ana.client.send({ t: 'st', s: 3, st: { p: [3, 0, 0], h: 0, m: 'a', veh: { m: 'ff', p: [3, 0, 0], r: [0, 0, 0], s: 99 } } });

        await expect(bo.client.next('snap', (message) => message.pl[0]?.p[0] !== 1)).rejects.toThrow('no snap');
    });

    it('never sends a player their own state', async () => {
        const ana = await joined('Ana');
        ana.client.send({ t: 'st', s: 1, st: { p: [1, 2, 3], h: 0, m: 'a' } });
        const bo = await joined('Bo');
        bo.client.send({ t: 'st', s: 1, st: { p: [4, 5, 6], h: 0, m: 'b' } });

        const snap = await ana.client.next('snap', (message) => message.pl.length > 0);

        expect(snap.pl.map((player) => player.n)).toEqual(['Bo']);
    });

    it('drops states that arrive out of order', async () => {
        const ana = await joined('Ana');
        const bo = await joined('Bo');
        ana.client.send({ t: 'st', s: 5, st: { p: [5, 0, 0], h: 0, m: 'a' } });
        await bo.client.next('snap', (message) => message.pl[0]?.p[0] === 5);

        ana.client.send({ t: 'st', s: 4, st: { p: [4, 0, 0], h: 0, m: 'a' } });
        await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
        const snap = await bo.client.next('snap', (message) => message.pl.length > 0);

        expect(snap.pl[0]?.p[0]).toBe(5);
    });

    it('leaves the spawn point out when the server has none', async () => {
        const ana = client();
        ana.send({ t: 'hello', v: 1, name: 'Ana', pw: 'pw' });

        expect(await ana.next('welcome')).not.toHaveProperty('spawn');
    });

    it('gives a repeated name a suffix', async () => {
        await joined('Ana');
        const second = client();
        second.send({ t: 'hello', v: 1, name: 'ana', pw: 'pw' });
        await second.next('welcome');

        expect(server.names).toEqual(['Ana', 'ana#2']);
    });

    it('tells the others when a player leaves', async () => {
        const ana = await joined('Ana');
        const bo = await joined('Bo');

        bo.client.send({ t: 'bye' });
        const left = await ana.client.next('left');

        expect(left).toEqual({ t: 'left', id: bo.id, name: 'Bo' });
        expect(server.names).toEqual(['Ana']);
    });

    it('ignores a name with control characters', async () => {
        const stranger = client();
        stranger.send({ t: 'hello', v: 1, name: 'bad\u0007bell', pw: 'pw' });

        await expect(stranger.next('welcome')).rejects.toThrow();
    });

    it('refuses a wrong password', async () => {
        const stranger = client();
        stranger.send({ t: 'hello', v: 1, name: 'X', pw: 'nope' });

        expect((await stranger.next('deny')).reason).toBe('wrong password');
    });

    it('refuses another protocol version', async () => {
        const stranger = client();
        stranger.send({ t: 'hello', v: 99, name: 'X', pw: 'pw' });

        expect((await stranger.next('deny')).reason).toMatch(/^protocol mismatch/);
    });

    it('refuses a player past the limit', async () => {
        for(const name of ['A', 'B', 'C']) await joined(name);
        const late = client();
        late.send({ t: 'hello', v: 1, name: 'D', pw: 'pw' });

        expect((await late.next('deny')).reason).toBe('server full');
    });

    it('ignores states with coordinates outside the world', async () => {
        const ana = await joined('Ana');
        const bo = await joined('Bo');

        ana.client.send({ t: 'st', s: 1, st: { p: [1e9, 0, 0], h: 0, m: 'a' } });
        ana.client.send({ t: 'st', s: 2, st: { p: [7, 0, 0], h: 0, m: 'a' } });
        const snap = await bo.client.next('snap', (message) => message.pl.length > 0);

        expect(snap.pl[0]?.p[0]).toBe(7);
    });

    it('relays chat to every player, the sender too', async () => {
        const ana = await joined('Ana');
        const bo = await joined('Bo');

        ana.client.send({ t: 'chat', text: '  hola  ' });

        expect(await bo.client.next('chat')).toEqual({ t: 'chat', id: ana.id, name: 'Ana', text: 'hola' });
        expect(await ana.client.next('chat')).toMatchObject({ name: 'Ana', text: 'hola' });
    });

    it('drops chat sent too fast', async () => {
        const ana = await joined('Ana');
        const bo = await joined('Bo');

        ana.client.send({ t: 'chat', text: 'one' });
        ana.client.send({ t: 'chat', text: 'two' });
        await bo.client.next('chat', (message) => message.text === 'one');
        await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));

        await expect(bo.client.next('chat', (message) => message.text === 'two')).rejects.toThrow();
    });

    it('ignores chat that is blank, too long or has control characters', async () => {
        const ana = await joined('Ana');
        const bo = await joined('Bo');

        for(const text of ['   ', 'x'.repeat(121), 'bad\u0007bell']){
            ana.client.send({ t: 'chat', text });
            await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
        }

        await expect(bo.client.next('chat')).rejects.toThrow();
    });

    it('answers pings with the same counter', async () => {
        const ana = await joined('Ana');

        ana.client.send({ t: 'ping', c: 1234 });

        expect((await ana.client.next('pong')).c).toBe(1234);
    });

    it('describes itself to anyone who asks', async () => {
        await joined('Ana');
        const browser = client();

        browser.send({ t: 'info', n: 7 });

        const info = await browser.next('info');

        expect(info).toMatchObject({ n: 7, name: 'Test', players: 1, max: MAX_PLAYERS, pw: true, names: ['Ana'] });
        expect(info).not.toHaveProperty('res');
        expect(info.need).toBe(MINIMUM_VIMP_VERSION);
    });

    it('asks for a newer VIMP when its settings raise the minimum', async () => {
        const strict = new GameServer({ ...defaultSettings, host: '127.0.0.1', port: 0, need: '9.1.0' }, silent);
        await strict.start();
        const lax = new GameServer({ ...defaultSettings, host: '127.0.0.1', port: 0, need: '0.1.0' }, silent);
        await lax.start();

        const needs = [strict.info().need, lax.info().need];
        await strict.stop();
        await lax.stop();

        expect(needs).toEqual(['9.1.0', MINIMUM_VIMP_VERSION]);
    });
});
