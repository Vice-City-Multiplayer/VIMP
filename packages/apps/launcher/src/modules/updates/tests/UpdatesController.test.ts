import { isNewer } from '../utils/version';
import { config } from '@/shared/config';
import { updateRoutes } from '@vimp/contracts/updates/routes';
import { request } from '@pollium/readable/testing/request';
import { useApp } from '@tests/harness';
import { afterEach, describe, expect, it, vi } from 'vitest';

const RELEASES = 'https://api.github.com/repos/Vice-City-Multiplayer/VIMP/releases/latest';
const PAGE = 'https://github.com/Vice-City-Multiplayer/VIMP/releases/tag/v9.0.0';
const INSTALLER = 'https://github.com/Vice-City-Multiplayer/VIMP/releases/download/v9.0.0/VIMP-Setup-9.0.0.exe';

const release = (tag: string, assets: { name: string; browser_download_url: string }[] = []) => ({
    tag_name: tag,
    html_url: PAGE,
    draft: false,
    prerelease: false,
    assets
});

const answer = (body: unknown, status = 200) => {
    const realFetch = globalThis.fetch;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
        if(String(input) === RELEASES) return Response.json(body, { status });
        return realFetch(input, init);
    });
};

describe('UpdatesController', () => {
    const ctx = useApp();

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('offers the installer of a newer release', async () => {
        answer(release('v9.0.0', [{ name: 'VIMP-Setup-9.0.0.exe', browser_download_url: INSTALLER }]));

        const res = await request(ctx.app, updateRoutes.read);

        expect(res.data()).toEqual({ current: config.version, latest: '9.0.0', available: true, url: INSTALLER });
    });

    it('points at the release page when it has no installer yet', async () => {
        answer(release('v9.0.0'));

        const res = await request(ctx.app, updateRoutes.read);

        expect(res.data()).toMatchObject({ available: true, url: PAGE });
    });

    it('stays quiet on the current release', async () => {
        answer(release(`v${config.version}`));

        const res = await request(ctx.app, updateRoutes.read);

        expect(res.data()).toMatchObject({ latest: config.version, available: false });
    });

    it('stays quiet when GitHub does not answer', async () => {
        answer({ message: 'rate limited' }, 403);

        const res = await request(ctx.app, updateRoutes.read);

        expect(res.data()).toEqual({ current: config.version, latest: null, available: false, url: null });
    });

    it('compares versions part by part', () => {
        expect(isNewer('0.10.0', '0.9.9')).toBe(true);
        expect(isNewer('v1.0.0', '1.0.0')).toBe(false);
        expect(isNewer('0.2.9', '0.3.0')).toBe(false);
    });
});
