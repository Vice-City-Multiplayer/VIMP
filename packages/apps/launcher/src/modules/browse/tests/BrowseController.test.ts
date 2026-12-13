import { browseRoutes } from '@sixm/contracts/browse/routes';
import { BrowseSource } from '@sixm/contracts/browse/domain';
import { profileRoutes } from '@sixm/contracts/profile/routes';
import { savedRoutes } from '@sixm/contracts/saved/routes';
import GameServer from '@sixm/server/modules/relay/services/GameServer';
import { defaultSettings } from '@sixm/server/shared/settings';
import { MINIMUM_SIXM_VERSION } from '@sixm/contracts/wire/version';
import { request } from '@pollium/readable/testing/request';
import { useApp } from '@tests/harness';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

const OFFLINE_ADDRESS = '127.0.0.1:9';
const MASTER = 'http://master.test:7787';
const BROKEN_MASTER = 'http://broken.test:7787';
const NEWER_SIXM = '99.0.0';

const silent = () => undefined;

describe('BrowseController', () => {
    const ctx = useApp();
    const game = new GameServer({ ...defaultSettings, host: '127.0.0.1', port: 0, name: 'Home', max: 4, password: 'pw' }, silent);
    const address = () => `127.0.0.1:${game.port}`;

    beforeAll(async () => {
        await game.start();
    });

    afterAll(async () => {
        await game.stop();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('lists favorites, online ones first', async () => {
        await request(ctx.app, savedRoutes.favorite, { body: { address: OFFLINE_ADDRESS, favorite: true } });
        await request(ctx.app, savedRoutes.favorite, { body: { address: address(), favorite: true } });

        const res = await request(ctx.app, browseRoutes.list, { query: { source: BrowseSource.Saved } });

        expect(res.data().servers.map((row) => [row.address, row.online, row.favorite])).toEqual([
            [address(), true, true],
            [OFFLINE_ADDRESS, false, true]
        ]);
        expect(res.data().servers[0]).toMatchObject({ name: 'Home', players: 0, max: 4, locked: true, mods: 0, needs: MINIMUM_SIXM_VERSION, outdated: false });
    });

    it('marks a server that needs a newer SixM than this launcher', async () => {
        const newer = new GameServer({ ...defaultSettings, host: '127.0.0.1', port: 0, name: 'Newer', need: NEWER_SIXM }, silent);
        await newer.start();
        await request(ctx.app, savedRoutes.favorite, { body: { address: `127.0.0.1:${newer.port}`, favorite: true } });

        const res = await request(ctx.app, browseRoutes.list, { query: { source: BrowseSource.Saved } });
        await newer.stop();

        expect(res.data().servers.find((row) => row.name === 'Newer')).toMatchObject({ needs: NEWER_SIXM, outdated: true });
    });

    it('drops a server once it is no longer a favorite', async () => {
        await request(ctx.app, savedRoutes.favorite, { body: { address: address(), favorite: true } });
        await request(ctx.app, savedRoutes.favorite, { body: { address: address(), favorite: false } });

        const res = await request(ctx.app, browseRoutes.list, { query: { source: BrowseSource.Saved } });

        expect(res.data().servers).toEqual([]);
    });

    it('asks every master list and names the ones that fail', async () => {
        await request(ctx.app, profileRoutes.update, { body: { masters: [MASTER, BROKEN_MASTER] } });
        const realFetch = globalThis.fetch;
        vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
            const url = String(input);
            if(url.startsWith(MASTER)) return Response.json({ data: [{ address: address(), name: 'Home', desc: '', players: 0, max: 4, version: '0.2.0', locked: true, seenAt: new Date().toISOString() }] });
            if(url.startsWith(BROKEN_MASTER)) return new Response('down', { status: 503 });
            return realFetch(input, init);
        });

        const res = await request(ctx.app, browseRoutes.list, { query: { source: BrowseSource.Internet } });

        expect(res.data().servers.map((row) => row.address)).toEqual([address()]);
        expect(res.data().problems).toEqual([`${BROKEN_MASTER}: answered 503`]);
    });

    it('finds servers on the local network', async () => {
        const lan = new GameServer({ ...defaultSettings, host: '0.0.0.0', port: 7789, name: 'Down the hall' }, silent);
        await lan.start();

        const res = await request(ctx.app, browseRoutes.list, { query: { source: BrowseSource.Lan } });
        await lan.stop();

        expect(res.data().servers.map((row) => row.name)).toContain('Down the hall');
    });
});
