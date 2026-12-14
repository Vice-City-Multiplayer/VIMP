// Builds one dedicated server folder per gamemode from servers/modes.json.
//   node scripts/modes.mjs [outDir] [serverJs] [--only=a,b] [--host=play.example.com]
// Each folder holds server.json, server.js and resources/, ready to run with `node server.js`.
// It also writes deploy.sh, which starts one Docker container per mode (vimp-<mode>) on its own port.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const only = (args.find((a) => a.startsWith('--only=')) ?? '').slice(7).split(',').filter(Boolean);
const host = (args.find((a) => a.startsWith('--host=')) ?? '').slice(7);
const [outArg, serverArg] = args.filter((a) => !a.startsWith('--'));
const out = resolve(outArg ?? join(root, 'dist-servers'));
const serverJs = resolve(serverArg ?? join(root, 'package', 'VIMP', 'server', 'server.js'));
const plan = JSON.parse(readFileSync(join(root, 'servers', 'modes.json'), 'utf8'));

const merge = (base, extra) => {
    for(const [key, value] of Object.entries(extra)){
        base[key] = value && typeof value === 'object' && !Array.isArray(value) && base[key] && typeof base[key] === 'object'
            ? merge(base[key], value)
            : value;
    }
    return base;
};

const names = Object.keys(plan.modes).filter((id) => only.length === 0 || only.includes(id));
if(names.length === 0){ console.error('no gamemode matches'); process.exit(1); }
if(!existsSync(serverJs)){ console.error('server.js not found: ' + serverJs); process.exit(1); }

mkdirSync(out, { recursive: true });
const lines = ['#!/usr/bin/env bash', '# Starts one VIMP server container per gamemode. Run it from this folder.', 'set -euo pipefail', 'cd "$(dirname "$0")"'];

for(const id of names){
    const mode = plan.modes[id];
    const port = plan.basePort + Object.keys(plan.modes).indexOf(id);
    const dir = join(out, id);
    rmSync(join(dir, 'resources'), { recursive: true, force: true });
    mkdirSync(join(dir, 'resources'), { recursive: true });
    for(const name of [...plan.common, ...mode.resources]){
        const from = join(root, 'examples', 'resources', name);
        if(!existsSync(from)){ console.error(`${id}: resource ${name} is missing`); process.exit(1); }
        cpSync(from, join(dir, 'resources', name), { recursive: true });
    }
    for(const [name, extra] of Object.entries(mode.config ?? {})){
        const file = join(dir, 'resources', name, 'config.json');
        writeFileSync(file, JSON.stringify(merge(JSON.parse(readFileSync(file, 'utf8')), extra), null, 4) + '\n');
    }
    cpSync(serverJs, join(dir, 'server.js'));
    const settings = { name: mode.name, desc: mode.desc, motd: mode.motd, port, max: mode.max, password: '', masters: plan.masters, ...(host ? { publicHost: host } : {}) };
    writeFileSync(join(dir, 'server.json'), JSON.stringify(settings, null, 2) + '\n');
    lines.push(
        `docker rm -f vimp-${id} >/dev/null 2>&1 || true`,
        `docker run -d --name vimp-${id} --restart unless-stopped --network host -v "$PWD/${id}:/srv" -w /srv node:24-slim node server.js >/dev/null`,
        `echo "vimp-${id} on UDP/TCP ${port}"`,
    );
    console.log(`${id}: port ${port}, resources ${[...plan.common, ...mode.resources].join(', ')}`);
}
writeFileSync(join(out, 'deploy.sh'), lines.join('\n') + '\n', { mode: 0o755 });
