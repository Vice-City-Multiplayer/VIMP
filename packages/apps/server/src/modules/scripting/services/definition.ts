import { DefinitionResult } from '../contracts/resource';
import { isSafePath, RESOURCE_FILE } from '@vimp/contracts/resources/domain';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

export const CONFIG_FILE = 'config.json';
export const MAX_SCRIPT_BYTES = 1024 * 1024;
const MAX_SERVER_FILES = 32;
const MAX_TEXT = 200;
const SCRIPT = /\.(js|cjs)$/;

const text = (value: unknown, field: string): string => {
    if(value === undefined) return '';
    if(typeof value !== 'string' || value.length > MAX_TEXT) throw new Error(`"${field}" must be a string of at most ${MAX_TEXT} characters`);
    return value;
};

const serverFiles = (value: unknown): string[] => {
    if(value === undefined) return [];
    if(!Array.isArray(value) || value.length > MAX_SERVER_FILES) throw new Error(`"server" must be a list of at most ${MAX_SERVER_FILES} script files`);
    return value.map((entry: unknown) => {
        if(typeof entry !== 'string' || !isSafePath(entry) || !SCRIPT.test(entry)) throw new Error(`"server" entry ${JSON.stringify(entry)} must be a relative .js path inside the resource`);
        return entry;
    });
};

const tickRate = (value: unknown): number | null => {
    if(value === undefined) return null;
    if(typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 60) throw new Error('"tickRate" must be a number from 0 to 60');
    return value;
};

export const readDefinition = (root: string, name: string): DefinitionResult => {
    const dir = join(root, name);
    const file = join(dir, RESOURCE_FILE);
    let raw: unknown = {};
    if(existsSync(file)){
        try{
            raw = JSON.parse(readFileSync(file, 'utf8'));
        }catch(error){
            return { ok: false, error: `${RESOURCE_FILE} is not valid JSON (${(error as Error).message})` };
        }
    }
    if(typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { ok: false, error: `${RESOURCE_FILE} must be a JSON object` };
    const fields = raw as Record<string, unknown>;
    try{
        const server = serverFiles(fields.server);
        for(const script of server){
            const path = join(dir, script);
            if(!existsSync(path) || !statSync(path).isFile()) throw new Error(`server file "${script}" does not exist`);
            if(statSync(path).size > MAX_SCRIPT_BYTES) throw new Error(`server file "${script}" is larger than ${MAX_SCRIPT_BYTES} bytes`);
        }
        return {
            ok: true,
            definition: {
                name,
                dir,
                version: text(fields.version, 'version') || '0.0.0',
                description: text(fields.description, 'description'),
                author: text(fields.author, 'author'),
                server,
                tickRate: tickRate(fields.tickRate)
            }
        };
    }catch(error){
        return { ok: false, error: (error as Error).message };
    }
};

export const serverFilesOf = (dir: string): string[] => {
    try{
        const raw: unknown = JSON.parse(readFileSync(join(dir, RESOURCE_FILE), 'utf8'));
        if(typeof raw !== 'object' || raw === null || !('server' in raw) || !Array.isArray(raw.server)) return [];
        return raw.server.filter((entry): entry is string => typeof entry === 'string');
    }catch{
        return [];
    }
};
