import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../out');
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.json': 'application/json', '.txt': 'text/plain' };
http.createServer(async (req, res) => {
  try {
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    let target = path.resolve(root, '.' + pathname);
    if (!target.startsWith(root + path.sep) && target !== root) { res.writeHead(403).end(); return; }
    const info = await stat(target).catch(() => null);
    if (info?.isDirectory()) target = path.join(target, 'index.html');
    else if (!info) {
      if (pathname.startsWith('/_next/') || pathname.startsWith('/api/') || path.extname(pathname)) { res.writeHead(404).end(); return; }
      const history = /^\/historial\/[a-f0-9]{64}\/?$/.test(pathname) || /^\/(?!root\/|login\/|api\/|admin\/|historial\/|lubricentros\/|prueba-gratis\/|planes\/)[a-z0-9]+(?:-[a-z0-9]+)*\/(?!admin\/?$|login\/?$)[A-Za-z0-9]{5,10}\/?$/.test(pathname);
      target = path.join(root, history ? 'historial/index.html' : 'index.html');
    }
    const body = await readFile(target);
    res.writeHead(200, { 'Content-Type': mime[path.extname(target)] || 'application/octet-stream', 'Cache-Control': target.endsWith('.html') ? 'no-cache' : 'public, max-age=3600' }); res.end(body);
  } catch { res.writeHead(404).end(); }
}).listen(Number(process.argv[2] || process.env.PORT || 3000), '127.0.0.1', () => console.log(`Vista previa de out: http://localhost:${process.argv[2] || process.env.PORT || 3000}`));
