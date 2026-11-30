// YouTube in the detected list: each video once, linked to its watch page and titled,
// whatever thumbnails the page showed it with; the site's own pictures left out; and
// a saved video's googlevideo streams labelled by what they are.
// A made-up youtube.com, served through the browser's request routing.
// Run like browser-smoke.mjs, after `npm run build:test`.
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { activate } from './activate.mjs';
import { launchWithExtension } from '../packages/browser-guard/testing/extensionBrowser.mjs';

const PLAYING = 'AAAAAAAAAAA';
const NEXT = 'BBBBBBBBBBB';
const SHORT = 'CCCCCCCCCCC';
const IN_COMMENT = 'DDDDDDDDDDD';
const thumbnail = (id, file = 'hqdefault.jpg', folder = 'vi') => `https://i.ytimg.com/${folder}/${id}/${file}`;
const WATCH = `<title>Playing video - YouTube</title><body>
  <ytd-watch-metadata><h1><yt-formatted-string>Playing video</yt-formatted-string></h1></ytd-watch-metadata>
  <div id="description">At <a href="/watch?v=${PLAYING}&t=30s">0:30</a> it starts.</div>
  <img src="https://yt3.ggpht.com/ytc/avatar=s88-c-k-c0x00ffffff-no-rj" width="40" height="40">
  <img src="${thumbnail(PLAYING, 'storyboard3_L2/M0.jpg', 'sb')}" width="160" height="90">
  <ytd-compact-video-renderer>
    <a id="thumbnail" href="/watch?v=${NEXT}&list=RD1&index=2"><img src="${thumbnail(NEXT, 'hqdefault.jpg?sqp=-oaymw&rs=AOn4')}" width="168" height="94"></a>
    <a id="video-title" href="/watch?v=${NEXT}" title="Next video">Next video</a>
  </ytd-compact-video-renderer>
  <ytd-compact-video-renderer>
    <a id="thumbnail" href="/watch?v=${NEXT}"><img src="${thumbnail(NEXT, 'mqdefault.webp', 'vi_webp')}" width="168" height="94"></a>
    <img src="${thumbnail(NEXT, 'mqdefault_6s.webp?du=3000', 'an_webp')}" width="168" height="94">
  </ytd-compact-video-renderer>
  <ytd-rich-item-renderer>
    <a href="/shorts/${SHORT}"><img width="168" height="300"></a>
    <h3>A short</h3>
  </ytd-rich-item-renderer>
  <ytd-comment-renderer>See <a href="/watch?v=${IN_COMMENT}">this one</a> too.</ytd-comment-renderer>
</body>`;
const IMAGE = '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360"><rect width="480" height="360" fill="#c00"/></svg>';

const profile = await mkdtemp(join(tmpdir(), 'youtube-browser-'));
const context = await launchWithExtension('dist-test', { profile, viewport: { width: 1280, height: 900 } });
await context.route(/^https:\/\/(www\.youtube\.com|i\d*\.ytimg\.com|yt3\.ggpht\.com)\//, route => {
  const url = route.request().url();
  if (url.startsWith('https://www.youtube.com/')) return route.fulfill({ contentType: 'text/html', body: WATCH });
  return route.fulfill({ contentType: 'image/svg+xml', body: IMAGE });
});
try {
  const worker = await activate(context, 'www.youtube.com');
  const page = await context.newPage();
  await page.goto(`https://www.youtube.com/watch?v=${PLAYING}`);
  // yt-dlp on this page from the button's quick actions; without the Python host here, it says so.
  await page.getByTitle('Open Gallery Collector').hover();
  await page.getByRole('button', { name: 'yt-dlp', exact: true }).click();
  await page.getByText(/^Failed: .*native messaging host/).waitFor();
  await page.getByTitle('Open Gallery Collector').click();

  const detected = () => worker.evaluate(() => new Promise(done => {
    const request = indexedDB.open('media-library', 1);
    request.onsuccess = () => {
      const read = request.result.transaction('library').objectStore('library').get('detected');
      read.onsuccess = () => { request.result.close(); done((read.result ?? []).map(({ mediaUrl, linkUrl, title }) => ({ mediaUrl, linkUrl, title }))); };
    };
  }));
  const video = (id, title) => ({ mediaUrl: thumbnail(id), linkUrl: `https://www.youtube.com/watch?v=${id}`, title });
  // The page's own video has a card before any scan, under the page's title; nothing else of the page is listed yet.
  await page.getByText('This page\'s video', { exact: false }).waitFor();
  assert.deepEqual(await detected(), [video(PLAYING, 'Playing video')], 'the video the page plays is listed without a scan');
  // A click on download video only asks what would be saved (no host here: it fails, and nothing was started).
  await page.getByRole('button', { name: 'get link', exact: true }).waitFor();
  await page.getByRole('button', { name: 'download video', exact: true }).waitFor();

  await page.getByRole('button', { name: 'scan', exact: true }).click();
  let found = [];
  for (let tries = 0; tries < 50 && found.length < 3; tries++) {
    found = await detected();
    await page.waitForTimeout(100);
  }
  assert.deepEqual(found.sort((a, b) => a.mediaUrl.localeCompare(b.mediaUrl)),
    [video(PLAYING, 'Playing video'), video(NEXT, 'Next video'), video(SHORT, 'A short')],
    'one entry per video, nothing of the site\'s own, not the video linked from a comment');
  // The videos the page suggests wait behind one row; the page's own video stays in view, under them (the newest end).
  const panel = page.locator('#gallery-collector-root');
  const others = page.getByRole('button', { name: /2 other videos on this page/ });
  await others.waitFor();
  assert.equal(await panel.getByText('Next video', { exact: true }).count(), 0, 'suggested videos are not shown until asked for');
  assert.equal(await page.getByText('This page\'s video', { exact: false }).count(), 1);
  await others.click();
  await panel.getByText('Next video', { exact: true }).waitFor();
  assert.equal(await page.getByText('YouTube video', { exact: false }).count(), 2, 'cards say what they are');
  const cardTops = await Promise.all(['Next video', 'Playing video'].map(async title => (await panel.getByText(title, { exact: true }).boundingBox()).y));
  assert.ok(cardTops[1] > cardTops[0] && (await others.boundingBox()).y < cardTops[1], 'the page\'s video is last, the row of the others just above it');

  // A saved video with its streams: each link says what it is, and an expired one says so.
  const future = Math.floor(Date.now() / 1000) + 3600;
  const stream = (itag, mime, expire) => `https://rr1---sn-test.googlevideo.com/videoplayback?expire=${expire}&itag=${itag}&mime=${encodeURIComponent(mime)}`;
  await writeFile(join(profile, 'saved.json'), JSON.stringify([{ ...video(NEXT, 'Next video'), postUrl: `https://www.youtube.com/watch?v=${PLAYING}`,
    directUrls: [stream(18, 'video/mp4', future)], audioUrl: stream(251, 'audio/webm', 1000) }]));
  // A file's items go to the archive, but those a re-dl keyword names: this one stays, in the imported tab.
  await page.getByRole('button', { name: /^saved/ }).click();
  await page.getByRole('tab', { name: /^re-dl/ }).click();
  await page.getByLabel('Keywords of URLs that expire').fill('googlevideo.com');
  await page.locator('#gallery-collector-root input[type=file]').setInputFiles(join(profile, 'saved.json'));
  await page.getByRole('tab', { name: 'imported 1', exact: true }).click();
  const withSound = page.getByRole('link', { name: '360p + sound ↗' });
  await withSound.waitFor();
  assert.match(await withSound.getAttribute('title'), /^Works until /);
  const audio = page.getByRole('link', { name: 'audio 160k ↗' });
  assert.match(await audio.getAttribute('title'), /expired/);
  console.log('PASS: the page\'s video listed without a scan, the suggested ones behind a row; YouTube videos detected once each, linked and titled; the site\'s own pictures left out; streams labelled; yt-dlp from the quick actions.');
} finally {
  await context.close();
}
