// Avisa a Margen de la página visible y, solo si Margen dice que puede leerse, le pasa el texto.
(() => {
  if (window.top !== window) return;
  let last = '', busy = false, offset = null, alive = true;
  const ask = (path, body) => new Promise((done) => {
    try { chrome.runtime.sendMessage({ path, body }, (r) => { void chrome.runtime.lastError; done(r || null); }); }
    catch { alive = false; done(null); } // la extensión se actualizó o se quitó
  });
  const where = () => {
    const c = MargenRead.column(document);
    return { left: c.left, right: c.right, inner: innerWidth, offset, scale: devicePixelRatio };
  };
  addEventListener('mousemove', (e) => { offset = e.screenX - e.clientX; }, { passive: true });

  // Muchas páginas se rellenan después de abrirse: se espera a que estén listas.
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  async function settle() {
    for (let i = 0; i < 12 && document.readyState !== 'complete'; i++) await pause(250);
    await pause(600);
    if (/(^|\.)youtube\.com$/.test(location.hostname) && location.pathname === '/watch') {
      for (let i = 0; i < 16 && !document.querySelector('ytd-watch-metadata h1')?.textContent.trim(); i++) await pause(300);
    }
  }

  async function look(force) {
    if (!alive || busy) return;
    const visible = document.visibilityState === 'visible';
    const state = `${location.href}|${document.title}|${visible}`;
    if (!force && state === last) return;
    busy = true;
    try {
      const url = location.href, title = document.title;
      const answer = await ask('/vista', { url, title, visible, column: visible ? where() : null });
      last = answer && !answer.luego ? state : ''; // en pausa se vuelve a preguntar pronto
      if (!visible || !answer?.leer) return;
      await settle();
      if (location.href !== url) return;
      const page = await MargenRead.page(document, location, (u) => fetch(u, { credentials: 'include' }));
      if (location.href !== url || page.sensitive) return;
      await ask('/pagina', { url, title: document.title, visible: true, column: where(), ...page });
    } finally { busy = false; }
  }
  document.addEventListener('visibilitychange', () => look());
  setInterval(look, 1200);
  let n = 0;
  setInterval(() => { if (document.visibilityState === 'visible' && ++n % 5 === 0) look(true); }, 3000); // Margen pudo abrirse después
  look();
})();
