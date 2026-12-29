const { contextBridge, ipcRenderer } = require('electron');
const IN = new Set(['medir', 'mostrar', 'tinta', 'etapa', 'ocultar', 'estado', 'recorrido', 'ir']);
const OUT = new Set(['medida', 'raton', 'accion', 'carpeta', 'enlace']);
const ASK = new Set(['estado', 'recorrido', 'ajustar', 'clave', 'borrar']);
contextBridge.exposeInMainWorld('margen', {
  on: (name, fn) => { if (IN.has(name)) ipcRenderer.on(name, (_e, data) => fn(data)); },
  send: (name, data) => { if (OUT.has(name)) ipcRenderer.send(name, data); },
  ask: (name, data) => (ASK.has(name) ? ipcRenderer.invoke(name, data) : Promise.reject(new Error(name))),
});
