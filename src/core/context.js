import { cleanUrl } from './privacy.js';

// Lo que añade el navegador tras el título de la página, ya en minúsculas. Edge pone el número de pestañas y el perfil:
// «Título y 7 páginas más - Personal: Microsoft Edge».
const TABS = '(?: (?:y|and|et|und|e|en) [^-—]*?\\d+[^-—]*?(?:p[áa]ginas?|pages?|seiten?|pagin[ae])[^-—]*?)?';
const TAIL = new RegExp(`^${TABS} [-—] (?:google chrome|chromium|brave|opera|vivaldi|mozilla firefox|(?:[^-—]+(?: - |: ))?microsoft edge)(?: [-—(].*)?$`);
const flat = (s) => String(s || '').normalize('NFKC').replace(/[\u200b-\u200f\u202a-\u202e]/g, '').replace(/^\(\d+\+?\)\s*/, '').replace(/\s+/g, ' ').trim().toLowerCase();
// Un formato que no conozco: separador y nombre del navegador, con un número de pestañas delante o sin él.
const LOOSE = /^(?: [^-—]{0,40}\d+[^-—]{0,40})? [-—] .{0,60}(?:edge|chrome|chromium|brave|opera|vivaldi|firefox)/;
export const FRESH = 6 * 3600_000;
const HEARD = 40_000; // la pestaña visible da señales cada 15 s

// Une la ventana activa con la página que envió la extensión.
export function matchPage(windowTitle, pages, now) {
  const title = flat(windowTitle);
  if (!title) return null;
  const live = pages.filter((p) => now - p.at < FRESH && p.visible && flat(p.title)).sort((a, b) => b.at - a.at);
  const exact = live.find((p) => { const t = flat(p.title); return title === t || (title.startsWith(t) && TAIL.test(title.slice(t.length))); });
  if (exact) return exact;
  const near = live.filter((p) => { const t = flat(p.title); return t.length > 12 && now - p.at < HEARD && title.startsWith(t) && LOOSE.test(title.slice(t.length)); })
    .sort((a, b) => flat(b.title).length - flat(a.title).length)[0];
  if (near) return near;
  // Las aplicaciones web instaladas anteponen su nombre: «Reddit - título».
  return live.find((p) => flat(p.title).length > 12 && title.endsWith(flat(p.title))) || null;
}

// Para el registro de fallos: cuánto se parecen los títulos, sin guardar ninguno.
export function nearest(windowTitle, pages) {
  const w = flat(windowTitle); let best = null;
  for (const p of pages) { const t = flat(p.title); let n = 0; while (n < t.length && t[n] === w[n]) n++; if (!best || n > best.n) best = { n, of: t.length, visible: Boolean(p.visible) }; }
  return best ? `coinciden ${best.n} de ${best.of} letras (ventana ${w.length}, ${best.visible ? 'visible' : 'oculta'})` : 'sin páginas';
}

export function contextKey(win, page) {
  if (page) return 'web:' + cleanUrl(page.url);
  const title = flat(win.title).replace(/^[*•●]\s*/, '').replace(/\s*[*•●]$/, '').replace(/\d+(?:[.,]\d+)?\s*%/g, '%');
  return `app:${String(win.proc).toLowerCase()}|${title}`;
}

// Prepara el texto de la página dentro de un límite y dice cuánto se leyó.
export function pageText(page, limit = 48_000) {
  const comments = Array.isArray(page.comments) ? page.comments : [];
  const parts = [`Título: ${page.title}`, `Dirección: ${cleanUrl(page.url)}`];
  if (page.section) parts.push(`Sección: ${page.section}`);
  const bodyMax = comments.length ? Math.floor(limit * 0.35) : limit;
  const body = String(page.text || '');
  if (body) parts.push('', 'Contenido:', body.length > bodyMax ? body.slice(0, bodyMax) + ' […]' : body);
  let used = parts.join('\n').length, read = 0;
  if (comments.length) {
    parts.push('', 'Comentarios (de más a menos valorados; el nivel indica respuesta):');
    const ranked = [...comments].sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
    for (const c of ranked) {
      const line = `- [${Number.isFinite(c.score) ? c.score + ' votos, ' : ''}nivel ${c.depth ?? 0}] ${String(c.text).slice(0, 1200)}`;
      if (used + line.length > limit) break;
      parts.push(line); used += line.length; read++;
    }
  }
  return { text: parts.join('\n'), read, total: Math.max(page.totalComments || 0, comments.length) };
}
