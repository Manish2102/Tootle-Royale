// `npm start`: build the client if it is missing or stale, then serve.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const newest = (dir) => fs.readdirSync(dir, { withFileTypes: true }).reduce((m, e) => Math.max(m, e.isDirectory() ? newest(path.join(dir, e.name)) : fs.statSync(path.join(dir, e.name)).mtimeMs), 0);
const out = path.join(ROOT, 'dist', 'index.html');
const stale = !fs.existsSync(out) || (fs.existsSync(path.join(ROOT, 'client')) && Math.max(newest(path.join(ROOT, 'client')), newest(path.join(ROOT, 'shared'))) > fs.statSync(out).mtimeMs);
if (stale) {
  console.log('Building client...');
  const { build } = await import('vite');
  await build({ configFile: path.join(ROOT, 'vite.config.js'), logLevel: 'warn' });
}
await import('./index.js');
