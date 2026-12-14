import { existsSync } from 'node:fs';
import GameServer from './modules/relay/services/GameServer';
import { bootScripting } from './modules/scripting';
import { dirname, join, resolve } from 'node:path';
import Scripting from './modules/scripting/services/Scripting';
import { defaultSettings, settingsFromFile } from './shared/settings';

const SETTINGS_FILE = process.env.SERVER_SETTINGS ?? 'server.json';

const log = (line: string) => console.log(`[${new Date().toISOString()}] ${line}`);

const settings = existsSync(SETTINGS_FILE) ? settingsFromFile(SETTINGS_FILE) : defaultSettings;
const server = new GameServer(settings, log);
let scripting: Scripting | null = null;

const stop = async () => {
    await scripting?.stop();
    await server.stop();
    process.exit(0);
};

process.on('SIGINT', () => void stop());
process.on('SIGTERM', () => void stop());

await server.start();

scripting = await bootScripting(server.relayHost, settings.resources, log, { tunablesFile: join(dirname(resolve(SETTINGS_FILE)), 'tunables.json') });
