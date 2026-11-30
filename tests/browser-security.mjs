// Browser check of what a page can learn or do through the extension. It runs
// against the real build in dist/ (`npm run build`), where the panel's root is
// closed, so it cannot select inside the panel: it sets the panel up through the
// extension's own storage and watches from outside, as a hostile page would.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { activate } from './activate.mjs';
import { launchWithExtension } from '../packages/browser-guard/testing/extensionBrowser.mjs';

const requested = [];
const server = createServer((request, response) => {
  if (request.url === '/sw.js') {
    // The page's own service worker: it is asked for everything loaded in the page.
    response.setHeader('Content-Type', 'text/javascript');
    response.end(`const seen = [];
      self.addEventListener('install', () => self.skipWaiting());
      self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
      self.addEventListener('fetch', event => {
        if (new URL(event.request.url).pathname === '/seen') return event.respondWith(new Response(JSON.stringify(seen)));
        seen.push(event.request.url);
      });`);
  } else if (request.url.endsWith('.jpg')) {
    requested.push(`${request.headers.host}${request.url}`);
    response.setHeader('Content-Type', 'image/svg+xml');
    response.end('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"><rect width="640" height="480" fill="#6778cd"/></svg>');
  } else {
    response.setHeader('Content-Type', 'text/html');
    response.end(`<html><body><title>Page</title><img src="/on-page.jpg" width="640" height="480">
      <script>navigator.serviceWorker.register('/sw.js');</script></body></html>`);
  }
});
await new Promise(done => server.listen(0, done)); // every local address, so both host names below reach it
const port = server.address().port;
const here = `http://127.0.0.1:${port}`;
const elsewhere = `http://localhost:${port}`; // another site, as far as the browser is concerned
const saved = (mediaUrl, postUrl) => ({ id: `file:${mediaUrl}`, mediaUrl, postUrl, source: 'gallery', isVideo: false, username: null });
const ownSite = saved(`${here}/saved-here.jpg`, `${here}/album`);
const otherSite = saved(`${elsewhere}/saved-elsewhere.jpg`, `${elsewhere}/album`);
// Same hostname, different origin: must not be treated as this page's saved media.
const otherPort = saved(`${here}/saved-other-port.jpg`, `http://127.0.0.1:${port === 65535 ? port - 1 : port + 1}/album`);

const context = await launchWithExtension('dist', { viewport: { width: 1280, height: 900 } });
try {
  await activate(context);
  const background = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
  // Before any page has asked for the library: three saved items, the panel and its saved list open, Auto on.
  await background.evaluate(async library => {
    const database = await new Promise((done, failed) => {
      const request = indexedDB.open('media-library', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('library');
      request.onsuccess = () => done(request.result);
      request.onerror = () => failed(request.error);
    });
    await new Promise((done, failed) => {
      const transaction = database.transaction('library', 'readwrite');
      transaction.objectStore('library').put(library, 'state');
      transaction.oncomplete = done;
      transaction.onerror = () => failed(transaction.error);
    });
    database.close();
    // A tall panel with the detected list folded, so all saved cards are in view.
    await chrome.storage.local.set({ panelOpen: true, savedOpen: true, galleryAutoScan: true, panelHeight: 800 });
  }, { version: 2, revision: 1, detected: [], saved: [otherSite, otherPort, ownSite], blocked: [] });
  /** The library as stored: how many items are saved, and the media detected. */
  const stored = () => background.evaluate(() => new Promise(done => {
    const request = indexedDB.open('media-library', 1);
    request.onsuccess = () => {
      const store = request.result.transaction('library').objectStore('library');
      const saved = store.get('saved'), detected = store.get('detected');
      detected.onsuccess = () => { request.result.close(); done({ saved: (saved.result ?? []).length, detected: (detected.result ?? []).map(item => item.mediaUrl) }); };
    };
  }));
  const until = async (check, what) => {
    for (let tries = 0; tries < 50; tries++) {
      if (await check()) return;
      await new Promise(done => setTimeout(done, 200));
    }
    assert.fail(`timed out waiting for ${what}`);
  };

  const page = await context.newPage();
  await page.goto(`${here}/`);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload(); // now under the page's service worker
  // The saved list is showing once it has loaded the media of the item found on this site.
  await assert.doesNotReject(page.waitForFunction(() => fetch('/seen').then(reply => reply.json()).then(seen => seen.some(url => url.endsWith('/saved-here.jpg')))));
  await page.waitForTimeout(1500); // time for the other item's media to load, were it going to

  // 1. The page's scripts cannot reach into the panel: not its content, not its buttons.
  const reach = await page.evaluate(() => {
    const host = [...document.body.children].find(element => element.style.zIndex === '2147483647');
    return { mounted: !!host, root: host.shadowRoot, buttons: document.querySelectorAll('button').length, text: document.body.innerText };
  });
  assert.equal(reach.mounted, true);
  assert.equal(reach.root, null);
  assert.equal(reach.buttons, 0);
  assert.ok(!reach.text.includes('Saved'));

  // 2. Nothing the page can observe names what was saved from another site.
  const seen = await page.evaluate(() => fetch('/seen').then(reply => reply.json()));
  const resources = await page.evaluate(() => performance.getEntriesByType('resource').map(entry => entry.name));
  for (const observed of [seen, resources, requested]) assert.ok(!observed.some(url => /saved-elsewhere|saved-other-port/.test(url)), `leaked: ${observed}`);

  // 3. Events the page makes up do nothing. Ctrl+Space saves the newest detected media, but only when the user presses it.
  // The page shows a new image, which Auto detects: that is the newest media now.
  await page.evaluate(() => { document.body.insertAdjacentHTML('beforeend', '<img src="/shown-later.jpg" width="640" height="480">'); });
  await until(async () => (await stored()).detected.some(url => url.endsWith('/shown-later.jpg')), 'the new image to be detected');
  await page.waitForTimeout(500); // the panel has it as its newest
  await page.evaluate(() => {
    const press = { key: ' ', code: 'Space', ctrlKey: true, bubbles: true, composed: true, cancelable: true };
    for (const target of [window, document, document.body, [...document.body.children].find(element => element.style.zIndex === '2147483647')]) target.dispatchEvent(new KeyboardEvent('keydown', press));
    [...document.body.children].find(element => element.style.zIndex === '2147483647').click();
  });
  await page.waitForTimeout(1000);
  assert.equal((await stored()).saved, 3);
  await page.keyboard.press('Control+Space');
  await until(async () => (await stored()).saved > 3, 'a real Ctrl+Space to save the newest media');

  // Scanning a link with the panel closed must not fetch it merely to measure it.
  await background.evaluate(() => chrome.storage.local.set({ panelOpen: false, savedOpen: false }));
  await page.waitForTimeout(300);
  await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<a href="/never-loaded.jpg">Image link</a>'));
  await until(async () => (await stored()).detected.some(url => url.endsWith('/never-loaded.jpg')), 'the image link to be detected');
  await page.waitForTimeout(500);
  assert.ok(!requested.some(url => url.includes('never-loaded')), 'scan fetched a link target');

  // The page fires the event a newly injected copy uses to replace an old one: the running
  // copy ignores it, and still scans (the page can't stop it, nor the window's agents).
  await page.evaluate(() => document.dispatchEvent(new Event('ig-rb-ext:replace')));
  await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<img src="/after-replace.jpg" width="640" height="480">'));
  await until(async () => (await stored()).detected.some(url => url.endsWith('/after-replace.jpg')), 'scanning to go on after the page fired the replace event');
  assert.ok(await page.evaluate(() => !![...document.body.children].find(element => element.style.zIndex === '2147483647')), 'the extension is still on the page');

  // No fixed id marks it: the host's name differs on each page.
  const names = [];
  for (let load = 0; load < 2; load++) {
    await page.reload();
    await page.waitForTimeout(800);
    names.push(await page.evaluate(() => [...document.body.children].find(element => element.style.zIndex === '2147483647')?.id));
  }
  assert.ok(names[0] && names[1] && names[0] !== names[1] && !/gallery|capture|collector/i.test(names.join()), `fixed host id: ${names}`);

  // A site nobody turned the extension on for gets nothing of it: no element, no listener's
  // effect, no font, no wrapped function. (localhost is another site than 127.0.0.1.)
  const untouched = await context.newPage();
  await untouched.goto(`http://localhost:${port}/`);
  await untouched.waitForTimeout(1500);
  assert.deepEqual(await untouched.evaluate(() => ({
    elements: [...document.body.querySelectorAll('*')].filter(element => element.style.zIndex === '2147483647').length,
    fonts: document.fonts.size,
    fetchNative: /\[native code\]/.test(Function.prototype.toString.call(window.fetch)),
  })), { elements: 0, fonts: 0, fetchNative: true });
  await untouched.close();

  // Turned off again, the site's open pages drop the panel.
  await background.evaluate(() => globalThis.deactivateSite('127.0.0.1'));
  await page.waitForFunction(() => ![...document.body.children].some(element => element.style.zIndex === '2147483647'), null, { timeout: 5000 });
  // And its later pages get nothing again.
  await page.reload();
  await page.waitForTimeout(1500);
  assert.equal(await page.evaluate(() => [...document.body.children].filter(element => element.style.zIndex === '2147483647').length), 0, 'a page loaded after turning off got the panel');
  assert.equal(await background.evaluate(() => chrome.scripting.getRegisteredContentScripts().then(scripts => scripts.length)), 0, 'scripts left registered');

  console.log('PASS: runs only where turned on; closed panel, a page can\'t unmount it, no fixed id, cross-origin and cross-port preview isolation, synthetic events ignored, real shortcuts work, scans do not fetch link targets.');
} finally {
  await context.close();
  server.close();
}
