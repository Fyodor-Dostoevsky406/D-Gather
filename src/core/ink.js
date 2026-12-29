// Elige tinta y velo para que la nota se lea sobre cualquier fondo con el velo más tenue posible.
export const INKS = {
  clara: { text: [246, 249, 246], soft: [214, 225, 218], accent: [226, 199, 143], sure: [156, 222, 179] },
  oscura: { text: [16, 26, 20], soft: [46, 60, 52], accent: [112, 78, 12], sure: [20, 88, 48] },
};
const lin = (v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
export const luminance = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
export function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}
const mix = (a, b, t) => a.map((v, i) => v * (1 - t) + b[i] * t);
const STEPS = [0, 0.12, 0.24, 0.36, 0.48, 0.6, 0.7, 0.8, 0.88, 0.94, 1];

// stats: { mean:[r,g,b], dark:[r,g,b], light:[r,g,b] } → extremos del fondo bajo la nota
export function inkFor(stats, min = 4.5) {
  const options = Object.entries(INKS).map(([tone, ink]) => {
    const base = tone === 'clara' ? mix(stats.mean, [8, 16, 12], 0.72) : mix(stats.mean, [250, 251, 249], 0.78);
    const worstAt = (alpha) => Math.min(...[stats.dark, stats.light, stats.mean].flatMap((bg) => {
      const under = mix(bg, base, alpha);
      return Object.values(ink).map((c) => contrast(c, under));
    }));
    const alpha = STEPS.find((a) => worstAt(a) >= min) ?? 1;
    return { tone, alpha, contrast: worstAt(alpha), veil: base.map(Math.round) };
  });
  options.sort((a, b) => a.alpha - b.alpha || b.contrast - a.contrast);
  const best = options[0];
  return { ...best, ink: INKS[best.tone], css: `rgba(${best.veil.join(',')},${best.alpha})` };
}
