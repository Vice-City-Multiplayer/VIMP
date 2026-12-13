// VODKA-MP launcher: a small local web app (opened as an Edge app window) with
// the server list. Joining only writes mods\VodkaMP\connect.json; the plugin
// inside the game picks it up within a second.

import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import http from 'node:http';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_VERSION, splitAddress } from '../protocol.js';
import { discoverLan, queryServer, type QueryResult } from '../query.js';
import { loadSettings, mergeSettings, saveSettings, type Settings } from './settings.js';
import * as vodka from './vodka.js';

const PORT = Number(process.env.VMP_LAUNCHER_PORT ?? 7790);
const HOST = '127.0.0.1';
const here = dirname(fileURLToPath(import.meta.url));
const uiDir = join(here, 'ui');
/** dist/src/launcher -> package root (VODKA-MP\app\src\launcher -> VODKA-MP). */
const appRoot = resolve(here, '..', '..', '..');

function pluginPath(): string | null {
  const candidates = [
    join(appRoot, 'mod', vodka.PLUGIN_NAME),
    join(appRoot, '..', 'mod', vodka.PLUGIN_NAME),
    join(appRoot, '..', 'client', 'target', 'release', 'vodka_mp.dll'),
  ];
  return candidates.find((p) => existsSync(p)) ?? null;
}

let settings: Settings = loadSettings();
let lastUiPing = Date.now();
let hosted: { child: ChildProcess; port: number; name: string; log: string[] } | null = null;

function vodkaDir(): string | null {
  return vodka.findVodka(settings.vodkaDir);
}

async function state() {
  const dir = vodkaDir();
  const plugin = pluginPath();
  return {
    version: APP_VERSION,
    settings,
    plugin: plugin !== null,
    vodka: dir
      ? { dir, found: true, ...vodka.pluginState(dir, plugin), running: await vodka.isGameRunning() }
      : { dir: settings.vodkaDir, found: false, installed: false, upToDate: false, running: false },
    connect: dir ? vodka.readConnect(dir) : null,
    status: dir ? vodka.readStatus(dir) : null,
    hosting: hosted ? { running: true, port: hosted.port, name: hosted.name, log: hosted.log.slice(-40) } : { running: false },
  };
}

interface ListEntry extends Partial<QueryResult> {
  address: string;
  online: boolean;
  source: string[];
  favorite: boolean;
}

async function servers(source: string): Promise<{ servers: ListEntry[]; errors: string[] }> {
  const errors: string[] = [];
  const addresses = new Map<string, Set<string>>();
  const add = (a: string, s: string) => (addresses.get(a) ?? addresses.set(a, new Set()).get(a)!).add(s);
  const results = new Map<string, QueryResult>();

  if (source === 'internet') {
    if (settings.masters.length === 0) errors.push('No hay ninguna lista maestra configurada (Ajustes).');
    await Promise.all(
      settings.masters.map(async (m) => {
        try {
          const r = await fetch(new URL('/api/servers', m), { signal: AbortSignal.timeout(5000) });
          const body = (await r.json()) as { servers?: { address: string }[] };
          for (const s of body.servers ?? []) add(s.address, 'internet');
        } catch (e) {
          errors.push(`${m}: ${(e as Error).message}`);
        }
      }),
    );
  } else if (source === 'lan') {
    for (const r of await discoverLan(settings.lanPorts)) {
      add(r.address, 'lan');
      results.set(r.address, r);
    }
  } else {
    for (const a of settings.favorites) add(a, 'favorite');
    for (const a of settings.recent) add(a, 'recent');
  }

  await Promise.all(
    [...addresses.keys()]
      .filter((a) => !results.has(a))
      .map(async (a) => {
        const { host, port } = splitAddress(a);
        const r = await queryServer(host, port);
        if (r) results.set(a, r);
      }),
  );
  const list: ListEntry[] = [...addresses].map(([address, src]) => ({
    ...(results.get(address) ?? { name: address }),
    address,
    online: results.has(address),
    source: [...src],
    favorite: settings.favorites.includes(address),
  }));
  list.sort((a, b) => Number(b.online) - Number(a.online) || (b.players ?? 0) - (a.players ?? 0) || (a.ping ?? 1e9) - (b.ping ?? 1e9));
  return { servers: list, errors };
}

function update(s: Settings) {
  settings = s;
  saveSettings(settings);
}

async function joinServer(address: string, password?: string) {
  const dir = vodkaDir();
  if (!dir) throw new Error('No encuentro VODKA. Indica su carpeta en Ajustes (la que tiene vodka.exe).');
  if (!settings.name) throw new Error('Pon tu nombre de jugador primero.');
  const plugin = pluginPath();
  const st = vodka.pluginState(dir, plugin);
  const running = await vodka.isGameRunning();
  if (!st.upToDate) {
    if (!plugin) throw new Error('Falta VodkaMP.asi en la carpeta mod de VODKA-MP.');
    if (running) throw new Error('Cierra el juego una vez para instalar el mod de VODKA-MP; luego vuelve a unirte.');
    vodka.installPlugin(dir, plugin);
  }
  const prev = vodka.readConnect(dir);
  vodka.writeConnect(dir, {
    server: address,
    name: settings.name,
    password: password || null,
    nametags: settings.nametags,
    session: (prev?.session ?? 0) + 1,
  });
  update({ ...settings, recent: [address, ...settings.recent.filter((a) => a !== address)].slice(0, 12) });
  if (!running) vodka.openVodka(dir);
  return { launched: !running };
}

function leave() {
  const dir = vodkaDir();
  if (!dir) return;
  const prev = vodka.readConnect(dir);
  vodka.writeConnect(dir, { server: null, name: settings.name, nametags: settings.nametags, session: (prev?.session ?? 0) + 1 });
}

function startHosting() {
  if (hosted) throw new Error('Ya hay un servidor en marcha.');
  const h = settings.host;
  const args = [join(here, '..', 'server.js'), '--name', h.name, '--port', String(h.port), '--max', String(h.max)];
  if (h.desc) args.push('--desc', h.desc);
  if (h.password) args.push('--password', h.password);
  if (h.public) for (const m of settings.masters) args.push('--master', m);
  const child = spawn(process.execPath, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  const log: string[] = [];
  const onData = (b: Buffer) => log.push(...b.toString('utf8').split(/\r?\n/).filter(Boolean));
  child.stdout.on('data', onData);
  child.stderr.on('data', onData);
  hosted = { child, port: h.port, name: h.name, log };
  child.on('exit', (code) => {
    log.push(`(servidor detenido, codigo ${code})`);
    setTimeout(() => {
      if (hosted?.child === child) hosted = null;
    }, 5000);
  });
}

function stopHosting() {
  hosted?.child.kill();
}

const MIME: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png' };

async function handle(req: http.IncomingMessage, res: http.ServerResponse) {
  const send = (code: number, body: unknown) => {
    res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(JSON.stringify(body));
  };
  // Only our own window may talk to us (blocks other web pages and DNS rebinding).
  if (req.headers.host !== `${HOST}:${PORT}`) return send(403, { error: 'forbidden' });
  const url = new URL(req.url ?? '/', `http://${HOST}`);

  if (url.pathname.startsWith('/api/')) {
    if (req.method === 'POST' && req.headers['x-vmp'] !== '1') return send(403, { error: 'forbidden' });
    lastUiPing = Date.now();
    let body: Record<string, unknown> = {};
    if (req.method === 'POST') {
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      try {
        body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as Record<string, unknown>;
      } catch {
        return send(400, { error: 'bad json' });
      }
    }
    try {
      switch (`${req.method} ${url.pathname}`) {
        case 'GET /api/state':
          return send(200, await state());
        case 'GET /api/servers':
          return send(200, await servers(url.searchParams.get('source') ?? 'favorites'));
        case 'POST /api/settings':
          update(mergeSettings(settings, body));
          return send(200, await state());
        case 'POST /api/join':
          return send(200, await joinServer(String(body.address ?? ''), typeof body.password === 'string' ? body.password : undefined));
        case 'POST /api/leave':
          leave();
          return send(200, { ok: true });
        case 'POST /api/favorite': {
          const a = String(body.address ?? '').trim();
          if (!a) return send(400, { error: 'address' });
          const favs = settings.favorites.filter((f) => f !== a);
          update({ ...settings, favorites: body.on ? [a, ...favs] : favs });
          return send(200, { ok: true });
        }
        case 'POST /api/install': {
          const dir = vodkaDir();
          const plugin = pluginPath();
          if (!dir || !plugin) throw new Error('Falta VODKA o el archivo del mod.');
          if (await vodka.isGameRunning()) throw new Error('Cierra el juego antes de instalar.');
          vodka.installPlugin(dir, plugin);
          return send(200, { ok: true });
        }
        case 'POST /api/open-vodka': {
          const dir = vodkaDir();
          if (!dir) throw new Error('No encuentro VODKA.');
          vodka.openVodka(dir);
          return send(200, { ok: true });
        }
        case 'POST /api/host':
          if (body.host) update(mergeSettings(settings, { host: body.host }));
          startHosting();
          return send(200, { ok: true });
        case 'POST /api/host/stop':
          stopHosting();
          return send(200, { ok: true });
        case 'POST /api/ping':
          return send(200, { ok: true });
      }
      return send(404, { error: 'not found' });
    } catch (e) {
      return send(400, { error: (e as Error).message });
    }
  }

  const name = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
  const file = join(uiDir, name);
  if (!file.startsWith(uiDir) || !existsSync(file)) return send(404, { error: 'not found' });
  res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
  res.end(readFileSync(file));
}

function openWindow() {
  const url = `http://${HOST}:${PORT}/`;
  if (process.env.VMP_NO_WINDOW) return console.log(url);
  const edges = [
    join(process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    join(process.env.ProgramFiles ?? 'C:\\Program Files', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  ];
  const edge = edges.find((e) => existsSync(e));
  if (edge) spawn(edge, [`--app=${url}`, '--window-size=1100,720'], { detached: true, stdio: 'ignore' }).unref();
  else spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
}

const server = http.createServer((req, res) => void handle(req, res));
server.on('error', (e: NodeJS.ErrnoException) => {
  if (e.code === 'EADDRINUSE') {
    // Already running: just show its window again.
    openWindow();
    process.exit(0);
  }
  console.error(e.message);
  process.exit(1);
});
server.listen(PORT, HOST, () => {
  console.log(`VODKA-MP launcher ${APP_VERSION} on http://${HOST}:${PORT}/`);
  openWindow();
});

// Quit a while after the window is closed (it pings every 10 s).
setInterval(() => {
  if (!process.env.VMP_NO_WINDOW && Date.now() - lastUiPing > 180_000) {
    stopHosting();
    process.exit(0);
  }
}, 15_000).unref();
process.on('exit', stopHosting);
