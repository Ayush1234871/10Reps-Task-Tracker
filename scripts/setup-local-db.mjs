import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { configureToolEnvironment } from './tool-environment.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
configureToolEnvironment(root);
const schema = readFileSync(new URL('../drizzle/0000_small_edwin_jarvis.sql', import.meta.url), 'utf8')
  .replace(/CREATE TABLE\s+/g, 'CREATE TABLE IF NOT EXISTS ');
const result = spawnSync(process.execPath, [
  fileURLToPath(new URL('../node_modules/wrangler/bin/wrangler.js', import.meta.url)),
  'd1', 'execute', 'DB', '--local', '--config', 'wrangler.local.json',
  '--persist-to', '.wrangler/state', '--command', schema,
], { cwd: root, stdio: 'inherit' });
if (result.error) throw result.error;
process.exit(result.status ?? 1);
