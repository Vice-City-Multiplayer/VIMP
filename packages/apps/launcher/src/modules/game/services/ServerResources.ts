import { dataDir } from '@/shared/config';
import { ServerMods } from '@sixm/contracts/game/domain';
import { GameErrors } from '@sixm/contracts/game/errors';
import { isSafePath, MAX_RESOURCE_BYTES, ResourceManifest, RESOURCES_PATH } from '@sixm/contracts/resources/domain';
import { parseAddress } from '@sixm/udp/address';
import { queryServer } from '@sixm/udp/query';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import typia from 'typia';

const MANIFEST_TIMEOUT_MS = 3000;
const FILE_TIMEOUT_MS = 120_000;
const RESERVED = ['sixm.asi', 'sixm/', '.sixm-disabled/', 'vicehook.dll'];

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
        const files: ServerFile[] = [];
        for(const resource of manifest.resources){
            for(const file of resource.files){
                const source = cachePathOf(file.sha256);
                if(!existsSync(source) || statSync(source).size !== file.size) await this.#fetchFile(fileUrl(address, resource.name, file.path), source, file.sha256, address);
                files.push({ target: file.path, sha256: file.sha256, size: file.size, source });
            }
        }
        return files;
    }

    async #fetchFile(url: string, target: string, sha256: string, address: string){
        let bytes: Buffer;
        try{
            const response = await fetch(url, { signal: AbortSignal.timeout(FILE_TIMEOUT_MS) });
            if(!response.ok) throw GameErrors.ModsUnavailable(address);
            bytes = Buffer.from(await response.arrayBuffer());
        }catch{
            throw GameErrors.ModsUnavailable(address);
        }
        if(createHash('sha256').update(bytes).digest('hex') !== sha256) throw GameErrors.ModsUnavailable(address);
        const temporary = `${target}.part`;
        writeFileSync(temporary, bytes);
        renameSync(temporary, target);
    }
}
