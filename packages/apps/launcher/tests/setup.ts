import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = mkdtempSync(join(tmpdir(), 'vmp-launcher-'));
const vodkaDir = join(root, 'VODKA');
const plugin = join(root, 'VodkaMP.asi');

mkdirSync(join(vodkaDir, 'mods'), { recursive: true });
writeFileSync(join(vodkaDir, 'vodka.exe'), '');
writeFileSync(plugin, 'plugin v2');

Object.assign(process.env, {
    PORT: '7790',
    DATABASE_URL: 'sqlite::memory:',
    LOG_LEVEL: 'silent',
    LOG_PRETTY: 'false',
    VMP_DATA_DIR: join(root, 'data'),
    VMP_VODKA_DIR: vodkaDir,
    VMP_PLUGIN: plugin,
    VMP_WEB_DIR: join(root, 'no-web'),
    VMP_TEST_ROOT: root
});
