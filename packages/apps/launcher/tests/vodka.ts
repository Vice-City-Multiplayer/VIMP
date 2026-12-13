import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const testRoot = () => process.env.VMP_TEST_ROOT ?? '';
export const vodkaDir = () => process.env.VMP_VODKA_DIR ?? '';
export const modsDir = () => join(vodkaDir(), 'mods');
export const modDir = () => join(modsDir(), 'VodkaMP');

export const resetVodka = () => {
    rmSync(modsDir(), { recursive: true, force: true });
    mkdirSync(modsDir(), { recursive: true });
};

export const readConnect = () => JSON.parse(readFileSync(join(modDir(), 'connect.json'), 'utf8')) as Record<string, unknown>;

export const writeStatus = (status: Record<string, unknown>) => {
    mkdirSync(modDir(), { recursive: true });
    writeFileSync(join(modDir(), 'status.json'), JSON.stringify(status));
};
