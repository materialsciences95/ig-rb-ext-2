// The gallery engine's collection keeps what the library can (MAX_DETECTED, 2,000), its oldest going
// first but never what the last scan found (deep review of 4.101.0, M3): before, it kept every URL the
// tab ever found and each scan sent all of it. GalleryEngine alone, bundled into a page.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { chromium } from '../packages/browser-guard/testing/extensionBrowser.mjs';

const bundle = (await build({
  stdin: { contents: `export { GalleryEngine } from './src/lib/GalleryEngine';`, resolveDir: '.', loader: 'ts' },
  bundle: true, write: false, format: 'iife', globalName: 'gallery', logLevel: 'error',
})).outputFiles[0].text;

const browser = await chromium.launch({ executablePath: process.env.CHROME_EXECUTABLE });
const page = await browser.newPage();
await page.route('**/*', route => route.request().url().endsWith('.jpg')
  ? route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="48"><rect width="64" height="48"/></svg>' })
  : route.fulfill({ contentType: 'text/html', body: '<!DOCTYPE html><title>engine</title><body></body>' }));

try {
  await page.goto('https://engine.test/');
  await page.addScriptTag({ content: bundle });
  const result = await page.evaluate(async () => {
    const show = async names => {
      document.body.innerHTML = names.map(name => `<img src="/${name}.jpg" width="64" height="48">`).join('');
      await Promise.all([...document.images].map(img => img.decode().catch(() => {})));
    };
    const name = url => new URL(url).pathname.slice(1, -4);
    const engine = new gallery.GalleryEngine(() => {});
    const options = { gifsOnly: false };
    await show(Array.from({ length: 1500 }, (_, i) => `a${i}`));
    const first = engine.quickScan(options).length;
    // The page moves on (an endless feed): 1,500 others, and the very first picture again.
    await show(['a0', ...Array.from({ length: 1500 }, (_, i) => `b${i}`)]);
    const second = engine.quickScan(options).map(name);
    engine.addExternal(Array.from({ length: 2500 }, (_, i) => ({ url: `https://engine.test/c${i}.mp4`, video: true })));
    const external = engine.getCollectedUrls().map(name);
    return { first, second, external };
  });
  console.log(`browser-engine-cap: ${result.first} after one scan, ${result.second.length} after the second, ${result.external.length} after 2,500 more`);
  assert.equal(result.first, 1500, 'the first scan finds the page\'s pictures');
  assert.equal(result.second.length, 2000, 'the collection keeps what the library can');
  assert.ok(result.second.includes('a0'), 'found again by the last scan, the oldest is kept');
  assert.ok(!result.second.includes('a1') && result.second.includes('a1499'), 'the oldest others go first');
  assert.ok(Array.from({ length: 1500 }, (_, i) => `b${i}`).every(url => result.second.includes(url)), 'everything the last scan found is kept');
  assert.equal(result.external.length, 2000, 'media found outside a scan is capped too');
  assert.equal(result.external.at(-1), 'c2499');
  console.log('browser-engine-cap: ok');
} finally {
  await browser.close();
}
