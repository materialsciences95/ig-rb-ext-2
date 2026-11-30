// A large saved list keeps pages fast: past its limit the worker archives its oldest items,
// which no tab is sent and no card renders, the archived tab lists as text (no media loaded),
// restore brings back, and the saved list's export still carries. Before this version first
// wrote the library it kept a copy, offered in the menu. Run like browser-smoke.mjs, after
// `npm run build:test`.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { activate } from './activate.mjs';
import { launchWithExtension } from '../packages/browser-guard/testing/extensionBrowser.mjs';

const ARCHIVE_AT = 1500;
const ARCHIVE_KEEP = 1000;
const requested = [];
const server = createServer((request, response) => {
  requested.push(request.url);
  if (request.url.endsWith('.jpg')) {
    response.setHeader('Content-Type', 'image/svg+xml');
    return void response.end('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"><rect width="640" height="480" fill="#6778cd"/></svg>');
  }
  response.setHeader('Content-Type', 'text/html');
  response.end('<title>Archive</title><body><img src="/newest.jpg" width="320" height="240"></body>');
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const base = `http://127.0.0.1:${server.address().port}`;
const savedItem = name => ({ id: `file:${base}/${name}.jpg`, mediaUrl: `${base}/${name}.jpg`, postUrl: `${base}/album`, source: 'gallery', isVideo: false, username: null });

const context = await launchWithExtension('dist-test', { viewport: { width: 1280, height: 900 } });
try {
  const worker = await activate(context);
  // A library from before this version: as many saved items as the list may hold.
  await worker.evaluate(async library => {
    const database = await new Promise((done, failed) => {
      const request = indexedDB.open('media-library', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('library');
      request.onsuccess = () => done(request.result);
      request.onerror = () => failed(request.error);
    });
    await new Promise(done => {
      const transaction = database.transaction('library', 'readwrite');
      transaction.objectStore('library').put(library, 'state');
      transaction.oncomplete = done;
    });
    database.close();
    await chrome.storage.local.set({ libraryBuiltWith: '4.0.0', panelHeight: 800 });
  }, { version: 3, revision: 1, detected: [], blocked: [], saved: Array.from({ length: ARCHIVE_AT }, (_, at) => savedItem(`old${at}`)) });

  const page = await context.newPage();
  await page.goto(`${base}/`);
  await page.getByTitle('Open Gallery Collector').click();
  await page.getByRole('button', { name: 'scan', exact: true }).click();
  // One more saved: past the limit, the oldest are archived.
  const card = page.locator('#gallery-collector-root .card').filter({ has: page.locator('a[aria-label="Open media"][href$="/newest.jpg"]') });
  await card.getByRole('button', { name: 'Add to Saved' }).click();
  await page.getByRole('button', { name: /^saved/ }).click();
  const archived = ARCHIVE_AT + 1 - ARCHIVE_KEEP;
  const tab = name => page.getByRole('tab', { name, exact: true });
  await tab(`saved ${ARCHIVE_KEEP}`).waitFor({ timeout: 10000 });
  // The title and the button count them all; the tabs are the parts.
  await page.getByText(`Saved (${ARCHIVE_AT + 1}, ${archived} archived)`).waitFor();
  await page.getByRole('button', { name: `saved ${ARCHIVE_AT + 1}`, exact: true }).waitFor();

  // The archived tab: text rows, newest first, a page at a time; none of their media is loaded.
  const before = requested.length;
  await tab(`archived ${archived}`).click();
  const rows = page.getByRole('button', { name: 'Pull out to saved', exact: true });
  await rows.first().waitFor();
  assert.equal(await rows.count(), 50);
  assert.equal(await page.locator('#gallery-collector-root a[href$="/old0.jpg"]').count(), 0, 'newest first: the oldest is a page away');
  await page.getByRole('button', { name: `more (${archived - 50})` }).waitFor();
  await page.waitForTimeout(500);
  assert.ok(!requested.slice(before).some(url => /\/old\d+\.jpg/.test(url)), 'no archived media loaded');
  // The panel's filter field narrows the archive too (the worker filters it); × empties it.
  await page.getByLabel('Filter every list').fill('old17.jpg');
  await page.getByText(`1 of ${archived} shown: filtered`).waitFor();
  assert.equal(await rows.count(), 1);
  await page.getByRole('button', { name: 'Clear the filter' }).click();
  await page.getByRole('button', { name: `more (${archived - 50})` }).waitFor();
  assert.equal(await rows.count(), 50);

  // Restore one: back in the saved list, newest.
  const restoredName = await page.locator('#gallery-collector-root .card a[title]').first().getAttribute('title');
  await rows.first().click();
  await tab(`archived ${archived - 1}`).waitFor();
  await tab(`saved ${ARCHIVE_KEEP + 1}`).waitFor();

  // The saved list's export carries the archive.
  const download = page.waitForEvent('download');
  await page.getByTitle('Saved media: export, import, clear').click();
  await page.getByRole('button', { name: 'Details (.json)' }).click();
  const exported = JSON.parse(await readFile(await (await download).path(), 'utf8'));
  assert.equal(exported.length, ARCHIVE_AT + 1);
  assert.ok(exported.some(item => item.mediaUrl === `${base}/old0.jpg`) && exported.some(item => item.mediaUrl === restoredName));

  // The copy this version kept before it first wrote the library.
  await page.getByTitle('Saved media: export, import, clear').click();
  await page.getByRole('button', { name: new RegExp(`^Before \\d+\\.\\d+\\.\\d+: ${ARCHIVE_AT} item\\(s\\)`) }).waitFor();
  // How many to keep is a choice in the menu: lowered, the oldest go at once, down to two thirds of it.
  const archiveAt = page.getByRole('combobox', { name: 'Archive past' });
  assert.equal(await archiveAt.inputValue(), String(ARCHIVE_AT));
  await archiveAt.selectOption('200');
  await tab('saved 133').waitFor({ timeout: 10000 });
  await tab(`archived ${ARCHIVE_AT + 1 - 133}`).waitFor();
  // Never, and restore all (a backup imported, say): every archived item back in the saved list.
  await archiveAt.selectOption('0');
  await page.getByTitle('Saved media: export, import, clear').click(); // closes the menu
  await tab(`archived ${ARCHIVE_AT + 1 - 133}`).click();
  await page.getByRole('button', { name: `pull all out (${ARCHIVE_AT + 1 - 133})` }).click();
  await tab(`saved ${ARCHIVE_AT + 1}`).waitFor({ timeout: 10000 });
  console.log('PASS: a large saved list archives its oldest (not sent to tabs, listed as text, no media loaded), restore brings one back, the export carries them, a backup is kept before a new version writes, how many to keep is chosen in the menu, and restore all brings every one back.');
} finally {
  await context.close();
  server.close();
}
