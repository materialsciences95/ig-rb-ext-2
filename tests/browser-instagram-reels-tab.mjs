// The Reels tab as Instagram draws it (4.71.0, from a reel the owner pasted): the account's name
// links /USER/reels/ (not /USER/), the caption is a `div[dir="auto"]` under it, the counts beside
// the video spans, the audio a /reels/audio/ID/ link, and the video 13 levels under the reel that
// holds the name. The reel showing takes its own account and caption, not the next reel's. Before
// 4.71.0 neither: `/USER/reels/` was no account, and the overlay was looked for 8 levels up only.
// Run like browser-smoke.mjs, after `npm run build:test`.
import assert from 'node:assert/strict';
import { activate } from './activate.mjs';
import { launchWithExtension } from '../packages/browser-guard/testing/extensionBrowser.mjs';

const thumb = id => `https://scontent.cdninstagram.com/v/t51.82787-15/${id}_n.jpg?stp=dst-jpg_e15_tt6&amp;_nc_ht=scontent.cdninstagram.com`;
const avatar = id => `https://scontent.cdninstagram.com/v/t51.2885-19/${id}_n.jpg?stp=dst-jpg_s150x150_tt6`;
const nest = (depth, inner) => '<div>'.repeat(depth) + inner + '</div>'.repeat(depth);
const count = n => `<div role="button"><div><div><div><span dir="auto"><span>${n}</span></span></div></div></div></div>`;
// One reel: the overlay (avatar and name, Follow, caption) beside the media, then the counts and audio.
const reel = (account, caption, id, top) => `<div style="position:absolute;left:400px;top:${top}px;width:377px;height:670px">
  <div class="overlay" style="position:absolute;bottom:0;left:0;z-index:1;color:#fff"><div></div><div><div><div><div>
    <a aria-label="${account} reels" href="/${account}/reels/" role="link"><div><div><span role="link"><img alt="${account}'s profile picture" src="${avatar(id)}" width="32" height="32"></span></div></div></a>
    <div><div><div><span dir="auto"><span><a aria-label="${account} reels" href="/${account}/reels/" role="link">${account}</a></span></span></div>
      <div><div role="button"><span dir="auto">Follow</span></div></div></div><div></div></div>
  </div></div></div>
  <div role="presentation"><div role="button"><div><div dir="auto">${caption}</div></div></div></div></div><div></div></div>
  <div data-virtualized="false"><div style="position:relative;width:377px;height:670px">
    <img alt="" aria-hidden="true" src="${thumb(id)}" style="position:absolute;inset:0;width:377px;height:670px">
    <div></div>
    <div style="height:670px"><div>${nest(8, '<video playsinline preload="none" style="display:block;width:377px;height:670px"></video>')}
      <div data-instancekey="v"><div aria-label="Video player" role="group"></div></div></div></div>
  </div></div>
  <div class="actions">${count('504K')}${count('4,213')}${count('7,676')}
    <a href="/reels/audio/28251946141145571/" role="link"><div class="_aagu"><div class="_aagv"><img alt="Audio image" src="${avatar(id)}" width="24" height="24"></div></div></a></div>
</div>`;
const PAGE = `<title>Reels • Instagram</title><body style="margin:0"><main>
  ${reel('panther.cat', 'Throwback wild fluffy creature cat!! 😈💥', '7301', 20)}
  ${reel('next.reeler', 'The next reel, not this one', '7302', 720)}
</main></body>`;
const IMAGE = '<svg xmlns="http://www.w3.org/2000/svg" width="720" height="1280"><rect width="720" height="1280" fill="#557"/></svg>';

const context = await launchWithExtension('dist-test', { viewport: { width: 1280, height: 900 } });
await context.route(/^https:\/\/(www\.instagram\.com|scontent\.cdninstagram\.com)\//, route =>
  route.request().url().startsWith('https://www.instagram.com/')
    ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: PAGE })
    : route.fulfill({ contentType: 'image/svg+xml', body: IMAGE }));
try {
  const worker = await activate(context, 'www.instagram.com');
  const detected = () => worker.evaluate(() => new Promise(done => {
    const request = indexedDB.open('media-library', 1);
    request.onsuccess = () => {
      const read = request.result.transaction('library').objectStore('library').get('detected');
      read.onsuccess = () => { request.result.close(); done(read.result ?? []); };
    };
  }));
  const page = await context.newPage();
  await page.goto('https://www.instagram.com/reels/REELtab001/');
  await page.getByTitle('Start IG Capture').click();
  await page.getByRole('button', { name: 'scan', exact: true }).click();

  const expected = [{ media: '7301', post: 'https://www.instagram.com/reel/REELtab001/', username: 'panther.cat', caption: 'Throwback wild fluffy creature cat!! 😈💥' }];
  const found = async () => (await detected()).filter(item => item.source === 'instagram')
    .map(item => ({ media: item.mediaUrl.match(/(\d+)_n\.jpg/)?.[1] ?? item.mediaUrl, post: item.postUrl, username: item.username, caption: item.caption }));
  for (let tries = 0; tries < 80 && JSON.stringify(await found()) !== JSON.stringify(expected); tries++) await page.waitForTimeout(100);
  assert.deepEqual(await found(), expected, 'the reel showing: its own account and caption, not the next reel\'s');
  console.log('PASS: the Reels tab: the reel showing takes its account (linked /USER/reels/) and caption from its own overlay, not the next reel\'s.');
} finally {
  await context.close();
}
