// Browser check of Save Page: an infinite-scroll gallery that drops what scrolls away
// (virtualized), lazy images, stylesheets with @import, a cross-origin image, shadow
// DOM and a canvas, saved into one file that shows everything without the network.
// Run like browser-smoke.mjs, after `npm run build:test`.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { activate } from './activate.mjs';
import { launchWithExtension } from '../packages/browser-guard/testing/extensionBrowser.mjs';

const TOTAL = 60;
const KEPT = 15;
const image = (label, color = '#6778cd') => `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"><rect width="640" height="480" fill="${color}"/><text x="20" y="60" font-size="40">${label}</text></svg>`;
const gallery = `<!DOCTYPE html><html><head><title>Endless gallery</title>
<link rel="stylesheet" href="/style.css">
<script>window.analytics = true;</script></head>
<body onload="void 0">
<h1 class="from-base">Endless gallery</h1>
<img id="native" loading="lazy" src="/img/native.jpg" width="200" height="150">
<img id="scripted" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" data-src="/img/scripted.jpg" width="200" height="150">
<img id="sized" src="/img/sized-400.jpg" srcset="/img/sized-400.jpg 400w, /img/sized-1200.jpg 1200w" sizes="200px" width="200" height="150">
<img id="remote" src="REMOTE/img/remote.jpg" width="200" height="150">
<img id="pixel" src="REMOTE/pixel.gif" width="1" height="1">
<img id="blocked" src="REMOTE/blocked.jpg" width="200" height="150">
<canvas id="drawn" width="40" height="40"></canvas>
<svg width="40" height="40"><a href="javascript:alert(1)"><circle r="20" cx="20" cy="20"/></a><a xlink:href="/svg-link"><rect width="5" height="5"/></a></svg>
<form action="javascript:alert(2)"><input type="submit" value="go"></form>
<form action="/search"><input name="q"></form>
<a id="pinging" href="/elsewhere" ping="REMOTE/ping">a link that pings</a>
<iframe id="own-frame" src="/frame" width="200" height="60"></iframe>
<iframe id="ad-frame" src="REMOTE/ad" width="200" height="60"></iframe>
<audio id="linked-audio" src="REMOTE/sound.mp3"></audio>
<iframe id="youtube" src="https://www.youtube.com/embed/dQw4w9WgXcQ?rel=0" width="560" height="315" title="A video"></iframe>
<photo-card></photo-card>
<div id="feed"></div>
<script>
  const context = document.getElementById('drawn').getContext('2d');
  context.fillStyle = 'red'; context.fillRect(0, 0, 40, 40);
  customElements.define('photo-card', class extends HTMLElement {
    constructor() { super(); this.attachShadow({ mode: 'closed' }).innerHTML = '<p class="in-shadow">Shadow text</p><img src="/img/shadow.jpg" width="100" height="75">'; }
  });
  // Ten more photos each time the end is reached, keeping only the last ${KEPT} in the page.
  const feed = document.getElementById('feed');
  let next = 0;
  const more = () => {
    for (let n = 0; n < 10 && next < ${TOTAL}; n++, next++) {
      const img = document.createElement('img');
      img.src = '/img/photo-' + next + '.jpg'; img.width = 640; img.height = 480; img.style.display = 'block';
      feed.append(img);
    }
    while (feed.children.length > ${KEPT}) feed.firstElementChild.remove();
  };
  more();
  addEventListener('scroll', () => { if (innerHeight + scrollY >= document.body.scrollHeight - 200) setTimeout(more, 200); });
</script></body></html>`;

let hits = 0;
const server = createServer((request, response) => {
  hits++;
  const path = request.url ?? '/';
  if (path.startsWith('/img/')) {
    response.setHeader('Content-Type', 'image/svg+xml');
    response.end(image(path.slice(5)));
  } else if (path === '/style.css') {
    response.setHeader('Content-Type', 'text/css');
    response.end('@import url("base.css");\nbody { background: url(/img/background.jpg) repeat; }');
  } else if (path === '/frame') {
    response.setHeader('Content-Type', 'text/html');
    response.end('<p>Frame text</p>');
  } else if (path === '/base.css') {
    response.setHeader('Content-Type', 'text/css');
    response.end('.from-base { color: rgb(1, 2, 3); }');
  } else {
    response.setHeader('Content-Type', 'text/html');
    response.end(gallery.replaceAll('REMOTE', remoteBase));
  }
});
// Another origin, without CORS: only the background worker can fetch from it. It
// also serves a tracking pixel, and an image that fails (as one tracker blocking stopped would).
const remoteRequests = [];
const remote = createServer((request, response) => {
  hits++;
  remoteRequests.push({ path: request.url, cookie: request.headers.cookie ?? '' });
  response.setHeader('Cache-Control', 'no-store'); // every fetch reaches the server, so the test sees it
  if (request.url === '/blocked.jpg') return void response.writeHead(404).end();
  response.setHeader('Content-Type', 'image/svg+xml');
  response.end(request.url === '/pixel.gif' ? '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>' : image('remote', '#f7bd70'));
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
await new Promise(done => remote.listen(0, '127.0.0.1', done));
const base = `http://127.0.0.1:${server.address().port}`;
const remoteBase = `http://localhost:${remote.address().port}`;

const profile = await mkdtemp(join(tmpdir(), 'save-page-browser-'));
const context = await launchWithExtension('dist-test', { profile, viewport: { width: 1280, height: 900 } });
try {
  await activate(context);
  // The page's YouTube player, and its picture as the save fetches it: not the real site.
  await context.route('https://www.youtube.com/**', route => route.fulfill({ contentType: 'text/html', body: '<p>player</p>' }));
  await context.addCookies([{ name: 'tracker', value: 'id-123', url: remoteBase }]);
  const page = await context.newPage();
  await page.goto(`${base}/gallery`);
  await page.waitForLoadState('load');
  const beforeSave = remoteRequests.length;
  await page.getByTitle('Open Gallery Collector').click();
  const downloaded = page.waitForEvent('download', { timeout: 120000 });
  await page.getByRole('button', { name: 'html', exact: true }).click();
  await page.getByRole('button', { name: 'Save page (.html)', exact: true }).click();
  const html = await readFile(await (await downloaded).path(), 'utf8');
  await page.getByRole('status').filter({ hasText: /^Saved / }).waitFor();
  console.log(await page.getByRole('status').filter({ hasText: /^Saved / }).textContent());

  assert.ok(!/<script/i.test(html) && !/\sonload=/i.test(html), 'scripts and handlers are removed');
  assert.ok(!html.includes('gallery-collector-root'), 'the panel is left out');
  assert.ok(!/(src|href|poster)="https?:\/\/[^"]*\.(jpg|css)"/.test(html.replace(/<a href="[^"]*"/g, '')), 'every file is embedded');
  assert.ok(!html.includes('@import') && html.includes('.from-base') && html.includes('rgb(1, 2, 3)'), 'imported CSS is inlined');
  assert.ok(html.includes('shadowrootmode="open"') && html.includes('Shadow text'), 'closed shadow DOM is kept');
  assert.ok(html.includes('data:image/png;base64'), 'the canvas is kept as an image');
  assert.ok(html.includes('Media found while saving'), 'what the gallery dropped is added at the end');
  const saving = remoteRequests.slice(beforeSave);
  assert.ok(saving.some(request => request.path === '/img/remote.jpg'), 'the other origin\'s image is fetched to embed it');
  assert.ok(!saving.some(request => request.path === '/pixel.gif' || request.path === '/blocked.jpg'), 'pixels and images the page could not load are not fetched');
  assert.ok(saving.every(request => !request.cookie), 'no cookie goes to another origin');
  assert.ok(!html.includes('id="pixel"') && !html.includes('id="blocked"'), 'they are left out of the file');
  assert.ok(!/javascript:/i.test(html) && !html.includes('SVGAnimatedString'), 'no script URLs survive, and SVG links are real links');
  assert.ok(html.includes(`xlink:href="${base}/svg-link"`) && html.includes(`action="${base}/search"`), 'links and form targets are absolute');

  // The saved file, opened with the network cut off, shows every photo of the gallery.
  hits = 0;
  const saved = await context.newPage();
  // Every request the opened file tries, blocked or not: there must be none.
  const attempted = [];
  saved.on('request', request => { if (!/^(data|about):/.test(request.url())) attempted.push(request.url()); });
  await saved.route('**/*', route => route.request().url().startsWith('data:') ? route.continue() : route.abort());
  await saved.setContent(html, { waitUntil: 'load' });
  await saved.waitForTimeout(500);
  assert.deepEqual(attempted, [], 'opening the saved file asks the network for nothing');
  assert.ok(html.includes('http-equiv="Content-Security-Policy"'), 'and its policy forbids it to');
  assert.ok(!html.includes('ping=') && /<audio[^>]*preload="none"/.test(html), 'links do not ping, linked media does not preload');
  assert.ok(html.includes('Embedded page: ') && !html.includes('id="ad-frame"'), 'another site\'s frame becomes a link');
  await saved.frameLocator('#own-frame').getByText('Frame text').waitFor({ timeout: 3000 });
  const shown = await saved.evaluate(() => [...document.images].filter(img => img.naturalWidth > 0).length);
  const total = await saved.evaluate(() => document.images.length);
  assert.equal(shown, total, 'every image in the saved file loads without the network');
  const photos = await saved.evaluate(() => [...document.images].map(img => atob(img.src.split(',')[1] ?? '')).filter(svg => /photo-\d+/.test(svg)).map(svg => svg.match(/photo-\d+/)[0]));
  assert.equal(new Set(photos).size, TOTAL, `all ${TOTAL} photos are in the file, also the ones the gallery dropped`);
  assert.ok(photos.length < TOTAL + KEPT, 'photos still in the page are not added twice');
  const labels = await saved.evaluate(() => [...document.images].map(img => atob(img.src.split(',')[1] ?? '')));
  assert.ok(labels.some(svg => svg.includes('sized-1200')) && !labels.some(svg => svg.includes('sized-400')),
    'an image is saved at the largest size its srcset offers (not the 400w the page showed), and not added again in its other sizes');
  assert.ok(html.includes('href="https://www.youtube.com/watch?v=dQw4w9WgXcQ"') && html.includes('▶ A video (YouTube)') && !/<iframe[^>]*youtube/.test(html),
    'another site\'s player is its link, to the video\'s page (Videos: picture + link)');
  assert.equal(hits, 0, 'the saved file fetches nothing');

  // media in saves (the html menu): pictures as shown, videos as players. Kept for the next save.
  await page.getByRole('button', { name: 'html', exact: true }).click();
  await page.getByRole('button', { name: /media in saves/ }).click();
  await page.getByLabel('Pictures in saves').selectOption('shown');
  await page.getByLabel('Videos in saves').selectOption('player');
  await page.getByText(/loads from its site/).waitFor();
  assert.deepEqual(await context.serviceWorkers()[0].evaluate(() => chrome.storage.local.get(['savePictures', 'saveVideos'])),
    { savePictures: 'shown', saveVideos: 'player' }, 'the choices are kept');
  await page.keyboard.press('Escape');
  const again = page.waitForEvent('download', { timeout: 120000 });
  await page.getByRole('button', { name: 'html', exact: true }).click();
  await page.getByRole('button', { name: 'Save page (.html)', exact: true }).click();
  const playable = await readFile(await (await again).path(), 'utf8');
  assert.match(playable, /<iframe src="https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ"[^>]*sandbox="allow-scripts allow-same-origin allow-popups allow-presentation"/,
    'the player is kept playable, from YouTube\'s address without cookies, sandboxed');
  assert.match(playable, /content="default-src 'none';[^"]*; frame-src https:\/\/www\.youtube-nocookie\.com"/, 'and the policy lets that player, and nothing else, load');
  assert.ok(playable.includes('href="https://www.youtube.com/watch?v=dQw4w9WgXcQ"'), 'its link stays under it');
  const sizes = [...playable.matchAll(/data:image\/svg\+xml;base64,([A-Za-z0-9+/=]+)/g)]
    .map(([, data]) => Buffer.from(data, 'base64').toString()).filter(svg => /sized-\d+/.test(svg)).map(svg => svg.match(/sized-\d+/)[0]);
  assert.deepEqual(sizes, ['sized-400'], 'as shown: the size the page showed');
  console.log('PASS: Save Page embeds files, inlines CSS, keeps shadow DOM and canvas, loads the whole infinite gallery.');
} finally {
  await context.close();
  server.close();
  remote.close();
}
