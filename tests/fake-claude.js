// Servidor simulado: comprueba la forma de cada petición y responde como la API. No demuestra la calidad de las notas.
import http from 'node:http';
import assert from 'node:assert/strict';

export const quickReply = {
  interes: 'si', tipo: 'ciencia', titulo: 'Efecto Mpemba', contexto: null,
  esencia: 'En ciertas condiciones, el agua caliente parece congelarse antes que la fría. Sigue en disputa, porque pocos experimentos lo repiten.',
  conceptos: [{ termino: 'Sobreenfriamiento', explicacion: 'El agua puede bajar de cero sin congelarse hasta que algo inicia el hielo. Eso vuelve el resultado irregular.', analogia: 'Como una sala que espera a que alguien aplauda primero: todos listos, nadie empieza.' }],
  comentarios: [{ texto: 'Al evaporarse, queda menos agua caliente que enfriar.', marca: 'verificable' }, { texto: 'La posición del termómetro cambia el resultado.', marca: 'verificable' }, { texto: 'Es el típico mito de profesor de instituto.', marca: 'opinion' }],
  hilos: [{ titulo: 'Convección', puente: 'El movimiento interno del agua decide por dónde pierde calor.', distancia: 'cercano' }, { titulo: 'Por qué un buen helado no tiene cristales', puente: 'Mpemba lo notó haciendo helado: la velocidad de congelación decide la textura.', distancia: 'inesperado' }],
};
export const deepReply = {
  tipo: 'ciencia', titulo: 'Efecto Mpemba', contexto: 'Erasto Mpemba lo describió de estudiante en Tanzania, y lo publicó en 1969 con el físico Denis Osborne.',
  esencia: 'La versión fuerte, que el agua caliente se congele antes de forma fiable, no se ha podido repetir con control. Lo que cambia mucho entre pruebas es cuándo arranca el hielo.',
  conceptos: quickReply.conceptos,
  comentarios: [
    { texto: 'El agua caliente se enfría antes que la fría.', marca: 'estudiado', veredicto: 'en contra', hallazgo: 'Al medirlo con control, el agua caliente no llegó antes a cero grados. No estudia el momento en que aparece el hielo.', fuente: { titulo: 'Questioning the Mpemba effect (Scientific Reports, 2016)', url: 'https://www.nature.com/articles/srep37665' } },
    { texto: 'Los gases disueltos lo explican todo.', marca: 'estudiado', veredicto: 'a favor', hallazgo: 'x', fuente: { titulo: 'Inventada', url: 'https://inventada.org/x' } },
    { texto: 'Es el típico mito de profesor de instituto.', marca: 'opinion', veredicto: null, hallazgo: null, fuente: null }],
  hilos: quickReply.hilos,
};

function checkSchema(s, at = 'raiz') {
  if (s.anyOf) return s.anyOf.forEach((x, i) => checkSchema(x, `${at}|${i}`));
  if (s.type === 'object') {
    assert.equal(s.additionalProperties, false, at);
    assert.deepEqual([...s.required].sort(), Object.keys(s.properties).sort(), at);
    Object.entries(s.properties).forEach(([k, v]) => checkSchema(v, `${at}.${k}`));
  } else if (s.type === 'array') checkSchema(s.items, at + '[]');
  for (const k of Object.keys(s)) assert.ok(['type', 'properties', 'required', 'additionalProperties', 'items', 'enum', 'anyOf'].includes(k), `${at}: ${k}`);
}
function checkRequest(b, headers) {
  for (const k of ['temperature', 'top_p', 'top_k', 'thinking', 'tool_choice', 'output_format']) assert.ok(!(k in b), 'no debe enviarse ' + k);
  assert.ok(headers['x-api-key'] || headers.authorization, 'falta credencial');
  checkSchema(b.output_config.format.schema);
  assert.equal(b.messages[0].role, 'user');
  if (b.model === 'claude-haiku-5-5') assert.ok(!('fallbacks' in b), 'Haiku no admite relevo');
  else { assert.equal(b.model, 'claude-opus-5-6'); assert.equal(b.fallbacks, 'default'); assert.match(headers['anthropic-beta'], /server-side-fallback-2026-07-01/); assert.equal(b.stream, true); }
}

export async function fakeClaude({ port = 0, delay = 0 } = {}) {
  const state = { mode: 'ok', requests: [], problems: [] };
  const usage = { input_tokens: 9000, output_tokens: 900, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
  const server = http.createServer((req, res) => {
    let raw = ''; req.on('data', (c) => (raw += c));
    req.on('end', async () => {
      const json = (code, body) => { res.writeHead(code, { 'content-type': 'application/json', 'x-should-retry': 'false' }); res.end(JSON.stringify(body)); };
      const fail = (code, type) => json(code, { type: 'error', error: { type, message: type } });
      if (state.mode === '401') return fail(401, 'authentication_error');
      if (state.mode === '402') return fail(402, 'billing_error');
      if (state.mode === '429') return fail(429, 'rate_limit_error');
      if (state.mode === '529') return fail(529, 'overloaded_error');
      if (req.url.startsWith('/v1/models')) return json(200, { data: [], has_more: false, first_id: null, last_id: null });
      const body = JSON.parse(raw); state.requests.push(body);
      try { checkRequest(body, req.headers); } catch (e) { state.problems.push(e.message); return fail(400, 'invalid_request_error'); }
      await new Promise((r) => setTimeout(r, delay));
      const deep = body.model === 'claude-opus-5-6';
      const search = [{ type: 'server_tool_use', id: 'srvtoolu_1', name: 'web_search', input: { query: 'mpemba' } },
        { type: 'web_search_tool_result', tool_use_id: 'srvtoolu_1', content: [{ type: 'web_search_result', url: 'https://www.nature.com/articles/srep37665', title: 'Questioning the Mpemba effect', encrypted_content: 'x', page_age: null }] }];
      const paused = state.mode === 'pausa' && body.messages.length === 1;
      const text = { type: 'text', text: state.mode === 'basura' ? '{"a":' : JSON.stringify(deep ? deepReply : state.mode === 'nada' ? { ...quickReply, interes: 'no' } : quickReply) };
      const content = !deep ? [{ type: 'thinking', thinking: '', signature: 's' }, text] : paused ? search : state.mode === 'pausa' ? [text] : [...search, text];
      const stop = state.mode === 'rechazo' ? 'refusal' : state.mode === 'corte' ? 'max_tokens' : paused ? 'pause_turn' : 'end_turn';
      const message = { id: 'msg_1', type: 'message', role: 'assistant', model: body.model, content, stop_reason: stop, stop_sequence: null, usage: { ...usage, ...(deep ? { server_tool_use: { web_search_requests: 1 } } : {}) } };
      if (!body.stream) return json(200, message);
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      const ev = (type, d) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...d })}\n\n`);
      ev('message_start', { message: { ...message, content: [], stop_reason: null } });
      for (const [index, b] of content.entries()) {
        if (b.type === 'text') { ev('content_block_start', { index, content_block: { type: 'text', text: '' } }); ev('content_block_delta', { index, delta: { type: 'text_delta', text: b.text } }); }
        else ev('content_block_start', { index, content_block: b });
        ev('content_block_stop', { index });
        await new Promise((r) => setTimeout(r, delay / 3));
      }
      ev('message_delta', { delta: { stop_reason: stop, stop_sequence: null }, usage: message.usage });
      ev('message_stop', {}); res.end();
    });
  });
  await new Promise((r) => server.listen(port, '127.0.0.1', r));
  return { state, url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
}
if (process.argv[1]?.endsWith('fake-claude.js')) fakeClaude({ port: Number(process.argv[2]) || 41800, delay: 900 }).then((f) => {
  console.log('simulado en', f.url);
  setInterval(() => { for (const p of f.state.problems.splice(0)) console.log('PROBLEMA', p); }, 500);
});
