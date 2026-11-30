// `npm run capture`: page capture's server (mobile/server.py), with the Python found on this computer, so one
// command starts it on macOS, Linux and Windows. Arguments after `--` go to the server (`npm run capture -- --port
// 8770`); PYTHON names another interpreter. The server stops with this process (Ctrl+C, or the hub that started it).
import { spawn, spawnSync } from 'node:child_process';
import { join } from 'node:path';

const server = join(import.meta.dirname, '..', 'mobile', 'server.py');
const candidates = process.env.PYTHON ? [[process.env.PYTHON]]
  : process.platform === 'win32' ? [['py', '-3'], ['python'], ['python3']] : [['python3'], ['python']];
const python = candidates.find(([exe, ...args]) =>
  spawnSync(exe, [...args, '-c', 'import sys; sys.exit(sys.version_info < (3, 9))'], { stdio: 'ignore' }).status === 0);
if (!python) {
  console.error('page capture: no Python 3.9 or later found (python3, python; or set PYTHON)');
  process.exit(1);
}

const [exe, ...args] = python;
const child = spawn(exe, [...args, server, ...process.argv.slice(2)], { stdio: 'inherit' });
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
child.on('exit', (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
