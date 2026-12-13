// Launcher settings in %APPDATA%\VODKA-MP\settings.json.

import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export interface Settings {
  name: string;
  vodkaDir: string;
  /** Master list URLs, e.g. http://mi-vps.com:7787 */
  masters: string[];
  favorites: string[];
  recent: string[];
  nametags: boolean;
  lanPorts: number[];
  host: { name: string; port: number; max: number; password: string; desc: string; public: boolean };
}

export const defaultSettings = (): Settings => ({
  name: '',
  vodkaDir: '',
  masters: [],
  favorites: [],
  recent: [],
  nametags: true,
  lanPorts: [7788, 7789],
  host: { name: 'Mi servidor', port: 7788, max: 8, password: '', desc: '', public: false },
});

const dir = () => join(process.env.APPDATA ?? join(homedir(), 'AppData', 'Roaming'), 'VODKA-MP');
const file = () => join(dir(), 'settings.json');

export function loadSettings(): Settings {
  const d = defaultSettings();
  try {
    const s = JSON.parse(readFileSync(file(), 'utf8')) as Partial<Settings>;
    return { ...d, ...s, host: { ...d.host, ...(s.host ?? {}) } };
  } catch {
    return d;
  }
}

export function saveSettings(s: Settings) {
  mkdirSync(dir(), { recursive: true });
  const tmp = `${file()}.tmp`;
  writeFileSync(tmp, JSON.stringify(s, null, 2), 'utf8');
  renameSync(tmp, file());
}

/** Merge a partial update from the UI, keeping only known, well-typed fields. */
export function mergeSettings(s: Settings, u: Record<string, unknown>): Settings {
  const out: Settings = { ...s, host: { ...s.host } };
  if (typeof u.name === 'string') out.name = u.name.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 24);
  if (typeof u.vodkaDir === 'string') out.vodkaDir = u.vodkaDir.trim().replace(/^"|"$/g, '');
  if (typeof u.nametags === 'boolean') out.nametags = u.nametags;
  if (Array.isArray(u.masters)) {
    out.masters = u.masters
      .map((m) => String(m).trim())
      .filter((m) => /^https?:\/\/[^\s]+$/i.test(m))
      .slice(0, 8);
  }
  if (typeof u.host === 'object' && u.host) {
    const h = u.host as Record<string, unknown>;
    if (typeof h.name === 'string') out.host.name = h.name.trim().slice(0, 48) || 'Mi servidor';
    if (typeof h.desc === 'string') out.host.desc = h.desc.trim().slice(0, 200);
    if (typeof h.password === 'string') out.host.password = h.password.slice(0, 64);
    if (Number.isInteger(h.port) && Number(h.port) > 0 && Number(h.port) < 65536) out.host.port = Number(h.port);
    if (Number.isInteger(h.max) && Number(h.max) >= 2 && Number(h.max) <= 32) out.host.max = Number(h.max);
    if (typeof h.public === 'boolean') out.host.public = h.public;
  }
  return out;
}
