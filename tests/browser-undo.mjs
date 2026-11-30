// One undo for what takes things out (deep review F2): × on a detected card, remove on a saved
// card, unblocking (one, or all) and the queue's clear each offer "undo" for a few seconds, which puts
// back exactly what went, where it was; only the user's own click undoes. The import's archived
// items are listed on top of the archived tab (F3). Run like browser-smoke.mjs, after `npm run build:test`.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { activate } from './activate.mjs';
import { launchWithExtension } from '../packages/browser-guard/testing/extensionBrowser.mjs';

const server = createServer((request, response) => {
  if (request.url.endsWith('.jpg')) {
    response.setHeader('Content-Type', 'image/svg+xml');
    return void response.end('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"><rect width="640" height="480" fill="#6778cd"/></svg>');
  }
  response.setHeader('Content-Type', 'text/html');
  response.end('<title>Undo</title><body><p>A page</p></body>');
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const base = `http://127.0.0.1:${server.address().port}`;
const media = name => ({ mediaUrl: `${base}/${name}.jpg`, postUrl: `${base}/`, title: name, source: 'gallery', isVideo: false, username: null, width: 640, height: 480 });
const detected = ['apple', 'berry', 'cherry'].map((name, at) => ({ ...media(name), detectedAt: 1000 + at }));
const saved = ['one', 'two', 'three'].map(name => ({ ...media(name), id: `file:${base}/${name}.jpg` }));
const blocked = [`${base}/gone1.jpg`, `${base}/gone2.jpg`];

const context = await launchWithExtension('dist-test', { viewport: { width: 1280, height: 900 } });
try {
  const worker = await activate(context);
  // The library as the worker stored it.
  const library = async () => ({ state: await worker.evaluate(() => new Promise((done, failed) => {
    const request = indexedDB.open('media-library', 1);
    request.onsuccess = () => {
      // The rest of the state under 'state', each list under a key of its own once written (store.ts, M4).
      const store = request.result.transaction('library').objectStore('library');
      const reads = ['state', 'detected', 'saved', 'blocked'].map(key => store.get(key));
      reads.at(-1).onsuccess = () => {
        request.result.close();
        const [state, ...lists] = reads.map(read => read.result);
        done({ ...state, ...Object.fromEntries(['detected', 'saved', 'blocked'].map((key, at) => [key, lists[at] ?? state?.[key]])) });
      };
      reads.at(-1).onerror = () => failed(reads.at(-1).error);
    };
    request.onerror = () => failed(request.error);
  })) });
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
  }, { version: 4, revision: 1, detected, blocked, saved });

  const page = await context.newPage();
  await page.goto(`${base}/`);
  await page.getByTitle('Open Gallery Collector').click();
  const root = page.locator('#gallery-collector-root');
  const cards = root.locator('a[aria-label="Open media"]');
  await page.waitForFunction(() => document.getElementById('gallery-collector-root').shadowRoot.querySelectorAll('a[aria-label="Open media"]').length === 3);
  const undoRow = root.locator('[data-undo]');
  const until = async (check, message) => {
    for (let tries = 0; tries < 60 && !await check(); tries++) await page.waitForTimeout(100);
    assert.ok(await check(), message);
  };
  const detectedNow = async () => (await library()).state.detected.map(item => item.title);

  // × on berry: gone and blocked; undo brings it back between apple and cherry, unblocked.
  const berry = root.locator('.card').filter({ has: page.locator(`a[href="${base}/berry.jpg"]`) });
  await berry.getByTitle(/^Remove and block from future scans/).click();
  await undoRow.getByText('Removed 1: scans skip it').waitFor();
  assert.deepEqual(await detectedNow(), ['apple', 'cherry']);
  assert.ok((await library()).state.blocked.includes(`${base}/berry.jpg`));
  // A page's own click on undo is not the user's: nothing comes back.
  await page.evaluate(() => [...document.getElementById('gallery-collector-root').shadowRoot.querySelectorAll('[data-undo] button')]
    .find(button => button.textContent === 'undo').click());
  await page.waitForTimeout(300);
  assert.deepEqual(await detectedNow(), ['apple', 'cherry'], 'an untrusted click undoes nothing');
  await undoRow.getByRole('button', { name: 'undo' }).click();
  await until(async () => JSON.stringify(await detectedNow()) === '["apple","berry","cherry"]', 'undo puts berry back where it was');
  assert.deepEqual((await library()).state.blocked, blocked, 'and unblocks it alone');
  await until(async () => await cards.count() === 3, 'its card shows again');
  assert.equal(await undoRow.count(), 0, 'the row goes once undone');

  // remove on a saved card: back in its place in the saved list.
  await page.getByRole('button', { name: /^saved/ }).click();
  await page.getByRole('tab', { name: 'saved 3' }).waitFor();
  const savedNow = async () => (await library()).state.saved.map(item => item.title);
  const two = root.locator('section.box .card').filter({ has: page.locator(`a[href="${base}/two.jpg"]`) });
  await two.getByRole('button', { name: 'Remove from Saved' }).click();
  await undoRow.getByText('Removed 1 from saved').waitFor();
  assert.deepEqual(await savedNow(), ['one', 'three']);
  await undoRow.getByRole('button', { name: 'undo' }).click();
  await until(async () => JSON.stringify(await savedNow()) === '["one","two","three"]', 'undo puts the saved item back in its place');

  // Unblock one of what × removed, in its list; then all, and undo that: blocked again.
  await page.getByTitle('Saved media: export, import, clear').click();
  await page.getByText('Removed with × (2): unblock…').click();
  const list = root.getByLabel('Removed with ×');
  await list.getByTitle(`Scans find ${base}/gone1.jpg again`).click();
  await until(async () => JSON.stringify((await library()).state.blocked) === JSON.stringify([`${base}/gone2.jpg`]), 'unblock takes out that one alone');
  await undoRow.getByText('Unblocked 1: scans find it again').waitFor();
  await undoRow.getByRole('button', { name: 'undo' }).click();
  await until(async () => (await library()).state.blocked.length === 2, 'undone, it is blocked again');
  await list.getByRole('button', { name: 'unblock all' }).click();
  await until(async () => (await library()).state.blocked.length === 0, 'unblock all empties it');
  await undoRow.getByText('Unblocked all 2').waitFor();
  await undoRow.getByRole('button', { name: 'undo' }).click();
  await until(async () => (await library()).state.blocked.length === 2, 'undone, all of them are blocked again');

  // Imported, what goes to the archive is listed on top of the archived tab, to be pulled out.
  const file = JSON.stringify(['fig', 'kiwi'].map(name => ({ mediaUrl: `${base}/${name}.jpg`, postUrl: `${base}/`, title: name })));
  await page.getByTitle('Saved media: export, import, clear').click();
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByText('From files (.json, .html, .txt)…').click()]);
  await chooser.setFiles({ name: 'x-bookmarks.json', mimeType: 'application/json', buffer: Buffer.from(file) });
  const imported = root.locator('[data-just-imported]');
  await imported.getByText('Just imported from x-bookmarks.json (2)').waitFor();
  await imported.getByRole('button', { name: 'pull these out to saved' }).click();
  await until(async () => (await savedNow()).includes('fig') && (await savedNow()).includes('kiwi'), 'pulled out, they are in the saved list');

  // The html menu says what is in it (F4): the button's title names each row, the rows say what they do.
  const html = root.getByRole('button', { name: 'html', exact: true });
  assert.match(await html.getAttribute('title'), /^Save this page, its article, its chat or find its media with yt-dlp/);
  await html.click();
  await root.getByText('Video and sound: yt-dlp', { exact: true }).waitFor();
  await page.keyboard.press('Escape');

  // The queue's clear: undone, every link is back, in its order.
  // With the panel closed, the queue beside the on-page button.
  await worker.evaluate(links => chrome.storage.local.set({ panelOpen: false, linkQueue: links, queueOpen: true, queueHidden: false }),
    ['a', 'b', 'c'].map(name => ({ url: `${base}/${name}` })));
  const queue = root.locator('[data-link-queue]');
  await queue.getByRole('button', { name: /^clear/ }).click();
  const stored = () => worker.evaluate(async () => ((await chrome.storage.local.get('linkQueue')).linkQueue ?? []).map(link => link.url));
  await until(async () => (await stored()).length === 0, 'clear empties the queue');
  await queue.getByText('3 links taken out').waitFor();
  await queue.getByRole('button', { name: 'undo' }).click();
  await until(async () => JSON.stringify(await stored()) === JSON.stringify(['a', 'b', 'c'].map(name => `${base}/${name}`)), 'undo puts the links back');
  console.log('PASS: ×, remove, unblock (one or all) and the queue\'s clear each offer an undo that puts back what went, where it was, on the user\'s click alone; an import\'s archived items are listed on top of the archived tab.');
} finally {
  await context.close();
  server.close();
}
