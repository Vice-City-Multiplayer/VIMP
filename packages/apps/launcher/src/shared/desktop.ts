import { config } from './config';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const QUIT_AFTER_MS = 20_000;
const WINDOW_SIZE = '1180,760';

const edgePaths = () => [
    process.env['ProgramFiles(x86)'],
    process.env.ProgramFiles
].filter((root) => root !== undefined).map((root) => join(root, 'Microsoft', 'Edge', 'Application', 'msedge.exe'));

class Desktop{
    #windows = 0;
    #quitTimer: NodeJS.Timeout | null = null;

    open(url: string){
        const edge = edgePaths().find((path) => existsSync(path));
        const [command, args] = edge === undefined
            ? ['cmd', ['/c', 'start', '', url]]
            : [edge, [`--app=${url}`, `--window-size=${WINDOW_SIZE}`]];
        spawn(command, args, { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    }

    windowOpened(){
        this.#windows += 1;
        if(this.#quitTimer !== null) clearTimeout(this.#quitTimer);
        this.#quitTimer = null;
    }

    windowClosed(){
        this.#windows = Math.max(0, this.#windows - 1);
        if(!config.desktop || this.#windows > 0) return;
        this.#quitTimer = setTimeout(() => process.kill(process.pid, 'SIGTERM'), QUIT_AFTER_MS);
    }
}

export const desktop = new Desktop();
