import FakeClient from '../../../../tests/fake-client';
import { defaultSettings } from '../../../shared/settings';
import GameServer from '../services/GameServer';
import Looks, { LOOK_GAP_MS, isValidLook, modelLook } from '../services/Looks';
import Roster from '../services/Roster';
import { Look } from '@vimp/contracts/wire/look';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const silent = () => undefined;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const jacket: Look = { m: 'AB12', c: [3, 1, 4, 0], p: [0, 2] };

describe('look rules', () => {
    it('needs paired component and prop values', () => {
        expect(isValidLook(jacket)).toBe(true);
        expect(isValidLook({ ...jacket, c: [1, 2, 3] })).toBe(false);
        expect(isValidLook({ ...jacket, p: [1] })).toBe(false);
    });

    it('bumps the version only when the look changes and keeps a rate limit', () => {
        const looks = new Looks();
        const player = new Roster().admit('a:1', 'Ana', 'a', 1, 0);
        expect(looks.accept(player, jacket, 1000)).toBe(true);
        expect(player.lv).toBe(1);
        expect(player.look?.m).toBe('ab12');
        expect(looks.accept(player, { ...jacket, m: 'AB12' }, 1000 + LOOK_GAP_MS)).toBe(false);
        expect(looks.accept(player, { ...jacket, c: [3, 2, 4, 0] }, 1000 + LOOK_GAP_MS + 1)).toBe(false);
        expect(looks.accept(player, { ...jacket, c: [3, 2, 4, 0] }, 1000 + LOOK_GAP_MS * 2 + 2)).toBe(true);
        expect(player.lv).toBe(2);
    });

    it('refuses invalid looks and gives a model-only look for scripts', () => {
        const looks = new Looks();
        const player = new Roster().admit('a:1', 'Ana', 'a', 1, 0);
        expect(looks.store(player, { ...jacket, c: [1] })).toBe(false);
        expect(player.look ?? null).toBeNull();
        expect(modelLook('0xAB')).toEqual({ m: 'ab', c: [], p: [] });
    });

    it('only answers for another player who has a look', () => {
        const looks = new Looks();
        const roster = new Roster();
        const ana = roster.admit('a:1', 'Ana', 'a', 1, 0);
        const bo = roster.admit('b:1', 'Bo', 'b', 1, 0);
        expect(looks.reply(ana, bo)).toBeNull();
        looks.store(bo, jacket);
        expect(looks.reply(ana, bo)).toEqual({ t: 'look', id: bo.id, lv: 1, look: bo.look });
        expect(looks.reply(bo, bo)).toBeNull();
        expect(looks.reply(ana, undefined)).toBeNull();
    });
});

describe('look relay', () => {
    const server = new GameServer({ ...defaultSettings, host: '127.0.0.1', port: 0, resources: '', max: 8 }, silent);
    const clients: FakeClient[] = [];

    const joined = async (name: string) => {
        const client = new FakeClient(server.port);
        clients.push(client);
        client.send({ t: 'hello', v: 1, name });
        const welcome = await client.next('welcome');
        return { client, id: welcome.id };
    };

    beforeAll(async () => {
        await server.start();
    });

    afterAll(async () => {
        for(const client of clients) client.close();
        await server.stop();
    });

    it('shows lv in snaps and answers lookreq with the stored look', async () => {
        const ana = await joined('Ana');
        const bo = await joined('Bo');
        ana.client.send({ t: 'look', look: jacket });
        for(let n = 1; n < 40; n++){
            ana.client.send({ t: 'st', s: n, st: { p: [1, 2, 3], h: 0, m: 'ff' } });
            await wait(25);
            const snap = await bo.client.next('snap').catch(() => null);
            if(snap?.pl.some((player) => player.id === ana.id && player.lv === 1)) break;
        }
        bo.client.send({ t: 'lookreq', id: ana.id });
        const reply = await bo.client.next('look');
        expect(reply).toMatchObject({ id: ana.id, lv: 1, look: { m: 'ab12', c: [3, 1, 4, 0], p: [0, 2] } });
    });

    it('drops malformed looks', async () => {
        const cat = await joined('Cat');
        const dan = await joined('Dan');
        cat.client.send({ t: 'look', look: { m: 'zz', c: [], p: [] } });
        cat.client.send({ t: 'look', look: { m: 'ab', c: [1, 2, 3], p: [] } });
        cat.client.send({ t: 'look', look: { m: 'ab', c: [5000, 1], p: [] } });
        await wait(100);
        dan.client.send({ t: 'lookreq', id: cat.id });
        expect(await dan.client.quiet('look', 300)).toBe(true);
    });

    it('forces a look on a player with setLook and remembers it', async () => {
        const eve = await joined('Eve');
        const fay = await joined('Fay');
        server.relayHost.setLook(eve.id, { m: 'CD', c: [1, 2], p: [] });
        expect(await eve.client.next('act')).toMatchObject({ a: 'look', look: { m: 'cd', c: [1, 2], p: [] } });
        fay.client.send({ t: 'lookreq', id: eve.id });
        expect(await fay.client.next('look')).toMatchObject({ id: eve.id, look: { m: 'cd' } });
        expect(server.player(eve.id)?.look?.m).toBe('cd');
    });
});
