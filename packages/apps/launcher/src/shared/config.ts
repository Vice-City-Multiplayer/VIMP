import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { optionalEnv } from '@pollium/readable/app/config';
import launcherPackage from '../../package.json';

const LAUNCHER_PORT = 7790;
const BUNDLED_PLUGIN = 'mod/SixM.asi';
const BUILT_PLUGIN = '../mod/target/release/sixm.dll';
const BUNDLED_VICEHOOK = 'vicehook';
const BUNDLED_WEB = 'web';
const BUILT_WEB = '../web/dist';

const roaming = () => process.env.APPDATA ?? join(homedir(), 'AppData', 'Roaming');
const local = () => process.env.LOCALAPPDATA ?? join(homedir(), 'AppData', 'Local');

const firstExisting = (paths: string[]) => paths.map((path) => resolve(path)).find((path) => existsSync(path)) ?? null;

export const dataDir = optionalEnv('SIXM_DATA_DIR') ?? join(roaming(), 'SixM');

export const config = {
    port: LAUNCHER_PORT,
    vodkaDefaultDir: optionalEnv('SIXM_VODKA_DIR') ?? join(local(), 'VODKA'),
    pluginFile: firstExisting([optionalEnv('SIXM_PLUGIN') ?? BUNDLED_PLUGIN, BUILT_PLUGIN]),
    vicehookDir: firstExisting([optionalEnv('SIXM_VICEHOOK_DIR') ?? BUNDLED_VICEHOOK]),
    webDir: firstExisting([optionalEnv('SIXM_WEB_DIR') ?? BUNDLED_WEB, BUILT_WEB]),
    desktop: optionalEnv('SIXM_DESKTOP') === '1',
    version: optionalEnv('SIXM_VERSION') ?? launcherPackage.version
} as const;
