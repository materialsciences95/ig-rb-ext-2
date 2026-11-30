// Browser check of the clean copy (siteRules.ts): with the option on, Save article and
// Save page fetch the page again the way Ladder does: without the user's cookies, with
// the crawler's headers, which only that fetch gets. A site that shows crawlers the
// whole article and visitors an excerpt then gives the whole article.
// Run like browser-smoke.mjs, after `npm run build:test`.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { activate } from './activate.mjs';
import { launchWithExtension } from '../packages/browser-guard/testing/extensionBrowser.mjs';

const FULL = 'The whole story, as crawlers are shown it. '.repeat(40);
// A page in a legacy charset: its bytes must be read as that charset, not as UTF-8.
const LATIN = Buffer.from(`<title>Caf\u00e9</title><article><h1>Caf\u00e9</h1><p>${'Cr\u00e8me br\u00fbl\u00e9e for everyone. '.repeat(40)}</p></article>`, 'latin1');
const requests = [];
const pictures = [];
// The story's photo, as a site offers it in sizes: the clean copy is not shown, so the size is picked from its markup.
const PHOTO = '<img src="/photo-800.jpg" srcset="/photo-400.jpg 400w, /photo-1600.jpg 1600w, /photo-3200.jpg 3200w" alt="The photo">';
const server = createServer((request, response) => {
  if (request.url.endsWith('.jpg')) {
    pictures.push(request.url);
    response.setHeader('Content-Type', 'image/svg+xml');
    return void response.end('<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#6778cd"/></svg>');
  }
  const { 'user-agent': agent = '', referer = '', cookie = '' } = request.headers;
  if (request.url === '/story') requests.push({ agent, referer, cookie });
  // A site behind bot protection (Cloudflare's 403 challenge): the crawler without cookies is turned away.
  if (request.url === '/guarded') {
    response.setHeader('Content-Type', 'text/html');
    if (!cookie) {
      response.statusCode = 403;
      response.setHeader('cf-mitigated', 'challenge');
      return void response.end('<title>Just a moment...</title><p>Checking your browser</p>');
    }
    return void response.end(`<title>Guarded</title><article><h1>Guarded</h1><p>${'The article as the visitor sees it. '.repeat(40)}</p></article>`);
  }
  // A challenge sent with 200 and no header to tell it: only the page says so.
  if (request.url === '/challenged') {
    response.setHeader('Content-Type', 'text/html');
    return void response.end(cookie
      ? `<title>Challenged</title><article><h1>Challenged</h1><p>${'Behind a quiet challenge. '.repeat(40)}</p></article>`
      : '<title>Just a moment...</title><script>window._cf_chl_opt = {};</script><p>Verifying you are human.</p>');
  }
  // A site that sends the crawler a teaser and the visitor the whole text.
  if (request.url === '/teaser') {
    response.setHeader('Content-Type', 'text/html');
    return void response.end(cookie
      ? `<title>Teaser</title><article><h1>Teaser</h1><p>${'All of it for the reader. '.repeat(60)}</p></article>`
      : '<title>Teaser</title><article><h1>Teaser</h1><p>Only a teaser for crawlers.</p></article>');
  }
  if (request.url === '/latin') {
    response.setHeader('Content-Type', 'text/html; charset=windows-1252');
    return void response.end(LATIN);
  }
  response.setHeader('Content-Type', 'text/html');
  response.end(/Googlebot/.test(agent)
    ? `<title>Story</title><article><h1>Story</h1>${PHOTO}<p>${FULL}</p><script>window.tracked = true;</script></article>`
    : '<title>Story</title><article><h1>Story</h1><p>The first lines only.</p><div class="paywall">Subscribe to read on</div></article>');
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const base = `http://127.0.0.1:${server.address().port}`;
// A CORS proxy of the Corsfix kind: the page's address after `?`, the headers to send on in x-corsfix-headers.
const proxied = [];
const proxy = createServer(async (request, response) => {
  const target = decodeURIComponent(request.url.slice(2));
  proxied.push({ target, headers: JSON.parse(request.headers['x-corsfix-headers'] ?? '{}') });
  const upstream = await fetch(target, { headers: { 'user-agent': 'proxy-as-told' } });
  response.setHeader('Content-Type', upstream.headers.get('content-type'));
  response.end(Buffer.from(await upstream.arrayBuffer()));
});
await new Promise(done => proxy.listen(0, '127.0.0.1', done));
const proxyBase = `http://127.0.0.1:${proxy.address().port}/?`;

const profile = await mkdtemp(join(tmpdir(), 'clean-copy-browser-'));
const context = await launchWithExtension('dist-test', { profile, viewport: { width: 1280, height: 900 } });
try {
  await activate(context);
  await context.addCookies([{ name: 'session', value: 'secret', url: base }]);
  const background = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
  await background.evaluate(() => chrome.storage.local.set({ pageCleanCopy: true, pageLoadLazy: false }));
  const page = await context.newPage();
  await page.goto(`${base}/story`);
  await page.getByTitle('Open Gallery Collector').click();
  const download = async item => {
    const event = page.waitForEvent('download');
    await page.getByRole('button', { name: 'html', exact: true }).click();
    await page.getByRole('button', { name: item, exact: true }).click();
    return readFile(await (await event).path(), 'utf8');
  };

  const article = await download('Save article (.html)');
  assert.ok(article.includes('The whole story, as crawlers are shown it.'), 'the article is the whole one');
  assert.ok(!article.includes('Subscribe to read on'));
  const fetched = requests.at(-1);
  assert.match(fetched.agent, /Googlebot/, 'fetched as the crawler');
  assert.equal(fetched.referer, 'https://www.google.com/');
  assert.equal(fetched.cookie, '', 'without the user\'s cookies');

  const saved = await download('Save page (.html)');
  assert.ok(saved.includes('The whole story') && !/<script/i.test(saved), 'the saved page is the whole one, without scripts');
  // Its photo is in it (the copy was never shown, so no picture of it had loaded: all were left out), at the largest
  // size its srcset offers (media in saves: largest; as shown, it was a column's size, the 1600w).
  assert.match(saved, /<img src="data:image\/svg\+xml;base64,[^"]+" alt="The photo">/);
  assert.deepEqual(pictures, ['/photo-3200.jpg']);

  // A page in a legacy charset reads right.
  await page.goto(`${base}/latin`);
  const latin = await download('Save article (.html)');
  assert.ok(latin.includes('Crème brûlée') && latin.includes('<title>Café</title>'), 'a windows-1252 page is decoded as such');

  // A site that refuses the clean copy (403): Save article and Save page save the page as shown, and say so.
  await page.goto(`${base}/guarded`);
  const guarded = await download('Save article (.html)');
  assert.ok(guarded.includes('The article as the visitor sees it.') && !guarded.includes('Just a moment'), 'the article as shown, not the challenge');
  await page.getByText(/no clean copy: a bot check \(Cloudflare\); saved the page as shown/).first().waitFor();
  const guardedPage = await download('Save page (.html)');
  assert.ok(guardedPage.includes('The article as the visitor sees it.') && !guardedPage.includes('Checking your browser'), 'the page as shown, not the challenge');
  // A challenge page sent with 200 is told by its markup.
  await page.goto(`${base}/challenged`);
  const challenged = await download('Save article (.html)');
  assert.ok(challenged.includes('Behind a quiet challenge.') && !challenged.includes('Verifying you are human'), 'the article as shown, not the 200 challenge');
  // A clean copy holding less than the tab shows loses to the tab.
  await page.goto(`${base}/teaser`);
  const teaser = await download('Save article (.html)');
  assert.ok(teaser.includes('All of it for the reader.'), 'the whole text the tab shows, not the crawler\'s teaser');
  await page.getByText(/no clean copy: it held \d+ words of the \d+ shown/).first().waitFor();

  // Through a proxy, the site hears only from the proxy, which is told the rule's headers.
  // Set before the page loads: a page already open would hear of it a moment later.
  await background.evaluate(url => chrome.storage.local.set({ cleanCopyProxy: url }), proxyBase);
  await page.goto(`${base}/story`);
  const before = requests.length;
  await download('Save article (.html)');
  assert.deepEqual(proxied.map(request => request.target), [`${base}/story`]);
  assert.match(proxied[0].headers['user-agent'], /Googlebot/);
  assert.equal(requests[before]?.agent, 'proxy-as-told', 'the site saw the proxy, not the browser');
  await background.evaluate(() => chrome.storage.local.set({ cleanCopyProxy: '' }));

  // The headers were only for those fetches: the tab's own requests are as before, and no rule is left.
  await page.reload();
  const own = requests.at(-1);
  assert.doesNotMatch(own.agent, /Googlebot/);
  assert.equal(own.cookie, 'session=secret');
  // No clean copy's rule is left: only the standing rules for the window's media.
  const sessionRules = await background.evaluate(() => chrome.declarativeNetRequest.getSessionRules());
  assert.ok(sessionRules.length > 0 && sessionRules.every(rule =>
    JSON.stringify(rule.condition.resourceTypes) === JSON.stringify(['image', 'media'])));

  // Open clean copy: the whole story, in a tab of the extension's, with no script run in it.
  await background.evaluate(() => chrome.storage.local.set({ pageCleanCopy: false }));
  await page.reload();
  const opened = context.waitForEvent('page');
  await page.getByRole('button', { name: 'html', exact: true }).click();
  await page.getByRole('button', { name: 'Open clean copy', exact: true }).click();
  const reader = await opened;
  await reader.waitForLoadState();
  assert.match(reader.url(), /^chrome-extension:\/\/[a-z]+\/reader\.html#/);
  assert.equal(await reader.locator('#source').textContent(), `Clean copy of ${base}/story`);
  const frame = reader.frameLocator('#copy');
  await frame.getByText('The whole story, as crawlers are shown it.', { exact: false }).first().waitFor();
  assert.ok(await frame.getByAltText('The photo').evaluate(image => image.complete && image.naturalWidth > 1), 'the clean copy shows the photo');
  assert.equal(await reader.locator('#copy').getAttribute('sandbox'), 'allow-popups allow-popups-to-escape-sandbox', 'scripts never run in the copy');
  assert.equal(await reader.frames()[1].evaluate(() => typeof window.tracked), 'undefined', 'the page\'s script did not run');
  assert.match(await reader.locator('#save').getAttribute('download'), /\.html$/);
  assert.equal(await page.getByText(/Clean copy opened/).count(), 1);
  // Handed over once: reloaded, the tab says so instead of showing anything stale.
  await reader.reload();
  await reader.getByText(/no longer kept/).waitFor();
  console.log('PASS: clean copy fetched as the crawler, without cookies; the tab\'s own requests untouched; opened in an extension tab.');
} finally {
  await context.close();
  server.close();
  proxy.close();
}
