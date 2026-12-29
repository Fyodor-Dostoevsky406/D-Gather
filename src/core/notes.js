// Forma de una nota y las comprobaciones que no se delegan en la IA.
const str = { type: 'string' };
const maybe = { anyOf: [{ type: 'string' }, { type: 'null' }] };
const obj = (properties) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const list = (items) => ({ type: 'array', items });
const pick = (...values) => ({ type: 'string', enum: values });

export const KINDS = ['ciencia', 'humor', 'lectura', 'debate', 'herramienta', 'otro'];
const base = {
  tipo: pick(...KINDS),
  titulo: str,
  esencia: str,
  contexto: maybe,
  conceptos: list(obj({ termino: str, explicacion: str, analogia: maybe })),
};
const hilos = list(obj({ titulo: str, puente: str, distancia: pick('cercano', 'inesperado') }));

export const QUICK_SCHEMA = obj({
  interes: pick('si', 'no'),
  ...base,
  comentarios: list(obj({ texto: str, marca: pick('verificable', 'opinion') })),
  hilos,
});
export const DEEP_SCHEMA = obj({
  ...base,
  comentarios: list(obj({
    texto: str,
    marca: pick('estudiado', 'verificable', 'opinion'),
    veredicto: { anyOf: [pick('a favor', 'en contra', 'mixto'), { type: 'null' }] },
    hallazgo: maybe,
    fuente: { anyOf: [obj({ titulo: str, url: str }), { type: 'null' }] },
  })),
  hilos,
});

const text = (v, max) => {
  const s = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '';
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1), stop = Math.max(...['. ', '? ', '! ', '; '].map((x) => cut.lastIndexOf(x)));
  if (stop > max * 0.5) return cut.slice(0, stop + 1).replace(/;$/, '.'); // mejor una frase entera que una a medias
  return cut.slice(0, Math.max(cut.lastIndexOf(' '), max * 0.6)).trimEnd() + '…';
};
const arr = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);

export function normalUrl(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    return (u.hostname.replace(/^www\./, '') + u.pathname.replace(/\/+$/, '') + u.search).toLowerCase();
  } catch { return null; }
}

function common(raw, max) {
  const threads = arr(raw.hilos).map((h) => ({
    titulo: text(h.titulo, 70), puente: text(h.puente, 210), distancia: h.distancia === 'inesperado' ? 'inesperado' : 'cercano',
  })).filter((h) => h.titulo);
  return {
    tipo: KINDS.includes(raw.tipo) ? raw.tipo : 'otro',
    titulo: text(raw.titulo, 80),
    esencia: text(raw.esencia, max.esencia),
    contexto: text(raw.contexto, max.contexto) || null,
    conceptos: arr(raw.conceptos).slice(0, max.conceptos).map((c) => ({
      termino: text(c.termino, 60), explicacion: text(c.explicacion, 340), analogia: text(c.analogia, 320) || null,
    })).filter((c) => c.termino && c.explicacion),
    hilos: ['cercano', 'inesperado'].map((d) => threads.find((h) => h.distancia === d)).filter(Boolean),
  };
}

// segura: hay contenido o la han pedido, así que la duda de Claude no la esconde.
export function cleanQuick(raw, segura = false) {
  const n = common(raw || {}, { esencia: 350, contexto: 320, conceptos: 2 });
  if ((raw?.interes === 'no' && !segura) || !n.titulo || !n.esencia) return null;
  n.comentarios = arr(raw.comentarios).slice(0, 4).map((c) => ({
    texto: text(c.texto, 230), marca: c.marca === 'opinion' ? 'opinion' : 'verificable', veredicto: null, hallazgo: null, fuente: null,
  })).filter((c) => c.texto);
  return { ...n, nivel: 'rapida' };
}

// «estudiado» solo sobrevive si su fuente apareció de verdad en los resultados de búsqueda.
export function cleanDeep(raw, foundUrls) {
  const n = common(raw || {}, { esencia: 640, contexto: 520, conceptos: 4 });
  if (!n.titulo || !n.esencia) return null;
  const found = new Set([...foundUrls].map(normalUrl).filter(Boolean));
  n.comentarios = arr(raw.comentarios).slice(0, 6).map((c) => {
    const url = c.fuente && normalUrl(c.fuente.url);
    const real = Boolean(url && found.has(url));
    const marca = c.marca === 'opinion' ? 'opinion' : c.marca === 'estudiado' && real ? 'estudiado' : 'verificable';
    const studied = marca === 'estudiado';
    return {
      texto: text(c.texto, 260), marca,
      veredicto: studied && ['a favor', 'en contra', 'mixto'].includes(c.veredicto) ? c.veredicto : null,
      hallazgo: studied ? text(c.hallazgo, 340) || null : null,
      fuente: studied ? { titulo: text(c.fuente.titulo, 90) || new URL(c.fuente.url).hostname, url: c.fuente.url } : null,
    };
  }).filter((c) => c.texto);
  return { ...n, nivel: 'fondo' };
}
