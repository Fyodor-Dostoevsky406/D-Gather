import test from 'node:test';
import assert from 'node:assert/strict';
import { Director } from '../src/main/director.js';
import { Trail } from '../src/core/trail.js';
import { Ledger } from '../src/core/budget.js';
import { DEFAULTS } from '../src/main/store.js';
import { cleanQuick, cleanDeep } from '../src/core/notes.js';
import { quickReply, deepReply } from './fake-claude.js';

function rig(over = {}) {
  let t = 1e12; const calls = [], shown = [];
  const settings = { ...DEFAULTS, consent: true, extensionSeen: 1, ...over };
  const ai = {
    quick: async (s) => { calls.push(['quick', s]); return cleanQuick(quickReply); },
    deep: async (s) => { calls.push(['deep', s]); return cleanDeep(deepReply, new Set(['https://www.nature.com/articles/srep37665'])); },
  };
  const overlay = { visible: false, show(d, o) { this.visible = true; shown.push({ ...d, ...o }); }, hide() { this.visible = false; }, setScene() {}, stage() {}, expand() {} };
  const d = new Director({
    overlay, claude: () => ai, trail: new Trail(), ledger: new Ledger(), saveTrail() {}, now: () => t, ownPid: 1, openPanel: (x) => calls.push(['panel', x]),
    sense: { readText: async () => ({ text: 'capas', blocked: false }), shot: async () => 'AAAA' },
    store: { settings, set(p) { Object.assign(settings, p); return settings; } },
  });
  const base = { hwnd: 5, pid: 9, rect: [0, 0, 1920, 1032], full: false, desktop: false, shell: false, secret: false, idle: 0 };
  const web = (title) => ({ ...base, proc: 'chrome', title: title + ' - Google Chrome' });
  const app = (proc, title = 'x', more = {}) => ({ ...base, proc, title, ...more });
  const page = (url, title, text = 'palabra '.repeat(100)) => { d.onView({ url, title, visible: true }); d.onPage({ url, title, text, comments: [{ text: 'c', score: 1 }], totalComments: 9 }); };
  const stay = async (win, ms = 9000) => { for (let i = 0; i <= ms; i += 500) { d.onWindow(win); t += 500; await new Promise((r) => setImmediate(r)); } };
  return { d, ai, calls, shown, overlay, settings, web, app, page, stay, tick: (ms) => (t += ms) };
}

test('muestra la nota de una página al detenerse, una sola vez, y la guarda en el recorrido', async () => {
  const r = rig(); r.page('https://a.com/1', 'Uno'); await r.stay(r.web('Uno'), 20000);
  assert.equal(r.calls.length, 1); assert.equal(r.shown.length, 1); assert.equal(r.shown[0].meta, '1 de 9 comentarios leídos'); assert.equal(r.d.trail.items.length, 1);
});
test('si cambias de ventana durante el análisis, la nota vieja no aparece sobre la nueva', async () => {
  const r = rig(); let free; r.ai.quick = () => new Promise((ok) => (free = () => ok(cleanQuick(quickReply))));
  r.page('https://a.com/1', 'Uno'); await r.stay(r.web('Uno'), 3000); await r.stay(r.app('Discord'), 1000);
  free(); await new Promise((x) => setImmediate(x));
  assert.equal(r.shown.length, 0);
  await r.stay(r.web('Uno'), 500); assert.equal(r.shown.length, 1);
});
test('no lee nada sin permiso, en pausa, a pantalla completa ni en lo excluido', async () => {
  for (const [over, make] of [[{ consent: false }, (r) => r.app('blender')], [{ paused: true }, (r) => r.app('blender')], [{}, (r) => r.app('juego', 'x', { full: true })], [{}, (r) => r.app('Discord')], [{}, (r) => r.app('KeePassXC')], [{}, (r) => r.app('blender', 'x', { secret: true })], [{}, (r) => r.web('Sin extensión')]]) {
    const r = rig(over); await r.stay(make(r)); assert.equal(r.calls.length, 0); assert.equal(r.shown.length, 0);
  }
});
test('la extensión no recibe permiso para leer bancos ni correo, ni sin consentimiento', () => {
  const r = rig();
  for (const url of ['https://www.bancolombia.com/', 'https://mail.google.com/mail', 'https://a.com/login']) assert.equal(r.d.onView({ url, title: 'x', visible: true }).leer, false);
  assert.equal(r.d.onView({ url: 'https://a.com/', title: 'x', visible: true }).leer, true);
  r.settings.consent = false; assert.equal(r.d.onView({ url: 'https://a.com/', title: 'x', visible: true }).leer, false);
  r.d.onPage({ url: 'https://a.com/', title: 'x', text: 'x' }); assert.equal(r.d.pages.size, 0);
});
test('un campo de contraseña que aparece mientras se lee cancela el envío', async () => {
  const r = rig(); r.d.sense.shot = async () => { r.d.win = { ...r.d.win, secret: true }; return 'AAAA'; };
  await r.stay(r.app('blender')); assert.equal(r.calls.length, 0);
});
test('sin conexión no insiste ni molesta; con clave mala avisa una vez', async () => {
  const r = rig(); let n = 0; r.ai.quick = async () => { n++; throw Object.assign(new Error(), { code: 'red' }); };
  r.page('https://a.com/1', 'Uno'); await r.stay(r.web('Uno'), 30000); assert.equal(n, 1); assert.equal(r.shown.length, 0);
  const k = rig(); let m = 0; k.ai.quick = async () => { m++; throw Object.assign(new Error(), { code: 'clave' }); };
  k.page('https://a.com/1', 'Uno'); k.page('https://a.com/2', 'Dos'); await k.stay(k.web('Uno'), 9000); await k.stay(k.web('Dos'), 9000);
  assert.equal(m, 1); assert.equal(k.shown.length, 1); assert.equal(k.shown[0].clase, 'aviso');
});
test('el tope de gasto frena antes de pedir nada', async () => {
  const r = rig({ cap: 0 }); r.page('https://a.com/1', 'Uno'); await r.stay(r.web('Uno')); assert.equal(r.calls.length, 0); assert.equal(r.shown[0].titulo, 'Tope del mes alcanzado');
});
test('cerrar una nota la mantiene cerrada hasta que la pides', async () => {
  const r = rig(); r.page('https://a.com/1', 'Uno'); await r.stay(r.web('Uno')); r.d.close();
  await r.stay(r.app('Discord'), 1000); await r.stay(r.web('Uno')); assert.equal(r.shown.length, 1);
  r.d.lookNow(); assert.equal(r.shown.length, 2);
});
test('profundizar, tirar del hilo y volver', async () => {
  const r = rig(); r.page('https://a.com/1', 'Uno'); await r.stay(r.web('Uno'), 3000);
  await r.d.deepen(); assert.equal(r.shown.at(-1).note.nivel, 'fondo'); assert.equal(r.shown.at(-1).open, true);
  await r.d.pull({ titulo: 'Convección' }); assert.equal(r.calls.at(-1)[1].kind, 'hilo'); assert.equal(r.shown.at(-1).volver, true);
  assert.equal(r.d.trail.items.at(-1).from.hilo, 'Convección');
  r.d.back(); assert.equal(r.shown.at(-1).note.nivel, 'fondo');
});
test('en el escritorio recuerda el hilo pendiente y deja tirar de él', async () => {
  const r = rig(); const desk = r.app('explorer', 'Program Manager', { desktop: true });
  await r.stay(desk, 1000); assert.equal(r.shown.length, 0);
  r.page('https://a.com/1', 'Uno'); await r.stay(r.web('Uno'), 3000); await r.stay(desk, 1000);
  assert.equal(r.shown.at(-1).clase, 'escritorio');
  await r.d.pull({ titulo: r.shown.at(-1).hilo.titulo, from: r.shown.at(-1).id }); assert.equal(r.shown.at(-1).clase, 'nota');
});
test('una ventana ilegible no frena a otras del mismo programa, y pedir de nuevo vuelve a mirar', async () => {
  const r = rig(); r.d.sense.readText = async () => ({ text: '', blocked: true });
  await r.stay(r.app('blender', 'acceso')); assert.equal(r.calls.length, 0);
  r.d.sense.readText = async () => ({ text: 'capas', blocked: false });
  await r.stay(r.app('blender', 'escena')); assert.equal(r.calls.length, 1); assert.equal(r.calls[0][1].kind, 'app');
  r.d.close(); r.d.lookNow(); assert.equal(r.calls.length, 1); r.d.close();
  r.tick(120000); r.d.lookNow(); await new Promise((x) => setTimeout(x, 5)); assert.equal(r.calls.length, 2); assert.equal(r.shown.at(-1).clase, 'nota');
});
test('reconoce la página en Edge en español, con varias pestañas y perfil', async () => {
  const t = '¿Cómo logran estos dos países seguir siendo de los más irrelevantes del mundo, a pesar de ser tan ricos y desarrollados? : r/howislivingthere';
  for (const fin of [' y 7 páginas más - Personal: Microsoft\u200b Edge', ' y 1 página más - Personal: Microsoft\u200b Edge', ' - Personal: Microsoft\u200b Edge', ' - Trabajo - Microsoft\u200b Edge', ' and 6 more pages - Personal - Microsoft\u200b Edge', ' - Google Chrome', '']) {
    const r = rig(); r.page('https://www.reddit.com/r/howislivingthere/comments/1/x/', t);
    await r.stay({ ...r.app('msedge', t + fin) }, 3000);
    assert.equal(r.shown.length, 1, fin); assert.equal(r.shown[0].clase, 'nota');
  }
});
test('no confunde una página con otra de título parecido', async () => {
  const r = rig(); r.page('https://a.com/1', 'Reddit'); r.page('https://a.com/2', 'Tema');
  for (const w of ['Reddit - Un hilo distinto - Personal: Microsoft\u200b Edge', 'Tema 2 de química - Personal: Microsoft\u200b Edge', 'Temario - Google Chrome']) { await r.stay(r.app('msedge', w), 3000); assert.equal(r.shown.length, 0, w); }
});
test('un fallo que no es pasajero se avisa una vez, aunque nadie lo pida', async () => {
  const r = rig(); r.ai.quick = async () => { throw Object.assign(new Error(), { code: 'peticion' }); };
  r.page('https://a.com/1', 'Uno'); r.page('https://a.com/2', 'Dos'); await r.stay(r.web('Uno')); await r.stay(r.web('Dos'));
  assert.equal(r.shown.length, 1); assert.equal(r.shown[0].clase, 'aviso');
});
test('un aviso desaparece al cambiar de ventana', async () => {
  const r = rig(); await r.stay({ ...r.app('msedge', 'Página que no llegó - Personal: Microsoft\u200b Edge') }, 500);
  r.d.lookNow(); assert.equal(r.shown.at(-1).titulo, 'Aún no me llegó esta página'); await r.stay({ ...r.app('msedge', 'Página que no llegó - Personal: Microsoft\u200b Edge') }, 1000); assert.equal(r.overlay.visible, true);
  await r.stay({ ...r.app('Discord'), hwnd: 77 }, 500); assert.equal(r.overlay.visible, false);
});
