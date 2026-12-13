import { defaultSettings } from '../../../shared/settings';
import Announcer from '../services/Announcer';
import { createServer, Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const GAME_PORT = 7788;

const silent = () => undefined;

describe('Announcer', () => {
    let master: Server;
    let bodies: unknown[];
    let url: string;

    beforeEach(async () => {
        bodies = [];
        master = createServer((req, res) => {
            let raw = '';
            req.on('data', (chunk) => raw += chunk);
            req.on('end', () => {
                bodies.push(JSON.parse(raw));
                res.end('{}');
            });
        });
        await new Promise<void>((resolve) => master.listen(0, '127.0.0.1', resolve));
        url = `http://127.0.0.1:${(master.address() as AddressInfo).port}`;
    });

    afterEach(async () => {
        await new Promise((resolve) => master.close(resolve));
    });

    it('declares the configured public host', async () => {
        const announcer = new Announcer({ ...defaultSettings, masters: [url], publicHost: 'play.example.com' }, silent, async () => '1.2.3.4');

        await announcer.announce(GAME_PORT);

        expect(bodies).toEqual([{ port: GAME_PORT, host: 'play.example.com' }]);
    });

    it('declares the detected public ip once', async () => {
        let lookups = 0;
        const announcer = new Announcer({ ...defaultSettings, masters: [url] }, silent, async () => {
            lookups++;
            return '1.2.3.4';
        });

        await announcer.announce(GAME_PORT);
        await announcer.announce(GAME_PORT);

        expect(bodies).toEqual([{ port: GAME_PORT, host: '1.2.3.4' }, { port: GAME_PORT, host: '1.2.3.4' }]);
        expect(lookups).toBe(1);
    });

    it('lets the master use the connection address when detection fails', async () => {
        const announcer = new Announcer({ ...defaultSettings, masters: [url] }, silent, async () => undefined);

        await announcer.announce(GAME_PORT);

        expect(bodies).toEqual([{ port: GAME_PORT }]);
    });
});
