import { formatAddress, GameAddress } from './address';
import { decodeInfo, encode } from './codec';
import { InfoMessage } from '@vodka-mp/contracts/wire/messages';
import dgram from 'node:dgram';

export interface ServerProbe{
    address: string;
    info: InfoMessage;
    pingMs: number;
}

const NONCE_RANGE = 2 ** 31;
const QUERY_TIMEOUT_MS = 1500;
const LAN_WAIT_MS = 800;
const BROADCAST_HOST = '255.255.255.255';
const LOOPBACK_HOST = '127.0.0.1';

const nonce = () => Math.floor(Math.random() * NONCE_RANGE);

const elapsedSince = (startedAt: number) => Math.round(performance.now() - startedAt);

export const queryServer = (address: GameAddress, timeoutMs = QUERY_TIMEOUT_MS): Promise<ServerProbe | null> => new Promise((resolve) => {
    const socket = dgram.createSocket('udp4');
    const asked = nonce();
    const startedAt = performance.now();
    let settled = false;

    const settle = (probe: ServerProbe | null) => {
        if(settled) return;
        settled = true;
        clearTimeout(timer);
        socket.close();
        resolve(probe);
    };

    const timer = setTimeout(() => settle(null), timeoutMs);
    socket.on('error', () => settle(null));
    socket.on('message', (packet) => {
        const info = decodeInfo(packet);
        if(info?.n !== asked) return;
        settle({ address: formatAddress(address), info, pingMs: elapsedSince(startedAt) });
    });
    socket.send(encode({ t: 'info', n: asked }), address.port, address.host, (error) => {
        if(error) settle(null);
    });
});

export const discoverLan = (ports: number[], waitMs = LAN_WAIT_MS): Promise<ServerProbe[]> => new Promise((resolve) => {
    const socket = dgram.createSocket('udp4');
    const asked = nonce();
    const startedAt = performance.now();
    const found = new Map<string, ServerProbe>();

    socket.on('message', (packet, remote) => {
        const info = decodeInfo(packet);
        if(info?.n !== asked) return;
        const address = formatAddress({ host: remote.address, port: remote.port });
        if(!found.has(address)) found.set(address, { address, info, pingMs: elapsedSince(startedAt) });
    });
    socket.bind(0, () => {
        socket.setBroadcast(true);
        const question = encode({ t: 'info', n: asked });
        for(const port of ports){
            socket.send(question, port, BROADCAST_HOST);
            socket.send(question, port, LOOPBACK_HOST);
        }
    });
    setTimeout(() => {
        socket.close();
        resolve([...found.values()]);
    }, waitMs);
});
