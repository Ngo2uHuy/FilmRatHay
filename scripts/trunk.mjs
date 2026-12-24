import { existsSync, mkdirSync, copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

mkdirSync('public/assets', { recursive: true });
const player = 'node_modules/shaka-player/dist/shaka-player.compiled.js';
if (!existsSync(player)) {
  console.error('Chạy npm ci trước để chuẩn bị video player.');
  process.exit(1);
}
copyFileSync(player, 'public/assets/shaka-player.compiled.js');
copyFileSync('node_modules/mqtt/dist/mqtt.min.js','public/assets/mqtt.min.js');
const local = resolve('.tools', process.platform === 'win32' ? 'trunk.exe' : 'trunk');
const result = spawnSync(existsSync(local) ? local : 'trunk', process.argv.slice(2), { stdio: 'inherit' });
if (result.error) console.error(result.error.message);
if (result.status !== 0) process.exit(result.status ?? 1);
if (process.argv[2] === 'build') {
  // Discover the hashed assets during HTML parsing, before the module graph executes.
  const html = readFileSync('dist/index.html', 'utf8');
  const wasm = html.match(/module_or_path:\s*['"]([^'"]+\.wasm)['"]/);
  if (!wasm) throw new Error('Không tìm thấy asset WASM để preload.');
  // Preserve Trunk's integrity metadata while moving its existing preload hints earlier.
  const hints = html.match(/<link rel="(?:modulepreload|preload)"[^>]+>/g) ?? [];
  const withoutHints = html.replace(/<link rel="(?:modulepreload|preload)"[^>]+>/g, '');
  writeFileSync('dist/index.html', withoutHints.replace('<head>', '<head>\n' + hints.join('\n')));
  const budget = spawnSync(process.execPath, ['scripts/budget.mjs', '--write'], { stdio: 'inherit' });
  process.exit(budget.status ?? 1);
}
