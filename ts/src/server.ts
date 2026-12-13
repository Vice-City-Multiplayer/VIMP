// VODKA-MP game server: relays player states between clients over UDP and
// announces itself to master lists.
//
//   node dist/src/server.js --name "Mi servidor" --port 7788 --max 16
//   node dist/src/server.js --config server.json

import dgram from 'node:dgram';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import {
  APP_VERSION,
  DEFAULT_PORT,
  PROTOCOL_VERSION,
  encode,
  parseClient,
  type PlayerState,
  type ServerInfo,
  type ServerMsg,
  type SnapPlayer,
} from './protocol.js';

export interface ServerOptions {
  port: number;
  host: string;
  name: string;
  desc: string;
  motd: string;
  max: number;
  password?: string;
  /** Master list URLs to announce to (empty: private / LAN only). */
  masters: string[];
  tickHz: number;
  timeoutMs: number;
  heartbeatMs: number;
  log: (line: string) => void;
}

export const defaults: ServerOptions = {
  port: DEFAULT_PORT,
  host: '0.0.0.0',
  name: 'Servidor VODKA-MP',
  desc: '',
  motd: '',
  max: 16,
  masters: [],
  tickHz: 15,
  timeoutMs: 10_000,
  heartbeatMs: 30_000,
  log: (l) => console.log(`[${new Date().toISOString()}] ${l}`),
};

interface Player {
  id: number;
  name: string;
  address: string;
  port: number;
  lastSeen: number;
  lastSeq: number;
  state: PlayerState | null;
  /** Token bucket against floods. */
  tokens: number;
}

/** Players per snapshot datagram, to stay under ~1200 bytes. */
const SNAP_CHUNK = 6;
const MAX_MSGS_PER_SEC = 60;

export class GameServer {
  readonly opts: ServerOptions;
  private sock = dgram.createSocket({ type: 'udp4', reuseAddr: false });
  private players = new Map<string, Player>();
  private nextId = 1;
  private timers: NodeJS.Timeout[] = [];
  port = 0;

  constructor(opts: Partial<ServerOptions> = {}) {
    this.opts = { ...defaults, ...opts };
  }

  start(): Promise<number> {
    return new Promise((resolve, reject) => {
      this.sock.once('error', reject);
      this.sock.on('message', (buf, rinfo) => this.onMessage(buf, rinfo.address, rinfo.port));
      this.sock.bind(this.opts.port, this.opts.host, () => {
        this.sock.off('error', reject);
        this.sock.on('error', (e) => this.opts.log(`socket error: ${e.message}`));
        this.port = this.sock.address().port;
        this.timers.push(setInterval(() => this.tick(), Math.round(1000 / this.opts.tickHz)));
        this.timers.push(setInterval(() => this.sweep(), 1000));
        if (this.opts.masters.length > 0) {
          void this.heartbeat();
          this.timers.push(setInterval(() => void this.heartbeat(), this.opts.heartbeatMs));
        }
        this.opts.log(`"${this.opts.name}" listening on udp ${this.opts.host}:${this.port} (max ${this.opts.max})`);
        resolve(this.port);
      });
    });
  }

  stop(): Promise<void> {
    for (const t of this.timers) clearInterval(t);
    this.timers = [];
    return new Promise((r) => this.sock.close(() => r()));
  }

  info(n?: number): ServerInfo {
    const names = [...this.players.values()].map((p) => p.name);
    return {
      t: 'info',
      n,
      name: this.opts.name,
      desc: this.opts.desc,
      players: names.length,
      max: this.opts.max,
      ver: APP_VERSION,
      proto: PROTOCOL_VERSION,
      pw: Boolean(this.opts.password),
      names,
    };
  }

  private send(msg: ServerMsg, address: string, port: number) {
    this.sock.send(encode(msg), port, address);
  }

  private broadcast(msg: ServerMsg, except?: Player) {
    for (const p of this.players.values()) if (p !== except) this.send(msg, p.address, p.port);
  }

  private onMessage(buf: Buffer, address: string, port: number) {
    const msg = parseClient(buf);
    if (!msg) return;
    const key = `${address}:${port}`;
    const now = Date.now();
    const player = this.players.get(key);

    if (msg.t === 'info') return this.send(this.info(msg.n), address, port);
    if (msg.t === 'hello') return this.onHello(key, address, port, msg.name, msg.v, msg.pw, now);
    if (!player) return;

    player.tokens = Math.min(MAX_MSGS_PER_SEC, player.tokens + ((now - player.lastSeen) / 1000) * MAX_MSGS_PER_SEC);
    player.lastSeen = now;
    if (player.tokens < 1) return;
    player.tokens -= 1;

    switch (msg.t) {
      case 'st':
        // Drop out-of-order states (seq wraps at 2^32).
        if (((msg.s - player.lastSeq) >>> 0) > 0x7fffffff && player.lastSeq !== 0) return;
        player.lastSeq = msg.s;
        player.state = msg.st;
        break;
      case 'ping':
        this.send({ t: 'pong', c: msg.c }, address, port);
        break;
      case 'bye':
        this.drop(key, 'salio');
        break;
    }
  }

  private onHello(key: string, address: string, port: number, wanted: string, v: number, pw: string | undefined, now: number) {
    const existing = this.players.get(key);
    if (existing) {
      existing.lastSeen = now;
      return this.send({ t: 'welcome', id: existing.id, server: this.opts.name, motd: this.opts.motd }, address, port);
    }
    const deny = (reason: string) => this.send({ t: 'deny', reason }, address, port);
    if (v !== PROTOCOL_VERSION) return deny(`version distinta (servidor ${PROTOCOL_VERSION}, tu ${v}): actualiza VODKA-MP`);
    if (this.opts.password && pw !== this.opts.password) return deny('contrasena incorrecta');
    if (this.players.size >= this.opts.max) return deny('servidor lleno');

    const taken = new Set([...this.players.values()].map((p) => p.name.toLowerCase()));
    let name = wanted;
    for (let i = 2; taken.has(name.toLowerCase()); i++) name = `${wanted.slice(0, 21)}#${i}`;

    const p: Player = { id: this.nextId++, name, address, port, lastSeen: now, lastSeq: 0, state: null, tokens: MAX_MSGS_PER_SEC };
    this.players.set(key, p);
    this.send({ t: 'welcome', id: p.id, server: this.opts.name, motd: this.opts.motd }, address, port);
    this.broadcast({ t: 'join', id: p.id, name }, p);
    this.opts.log(`+ ${name} (${key}) [${this.players.size}/${this.opts.max}]`);
  }

  private drop(key: string, why: string) {
    const p = this.players.get(key);
    if (!p) return;
    this.players.delete(key);
    this.broadcast({ t: 'left', id: p.id, name: p.name });
    this.opts.log(`- ${p.name} (${why}) [${this.players.size}/${this.opts.max}]`);
  }

  private sweep() {
    const now = Date.now();
    for (const [key, p] of this.players) if (now - p.lastSeen > this.opts.timeoutMs) this.drop(key, 'sin respuesta');
  }

  /** Send everyone the other players' latest states. */
  private tick() {
    const all: SnapPlayer[] = [];
    for (const p of this.players.values()) if (p.state) all.push({ id: p.id, n: p.name, ...p.state });
    if (all.length === 0) return;
    for (const to of this.players.values()) {
      const others = all.filter((s) => s.id !== to.id);
      for (let i = 0; i < others.length; i += SNAP_CHUNK) {
        this.send({ t: 'snap', pl: others.slice(i, i + SNAP_CHUNK) }, to.address, to.port);
      }
    }
  }

  private async heartbeat() {
    const body = JSON.stringify({ port: this.port, ...this.info() });
    for (const m of this.opts.masters) {
      try {
        const r = await fetch(new URL('/api/heartbeat', m), {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body,
          signal: AbortSignal.timeout(5000),
        });
        if (!r.ok) this.opts.log(`master ${m}: ${r.status} ${await r.text()}`);
      } catch (e) {
        this.opts.log(`master ${m}: ${(e as Error).message}`);
      }
    }
  }
}

function parseArgs(argv: string[]): Partial<ServerOptions> {
  const o: Partial<ServerOptions> & { masters?: string[] } = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => argv[++i] ?? '';
    switch (a) {
      case '--config':
        Object.assign(o, JSON.parse(readFileSync(next(), 'utf8').replace(/^﻿/, '')) as Partial<ServerOptions>);
        break;
      case '--port':
        o.port = Number(next());
        break;
      case '--host':
        o.host = next();
        break;
      case '--name':
        o.name = next();
        break;
      case '--desc':
        o.desc = next();
        break;
      case '--motd':
        o.motd = next();
        break;
      case '--max':
        o.max = Number(next());
        break;
      case '--password':
        o.password = next();
        break;
      case '--master':
        o.masters = [...(o.masters ?? []), next()];
        break;
      case '--help':
        console.log('opciones: --config file.json --name N --port 7788 --max 16 --password P --desc D --motd M --master URL (repetible)');
        process.exit(0);
    }
  }
  return o;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const server = new GameServer(parseArgs(process.argv.slice(2)));
  server.start().catch((e: Error) => {
    console.error(`no se pudo abrir el puerto: ${e.message}`);
    process.exit(1);
  });
  const quit = () => void server.stop().then(() => process.exit(0));
  process.on('SIGINT', quit);
  process.on('SIGTERM', quit);
}
