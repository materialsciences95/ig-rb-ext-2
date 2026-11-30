// Turned off mid-action: a page action still running when the site is turned off (the toolbar
// button) stops with the panel, and saves nothing (AGENTS.md: nothing on a site that isn't on).
// Save page with "load lazy content" scrolls a page that never ends for up to 10 minutes; Archive X
// and Save slides end the same way (PageActionsProvider's lifetime, src/context/PageActionsContext.tsx).
// Run like browser-smoke.mjs, after `npm run build:test`.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { activate } from './activate.mjs';
import { launchWithExtension } from '../packages/browser-guard/testing/extensionBrowser.mjs';

// A gallery that grows each time it is scrolled near its end, for ever.
const PAGE = `<!DOCTYPE html><title>Endless</title><body>
<div id="list"></div>
<script>
const list = document.getElementById('list');
let rows = 0;
const more = () => { for (let i = 0; i < 20; i++) { const p = document.createElement('p'); p.style.height = '120px'; p.textContent = 'Row ' + rows++; list.append(p); } };
more();
addEventListener('scroll', () => { if (scrollY + innerHeight > document.body.scrollHeight - 400) more(); });
</script></body>`;
const server = createServer((_request, response) => {
  response.setHeader('Content-Type', 'text/html');
  response.end(PAGE);
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const base = `http://127.0.0.1:${server.address().port}`;

const context = await launchWithExtension('dist-test', { viewport: { width: 1280, height: 800 } });
try {
  const worker = await activate(context);
  const page = await context.newPage();
  const downloads = [];
  page.on('download', download => downloads.push(download.suggestedFilename()));
  await page.goto(`${base}/endless`);
  await page.getByTitle('Open Gallery Collector').click();
  await page.getByRole('button', { name: 'html', exact: true }).click();
  await page.getByRole('button', { name: 'Save page (.html)', exact: true }).click();
  // Under way: the page is being scrolled, screen by screen.
  await page.waitForFunction(() => window.scrollY > 1500, null, { timeout: 30000 });

  await worker.evaluate(() => globalThis.deactivateSite('127.0.0.1'));
  await page.locator('#gallery-collector-root').waitFor({ state: 'detached' });
  // A step under way may finish; after that the page is left where it is.
  await page.waitForTimeout(3500);
  const stoppedAt = await page.evaluate(() => window.scrollY);
  await page.waitForTimeout(4000);
  assert.equal(await page.evaluate(() => window.scrollY), stoppedAt, 'turned off, the page is scrolled no further');
  assert.deepEqual(downloads, [], 'turned off, nothing is saved');
  console.log('A page action stops, and saves nothing, when its site is turned off.');
} finally {
  await context.close();
  server.close();
}
