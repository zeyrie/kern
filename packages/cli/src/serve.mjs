// A small static file server: what any host does with a built page.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.woff2': 'font/woff2', '.woff': 'font/woff', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.gif': 'image/gif', '.json': 'application/json', '.ico': 'image/x-icon' };

const LIVE = '/__kern/live';
const SCRIPT = `<script>new EventSource(${JSON.stringify(LIVE)}).onmessage = () => location.reload();</script>`;

/**
 * Serve `dir` on this machine only. `prefix` puts it in a sub-folder of the address.
 * With `live`, pages reload in the browser when `server.reload()` is called.
 * Resolves with the server once it is listening; rejects if the port is taken.
 */
export function serveDir(dir, { port = 0, prefix = '/', live = false } = {}) {
  const listeners = new Set();
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent((req.url ?? '/').split('?')[0]);
    if (live && url === LIVE) {
      // An open connection per tab; `server.reload()` tells each one to reload.
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
      res.write(': connected\n\n');
      listeners.add(res);
      req.on('close', () => listeners.delete(res));
      return;
    }
    if (!url.startsWith(prefix)) return res.writeHead(404).end();
    // While a build is failing, every page is the error page.
    if (server.failure && (url.endsWith('/') || url.endsWith('.html'))) {
      res.writeHead(500, { 'content-type': TYPES['.html'], 'cache-control': 'no-store' });
      return res.end(server.failure.replace('</body>', `${SCRIPT}</body>`));
    }
    let p = path.join(dir, url.slice(prefix.length));
    if (!p.startsWith(dir)) return res.writeHead(403).end();
    if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, 'index.html');
    if (!fs.existsSync(p)) return res.writeHead(404).end();
    res.writeHead(200, { 'content-type': TYPES[path.extname(p)] ?? 'application/octet-stream', ...(live && { 'cache-control': 'no-store' }) });
    // The reload script is added to the response only: the files in `dir` stay as built.
    if (live && p.endsWith('.html')) return res.end(fs.readFileSync(p, 'utf8').replace('</body>', `${SCRIPT}</body>`));
    fs.createReadStream(p).pipe(res);
  });
  /** Reload every open tab. Pass the HTML of an error page to show it until the next plain reload. */
  server.reload = (failure) => {
    server.failure = failure;
    listeners.forEach((res) => res.write('data: reload\n\n'));
  };
  server.on('close', () => listeners.forEach((res) => res.end()));
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}
