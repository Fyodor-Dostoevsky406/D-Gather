// Precios en USD por millón de tokens (página oficial de precios, diciembre de 2026).
const PRICES = {
  'claude-haiku-5-5': (prompt) => prompt > 100_000
    ? { in: 0.5, write: 0.625, read: 0.05, out: 2.5 }
    : { in: 0.1, write: 0.125, read: 0.01, out: 0.5 },
  'claude-opus-5-6': () => ({ in: 4, write: 5, read: 0.2, out: 20 }),
  // Puede responder como relevo si Opus 5.6 declina una petición.
  'claude-opus-4-8': () => ({ in: 5, write: 6.25, read: 0.5, out: 25 }),
};
const SEARCH = 10 / 1000;

export function costOf(model, usage = {}) {
  const n = (k) => Number(usage[k]) || 0;
  const prompt = n('input_tokens') + n('cache_creation_input_tokens') + n('cache_read_input_tokens');
  const p = (PRICES[model] || PRICES['claude-opus-4-8'])(prompt);
  const tokens = n('input_tokens') * p.in + n('cache_creation_input_tokens') * p.write
    + n('cache_read_input_tokens') * p.read + n('output_tokens') * p.out;
  const searches = Number(usage.server_tool_use?.web_search_requests) || 0;
  return tokens / 1e6 + searches * SEARCH;
}

export const monthOf = (now) => { const d = new Date(now); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };

// Lo que podría costar como mucho cada petición, para no pasarse del tope.
export const RESERVE = { rapida: 0.02, fondo: 0.6 };

export class Ledger {
  constructor(data = {}) { this.months = { ...(data.months || {}) }; }
  spent(now) { return this.months[monthOf(now)] || 0; }
  add(usd, now) { this.months[monthOf(now)] = this.spent(now) + usd; }
  canSpend(kind, cap, now) { return this.spent(now) + RESERVE[kind] <= cap; }
  toJSON() { return { months: this.months }; }
}
