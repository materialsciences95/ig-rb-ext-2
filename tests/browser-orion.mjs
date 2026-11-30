// The popup build (scripts/orion.mjs, for Orion on a phone), in Chromium: the toolbar
// button's popup is the panel, turns a site on and off, and the worker puts the scripts
// into each page as it loads, registering none. Chromium has the APIs Orion may lack, so
// this is the build's own logic only; the worker without those APIs is in
// tests/orion.test.mjs. Run after `npm run build:test && node scripts/orion.mjs dist-test dist-orion-test`.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { launchWithExtension } from '../packages/browser-guard/testing/extensionBrowser.mjs';

const server = createServer((request, response) => {
  if (request.url.endsWith('.jpg')) {
    response.setHeader('Content-Type', 'image/svg+xml');
    return void response.end('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"><rect width="640" height="480" fill="#888"/></svg>');
  }
  response.setHeader('Content-Type', 'text/html');
  response.end(`<title>Orion ${request.url}</title><body><img src="/cat.jpg" width="300" height="200"></body>`);
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const base = `http://127.0.0.1:${server.address().port}`;
const context = await launchWithExtension('dist-orion-test', { viewport: { width: 390, height: 844 } });
const inPage = page => page.locator('#gallery-collector-root');
try {
  const isExtension = worker => worker.url().startsWith('chrome-extension://');
  const worker = context.serviceWorkers().find(isExtension) ?? await context.waitForEvent('serviceworker', { predicate: isExtension });
  const page = await context.newPage();
  await page.goto(`${base}/a`);
  assert.equal(await inPage(page).count(), 0, 'nothing in the page of a site that is off');

  // The popup is panel.html in the browser's window; a test can't press the toolbar button, so it is
  // opened as a tab behind the page: the same page of the extension, the same window and active tab.
  const opened = context.waitForEvent('page');
  await worker.evaluate(() => chrome.tabs.create({ url: chrome.runtime.getURL('panel.html'), active: false }));
  const popup = await opened;
  assert.equal((await worker.evaluate(() => chrome.runtime.getManifest())).action.default_popup, 'panel.html');
  await popup.getByText('Not on for 127.0.0.1.').waitFor();
  assert.equal((await worker.evaluate(() => chrome.storage.local.get('panelHome'))).panelHome, 'page', 'no window to live in: the page\'s button opens the panel in the page');
  // What the browser lacks is said in the popup (a phone shows no console). This build asks for no downloads.
  await popup.getByText('This browser lacks 1 of the extension\'s APIs').click();
  await popup.getByText('downloads.download (files open in a tab, to save from there)').waitFor();

  await popup.getByRole('button', { name: 'turn on' }).click();
  await inPage(page).waitFor({ state: 'attached' });
  await popup.getByText('On for 127.0.0.1.').waitFor();
  await popup.getByRole('button', { name: 'scan', exact: true }).waitFor();
  assert.deepEqual(await worker.evaluate(() => chrome.scripting.getRegisteredContentScripts()), [], 'no script registered: the worker puts them in');
  assert.equal((await worker.evaluate(() => chrome.storage.local.get('panelOpen'))).panelOpen ?? false, false, 'the popup is the panel: the page\'s own stays closed');
  assert.ok(await page.getByTitle('Open Gallery Collector').isVisible(), 'the page has its button');

  // A later page of the site gets the scripts as it loads, and the popup shows it.
  await page.goto(`${base}/b`);
  await inPage(page).waitFor({ state: 'attached' });
  await popup.getByText('On for 127.0.0.1.').waitFor();
  // The page's panel has no window to move into.
  await page.getByTitle('Open Gallery Collector').click();
  await page.getByRole('button', { name: '⋯' }).click();
  await page.getByRole('button', { name: /Transparent when idle/ }).waitFor();
  assert.equal(await page.getByRole('button', { name: /Open in new window/ }).count(), 0);

  // Off again, from the popup: the page drops it, and a later page gets nothing.
  await popup.getByRole('button', { name: 'turn off' }).click();
  await inPage(page).waitFor({ state: 'detached' });
  await popup.getByText('Not on for 127.0.0.1.').waitFor();
  await page.goto(`${base}/c`);
  await page.waitForTimeout(1000);
  assert.equal(await inPage(page).count(), 0, 'off: a later page of the site gets no script');
  console.log('browser-orion: ok');
} finally {
  await context.close();
  server.close();
}
