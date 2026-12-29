// Decide cuándo merece la pena mirar: solo si te detienes, y una vez por cada cosa.
export const DWELL = { web: 1800, app: 7000 };
const APP_PAUSE = 10 * 60_000;
const AWAY = 90_000;

export class Attention {
  constructor() { this.key = null; this.since = 0; this.done = new Map(); this.lastApp = new Map(); }
  // ctx: { key, kind:'web'|'app', app, allowed, idle }
  step(ctx, now) {
    if (!ctx || !ctx.allowed || !ctx.key) { this.key = null; return 'callar'; }
    if (ctx.key !== this.key) { this.key = ctx.key; this.since = now; }
    if (this.done.has(ctx.key)) return 'mostrar';
    if (now - this.since < DWELL[ctx.kind]) return 'esperar';
    if (ctx.idle > AWAY) return 'esperar';
    if (ctx.kind === 'app' && now - (this.lastApp.get(ctx.app) ?? -Infinity) < APP_PAUSE) return 'esperar';
    return 'analizar';
  }
  // spent: si llegó a consultarse a Claude. Una ventana ilegible no frena al resto del programa.
  mark(ctx, now, spent = true) {
    this.done.set(ctx.key, now);
    if (ctx.kind === 'app' && spent) this.lastApp.set(ctx.app, now);
    if (this.done.size > 400) this.done.delete(this.done.keys().next().value);
  }
  forget(key) { this.done.delete(key); }
}
