// Conversa con el ayudante de Windows y lo relanza si se cae.
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';

export function startSense(exe, onWindow) {
  let child = null, stopped = false, seq = 0, fails = 0;
  const waiting = new Map();
  const launch = () => {
    child = spawn(exe, [], { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
    child.on('error', () => {});
    child.stdin.on('error', () => {});
    createInterface({ input: child.stdout }).on('line', (line) => {
      let m; try { m = JSON.parse(line); } catch { return; }
      if (m.t === 'win') { fails = 0; onWindow(m); }
      else { waiting.get(m.id)?.(m); waiting.delete(m.id); }
    });
    child.on('close', () => { if (!stopped) setTimeout(launch, Math.min(30000, 500 * 2 ** fails++)); });
  };
  launch();
  const request = (name, args, empty) => new Promise((done) => {
    const id = String(++seq);
    const timer = setTimeout(() => { waiting.delete(id); done(empty); }, 4000);
    waiting.set(id, (m) => { clearTimeout(timer); done(m); });
    child.stdin.write(`${[name, id, ...args].join(' ')}\n`);
  });
  return {
    readText: (hwnd) => request('text', [hwnd], { text: '', blocked: false }),
    shot: async (hwnd) => (await request('shot', [hwnd], { data: '' })).data,
    thumb: async (r) => {
      const m = await request('thumb', [r.x, r.y, r.width, r.height].map(Math.round), null);
      return m && { width: m.width, height: m.height, data: Buffer.from(m.data, 'base64') };
    },
    stop: () => { stopped = true; child?.kill(); },
  };
}
