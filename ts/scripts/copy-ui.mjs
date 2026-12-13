// Copies the launcher's static UI files (HTML/CSS) next to the compiled JS.
import { cpSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const from = 'src/launcher/ui';
const to = 'dist/src/launcher/ui';
mkdirSync(to, { recursive: true });
for (const f of readdirSync(from)) {
  if (!f.endsWith('.ts')) cpSync(join(from, f), join(to, f));
}
