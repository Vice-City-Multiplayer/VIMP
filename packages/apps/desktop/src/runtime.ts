import { app } from 'electron';
import { spawn, ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const LAUNCHER_URL = 'http://127.0.0.1:7790/';

const READY_URL = `${LAUNCHER_URL}api/profile`;
const READY_TIMEOUT_MS = 30_000;
const READY_POLL_MS = 250;
const PROBE_TIMEOUT_MS = 1000;

const here = dirname(fileURLToPath(import.meta.url));

const runtimeDir = () => process.env.SIXM_RUNTIME_DIR
    ?? (app.isPackaged ? join(process.resourcesPath, 'sixm') : join(here, '..', '..', '..', '..', 'package', 'SixM'));

const isAnswering = async () => {
    try{
        return (await fetch(READY_URL, { signal: AbortSignal.timeout(PROBE_TIMEOUT_MS) })).ok;
    }catch{
        return false;
    }
};

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export default class LauncherRuntime{
    #child: ChildProcess | null = null;

    async start(){
        if(await isAnswering()) return;
        const dir = runtimeDir();
        const node = join(dir, 'node', 'node.exe');
        const server = join(dir, 'app', 'dist', 'server.js');
        if(!existsSync(node) || !existsSync(server)) throw new Error(`The SixM runtime is missing from ${dir}`);

        this.#child = spawn(node, [server], {
            cwd: dir,
            env: { ...process.env, SIXM_VERSION: app.getVersion(), SIXM_DESKTOP: '0' },
            stdio: 'ignore',
            windowsHide: true
        });
        await this.#ready();
    }

    stop(){
        this.#child?.kill();
        this.#child = null;
    }

    async #ready(){
        const deadline = Date.now() + READY_TIMEOUT_MS;
        while(Date.now() < deadline){
            if(this.#child?.exitCode !== null && this.#child?.exitCode !== undefined) throw new Error(`The SixM launcher stopped with code ${this.#child.exitCode}`);
            if(await isAnswering()) return;
            await pause(READY_POLL_MS);
        }
        throw new Error('The SixM launcher did not start in time');
    }
}
