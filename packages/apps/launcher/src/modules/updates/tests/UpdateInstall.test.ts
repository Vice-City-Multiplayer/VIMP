import Setup from '../services/Setup';
import { dataDir } from '@/shared/config';
import { eventBus } from '@pollium/readable/events/EventBus';
import { InstallPhase, UpdateInstall } from '@vimp/contracts/updates/domain';
import { updateRoutes } from '@vimp/contracts/updates/routes';
import { expectError, request } from '@pollium/readable/testing/request';
import { useApp } from '@tests/harness';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, MockInstance, vi } from 'vitest';

const RELEASES = 'https://api.github.com/repos/Vice-City-Multiplayer/VIMP/releases/latest';
const PAGE = 'https://github.com/Vice-City-Multiplayer/VIMP/releases/tag/v9.0.0';
const INSTALLER = 'https://github.com/Vice-City-Multiplayer/VIMP/releases/download/v9.0.0/VIMP-Setup-9.0.0.exe';
const SETUP_BYTES = Buffer.from('a pretend NSIS installer');
const SETUP_SHA256 = createHash('sha256').update(SETUP_BYTES).digest('hex');
const OTHER_SHA256 = createHash('sha256').update('something else').digest('hex');
const MISMATCH = 'The downloaded update did not match the release. Try again.';

interface Asset{
    name: string;
    browser_download_url: string;
    size?: number;
    digest?: string | null;
}

const setupAsset = (overrides: Partial<Asset> = {}): Asset => ({
    name: 'VIMP-Setup-9.0.0.exe',
    browser_download_url: INSTALLER,
    size: SETUP_BYTES.length,
    digest: `sha256:${SETUP_SHA256}`,
    ...overrides
});

const answer = (tag: string, assets: Asset[], setup: Buffer = SETUP_BYTES) => {
    const realFetch = globalThis.fetch;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
        if(String(input) === RELEASES) return Response.json({ tag_name: tag, html_url: PAGE, draft: false, prerelease: false, assets });
        if(String(input) === INSTALLER) return new Response(setup);
        return realFetch(input, init);
    });
};

const installFrames = (emit: { mock: { calls: unknown[][] } }) => emit.mock.calls
    .filter(([event]) => event === 'update.changed')
    .map(([, payload]) => (payload as { install: UpdateInstall }).install);

const settled = async (emit: { mock: { calls: unknown[][] } }) => {
    await vi.waitFor(() => {
        const phase = installFrames(emit).at(-1)?.phase;
        expect(phase === InstallPhase.Installing || phase === InstallPhase.Failed).toBe(true);
    });
    return installFrames(emit).at(-1);
};

describe('update install', () => {
    const ctx = useApp();
    const installerPath = join(dataDir, 'updates', 'VIMP-Setup-9.0.0.exe');
    let run: MockInstance<(path: string) => Promise<void>>;

    beforeEach(() => {
        run = vi.spyOn(Setup.prototype, 'run').mockResolvedValue(undefined);
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('downloads the installer of a newer release and starts it', async () => {
        answer('v9.0.0', [setupAsset()]);
        const emit = vi.spyOn(eventBus, 'emit');

        const res = await request(ctx.app, updateRoutes.install);

        expect(res.data()).toEqual({ phase: InstallPhase.Downloading, version: '9.0.0', received: 0, total: SETUP_BYTES.length, message: null });
        expect(await settled(emit)).toEqual({ phase: InstallPhase.Installing, version: '9.0.0', received: SETUP_BYTES.length, total: SETUP_BYTES.length, message: null });
        expect(run).toHaveBeenCalledWith(installerPath);
        expect(readFileSync(installerPath)).toEqual(SETUP_BYTES);
    });

    it('trusts the size alone when GitHub has no digest', async () => {
        answer('v9.0.0', [setupAsset({ digest: null })]);
        const emit = vi.spyOn(eventBus, 'emit');

        await request(ctx.app, updateRoutes.install);

        expect((await settled(emit))?.phase).toBe(InstallPhase.Installing);
        expect(run).toHaveBeenCalledWith(installerPath);
    });

    it('refuses an installer whose digest does not match', async () => {
        answer('v9.0.0', [setupAsset({ digest: `sha256:${OTHER_SHA256}` })]);
        const emit = vi.spyOn(eventBus, 'emit');

        await request(ctx.app, updateRoutes.install);

        expect(await settled(emit)).toMatchObject({ phase: InstallPhase.Failed, message: MISMATCH });
        expect(run).not.toHaveBeenCalled();
        expect(existsSync(join(dataDir, 'updates'))).toBe(false);
    });

    it('refuses an installer of another size', async () => {
        answer('v9.0.0', [setupAsset({ size: SETUP_BYTES.length + 1 })]);
        const emit = vi.spyOn(eventBus, 'emit');

        await request(ctx.app, updateRoutes.install);

        expect(await settled(emit)).toMatchObject({ phase: InstallPhase.Failed, message: MISMATCH });
        expect(run).not.toHaveBeenCalled();
    });

    it('reports an installer that does not start', async () => {
        answer('v9.0.0', [setupAsset()]);
        run.mockRejectedValue(new Error('spawn EACCES'));
        const emit = vi.spyOn(eventBus, 'emit');

        await request(ctx.app, updateRoutes.install);

        expect(await settled(emit)).toMatchObject({ phase: InstallPhase.Failed, message: 'The installer could not start. Try again.' });
    });

    it('does not install the release it is already on', async () => {
        answer('v0.0.1', [setupAsset()]);

        const res = await request(ctx.app, updateRoutes.install);

        expectError(res, 409, 'Update::UpToDate');
        expect(run).not.toHaveBeenCalled();
    });

    it('needs a release with an installer', async () => {
        answer('v9.0.0', [{ name: 'VIMP-9.0.0.zip', browser_download_url: INSTALLER, size: SETUP_BYTES.length }]);

        const res = await request(ctx.app, updateRoutes.install);

        expectError(res, 409, 'Update::NoInstaller');
    });
});
