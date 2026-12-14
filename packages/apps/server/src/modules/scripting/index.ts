import { RelayHost } from './contracts/host';
import { ScriptingLog, ScriptingOptions } from './contracts/resource';
import { runConsole } from './services/console';
import Scripting from './services/Scripting';
import { existsSync, readdirSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { readDefinition } from './services/definition';

export const createScripting = (host: RelayHost, resourcesDir: string, log: ScriptingLog, options: Partial<ScriptingOptions> = {}) =>
    new Scripting(host, resourcesDir, log, options);

export const hasServerScripts = (resourcesDir: string): boolean => {
    if(resourcesDir === '' || !existsSync(resourcesDir)) return false;
    return readdirSync(resourcesDir, { withFileTypes: true }).some((entry) => {
        if(!entry.isDirectory()) return false;
        const result = readDefinition(resourcesDir, entry.name);
        return result.ok && result.definition.server.length > 0;
    });
};

export const bootScripting = async (host: RelayHost | undefined, resourcesDir: string, log: ScriptingLog, options: Partial<ScriptingOptions> = {}): Promise<Scripting | null> => {
    if(!hasServerScripts(resourcesDir)) return null;
    if(host === undefined){
        log('resources with server scripts were found, but the game server does not expose a relay host');
        return null;
    }
    const scripting = createScripting(host, resourcesDir, log, options);
    await scripting.start();
    const input = createInterface({ input: process.stdin });
    input.on('line', (line) => void runConsole(scripting, line).then((lines) => lines.forEach(log)));
    return scripting;
};
