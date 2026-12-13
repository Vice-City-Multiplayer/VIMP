import Listing from '../models/Listing';
import { LISTING_TTL_MS, MAX_LISTINGS_PER_HOST } from '../services/Listings';
import { listingRoutes } from '@vodka-mp/contracts/listing/routes';
import GameServer from '@vodka-mp/server/modules/relay/services/GameServer';
import { defaultSettings } from '@vodka-mp/server/shared/settings';
import { expectError, request } from '@pollium/readable/testing/request';
import { useApp } from '@tests/harness';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const UNUSED_PORT = 9;

const silent = () => undefined;

const seed = (address: string, seenAt: Date) => Listing.create({
    address,
    host: '127.0.0.1',
    name: address,
    desc: '',
    players: 0,
    max: 8,
    version: '0.2.0',
    locked: false,
    seenAt
}).save();

describe('ListingController', () => {
    const ctx = useApp();
    const game = new GameServer({ ...defaultSettings, host: '127.0.0.1', port: 0, name: 'Home', max: 4 }, silent);

    beforeAll(async () => {
        await game.start();
    });

    afterAll(async () => {
        await game.stop();
    });

    it('lists a server that answers over udp', async () => {
        const announced = await request(ctx.app, listingRoutes.announce, { body: { port: game.port } });
        const listed = await request(ctx.app, listingRoutes.list);

        expect(announced.status).toBe(200);
        expect(announced.data()).toEqual({ address: `127.0.0.1:${game.port}` });
        expect(listed.data()).toEqual([expect.objectContaining({ address: `127.0.0.1:${game.port}`, name: 'Home', max: 4, locked: false })]);
    });

    it('keeps one row per server when it announces again', async () => {
        await request(ctx.app, listingRoutes.announce, { body: { port: game.port } });
        await request(ctx.app, listingRoutes.announce, { body: { port: game.port } });

        expect(await Listing.count()).toBe(1);
    });

    it('refuses a server it cannot reach', async () => {
        const res = await request(ctx.app, listingRoutes.announce, { body: { port: UNUSED_PORT } });

        expectError(res, 502, `Listing::Unreachable:127.0.0.1:${UNUSED_PORT}`);
        expect(await Listing.count()).toBe(0);
    });

    it('lists a server under the host it declares', async () => {
        const res = await request(ctx.app, listingRoutes.announce, { body: { port: game.port, host: 'localhost' } });

        expect(res.data()).toEqual({ address: `localhost:${game.port}` });
    });

    it('refuses a declared host it cannot reach', async () => {
        const res = await request(ctx.app, listingRoutes.announce, { body: { port: UNUSED_PORT, host: 'localhost' } });

        expectError(res, 502, `Listing::Unreachable:localhost:${UNUSED_PORT}`);
    });

    it('refuses a malformed host', async () => {
        const res = await request(ctx.app, listingRoutes.announce, { body: { port: game.port, host: 'a b/c' } });

        expectError(res, 400, 'Request::ValidationFailed');
    });

    it('refuses a port outside the range', async () => {
        const res = await request(ctx.app, listingRoutes.announce, { body: { port: 70000 } });

        expectError(res, 400, 'Request::ValidationFailed');
    });

    it('caps the servers one address may list', async () => {
        for(let index = 0; index < MAX_LISTINGS_PER_HOST; index++) await seed(`127.0.0.1:${20000 + index}`, new Date());

        const res = await request(ctx.app, listingRoutes.announce, { body: { port: game.port } });

        expectError(res, 429, 'Listing::TooManyFromAddress');
    });

    it('hides servers that stopped announcing', async () => {
        await seed('127.0.0.1:30000', new Date(Date.now() - LISTING_TTL_MS - 1000));
        await seed('127.0.0.1:30001', new Date());

        const res = await request(ctx.app, listingRoutes.list);

        expect(res.data().map((listing) => listing.address)).toEqual(['127.0.0.1:30001']);
    });
});
