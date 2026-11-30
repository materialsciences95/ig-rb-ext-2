// Page capture's replay (mobile/replay.py): ReplayWeb.page, installed beside the server by the owner's choice,
// at the version pinned in mobile/replay/package.json. `npm run build` runs this: an installed copy is brought to
// the pinned version (so a change to the pin reaches it with the build), and nothing is installed where there is
// none. `npm run replay:install` installs it (`--install`). A failure is said and does not stop the build.
import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

const folder = process.env.REPLAY_FOLDER || join(import.meta.dirname, '..', 'mobile', 'replay'); // another folder: the tests
const pinned = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')).dependencies.replaywebpage;
const installedFile = join(folder, 'node_modules', 'replaywebpage', 'package.json');
const installed = existsSync(installedFile) ? JSON.parse(readFileSync(installedFile, 'utf8')).version : null;
const install = process.argv.includes('--install');

if (!installed && !install) {
  console.log('replay: not installed (npm run replay:install), nothing to update');
} else if (installed === pinned) {
  console.log(`replay: ReplayWeb.page ${pinned}, as pinned`);
} else {
  console.log(`replay: ${installed ? `${installed} installed, bringing it to` : 'installing'} ReplayWeb.page ${pinned}`);
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const run = spawnSync(npm, ['install', '--prefix', folder, '--no-audit', '--no-fund', '--no-save'], { stdio: 'inherit', shell: process.platform === 'win32' });
  if (run.status !== 0) {
    console.warn(`replay: npm install failed (${run.status ?? run.error?.message}); the server keeps serving no replay until it succeeds`);
    if (install) process.exit(1);
  }
}
