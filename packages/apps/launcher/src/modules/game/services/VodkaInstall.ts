import { config } from '@/shared/config';
import { LoaderState, PluginState } from '@vimp/contracts/game/domain';
import { GameErrors } from '@vimp/contracts/game/errors';
import { execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

export const PLUGIN_NAME = 'VIMP.asi';
export const MOD_FOLDER = 'VIMP';
export const LEGACY_PLUGIN_NAME = 'VodkaMP.asi';

const GAME_PROCESS = 'vodka.exe';
const VODKA_LAUNCHER = 'vodka-launcher.exe';
const LOADER_NOTICES = ['ViceHook-LICENSE.txt', 'ViceHook-NOTICE.md'];

interface LoaderFile{
    name: string;
    dirOf: (vodkaDir: string) => string;
}

const LOADER_FILES: LoaderFile[] = [
    { name: 'xinput1_4.dll', dirOf: (vodkaDir) => vodkaDir },
    { name: 'ViceHook.dll', dirOf: (vodkaDir) => modsDirOf(vodkaDir) }
];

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

    loaderState(vodkaDir: string): LoaderState{
        const states = LOADER_FILES.map((file) => this.#loaderFileState(vodkaDir, file));
        if(states.includes(LoaderState.Missing)) return LoaderState.Missing;
        if(states.includes(LoaderState.Foreign)) return LoaderState.Foreign;
        return LoaderState.Present;
    }

    installLoader(vodkaDir: string){
        const bundle = config.vicehookDir;
        if(bundle === null) return;
        for(const file of LOADER_FILES){
            const target = join(file.dirOf(vodkaDir), file.name);
            if(existsSync(target)) continue;
            mkdirSync(file.dirOf(vodkaDir), { recursive: true });
            copyFileSync(join(bundle, file.name), target);
        }
        mkdirSync(modDataDirOf(vodkaDir), { recursive: true });
        for(const notice of LOADER_NOTICES) copyFileSync(join(bundle, notice), join(modDataDirOf(vodkaDir), notice));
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

    #loaderFileState(vodkaDir: string, file: LoaderFile): LoaderState{
        const installed = digestOf(join(file.dirOf(vodkaDir), file.name));
        if(installed === null) return LoaderState.Missing;
        if(config.vicehookDir !== null && installed !== digestOf(join(config.vicehookDir, file.name))) return LoaderState.Foreign;
        return LoaderState.Present;
    }
}
