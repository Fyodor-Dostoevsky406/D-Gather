// Busca en una miniatura de la pantalla el rectángulo más vacío donde quepa la nota.
export function busyMap({ width, height, data, order = 'BGRA' }, cols = 96, rows = 54) {
  const [R, G, B] = order === 'BGRA' ? [2, 1, 0] : [0, 1, 2];
  const lum = new Float32Array(width * height);
  for (let i = 0; i < lum.length; i++) lum[i] = 0.2126 * data[i * 4 + R] + 0.7152 * data[i * 4 + G] + 0.0722 * data[i * 4 + B];
  const cells = [];
  for (let cy = 0; cy < rows; cy++) for (let cx = 0; cx < cols; cx++) {
    const x0 = Math.floor(cx * width / cols), x1 = Math.max(x0 + 1, Math.floor((cx + 1) * width / cols));
    const y0 = Math.floor(cy * height / rows), y1 = Math.max(y0 + 1, Math.floor((cy + 1) * height / rows));
    let edge = 0, n = 0, r = 0, g = 0, b = 0, lo = 1e9, hi = -1, loAt = 0, hiAt = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const i = y * width + x, v = lum[i];
      if (x + 1 < width) edge += Math.abs(v - lum[i + 1]);
      if (y + 1 < height) edge += Math.abs(v - lum[i + width]);
      if (v < lo) { lo = v; loAt = i; }
      if (v > hi) { hi = v; hiAt = i; }
      r += data[i * 4 + R]; g += data[i * 4 + G]; b += data[i * 4 + B]; n++;
    }
    const px = (i) => [data[i * 4 + R], data[i * 4 + G], data[i * 4 + B]];
    cells.push({ busy: Math.min(1, edge / n / 24), mean: [r / n, g / n, b / n], lo, hi, dark: px(loAt), light: px(hiAt) });
  }
  return { cols, rows, cells };
}

const overlap = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x))
  * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

function cellsIn(map, screen, rect) {
  const cw = screen.w / map.cols, ch = screen.h / map.rows, out = [];
  const x0 = Math.max(0, Math.floor((rect.x - screen.x) / cw)), x1 = Math.min(map.cols, Math.ceil((rect.x + rect.w - screen.x) / cw));
  const y0 = Math.max(0, Math.floor((rect.y - screen.y) / ch)), y1 = Math.min(map.rows, Math.ceil((rect.y + rect.h - screen.y) / ch));
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) out.push(map.cells[y * map.cols + x]);
  return out;
}

export function statsUnder(map, screen, rect) {
  const cells = cellsIn(map, screen, rect);
  const mean = [0, 1, 2].map((k) => cells.reduce((s, c) => s + c.mean[k], 0) / cells.length);
  const byLo = [...cells].sort((a, b) => a.lo - b.lo), byHi = [...cells].sort((a, b) => b.hi - a.hi);
  const skip = Math.floor(cells.length * 0.02);
  return { mean, dark: byLo[skip].dark, light: byHi[skip].light };
}

export const FREE = 0.16;
export const TOUCH = 0.008; // parte de la nota que puede caer sobre texto o dibujos

// screen: pantalla completa; area: zona permitida; sizes: de mayor a menor; avoid: rectángulos vetados
export function pickSpot({ map, screen, area, sizes, avoid = [], prev = null, margin = 20, step = 20 }) {
  const cw = screen.w / map.cols, ch = screen.h / map.rows;
  const sum = new Float64Array((map.cols + 1) * (map.rows + 1));
  const W = map.cols + 1, marks = new Float64Array(sum.length);
  for (let y = 0; y < map.rows; y++) for (let x = 0; x < map.cols; x++) {
    const c = map.cells[y * map.cols + x].busy;
    marks[(y + 1) * W + x + 1] = (c > 0.2 ? 1 : 0) + marks[y * W + x + 1] + marks[(y + 1) * W + x] - marks[y * W + x];
    sum[(y + 1) * W + x + 1] = (c > 0.25 ? c + 0.5 : c) + sum[y * W + x + 1] + sum[(y + 1) * W + x] - sum[y * W + x];
  }
  const share = (t, r) => {
    const x0 = Math.max(0, Math.floor((r.x - screen.x) / cw)), x1 = Math.min(map.cols, Math.ceil((r.x + r.w - screen.x) / cw));
    const y0 = Math.max(0, Math.floor((r.y - screen.y) / ch)), y1 = Math.min(map.rows, Math.ceil((r.y + r.h - screen.y) / ch));
    return (t[y1 * W + x1] - t[y0 * W + x1] - t[y1 * W + x0] + t[y0 * W + x0]) / Math.max(1, (x1 - x0) * (y1 - y0));
  };
  // Cuenta también una franja alrededor para no quedar pegada a un texto.
  const AIR = 12;
  const busy = (n) => share(sum, { x: n.x - AIR, y: n.y - AIR, w: n.w + AIR * 2, h: n.h + AIR * 2 });
  let fallback = null;
  for (let s = 0; s < sizes.length; s++) {
    const { w, h } = sizes[s];
    const maxX = area.x + area.w - w - margin, maxY = area.y + area.h - h - margin;
    let best = null;
    for (let y = area.y + margin; y <= maxY; y += step) for (let x0 = area.x + margin; x0 <= maxX + step - 1; x0 += step) {
      const x = Math.min(x0, maxX);
      const r = { x, y, w, h };
      const b = busy(r), touch = share(marks, r); // la media diluye unas pocas palabras; esto no
      const hit = avoid.reduce((t, a) => t + overlap(r, a), 0) / (w * h);
      const right = 1 - (x - area.x) / Math.max(1, area.w - w);
      const edge = Math.min(x - area.x, area.x + area.w - x - w) / area.w;
      const top = (y - area.y) / Math.max(1, area.h);
      const same = prev && Math.abs(prev.x - x) < step && Math.abs(prev.y - y) < step ? -0.05 : 0;
      const score = b + touch * 4 + hit * 3 + right * 0.03 + edge * 0.12 + top * 0.02 + same;
      if (!best || score < best.score) best = { ...r, score, busy: b, touch, hit, size: s };
    }
    if (!best) continue;
    if (best.busy <= FREE && best.touch <= TOUCH && best.hit === 0) return { ...best, free: true };
    if (!fallback || best.score <= fallback.score || s === sizes.length - 1) fallback = best;
  }
  return fallback && { ...fallback, free: false };
}
