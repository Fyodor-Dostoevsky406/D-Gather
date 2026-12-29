import { app, BrowserWindow, Tray, Menu, globalShortcut, ipcMain, safeStorage, shell, nativeImage } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore } from './store.js';
import { startSense } from './sense.js';
import { startBridge } from './bridge.js';
import { createOverlay } from './overlay.js';
import { Director } from './director.js';
import { Claude, translate } from '../ai/claude.js';
import { Ledger } from '../core/budget.js';
import { Trail } from '../core/trail.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const ui = path.join(here, '..', 'ui');
const resources = app.isPackaged ? process.resourcesPath : path.join(here, '..', '..', 'build');
const extensionDir = app.isPackaged ? path.join(process.resourcesPath, 'extension') : path.join(here, '..', '..', 'extension');
// Hasta la 1.0.1 se llamó Margen: la carpeta de datos y el identificador siguen igual para conservar la clave y poder actualizar encima.
app.setPath('userData', process.env.DGATHER_DATA || path.join(app.getPath('appData'), 'margen'));
app.setAppUserModelId('com.margen.app');

if (!app.requestSingleInstanceLock()) app.quit();
else app.whenReady().then(main).catch((e) => { console.error(e); app.exit(1); });

async function main() {
  const store = openStore(app.getPath('userData'), safeStorage);
  const ledger = new Ledger(store.read('gasto.json'));
  const trail = new Trail(store.read('recorrido.json'));
  const now = () => Date.now();
  const onCost = (usd) => { ledger.add(usd, now()); store.save('gasto.json', ledger); panel?.webContents.send('estado', status()); };
  let claude = null, panel = null, bridgeError = '';
  const getClaude = () => (claude ??= new Claude({ apiKey: store.key() || undefined, baseURL: process.env.DGATHER_API || undefined, onCost }));

  let director;
  const sense = startSense(path.join(resources, 'd-gather-sense.exe'), (w) => director?.onWindow(w));
  const overlay = createOverlay({ dir: ui, sense, inCaptures: () => store.settings.inCaptures });
  director = new Director({ overlay, sense, claude: getClaude, store, trail, ledger, now, ownPid: process.pid, log: store.log, changed: () => panel?.webContents.send('estado', status()), saveTrail: () => { store.save('recorrido.json', trail); panel?.webContents.send('recorrido', trail.items); }, openPanel });
  store.log('inicio', app.getVersion());
  const startWithWindows = (on) => { if (app.isPackaged && !process.env.DGATHER_DATA) app.setLoginItemSettings({ openAtLogin: on, args: ['--oculto'] }); };
  if (store.settings.autostart) startWithWindows(true); // la ruta cambia si cambia el nombre del programa
  try { await startBridge({ port: Number(process.env.DGATHER_PORT) || undefined, onView: (v) => director.onView(v), onPage: (p) => director.onPage(p) }); }
  catch (e) { store.log('puente', e.code || e.message); bridgeError = e.code === 'EADDRINUSE' ? 'Otro programa usa el puerto 41739, así que la extensión no puede conectar.' : e.message; }

  const status = () => ({
    ...store.settings, hasKey: Boolean(store.key()), spent: ledger.spent(now()), version: app.getVersion(), extensionDir, bridgeError, atajos: keys, informe: director.report,
  });

  function openPanel(tab = 'recorrido') {
    if (panel) { panel.show(); panel.focus(); return panel.webContents.send('ir', tab); }
    panel = new BrowserWindow({
      width: 980, height: 720, minWidth: 640, minHeight: 480, title: 'D-Gather', backgroundColor: '#0f1a15', icon: path.join(resources, 'icon.ico'), show: false, autoHideMenuBar: true,
      titleBarStyle: 'hidden', titleBarOverlay: { color: '#0f1a15', symbolColor: '#d6e1da', height: 36 },
      webPreferences: { preload: path.join(ui, 'preload.cjs'), sandbox: true, contextIsolation: true },
    });
    panel.removeMenu();
    panel.loadFile(path.join(ui, 'panel.html'), { hash: tab });
    panel.once('ready-to-show', () => panel.show());
    panel.on('closed', () => { panel = null; });
  }

  // Ninguna ventana navega ni abre otras: los enlaces van al navegador.
  app.on('web-contents-created', (_e, c) => { c.on('will-navigate', (e) => e.preventDefault()); c.setWindowOpenHandler(() => ({ action: 'deny' })); });
  for (const w of BrowserWindow.getAllWindows()) { w.webContents.on('will-navigate', (e) => e.preventDefault()); w.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); }
  const openLink = (url) => { try { const u = new URL(url); if (u.protocol === 'https:' || u.protocol === 'http:') shell.openExternal(u.toString()); } catch { /* dirección no válida */ } };

  ipcMain.on('medida', (_e, m) => overlay.onMeasured(m));
  ipcMain.on('raton', (_e, over) => overlay.onMouse(over));
  ipcMain.on('accion', (_e, { que, dato }) => {
    if (que === 'cerrar') director.close();
    else if (que === 'abrir') overlay.expand();
    else if (que === 'profundizar') director.deepen();
    else if (que === 'hilo') director.pull(dato);
    else if (que === 'volver') director.back();
    else if (que === 'fuente') openLink(dato);
    else if (que === 'ajustes') { director.close(); openPanel('ajustes'); }
  });

  const apply = (patch) => {
    store.set(patch);
    if ('autostart' in patch) startWithWindows(patch.autostart);
    if ('inCaptures' in patch) overlay.refreshCapture();
    director.settingsChanged(); drawTray();
    panel?.webContents.send('estado', status());
    return status();
  };
  const allowed = { consent: 'boolean', paused: 'boolean', inCaptures: 'boolean', autostart: 'boolean', cap: 'number' };
  ipcMain.handle('estado', () => status());
  ipcMain.handle('recorrido', () => trail.items);
  ipcMain.handle('ajustar', (_e, patch) => {
    const clean = {};
    for (const [k, v] of Object.entries(patch)) {
      if (typeof v === allowed[k] && (k !== 'cap' || (v >= 0 && v <= 1000))) clean[k] = v;
      if ((k === 'apps' || k === 'sites') && Array.isArray(v)) clean[k] = [...new Set(v.map((x) => String(x).trim().toLowerCase()).filter(Boolean))].slice(0, 500);
    }
    return apply(clean);
  });
  ipcMain.handle('clave', async (_e, value) => {
    const key = String(value || '').trim();
    if (!key) { store.setKey(''); claude = null; return { ok: true, estado: apply({}) }; }
    try {
      await new Claude({ apiKey: key, baseURL: process.env.DGATHER_API || undefined, onCost }).check();
      store.setKey(key); claude = null;
      return { ok: true, estado: apply({}) };
    } catch (e) { const t = translate(e); return { ok: false, codigo: t.code, detalle: t.detail }; }
  });
  ipcMain.handle('borrar', (_e, id) => { if (id === '*') trail.clear(); else trail.remove(id); store.save('recorrido.json', trail); return trail.items; });
  ipcMain.on('carpeta', () => shell.openPath(extensionDir));
  ipcMain.on('enlace', (_e, url) => openLink(url));

  // Otro programa puede tener ya una combinación: se usa la primera libre y se muestra esa.
  const bind = (options, run) => options.find((k) => { try { return globalShortcut.register(k, run); } catch { return false; } }) || '';
  const keys = {
    mirar: bind(['Ctrl+Alt+N', 'Ctrl+Alt+J', 'Ctrl+Alt+Shift+N'], () => director.lookNow()),
    pausar: bind(['Ctrl+Alt+P', 'Ctrl+Alt+U', 'Ctrl+Alt+Shift+P'], () => apply({ paused: !store.settings.paused })),
  };
  const tray = new Tray(nativeImage.createFromPath(path.join(resources, 'icon.ico')).resize({ width: 16, height: 16 }));
  function drawTray() {
    const p = store.settings.paused;
    tray.setToolTip(p ? 'D-Gather, en pausa' : 'D-Gather');
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: 'Mirar ahora', accelerator: keys.mirar || undefined, click: () => director.lookNow() },
      { label: p ? 'Reanudar' : 'Pausar', accelerator: keys.pausar || undefined, click: () => apply({ paused: !p }) },
      { type: 'separator' },
      { label: 'Recorrido', click: () => openPanel('recorrido') },
      { label: 'Ajustes', click: () => openPanel('ajustes') },
      { type: 'separator' },
      { label: 'Salir', click: () => app.quit() },
    ]));
  }
  drawTray();
  tray.on('click', () => openPanel());

  app.on('second-instance', () => openPanel());
  app.on('window-all-closed', () => {});
  app.on('will-quit', () => { globalShortcut.unregisterAll(); sense.stop(); });
  if (!process.argv.includes('--oculto') || !store.settings.consent) openPanel(store.settings.consent && status().hasKey ? 'recorrido' : 'ajustes');
}
