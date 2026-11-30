// A long saved list holds the media of the cards near the screen only: scrolled past, a card lets
// go of its picture or video (a full-size image decoded is tens of MB, a video a player each), and
// takes it again when scrolled back. The bundles are Preact's, not React's. Run like
// browser-smoke.mjs, after `npm run build:test`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { activate } from './activate.mjs';
import { launchWithExtension } from '../packages/browser-guard/testing/extensionBrowser.mjs';

// React's production build links its error decoder; Preact carries none.
for (const bundle of ['content.js', 'gallery-content.js', 'panel.js']) {
  assert.doesNotMatch(readFileSync(`dist-test/${bundle}`, 'utf8'), /reactjs\.org\/docs\/error-decoder/, `${bundle} is built with Preact`);
}

const requested = [];
const server = createServer((request, response) => {
  requested.push(request.url);
  // An original as X's name=orig is (4096 px), and the smaller copy the page showed of it.
  if (request.url.endsWith('.png')) {
    const [width, height] = request.url.includes('/orig') ? [4096, 3072] : [680, 510];
    response.setHeader('Content-Type', 'image/svg+xml');
    return void response.end(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="${width}" height="${height}" fill="#cd6778"/></svg>`);
  }
  if (request.url.endsWith('.jpg')) {
    response.setHeader('Content-Type', 'image/svg+xml');
    return void response.end('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"><rect width="640" height="480" fill="#6778cd"/></svg>');
  }
  response.setHeader('Content-Type', 'text/html');
  response.end('<title>Cards</title><body style="margin:0"><p>A page</p></body>');
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const base = `http://127.0.0.1:${server.address().port}`;
const COUNT = 120;
const saved = Array.from({ length: COUNT }, (_, at) => ({ id: `file:${base}/m${at}.jpg`, mediaUrl: `${base}/m${at}.jpg`, postUrl: `${base}/`,
  title: `Media ${at}`, source: 'gallery', isVideo: false, username: null }));
// Newest, on top: three pictures saved with the smaller copy the page showed (an Archive X file's are so).
const COPIES = 3;
const withCopies = Array.from({ length: COPIES }, (_, at) => ({ id: `file:${base}/orig${at}.png`, mediaUrl: `${base}/orig${at}.png`,
  thumbnailUrl: `${base}/shown${at}.png`, postUrl: `${base}/`, title: `Copy ${at}`, source: 'gallery', isVideo: false, username: null }));

const context = await launchWithExtension('dist-test', { viewport: { width: 1280, height: 800 } });
try {
  const worker = await activate(context);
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
  }, { version: 3, revision: 1, detected: [], blocked: [], saved: [...saved, ...withCopies] });

  const page = await context.newPage();
  await page.goto(`${base}/`);
  await page.getByTitle('Open Gallery Collector').click();
  await page.getByRole('button', { name: /^saved/ }).click();
  await page.getByRole('tab', { name: `saved ${COUNT + COPIES}` }).waitFor();
  const cardSources = () => page.evaluate(() => [...document.getElementById('gallery-collector-root').shadowRoot.querySelectorAll('[aria-label="Open media"] img')]
    .map(image => image.getAttribute('src')));
  const pictures = async () => (await cardSources()).map(src => src.match(/m(\d+)\.jpg$/)?.[1]).filter(Boolean);

  // A picture with a smaller copy: its card draws the copy, never the original (a 4096 px original decoded
  // is about 10 MB for a 60 px card: deep review of 4.101.0, M2), and the original's size is measured once.
  const root = () => page.locator('#gallery-collector-root');
  await root().getByText('4096 × 3072').first().waitFor({ timeout: 10000 });
  const drawn = (await cardSources()).filter(src => src.endsWith('.png'));
  assert.deepEqual(drawn.sort(), withCopies.map(item => item.thumbnailUrl).sort(), 'the cards draw the smaller copies');
  // The copy drawn is not taken for the original's size (it once was, racing the original's measure).
  await page.waitForTimeout(1500);
  assert.equal(await root().getByText('680 × 510').count(), 0, 'the smaller copy\'s size is not the item\'s');
  assert.equal(await root().getByText('4096 × 3072').count(), COPIES, 'each card says its original\'s size');
  await page.waitForFunction(count => document.getElementById('gallery-collector-root').shadowRoot.querySelectorAll('.card').length > count, COPIES);
  assert.ok(requested.filter(url => url.startsWith('/orig')).length <= COPIES * 2, 'each original is asked for to be measured, not again and again');
  // The hover preview shows the original (the thumbnail's, after the pointer rests on it: D4).
  await root().locator('.card').first().locator('[aria-label="Open media"]').hover();
  await page.waitForFunction(() => document.getElementById('gallery-collector-root').shadowRoot.querySelector('img[alt="Larger media preview"]')?.getAttribute('src').includes('/orig'));
  await page.mouse.move(0, 0);
  const scroll = top => page.evaluate(top => {
    const link = document.getElementById('gallery-collector-root').shadowRoot.querySelector('[aria-label="Open media"]');
    let list = link.parentElement;
    while (list && getComputedStyle(list).overflowY !== 'auto') list = list.parentElement;
    list.scrollTop = top === 'end' ? list.scrollHeight : top;
  }, top);

  // Newest first: the last saved is on top, with its picture.
  await page.waitForFunction(last => document.getElementById('gallery-collector-root').shadowRoot.querySelector(`img[src$="/m${last}.jpg"]`), COUNT - 1);
  // Scrolled down the whole list a screen at a time: the cards near the screen hold pictures, not all those passed.
  for (let top = 0; top < COUNT * 90; top += 400) {
    await scroll(top);
    await page.waitForTimeout(40);
  }
  await scroll('end');
  await page.waitForFunction(() => document.getElementById('gallery-collector-root').shadowRoot.querySelector('img[src$="/m0.jpg"]'));
  await page.waitForTimeout(300);
  const atEnd = await pictures();
  assert.ok(atEnd.length < 40, `only the cards near the screen hold their pictures (${atEnd.length} of ${COUNT})`);
  assert.ok(!atEnd.includes(String(COUNT - 1)), 'the top card, far off now, let go of its picture');

  // Back at the top, the first card takes its picture again.
  await scroll(0);
  await page.waitForFunction(last => document.getElementById('gallery-collector-root').shadowRoot.querySelector(`img[src$="/m${last}.jpg"]`), COUNT - 1);
  console.log('PASS: built with Preact; a long saved list holds only the pictures of cards near the screen, and a card scrolled back to shows its picture again.');
} finally {
  await context.close();
  server.close();
}
