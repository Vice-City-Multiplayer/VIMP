import { ServerFile } from './ServerResources';
import { LEGACY_PLUGIN_NAME, modDataDirOf, modsDirOf, PLUGIN_NAME } from './VodkaInstall';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import typia from 'typia';

export const DISABLED_FOLDER = '.sixm-disabled';

const STATE_FILE = 'mods-state.json';
const STALE_MS = 30 * 60 * 1000;
const NATIVE_MOD = /\.asi$/i;
const KEPT = new Set([PLUGIN_NAME.toLowerCase(), LEGACY_PLUGIN_NAME.toLowerCase()]);

interface ModsState{
    hash: string | null;
    placed: string[];
    setAside: string[];
    appliedAt: number;
    seenRunning: boolean;
}

const isState = typia.createIs<ModsState>();

const statePath = (vodkaDir: string) => join(modDataDirOf(vodkaDir), STATE_FILE);

const moveInto = (from: string, to: string) => {
    mkdirSync(dirname(to), { recursive: true });
    renameSync(from, to);
};

const removeEmptyParents = (path: string, stop: string) => {
    for(let dir = dirname(path); dir.length > stop.length && dir.startsWith(stop); dir = dirname(dir)){
        if(!existsSync(dir) || readdirSync(dir).length > 0) return;
        rmdirSync(dir);
    }
};

export default class ModsFolder{
    read(vodkaDir: string): ModsState | null{
        try{
            const state: unknown = JSON.parse(readFileSync(statePath(vodkaDir), 'utf8'));
            return isState(state) ? state : null;
        }catch{
            return null;
        }
    }

    activeHash(vodkaDir: string){
        return this.read(vodkaDir)?.hash ?? null;
    }

    apply(vodkaDir: string, files: ServerFile[], hash: string | null, now = Date.now()){
        this.restore(vodkaDir);
        const mods = modsDirOf(vodkaDir);
        const disabled = join(mods, DISABLED_FOLDER);
        const setAside = readdirSync(mods, { withFileTypes: true })
            .filter((entry) => entry.isFile() && NATIVE_MOD.test(entry.name) && !KEPT.has(entry.name.toLowerCase()))
            .map((entry) => entry.name);
        for(const name of setAside) moveInto(join(mods, name), join(disabled, name));

        const placed: string[] = [];
        for(const file of files){
            const target = join(mods, file.target);
            if(existsSync(target)){
                moveInto(target, join(disabled, file.target));
                setAside.push(file.target);
            }
            mkdirSync(dirname(target), { recursive: true });
            copyFileSync(file.source, target);
            placed.push(file.target);
        }
        this.#write(vodkaDir, { hash, placed, setAside, appliedAt: now, seenRunning: false });
    }

    track(vodkaDir: string, running: boolean, now = Date.now()){
        const state = this.read(vodkaDir);
        if(state === null) return;
        if(running){
            if(!state.seenRunning) this.#write(vodkaDir, { ...state, seenRunning: true });
            return;
        }
        if(state.seenRunning || now - state.appliedAt > STALE_MS) this.restore(vodkaDir);
    }

    restore(vodkaDir: string){
        const state = this.read(vodkaDir);
        if(state === null) return;
        const mods = modsDirOf(vodkaDir);
        const disabled = join(mods, DISABLED_FOLDER);
        for(const path of state.placed){
            rmSync(join(mods, path), { force: true });
            removeEmptyParents(join(mods, path), mods);
        }
        for(const path of state.setAside){
            const from = join(disabled, path);
            const to = join(mods, path);
            if(existsSync(from) && !existsSync(to)) moveInto(from, to);
            removeEmptyParents(from, mods);
        }
        rmSync(statePath(vodkaDir), { force: true });
    }

    #write(vodkaDir: string, state: ModsState){
        mkdirSync(modDataDirOf(vodkaDir), { recursive: true });
        writeFileSync(statePath(vodkaDir), JSON.stringify(state, null, 2), 'utf8');
    }
}
