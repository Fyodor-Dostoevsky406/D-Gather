// Compila el ayudante con el compilador de C# que trae Windows.
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const here = path.dirname(fileURLToPath(import.meta.url));
const net = path.join(process.env.WINDIR, 'Microsoft.NET', 'Framework64', 'v4.0.30319');
const out = path.join(here, '..', 'build', 'margen-sense.exe');
mkdirSync(path.dirname(out), { recursive: true });
execFileSync(path.join(net, 'csc.exe'), ['/nologo', '/target:winexe', '/platform:x64', '/optimize+', '/codepage:65001', `/out:${out}`,
  `/lib:${path.join(net, 'WPF')}`, '/r:UIAutomationClient.dll', '/r:UIAutomationTypes.dll', '/r:WindowsBase.dll', '/r:System.Drawing.dll', path.join(here, 'Sense.cs')], { stdio: 'inherit' });
console.log('listo:', out);
