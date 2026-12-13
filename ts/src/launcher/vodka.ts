// Everything the launcher knows about the VODKA install: where it is, whether
// the VODKA-MP plugin is in its mods folder, and the files shared with the mod.

import { execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export const PLUGIN_NAME = 'VodkaMP.asi';

export interface ConnectFile {
  server: string | null;
  name: string;
  password?: string | null;
  nametags: boolean;
  session: number;
}

export interface ModStatus {
  mod_version: string;
  state: 'idle' | 'connecting' | 'connected' | 'denied' | 'lost';
  server: string | null;
  server_name: string | null;
  message: string | null;
  players: number;
  ping_ms: number | null;
  in_world: boolean;
  can_spawn: boolean;
  time: number;
}

export function candidateDirs(configured?: string): string[] {
  const out: string[] = [];
  if (configured) out.push(configured);
  if (process.env.LOCALAPPDATA) out.push(join(process.env.LOCALAPPDATA, 'VODKA'));
  return out;
}

export function isVodkaDir(dir: string): boolean {
  return existsSync(join(dir, 'vodka.exe'));
}

export function findVodka(configured?: string): string | null {
  return candidateDirs(configured).find(isVodkaDir) ?? null;
}

export const modsDir = (vodka: string) => join(vodka, 'mods');
export const dataDir = (vodka: string) => join(modsDir(vodka), 'VodkaMP');

function hashFile(p: string): string | null {
  try {
    return createHash('sha256').update(readFileSync(p)).digest('hex');
  } catch {
    return null;
  }
}

export function pluginState(vodka: string, plugin: string | null) {
  const installed = join(modsDir(vodka), PLUGIN_NAME);
  const have = hashFile(installed);
  const want = plugin ? hashFile(plugin) : null;
  return { installed: have !== null, upToDate: have !== null && (want === null || have === want) };
}

/** Copy the plugin into VODKA's mods folder (fails while the game runs). */
export function installPlugin(vodka: string, plugin: string) {
  mkdirSync(dataDir(vodka), { recursive: true });
  copyFileSync(plugin, join(modsDir(vodka), PLUGIN_NAME));
}

function writeAtomic(path: string, text: string) {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, text, 'utf8');
  renameSync(tmp, path);
}

export function writeConnect(vodka: string, c: ConnectFile) {
  writeAtomic(join(dataDir(vodka), 'connect.json'), JSON.stringify(c, null, 2));
}

export function readConnect(vodka: string): ConnectFile | null {
  try {
    return JSON.parse(readFileSync(join(dataDir(vodka), 'connect.json'), 'utf8')) as ConnectFile;
  } catch {
    return null;
  }
}

/** The mod's status, with `fresh` false when the game is not writing it. */
export function readStatus(vodka: string): (ModStatus & { fresh: boolean }) | null {
  try {
    const s = JSON.parse(readFileSync(join(dataDir(vodka), 'status.json'), 'utf8')) as ModStatus;
    return { ...s, fresh: Date.now() / 1000 - s.time < 5 };
  } catch {
    return null;
  }
}

export function isGameRunning(): Promise<boolean> {
  return new Promise((resolve) => {
    execFile('tasklist', ['/FI', 'IMAGENAME eq vodka.exe', '/NH', '/FO', 'CSV'], { windowsHide: true }, (err, out) =>
      resolve(!err && out.toLowerCase().includes('"vodka.exe"')),
    );
  });
}

/** Open the VODKA launcher (the player presses Play there as usual). */
export function openVodka(vodka: string) {
  const exe = join(vodka, 'vodka-launcher.exe');
  if (!existsSync(exe)) throw new Error(`no existe ${exe}`);
  spawn(exe, [], { cwd: vodka, detached: true, stdio: 'ignore' }).unref();
}
