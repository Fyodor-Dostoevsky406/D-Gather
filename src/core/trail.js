// El recorrido: qué despertó tu curiosidad y por dónde seguiste. Vive solo en el PC.
export class Trail {
  constructor(data = {}) { this.items = Array.isArray(data.items) ? data.items : []; }
  add({ id, note, from = null, source, now }) {
    const old = this.items.find((i) => i.id === id);
    const item = { id, at: old?.at ?? now, titulo: note.titulo, esencia: note.esencia, tipo: note.tipo, hilos: note.hilos, from: from ?? old?.from ?? null, source: source ?? null };
    if (old) Object.assign(old, item); else this.items.push(item);
    if (this.items.length > 1000) this.items.splice(0, this.items.length - 1000);
    return item;
  }
  // Para el escritorio: el último hilo que quedó sin tirar, primero los inesperados.
  loose() {
    const pulled = new Set(this.items.map((i) => i.titulo.toLowerCase()));
    for (const item of [...this.items].reverse().slice(0, 20))
      for (const h of [...item.hilos].sort((a) => (a.distancia === 'inesperado' ? -1 : 1)))
        if (!pulled.has(h.titulo.toLowerCase()) && !this.items.some((i) => i.from?.hilo === h.titulo)) return { de: item.titulo, id: item.id, hilo: h };
    return null;
  }
  remove(id) { this.items = this.items.filter((i) => i.id !== id); }
  clear() { this.items = []; }
  toJSON() { return { items: this.items }; }
}
