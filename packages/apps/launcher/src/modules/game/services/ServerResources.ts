import { dataDir } from '@/shared/config';
import { eventBus } from '@pollium/readable/events/EventBus';
import { ServerMods } from '@vimp/contracts/game/domain';
import { GameErrors } from '@vimp/contracts/game/errors';
import { isSafePath, MAX_RESOURCE_BYTES, ResourceFile, ResourceManifest, RESOURCES_PATH } from '@vimp/contracts/resources/domain';
import { parseAddress } from '@vimp/udp/address';
import { queryServer } from '@vimp/udp/query';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import typia from 'typia';

const MANIFEST_TIMEOUT_MS = 3000;
const FILE_TIMEOUT_MS = 120_000;
const PROGRESS_EVERY_MS = 200;
const RESERVED = ['vimp.asi', 'vimp/', '.vimp-disabled/', 'vicehook.dll'];

const isManifest = typia.createIs<ResourceManifest>();

export interface ServerFile{
    target: string;
    sha256: string;
    size: number;
    source: string;
}

export interface ResolvedMods{
    manifest: ResourceManifest;
    hash: string | null;
    need: string | null;
}

const cacheDir = () => join(dataDir, 'resources');

export const cachePathOf = (sha256: string) => join(cacheDir(), sha256);

const isReserved = (path: string) => {
    const lower = path.toLowerCase();
    return RESERVED.some((reserved) => reserved.endsWith('/') ? lower.startsWith(reserved) : lower === reserved);
};

const isUsable = (manifest: ResourceManifest) => manifest.resources.every((resource) => resource.files.every((file) => isSafePath(file.path) && !isReserved(file.path)));

const hashOf = (manifest: ResourceManifest) => {
    const lines = manifest.resources
        .flatMap((resource) => resource.files.map((file) => `${resource.name}@${resource.version}:${file.path}:${file.sha256}`))
        .sort();
    return lines.length === 0 ? null : createHash('sha256').update(lines.join('\n')).digest('hex');
};

const baseOf = (address: string) => {
    const { host, port } = parseAddress(address);
    return `http://${host}:${port}`;
};

const fetchManifest = async (address: string): Promise<ResourceManifest | null> => {
    try{
        const response = await fetch(`${baseOf(address)}${RESOURCES_PATH}`, { signal: AbortSignal.timeout(MANIFEST_TIMEOUT_MS) });
        if(response.status === 404) return { resources: [] };
        const body: unknown = await response.json();
        return response.ok && isManifest(body) ? body : null;
    }catch{
        return null;
    }
};

const sizeOf = (manifest: ResourceManifest) => manifest.resources.reduce((sum, resource) => sum + resource.files.reduce((total, file) => total + file.size, 0), 0);

const fileUrl = (address: string, name: string, path: string) =>
    `${baseOf(address)}${RESOURCES_PATH}/${encodeURIComponent(name)}/${path.split('/').map(encodeURIComponent).join('/')}`;

class DownloadProgress{
    #address: string;
    #total: number;
    #done = 0;
    #file: string | null = null;
    #sentAt = Date.now();

    constructor(address: string, total: number){
        this.#address = address;
        this.#total = total;
    }

    start(file: string){
        this.#file = file;
        this.#send();
    }

    add(bytes: number){
        this.#done += bytes;
        if(Date.now() - this.#sentAt >= PROGRESS_EVERY_MS) this.#send();
    }

    finish(){
        this.#file = null;
        this.#send();
    }

    #send(){
        this.#sentAt = Date.now();
        eventBus.emit('mods.progress', { progress: { address: this.#address, done: this.#done, total: this.#total, file: this.#file } });
    }
}

export default class ServerResources{
    async resolve(address: string): Promise<ResolvedMods>{
        const [manifest, probe] = await Promise.all([fetchManifest(address), queryServer(parseAddress(address))]);
        const need = probe?.info.need ?? null;
        if(manifest === null){
            if((probe?.info.res ?? 0) > 0) throw GameErrors.ModsUnavailable(address);
            return { manifest: { resources: [] }, hash: null, need };
        }
        if(!isUsable(manifest) || sizeOf(manifest) > MAX_RESOURCE_BYTES) throw GameErrors.ModsUnavailable(address);
        return { manifest, hash: hashOf(manifest), need };
    }

    describe(resolved: ResolvedMods, accepted: boolean): ServerMods{
        return {
            hash: resolved.hash,
            mods: resolved.manifest.resources.map((resource) => ({
                name: resource.name,
                version: resource.version,
                files: resource.files.length,
                size: resource.files.reduce((sum, file) => sum + file.size, 0)
            })),
            size: sizeOf(resolved.manifest),
            accepted
        };
    }

    async download(address: string, manifest: ResourceManifest): Promise<ServerFile[]>{
        mkdirSync(cacheDir(), { recursive: true });
        const total = sizeOf(manifest);
        const progress = total > 0 ? new DownloadProgress(address, total) : null;
        const files: ServerFile[] = [];
        for(const resource of manifest.resources){
            for(const file of resource.files){
                const source = cachePathOf(file.sha256);
                if(existsSync(source) && statSync(source).size === file.size){
                    progress?.add(file.size);
                }else{
                    progress?.start(file.path);
                    await this.#fetchFile(fileUrl(address, resource.name, file.path), source, file, address, progress);
                }
                files.push({ target: file.path, sha256: file.sha256, size: file.size, source });
            }
        }
        progress?.finish();
        return files;
    }

    async #fetchFile(url: string, target: string, file: ResourceFile, address: string, progress: DownloadProgress | null){
        const hash = createHash('sha256');
        const chunks: Buffer[] = [];
        let received = 0;
        try{
            const response = await fetch(url, { signal: AbortSignal.timeout(FILE_TIMEOUT_MS) });
            if(!response.ok || response.body === null) throw GameErrors.ModsUnavailable(address);
            for await (const chunk of response.body){
                received += chunk.byteLength;
                if(received > file.size) throw GameErrors.ModsUnavailable(address);
                const bytes = Buffer.from(chunk);
                hash.update(bytes);
                chunks.push(bytes);
                progress?.add(bytes.byteLength);
            }
        }catch{
            throw GameErrors.ModsUnavailable(address);
        }
        if(received !== file.size || hash.digest('hex') !== file.sha256) throw GameErrors.ModsUnavailable(address);
        const temporary = `${target}.part`;
        writeFileSync(temporary, Buffer.concat(chunks));
        renameSync(temporary, target);
    }
}
