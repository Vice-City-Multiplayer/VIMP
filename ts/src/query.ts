// UDP "info" queries: ping one server, or find servers on the local network.

import dgram from 'node:dgram';
import { DEFAULT_PORT, encode, parseInfo, type ServerInfo } from './protocol.js';

export interface QueryResult extends ServerInfo {
  address: string;
  ping: number;
}

/** Ask one server for its info; null on timeout. */
export function queryServer(host: string, port: number, timeoutMs = 1500): Promise<QueryResult | null> {
  return new Promise((resolve) => {
    const sock = dgram.createSocket('udp4');
    const nonce = Math.floor(Math.random() * 2 ** 31);
    const started = performance.now();
    let done = false;
    const finish = (r: QueryResult | null) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      sock.close();
      resolve(r);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    sock.on('error', () => finish(null));
    sock.on('message', (buf) => {
      const info = parseInfo(buf);
      if (info && info.n === nonce) finish({ ...info, address: `${host}:${port}`, ping: Math.round(performance.now() - started) });
    });
    sock.send(encode({ t: 'info', n: nonce }), port, host, (err) => err && finish(null));
  });
}

/** Broadcast an info query on the LAN and collect answers. */
export function discoverLan(ports: number[] = [DEFAULT_PORT], waitMs = 800): Promise<QueryResult[]> {
  return new Promise((resolve) => {
    const sock = dgram.createSocket('udp4');
    const nonce = Math.floor(Math.random() * 2 ** 31);
    const started = performance.now();
    const found = new Map<string, QueryResult>();
    sock.on('error', () => undefined);
    sock.on('message', (buf, rinfo) => {
      const info = parseInfo(buf);
      if (!info || info.n !== nonce) return;
      const address = `${rinfo.address}:${rinfo.port}`;
      if (!found.has(address)) found.set(address, { ...info, address, ping: Math.round(performance.now() - started) });
    });
    sock.bind(0, () => {
      sock.setBroadcast(true);
      const msg = encode({ t: 'info', n: nonce });
      for (const p of ports) {
        sock.send(msg, p, '255.255.255.255');
        sock.send(msg, p, '127.0.0.1');
      }
    });
    setTimeout(() => {
      sock.close();
      resolve([...found.values()]);
    }, waitMs);
  });
}
