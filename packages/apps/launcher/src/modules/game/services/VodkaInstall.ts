import { config } from '@/shared/config';
import { PluginState } from '@sixm/contracts/game/domain';
import { GameErrors } from '@sixm/contracts/game/errors';
import { execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

export const PLUGIN_NAME = 'SixM.asi';
export const MOD_FOLDER = 'SixM';
export const LEGACY_PLUGIN_NAME = 'VodkaMP.asi';

const GAME_PROCESS = 'vodka.exe';
const VODKA_LAUNCHER = 'vodka-launcher.exe';

const digestOf = (path: string) => existsSync(path) ? createHash('sha256').update(readFileSync(path)).digest('hex') : null;

export const isVodkaDir = (dir: string) => existsSync(join(dir, GAME_PROCESS));

export const modsDirOf = (vodkaDir: string) => join(vodkaDir, 'mods');

export const modDataDirOf = (vodkaDir: string) => join(modsDirOf(vodkaDir), MOD_FOLDER);

export default class VodkaInstall{
    find(configured: string | null): string | null{
        return [configured, config.vodkaDefaultDir].find((dir) => dir !== null && isVodkaDir(dir)) ?? null;
    }

    require(configured: string | null): string{
        const dir = this.find(configured);
        if(dir === null) throw GameErrors.VodkaNotFound();
        return dir;
    }

    pluginState(vodkaDir: string): PluginState{
        const installed = digestOf(join(modsDirOf(vodkaDir), PLUGIN_NAME));
        if(installed === null) return PluginState.Missing;
        if(config.pluginFile !== null && installed !== digestOf(config.pluginFile)) return PluginState.Outdated;
        return PluginState.Current;
    }

    install(vodkaDir: string){
        if(config.pluginFile === null) throw GameErrors.PluginNotBundled();
        mkdirSync(modDataDirOf(vodkaDir), { recursive: true });
        copyFileSync(config.pluginFile, join(modsDirOf(vodkaDir), PLUGIN_NAME));
        rmSync(join(modsDirOf(vodkaDir), LEGACY_PLUGIN_NAME), { force: true });
    }

    isRunning(): Promise<boolean>{
        return new Promise((resolve) => {
            execFile('tasklist', ['/FI', `IMAGENAME eq ${GAME_PROCESS}`, '/NH', '/FO', 'CSV'], { windowsHide: true }, (error, output) => {
                resolve(error === null && output.toLowerCase().includes(`"${GAME_PROCESS}"`));
            });
        });
    }

    open(vodkaDir: string){
        spawn(join(vodkaDir, VODKA_LAUNCHER), [], { cwd: vodkaDir, detached: true, stdio: 'ignore' }).unref();
    }
}
