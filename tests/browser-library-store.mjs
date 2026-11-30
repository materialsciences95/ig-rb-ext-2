// The library's IndexedDB writes (src/lib/library/store.ts, deep review of 4.101.0 M4): a write puts
// only the lists that changed, so a collect (the detected list alone) no longer writes the saved and
// blocked lists again. store.ts alone, bundled into a page; each put's key and size is recorded.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { chromium } from '../packages/browser-guard/testing/extensionBrowser.mjs';

const bundle = (await build({
  stdin: { contents: `export * from './src/lib/library/store';`, resolveDir: '.', loader: 'ts' },
  bundle: true, write: false, format: 'iife', globalName: 'store',
})).outputFiles[0].text;

const browser = await chromium.launch({ executablePath: process.env.CHROME_EXECUTABLE });
const page = await browser.newPage();
await page.route('**/*', route => route.fulfill({ contentType: 'text/html', body: '<!DOCTYPE html><title>store</title>' }));

try {
  await page.goto('https://store.test/');
  await page.addScriptTag({ content: bundle });
  const result = await page.evaluate(async () => {
    const item = (kind, i) => ({ id: `${kind}${i}`, mediaUrl: `https://example.com/${kind}/${i}.jpg`, caption: 'A caption of the kind a post has. '.repeat(4) });
    const items = (kind, n) => Array.from({ length: n }, (_, i) => item(kind, i));
    // A library stored whole under one key, as before: read as it is.
    const old = { version: 4, revision: 1, detected: items('d', 2000), saved: items('s', 1500), blocked: Array.from({ length: 5000 }, (_, i) => `https://example.com/b/${i}.jpg`) };
    await new Promise(done => {
      const request = indexedDB.open('media-library', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('library');
      request.onsuccess = () => {
        const tx = request.result.transaction('library', 'readwrite');
        tx.objectStore('library').put(old, 'state');
        tx.oncomplete = () => { request.result.close(); done(); };
      };
    });
    const puts = [];
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, key) {
      puts.push([key, JSON.stringify(value).length]);
      return put.call(this, value, key);
    };
    const loaded = await store.loadLibrary();
    const first = await (async () => { puts.length = 0; await store.saveLibrary({ ...loaded, revision: 2 }); return [...puts]; })();
    // A collect: the detected list changes, nothing else.
    const collected = { ...loaded, revision: 3, detected: [...loaded.detected.slice(1), item('d', 2000)] };
    puts.length = 0;
    await store.saveLibrary(collected);
    const collect = [...puts];
    // A save: the saved list changes.
    puts.length = 0;
    await store.saveLibrary({ ...collected, revision: 4, saved: [...collected.saved, item('s', 1500)] });
    const save = [...puts];
    const back = await store.loadLibrary();
    return { first, collect, save, back: { revision: back.revision, detected: back.detected.length, saved: back.saved.length, blocked: back.blocked.length, last: back.saved.at(-1).id } };
  });
  const bytes = puts => puts.reduce((sum, [, size]) => sum + size, 0);
  console.log(`browser-library-store: first write ${bytes(result.first)} characters, a collect ${bytes(result.collect)}, a save ${bytes(result.save)}`);
  assert.deepEqual(result.first.map(([key]) => key).sort(), ['blocked', 'detected', 'saved', 'state'], 'the first write splits a library stored whole');
  assert.deepEqual(result.collect.map(([key]) => key).sort(), ['detected', 'state'], 'a collect writes the detected list, not the saved and blocked lists');
  assert.deepEqual(result.save.map(([key]) => key).sort(), ['saved', 'state'], 'a save writes the saved list alone');
  assert.ok(result.collect.find(([key]) => key === 'state')[1] < 200, 'the rest of the state is small');
  assert.deepEqual(result.back, { revision: 4, detected: 2000, saved: 1501, blocked: 5000, last: 's1500' }, 'read back whole');
  console.log('browser-library-store: ok');
} finally {
  await browser.close();
}
