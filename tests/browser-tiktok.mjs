// TikTok's web app (src/lib/tiktok.ts): + over a feed item's video saves it as one video card, linked to the
// video's own page (which the item names nowhere), its cover as its picture, its file from TikTok's own answer
// to the page, read only after a hovered video lacked one; the card's hover preview plays the file. A LIVE card
// and the feed's placeholders get no buttons, a grid tile of the same video shows it saved, × hides the whole
// item and pauses it, and an answer the page makes up with another site's file is not taken. A stand-in of
// www.tiktok.com shaped like a pasted /following page (made-up handles, ids and captions). Run like
// browser-smoke.mjs, after `npm run build:test`.
import assert from 'node:assert/strict';
import { activate } from './activate.mjs';
import { launchWithExtension } from '../packages/browser-guard/testing/extensionBrowser.mjs';

const ID = String((1700000000n << 32n) + 4242n);
const OTHER = String((1700000000n << 32n) + 777n);
const PAGE_URL = `https://www.tiktok.com/@maker.one/video/${ID}`;
const COVER = 'https://p16-sign.tiktokcdn-us.com/tos-useast5-p-0068-tx/cover1~tplv-tiktokx-origin.image?x-expires=1&x-signature=first';
const API_COVER = 'https://p16-sign.tiktokcdn-us.com/tos-useast5-p-0068-tx/cover1~tplv-tiktokx-origin.image?x-expires=2&x-signature=api';
const FILE = `https://v16-webapp-prime.tiktok.com/video/tos/useast2a/clip1/?a=1988&mime_type=video_mp4&qs=0&vid=${ID}`;
const AVATAR = 'https://p16-sign.tiktokcdn-us.com/tos-useast5-avt-0068-tx/maker1~tplv-tiktokx-cropcenter:100:100.jpeg';
const PHOTO = String((1700000000n << 32n) + 999n);
const COVER2 = 'https://p16-sign.tiktokcdn-us.com/tos-useast5-p-0068-tx/cover2~tplv-tiktokx-origin.image?x-signature=two';
const FILE2 = `https://v16-webapp-prime.tiktok.com/video/tos/useast2a/clip2/?a=1988&mime_type=video_mp4&vid=${OTHER}`;
const ANSWER = JSON.stringify({ itemList: [{ id: ID, desc: 'A made-up caption #fyp', createTime: 1700000000,
  author: { id: '6800000000000000001', uniqueId: 'maker.one', nickname: 'Maker One', avatarThumb: AVATAR },
  video: { playAddr: FILE, cover: API_COVER, width: 576, height: 1024, duration: 3 }, stats: { diggCount: 10812, shareCount: 725 } }] });

const article = `<article id="one-column-item-0" data-scroll-index="0" data-e2e="recommend-list-item-container" style="display:flex;gap:12px;margin:20px">
  <section id="media-card-0" aria-label="Watch in full screen" data-e2e="feed-video" style="position:relative;width:300px;height:533px">
    <canvas width="300" height="533" style="position:absolute;inset:0"></canvas>
    <div class="css-x-BasePlayerContainer-DivVideoPlayerContainer" style="position:absolute;inset:0">
      <div class="DivContainer" style="position:absolute;inset:0">
        <div class="Box" style="position:absolute;inset:0"><span><picture><img alt="A made-up caption #fyp" src="${COVER.replace(/&/g, '&amp;')}"
          style="position:absolute;inset:0;width:100%;height:100%"></picture></span></div>
        <div class="DivBasicPlayerWrapper" style="position:absolute;inset:0"><div id="xgwrapper-0-${ID}" class="xgplayer-container tiktok-web-player"><div>
          <video id="playing" crossorigin="use-credentials" style="width:100%;height:100%;position:absolute;top:0;left:0"></video></div></div></div>
      </div>
      <div data-key-interaction="video_card" style="position:absolute;inset:0">
        <div><button aria-label="Volume">vol</button><button data-e2e="more-menu-icon" data-more-menu-item-id="${ID}">…</button></div>
        <div style="position:absolute;bottom:20px;left:10px"><a href="/@maker.one"><p>Maker One</p></a><span> · 9-28</span>
          <div data-e2e="video-desc"><span>A made-up caption #fyp</span></div></div>
      </div>
    </div>
  </section>
  <section><a data-e2e="video-author-avatar" href="/@maker.one"><img alt="maker.one" src="${AVATAR}" style="width:48px;height:48px"></a>
    <div role="button" aria-label="Like video 10.8K likes"><strong data-e2e="like-count">10.8K</strong></div></section>
</article>`;
const live = `<article id="one-column-item-1" data-scroll-index="1" data-e2e="recommend-list-item-container" style="margin:20px">
  <section id="media-card-1" data-e2e="feed-video" style="position:relative;width:300px;height:400px">
    <a href="/@live.one/live?enter_from_merge=homepage_follow" style="position:absolute;inset:0">
      <img id="live-cover" src="https://p16-sign.tiktokcdn-us.com/tos-maliva-avt-0068/live1~tplv-tiktokx-cropcenter:720:720.webp" style="width:300px;height:300px">
      <video id="live-video" style="width:300px;height:300px"></video></a>
    <a href="/@live.one" style="position:absolute;bottom:0">Live One</a><button data-e2e="more-menu-icon" data-more-menu-item-id="${OTHER}">…</button>
  </section>
</article>`;
const placeholders = [2, 3, 4].map(n => `<article data-scroll-index="${n}" shape="vertical" data-e2e="recommend-list-item-container" style="width:200px;height:300px;margin:20px;background:#eee"></article>`).join('');
const tile = `<div id="tile" style="margin:20px"><a href="/@maker.one/video/${ID}"><img src="${COVER.replace(/&/g, '&amp;')}" alt="" style="width:180px;height:240px"></a></div>
  <div id="photo-tile" style="margin:20px"><a href="/@maker.one/photo/${PHOTO}"><img src="https://p16-sign.tiktokcdn-us.com/photo1~tplv-photomode-image.jpeg" alt="" style="width:180px;height:240px"></a></div>`;
// A video's own page, loaded at its address: its data in the rehydration script, its cover beside its player.
const VIDEO_PAGE = `<!DOCTYPE html><title>Second | TikTok</title><body style="margin:0">
<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">${JSON.stringify({ __DEFAULT_SCOPE__: { 'webapp.video-detail': { itemInfo: { itemStruct: {
  id: OTHER, desc: 'The second made-up video', createTime: 1700000000, author: { uniqueId: 'maker.two' },
  video: { playAddr: FILE2, cover: COVER2, width: 720, height: 1280 }, stats: { diggCount: 5, shareCount: 1 } } } } } })}</script>
<div id="page-player" style="position:relative;width:360px;height:640px;margin:20px">
  <div class="Box" style="position:absolute;inset:0"><picture><img src="${COVER2.replace(/&/g, '&amp;')}" style="width:100%;height:100%"></picture></div>
  <div class="DivBasicPlayerWrapper" style="position:absolute;inset:0"><div id="xgwrapper-0-${OTHER}"><div><video id="page-video" style="width:360px;height:640px;position:absolute;top:0;left:0"></video></div></div></div>
</div>
<script>document.getElementById('page-video').src = URL.createObjectURL(new Blob([new Uint8Array(16)], { type: 'video/mp4' }));</script></body>`;
const FEED = `<!DOCTYPE html><title>Following - TikTok</title><body style="margin:0;display:flex;flex-wrap:wrap">${article}${live}${placeholders}${tile}
<script>
  // TikTok plays from a blob (Media Source): the element's address is no file.
  const blob = URL.createObjectURL(new Blob([new Uint8Array(16)], { type: 'video/mp4' }));
  document.getElementById('playing').src = blob;
  document.getElementById('live-video').src = blob;
  window.feed = () => fetch('/api/following/item_list/?count=8').then(answer => answer.text());
  window.nativeFetch = () => window.fetch.toString().includes('[native code]');
</script></body>`;

const context = await launchWithExtension('dist-test', { viewport: { width: 1280, height: 1100 } });
// A short video, recorded from a canvas, served as the file.
const recorder = await context.newPage();
const clip = Buffer.from(await recorder.evaluate(async () => {
  const canvas = Object.assign(document.createElement('canvas'), { width: 320, height: 568 });
  const paint = canvas.getContext('2d');
  const media = new MediaRecorder(canvas.captureStream(10), { mimeType: 'video/webm' });
  const chunks = [];
  media.ondataavailable = event => chunks.push(event.data);
  const done = new Promise(resolve => { media.onstop = resolve; });
  media.start();
  for (let frame = 0; frame < 5; frame++) {
    paint.fillStyle = `hsl(${frame * 60} 60% 50%)`;
    paint.fillRect(0, 0, 320, 568);
    await new Promise(resolve => setTimeout(resolve, 60));
  }
  media.stop();
  await done;
  return btoa(String.fromCharCode(...new Uint8Array(await new Blob(chunks).arrayBuffer())));
}), 'base64');
await recorder.close();
const COVER_PICTURE = '<svg xmlns="http://www.w3.org/2000/svg" width="576" height="1024"><rect width="576" height="1024" fill="#2b6"/></svg>';
await context.route(/^https:\/\/([\w-]+\.)*(tiktok\.com|tiktokcdn-us\.com)\//, route => {
  const url = route.request().url();
  if (url.startsWith('https://www.tiktok.com/api/following/item_list/')) return route.fulfill({ contentType: 'application/json', body: ANSWER });
  if (url.startsWith(`https://www.tiktok.com/@maker.two/video/${OTHER}`)) return route.fulfill({ contentType: 'text/html', body: VIDEO_PAGE });
  if (url.startsWith('https://www.tiktok.com/')) return route.fulfill({ contentType: 'text/html', body: FEED });
  if (url.startsWith('https://v16-webapp-prime.tiktok.com/')) return route.fulfill({ contentType: 'video/webm', body: clip });
  return route.fulfill({ contentType: 'image/svg+xml', body: COVER_PICTURE });
});

try {
  const worker = await activate(context, 'www.tiktok.com');
  const saved = () => worker.evaluate(() => new Promise(done => {
    const request = indexedDB.open('media-library', 1);
    request.onsuccess = () => {
      const read = request.result.transaction('library').objectStore('library').get('saved');
      read.onsuccess = () => { request.result.close(); done(read.result ?? []); };
    };
  }));
  const page = await context.newPage();
  await page.goto('https://www.tiktok.com/following');
  const buttons = () => page.locator('#gallery-collector-root').getByRole('button', { name: /^(Save|Remove from Saved|Hide from this page)/ });
  const hover = async selector => {
    await page.mouse.move(1270, 1090);
    const box = await page.locator(selector).boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 3);
  };

  // Nothing of the page is wrapped before a video is hovered (browser-guard RULES.md 1.1b).
  await page.waitForTimeout(500);
  assert.ok(await page.evaluate(() => window.nativeFetch()), 'the page\'s own fetch until a video is hovered');

  // LIVE and the placeholders: no buttons.
  await hover('#live-video');
  await page.waitForTimeout(700);
  assert.equal(await buttons().count(), 0, 'no + or × over a LIVE card');
  await hover('[data-scroll-index="3"]');
  await page.waitForTimeout(400);
  assert.ok(await page.evaluate(() => { const { x, y, height, width } = document.querySelector('[data-scroll-index="3"]').getBoundingClientRect();
    return document.elementFromPoint(x + width / 2, y + height / 3)?.dataset.scrollIndex === '3'; }), 'the pointer is over the placeholder');
  assert.equal(await buttons().count(), 0, 'none over a placeholder');

  // A video with no file named yet: hovered, the extension reads TikTok's next answers; the page's own
  // made-up answer with another site's file is not taken.
  await hover('#playing');
  const save = page.getByTitle('Save this video');
  await save.waitFor({ timeout: 3000 }).catch(() => assert.fail('no + over the feed\'s video'));
  for (let tries = 0; tries < 30 && await page.evaluate(() => window.nativeFetch()); tries++) await page.waitForTimeout(100);
  assert.ok(!await page.evaluate(() => window.nativeFetch()), 'TikTok\'s answers read once a hovered video lacked its file');
  await page.evaluate(() => window.feed());
  // Then the page makes up an answer (the tap reads any answer of its own): another site's file and cover for the video.
  await page.evaluate(id => fetch('data:application/json,' + encodeURIComponent(JSON.stringify({ itemList: [{ id, author: { uniqueId: 'maker.one' },
    video: { playAddr: 'https://evil.example/v.mp4?mime_type=video_mp4', cover: 'https://evil.example/c.jpg' } }] }))).then(answer => answer.text()), ID);
  await page.waitForTimeout(300);
  await hover('#playing');
  await save.click();
  for (let tries = 0; tries < 30 && !(await saved()).length; tries++) await page.waitForTimeout(100);
  const [item, ...more] = await saved();
  assert.equal(more.length, 0, 'one card');
  assert.deepEqual({ ...item, id: undefined, savedAt: undefined }, { ...item, id: undefined, savedAt: undefined,
    mediaUrl: API_COVER, thumbnailUrl: API_COVER, linkUrl: PAGE_URL, postUrl: PAGE_URL, source: 'gallery', isVideo: true, pageVideo: true,
    directUrls: [FILE], username: 'maker.one', caption: 'A made-up caption #fyp', postedAt: '2023-11-14T22:13:20.000Z',
    avatarUrl: AVATAR, likes: 10812, reposts: 725, width: 576, height: 1024 });
  assert.equal(item.id, `page:${PAGE_URL}`, 'the video\'s page is what it is, whatever its signed addresses become');
  console.log('PASS: + over a TikTok feed video saves one video card: its page, its cover, its file from TikTok\'s answer, its details; LIVE and placeholders get no buttons; a made-up answer naming another site is not taken.');

  // Its cover signed anew: still shown saved; a grid tile of the same video too.
  await page.evaluate(() => { const cover = document.querySelector('#media-card-0 picture img'); cover.src = cover.src.replace('first', 'second'); });
  await hover('#playing');
  await page.getByTitle('Remove from Saved').waitFor({ timeout: 3000 }).catch(() => assert.fail('the re-signed cover\'s video not shown saved'));
  await hover('#tile img');
  await page.getByTitle('Remove from Saved').waitFor({ timeout: 3000 }).catch(() => assert.fail('the grid tile of the saved video not shown saved'));

  // The saved card's hover preview plays the file, its cover as its poster.
  await page.mouse.move(1270, 1090);
  await page.getByTitle('Open Gallery Collector').click();
  await page.getByRole('button', { name: /^saved/ }).click();
  const root = page.locator('#gallery-collector-root');
  await root.locator('.card').first().locator('[aria-label="Open media"]').hover();
  const preview = await page.waitForFunction(() => {
    const video = document.getElementById('gallery-collector-root').shadowRoot.querySelector('[role="tooltip"] video');
    return video && { src: video.getAttribute('src'), poster: video.getAttribute('poster') };
  }, null, { timeout: 5000 }).then(handle => handle.jsonValue()).catch(() => null);
  assert.deepEqual(preview, { src: FILE, poster: API_COVER }, 'the hover preview plays the video');
  await page.mouse.move(1270, 1090);
  await page.getByTitle('Close Gallery Collector').click().catch(() => {});
  console.log('PASS: a TikTok card stays saved as its cover is signed anew and from a grid tile, and its hover preview plays the video.');

  // A photo post's tile is a picture as anywhere: saved linked to its page.
  await hover('#photo-tile img');
  await page.getByTitle('Save thumbnail and its link').waitFor({ timeout: 3000 }).catch(() => assert.fail('no + over a photo post\'s tile'));

  // × hides the whole item, its actions too, and pauses its video.
  // Playing (a file here, so it plays in the test browser), as the feed's video does.
  await page.evaluate(async file => { const video = document.getElementById('playing'); video.muted = true; video.loop = true; video.src = file; await video.play(); }, FILE);
  await hover('#playing');
  await page.getByTitle('Hide from this page until reload').click();
  assert.ok(!await page.locator('#one-column-item-0').isVisible(), 'the whole feed item hidden');
  assert.ok(await page.evaluate(() => document.getElementById('playing').paused), 'its video paused');
  console.log('PASS: × hides a TikTok feed item whole and pauses its video; a photo post\'s tile saves as a picture.');

  // Turned off, the page's own fetch is back at once (not when the tap would have idled).
  assert.ok(!await page.evaluate(() => window.nativeFetch()), 'still reading TikTok\'s answers');
  await worker.evaluate(() => globalThis.deactivateSite('www.tiktok.com'));
  for (let tries = 0; tries < 30 && !await page.evaluate(() => window.nativeFetch()); tries++) await page.waitForTimeout(100);
  assert.ok(await page.evaluate(() => window.nativeFetch()), 'the page\'s own fetch once the site is turned off');
  await activate(context, 'www.tiktok.com');

  // A video's own page: its file and details from the page's rehydration data, its cover beside its player; nothing tapped.
  await page.goto(`https://www.tiktok.com/@maker.two/video/${OTHER}`);
  await hover('#page-video');
  await page.getByTitle('Save this video').click({ timeout: 5000 }).catch(() => assert.fail('no + over a video page\'s player'));
  for (let tries = 0; tries < 30 && (await saved()).length < 2; tries++) await page.waitForTimeout(100);
  const second = (await saved()).find(entry => entry.linkUrl.endsWith(OTHER));
  assert.deepEqual([second?.mediaUrl, second?.directUrls, second?.username, second?.likes], [COVER2, [FILE2], 'maker.two', 5], 'the video page\'s video, from its data');
  assert.ok(await page.evaluate(() => window.fetch.toString().includes('[native code]')), 'a video named by the page\'s data taps nothing');
  await hover('#page-video');
  await page.getByTitle('Hide from this page until reload').click();
  assert.ok(!await page.locator('#page-player').isVisible(), 'its player hidden whole, cover too');
  console.log('PASS: on a video\'s own page + saves its video from the page\'s data, tapping nothing, and × hides its player and cover; turned off, the page\'s fetch is its own again.');
} finally {
  await context.close();
}
