import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const makeRoot = () => mkdtempSync(join(tmpdir(), 'vimp-scripting-'));

export const writeResource = (root: string, name: string, files: Record<string, string>) => {
    const dir = join(root, name);
    mkdirSync(dir, { recursive: true });
    for(const [file, content] of Object.entries(files)){
        writeFileSync(join(dir, file), content);
    }
};

export const until = async (check: () => boolean, ms = 4000) => {
    const end = Date.now() + ms;
    while(!check()){
        if(Date.now() > end) throw new Error('condition not met in time');
        await new Promise((resolve) => setTimeout(resolve, 10));
    }
};
