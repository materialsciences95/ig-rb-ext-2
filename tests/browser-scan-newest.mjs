// With Auto on, a press of scan makes what it finds the newest batch, seen before or not:
// Auto finds new media as the page adds it, so a scan finds nothing new, yet the user asked
// to see what the page has. What passes the filter shows it and +new saves it. Run like
// browser-smoke.mjs, after `npm run build:test`.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { activate } from './activate.mjs';
import { launchWithExtension } from '../packages/browser-guard/testing/extensionBrowser.mjs';

const img = name => `<img src="/${name}.jpg" width="320" height="240">`;
const server = createServer((request, response) => {
  if (request.url.endsWith('.jpg')) {
    response.setHeader('Content-Type', 'image/svg+xml');
    return void response.end('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"><rect width="640" height="480" fill="#6778cd"/></svg>');
  }
  response.setHeader('Content-Type', 'text/html');
  response.end(`<title>Scan</title><body>${img('apple')}${img('berry')}${img('cherry')}</body>`);
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const context = await launchWithExtension('dist-test', { viewport: { width: 1280, height: 900 } });
try {
  const worker = await activate(context);
  await worker.evaluate(() => chrome.storage.local.set({ galleryAutoScan: true }));
  const page = await context.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByTitle('Open Gallery Collector').click();
  const cards = page.locator('#gallery-collector-root a[aria-label="Open media"]');
  const newest = () => page.locator('#gallery-collector-root .card--new a[aria-label="Open media"]')
    .evaluateAll(links => links.map(link => new URL(link.href).pathname).sort());
  const until = async (check, message) => {
    for (let tries = 0; tries < 60 && !await check(); tries++) await page.waitForTimeout(100);
    assert.ok(await check(), message);
  };
  await until(async () => await cards.count() === 3, 'Auto finds the page\'s images');
  await page.waitForTimeout(2500); // past the newest batch's window

  // Auto marks only what is new.
  await page.evaluate(html => document.body.insertAdjacentHTML('beforeend', html), img('damson'));
  await until(async () => JSON.stringify(await newest()) === '["/damson.jpg"]', 'Auto marks only the new image');

  // A press of scan: everything it found is the newest batch, though Auto had seen it all.
  await page.waitForTimeout(2500);
  await page.getByRole('button', { name: 'scan', exact: true }).click();
  await until(async () => (await newest()).length === 4, 'scan makes what it found the newest batch');
  assert.deepEqual(await newest(), ['/apple.jpg', '/berry.jpg', '/cherry.jpg', '/damson.jpg']);

  // Filtered, only what passes shows; +new saves those.
  await page.getByPlaceholder('filter').fill('rr');
  await until(async () => await cards.count() === 2, 'the filter narrows the list');
  assert.deepEqual(await newest(), ['/berry.jpg', '/cherry.jpg']);
  await page.getByTitle('Save the newest batch (Ctrl+Space)').click();
  await page.getByPlaceholder('filter').fill('');
  await page.getByRole('button', { name: /^saved/ }).click();
  const saved = page.locator('#gallery-collector-root section.box').filter({ has: page.getByTitle('Saved media: export, import, clear') })
    .locator('a[aria-label="Open media"]');
  await until(async () => await saved.count() === 2, '+new saves the filtered newest');
  assert.deepEqual((await saved.evaluateAll(links => links.map(link => new URL(link.href).pathname))).sort(), ['/berry.jpg', '/cherry.jpg']);
  console.log('PASS: with Auto on, a press of scan makes what it found the newest batch, seen before or not; the filter decides what shows and +new saves.');
} finally {
  await context.close();
  server.close();
}
