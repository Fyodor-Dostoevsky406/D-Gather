// Coordina: qué hay delante, si puede leerse, cuándo analizar y qué mostrar.
import { createHash } from 'node:crypto';
import { Attention } from '../core/attention.js';
import { appVerdict, cleanUrl, urlVerdict, BROWSERS } from '../core/privacy.js';
import { contextKey, matchPage, nearest, pageText } from '../core/context.js';

const QUIET_APPS = new Set(['explorer', 'd-gather', 'margen', 'electron', 'applicationframehost', 'systemsettings', 'taskmgr', 'snippingtool', 'screenclippinghost', 'textinputhost', 'spotify', 'steam', 'steamwebhelper']);
const MESSAGES = {
  clave: ['Falta una clave válida', 'Claude no aceptó la clave. Revísala en Ajustes.', true],
  saldo: ['Sin saldo en Claude', 'Tu cuenta de Claude Console no tiene saldo disponible. Añade crédito y vuelve a intentarlo.', true],
  permiso: ['Cuenta sin permiso', 'Tu cuenta de Claude Console no permite esta petición.', true],
  tope: ['Tope del mes alcanzado', 'D-Gather no gastará más hasta el mes que viene. Puedes subir el tope en Ajustes.', true],
  limite: ['Demasiadas peticiones seguidas', 'Claude pide una pausa. Vuelve a probar en un minuto.', false],
  red: ['Sin conexión', 'No pude hablar con Claude. Comprueba internet y vuelve a probar.', false],
  servicio: ['Claude no responde', 'El servicio tiene problemas ahora mismo. Vuelve a probar en unos minutos.', false],
  rechazo: ['Claude prefirió no comentar esto', 'No ha querido analizar este contenido.', false],
  nada: ['Nada que añadir aquí', 'No encontré nada que mereciera una nota.', false],
  privada: ['Esto no lo leo', 'Está en tu lista de exclusiones o parece privado.', false],
  extension: ['Falta la extensión del navegador', 'Sin ella no puedo leer páginas web. Se instala una vez, desde Ajustes.', true],
  esperando: ['Aún no me llegó esta página', 'Recárgala una vez y vuelve a probar.', false],
  dormida: ['El navegador no me habla', 'Comprueba que la extensión D-Gather está activada y recarga la página. Las páginas internas del navegador no se pueden leer.', false],
};
const SPECIAL = new Set(['reddit', 'reddit-visible', 'reddit-lista', 'hn', 'youtube']);
const BLOCKING = new Set(['clave', 'saldo', 'permiso', 'tope']);

export class Director {
  // d: { overlay, sense, claude(), store, trail, ledger, saveTrail(), now() }
  constructor(d) {
    Object.assign(this, d);
    this.attention = new Attention();
    this.pages = new Map(); this.notes = new Map(); this.sources = new Map(); this.running = new Map();
    this.closed = new Set(); this.told = new Set();
    this.ctx = null; this.view = null; this.quietUntil = 0; this.win = null;
    this.heard = this.now(); this.awaiting = null; this.report = {};
  }

  // ---- extensión
  onView({ url, title, visible, column }) {
    this.heard = this.now();
    if (!this.store.settings.extensionSeen) { this.store.set({ extensionSeen: this.now() }); this.changed?.(); }
    const s = this.store.settings;
    const may = s.consent && !s.paused && urlVerdict(url, s.sites).ok;
    if (visible) this.barred = !may && s.consent && !s.paused ? { title, visible: true, at: this.now() } : null;
    if (!may) { this.pages.delete(url); return { leer: false, luego: !s.consent || s.paused }; }
    const page = this.pages.get(url);
    if (page) Object.assign(page, { title, visible: Boolean(visible), column: column || page.column, at: visible ? this.now() : page.at });
    // Leída a medio cargar: se vuelve a leer unas pocas veces por si ya tiene contenido.
    const thin = page && !SPECIAL.has(page.via) && !page.comments?.length && String(page.text || '').length < 600 && page.reads < 4 && this.now() - page.readAt > 12_000;
    return { leer: Boolean(visible) && (!page || Boolean(thin)) };
  }
  onPage(p) {
    if (!urlVerdict(p.url, this.store.settings.sites).ok || !this.store.settings.consent) return {};
    const old = this.pages.get(p.url), key = 'web:' + cleanUrl(p.url);
    if (old && !this.notes.has(key) && String(p.text || '').length > String(old.text || '').length + 100) this.attention.forget(key);
    this.pages.set(p.url, { ...p, reads: (old?.reads || 0) + 1, readAt: this.now(), comments: Array.isArray(p.comments) ? p.comments.slice(0, 2000) : [], visible: true, at: this.now() });
    this.log?.('página recibida', p.via || '?', `texto ${String(p.text || '').length}`, `comentarios ${Array.isArray(p.comments) ? p.comments.length : 0} de ${p.totalComments || 0}`);
    this.report.pagina = { at: this.now(), via: p.via || '', comentarios: this.pages.get(p.url).comments.length, total: p.totalComments || 0 }; this.changed?.();
    if (this.pages.size > 60) this.pages.delete(this.pages.keys().next().value);
    return {};
  }

  // ---- ventana activa
  context(win) {
    const s = this.store.settings;
    if (win.full) return { kind: 'nada', reason: 'completa' };
    if (win.desktop) return { kind: 'escritorio', key: 'escritorio', allowed: true };
    const proc = win.proc.toLowerCase();
    if (BROWSERS.has(proc)) {
      const page = matchPage(win.title, [...this.pages.values()], this.now());
      if (!page && this.barred && matchPage(win.title, [this.barred], this.now())) return { kind: 'nada', reason: 'privada' };
      if (!page) return { kind: 'nada', reason: !s.extensionSeen ? 'extension' : this.now() - this.heard > 45_000 ? 'dormida' : 'esperando' };
      if (!urlVerdict(page.url, s.sites).ok) return { kind: 'nada', reason: 'privada' };
      return { kind: 'web', key: contextKey(win, page), page, allowed: true, title: page.heading || page.title };
    }
    if (!appVerdict(win, s.apps).ok) return { kind: 'nada', reason: 'privada' };
    if (QUIET_APPS.has(proc) || win.rect[2] < 500 || win.rect[3] < 350) return { kind: 'nada', reason: 'nada' };
    return { kind: 'app', key: contextKey(win), app: win.proc, title: win.title, hwnd: win.hwnd, allowed: true };
  }

  onWindow(win) {
    if (win.shell) return;
    if (win.pid === this.ownPid) { // el panel propio: no se lee a sí mismo
      if (this.ctx?.kind !== 'propia') { this.ctx = { kind: 'propia', key: 'propia' }; this.view = null; this.overlay.hide(); }
      return;
    }
    // Los avisos y menús del navegador son ventanas pequeñas aparte: no cambian lo que estás leyendo.
    if (BROWSERS.has(win.proc.toLowerCase()) && (win.rect[2] < 480 || win.rect[3] < 320)) return;
    this.win = win;
    const s = this.store.settings;
    const ctx = !s.consent || s.paused ? { kind: 'nada', reason: 'pausa' } : this.context(win);
    const before = this.ctx?.key;
    this.ctx = ctx; ctx.idle = win.idle;
    if (ctx.reason !== this.lastReason && ['esperando', 'dormida'].includes(ctx.reason)) this.log?.('ventana del navegador sin página reconocida', ctx.reason, `páginas en memoria ${this.pages.size},`, nearest(win.title, this.pages.values()));
    this.lastReason = ctx.reason;
    const where = `${win.hwnd}|${win.title}`, moved = where !== this.where;
    this.where = where;
    if (ctx.key !== before || (moved && this.view?.key === 'aviso')) { this.view = null; this.overlay.hide(); }
    this.overlay.setScene({ win, column: ctx.page?.column, desktop: ctx.kind === 'escritorio' });
    if (this.awaiting) {
      if (ctx.kind === 'web') { this.awaiting = null; return this.lookNow(); }
      if (moved || ctx.kind !== 'nada') { this.awaiting = null; this.overlay.hide(); }
      else if (this.now() > this.awaiting) { this.awaiting = null; this.say(ctx.reason); }
    }
    if (ctx.kind === 'nada') return;
    if (ctx.kind === 'escritorio') return this.showDesktop();
    if (this.closed.has(ctx.key) || this.view) return;
    const step = this.attention.step(ctx, this.now());
    if (step === 'mostrar') { const n = this.notes.get(ctx.key); if (n) this.show(ctx.key, n); }
    else if (step === 'analizar' && this.now() >= this.quietUntil && !this.running.has(ctx.key)) this.analyze(ctx, false);
  }

  showDesktop() {
    if (this.view || this.closed.has('escritorio')) return;
    const loose = this.trail.loose();
    if (!loose) return;
    this.view = { key: 'escritorio' };
    this.overlay.show({ clase: 'escritorio', de: loose.de, id: loose.id, hilo: loose.hilo });
  }

  // ---- análisis
  async source(ctx, asked) {
    if (ctx.kind === 'web') {
      const r = pageText(ctx.page);
      const page = ctx.page, body = String(page.text || '').trim().length, n = page.comments.length;
      if (body < 40 && !n && !SPECIAL.has(page.via)) { this.log?.('página casi sin texto', page.via || '?', body); return null; }
      return { kind: 'web', segura: asked || SPECIAL.has(page.via) || body >= 600 || n >= 3, title: ctx.title, text: r.text, read: r.read, total: r.total, url: ctx.page.url };
    }
    const seen = await this.sense.readText(ctx.hwnd);
    if (seen.blocked) return null;
    const image = await this.sense.shot(ctx.hwnd);
    // Pudo cambiar la ventana o aparecer una contraseña mientras se leía.
    if (this.ctx?.key !== ctx.key || this.win?.secret || !image) return null;
    return { kind: 'app', segura: asked, app: ctx.app, title: ctx.title, text: seen.text.slice(0, 8000), image };
  }

  async analyze(ctx, asked) {
    if (this.running.has(ctx.key)) return;
    this.running.set(ctx.key, true);
    try {
      if (!this.afford('rapida', asked)) return;
      const source = await this.source(ctx, asked);
      if (!source) { this.attention.mark(ctx, this.now(), false); if (asked) this.say(ctx.kind === 'web' ? 'nada' : 'privada'); return; }
      this.log?.('consulta rápida', ctx.kind);
      const note = await this.claude().quick(source);
      this.log?.(note ? 'nota lista' : 'Claude no vio nada que anotar');
      if (!note) { this.report.vacia = { at: this.now() }; this.changed?.(); }
      this.attention.mark(ctx, this.now());
      if (!note) { if (asked) this.say('nada'); return; }
      this.keep(ctx.key, { note, source, from: null });
      if (this.ctx?.key === ctx.key && !this.view) this.show(ctx.key, this.notes.get(ctx.key));
    } catch (e) { this.fail(e, ctx, asked); } finally { this.running.delete(ctx.key); }
  }

  keep(key, entry) {
    const id = createHash('sha256').update(key).digest('hex').slice(0, 16);
    this.notes.set(key, { ...entry, id, at: this.now() });
    if (this.notes.size > 200) this.notes.delete(this.notes.keys().next().value);
    this.report.nota = { at: this.now() }; this.changed?.();
    this.trail.add({ id, note: entry.note, from: entry.from, source: entry.source.kind === 'web' ? { url: entry.source.url, title: entry.source.title } : entry.source.kind === 'app' ? { app: entry.source.app } : null, now: this.now() });
    this.saveTrail();
  }

  show(key, entry, open = false) {
    this.view = { key };
    const { source } = entry;
    const meta = source.total > 0 ? `${source.read} de ${source.total} comentarios leídos` : '';
    this.overlay.show({ clase: 'nota', note: entry.note, meta, volver: Boolean(entry.back) }, { open });
  }

  afford(kind, asked) {
    if (this.ledger.canSpend(kind, this.store.settings.cap, this.now())) return true;
    this.say('tope', !asked);
    return false;
  }

  say(code, once = false) {
    if (once) { if (this.told.has(code)) return; this.told.add(code); }
    const [titulo, texto, ajustes] = MESSAGES[code] || ['No salió bien', 'Claude devolvió algo que no pude usar. Vuelve a probar.', false];
    this.view = { key: 'aviso' };
    this.overlay.show({ clase: 'aviso', titulo, texto, ajustes });
  }

  fail(e, ctx, asked) {
    const code = e.code || 'interno';
    if (code === 'cancelada') return;
    this.log?.('fallo', code, e.detail || e.message);
    this.report.fallo = { at: this.now(), code, detail: String(e.detail || '').slice(0, 300) }; this.changed?.();
    if (BLOCKING.has(code)) { this.quietUntil = this.now() + 30 * 60_000; return this.say(code, !asked); }
    const passing = ['red', 'servicio', 'limite'].includes(code);
    if (passing) this.quietUntil = this.now() + 60_000;
    else if (ctx) this.attention.mark(ctx, this.now());
    if (asked) this.say(code);
    else if (!passing && code !== 'rechazo') this.say(code, true);
  }

  // ---- lo que pide la persona
  lookNow() {
    const s = this.store.settings;
    if (!s.consent) return this.openPanel('ajustes');
    if (this.view && this.overlay.visible) return this.close();
    const ctx = this.ctx;
    if (s.paused || !this.win || ctx?.kind === 'propia') return;
    this.quietUntil = 0;
    if (ctx.kind === 'escritorio') { this.closed.delete('escritorio'); return this.showDesktop(); }
    if (this.awaiting) { this.awaiting = null; return this.overlay.hide(); }
    if (ctx.reason === 'esperando' || ctx.reason === 'dormida') { // puede estar a punto de llegar
      this.awaiting = this.now() + 17_000; this.view = null;
      return this.overlay.show({ clase: 'leyendo', texto: 'Esperando a la página…' });
    }
    if (ctx.kind === 'nada') return ctx.reason === 'completa' ? undefined : this.say(ctx.reason);
    this.closed.delete(ctx.key);
    const saved = this.notes.get(ctx.key);
    // En un programa el título no cambia aunque sí lo que haces: pedirlo de nuevo vuelve a mirar.
    if (saved && (ctx.kind === 'web' || this.now() - saved.at < 60_000)) return this.show(ctx.key, saved);
    this.view = null;
    this.overlay.show({ clase: 'leyendo', texto: 'Leyendo…' });
    this.analyze(ctx, true);
  }

  close() {
    this.awaiting = null;
    if (this.view && this.view.key !== 'aviso' && this.ctx?.key) this.closed.add(this.ctx.key);
    this.view = this.view ? { key: 'cerrada' } : null;
    this.overlay.hide();
  }

  async deepen() {
    const key = this.view?.key, entry = this.notes.get(key);
    if (!entry || entry.note.nivel === 'fondo' || this.running.has('fondo:' + key)) return;
    if (!this.afford('fondo', true)) return;
    this.running.set('fondo:' + key, true);
    this.overlay.stage('Pensando a fondo…');
    try {
      const note = await this.claude().deep(entry.source, undefined, (st) => this.view?.key === key && this.overlay.stage(st === 'buscando' ? 'Buscando fuentes…' : 'Escribiendo…'));
      if (!note) throw Object.assign(new Error(), { code: 'formato' });
      this.keep(key, { ...entry, note });
      if (this.view?.key === key) this.show(key, this.notes.get(key), true);
    } catch (e) { this.view?.key === key ? this.fail(e, null, true) : console.error('fondo:', e.code); } finally { this.running.delete('fondo:' + key); }
  }

  async pull({ titulo, from }) {
    const here = this.view?.key;
    const parent = from ? this.trail.items.find((i) => i.id === from) : this.trail.items.find((i) => i.id === this.notes.get(here)?.id);
    const thread = parent?.hilos.find((h) => h.titulo === titulo);
    if (!thread || this.running.has('hilo')) return;
    const key = `hilo:${parent.id}:${titulo}`;
    const saved = this.notes.get(key);
    if (saved) return this.show(key, saved);
    if (!this.afford('rapida', true)) return;
    this.running.set('hilo', true);
    if (this.view) this.overlay.stage('Tirando del hilo…');
    else this.overlay.show({ clase: 'leyendo', texto: 'Tirando del hilo…' });
    const at = this.ctx?.key;
    try {
      const source = { kind: 'hilo', thread, from: parent.titulo };
      const note = await this.claude().quick(source);
      if (!note) throw Object.assign(new Error(), { code: 'nada' });
      this.keep(key, { note, source, from: { id: parent.id, hilo: titulo }, back: here });
      if (this.ctx?.key === at && this.view?.key === here) this.show(key, this.notes.get(key));
    } catch (e) { if (this.ctx?.key === at) this.fail(e, null, true); } finally { this.running.delete('hilo'); }
  }

  back() {
    const to = this.notes.get(this.view?.key)?.back;
    const entry = this.notes.get(to);
    if (entry) return this.show(to, entry, entry.note.nivel === 'fondo');
    this.view = null; this.overlay.hide();
  }

  // Tras cambiar ajustes se olvida lo que ya no debe estar en memoria.
  settingsChanged() {
    this.awaiting = null;
    const s = this.store.settings;
    for (const [url] of this.pages) if (!s.consent || s.paused || !urlVerdict(url, s.sites).ok) this.pages.delete(url);
    this.quietUntil = 0; this.told.clear();
    if (!s.consent || s.paused) { this.view = null; this.overlay.hide(); }
  }
}
