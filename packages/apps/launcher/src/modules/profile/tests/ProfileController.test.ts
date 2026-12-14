import { DEFAULT_MASTER } from '@vimp/contracts/listing/defaults';
import { profileRoutes } from '@vimp/contracts/profile/routes';
import { expectError, request } from '@pollium/readable/testing/request';
import { useApp } from '@tests/harness';
import { describe, expect, it } from 'vitest';

const PLAYER_NAME = /^[A-Z][a-z]+[A-Z][a-z]+[1-9][0-9]$/;

describe('ProfileController', () => {
    const ctx = useApp();

    it('starts with a generated name', async () => {
        const res = await request(ctx.app, profileRoutes.read);

        expect(res.data()).toEqual({ name: expect.stringMatching(PLAYER_NAME), vodkaDir: null, nametags: true, masters: [DEFAULT_MASTER] });
    });

    it('keeps the generated name between reads', async () => {
        const first = await request(ctx.app, profileRoutes.read);
        const second = await request(ctx.app, profileRoutes.read);

        expect(second.data().name).toBe(first.data().name);
    });

    it('generates a name again when it is cleared', async () => {
        const res = await request(ctx.app, profileRoutes.update, { body: { name: '   ' } });

        expect(res.data().name).toMatch(PLAYER_NAME);
    });

    it('keeps what changes and trims the name', async () => {
        await request(ctx.app, profileRoutes.update, { body: { name: '  Ana ', masters: ['http://a.test:7787', 'http://a.test:7787'] } });
        const res = await request(ctx.app, profileRoutes.update, { body: { nametags: false } });

        expect(res.data()).toEqual({ name: 'Ana', vodkaDir: null, nametags: false, masters: ['http://a.test:7787'] });
    });

    it('refuses a master that is not a web address', async () => {
        const res = await request(ctx.app, profileRoutes.update, { body: { masters: ['ftp://a.test'] } });

        expectError(res, 400, 'Request::ValidationFailed');
    });
});
