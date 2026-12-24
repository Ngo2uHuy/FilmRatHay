import { readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { brotliCompressSync, gzipSync, constants } from 'node:zlib';

function files(directory) {
  return readdirSync(directory).flatMap(name => { const path = join(directory, name); return statSync(path).isDirectory() ? files(path) : [path]; });
}
const assets = files('dist').filter(path => /\.(wasm|js|css|html)$/.test(path));
const result = [];
for (const path of assets) {
  const raw = readFileSync(path);
  const brotli = brotliCompressSync(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 9 } });
  const gzip = gzipSync(raw, { level: 9 });
  if (process.argv.includes('--write')) { writeFileSync(path + '.br', brotli); writeFileSync(path + '.gz', gzip); }
  result.push({ file: path.replaceAll('\\', '/'), raw: raw.length, brotli: brotli.length, gzip: gzip.length });
}
const core = result.filter(file => !file.file.includes('/assets/'));
const bytes = core.reduce((sum, file) => sum + file.brotli, 0);
console.log(`Core Brotli: ${(bytes / 1024).toFixed(1)} KiB (budget 600 KiB; player tải riêng)`);
for (const file of result) console.log(`${file.file}: ${(file.raw/1024).toFixed(1)} KiB raw / ${(file.brotli/1024).toFixed(1)} KiB br`);
writeFileSync('dist/bundle-report.json', JSON.stringify({ core_brotli_bytes: bytes, budget_bytes: 600*1024, pass: bytes <= 600*1024, files: result }, null, 2));
if (bytes > 600*1024) process.exitCode = 1;
