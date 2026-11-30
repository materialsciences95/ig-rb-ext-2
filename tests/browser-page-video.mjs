// Any page's video, ahead of everything else the page shows: a player playing a file, a streaming
// player (a blob: address, its playlist read from what the page loaded), another site's player in
// a frame (declared in JSON-LD), and a player set up in a script (JW Player). Each has its card,
// "This page's video", before any scan, saying what it can do with it; a page with only a small
// video, or two players of one size, has none. After a scan the thumbnails of other pages wait
// behind one row and the page's own pictures stay. Run like browser-smoke.mjs, after `npm run build:test`.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { activate } from './activate.mjs';
import { launchWithExtension } from '../packages/browser-guard/testing/extensionBrowser.mjs';

const thumbnail = (href, name) => `<a href="${href}"><img src="/${name}.jpg" width="168" height="94" alt=""></a>`;
const PAGES = {
  '/file': `<title>A clip - Site</title><meta property="og:title" content="A clip"><body>
    <video src="/media/clip.mp4" poster="/media/clip-poster.jpg" width="640" height="360" controls></video>
    <p><img src="/photo.jpg" width="300" height="200" alt=""></p>
    ${thumbnail('/watch/2', 'thumb-2')}${thumbnail('/watch/3', 'thumb-3')}</body>`,
  // A player that streams: its video is a blob: address, its playlist loaded with fetch. The JSON-LD lists only related videos.
  '/stream': `<title>Streamed - Site</title><meta property="og:image" content="/media/stream-cover.jpg"><body>
    <script type="application/ld+json">{"@type":"ItemList","itemListElement":[{"@type":"VideoObject","name":"Other","contentUrl":"/media/other.mp4"}]}</script>
    <video id="v" width="640" height="360"></video>
    <script>setTimeout(() => fetch('/media/hls/master.m3u8').then(response => response.text())
      .then(() => { document.getElementById('v').src = URL.createObjectURL(new Blob(['x'], { type: 'video/mp4' })); }), 800);</script></body>`,
  '/embed': `<title>Embedded - Site</title><body>
    <script type="application/ld+json">{"@context":"https://schema.org","@type":"VideoObject","name":"The embedded one",
      "thumbnailUrl":"/media/embed-thumb.jpg","embedUrl":"https://player.vimeo.com/video/123"}</script>
    <iframe src="https://player.vimeo.com/video/123" width="640" height="360"></iframe></body>`,
  '/jw': `<title>JW - Site</title><body><div id="p" style="width:640px;height:360px;background:#000"></div>
    <script>window.jwplayer = () => ({ setup() {} }); jwplayer("p").setup({ file: "/media/jw/playlist.m3u8", image: "/media/jw/poster.jpg" });</script></body>`,
  '/article': `<title>An article</title><body><p>Text.</p><video src="/media/small.mp4" width="200" height="112" muted></video>
    <img src="/figure.jpg" width="500" height="300" alt=""></body>`,
  '/feed': `<title>A feed</title><body><video src="/media/a.mp4" width="640" height="360"></video><video src="/media/b.mp4" width="640" height="360"></video></body>`,
};
const server = createServer((request, response) => {
  if (request.url.endsWith('.jpg')) {
    response.setHeader('Content-Type', 'image/svg+xml');
    return void response.end('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="640" height="360" fill="#5a7"/></svg>');
  }
  if (request.url.endsWith('.m3u8')) {
    response.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
    return void response.end('#EXTM3U\n');
  }
  if (request.url.endsWith('.mp4')) return void response.writeHead(404).end();
  response.setHeader('Content-Type', 'text/html');
  response.end(PAGES[request.url] ?? '<title>Other</title>');
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const base = `http://127.0.0.1:${server.address().port}`;

const context = await launchWithExtension('dist-test', { viewport: { width: 1280, height: 900 } });
await context.route(/^https:\/\/player\.vimeo\.com\//, route => route.fulfill({ contentType: 'text/html', body: '<title>Player</title>' }));
try {
  const worker = await activate(context);
  const detected = () => worker.evaluate(() => new Promise(done => {
    const request = indexedDB.open('media-library', 1);
    request.onsuccess = () => {
      const read = request.result.transaction('library').objectStore('library').get('detected');
      read.onsuccess = () => { request.result.close(); done(read.result ?? []); };
    };
  }));
  const pageVideoOf = async path => (await detected()).find(item => item.pageVideo && item.linkUrl === `${base}${path}`);
  const page = await context.newPage();
  const panel = page.locator('#gallery-collector-root');
  /** Opens a page with the panel, and waits for its video's card (or, with `none`, makes sure there is none). */
  const open = async (path, until = item => !!item) => {
    await page.goto(`${base}${path}`);
    if (!await panel.getByRole('button', { name: 'scan', exact: true }).isVisible()) await page.getByTitle('Open Gallery Collector').click();
    let item;
    for (let tries = 0; tries < 40 && !until(item = await pageVideoOf(path)); tries++) await page.waitForTimeout(100);
    return item;
  };
  const pick = ({ mediaUrl, title, thumbnailUrl, directUrls, playerUrl }) => ({ mediaUrl, title, thumbnailUrl, directUrls, playerUrl });

  // A player playing a file: listed under it, before any scan, its poster its picture.
  const file = await open('/file');
  assert.deepEqual(pick(file), { mediaUrl: `${base}/media/clip.mp4`, title: 'A clip', thumbnailUrl: `${base}/media/clip-poster.jpg`,
    directUrls: [`${base}/media/clip.mp4`], playerUrl: undefined });
  await panel.getByText('This page\'s video').waitFor();
  await panel.getByText('direct file').waitFor();
  for (const name of ['get link', 'download video']) await panel.getByRole('button', { name, exact: true }).first().waitFor();
  assert.equal(await panel.getByRole('button', { name: /^Download to disk/ }).count(), 1);
  // After a scan: the thumbnails of other pages behind a row; the page's own picture shown; the file listed once.
  await panel.getByRole('button', { name: 'scan', exact: true }).click();
  const others = panel.getByRole('button', { name: /2 thumbnails of other pages on this page/ });
  await others.waitFor();
  await panel.getByTitle(`${base}/photo.jpg`, { exact: true }).or(panel.locator(`img[src="${base}/photo.jpg"]`)).first().waitFor();
  assert.equal(await panel.locator(`img[src="${base}/thumb-2.jpg"]`).count(), 0, 'thumbnails of other pages wait behind the row');
  assert.equal((await detected()).filter(item => item.mediaUrl.endsWith('/clip.mp4')).length, 1, 'the file is the page\'s video, not listed again');
  await others.click();
  await panel.locator(`img[src="${base}/thumb-2.jpg"]`).first().waitFor();

  // A streaming player: the playlist it loaded, read from what the page loaded; the share image its picture.
  const stream = await open('/stream', item => !!item?.directUrls);
  assert.deepEqual(pick(stream), { mediaUrl: `${base}/media/stream-cover.jpg`, title: 'Streamed - Site', thumbnailUrl: `${base}/media/stream-cover.jpg`,
    directUrls: [`${base}/media/hls/master.m3u8`], playerUrl: undefined }, 'not the related video its JSON-LD lists');
  await panel.getByText('· stream', { exact: true }).waitFor();
  await panel.getByText('download stream', { exact: true }).waitFor();
  await panel.getByRole('link', { name: 'Stream ↗' }).waitFor();

  // Another site's player in a frame, declared in JSON-LD: its picture and title, the player kept; nothing to download as a file.
  const embed = await open('/embed');
  assert.deepEqual(pick(embed), { mediaUrl: `${base}/media/embed-thumb.jpg`, title: 'The embedded one', thumbnailUrl: `${base}/media/embed-thumb.jpg`,
    directUrls: undefined, playerUrl: 'https://player.vimeo.com/video/123' });
  const embedCard = panel.locator('.card', { hasText: 'player only' });
  await embedCard.getByRole('link', { name: 'Player ↗' }).waitFor();
  assert.equal(await embedCard.getByRole('button', { name: 'Download to disk' }).count(), 0, 'no file to download: download video asks yt-dlp');
  await embedCard.getByRole('button', { name: 'download video', exact: true }).waitFor();

  // A player set up in a script (JW Player): its stream and its picture.
  const jw = await open('/jw');
  assert.deepEqual(pick(jw), { mediaUrl: `${base}/media/jw/poster.jpg`, title: 'JW - Site', thumbnailUrl: `${base}/media/jw/poster.jpg`,
    directUrls: [`${base}/media/jw/playlist.m3u8`], playerUrl: undefined });

  // No page's video: a small video in an article; two players of one size.
  for (const path of ['/article', '/feed']) {
    await open(path, () => false);
    await panel.getByRole('button', { name: 'scan', exact: true }).click();
    await page.waitForTimeout(500);
    assert.equal(await pageVideoOf(path), undefined, `${path} has no page's video`);
    assert.equal(await panel.getByText('This page\'s video').count(), 0);
  }
  console.log('PASS: a page\'s video listed before any scan, from a file, a stream it loaded, a declared frame and a script\'s player, each saying what it can do; none for a small video or two equal players; other pages\' thumbnails behind a row.');
} finally {
  await context.close();
  server.close();
}
