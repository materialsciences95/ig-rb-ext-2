// A tab without a panel holds the saved list's index, not its items: its thumbnail overlay still
// marks what is saved, saves and removes through it (the worker turns the index's ids back into
// the items'), and opening the panel there brings the items. Run like browser-smoke.mjs, after
// `npm run build:test`.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { activate } from './activate.mjs';
import { launchWithExtension } from '../packages/browser-guard/testing/extensionBrowser.mjs';

const server = createServer((request, response) => {
  if (request.url.endsWith('.jpg')) {
    response.setHeader('Content-Type', 'image/svg+xml');
    return void response.end('<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#6778cd"/></svg>');
  }
  response.setHeader('Content-Type', 'text/html');
  response.end('<title>List</title><body style="margin:40px">'
    + '<a href="/watch/1"><img src="/one.jpg" width="320" height="180"></a> <a href="/watch/2"><img src="/two.jpg" width="320" height="180"></a></body>');
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const base = `http://127.0.0.1:${server.address().port}`;

const context = await launchWithExtension('dist-test', { viewport: { width: 1280, height: 800 } });
try {
  const worker = await activate(context);
  const savedPages = () => worker.evaluate(async () => {
    const database = await new Promise((done, failed) => {
      const request = indexedDB.open('media-library', 1);
      request.onsuccess = () => done(request.result);
      request.onerror = () => failed(request.error);
    });
    const saved = await new Promise(done => {
      const read = database.transaction('library').objectStore('library').get('saved');
      read.onsuccess = () => done(read.result);
    });
    database.close();
    return (saved ?? []).map(item => new URL(item.linkUrl).pathname).sort();
  });

  const page = await context.newPage();
  await page.goto(`${base}/`);
  await page.getByTitle('Open Gallery Collector').waitFor();
  const save = page.getByTitle('Save thumbnail and its link');
  const savedMark = page.getByTitle('Remove from Saved').and(page.getByText('✓', { exact: true }));
  const hover = async at => {
    await page.mouse.move(0, 0);
    await page.locator('img').nth(at).hover();
  };

  // No panel here: + saves, and the index the tab is sent marks it saved.
  await hover(0);
  await save.click();
  await savedMark.waitFor();
  await hover(1);
  await save.click();
  await savedMark.waitFor();
  assert.deepEqual(await savedPages(), ['/watch/1', '/watch/2']);
  // ✓ removes it, named by the index's id: the worker finds the item.
  await hover(0);
  await savedMark.click();
  await save.waitFor();
  for (let tries = 0; tries < 30 && (await savedPages()).length > 1; tries++) await page.waitForTimeout(100);
  assert.deepEqual(await savedPages(), ['/watch/2'], 'removed through the index');

  // Opened here, the panel holds the items: the saved list shows the one left.
  await page.getByTitle('Open Gallery Collector').click();
  await page.getByRole('button', { name: /^saved/ }).click();
  await page.getByRole('tab', { name: 'saved 1', exact: true }).waitFor();
  await page.locator('#gallery-collector-root section.box a[aria-label="Open media"][href$="/two.jpg"]').waitFor();
  // Closed again, the tab goes back to the index, and still marks what is saved.
  await page.locator('#gallery-collector-root [data-panel]').getByTitle('Close', { exact: true }).last().click(); // the panel's own (the saved list's comes first)
  await hover(1);
  await savedMark.waitFor();
  await hover(0);
  await save.waitFor();
} finally {
  await context.close();
}

// What a tab without a panel costs doesn't grow with the saved list: 1,500 saved items (and
// 5,000 blocked) add about their index to its heap, where the items once added 4-5 MB.
const big = await launchWithExtension('dist-test', { viewport: { width: 1280, height: 800 } });
try {
  const worker = await activate(big);
  const caption = 'A caption of the kind a post has. '.repeat(36); // about 1.2 KB, as a long post's
  await worker.evaluate(async state => {
    const database = await new Promise((done, failed) => {
      const request = indexedDB.open('media-library', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('library');
      request.onsuccess = () => done(request.result);
      request.onerror = () => failed(request.error);
    });
    await new Promise(done => {
      const transaction = database.transaction('library', 'readwrite');
      transaction.objectStore('library').put(state, 'state');
      transaction.oncomplete = done;
    });
    database.close();
  }, { version: 3, revision: 1, detected: [], blocked: Array.from({ length: 5000 }, (_, at) => `${base}/blocked/${at}.jpg`),
    saved: Array.from({ length: 1500 }, (_, at) => ({ id: `page:${base}/watch/${at}`, mediaUrl: `${base}/t${at}.jpg`, postUrl: `${base}/`,
      linkUrl: `${base}/watch/${at}`, title: `Saved ${at}`, caption, source: 'gallery', isVideo: false, username: null })) });
  const heap = async page => {
    const session = await big.newCDPSession(page);
    await session.send('HeapProfiler.collectGarbage');
    return (await session.send('Runtime.getHeapUsage')).usedSize;
  };
  // The same page, the extension off (another address, the same server) and on.
  const off = await big.newPage();
  await off.goto(`http://localhost:${server.address().port}/`);
  await off.waitForTimeout(1500);
  const page = await big.newPage();
  await page.goto(`${base}/`);
  await page.getByTitle('Open Gallery Collector').waitFor();
  // Its thumbnail of /watch/1, saved, is marked so from the index once it came.
  await page.mouse.move(0, 0);
  await page.locator('img').first().hover();
  await page.getByTitle('Remove from Saved').and(page.getByText('✓', { exact: true })).waitFor();
  await page.waitForTimeout(1500);
  const added = (await heap(page)) - (await heap(off));
  assert.ok(added < 3e6, `the extension adds ${(added / 1e6).toFixed(1)} MB to a tab without a panel, with 1,500 saved`);
  console.log(`PASS: a tab without a panel marks, saves and removes through the saved list's index; its panel, opened, holds the items; with 1,500 saved it adds ${(added / 1e6).toFixed(1)} MB.`);
} finally {
  await big.close();
  server.close();
}
