import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';

const root = resolve('dist');
// Dùng chung luật header với bản deploy để preview và test phản ánh đúng production.
const rules = JSON.parse(await readFile('vercel.json', 'utf8')).headers.map(rule => ({ pattern: new RegExp(`^${rule.source}$`), headers: rule.headers }));
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.wasm': 'application/wasm', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8' };
createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    const file = resolve(root, `.${decodeURIComponent(url.pathname)}`);
    if (file !== root && !file.startsWith(root + sep)) { res.writeHead(403).end(); return; }
    let target = file;
    try { if (!(await stat(file)).isFile()) target = resolve(root, 'index.html'); }
    catch { if (extname(file)) { res.writeHead(404).end(); return; } target = resolve(root, 'index.html'); }
    let encoded = target;
    let encoding;
    const accepted = req.headers['accept-encoding'] ?? '';
    for (const [name, suffix] of [['br', '.br'], ['gzip', '.gz']]) {
      if (!accepted.includes(name)) continue;
      try { if ((await stat(target + suffix)).isFile()) { encoded = target + suffix; encoding = name; break; } } catch { /* Uncompressed fallback. */ }
    }
    const body = await readFile(encoded);
    const headers = { 'Content-Type': mime[extname(target)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache', 'Vary': 'Accept-Encoding' };
    for (const rule of rules) if (rule.pattern.test(url.pathname)) for (const { key, value } of rule.headers) headers[key] = value;
    if (encoding) headers['Content-Encoding'] = encoding;
    res.writeHead(200, headers);
    res.end(body);
  } catch { res.writeHead(500).end('Không đọc được bản build.'); }
}).listen(Number(process.env.PORT ?? 4173), '127.0.0.1', () => console.log('FilmRatHay: http://127.0.0.1:' + (process.env.PORT ?? 4173)));
