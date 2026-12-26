// SPDX-License-Identifier: MPL-2.0
// A small static file server for development and tests.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.woff2': 'font/woff2', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.glb': 'model/gltf-binary', '.wasm': 'application/wasm',
};

/** @param {{extra?: (path: string) => string | null, host?: string, port?: number}} options extra: HTML for paths that are no files */
export async function serve(root, { extra = () => null, host = '127.0.0.1', port = 0 } = {}) {
  const base = path.resolve(root);
  const server = http.createServer((req, res) => {
    let rel;
    try { rel = decodeURIComponent(req.url.split('?')[0]); } catch { res.writeHead(400); res.end(); return; }
    const html = extra(rel);
    if (html !== null) { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); return; }
    const file = path.join(base, rel.endsWith('/') ? `${rel}index.html` : rel);
    if ((file !== base && !file.startsWith(base + path.sep)) || !fs.existsSync(file)) { res.writeHead(404); res.end('not found'); return; }
    if (fs.statSync(file).isDirectory()) { res.writeHead(302, { location: `${rel}/` }); res.end(); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise((ok, fail) => { server.once('error', fail); server.listen(port, host, ok); });
  return { url: `http://${host}:${server.address().port}/`, close: () => server.close() };
}
