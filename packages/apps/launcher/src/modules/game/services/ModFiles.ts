import { ConnectFile, StatusFile } from '../contracts/files';
import { modDataDirOf } from './VodkaInstall';
import { ModLink } from '@vodka-mp/contracts/game/domain';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import typia from 'typia';

const STATUS_FRESH_SECONDS = 5;

const isStatusFile = typia.createIs<StatusFile>();

const readJson = (path: string): unknown => {
    try{
        return JSON.parse(readFileSync(path, 'utf8'));
    }catch{
        return null;
    }
};

const linkOf = (status: StatusFile): ModLink => ({
    state: status.state,
    server: status.server,
    serverName: status.server_name,
    message: status.message,
    players: status.players,
    pingMs: status.ping_ms,
    inWorld: status.in_world,
    canSpawn: status.can_spawn
});

export default class ModFiles{
    readConnect(vodkaDir: string): ConnectFile | null{
        const connect = readJson(join(modDataDirOf(vodkaDir), 'connect.json'));
        return typia.is<ConnectFile>(connect) ? connect : null;
    }

    writeConnect(vodkaDir: string, connect: Omit<ConnectFile, 'session'>){
        const dir = modDataDirOf(vodkaDir);
        const session = (this.readConnect(vodkaDir)?.session ?? 0) + 1;
        mkdirSync(dir, { recursive: true });
        const temporary = join(dir, 'connect.json.tmp');
        writeFileSync(temporary, JSON.stringify({ ...connect, session }, null, 2), 'utf8');
        renameSync(temporary, join(dir, 'connect.json'));
    }

    readLink(vodkaDir: string, now = Date.now()): ModLink | null{
        const status = readJson(join(modDataDirOf(vodkaDir), 'status.json'));
        if(!isStatusFile(status) || now / 1000 - status.time > STATUS_FRESH_SECONDS) return null;
        return linkOf(status);
    }
}
