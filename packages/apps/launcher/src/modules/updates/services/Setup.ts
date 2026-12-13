import { spawn } from 'node:child_process';

const SILENT_ARGS = ['/S', '--updated', '--force-run'];

export default class Setup{
    run(path: string){
        return new Promise<void>((resolve, reject) => {
            const child = spawn(path, SILENT_ARGS, { detached: true, stdio: 'ignore' });
            child.once('error', reject);
            child.once('spawn', () => {
                child.unref();
                resolve();
            });
        });
    }
}
