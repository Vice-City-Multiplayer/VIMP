import { decodeInfo } from '../codec';
import { parseAddress } from '../address';
import { encode } from '../codec';
import { discoverLan, queryServer } from '../query';
import { InfoMessage, PROTOCOL_VERSION } from '@sixm/contracts/wire/messages';
import dgram from 'node:dgram';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const UNUSED_PORT = 9;
const SHORT_WAIT_MS = 300;

const infoFor = (n: number | undefined): InfoMessage => ({
    t: 'info',
    n,
    name: 'Test',
    desc: '',
    players: 1,
    max: 8,
    ver: '0.2.0',
    proto: PROTOCOL_VERSION,
    pw: false,
    names: ['Ana']
});

describe('queryServer', () => {
    let responder: dgram.Socket;
    let port = 0;

    beforeEach(async () => {
        responder = dgram.createSocket('udp4');
        responder.on('message', (packet, remote) => {
            const asked = JSON.parse(packet.toString()) as { n?: number };
            responder.send(encode(infoFor(asked.n)), remote.port, remote.address);
        });
        await new Promise<void>((resolve) => responder.bind(0, '127.0.0.1', resolve));
        port = responder.address().port;
    });

    afterEach(() => {
        responder.close();
    });

    it('reads the info a server answers', async () => {
        const probe = await queryServer({ host: '127.0.0.1', port });

        expect(probe?.address).toBe(`127.0.0.1:${port}`);
        expect(probe?.info.names).toEqual(['Ana']);
        expect(probe?.pingMs).toBeGreaterThanOrEqual(0);
    });

    it('answers null when nobody listens', async () => {
        expect(await queryServer({ host: '127.0.0.1', port: UNUSED_PORT }, SHORT_WAIT_MS)).toBeNull();
    });

    it('finds the server on the local machine', async () => {
        const found = await discoverLan([port], SHORT_WAIT_MS);

        expect(found.map((probe) => probe.info.name)).toContain('Test');
    });
});

describe('parseAddress', () => {
    it('reads info from newer servers that add fields', () => {
        const info = { t: 'info', n: 1, name: 'New', desc: '', players: 0, max: 8, ver: '9.0.0', proto: 1, pw: false, names: [], res: 2, future: true };

        expect(decodeInfo(Buffer.from(JSON.stringify(info)))).toMatchObject({ name: 'New', res: 2 });
    });

    it('keeps the port that is written', () => {
        expect(parseAddress('play.example.com:9000')).toEqual({ host: 'play.example.com', port: 9000 });
    });

    it('uses the game port when none is written', () => {
        expect(parseAddress(' 10.0.0.2 ')).toEqual({ host: '10.0.0.2', port: 7788 });
    });
});
