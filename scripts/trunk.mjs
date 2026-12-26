import { existsSync, mkdirSync, copyFileSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';

// Tên miền chỉ biết lúc deploy: SITE_URL do chủ site đặt, biến còn lại Vercel tự cấp.
function siteOrigin() {
  const value = process.env.SITE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL && `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`);
  if (!value) { console.warn('Chưa có SITE_URL: sitemap, robots và ảnh chia sẻ giữ URL tương đối.'); return ''; }
  const url = new URL(value);
  if (url.protocol !== 'https:') throw new Error('SITE_URL phải dùng https.');
  return url.origin;
}
function contentSecurityPolicy(html) {
  const inline = [...html.matchAll(/<script(?![^>]*\b(?:src=|application\/ld\+json))[^>]*>([\s\S]*?)<\/script>/g)]
    .map(([, code]) => `'sha256-${createHash('sha256').update(code.replace(/\r\n?/g, '\n')).digest('base64')}'`);
  return [
    "default-src 'self'", "base-uri 'self'", "object-src 'none'", "form-action 'self'",
    `script-src 'self' 'wasm-unsafe-eval' https://pagead2.googlesyndication.com ${inline.join(' ')}`,
    "style-src 'self' 'unsafe-inline'", 'img-src \'self\' https: data:', 'media-src \'self\' https: blob: data:',
    "connect-src 'self' https: wss://broker.emqx.io:8084", 'frame-src https:', "worker-src 'self' blob:",
  ].join('; ');
}

mkdirSync('public/assets', { recursive: true });
const vendors = {
  'shaka-player.hls.js': 'node_modules/shaka-player/dist/shaka-player.hls-es2021.js',
  'shaka-player.dash.js': 'node_modules/shaka-player/dist/shaka-player.dash-es2021.js',
  'mqtt.min.js': 'node_modules/mqtt/dist/mqtt.min.js',
};
if (!Object.values(vendors).every(path => existsSync(path))) {
  console.error('Chạy npm ci trước để chuẩn bị video player.');
  process.exit(1);
}
for (const [name, path] of Object.entries(vendors)) copyFileSync(path, `public/assets/${name}`);
// Bản sao do phiên bản cũ của script này tạo ra; để lại sẽ bị chép vào dist.
rmSync('public/assets/shaka-player.compiled.js', { force: true });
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
  let page = withoutHints;
  // Thư viện nặng mang hash trong tên để được cache lâu dài như WASM.
  for (const name of Object.keys(vendors)) {
    const hash = createHash('sha256').update(readFileSync(`dist/assets/${name}`)).digest('hex').slice(0, 16);
    const hashed = name.replace(/\.js$/, `-${hash}.js`);
    renameSync(`dist/assets/${name}`, `dist/assets/${hashed}`);
    const loader = `dist/assets/${name.startsWith('mqtt') ? 'chat' : 'player'}.js`;
    const code = readFileSync(loader, 'utf8');
    if (!code.includes(`assets/${name}`)) throw new Error(`${loader} không tham chiếu ${name}.`);
    writeFileSync(loader, code.replace(`assets/${name}`, `assets/${hashed}`));
    page = page.replaceAll(`/assets/${name}`, `/assets/${hashed}`);
  }
  const origin = siteOrigin();
  const absolute = page
    .replace(/(<meta (?:property="og:image"|name="twitter:image") content=")\//g, `$1${origin}/`)
    .replace('"urlTemplate":"/', `"urlTemplate":"${origin}/`);
  const policy = `<meta http-equiv="Content-Security-Policy" content="${contentSecurityPolicy(absolute)}">`;
  writeFileSync('dist/index.html', absolute.replace('<head>', ['<head>', '<meta charset="utf-8" />', policy, ...hints].join('\n')).replace(/\n\s*<meta charset="utf-8" \/>(?=\s*<meta name="viewport")/, ''));
  if (origin) {
    writeFileSync('dist/sitemap.xml', readFileSync('dist/sitemap.xml', 'utf8').replaceAll('<loc>/', `<loc>${origin}/`));
    writeFileSync('dist/robots.txt', readFileSync('dist/robots.txt', 'utf8').replace('Sitemap: /', `Sitemap: ${origin}/`));
  }
  const budget = spawnSync(process.execPath, ['scripts/budget.mjs', '--write'], { stdio: 'inherit' });
  process.exit(budget.status ?? 1);
}
