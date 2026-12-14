import BinaryClient from '../../../../tests/binary-client';
import FakeClient from '../../../../tests/fake-client';
import { defaultSettings } from '../../../shared/settings';
import GameServer from '../services/GameServer';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const silent = () => undefined;

describe('binary protocol v2', () => {
    let server: GameServer;
    const binaries: BinaryClient[] = [];
    const jsons: FakeClient[] = [];

    const binary = async (name: string, wants = true) => {
        const client = new BinaryClient(server.port);
        binaries.push(client);
        client.json_({ t: 'hello', v: 1, name, ...(wants ? { v2: true } : {}) });
        return { client, welcome: await client.next('welcome') };
    };

    const legacy = async (name: string) => {
        const client = new FakeClient(server.port);
        jsons.push(client);
        client.send({ t: 'hello', v: 1, name });
        return { client, welcome: await client.next('welcome') };
    };

    beforeEach(async () => {
        server = new GameServer({ ...defaultSettings, host: '127.0.0.1', port: 0, name: 'Test', max: 8 }, silent);
        await server.start();
    });

    afterEach(async () => {
        for(const each of binaries.splice(0)) each.close();
        for(const each of jsons.splice(0)) each.close();
        await server.stop();
    });

    it('answers bin: 2 only to a client that asked for v2', async () => {
        expect((await binary('Ana')).welcome.bin).toBe(2);
        expect((await binary('Bo', false)).welcome.bin).toBeUndefined();
        expect((await legacy('Cy')).welcome.bin).toBeUndefined();
    });

    it('relays binary states to binary and JSON clients and back', async () => {
        const ana = await binary('Ana');
        const bo = await binary('Bo');
        const cy = await legacy('Cy');
        const state = { p: [1, 2, 3], h: 90, m: 'abc', a: 'run', sp: 4.25 };

        ana.client.state(state);
        const forBo = await bo.client.next('snap', (message) => message.pl.some((player: { n: string }) => player.n === 'Ana'));
        const forCy = await cy.client.next('snap', (message) => message.pl.some((player) => player.n === 'Ana'));

        expect(forBo.pl.find((player: { n: string }) => player.n === 'Ana')).toEqual({ id: ana.welcome.id, n: 'Ana', ...state });
        expect(forCy.pl.find((player) => player.n === 'Ana')).toEqual({ id: ana.welcome.id, n: 'Ana', ...state });
        expect(bo.client.binary).toBeGreaterThan(0);
    });

    it('lets a JSON client and a binary client share chat, ping and states', async () => {
        const ana = await binary('Ana');
        const cy = await legacy('Cy');

        ana.client.send({ t: 'ping', c: 42 });
        expect((await ana.client.next('pong')).c).toBe(42);
        ana.client.send({ t: 'chat', text: 'hello there' });
        expect(await cy.client.next('chat')).toEqual({ t: 'chat', id: ana.welcome.id, name: 'Ana', text: 'hello there' });
        cy.client.send({ t: 'chat', text: 'hi back' });
        expect(await ana.client.next('chat', (message) => message.name === 'Cy')).toEqual({ t: 'chat', id: cy.welcome.id, name: 'Cy', text: 'hi back' });
    });

    it('moves to delta states once the server acked, and keeps working', async () => {
        const ana = await binary('Ana');
        const bo = await binary('Bo');
        for(let step = 0; step < 40; step++){
            ana.client.state({ p: [step * 0.25, 2, 3], h: 90, m: 'abc' });
            bo.client.state({ p: [5, step * 0.25, 3], h: 0, m: 'abc' });
            await new Promise((resolve) => setTimeout(resolve, 15));
        }
        expect(ana.client.baseSeq).toBeGreaterThan(0);
        const last = await bo.client.next('snap', (message) => message.pl.some((player: { p: number[] }) => player.p[0] === 9.75));
        expect(last.pl[0].p).toEqual([9.75, 2, 3]);
    });

    it('ignores binary frames from clients that did not negotiate and from garbage', async () => {
        const sneaky = await binary('Sneaky', false);
        const watcher = await binary('Watcher');
        sneaky.client.state({ p: [9, 9, 9], h: 0, m: 'a' });
        watcher.client.raw(Buffer.from([0xb2, 1, 0, 255, 255, 255]));
        watcher.client.raw(Buffer.from([0xb2]));
        sneaky.client.json_({ t: 'st', s: 1, st: { p: [7, 7, 7], h: 0, m: 'a' } });
        const snap = await watcher.client.next('snap', (message) => message.pl.length > 0);
        expect(snap.pl[0].p).toEqual([7, 7, 7]);
    });

    it('sends rosters in binary to binary clients', async () => {
        const ana = await binary('Ana');
        await binary('Bo');
        const roster = await ana.client.next('roster');
        expect(roster.pl.map((entry: unknown[]) => entry[1]).sort()).toEqual(['Ana', 'Bo']);
        expect(ana.client.binary).toBeGreaterThan(0);
    });
});
