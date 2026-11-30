// A page showing media that is saved already sets the saved list on it, but never opens it:
// the closed list's toggle counts them, and opened, the list is on their tab, scrolled to the
// item and marked until the user clicks elsewhere; ↑ latest goes back to the newest. Saving
// from the detected list marks nothing. Run like browser-smoke.mjs, after `npm run build:test`.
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
  response.end('<title>Focus</title><body style="margin:0;height:2000px"><p style="margin:40px">A page</p><img src="/match.jpg" width="320" height="240"></body>');
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const base = `http://127.0.0.1:${server.address().port}`;
const savedItem = name => ({ id: `file:${base}/${name}.jpg`, mediaUrl: `${base}/${name}.jpg`, postUrl: `${base}/album`, source: 'gallery', isVideo: false, username: null });

const context = await launchWithExtension('dist-test', { viewport: { width: 1280, height: 900 } });
try {
  const worker = await activate(context);
  // The matching item is the oldest saved: at the bottom of a list that scrolls.
  await worker.evaluate(async library => {
    const database = await new Promise((done, failed) => {
      const request = indexedDB.open('media-library', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('library');
      request.onsuccess = () => done(request.result);
      request.onerror = () => failed(request.error);
    });
    await new Promise(done => {
      const transaction = database.transaction('library', 'readwrite');
      transaction.objectStore('library').put(library.state, 'state');
      transaction.objectStore('library').put(library.archive, 'archive');
      transaction.oncomplete = done;
    });
    database.close();
  }, { state: { version: 3, revision: 1, detected: [], blocked: [], archived: 1, archiveVersion: 1,
    saved: [savedItem('match'), ...Array.from({ length: 60 }, (_, at) => savedItem(`other${at}`))] },
    // An item kept apart, in the archive: saved too.
    archive: [{ ...savedItem('kept-apart'), title: 'Kept apart' }] });

  const page = await context.newPage();
  await page.goto(`${base}/`);
  await page.getByTitle('Open Gallery Collector').click();
  assert.equal(await page.getByRole('tab', { name: 'saved 61', exact: true }).count(), 0, 'the saved list is closed');
  await page.getByRole('button', { name: 'scan', exact: true }).click();

  // The page showed a saved item: the list stays closed, its toggle says so; opened, it is on it, scrolled to and marked.
  const savedList = page.locator('#gallery-collector-root section.box').filter({ has: page.getByTitle('Saved media: export, import, clear') });
  const match = savedList.locator('.card').filter({ has: page.locator(`a[aria-label="Open media"][href="${base}/match.jpg"]`) });
  const toggle = page.getByRole('button', { name: 'saved 62 · 1 here', exact: true });
  await toggle.waitFor({ timeout: 5000 });
  await page.waitForTimeout(300);
  assert.equal(await savedList.count(), 0, 'the page showing a saved item opens nothing');
  await toggle.click();
  await match.waitFor({ timeout: 5000 });
  assert.equal(await page.getByRole('tab', { name: 'saved 61', exact: true }).getAttribute('aria-selected'), 'true');
  await page.waitForTimeout(300);
  assert.match(await match.getAttribute('class'), /card--new/, 'marked');
  const inView = await match.evaluate(card => {
    let list = card.parentElement;
    while (list && getComputedStyle(list).overflowY !== 'auto') list = list.parentElement;
    const box = card.getBoundingClientRect();
    const view = list.getBoundingClientRect();
    return box.top >= view.top - 1 && box.bottom <= view.bottom + 1 && list.scrollTop > 0;
  });
  assert.ok(inView, 'scrolled to it, down the list');
  const latest = page.getByRole('button', { name: 'Back to the latest' });
  await latest.waitFor();

  // A click on it keeps the mark; one elsewhere (here, the page) takes it away.
  await match.locator('.pixel-text').click();
  await page.waitForTimeout(200);
  assert.match(await match.getAttribute('class'), /card--new/, 'a click on it keeps the mark');
  await page.mouse.click(600, 30);
  for (let tries = 0; tries < 30 && /card--new/.test(await match.getAttribute('class')); tries++) await page.waitForTimeout(100);
  assert.doesNotMatch(await match.getAttribute('class'), /card--new/, 'a click elsewhere takes the mark away');

  // ↑ latest: back to the newest, at the top.
  await latest.click();
  await latest.waitFor({ state: 'detached' });
  const top = await savedList.locator('a[aria-label="Open media"]').first().evaluate(link => {
    let list = link.parentElement;
    while (list && getComputedStyle(list).overflowY !== 'auto') list = list.parentElement;
    return { scrollTop: list.scrollTop, first: link.getAttribute('href') };
  });
  assert.deepEqual(top, { scrollTop: 0, first: `${base}/other59.jpg` });

  // Saving from the detected list is no page showing a saved item: nothing opens or is counted.
  await page.getByRole('button', { name: /^saved/ }).first().click(); // close the saved list
  await savedList.waitFor({ state: 'detached' });
  await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<img src="/fresh.jpg" width="320" height="240">'));
  await page.getByRole('button', { name: 'scan', exact: true }).click();
  const fresh = page.locator('#gallery-collector-root .card').filter({ has: page.locator(`a[aria-label="Open media"][href="${base}/fresh.jpg"]`) });
  await fresh.getByRole('button', { name: 'Add to Saved' }).click();
  await fresh.getByRole('button', { name: 'Remove from Saved' }).waitFor();
  await page.waitForTimeout(500);
  assert.equal(await savedList.count(), 0, 'saving opens nothing');
  await page.getByRole('button', { name: 'saved 63', exact: true }).waitFor();

  // An archived item is saved too: the page showing it marks its card saved, and sets the archived tab on it.
  await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<img src="/kept-apart.jpg" width="320" height="240">'));
  await page.getByRole('button', { name: 'scan', exact: true }).click();
  await page.getByRole('button', { name: 'saved 63 · 1 here', exact: true }).click({ timeout: 5000 });
  const archivedRow = savedList.locator('[data-marked]').filter({ hasText: 'Kept apart' });
  await archivedRow.waitFor({ timeout: 5000 });
  assert.equal(await page.getByRole('tab', { name: 'archived 1', exact: true }).getAttribute('aria-selected'), 'true');
  assert.match(await archivedRow.getAttribute('class'), /card--new/);
  const keptCard = page.locator('#gallery-collector-root .card').filter({ has: page.locator(`a[aria-label="Open media"][href="${base}/kept-apart.jpg"]`) });
  await keptCard.getByRole('button', { name: 'Remove from Saved' }).waitFor();
  // Pulled up, still archived, until the user pulls it out.
  await savedList.getByText('On pages lately (1)').waitFor();
  await page.mouse.click(600, 30); // the mark goes; it stays pulled up
  for (let tries = 0; tries < 30 && await savedList.locator('[data-marked]').count(); tries++) await page.waitForTimeout(100);
  assert.equal(await savedList.locator('[data-marked]').count(), 0);
  await savedList.getByText('On pages lately (1)').waitFor();
  assert.equal(await page.getByRole('tab', { name: 'archived 1', exact: true }).count(), 1, 'still archived');
  await savedList.getByRole('button', { name: 'Pull out to saved' }).first().click();
  await page.getByRole('tab', { name: 'archived 0', exact: true }).waitFor({ timeout: 5000 }); // the open tab stays, emptied
  await page.getByRole('tab', { name: 'saved 63', exact: true }).waitFor();
  // Pulled out: no longer pulled up (the archive is read again, so give it a moment).
  await savedList.getByText(/On pages lately/).waitFor({ state: 'detached', timeout: 5000 });
  console.log('PASS: a page showing a saved item opens nothing, the saved toggle counts it, and the list opens on it, scrolled to and marked until a click elsewhere; ↑ latest goes back to the newest; saving opens nothing; archived items count as saved (their card), are pulled up in the archived tab while archived, and pulled out by the user.');
} finally {
  await context.close();
  server.close();
}
