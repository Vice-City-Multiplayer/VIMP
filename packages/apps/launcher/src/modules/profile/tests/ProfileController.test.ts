import { DEFAULT_MASTER } from '@vodka-mp/contracts/listing/defaults';
import { profileRoutes } from '@vodka-mp/contracts/profile/routes';
import { expectError, request } from '@pollium/readable/testing/request';
import { useApp } from '@tests/harness';
import { describe, expect, it } from 'vitest';

describe('ProfileController', () => {
    const ctx = useApp();

    it('starts with an empty profile', async () => {
        const res = await request(ctx.app, profileRoutes.read);

        expect(res.data()).toEqual({ name: '', vodkaDir: null, nametags: true, masters: [DEFAULT_MASTER] });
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
