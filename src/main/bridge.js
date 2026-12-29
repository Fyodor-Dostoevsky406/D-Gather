// Puerta local para la extensión. Solo escucha en este PC y solo acepta su origen.
import http from 'node:http';
import { EXTENSION_ID, PORT } from '../core/extension-id.js';

const MAX = 2 * 1024 * 1024;
export function startBridge({ onView, onPage, port = PORT }) {
  const origin = `chrome-extension://${EXTENSION_ID}`;
  const server = http.createServer((req, res) => {
    const end = (code, body) => {
      res.writeHead(code, { 'content-type': 'application/json', 'access-control-allow-origin': origin, vary: 'origin' });
      res.end(JSON.stringify(body));
    };
    const host = `127.0.0.1:${server.address()?.port}`;
    if (req.headers.origin !== origin || req.headers.host !== host) { req.resume(); return end(403, {}); }
    if (req.method !== 'POST') return end(405, {});
    if (!/^application\/json/.test(req.headers['content-type'] || '')) return end(415, {});
    const chunks = []; let size = 0, over = false;
    req.on('data', (c) => { size += c.length; if (size > MAX) { over = true; chunks.length = 0; } else if (!over) chunks.push(c); });
    req.on('end', () => {
      if (over) return end(413, {});
      let body;
      try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return end(400, {}); }
      if (!body || typeof body.url !== 'string' || typeof body.title !== 'string') return end(400, {});
      try {
        if (req.url === '/vista') return end(200, onView(body) || {});
        if (req.url === '/pagina') return end(200, onPage(body) || {});
      } catch (e) { console.error('puente', e); return end(500, {}); }
      end(404, {});
    });
  });
  server.requestTimeout = 15000;
  return new Promise((ok, no) => {
    server.once('error', no);
    server.listen(port, '127.0.0.1', () => ok({ port: server.address().port, close: () => server.close() }));
  });
}
