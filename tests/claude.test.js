import test from 'node:test';
import assert from 'node:assert/strict';
import { Claude } from '../src/ai/claude.js';
import { fakeClaude } from './fake-claude.js';

const web = { kind: 'web', title: 'T', text: 'texto' };
async function withFake(run) {
  const f = await fakeClaude(); const costs = [];
  const c = new Claude({ apiKey: 'prueba', baseURL: f.url, onCost: (u) => costs.push(u) });
  c.client.maxRetries = 0;
  try { await run(c, f.state, costs); assert.deepEqual(f.state.problems, []); } finally { f.close(); }
}
const code = (p) => p.then(() => 'sin error', (e) => e.code);

test('rápida: petición válida, nota limpia y gasto apuntado', () => withFake(async (c, s, costs) => {
  const n = await c.quick(web);
  assert.equal(n.nivel, 'rapida'); assert.equal(n.hilos.length, 2); assert.ok(n.comentarios.every((x) => x.marca !== 'estudiado'));
  assert.equal(costs[0].toFixed(5), '0.00135');
}));
test('rápida: programa con imagen e hilo sin pantalla', () => withFake(async (c, s) => {
  await c.quick({ kind: 'app', app: 'blender', title: 'x', text: '', image: 'AAAA' });
  assert.equal(s.requests[0].messages[0].content[0].type, 'image');
  await c.quick({ kind: 'hilo', thread: { titulo: 'Helados', puente: 'p' }, from: 'Mpemba' });
  assert.match(s.requests[1].messages[0].content[0].text, /Helados/);
}));
test('a fondo: la fuente inventada pierde la marca y la real la conserva', () => withFake(async (c) => {
  const stages = []; const n = await c.deep(web, undefined, (x) => stages.push(x));
  assert.deepEqual(n.comentarios.map((x) => x.marca), ['estudiado', 'verificable', 'opinion']);
  assert.deepEqual(stages, ['buscando', 'escribiendo']);
}));
test('a fondo: reanuda una búsqueda en pausa sin perder sus fuentes', () => withFake(async (c, s, costs) => {
  s.mode = 'pausa'; const n = await c.deep(web);
  assert.equal(s.requests.length, 2); assert.equal(s.requests[1].messages[1].role, 'assistant');
  assert.equal(n.comentarios[0].marca, 'estudiado'); assert.equal(costs.length, 2);
}));
test('fallos: cada uno con su causa, y el gasto cuenta aunque la nota falle', () => withFake(async (c, s, costs) => {
  for (const [mode, want] of [['401', 'clave'], ['402', 'saldo'], ['429', 'limite'], ['529', 'servicio'], ['rechazo', 'rechazo'], ['corte', 'corte'], ['basura', 'formato']]) { s.mode = mode; assert.equal(await code(c.quick(web)), want, mode); }
  assert.equal(costs.length, 3);
  s.mode = 'nada'; assert.equal(await c.quick(web), null);
}));
test('fallos: sin red y cancelación', async () => {
  const c = new Claude({ apiKey: 'x', baseURL: 'http://127.0.0.1:9', onCost() {} }); c.client.maxRetries = 0;
  assert.equal(await code(c.quick(web)), 'red');
  await withFake(async (d) => { const a = new AbortController(); a.abort(); assert.equal(await code(d.quick(web, a.signal)), 'cancelada'); });
});
test('rápida: con contenido de verdad la nota sale aunque Claude dude', () => withFake(async (c, s) => {
  s.mode = 'nada';
  const n = await c.quick({ ...web, segura: true }); assert.equal(n?.titulo, 'Efecto Mpemba');
  assert.match(s.requests[0].messages[0].content.at(-1).text, /interes es «si»/);
  assert.equal(await c.quick(web), null);
}));
