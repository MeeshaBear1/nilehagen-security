// serve.mjs: a static preview that matches Vercel's behaviour (clean routes, /404.html, the headers in vercel.json).
// node scripts/serve.mjs [port]   (default 4173)
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, extname, normalize, resolve } from 'node:path';

const root = resolve(process.cwd());
const port = Number(process.argv[2] || 4173);
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json', '.woff2': 'font/woff2', '.png': 'image/png', '.pdf': 'application/pdf', '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8' };
let headers = {};
try {
  const cfg = JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8'));
  for (const h of cfg.headers?.[0]?.headers || []) headers[h.key] = h.value;
} catch { /* no vercel.json yet */ }

createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  let p = normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, '');
  let file = join(root, p);
  if (!file.startsWith(root) || p.startsWith('build') || p.startsWith('.git')) file = join(root, '404.html');
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  let status = 200;
  if (!existsSync(file)) { file = join(root, '404.html'); status = 404; }
  res.writeHead(status, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', ...headers });
  res.end(readFileSync(file));
}).listen(port, () => console.log(`http://localhost:${port}/`));
