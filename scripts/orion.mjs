// `npm run build:orion`: the production build (dist/) for Orion on an iPhone or iPad, in
// dist-orion/, and as one file to install there (README, "Orion on iOS"). Orion takes
// Chrome and Firefox extensions and has part of their APIs; which part on iOS its
// documentation doesn't list, and nothing here could be tried in it. So the code is the
// same and finds out at run time what the browser has (browser-guard's browsers.ts);
// the manifest differs in what a phone can't do, and in how the panel is reached.
import { cpSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { deflateRawSync } from 'node:zlib';

/** No downloads folder to name, and no helper programs (yt-dlp, the Python detectors), on iOS. */
const NOT_IN_ORION = ['downloads', 'nativeMessaging'];

/** The manifest for Orion, from the one for Chromium. */
export function orionManifest(manifest) {
  const { commands, ...rest } = manifest; // no keyboard, no window for the shortcut to open
  return {
    ...rest,
    permissions: manifest.permissions.filter(permission => !NOT_IN_ORION.includes(permission)),
    // The toolbar button opens the panel as a popup, the one extension surface every browser
    // has: a phone has no extension windows, and a click on a button without a popup may
    // never reach the worker. The popup turns sites on and off (actionOpensPopup).
    action: { ...manifest.action, default_title: manifest.name, default_popup: 'panel.html' },
    // One script, not a module (the build wraps it): as a service worker where the browser
    // has them, as a background script where it reads the manifest as Firefox does.
    background: { service_worker: manifest.background.service_worker, scripts: [manifest.background.service_worker] },
    // Firefox's way of naming an extension that is in no store, for a browser installing it as an .xpi.
    browser_specific_settings: { gecko: { id: 'ig-rb-ext@local' } },
  };
}

/** Every file under a directory, as paths from it with forward slashes, sorted. */
function filesIn(dir, under = '') {
  return readdirSync(join(dir, under), { withFileTypes: true }).sort((a, b) => a.name < b.name ? -1 : 1)
    .flatMap(entry => entry.isDirectory() ? filesIn(dir, `${under}${entry.name}/`) : [`${under}${entry.name}`]);
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  for (let bit = 0; bit < 8; bit++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
const crc32 = bytes => ~bytes.reduce((crc, byte) => CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8), 0xffffffff) >>> 0;

/** A zip of a directory's files, the manifest at its root (what a browser installs: a .zip, or the same bytes named .xpi). */
export function zipOf(dir) {
  const parts = [];
  const directory = [];
  let offset = 0;
  for (const name of filesIn(dir)) {
    const data = readFileSync(join(dir, name));
    const packed = deflateRawSync(data, { level: 9 });
    const path = Buffer.from(name);
    // Version 2.0, UTF-8 names, deflate, a fixed date (1980-01-01: the same build gives the same file).
    const fields = Buffer.alloc(26);
    fields.writeUInt16LE(20, 0);
    fields.writeUInt16LE(0x0800, 2);
    fields.writeUInt16LE(8, 4);
    fields.writeUInt16LE(0, 6);
    fields.writeUInt16LE(0x21, 8);
    fields.writeUInt32LE(crc32(data), 10);
    fields.writeUInt32LE(packed.length, 14);
    fields.writeUInt32LE(data.length, 18);
    fields.writeUInt16LE(path.length, 22);
    const local = Buffer.concat([Buffer.from([0x50, 0x4b, 3, 4]), fields, path, packed]);
    const entry = Buffer.alloc(14); // no comment, disk 0, no attributes, then where its local header is
    entry.writeUInt32LE(offset, 10);
    directory.push(Buffer.concat([Buffer.from([0x50, 0x4b, 1, 2, 20, 0]), fields, entry, path]));
    parts.push(local);
    offset += local.length;
  }
  const central = Buffer.concat(directory);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(directory.length, 8);
  end.writeUInt16LE(directory.length, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, central, end]);
}

// `node scripts/orion.mjs [from] [to]`: dist → dist-orion, and the files to install beside it.
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [from = 'dist', to = 'dist-orion'] = process.argv.slice(2);
  rmSync(to, { recursive: true, force: true });
  cpSync(from, to, { recursive: true });
  const manifest = orionManifest(JSON.parse(readFileSync(`${from}/manifest.json`, 'utf8')));
  writeFileSync(`${to}/manifest.json`, `${JSON.stringify(manifest, null, 2)}\n`);
  const zip = zipOf(to);
  const name = `ig-rb-ext-${to.replace(/^dist-/, '')}-${manifest.version}`; // ig-rb-ext-orion-4.81.0
  for (const extension of ['zip', 'xpi']) writeFileSync(`${name}.${extension}`, zip);
  console.log(`${to}/ → ${name}.zip and ${name}.xpi (the same file under both names: README, "Orion on iOS")`);
}
