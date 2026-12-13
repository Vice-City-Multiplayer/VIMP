// VODKA-MP master list: game servers announce themselves here and launchers
// read the list. The master checks every announced server over UDP before
// listing it, so only reachable servers show up.
//
//   node dist/src/master.js --port 7787

import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { DEFAULT_MASTER_PORT, type ServerInfo } from './protocol.js';
import { queryServer } from './query.js';

export interface ListedServer extends Omit<ServerInfo, 't' | 'n'> {
  address: string;
  lastSeen: number;
}

export interface MasterOptions {
  port: number;
  host: string;
  /** Entries vanish when a server stops announcing. */
  ttlMs: number;
  maxPerIp: number;
  log: (line: string) => void;
}

const defaults: MasterOptions = {
  port: DEFAULT_MASTER_PORT,
  host: '0.0.0.0',
  ttlMs: 90_000,
  maxPerIp: 8,
  log: (l) => console.log(`[${new Date().toISOString()}] ${l}`),
};

function clientIp(req: http.IncomingMessage): string {
  return (req.socket.remoteAddress ?? '').replace(/^::ffff:/, '');
}

function readBody(req: http.IncomingMessage, limit = 16_384): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > limit) {
        reject(new Error('too large'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

export class MasterServer {
  readonly opts: MasterOptions;
  private servers = new Map<string, ListedServer>();
  private http: http.Server;
  port = 0;

  constructor(opts: Partial<MasterOptions> = {}) {
    this.opts = { ...defaults, ...opts };
    this.http = http.createServer((req, res) => void this.handle(req, res));
  }

  start(): Promise<number> {
    return new Promise((resolve, reject) => {
      this.http.once('error', reject);
      this.http.listen(this.opts.port, this.opts.host, () => {
        const a = this.http.address();
        this.port = typeof a === 'object' && a ? a.port : this.opts.port;
        this.opts.log(`master list on http://${this.opts.host}:${this.port}`);
        resolve(this.port);
      });
    });
  }

  stop(): Promise<void> {
    return new Promise((r) => this.http.close(() => r()));
  }

  list(): ListedServer[] {
    const now = Date.now();
    for (const [k, s] of this.servers) if (now - s.lastSeen > this.opts.ttlMs) this.servers.delete(k);
    return [...this.servers.values()].sort((a, b) => b.players - a.players || a.name.localeCompare(b.name));
  }

  private async handle(req: http.IncomingMessage, res: http.ServerResponse) {
    const send = (code: number, body: unknown) => {
      res.writeHead(code, { 'content-type': 'application/json', 'access-control-allow-origin': '*' });
      res.end(JSON.stringify(body));
    };
    const url = new URL(req.url ?? '/', 'http://x');
    try {
      if (req.method === 'GET' && url.pathname === '/api/servers') return send(200, { servers: this.list() });
      if (req.method === 'GET' && url.pathname === '/') return send(200, { service: 'vodka-mp master', servers: this.servers.size });
      if (req.method === 'POST' && url.pathname === '/api/heartbeat') {
        const body = JSON.parse(await readBody(req)) as { port?: unknown };
        const port = Number(body.port);
        if (!Number.isInteger(port) || port < 1 || port > 65535) return send(400, { error: 'bad port' });
        const ip = clientIp(req);
        const key = `${ip}:${port}`;
        const sameIp = [...this.servers.keys()].filter((k) => k.startsWith(`${ip}:`)).length;
        if (!this.servers.has(key) && sameIp >= this.opts.maxPerIp) return send(429, { error: 'too many servers from this address' });
        // Trust only what the server itself answers over UDP.
        const info = await queryServer(ip, port, 3000);
        if (!info) return send(502, { error: `udp ${port} not reachable from the internet (open/forward the port)` });
        const isNew = !this.servers.has(key);
        const { t: _t, n: _n, ...rest } = info;
        this.servers.set(key, { ...rest, address: key, lastSeen: Date.now() });
        if (isNew) this.opts.log(`listed ${key} "${info.name}"`);
        return send(200, { ok: true, address: key });
      }
      send(404, { error: 'not found' });
    } catch (e) {
      send(400, { error: (e as Error).message });
    }
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const i = process.argv.indexOf('--port');
  const port = i > 0 ? Number(process.argv[i + 1]) : DEFAULT_MASTER_PORT;
  new MasterServer({ port }).start().catch((e: Error) => {
    console.error(e.message);
    process.exit(1);
  });
}
