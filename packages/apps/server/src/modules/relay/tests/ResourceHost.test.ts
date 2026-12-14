import FakeClient from '../../../../tests/fake-client';
import { defaultSettings } from '../../../shared/settings';
import GameServer from '../services/GameServer';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const PLUGIN = 'native weather mod';
const CONFIG = 'rain=1';

const silent = () => undefined;
const sha = (text: string) => createHash('sha256').update(text).digest('hex');

describe('ResourceHost', () => {
    const root = mkdtempSync(join(tmpdir(), 'vimp-resources-'));
    let server: GameServer;
    const url = (path: string) => `http://127.0.0.1:${server.port}${path}`;

    beforeAll(async () => {
        mkdirSync(join(root, 'Weather', 'Weather'), { recursive: true });
        writeFileSync(join(root, 'Weather', 'resource.json'), JSON.stringify({ version: '1.2.0' }));
        writeFileSync(join(root, 'Weather', 'Weather.asi'), PLUGIN);
        writeFileSync(join(root, 'Weather', 'Weather', 'config.ini'), CONFIG);
        mkdirSync(join(root, 'bad name'));
        writeFileSync(join(root, 'bad name', 'x.asi'), 'x');
        server = new GameServer({ ...defaultSettings, host: '127.0.0.1', port: 0, resources: root }, silent);
        await server.start();
    });

    afterAll(async () => {
        await server.stop();
        rmSync(root, { recursive: true, force: true });
    });

    it('lists every resource with its files and digests', async () => {
        const manifest: unknown = await (await fetch(url('/resources'))).json();

        expect(manifest).toEqual({
            resources: [{
                name: 'Weather',
                version: '1.2.0',
                files: expect.arrayContaining([
                    { path: 'Weather.asi', sha256: sha(PLUGIN), size: PLUGIN.length },
                    { path: 'Weather/config.ini', sha256: sha(CONFIG), size: CONFIG.length }
                ])
            }]
        });
    });

    it('serves the files it lists and nothing else', async () => {
        expect(await (await fetch(url('/resources/Weather/Weather/config.ini'))).text()).toBe(CONFIG);
        expect((await fetch(url('/resources/Weather/resource.json'))).status).toBe(404);
        expect((await fetch(url('/resources/Weather/..%2F..%2Fpackage.json'))).status).toBe(404);
        expect((await fetch(url('/'))).status).toBe(404);
    });

    it('counts its resources in the server info', async () => {
        const browser = new FakeClient(server.port);
        browser.send({ t: 'info', n: 1 });

        expect((await browser.next('info')).res).toBe(1);
        browser.close();
    });
});
