// `npm version` runs this after it bumps package.json: the manifest (what the browser
// shows and compares on update) takes the same version.
import { readFileSync, writeFileSync } from 'node:fs';

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const manifest = readFileSync('manifest.json', 'utf8');
writeFileSync('manifest.json', manifest.replace(/("version":\s*")[^"]*(")/, `$1${version}$2`));
console.log(`manifest.json → ${version}`);
