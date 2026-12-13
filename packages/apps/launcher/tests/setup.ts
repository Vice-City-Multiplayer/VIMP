import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = mkdtempSync(join(tmpdir(), 'vmp-launcher-'));
const vodkaDir = join(root, 'VODKA');
const plugin = join(root, 'VMP.asi');
const vicehook = join(root, 'vicehook');

mkdirSync(join(vodkaDir, 'mods'), { recursive: true });
writeFileSync(join(vodkaDir, 'vodka.exe'), '');
writeFileSync(plugin, 'plugin v2');
mkdirSync(vicehook);
writeFileSync(join(vicehook, 'xinput1_4.dll'), 'loader');
writeFileSync(join(vicehook, 'ViceHook.dll'), 'vicehook');
writeFileSync(join(vicehook, 'ViceHook-LICENSE.txt'), 'license');
writeFileSync(join(vicehook, 'ViceHook-NOTICE.md'), 'notice');

Object.assign(process.env, {
    PORT: '7790',
    DATABASE_URL: 'sqlite::memory:',
    LOG_LEVEL: 'silent',
    LOG_PRETTY: 'false',
    VMP_DATA_DIR: join(root, 'data'),
    VMP_VODKA_DIR: vodkaDir,
    VMP_PLUGIN: plugin,
    VMP_VICEHOOK_DIR: vicehook,
    VMP_WEB_DIR: join(root, 'no-web'),
    VMP_TEST_ROOT: root
});
