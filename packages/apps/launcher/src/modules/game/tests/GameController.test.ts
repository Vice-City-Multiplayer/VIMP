import ServerResources from '../services/ServerResources';
import VodkaInstall from '../services/VodkaInstall';
import SavedServer from '@/modules/saved/models/SavedServer';
import { LinkState, PluginState } from '@sixm/contracts/game/domain';
import { gameRoutes } from '@sixm/contracts/game/routes';
import { profileRoutes } from '@sixm/contracts/profile/routes';
import { expectError, request } from '@pollium/readable/testing/request';
import { useApp } from '@tests/harness';
import { modsDir, readConnect, resetVodka, writeStatus } from '@tests/vodka';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const STALE_SECONDS = 60;

const status = (time: number) => ({
    mod_version: '0.1.0',
    state: LinkState.Connected,
    server: '10.0.0.2:7788',
    server_name: 'Home',
    message: null,
    players: 2,
    ping_ms: 31,
    in_world: true,
    can_spawn: true,
    time
});

describe('GameController', () => {
    const ctx = useApp();
    let running = false;
    let opened = 0;

    const named = () => request(ctx.app, profileRoutes.update, { body: { name: 'Ana' } });

    beforeEach(() => {
        resetVodka();
        running = false;
        opened = 0;
        vi.spyOn(ServerResources.prototype, 'resolve').mockResolvedValue({ manifest: { resources: [] }, hash: null });
        vi.spyOn(VodkaInstall.prototype, 'isRunning').mockImplementation(async () => running);
        vi.spyOn(VodkaInstall.prototype, 'open').mockImplementation(() => {
            opened += 1;
        });
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('joins under the generated name when none was picked', async () => {
        await request(ctx.app, gameRoutes.join, { body: { address: '10.0.0.2:7788', password: null } });

        expect(readConnect()?.name).toMatch(/^[A-Z][a-z]+[A-Z][a-z]+[1-9][0-9]$/);
    });

    it('installs the plugin, points the mod at the server and opens VODKA', async () => {
        await named();

        const res = await request(ctx.app, gameRoutes.join, { body: { address: '10.0.0.2:7788', password: 'pw' } });

        expect(res.data()).toEqual({ openedVodka: true });
        expect(existsSync(join(modsDir(), 'SixM.asi'))).toBe(true);
        expect(readConnect()).toEqual({ server: '10.0.0.2:7788', name: 'Ana', password: 'pw', nametags: true, session: 1 });
        expect(opened).toBe(1);
        expect(await SavedServer.findOneBy({ address: '10.0.0.2:7788' })).toMatchObject({ favorite: false, joinedAt: expect.any(Date) });
    });

    it('removes the plugin it shipped under its old name', async () => {
        await named();
        mkdirSync(modsDir(), { recursive: true });
        writeFileSync(join(modsDir(), 'VodkaMP.asi'), 'old plugin');

        await request(ctx.app, gameRoutes.join, { body: { address: '10.0.0.2:7788', password: null } });

        expect(existsSync(join(modsDir(), 'VodkaMP.asi'))).toBe(false);
        expect(existsSync(join(modsDir(), 'SixM.asi'))).toBe(true);
    });

    it('switches server in a running game without opening VODKA again', async () => {
        await named();
        await request(ctx.app, gameRoutes.join, { body: { address: '10.0.0.2:7788', password: null } });
        running = true;

        const res = await request(ctx.app, gameRoutes.join, { body: { address: '10.0.0.3:7788', password: null } });

        expect(res.data()).toEqual({ openedVodka: false });
        expect(readConnect()).toMatchObject({ server: '10.0.0.3:7788', session: 2 });
        expect(opened).toBe(1);
    });

    it('will not replace the plugin while the game runs', async () => {
        await named();
        writeFileSync(join(modsDir(), 'SixM.asi'), 'plugin v1');
        running = true;

        const res = await request(ctx.app, gameRoutes.join, { body: { address: '10.0.0.2:7788', password: null } });

        expectError(res, 409, 'Game::GameRunning');
        expect(existsSync(join(modsDir(), 'SixM', 'connect.json'))).toBe(false);
    });

    it('tells the mod to leave', async () => {
        await named();
        await request(ctx.app, gameRoutes.join, { body: { address: '10.0.0.2:7788', password: null } });

        const res = await request(ctx.app, gameRoutes.leave);

        expect(res.data().target).toBeNull();
        expect(readConnect()).toMatchObject({ server: null, session: 2 });
    });

    it('reports a plugin that differs from the bundled one', async () => {
        writeFileSync(join(modsDir(), 'SixM.asi'), 'plugin v1');

        const res = await request(ctx.app, gameRoutes.read);

        expect(res.data().plugin).toBe(PluginState.Outdated);
    });

    it('reads the link the mod reports while it is fresh', async () => {
        writeStatus(status(Math.floor(Date.now() / 1000)));

        const res = await request(ctx.app, gameRoutes.read);

        expect(res.data().link).toEqual({
            state: LinkState.Connected,
            server: '10.0.0.2:7788',
            serverName: 'Home',
            message: null,
            players: 2,
            pingMs: 31,
            inWorld: true,
            canSpawn: true
        });
    });

    it('ignores a status the game stopped writing', async () => {
        writeStatus(status(Math.floor(Date.now() / 1000) - STALE_SECONDS));

        const res = await request(ctx.app, gameRoutes.read);

        expect(res.data().link).toBeNull();
    });
});
