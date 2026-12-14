import VodkaInstall from '../services/VodkaInstall';
import { dataDir } from '@/shared/config';
import { eventBus } from '@pollium/readable/events/EventBus';
import { ModsProgress } from '@vimp/contracts/game/domain';
import { gameRoutes } from '@vimp/contracts/game/routes';
import GameServer from '@vimp/server/modules/relay/services/GameServer';
import { defaultSettings } from '@vimp/server/shared/settings';
import { expectError, request } from '@pollium/readable/testing/request';
import { useApp } from '@tests/harness';
import { modsDir, resetVodka, testRoot } from '@tests/vodka';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const silent = () => undefined;

describe('server mods', () => {
    const ctx = useApp();
    const resources = join(testRoot(), 'server-resources');
    const modded = new GameServer({ ...defaultSettings, host: '127.0.0.1', port: 0, name: 'Modded', resources }, silent);
    const plain = new GameServer({ ...defaultSettings, host: '127.0.0.1', port: 0, name: 'Plain', resources: '' }, silent);
    const moddedAddress = () => `127.0.0.1:${modded.port}`;
    const newer = new GameServer({ ...defaultSettings, host: '127.0.0.1', port: 0, name: 'Newer', resources: '', need: '99.0.0' }, silent);
    const plainAddress = () => `127.0.0.1:${plain.port}`;
    let running = false;

    beforeAll(async () => {
        mkdirSync(join(resources, 'Weather', 'Weather'), { recursive: true });
        writeFileSync(join(resources, 'Weather', 'resource.json'), JSON.stringify({ version: '1.2.0' }));
        writeFileSync(join(resources, 'Weather', 'Weather.asi'), 'weather plugin');
        writeFileSync(join(resources, 'Weather', 'Weather', 'config.ini'), 'rain=1');
        await modded.start();
        await plain.start();
        await newer.start();
    });

    afterAll(async () => {
        await modded.stop();
        await plain.stop();
        await newer.stop();
    });

    beforeEach(() => {
        resetVodka();
        writeFileSync(join(modsDir(), 'Kerosene.asi'), 'my own mod');
        running = false;
        vi.spyOn(VodkaInstall.prototype, 'isRunning').mockImplementation(async () => running);
        vi.spyOn(VodkaInstall.prototype, 'open').mockImplementation(() => undefined);
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    const join_ = (address: string, acceptMods: string | null = null) => request(ctx.app, gameRoutes.join, { body: { address, password: null, acceptMods } });

    it('describes the mods a server ships', async () => {
        const res = await request(ctx.app, gameRoutes.mods, { query: { address: moddedAddress() } });

        expect(res.data()).toMatchObject({ mods: [{ name: 'Weather', version: '1.2.0', files: 2, size: 20 }], size: 20, accepted: false, hash: expect.any(String) });
    });

    it('refuses a server that needs a newer VIMP and asks to update', async () => {
        const res = await join_(`127.0.0.1:${newer.port}`);

        expectError(res, 426, 'Game::UpdateVIMP:99.0.0');
        expect(VodkaInstall.prototype.open).not.toHaveBeenCalled();
    });

    it('asks before installing a server\'s mods', async () => {
        const res = await join_(moddedAddress());

        expectError(res, 409, 'Game::ModsNeedConsent');
        expect(existsSync(join(modsDir(), 'Weather.asi'))).toBe(false);
    });

    it('installs the accepted mods and sets the player\'s own aside', async () => {
        const { hash } = (await request(ctx.app, gameRoutes.mods, { query: { address: moddedAddress() } })).data();

        const res = await join_(moddedAddress(), hash);

        expect(res.status).toBe(200);
        expect(readFileSync(join(modsDir(), 'Weather.asi'), 'utf8')).toBe('weather plugin');
        expect(readFileSync(join(modsDir(), 'Weather', 'config.ini'), 'utf8')).toBe('rain=1');
        expect(existsSync(join(modsDir(), 'Kerosene.asi'))).toBe(false);
        expect(existsSync(join(modsDir(), '.vimp-disabled', 'Kerosene.asi'))).toBe(true);
        expect((await request(ctx.app, gameRoutes.mods, { query: { address: moddedAddress() } })).data().accepted).toBe(true);
    });

    it('reports the download progress of the mods it installs', async () => {
        rmSync(join(dataDir, 'resources'), { recursive: true, force: true });
        const emit = vi.spyOn(eventBus, 'emit');
        const { hash } = (await request(ctx.app, gameRoutes.mods, { query: { address: moddedAddress() } })).data();

        await join_(moddedAddress(), hash);

        const frames = emit.mock.calls
            .filter(([event]) => event === 'mods.progress')
            .map(([, payload]) => (payload as { progress: ModsProgress }).progress);
        expect(frames.map((frame) => frame.file).filter((file) => file !== null).sort()).toEqual(['Weather.asi', 'Weather/config.ini']);
        expect(frames.every((frame) => frame.address === moddedAddress() && frame.total === 20)).toBe(true);
        const done = frames.map((frame) => frame.done);
        expect(done).toEqual([...done].sort((a, b) => a - b));
        expect(frames.at(-1)).toEqual({ address: moddedAddress(), done: 20, total: 20, file: null });
    });

    it('counts cached mods as done without downloading them again', async () => {
        const { hash } = (await request(ctx.app, gameRoutes.mods, { query: { address: moddedAddress() } })).data();
        await join_(moddedAddress(), hash);
        resetVodka();
        const emit = vi.spyOn(eventBus, 'emit');

        await join_(moddedAddress(), hash);

        const frames = emit.mock.calls.filter(([event]) => event === 'mods.progress');
        expect(frames).toEqual([['mods.progress', { progress: { address: moddedAddress(), done: 20, total: 20, file: null } }]]);
    });

    it('puts everything back when the player leaves with the game closed', async () => {
        const { hash } = (await request(ctx.app, gameRoutes.mods, { query: { address: moddedAddress() } })).data();
        await join_(moddedAddress(), hash);

        await request(ctx.app, gameRoutes.leave);

        expect(readFileSync(join(modsDir(), 'Kerosene.asi'), 'utf8')).toBe('my own mod');
        expect(existsSync(join(modsDir(), 'Weather.asi'))).toBe(false);
        expect(existsSync(join(modsDir(), 'Weather'))).toBe(false);
        expect(existsSync(join(modsDir(), '.vimp-disabled'))).toBe(false);
    });

    it('puts everything back once the game it started has closed', async () => {
        const { hash } = (await request(ctx.app, gameRoutes.mods, { query: { address: moddedAddress() } })).data();
        await join_(moddedAddress(), hash);
        running = true;
        await request(ctx.app, gameRoutes.read);
        running = false;

        await request(ctx.app, gameRoutes.read);

        expect(existsSync(join(modsDir(), 'Kerosene.asi'))).toBe(true);
        expect(existsSync(join(modsDir(), 'Weather.asi'))).toBe(false);
    });

    it('needs the game closed to switch to a server with other mods', async () => {
        await join_(plainAddress());
        running = true;

        const res = await join_(moddedAddress());

        expectError(res, 409, 'Game::CloseGameForMods');
    });

    it('joins a server without mods with the player\'s own set aside', async () => {
        const res = await join_(plainAddress());

        expect(res.status).toBe(200);
        expect(existsSync(join(modsDir(), '.vimp-disabled', 'Kerosene.asi'))).toBe(true);
    });
});
