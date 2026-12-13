import { existsSync } from 'node:fs';
import GameServer from './modules/relay/services/GameServer';
import { defaultSettings, settingsFromFile } from './shared/settings';

const SETTINGS_FILE = process.env.SERVER_SETTINGS ?? 'server.json';

const log = (line: string) => console.log(`[${new Date().toISOString()}] ${line}`);

const server = new GameServer(existsSync(SETTINGS_FILE) ? settingsFromFile(SETTINGS_FILE) : defaultSettings, log);

const stop = async () => {
    await server.stop();
    process.exit(0);
};

process.on('SIGINT', () => void stop());
process.on('SIGTERM', () => void stop());

await server.start();
