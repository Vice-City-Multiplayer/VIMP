import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { config, dataDir } from './config';

mkdirSync(dataDir, { recursive: true });

process.env.PORT ??= String(config.port);
process.env.HOST ??= '127.0.0.1';
process.env.DATABASE_URL ??= `sqlite:${join(dataDir, 'launcher.db')}`;
process.env.LOG_LEVEL ??= 'warn';
