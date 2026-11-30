// One tab of a site holds the extension at a time (src/lib/siteTab.ts): a second tab of the site
// takes it, the first rests (nothing of the extension in its page, its scan's findings let go)
// and takes it back when its window gets the focus or the pointer is on its page; a tab of another site is left alone. Run
// like browser-smoke.mjs, after `npm run build:test`.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { activate } from './activate.mjs';
import { launchWithExtension } from '../packages/browser-guard/testing/extensionBrowser.mjs';

const IMAGES = 1000;
const server = createServer((request, response) => {
  if (request.url.endsWith('.jpg')) {
    response.setHeader('Content-Type', 'image/svg+xml');
    return void response.end('<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#6778cd"/></svg>');
  }
  response.setHeader('Content-Type', 'text/html');
  response.end('<title>List</title><body style="margin:40px">' + Array.from({ length: IMAGES }, (_, at) =>
    `<a href="/watch/${at}"><img src="/pictures/of-a-list-as-sites-have-them/${at}-320x180.jpg" width="320" height="180"></a>`).join(' ') + '</body>');
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const port = server.address().port;
const base = `http://127.0.0.1:${port}`;

const context = await launchWithExtension('dist-test', { viewport: { width: 1280, height: 800 } });
try {
  const worker = await activate(context);
  await worker.evaluate(() => chrome.storage.local.set({ galleryAutoScan: true }));

  const sessions = new Map();
  /** A tab whose focus is the browser's to give: Playwright otherwise has every page focused at once, and none ever told so. */
  const open = async url => {
    const page = await context.newPage();
    const session = await context.newCDPSession(page);
    await session.send('Emulation.setFocusEmulationEnabled', { enabled: false });
    sessions.set(page, session);
    await page.goto(url);
    return page;
  };
  const heap = async page => {
    await sessions.get(page).send('HeapProfiler.collectGarbage');
    return (await sessions.get(page).send('Runtime.getHeapUsage')).usedSize;
  };
  const button = page => page.getByTitle('Open Gallery Collector');
  const host = page => page.locator('#gallery-collector-root');
  const rests = async (page, message) => {
    await host(page).waitFor({ state: 'detached' });
    assert.equal(await page.evaluate(() => document.documentElement.childElementCount), 2, message); // head and body: nothing of the extension's
  };

  // The same page under a name the extension is off for, to tell its share of the heap.
  // Hovered as the first tab will be: what the test's own selectors load into a page is in both.
  const other = await open(`http://localhost:${port}/`);
  await other.locator('img').first().hover();
  await other.getByTitle('Save thumbnail and its link').waitFor({ state: 'detached' });
  await other.waitForTimeout(1000);
  const without = await heap(other);
  const first = await open(`${base}/`);
  await button(first).waitFor();
  // Its auto scan found the page's pictures: + is offered on one.
  await first.locator('img').first().hover();
  await first.getByTitle('Save thumbnail and its link').waitFor();
  await first.waitForTimeout(1500);
  const inUse = (await heap(first)) - without;

  // A second tab of the site takes it: the first rests, and lets go of what it held.
  const second = await open(`${base}/`);
  await button(second).waitFor();
  await rests(first, 'the first tab rests once a second of its site is in use');
  await first.waitForTimeout(500);
  const resting = (await heap(first)) - without;
  assert.ok(resting < inUse * 0.75, `a resting tab holds ${(resting / 1e6).toFixed(1)} MB of the extension's, in use ${(inUse / 1e6).toFixed(1)} MB`);

  // A tab of another site turned on takes nothing from this one's.
  await activate(context, 'localhost');
  await button(other).waitFor();
  await second.waitForTimeout(500);
  assert.equal(await host(second).count(), 1, 'another site\'s tab leaves this site\'s tab in use');

  // The first tab's window takes the focus: it is the site's tab again, as a page just loaded is, and the second rests.
  await first.bringToFront();
  await button(first).waitFor();
  await rests(second, 'the second tab rests once the first is used again');
  await first.mouse.move(0, 0);
  await first.locator('img').nth(1).hover();
  await first.getByTitle('Save thumbnail and its link').waitFor();
  // The pointer on the second tab's page (a window beside the focused one) brings it back there.
  await second.mouse.move(200, 200);
  await button(second).waitFor();
  await rests(first, 'the first tab rests once the pointer is on the second');
  assert.equal(await host(other).count(), 1, 'the other site\'s tab was in use throughout');

  // Turned off, a resting tab is done too: focused or pointed at, it stays empty.
  await worker.evaluate(() => globalThis.deactivateSite('127.0.0.1'));
  await host(second).waitFor({ state: 'detached' });
  await first.bringToFront();
  await first.mouse.move(300, 300);
  await first.waitForTimeout(500);
  assert.equal(await host(first).count(), 0, 'a resting tab of a site turned off stays empty when used');

  console.log(`PASS: one tab of a site holds the extension: a resting tab ${(resting / 1e6).toFixed(1)} MB of it, in use ${(inUse / 1e6).toFixed(1)} MB (${IMAGES} pictures scanned); focus or the pointer brings it back; another site's tab is left alone.`);
} finally {
  await context.close();
  server.close();
}
