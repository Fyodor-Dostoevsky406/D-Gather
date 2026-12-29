// La ventana transparente: mide la nota, busca el hueco, elige la tinta y se aparta si estorba.
import { BrowserWindow, screen } from 'electron';
import path from 'node:path';
import { busyMap, pickSpot, statsUnder, FREE } from '../core/placement.js';
import { inkFor } from '../core/ink.js';

const WIDE = 348, OPEN = 420, LINE = 300;
export function createOverlay({ dir, sense, inCaptures }) {
  const win = new BrowserWindow({
    width: WIDE, height: 200, show: false, frame: false, transparent: true, resizable: false, movable: false, minimizable: false,
    maximizable: false, focusable: false, skipTaskbar: true, hasShadow: false, alwaysOnTop: true, title: 'Margen · nota',
    webPreferences: { preload: path.join(dir, 'preload.cjs'), sandbox: true, contextIsolation: true, backgroundThrottling: false },
  });
  win.setAlwaysOnTop(true, 'floating');
  win.setIgnoreMouseEvents(true, { forward: true });
  win.setContentProtection(!inCaptures());
  const ready = win.loadFile(path.join(dir, 'overlay.html'));
  let scene = {}, turn = 0, visible = false, spot = null, open = false, bad = 0, payload = null, mouse = false, solid = 0;

  const setMouse = (on) => { if (on === mouse) return; mouse = on; win.setIgnoreMouseEvents(!on, { forward: true }); };
  const dip = (r) => screen.screenToDipRect(null, { x: r[0], y: r[1], width: r[2], height: r[3] });
  const box = (r) => ({ x: r.x, y: r.y, w: r.width, h: r.height });

  function place() {
    const at = scene.win?.rect && !scene.desktop ? screen.getDisplayMatching(dip(scene.win.rect)) : screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    const full = box(at.bounds), area = box(at.workArea), avoid = [];
    if (scene.desktop) avoid.push({ x: area.x + area.w * 0.2, y: area.y, w: area.w * 0.6, h: area.h });
    const c = scene.column;
    if (c && scene.win?.rect) {
      const w = dip(scene.win.rect), k = c.scale / at.scaleFactor;
      const left = Number.isFinite(c.offset) ? c.offset : w.x + (w.width - c.inner * k) / 2;
      const col = { x: left + c.left * k, y: area.y, w: (c.right - c.left) * k, h: area.h };
      // Si la página ocupa todo el ancho no hay margen que proteger.
      if (col.w < area.w * 0.8) avoid.push(col);
    }
    return { at, full, area, avoid };
  }
  async function look({ at }) {
    // La nota no debe verse a sí misma como obstáculo cuando se permite en capturas.
    const hideSelf = visible && inCaptures();
    if (hideSelf) { win.setContentProtection(true); await new Promise((r) => setTimeout(r, 60)); }
    const img = await sense.thumb(screen.dipToScreenRect(null, at.bounds));
    if (hideSelf) win.setContentProtection(!inCaptures());
    return img && busyMap(img);
  }

  async function show(data, opts = {}) {
    const mine = ++turn;
    await ready;
    payload = data; open = Boolean(opts.open); bad = 0;
    const heights = await ask('medir', { ...data, abierta: open });
    if (mine !== turn) return;
    const p = place(), map = await look(p);
    if (mine !== turn || !map) return;
    const sizes = open ? [{ w: OPEN, h: Math.min(heights.abierta, p.area.h - 40), v: 'abierta' }]
      : Object.entries(heights).filter(([v]) => v !== 'abierta').map(([v, h]) => ({ w: v === 'linea' ? LINE : WIDE, h, v })).filter((s) => s.h <= p.area.h - 40);
    const found = pickSpot({ map, screen: p.full, area: p.area, sizes, avoid: p.avoid });
    if (!found) return;
    paint(map, p, found, sizes[found.size].v);
  }

  const veil = (ink) => { if (ink.alpha < solid) ink.css = ink.css.replace(/[\d.]+\)$/, `${solid})`); };
  function paint(map, p, found, variant) {
    spot = { ...found, variant };
    const ink = inkFor(statsUnder(map, p.full, found));
    // Abierta, o sin hueco libre: velo casi opaco para que no se mezcle con el texto de debajo.
    solid = open ? 0.975 : found.free ? 0 : 0.94;
    veil(ink);
    win.setBounds({ x: Math.round(found.x), y: Math.round(found.y), width: Math.round(found.w), height: Math.round(found.h) });
    win.webContents.send('mostrar', { ...payload, variante: variant, tono: ink.tone, tinta: ink.ink, velo: ink.css, abierta: open });
    setMouse(open);
    if (!win.isVisible()) win.showInactive();
    visible = true;
  }

  // Si aparece contenido debajo, cambia la tinta o se muda.
  async function recheck() {
    if (!visible || open || mouse || inCaptures()) return;
    const mine = turn, p = place(), map = await look(p);
    if (mine !== turn || !visible || !map || !spot) return;
    const now = pickSpot({ map, screen: p.full, area: { x: spot.x - 20, y: spot.y - 20, w: spot.w + 40, h: spot.h + 40 }, sizes: [spot], avoid: p.avoid });
    if (now && (now.busy > FREE * 1.6 || now.hit > 0)) { if (++bad >= 2) return show(payload); return; }
    bad = 0;
    const ink = inkFor(statsUnder(map, p.full, spot)); veil(ink);
    win.webContents.send('tinta', { tono: ink.tone, tinta: ink.ink, velo: ink.css });
  }
  const timer = setInterval(() => recheck().catch(() => {}), 2500);

  const waiting = new Map(); let seq = 0;
  function ask(name, data) { return new Promise((ok) => { const id = ++seq; waiting.set(id, ok); win.webContents.send(name, { id, data }); }); }

  return {
    win,
    get visible() { return visible; },
    show: (data, opts) => { show(data, opts).catch((e) => console.error('ventana', e)); },
    expand: () => payload && show(payload, { open: true }),
    stage: (text) => win.webContents.send('etapa', text),
    hide() { turn++; spot = null; if (!visible) return; visible = false; setMouse(false); win.webContents.send('ocultar'); const t = turn; setTimeout(() => { if (t === turn && !visible) win.hide(); }, 170); },
    setScene: (s) => { scene = s; },
    onMeasured: ({ id, heights }) => { waiting.get(id)?.(heights); waiting.delete(id); },
    onMouse: (over) => { if (!open) setMouse(Boolean(over)); },
    refreshCapture: () => win.setContentProtection(!inCaptures()),
    destroy: () => { clearInterval(timer); win.destroy(); },
  };
}
