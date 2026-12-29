import { cleanUrl } from './privacy.js';

const SUFFIX = / (?:- |— )(?:Google Chrome|Chromium|Brave|Opera|Vivaldi|Mozilla Firefox|(?:[^-—]+ - )?Microsoft\u200b? Edge).*$/;
const flat = (s) => String(s || '').normalize('NFKC').replace(/[\u200b-\u200f\u202a-\u202e]/g, '').replace(/^\(\d+\+?\)\s*/, '').replace(/\s+/g, ' ').trim().toLowerCase();
export const FRESH = 6 * 3600_000;

// Une la ventana activa con la página que envió la extensión.
export function matchPage(windowTitle, pages, now) {
  const title = flat(String(windowTitle || '').replace(SUFFIX, ''));
  if (!title) return null;
  const live = pages.filter((p) => now - p.at < FRESH && p.visible).sort((a, b) => b.at - a.at);
  const exact = live.find((p) => flat(p.title) === title);
  if (exact) return exact;
  // Las aplicaciones web instaladas anteponen su nombre: «Reddit - título».
  return live.find((p) => flat(p.title).length > 12 && title.endsWith(flat(p.title))) || null;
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
