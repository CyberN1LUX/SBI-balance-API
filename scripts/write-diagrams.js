import { writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DIAGRAMS } from '../src/diagrams.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'docs', 'images');
mkdirSync(outDir, { recursive: true });

for (const [name, svg] of Object.entries(DIAGRAMS)) {
  writeFileSync(join(outDir, name), `${svg.trim()}\n`, 'utf8');
  console.log(`wrote docs/images/${name}`);
}
