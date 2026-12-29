// Las tres peticiones que hace Margen a Claude y la traducción de sus fallos.
import Anthropic from '@anthropic-ai/sdk';
import { costOf } from '../core/budget.js';
import { QUICK_SCHEMA, DEEP_SCHEMA, cleanQuick, cleanDeep } from '../core/notes.js';
import { RAPIDA, FONDO, webMessage, appMessage, threadMessage, deepSuffix } from './prompts.js';

export const QUICK_MODEL = 'claude-haiku-5-5';
export const DEEP_MODEL = 'claude-opus-5-6';

export class NoteError extends Error {
  constructor(code, detail = '') { super(code); this.code = code; this.detail = detail; }
}

export function translate(e) {
  if (e instanceof NoteError) return e;
  if (e instanceof Anthropic.APIUserAbortError) return new NoteError('cancelada');
  if (e instanceof Anthropic.AuthenticationError) return new NoteError('clave');
  if (e instanceof Anthropic.PermissionDeniedError) return new NoteError('permiso', e.message);
  if (e instanceof Anthropic.RateLimitError) return new NoteError(e.error?.error?.details?.error_code === 'enforced_spend_limit_reached' ? 'saldo' : 'limite');
  if (e instanceof Anthropic.APIConnectionError) return new NoteError('red');
  if (e instanceof Anthropic.APIError) {
    if (e.status === 402 || e.type === 'billing_error') return new NoteError('saldo');
    if (e.status >= 500) return new NoteError('servicio');
    return new NoteError('peticion', e.message);
  }
  // Sin clave, el SDK falla antes de enviar nada.
  if (e instanceof Anthropic.AnthropicError) return new NoteError('clave', e.message);
  return new NoteError('interno', String(e?.message || e));
}

const system = (text) => [{ type: 'text', text, cache_control: { type: 'ephemeral' } }];
const format = (schema) => ({ type: 'json_schema', schema });

function readJson(message) {
  if (message.stop_reason === 'refusal') throw new NoteError('rechazo');
  if (message.stop_reason === 'max_tokens') throw new NoteError('corte');
  if (message.stop_reason !== 'end_turn') throw new NoteError('formato', String(message.stop_reason));
  const last = message.content.filter((b) => b.type === 'text').at(-1);
  try { return JSON.parse(last.text); } catch { throw new NoteError('formato'); }
}

export function foundUrls(content, out = new Set()) {
  for (const b of content || [])
    if (b?.type === 'web_search_tool_result' && Array.isArray(b.content))
      for (const r of b.content) if (r?.type === 'web_search_result' && r.url) out.add(r.url);
  return out;
}

export class Claude {
  // onCost(usd) recibe el gasto de cada respuesta, también cuando la nota falla.
  constructor({ apiKey, baseURL, onCost }) {
    this.client = new Anthropic({ ...(apiKey ? { apiKey } : {}), ...(baseURL ? { baseURL } : {}), maxRetries: 2, timeout: 180_000 });
    this.onCost = onCost;
  }

  async check() {
    try { await this.client.models.list({ limit: 1 }); } catch (e) { throw translate(e); }
  }

  content(source) {
    if (source.kind === 'web') return webMessage(source.text, source.title);
    if (source.kind === 'app') return appMessage(source);
    return threadMessage(source.thread, source.from);
  }

  async quick(source, signal) {
    try {
      const m = await this.client.messages.create({
        model: QUICK_MODEL, max_tokens: 8000, system: system(RAPIDA),
        output_config: { effort: 'low', format: format(QUICK_SCHEMA) },
        messages: [{ role: 'user', content: this.content(source) }],
      }, { signal, timeout: 60_000 });
      this.onCost(costOf(m.model, m.usage));
      return cleanQuick(readJson(m));
    } catch (e) { throw translate(e); }
  }

  async deep(source, signal, onStage = () => {}) {
    const messages = [{ role: 'user', content: [...this.content(source), deepSuffix] }];
    const urls = new Set();
    let container;
    try {
      for (let turn = 0; turn < 5; turn++) {
        const stream = this.client.beta.messages.stream({
          model: DEEP_MODEL, max_tokens: 24000, system: system(FONDO),
          betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
          output_config: { effort: 'medium', format: format(DEEP_SCHEMA) },
          tools: [{ type: 'web_search_20260318', name: 'web_search', max_uses: 3 }],
          ...(container ? { container } : {}), messages,
        }, { signal });
        stream.on('streamEvent', (ev) => {
          if (ev.type !== 'content_block_start') return;
          if (ev.content_block.type === 'server_tool_use') onStage('buscando');
          else if (ev.content_block.type === 'text') onStage('escribiendo');
        });
        const m = await stream.finalMessage();
        this.onCost(costOf(m.model, m.usage));
        foundUrls(m.content, urls);
        container = m.container?.id || container;
        if (m.stop_reason !== 'pause_turn') return cleanDeep(readJson(m), urls);
        messages.push({ role: 'assistant', content: m.content });
      }
      throw new NoteError('corte');
    } catch (e) { throw translate(e); }
  }
}
