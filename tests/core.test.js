import test from 'node:test';
import assert from 'node:assert/strict';
import { urlVerdict, appVerdict, cleanUrl, siteMatches } from '../src/core/privacy.js';
import { costOf, Ledger } from '../src/core/budget.js';
import { inkFor, contrast, INKS } from '../src/core/ink.js';
import { busyMap, pickSpot, statsUnder } from '../src/core/placement.js';
import { cleanQuick, cleanDeep } from '../src/core/notes.js';
import { Attention, DWELL } from '../src/core/attention.js';
import { matchPage, contextKey, pageText } from '../src/core/context.js';
import { Trail } from '../src/core/trail.js';

test('privacidad: bancos, chats, accesos y red local no se leen', () => {
  for (const u of ['https://www.bancolombia.com/personas', 'https://onlinebanking.example.com/', 'https://bbva.es/', 'https://web.whatsapp.com/',
    'https://www.reddit.com/message/inbox', 'https://ejemplo.com/login', 'https://ejemplo.com/checkout/2', 'http://192.168.1.1/', 'http://localhost:3000/',
    'chrome://settings', 'file:///C:/a.html', 'https://sub.paypal.com/x', 'no es una url'])
    assert.equal(urlVerdict(u).ok, false, u);
});
test('privacidad: páginas normales sí, aunque se parezcan', () => {
  for (const u of ['https://www.reddit.com/r/askscience/comments/abc/x/', 'https://es.wikipedia.org/wiki/Banco', 'https://news.ycombinator.com/item?id=1',
    'https://notdiscord.com/', 'https://www.reddit.com/r/messages/', 'https://ejemplo.com/blog/login-seguro'])
    assert.equal(urlVerdict(u).ok, true, u);
});
test('privacidad: exclusiones del usuario y campos de contraseña', () => {
  assert.equal(urlVerdict('https://intranet.mia.com/a', ['mia.com']).ok, false);
  assert.equal(siteMatches('https://www.x.com/messages/', 'x.com', '/messages/1'), true);
  assert.equal(siteMatches('x.com/messages', 'x.com', '/messagesfan'), false);
  assert.equal(appVerdict({ proc: 'Discord' }).ok, false);
  assert.equal(appVerdict({ proc: 'blender', secret: true }).reason, 'contrasena');
  assert.equal(appVerdict({ proc: 'blender' }).ok, true);
  assert.equal(appVerdict({ proc: 'blender' }, ['Blender.exe']).ok, false);
});
test('la dirección pierde claves y rastreadores', () => {
  assert.equal(cleanUrl('https://u:p@a.com/x?v=1&token=abc&utm_source=z#s'), 'https://a.com/x?v=1');
});

test('coste: coincide con los precios publicados', () => {
  assert.equal(costOf('claude-opus-5-6', { input_tokens: 1e6 }).toFixed(4), '4.0000');
  assert.equal(costOf('claude-haiku-5-5', { input_tokens: 15000, output_tokens: 2000 }).toFixed(4), '0.0025');
  assert.equal(costOf('claude-haiku-5-5', { input_tokens: 200000 }).toFixed(4), '0.1000');
  assert.equal(costOf('claude-opus-5-6', { server_tool_use: { web_search_requests: 3 } }).toFixed(4), '0.0300');
});
test('tope: reserva antes de gastar y se renueva cada mes', () => {
  const l = new Ledger(); const dic = new Date(2026, 11, 28).getTime(), ene = new Date(2027, 0, 2).getTime();
  l.add(24.5, dic);
  assert.equal(l.canSpend('rapida', 25, dic), true);
  assert.equal(l.canSpend('fondo', 25, dic), false);
  assert.equal(l.canSpend('fondo', 25, ene), true);
  assert.equal(new Ledger(JSON.parse(JSON.stringify(l))).spent(dic), 24.5);
});

const solid = (c) => ({ mean: c, dark: c, light: c });
test('tinta: legible sobre negro, blanco, gris, y mezcla extrema', () => {
  for (const s of [solid([10, 20, 15]), solid([255, 255, 255]), solid([128, 128, 128]), solid([90, 140, 100]), { mean: [128, 128, 128], dark: [0, 0, 0], light: [255, 255, 255] }]) {
    const r = inkFor(s);
    assert.ok(r.contrast >= 4.5, JSON.stringify([s, r]));
  }
  assert.equal(inkFor(solid([10, 20, 15])).alpha, 0);
  assert.equal(inkFor(solid([10, 20, 15])).tone, 'clara');
  assert.equal(inkFor(solid([255, 255, 255])).tone, 'oscura');
  assert.ok(contrast(INKS.clara.text, [0, 0, 0]) > 15);
});

function picture(w, h, paint) {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = paint(x, y); data.set([v, v, v, 255], (y * w + x) * 4); }
  return { width: w, height: h, data };
}
const screen = { x: 0, y: 0, w: 1920, h: 1080 }, area = { x: 0, y: 0, w: 1920, h: 1032 };
const noise = (x, y) => ((x * 7 + y * 13) % 5) * 50;
test('hueco: elige el margen libre y no pisa el texto', () => {
  const map = busyMap(picture(480, 270, (x, y) => (x < 360 ? noise(x, y) : 20)));
  const s = pickSpot({ map, screen, area, sizes: [{ w: 340, h: 560 }, { w: 340, h: 120 }] });
  assert.equal(s.free, true); assert.equal(s.size, 0); assert.ok(s.x >= 1440, String(s.x));
});
test('hueco: si a la derecha hay contenido usa la izquierda', () => {
  const map = busyMap(picture(480, 270, (x, y) => (x > 110 ? noise(x, y) : 240)));
  const s = pickSpot({ map, screen, area, sizes: [{ w: 340, h: 560 }] });
  assert.equal(s.free, true); assert.ok(s.x + s.w <= 444);
});
test('hueco: no pisa un menú de textos sueltos si hay sitio limpio más estrecho', () => {
  // Reddit a 1920: menú a la izquierda, publicación en el centro, barra lateral y un margen libre de 283 px a la derecha.
  const text = (x, y, x0, x1) => x * 4 >= x0 && x * 4 < x1 && y * 4 > 130 && (y * 4) % 80 < 14;
  const map = busyMap(picture(480, 270, (x, y) => (text(x, y, 24, 200) || (x * 4 >= 545 && x * 4 < 1617) ? 20 + noise(x, y) : 20)));
  const sizes = [{ w: 348, h: 648 }, { w: 252, h: 799 }, { w: 348, h: 525 }, { w: 252, h: 675 }, { w: 348, h: 153 }];
  const s = pickSpot({ map, screen, area, sizes, avoid: [{ x: 545, y: 0, w: 732, h: 1032 }] });
  assert.equal(s.free, true); assert.equal(s.size, 1); assert.ok(s.x >= 1617 || (s.x >= 200 && s.x + s.w <= 545), String(s.x));
});
test('hueco: respeta zonas vetadas aunque estén vacías', () => {
  const map = busyMap(picture(480, 270, () => 30));
  const s = pickSpot({ map, screen, area, sizes: [{ w: 340, h: 560 }], avoid: [{ x: 600, y: 0, w: 1320, h: 1080 }] });
  assert.ok(s.x + s.w <= 600);
});
test('hueco: sin sitio libre queda la versión de una línea', () => {
  const map = busyMap(picture(480, 270, noise));
  const s = pickSpot({ map, screen, area, sizes: [{ w: 340, h: 560 }, { w: 320, h: 64 }] });
  assert.equal(s.free, false); assert.equal(s.size, 1);
});
test('hueco: nunca se sale de la zona útil', () => {
  const map = busyMap(picture(480, 270, () => 30));
  for (const h of [64, 560, 990]) { const s = pickSpot({ map, screen, area, sizes: [{ w: 340, h }] }); assert.ok(s.y >= 0 && s.y + s.h <= 1032 && s.x + s.w <= 1920); }
  assert.equal(pickSpot({ map, screen, area, sizes: [{ w: 340, h: 2000 }] }), null);
  assert.equal(statsUnder(map, screen, { x: 100, y: 100, w: 300, h: 300 }).mean[0], 30);
});

const raw = (over = {}) => ({ interes: 'si', tipo: 'ciencia', titulo: 'T', esencia: 'E', contexto: null, conceptos: [], comentarios: [], hilos: [], ...over });
test('nota rápida: nunca puede decir «estudiado»', () => {
  const n = cleanQuick(raw({ comentarios: [{ texto: 'a', marca: 'estudiado' }] }));
  assert.equal(n.comentarios[0].marca, 'verificable');
});
test('nota rápida: calla si no hay interés o viene vacía', () => {
  assert.equal(cleanQuick(raw({ interes: 'no' })), null);
  assert.equal(cleanQuick(raw({ esencia: '' })), null);
  assert.equal(cleanQuick(null), null);
});
test('nota a fondo: «estudiado» exige una fuente encontrada de verdad', () => {
  const claim = (url) => ({ texto: 'x', marca: 'estudiado', veredicto: 'en contra', hallazgo: 'h', fuente: { titulo: 'F', url } });
  const n = cleanDeep(raw({ comentarios: [claim('https://www.nature.com/a/'), claim('https://inventada.org/b'), claim('javascript:alert(1)'), { texto: 'y', marca: 'estudiado', veredicto: null, hallazgo: null, fuente: null }] }),
    new Set(['https://nature.com/a']));
  assert.deepEqual(n.comentarios.map((c) => c.marca), ['estudiado', 'verificable', 'verificable', 'verificable']);
  assert.equal(n.comentarios[0].veredicto, 'en contra');
  assert.equal(n.comentarios[1].fuente, null);
});
test('nota: un hilo cercano y uno inesperado, textos acotados', () => {
  const h = (titulo, distancia) => ({ titulo, puente: 'p', distancia });
  const n = cleanQuick(raw({ esencia: 'palabra '.repeat(200), hilos: [h('a', 'cercano'), h('b', 'cercano'), h('c', 'inesperado')] }));
  assert.deepEqual(n.hilos.map((x) => x.titulo), ['a', 'c']);
  assert.ok(n.esencia.length <= 351 && n.esencia.endsWith('…'));
});

test('atención: espera a que te detengas, analiza una vez y recuerda', () => {
  const a = new Attention(); const c = { key: 'web:1', kind: 'web', allowed: true, idle: 0 };
  assert.equal(a.step(c, 0), 'esperar');
  assert.equal(a.step(c, DWELL.web), 'analizar');
  a.mark(c, DWELL.web);
  assert.equal(a.step(c, 9000), 'mostrar');
  assert.equal(a.step({ ...c, key: 'web:2' }, 9100), 'esperar');
  assert.equal(a.step({ ...c, allowed: false }, 9200), 'callar');
});
test('atención: no analiza si te has ido ni insiste con el mismo programa', () => {
  const a = new Attention(); const c = { key: 'app:b|1', kind: 'app', app: 'blender', allowed: true, idle: 0 };
  a.step(c, 0);
  assert.equal(a.step({ ...c, idle: 200000 }, 8000), 'esperar');
  assert.equal(a.step(c, 8000), 'analizar'); a.mark(c, 8000);
  a.step({ ...c, key: 'app:b|2' }, 9000);
  assert.equal(a.step({ ...c, key: 'app:b|2' }, 60000), 'esperar');
  assert.equal(a.step({ ...c, key: 'app:b|2' }, 8000 + 600000), 'analizar');
});

test('contexto: une ventana y página aunque cambie el contador o sea app instalada', () => {
  const now = 1e6, p = { url: 'https://www.reddit.com/r/a/comments/1/', title: '¿El agua caliente se congela antes? : r/askscience', at: now, visible: true };
  assert.equal(matchPage(p.title + ' - Google Chrome', [p], now), p);
  assert.equal(matchPage(`(3) ${p.title} y 4 páginas más - Personal - Microsoft\u200b Edge`, [p], now), p);
  assert.equal(matchPage(`${p.title} - Personal - Microsoft\u200b Edge`, [p], now), p);
  assert.equal(matchPage(`Reddit - ${p.title}`, [p], now), p);
  assert.equal(matchPage('Otra cosa - Google Chrome', [p], now), null);
  assert.equal(matchPage(p.title + ' - Google Chrome', [{ ...p, visible: false }], now), null);
});
test('contexto: la marca de «sin guardar» y los porcentajes no cuentan como cambio', () => {
  assert.equal(contextKey({ proc: 'Blender', title: '* coche.blend - Blender 5.1' }), contextKey({ proc: 'blender', title: 'coche.blend - Blender 5.1' }));
  assert.equal(contextKey({ proc: 'x', title: 'Render 10%' }), contextKey({ proc: 'x', title: 'Render 87 %' }));
});
test('contexto: miles de comentarios caben, por votos, y se sabe cuántos se leyeron', () => {
  const comments = Array.from({ length: 5000 }, (_, i) => ({ text: 'c' + i + ' ' + 'x'.repeat(200), score: i, depth: 0 }));
  const r = pageText({ url: 'https://a.com/', title: 'T', text: 'y'.repeat(90000), comments, totalComments: 7000 });
  assert.ok(r.text.length <= 52000); assert.ok(r.read > 50 && r.read < 5000); assert.equal(r.total, 7000);
  assert.ok(r.text.includes('c4999') && !r.text.includes('c10 '));
});

test('recorrido: propone el último hilo sin tirar, primero el inesperado', () => {
  const t = new Trail(); const note = { titulo: 'Mpemba', esencia: 'e', tipo: 'ciencia', hilos: [{ titulo: 'Convección', distancia: 'cercano' }, { titulo: 'Helados', distancia: 'inesperado' }] };
  t.add({ id: '1', note, now: 1 });
  assert.equal(t.loose().hilo.titulo, 'Helados');
  t.add({ id: '2', note: { ...note, titulo: 'Cristales', hilos: [] }, from: { id: '1', hilo: 'Helados' }, now: 2 });
  assert.equal(t.loose().hilo.titulo, 'Convección');
  t.clear(); assert.equal(t.loose(), null);
});
test('nota: si Claude se alarga, no se pierde el dato ni queda una frase a medias', () => {
  const real = 'Un ranking de fiabilidad para modelos 2027 se basa sobre todo en predicciones y en encuestas a socios, no en datos reales de esos coches. Los usuarios lo discuten: muchos lo ven como poco fiable, y los datos de inspección técnica y de grúas de carretera cuentan otra historia.';
  assert.equal(cleanQuick(raw({ esencia: real })).esencia, real);
  const larga = cleanQuick(raw({ esencia: real + ' ' + 'Sigue otra frase bastante larga que ya no cabe en la nota. '.repeat(4) })).esencia;
  assert.ok(larga.startsWith(real) && larga.endsWith('.') && larga.length <= 350, larga);
});
