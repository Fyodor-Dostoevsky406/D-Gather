import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { startBridge } from '../src/main/bridge.js';
import { EXTENSION_ID } from '../src/core/extension-id.js';
const { flattenReddit } = createRequire(import.meta.url)('./load-read.cjs');

const good = `chrome-extension://${EXTENSION_ID}`;
function call(port, path, { origin = good, host, body = { url: 'https://a.com/', title: 'A' }, method = 'POST', raw } = {}) {
  return new Promise((ok, no) => {
    const r = http.request({ port, host: '127.0.0.1', path, method, headers: { origin, 'content-type': 'application/json', ...(host ? { host } : {}) } }, (res) => {
      let s = ''; res.on('data', (c) => (s += c)); res.on('end', () => ok({ code: res.statusCode, body: s && JSON.parse(s) }));
    });
    r.on('error', no); r.end(raw ?? JSON.stringify(body));
  });
}
test('puente: solo la extensión, solo este PC, solo datos válidos', async () => {
  const seen = [];
  const b = await startBridge({ port: 0, onView: (v) => (seen.push(v), { leer: true }), onPage: (p) => (seen.push(p), {}) });
  try {
    assert.deepEqual(await call(b.port, '/vista'), { code: 200, body: { leer: true } });
    assert.equal((await call(b.port, '/vista', { origin: 'https://malo.com' })).code, 403);
    assert.equal((await call(b.port, '/vista', { origin: 'chrome-extension://' + 'a'.repeat(32) })).code, 403);
    assert.equal((await call(b.port, '/vista', { host: 'malo.com' })).code, 403);
    assert.equal((await call(b.port, '/vista', { method: 'PUT' })).code, 405);
    assert.equal((await call(b.port, '/pagina', { raw: '{mal' })).code, 400);
    assert.equal((await call(b.port, '/pagina', { body: { url: 1 } })).code, 400);
    assert.equal((await call(b.port, '/pagina', { raw: 'x'.repeat(3e6) })).code, 413);
    assert.equal((await call(b.port, '/otra')).code, 404);
    assert.equal(seen.length, 1);
  } finally { b.close(); }
});
test('extensión: su identidad coincide con la que espera el puente', () => {
  const m = JSON.parse(readFileSync(new URL('../extension/manifest.json', import.meta.url)));
  const id = [...createHash('sha256').update(Buffer.from(m.key, 'base64')).digest('hex').slice(0, 32)].map((h) => String.fromCharCode(97 + parseInt(h, 16))).join('');
  assert.equal(id, EXTENSION_ID); assert.equal(m.incognito, 'not_allowed');
});
test('reddit: aplana respuestas, omite borrados, bots y autores', () => {
  const c = (body, over = {}) => ({ kind: 't1', data: { body, score: 5, depth: 0, author: 'ana', replies: '', ...over } });
  const out = flattenReddit({ data: { children: [
    c('uno', { replies: { data: { children: [c('dos', { depth: 1 })] } } }), c('[deleted]', { replies: { data: { children: [c('tres', { depth: 1 })] } } }),
    c('bot', { author: 'AutoModerator' }), { kind: 'more', data: {} }, c('oculto', { score_hidden: true })] } });
  assert.deepEqual(out.map((x) => x.text), ['uno', 'dos', 'tres', 'oculto']);
  assert.equal(out[3].score, undefined); assert.ok(!JSON.stringify(out).includes('ana'));
});
