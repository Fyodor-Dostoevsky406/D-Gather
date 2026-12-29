// Datos en disco: ajustes, gasto y recorrido. La clave se guarda cifrada con la cuenta de Windows.
import { readFileSync, writeFileSync, renameSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { DEFAULT_APPS, DEFAULT_SITES } from '../core/privacy.js';

export const DEFAULTS = { consent: false, paused: false, cap: 25, apps: DEFAULT_APPS, sites: DEFAULT_SITES, inCaptures: false, autostart: false, extensionSeen: 0 };

export function openStore(dir, vault) {
  mkdirSync(dir, { recursive: true });
  const file = (n) => path.join(dir, n);
  const read = (n) => { try { return JSON.parse(readFileSync(file(n), 'utf8')); } catch { return {}; } };
  const write = (n, data) => { writeFileSync(file(n + '.tmp'), data); renameSync(file(n + '.tmp'), file(n)); };
  let settings = { ...DEFAULTS, ...read('ajustes.json') };
  return {
    get settings() { return settings; },
    set(patch) { settings = { ...settings, ...patch }; write('ajustes.json', JSON.stringify(settings, null, 2)); return settings; },
    read, save: (n, data) => write(n, JSON.stringify(data)),
    key() { try { return vault.decryptString(readFileSync(file('clave.bin'))); } catch { return ''; } },
    setKey(value) {
      if (!value) return rmSync(file('clave.bin'), { force: true });
      if (!vault.isEncryptionAvailable()) throw new Error('Windows no permite cifrar la clave en esta cuenta.');
      write('clave.bin', vault.encryptString(value));
    },
  };
}
