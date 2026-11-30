// The build for Orion on a phone (scripts/orion.mjs): its manifest, the file it installs
// from, and the worker in a browser with only part of the extension APIs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { build } from 'esbuild';
import { orionManifest, zipOf } from '../scripts/orion.mjs';

const manifest = JSON.parse(readFileSync('manifest.json', 'utf8'));

test('the Orion manifest opens the panel as the button\'s popup and asks for nothing a phone lacks', () => {
  const orion = orionManifest(manifest);
  assert.equal(orion.action.default_popup, 'panel.html');
  assert.deepEqual(orion.permissions, manifest.permissions.filter(permission => !['downloads', 'nativeMessaging'].includes(permission)));
  assert.equal(orion.commands, undefined);
  assert.deepEqual(orion.background, { service_worker: 'background.js', scripts: ['background.js'] }, 'one script, a worker or a background script; not a module');
  assert.ok(orion.browser_specific_settings.gecko.id);
  assert.equal(orion.content_scripts, undefined, 'no script on a site that isn\'t turned on');
  assert.deepEqual([orion.version, orion.host_permissions, orion.icons], [manifest.version, manifest.host_permissions, manifest.icons]);
});

test('the file Orion installs is a zip of the build, its manifest at the root', () => {
  const dir = mkdtempSync(join(tmpdir(), 'orion-zip-'));
  mkdirSync(join(dir, 'icons'));
  const files = { 'manifest.json': '{"name":"é"}', 'icons/icon.png': 'x'.repeat(5000), 'background.js': '' };
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
  const zip = zipOf(dir);
  // Read back by the central directory, as an installer does.
  const end = zip.length - 22;
  assert.equal(zip.readUInt32LE(end), 0x06054b50);
  const read = {};
  let at = zip.readUInt32LE(end + 16);
  for (let entry = 0; entry < zip.readUInt16LE(end + 10); entry++) {
    assert.equal(zip.readUInt32LE(at), 0x02014b50);
    const [packed, nameLength, local] = [zip.readUInt32LE(at + 20), zip.readUInt16LE(at + 28), zip.readUInt32LE(at + 42)];
    const name = zip.toString('utf8', at + 46, at + 46 + nameLength);
    assert.equal(zip.readUInt32LE(local), 0x04034b50);
    const data = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    read[name] = inflateRawSync(zip.subarray(data, data + packed)).toString();
    at += 46 + nameLength;
  }
  assert.equal(at, end);
  assert.deepEqual(read, files);
});

// As library.test.mjs bundles the worker: its store and its `?raw` sources stood in for.
const stubs = { name: 'stubs', setup(build) {
  build.onResolve({ filter: /\/store$/ }, () => ({ path: 'store', namespace: 'stubs' }));
  build.onResolve({ filter: /\?raw$/ }, () => ({ path: 'raw', namespace: 'stubs' }));
  build.onLoad({ filter: /^raw$/, namespace: 'stubs' }, () => ({ contents: 'export default ""' }));
  build.onLoad({ filter: /^store$/, namespace: 'stubs' }, () => ({
    contents: 'const none = async () => []; const done = async () => {}; export const loadLibrary = async () => undefined;'
      + ' export { none as loadArchive, none as loadBackups, done as saveLibrary, done as saveArchive, done as saveBackups };',
  }));
} };
const worker = (await build({ entryPoints: ['src/background.ts'], bundle: true, write: false, platform: 'node', format: 'iife', plugins: [stubs] })).outputFiles[0].text;

test('in a browser with part of the APIs the worker starts, and a site turned on gets its scripts as each page loads', async () => {
  const listeners = [];
  const loaded = [];
  const put = [];
  const errors = [];
  const stored = {};
  // The least a browser can have and the extension still work: messages, storage.local, tabs, and a way to
  // put a script into a tab (the older tabs.executeScript). No scripting, windows, commands, context menus,
  // network rules, session storage, downloads or permissions; no click event on the button, which opens the popup.
  const chrome = {
    runtime: {
      id: 'extension', getURL: path => new URL(path, 'orion-extension://extension/').href, getManifest: () => orionManifest(manifest),
      onMessage: { addListener: callback => { listeners.push(callback); } }, onInstalled: { addListener: callback => callback() },
    },
    action: {},
    tabs: {
      onUpdated: { addListener: callback => { loaded.push(callback); } },
      query: async () => [{ id: 1, url: 'https://site.test/a' }, { id: 2, url: 'https://other.test/' }],
      executeScript: async (tabId, { file }) => { put.push([tabId, file]); },
      sendMessage: async () => {},
    },
    storage: { local: { get: async key => ({ [key]: stored[key] }), set: async values => { Object.assign(stored, values); } } },
  };
  vm.runInNewContext(worker, { URL, setTimeout, clearTimeout, chrome, console: { log() {}, error: (...args) => errors.push(args.map(String).join(' ')) } });
  const settled = () => new Promise(resolve => setTimeout(resolve, 20));
  await settled();
  assert.equal(listeners.length > 10, true, 'the whole script ran: its last listeners are there');
  assert.equal(stored.panelHome, 'page', 'no window: the panel lives in the page');
  // What it can't do without network rules is reported, not passed over; nothing else failed.
  assert.equal(errors.length, 2, errors.join('\n'));
  assert.ok(errors.every(error => /cookies|local-network/.test(error)), errors.join('\n'));

  const popup = { id: 'extension', url: chrome.runtime.getURL('panel.html') };
  const ask = (message, sender = popup) => new Promise(resolve => listeners.forEach(listener => listener(message, sender, reply => resolve(JSON.parse(JSON.stringify(reply))))));
  assert.deepEqual(await ask({ channel: 'site', host: 'site.test', on: true }), { ok: true });
  await settled();
  assert.deepEqual([...stored.activeSites], ['site.test']);
  assert.deepEqual(put, [[1, 'gallery-content.js']], 'into the site\'s open tab, and no other site\'s');
  assert.notEqual(stored.panelOpen, true, 'the popup is the panel');

  put.length = 0;
  for (const callback of loaded) callback(7, { status: 'complete' }, { id: 7, url: 'https://site.test/b' });
  for (const callback of loaded) callback(8, { status: 'complete' }, { id: 8, url: 'https://other.test/b' });
  for (const callback of loaded) callback(9, { status: 'loading' }, { id: 9, url: 'https://site.test/c' });
  await settled();
  assert.deepEqual(put, [[7, 'gallery-content.js']], 'a page of the site, once loaded; no page of a site that is off');

  assert.deepEqual(await ask({ channel: 'site', host: 'site.test', on: false }), { ok: true });
  put.length = 0;
  for (const callback of loaded) callback(7, { status: 'complete' }, { id: 7, url: 'https://site.test/b' });
  await settled();
  assert.deepEqual(put, []);
  assert.match((await ask({ channel: 'panel-window', open: true })).error, /no window of its own/);
});
