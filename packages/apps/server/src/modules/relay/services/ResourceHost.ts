import { CONFIG_FILE, serverFilesOf } from '../../scripting/services/definition';
import { RelayLog } from '../contracts/settings';
import { isSafePath, Resource, RESOURCE_FILE, ResourceManifest, RESOURCES_PATH } from '@vimp/contracts/resources/domain';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createServer, IncomingMessage, Server, ServerResponse } from 'node:http';
import { join, relative, sep } from 'node:path';

const NAME = /^[A-Za-z0-9._-]{1,64}$/;
const DEFAULT_VERSION = '0.0.0';
const MAX_VERSION = 32;

const filesUnder = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if(entry.isDirectory()) return filesUnder(path);
    return entry.isFile() ? [path] : [];
});

const versionOf = (dir: string) => {
    try{
        const declared: unknown = JSON.parse(readFileSync(join(dir, RESOURCE_FILE), 'utf8'));
        const version = typeof declared === 'object' && declared !== null && 'version' in declared ? String(declared.version) : DEFAULT_VERSION;
        return version.slice(0, MAX_VERSION);
    }catch{
        return DEFAULT_VERSION;
    }
};

const digestOf = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex');

export const scanResources = (root: string, log: RelayLog): { manifest: ResourceManifest; paths: Map<string, string> } => {
    const paths = new Map<string, string>();
    const resources: Resource[] = [];
    if(root === '' || !existsSync(root)) return { manifest: { resources }, paths };

    for(const entry of readdirSync(root, { withFileTypes: true })){
        if(!entry.isDirectory()) continue;
        if(!NAME.test(entry.name)){
            log(`resource "${entry.name}" skipped: use letters, digits, dots, dashes and underscores`);
            continue;
        }
        const dir = join(root, entry.name);
        const hidden = new Set(serverFilesOf(dir));
        if(hidden.size > 0) hidden.add(CONFIG_FILE);
        const files = filesUnder(dir)
            .map((path) => ({ path, inside: relative(dir, path).split(sep).join('/') }))
            .filter(({ inside }) => inside !== RESOURCE_FILE && !hidden.has(inside) && isSafePath(inside))
            .map(({ path, inside }) => {
                paths.set(`${entry.name}/${inside}`, path);
                return { path: inside, sha256: digestOf(path), size: statSync(path).size };
            });
        if(hidden.size > 0 && files.length === 0) continue;
        resources.push({ name: entry.name, version: versionOf(dir), files });
    }
    return { manifest: { resources }, paths };
};

export default class ResourceHost{
    #root: string;
    #log: RelayLog;
    #manifest: ResourceManifest = { resources: [] };
    #paths = new Map<string, string>();
    #http: Server | null = null;

    constructor(root: string, log: RelayLog){
        this.#root = root;
        this.#log = log;
    }

    get count(){
        return this.#manifest.resources.length;
    }

    async start(host: string, port: number){
        const scanned = scanResources(this.#root, this.#log);
        this.#manifest = scanned.manifest;
        this.#paths = scanned.paths;
        if(this.count === 0) return;

        const http = createServer((req, res) => this.#serve(req, res));
        await new Promise<void>((resolve) => {
            http.once('error', (error) => {
                this.#log(`resources are not served: tcp ${port} is not free (${error.message})`);
                resolve();
            });
            http.listen(port, host, () => {
                this.#http = http;
                const files = this.#manifest.resources.reduce((sum, resource) => sum + resource.files.length, 0);
                this.#log(`serving ${this.count} resources (${files} files) on tcp ${host}:${port}`);
                resolve();
            });
        });
    }

    stop(): Promise<void>{
        const http = this.#http;
        this.#http = null;
        if(http === null) return Promise.resolve();
        return new Promise((resolve) => http.close(() => resolve()));
    }

    #serve(req: IncomingMessage, res: ServerResponse){
        const url = decodeURIComponent((req.url ?? '').split('?')[0] ?? '');
        if(req.method !== 'GET') return this.#missing(res);
        if(url === RESOURCES_PATH){
            res.writeHead(200, { 'content-type': 'application/json' });
            return res.end(JSON.stringify(this.#manifest));
        }
        const file = url.startsWith(`${RESOURCES_PATH}/`) ? this.#paths.get(url.slice(RESOURCES_PATH.length + 1)) : undefined;
        if(file === undefined) return this.#missing(res);
        res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': statSync(file).size });
        createReadStream(file).pipe(res);
    }

    #missing(res: ServerResponse){
        res.writeHead(404, { 'content-type': 'text/plain' });
        res.end('not found');
    }
}
