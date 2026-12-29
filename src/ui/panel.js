const $ = (id) => document.getElementById(id);
const ns = 'http://www.w3.org/2000/svg';
const FORMA = { hecho: ['M10 2.2a7.8 7.8 0 1 0 0 15.6 7.8 7.8 0 0 0 0-15.6Z', 'm6.6 10.3 2.4 2.4 4.5-5'], pendiente: ['M10 2.2a7.8 7.8 0 1 0 0 15.6 7.8 7.8 0 0 0 0-15.6Z'], flecha: ['M3 10h13.5M11.5 5l5 5-5 5'], quitar: ['m5.5 5.5 9 9M14.5 5.5l-9 9'] };
function forma(n) { const s = document.createElementNS(ns, 'svg'); s.setAttribute('viewBox', '0 0 20 20'); s.setAttribute('aria-hidden', 'true'); for (const d of FORMA[n]) { const p = document.createElementNS(ns, 'path'); p.setAttribute('d', d); s.append(p); } return s; }
function h(tag, props = {}, ...kids) { const e = document.createElement(tag); for (const [k, v] of Object.entries(props)) if (k === 'class') e.className = v; else if (k === 'label') e.setAttribute('aria-label', v); else e[k] = v; e.append(...kids.filter((x) => x || x === 0)); return e; }
const boton = (text, onclick, cls = 'boton') => h('button', { type: 'button', class: cls, onclick }, text);
const usd = (n) => n.toLocaleString('es', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
let estado = null, items = [];

const FALLO = {
  clave: 'Claude no reconoce esa clave. Cópiala entera, empieza por «sk-ant-».', permiso: 'Esa clave no tiene permiso para usar la API.', saldo: 'Tu cuenta no tiene saldo. Añade crédito en Claude Console.',
  red: 'No hay conexión con Claude. Comprueba internet y vuelve a probar.', limite: 'Demasiados intentos seguidos. Espera un minuto.', servicio: 'Claude no responde ahora. Prueba en unos minutos.',
};
function paso(hecho, titulo, ...kids) { return h('div', { class: 'paso' + (hecho ? ' hecho' : '') }, forma(hecho ? 'hecho' : 'pendiente'), h('div', {}, h('h2', {}, titulo), ...kids)); }

let cambiandoClave = false;
function pintarInicio() {
  const e = estado;
  const permiso = e.consent
    ? paso(true, 'Permiso para leer', h('p', {}, 'D-Gather puede enviar a Claude lo que tienes en pantalla, salvo lo que excluyas.'), h('div', { class: 'fila' }, boton('Retirar permiso', () => ajustar({ consent: false }))))
    : paso(false, 'Permiso para leer', h('p', {}, 'Para escribir cada nota, D-Gather envía a Anthropic, la empresa de Claude:'),
      h('ul', {}, h('li', {}, 'en la web, el texto de la página y de sus comentarios, sin nombres de usuario'), h('li', {}, 'en un programa, una imagen de esa ventana y su texto')),
      h('p', {}, 'Lo hace solo cuando te detienes unos segundos. No lee bancos, contraseñas, chats privados, correo ni ventanas de incógnito, y puedes excluir más cosas abajo. Al profundizar, Anthropic conserva los datos hasta 30 días. El recorrido se queda en este PC.'),
      h('div', { class: 'fila' }, boton('Permitir', () => ajustar({ consent: true }), 'boton principal')));

  let clave;
  if (e.hasKey && !cambiandoClave) clave = paso(true, 'Clave de Claude', h('p', {}, 'Guardada y cifrada con tu cuenta de Windows.'), h('div', { class: 'fila' }, boton('Cambiar', () => { cambiandoClave = true; pintarInicio(); }), boton('Quitar', () => guardarClave(''))));
  else {
    const campo = h('input', { type: 'password', id: 'campoClave', placeholder: 'sk-ant-…', autocomplete: 'off', label: 'Clave de Claude' });
    const error = h('p', { class: 'error' }); error.setAttribute('role', 'alert');
    const ir = boton('Comprobar y guardar', async () => {
      if (!campo.value.trim()) { error.textContent = 'Pega primero la clave.'; return campo.focus(); }
      ir.setAttribute('aria-busy', 'true'); error.textContent = '';
      const r = await guardarClave(campo.value);
      if (!r.ok) { ir.removeAttribute('aria-busy'); error.textContent = FALLO[r.codigo] || 'No se pudo comprobar: ' + r.detalle; }
    }, 'boton principal');
    campo.onkeydown = (ev) => { if (ev.key === 'Enter') ir.click(); };
    clave = paso(false, 'Clave de Claude', h('p', {}, 'Se crea en Claude Console, que tiene su propio saldo, aparte de claude.ai. ', h('button', { type: 'button', class: 'enlace', onclick: () => margen.send('enlace', 'https://platform.claude.com/keys/api-keys') }, 'Crear una clave')), h('div', { class: 'fila' }, campo, ir, error));
  }

  const extension = paso(Boolean(e.extensionSeen), 'Extensión del navegador',
    h('p', {}, e.extensionSeen ? 'Conectada. D-Gather puede leer páginas y comentarios completos.' : 'Permite leer la página entera y sus comentarios antes de que bajes hasta ellos.'),
    e.bridgeError && h('p', { class: 'error' }, e.bridgeError),
    !e.extensionSeen && h('ol', {}, h('li', {}, 'En Chrome abre ', h('code', {}, 'chrome://extensions'), ' o en Edge ', h('code', {}, 'edge://extensions')), h('li', {}, 'Activa «Modo de desarrollador»'), h('li', {}, 'Pulsa «Cargar extensión sin empaquetar» («Cargar descomprimida» en Edge)'), h('li', {}, 'Elige esta carpeta: ', h('code', {}, e.extensionDir))),
    h('div', { class: 'fila' }, boton('Mostrar carpeta', () => margen.send('carpeta'))));
  $('inicio').replaceChildren(permiso, clave, extension);
}
const hace = (t) => { const s = Math.round((Date.now() - t) / 1000); return s < 60 ? `hace ${s} s` : s < 3600 ? `hace ${Math.round(s / 60)} min` : `a las ${new Date(t).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })}`; };
function pintarInforme() {
  const { pagina, nota, vacia, fallo } = estado.informe || {};
  const fila = (t, d) => [h('dt', {}, t), h('dd', {}, d)];
  $('informe').replaceChildren(
    ...fila('Última página recibida', pagina ? `${hace(pagina.at)}${pagina.comentarios ? `, con ${pagina.comentarios} de ${Math.max(pagina.total, pagina.comentarios)} comentarios` : ''}` : 'Ninguna desde que se abrió'),
    ...fila('Última nota escrita', nota ? hace(nota.at) : 'Ninguna desde que se abrió'),
    ...(vacia ? fila('Última vez sin nada que anotar', hace(vacia.at)) : []),
    ...(fallo ? fila('Último fallo', `${hace(fallo.at)}: ${FALLO[fallo.code] || fallo.detail || fallo.code}`) : []));
  $('version').textContent = 'Versión ' + estado.version;
}
setInterval(() => { if (estado && !document.hidden) pintarInforme(); }, 5000);
async function guardarClave(v) { const r = await margen.ask('clave', v); if (r.ok) { cambiandoClave = false; document.activeElement?.blur(); pintar(r.estado); } return r; }
async function ajustar(patch) { pintar(await margen.ask('ajustar', patch)); }

function pintar(e) {
  const typing = document.activeElement?.id;
  estado = e;
  if (typing !== 'campoClave') pintarInicio();
  pintarInforme();
  $('gasto').textContent = `Este mes llevas ${usd(e.spent)} USD de ${usd(e.cap)}.`;
  if (typing !== 'cap') $('cap').value = e.cap;
  if (typing !== 'apps') $('apps').value = e.apps.join('\n');
  if (typing !== 'sites') $('sites').value = e.sites.join('\n');
  $('autostart').checked = e.autostart; $('inCaptures').checked = e.inCaptures;
  const teclas = (k) => (k ? h('dt', {}, ...k.split('+').flatMap((t) => [h('kbd', {}, t), ' '])) : h('dt', {}, 'Sin atajo libre'));
  $('atajos').replaceChildren(teclas(e.atajos.mirar), h('dd', {}, 'Mirar ahora, o cerrar la nota'), teclas(e.atajos.pausar), h('dd', {}, 'Pausar o reanudar'));
  $('pausa').textContent = e.paused ? 'Reanudar' : 'Pausar';
}

const dia = (t) => {
  const d = new Date(t), hoy = new Date(), ayer = new Date(); ayer.setDate(hoy.getDate() - 1);
  if (d.toDateString() === hoy.toDateString()) return 'Hoy';
  if (d.toDateString() === ayer.toDateString()) return 'Ayer';
  const s = d.toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' }); return s[0].toUpperCase() + s.slice(1);
};
function pintarRecorrido() {
  const porId = new Map(items.map((i) => [i.id, i]));
  const out = []; let ultimo = '';
  for (const i of [...items].sort((a, b) => b.at - a.at)) {
    const d = dia(i.at);
    if (d !== ultimo) { out.push(h('h2', { class: 'dia' }, d)); ultimo = d; }
    const padre = i.from && porId.get(i.from.id);
    out.push(h('article', {}, h('h2', {}, i.titulo), h('p', {}, i.esencia),
      padre ? h('p', { class: 'origen' }, `Llegaste desde «${padre.titulo}»`) : i.source?.url ? h('p', { class: 'origen' }, h('button', { type: 'button', class: 'enlace', onclick: () => margen.send('enlace', i.source.url) }, i.source.title || i.source.url)) : i.source?.app && h('p', { class: 'origen' }, 'En ' + i.source.app),
      i.hilos.length && h('div', { class: 'hilos' }, ...i.hilos.map((x) => h('button', { type: 'button', title: x.puente, onclick: () => margen.send('accion', { que: 'hilo', dato: { titulo: x.titulo, from: i.id } }) }, x.titulo, forma('flecha')))),
      h('button', { type: 'button', class: 'quitar', label: `Quitar «${i.titulo}»`, onclick: async () => { items = await margen.ask('borrar', i.id); pintarRecorrido(); } }, forma('quitar'))));
  }
  if (!out.length) out.push(h('div', { class: 'vacio' }, h('h2', {}, 'Aún no hay nada'), h('p', {}, 'Cada nota que te muestre D-Gather quedará aquí, con los temas por los que puedes seguir. Abre un artículo o un hilo y quédate unos segundos.')));
  $('lista').replaceChildren(...out);
  $('limpiar').replaceChildren(...(items.length ? [boton('Borrar todo', () => $('limpiar').replaceChildren(h('div', { class: 'fila' }, h('span', {}, `¿Borrar ${items.length === 1 ? 'la nota' : 'las ' + items.length + ' notas'}?`), boton('Borrar', async () => { items = await margen.ask('borrar', '*'); pintarRecorrido(); }), boton('Conservar', pintarRecorrido))))] : []));
}
function ir(tab) {
  const t = tab === 'ajustes' ? 'ajustes' : 'recorrido';
  for (const id of ['recorrido', 'ajustes']) $(id).hidden = id !== t;
  for (const a of document.querySelectorAll('nav a')) a.hash === '#' + t ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  document.querySelector('main').scrollTop = 0;
}
addEventListener('hashchange', () => ir(location.hash.slice(1)));
$('pausa').onclick = () => ajustar({ paused: !estado.paused });
$('cap').onchange = (e) => { const v = Number(e.target.value); if (e.target.value !== '' && v >= 0 && v <= 1000) ajustar({ cap: v }); else e.target.value = estado.cap; };
for (const id of ['autostart', 'inCaptures']) $(id).onchange = (e) => ajustar({ [id]: e.target.checked });
$('guardar').onclick = async () => { await ajustar({ apps: $('apps').value.split('\n'), sites: $('sites').value.split('\n') }); $('guardado').textContent = 'Guardado'; setTimeout(() => ($('guardado').textContent = ''), 2500); };
margen.on('estado', pintar);
margen.on('recorrido', (r) => { items = r; pintarRecorrido(); });
margen.on('ir', (t) => { location.hash = t; ir(t); });
(async () => { pintar(await margen.ask('estado')); items = await margen.ask('recorrido'); pintarRecorrido(); ir(location.hash.slice(1)); })();
