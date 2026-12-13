// Wire protocol shared by the server, the master list and the launcher.
// JSON over UDP. Must match client/src/proto.rs.

export const PROTOCOL_VERSION = 1;
export const APP_VERSION = '0.1.0';
export const DEFAULT_PORT = 7788;
export const DEFAULT_MASTER_PORT = 7787;
/** Largest datagram we accept. */
export const MAX_PACKET = 8192;

export type Vec3 = [number, number, number];

export interface VehState {
  /** Model key (hex). */
  m: string;
  p: Vec3;
  /** Rotation (pitch, roll, yaw) in degrees. */
  r: Vec3;
}

export interface PlayerState {
  p: Vec3;
  h: number;
  /** Ped model key (hex). */
  m: string;
  veh?: VehState | null;
}

export interface SnapPlayer extends PlayerState {
  id: number;
  n: string;
}

export type ClientMsg =
  | { t: 'hello'; v: number; name: string; pw?: string }
  | { t: 'st'; s: number; st: PlayerState }
  | { t: 'ping'; c: number }
  | { t: 'bye' }
  | { t: 'info'; n?: number };

export interface ServerInfo {
  t: 'info';
  n?: number;
  name: string;
  desc: string;
  players: number;
  max: number;
  ver: string;
  proto: number;
  pw: boolean;
  names: string[];
}

export type ServerMsg =
  | { t: 'welcome'; id: number; server: string; motd: string }
  | { t: 'deny'; reason: string }
  | { t: 'snap'; pl: SnapPlayer[] }
  | { t: 'join'; id: number; name: string }
  | { t: 'left'; id: number; name: string }
  | { t: 'pong'; c: number }
  | ServerInfo;

const WORLD_LIMIT = 100_000;
const MODEL_RE = /^[0-9a-f]{1,16}$/i;

function isNum(x: unknown, limit = WORLD_LIMIT): x is number {
  return typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= limit;
}

function isVec3(x: unknown): x is Vec3 {
  return Array.isArray(x) && x.length === 3 && x.every((v) => isNum(v));
}

function isModel(x: unknown): x is string {
  return typeof x === 'string' && MODEL_RE.test(x);
}

/** Clean player state, or null when it is malformed. */
export function cleanState(x: unknown): PlayerState | null {
  if (typeof x !== 'object' || x === null) return null;
  const s = x as Record<string, unknown>;
  if (!isVec3(s.p) || !isNum(s.h, 3600) || !isModel(s.m)) return null;
  const out: PlayerState = { p: s.p, h: s.h, m: s.m.toLowerCase() };
  if (s.veh != null) {
    const v = s.veh as Record<string, unknown>;
    if (typeof v !== 'object' || !isModel(v.m) || !isVec3(v.p) || !isVec3(v.r)) return null;
    out.veh = { m: v.m.toLowerCase(), p: v.p, r: v.r };
  }
  return out;
}

/** Visible nickname: 1-24 printable characters. */
export function cleanName(x: unknown): string | null {
  if (typeof x !== 'string') return null;
  const s = x.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 24);
  return s.length > 0 ? s : null;
}

export function parseClient(buf: Buffer): ClientMsg | null {
  if (buf.length > MAX_PACKET) return null;
  let m: unknown;
  try {
    m = JSON.parse(buf.toString('utf8'));
  } catch {
    return null;
  }
  if (typeof m !== 'object' || m === null) return null;
  const o = m as Record<string, unknown>;
  switch (o.t) {
    case 'hello': {
      const name = cleanName(o.name);
      if (!name || typeof o.v !== 'number') return null;
      return { t: 'hello', v: o.v, name, pw: typeof o.pw === 'string' ? o.pw : undefined };
    }
    case 'st': {
      const st = cleanState(o.st);
      if (!st || !isNum(o.s, 2 ** 32)) return null;
      return { t: 'st', s: o.s, st };
    }
    case 'ping':
      return isNum(o.c, Number.MAX_SAFE_INTEGER) ? { t: 'ping', c: o.c } : null;
    case 'bye':
      return { t: 'bye' };
    case 'info':
      return { t: 'info', n: isNum(o.n, 2 ** 32) ? o.n : undefined };
    default:
      return null;
  }
}

export function encode(msg: ServerMsg | ClientMsg): Buffer {
  return Buffer.from(JSON.stringify(msg), 'utf8');
}

export function parseInfo(buf: Buffer): ServerInfo | null {
  try {
    const m = JSON.parse(buf.toString('utf8')) as Partial<ServerInfo>;
    if (m.t !== 'info' || typeof m.name !== 'string' || typeof m.players !== 'number' || typeof m.max !== 'number') return null;
    return {
      t: 'info',
      n: m.n,
      name: String(m.name).slice(0, 64),
      desc: String(m.desc ?? '').slice(0, 200),
      players: m.players,
      max: m.max,
      ver: String(m.ver ?? '?'),
      proto: Number(m.proto ?? 0),
      pw: Boolean(m.pw),
      names: Array.isArray(m.names) ? m.names.map(String).slice(0, 64) : [],
    };
  } catch {
    return null;
  }
}

/** "host:port" with the default port when missing. */
export function splitAddress(addr: string): { host: string; port: number } {
  const s = addr.trim();
  const i = s.lastIndexOf(':');
  if (i > 0 && /^\d+$/.test(s.slice(i + 1))) return { host: s.slice(0, i), port: Number(s.slice(i + 1)) };
  return { host: s, port: DEFAULT_PORT };
}
