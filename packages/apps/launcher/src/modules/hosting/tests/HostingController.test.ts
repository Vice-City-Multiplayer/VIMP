import { hostingRoutes } from '@vodka-mp/contracts/hosting/routes';
import { queryServer } from '@vodka-mp/udp/query';
import { expectError, request } from '@pollium/readable/testing/request';
import { useApp } from '@tests/harness';
import dgram from 'node:dgram';
import { describe, expect, it } from 'vitest';

const PORT_RANGE = 20000;
const PORT_FLOOR = 40000;

const freePort = () => PORT_FLOOR + Math.floor(Math.random() * PORT_RANGE);

const settingsOn = (port: number) => ({ name: 'Home', desc: 'a test run', port, max: 4, password: '', announce: false });

describe('HostingController', () => {
    const ctx = useApp();

    it('runs a game server others can reach', async () => {
        const port = freePort();

        const res = await request(ctx.app, hostingRoutes.start, { body: settingsOn(port) });
        const probe = await queryServer({ host: '127.0.0.1', port });

        expect(res.data()).toMatchObject({ running: true, settings: settingsOn(port), players: [] });
        expect(probe?.info).toMatchObject({ name: 'Home', desc: 'a test run', max: 4 });
    });

    it('remembers the settings after it stops', async () => {
        const port = freePort();
        await request(ctx.app, hostingRoutes.start, { body: settingsOn(port) });

        const res = await request(ctx.app, hostingRoutes.stop);

        expect(res.data()).toMatchObject({ running: false, settings: settingsOn(port) });
        expect(await queryServer({ host: '127.0.0.1', port }, 300)).toBeNull();
    });

    it('runs one server at a time', async () => {
        await request(ctx.app, hostingRoutes.start, { body: settingsOn(freePort()) });

        const res = await request(ctx.app, hostingRoutes.start, { body: settingsOn(freePort()) });

        expectError(res, 409, 'Hosting::AlreadyRunning');
    });

    it('names a port another program holds', async () => {
        const holder = dgram.createSocket('udp4');
        await new Promise<void>((resolve) => holder.bind(0, resolve));
        const port = holder.address().port;

        const res = await request(ctx.app, hostingRoutes.start, { body: settingsOn(port) });
        holder.close();

        expectError(res, 409, `Hosting::PortInUse:${port}`);
    });
});
