// Única salida de la extensión: D-Gather, en este mismo PC.
chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (sender.id !== chrome.runtime.id || !['/vista', '/pagina'].includes(m?.path)) return false;
  fetch('http://127.0.0.1:41739' + m.path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(m.body) })
    .then((r) => (r.ok ? r.json() : null)).then(reply, () => reply(null));
  return true;
});
