// Pinta la nota. Todo el texto entra con textContent: nada de la pantalla puede ejecutarse aquí.
const nota = document.getElementById('nota'), regla = document.getElementById('regla');
const ANCHO = { linea: 300, abierta: 420 }, ESTRECHA = 252; // la estrecha cabe en el margen que dejan webs como Reddit
const DIBUJO = {
  estudiado: ['M8 1.8a6.2 6.2 0 1 0 0 12.4A6.2 6.2 0 0 0 8 1.8Z', 'm5.3 8.2 1.9 1.9 3.6-4'],
  verificable: ['M7 1.9a6.2 6.2 0 0 1 2 0M12.3 3.6a6.2 6.2 0 0 1 1.3 1.6M14.1 7.4a6.2 6.2 0 0 1-.3 2.1M12.1 12.6a6.2 6.2 0 0 1-1.7 1.1M8.2 14.2a6.2 6.2 0 0 1-2-.3M3.8 12.6a6.2 6.2 0 0 1-1.3-1.6M1.8 8.6a6.2 6.2 0 0 1 .3-2.1M3.7 3.6a6.2 6.2 0 0 1 1-.8'],
  opinion: ['M2.2 3.4h11.6v7.4H7.6L4.6 13.4v-2.6H2.2Z'],
  cerrar: ['m4 4 8 8M12 4l-8 8'], abrir: ['M8 3v10M3 8h10'], hilo: ['M2.5 8h11M9.5 4l4 4-4 4'], volver: ['M13.5 8h-11M6.5 4l-4 4 4 4'],
};
function dibujo(name) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 16 16'); s.setAttribute('aria-hidden', 'true');
  for (const d of DIBUJO[name]) { const p = document.createElementNS(s.namespaceURI, 'path'); p.setAttribute('d', d); s.append(p); }
  return s;
}
function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) if (k === 'class') e.className = v; else if (k === 'label') { e.setAttribute('aria-label', v); e.title = v; } else e[k] = v;
  e.append(...kids.filter((x) => x !== null && x !== undefined && x !== false && x !== ''));
  return e;
}
const orden = (que, dato, props, ...kids) => { const b = h('button', { type: 'button', ...props }, ...kids); b.dataset.act = que; b.onclick = () => margen.send('accion', { que, dato }); return b; };
const cabeza = (titulo, extra) => h('div', { class: 'cabeza' }, h('h1', {}, titulo), extra, orden('cerrar', null, { class: 'icono', label: 'Cerrar' }, dibujo('cerrar')));
const hilo = (t, from, puente) => orden('hilo', { titulo: t.titulo, from }, { class: 'hilo' }, h('b', {}, t.titulo, dibujo('hilo')), puente && h('span', {}, t.puente));

function comentario(c) {
  const marca = c.marca === 'estudiado' && c.veredicto ? `estudiado, ${c.veredicto}` : c.marca === 'opinion' ? 'opinión' : c.marca;
  return h('li', { class: c.marca }, dibujo(c.marca), h('div', {}, c.texto + ' ', h('span', { class: 'marca' }, marca),
    c.hallazgo && h('div', { class: 'hallazgo' }, c.hallazgo), c.fuente && orden('fuente', c.fuente.url, { class: 'fuente', label: c.fuente.url }, c.fuente.titulo)));
}

const TALLAS = {
  completa: { conceptos: 9, comentarios: 9, puente: true, hilos: true },
  media: { conceptos: 1, comentarios: 2, puente: false, hilos: true },
  comentada: { conceptos: 0, comentarios: 3, puente: false, hilos: true }, // sin sitio para todo, mandan los comentarios
  esencial: { conceptos: 0, comentarios: 2, puente: false, hilos: false },
  breve: { conceptos: 0, comentarios: 0, puente: false, hilos: false },
};
function construir(d, variante) {
  if (d.clase === 'leyendo') return [h('div', { class: 'cabeza' }, h('h1', { class: 'etapa' }, d.texto))];
  if (d.clase === 'aviso') return [cabeza(d.titulo), h('p', { class: 'esencia' }, d.texto), d.ajustes && h('div', { class: 'pie' }, orden('ajustes', null, { class: 'orden' }, 'Abrir ajustes'))].filter(Boolean);
  if (d.clase === 'escritorio') return [cabeza(d.hilo.titulo), h('p', { class: 'esencia' }, d.hilo.puente),
    h('div', { class: 'pie' }, orden('hilo', { titulo: d.hilo.titulo, from: d.id }, { class: 'orden' }, 'Tirar del hilo'), h('span', { class: 'meta' }, 'Quedó pendiente de «' + d.de + '»'))];
  const n = d.note;
  if (variante === 'linea') return [cabeza(n.titulo, orden('abrir', null, { class: 'icono', label: 'Abrir la nota' }, dibujo('abrir')))];
  const t = TALLAS[variante] || TALLAS.completa;
  const conceptos = n.conceptos.slice(0, t.conceptos), comentarios = n.comentarios.slice(0, t.comentarios);
  const recortada = conceptos.length < n.conceptos.length || comentarios.length < n.comentarios.length || (!t.hilos && n.hilos.length > 0);
  return [
    cabeza(n.titulo), h('p', { class: 'esencia' }, n.esencia),
    n.contexto && h('div', {}, h('h2', {}, 'Contexto'), h('p', {}, n.contexto)),
    conceptos.length && h('div', {}, h('h2', {}, conceptos.length > 1 ? 'Ideas clave' : 'Idea clave'),
      ...conceptos.map((c) => h('div', { class: 'concepto' }, h('p', {}, h('b', {}, c.termino + '. '), c.explicacion), c.analogia && h('p', { class: 'analogia' }, c.analogia)))),
    comentarios.length && h('div', {}, h('h2', {}, d.meta ? 'En los comentarios' : 'Lo que se afirma'), h('ul', {}, ...comentarios.map(comentario))),
    t.hilos && n.hilos.length > 0 && h('div', {}, h('h2', {}, 'Tira del hilo'), ...n.hilos.map((x) => hilo(x, null, t.puente))),
    h('div', { class: 'pie' }, d.volver && orden('volver', null, { class: 'orden' }, 'Volver'),
      recortada && orden('abrir', null, { class: 'orden' }, 'Ver todo'),
      n.nivel === 'rapida' && orden('profundizar', null, { class: 'orden', id: 'profundizar' }, 'Profundizar'), d.meta && h('span', { class: 'meta' }, d.meta)),
  ].filter(Boolean);
}
const clases = (d, v) => `nota ${v === 'linea' ? 'linea' : ''} ${v === 'abierta' ? 'abierta' : ''}`;

margen.on('medir', async ({ id, data }) => {
  await document.fonts.ready;
  const lista = data.clase !== 'nota' ? ['completa'] : data.abierta ? ['abierta'] : ['completa', 'media', 'comentada', 'esencial', 'breve', 'linea', 'abierta'];
  const medidas = [];
  for (const v of lista) for (const w of ANCHO[v] ? [ANCHO[v]] : [348, ESTRECHA]) {
    const caja = h('div', { class: clases(data, v) }, ...construir(data, v));
    caja.style.width = w + 'px';
    regla.replaceChildren(caja);
    medidas.push({ v, w, h: Math.ceil(caja.getBoundingClientRect().height) });
  }
  regla.replaceChildren();
  margen.send('medida', { id, medidas });
});

function entintar({ tono, tinta, velo }) {
  const r = document.documentElement;
  r.className = tono;
  for (const k of ['text', 'soft', 'accent', 'sure']) r.style.setProperty('--' + k, `rgb(${tinta[k].join(' ')})`);
  r.style.setProperty('--velo', velo);
}
margen.on('mostrar', (d) => {
  entintar(d);
  const antes = nota.classList.contains('dentro');
  nota.className = clases(d, d.variante) + (antes ? ' dentro' : '');
  nota.replaceChildren(...construir(d, d.variante));
  nota.scrollTop = 0;
  if (!antes) requestAnimationFrame(() => requestAnimationFrame(() => nota.classList.add('dentro')));
});
margen.on('tinta', entintar);
margen.on('ocultar', () => { nota.classList.remove('dentro'); nota.classList.add('fuera'); });
margen.on('etapa', (texto) => {
  const b = nota.querySelector('#profundizar') || nota.querySelector('.pie .etapa') || nota.querySelector('.pie .orden');
  if (b) b.replaceWith(h('span', { class: 'etapa' }, texto));
});

// La nota deja pasar los clics salvo encima de sus botones.
let encima = false;
const raton = (on) => { if (on !== encima) { encima = on; margen.send('raton', on); } };
addEventListener('mousemove', (e) => raton(Boolean(document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-act]'))));
document.addEventListener('mouseleave', () => raton(false));
