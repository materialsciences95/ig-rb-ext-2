// Instagram's home feed: two articles back to back, shaped as the owner pasted them (4.69.0): a reel
// whose header has an audio line naming another account ("Suggested for you", /reels/audio/ID/ and
// that account's link), and a carousel with "Liked by" another account, its caption cut short
// ("... more"). Each post's media takes its own author, caption, date and likes (spelled out in
// full: "and 8,606 others", not the rounded "8.6K"), read inside its own
// article: not the audio's account, not the liker, not the other post's. Before 4.69.0 feed media
// had no author, caption or date at all. Run like browser-smoke.mjs, after `npm run build:test`.
import assert from 'node:assert/strict';
import { activate } from './activate.mjs';
import { launchWithExtension } from '../packages/browser-guard/testing/extensionBrowser.mjs';

const photo = id => `https://scontent.cdninstagram.com/v/t51.82787-15/${id}_n.jpg?stp=dst-jpg_e35_s1080x1080_tt6&amp;_nc_ht=scontent.cdninstagram.com`;
const avatar = id => `https://scontent.cdninstagram.com/v/t51.82787-19/${id}_n.jpg?stp=dst-jpg_s150x150_tt6`;
const name = user => `<span class="xt0psk2"><span class="xjp7ctv"><div><a href="/${user}/" role="link"><div><div><span dir="auto">${user}</span></div></div></a></div></span></span>`;
const byline = (user, code, datetime, below = '') => `<div class="row">
    <div><span role="link"><img alt="${user}'s profile picture" src="${avatar(`${user}_pic`)}" width="32" height="32"></span></div>
    <div><div>
      <div class="first-row"><div>${name(user)}</div><div><span>•</span><div><a href="/p/${code}/" role="link"><span><time datetime="${datetime}" title="Nov 18, 2026">3h</time></span></a></div></div></div>
      ${below}
    </div></div>
  </div>`;
const slides = ids => `<div role="presentation"><ul style="display:flex;list-style:none;margin:0;padding:0">${ids.map(id =>
  `<li><div class="_aagu"><div class="_aagv"><img alt="Photo by someone" src="${photo(id)}" width="300" height="300"></div></div></li>`).join('')}</ul></div>`;
const caption = (user, text) => `<div><div class="x1rg5ohu">${name(user)}</div><span dir="auto"><div style="display:inline"><span dir="auto">${text}</span></div><span>...&nbsp;<div role="button" style="display:inline-block"><span>more</span></div></span></span></div>`;

// The reel: the audio line under the byline names another account, and is "Suggested for you".
const REEL = `<article>
  ${byline('reel_poster', 'REEL111', '2026-11-18T03:54:03.000Z', `<div class="second-row"><span>Suggested for you</span>
    <a href="/reels/audio/1234567890/" role="link">audio_artist · Original audio</a> <a href="/audio_artist/" role="link">audio_artist</a></div>`)}
  ${slides(['8101_1'])}
  <section><span>Liked by <a href="/someone_else/">someone_else</a> and <a href="/p/REEL111/liked_by/">12 others</a></span></section>
  ${caption('reel_poster', '#cats #magic #reels')}
</article>`;
// The carousel: liked by another account, its caption cut short.
const CAROUSEL = `<article>
  ${byline('carousel_poster', 'CAR222', '2026-11-18T18:19:45.000Z')}
  ${slides(['8202_1', '8202_2'])}
  <section><a href="/p/CAR222/liked_by/"><img alt="" src="${avatar('liker_pic')}" width="18" height="18"></a>
    <div><span>Liked by <a href="/liker_x/" role="link"><span>liker_x</span></a> and <a href="/p/CAR222/liked_by/"><span>8,606 others</span></a></span></div></section>
  ${caption('carousel_poster', 'Sometimes, repair looks like hugging your friend. Instead of')}
</article>`;
const PAGE = `<title>Instagram</title><body style="margin:0"><main><div style="width:470px">${REEL}${CAROUSEL}</div></main></body>`;
const IMAGE = '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1080"><rect width="1080" height="1080" fill="#3a5"/></svg>';

const context = await launchWithExtension('dist-test', { viewport: { width: 1280, height: 1600 } });
await context.route(/^https:\/\/(www\.instagram\.com|scontent\.cdninstagram\.com)\//, route =>
  route.request().url().startsWith('https://www.instagram.com/')
    ? route.fulfill({ contentType: 'text/html', body: PAGE })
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
  await page.goto('https://www.instagram.com/');
  await page.getByTitle('Start IG Capture').click();

  const REEL_DETAILS = { post: 'REEL111', username: 'reel_poster', caption: '#cats #magic #reels', postedAt: '2026-11-18T03:54:03.000Z', likes: 13 };
  const CAROUSEL_DETAILS = { post: 'CAR222', username: 'carousel_poster', caption: 'Sometimes, repair looks like hugging your friend. Instead of', postedAt: '2026-11-18T18:19:45.000Z', likes: 8607 };
  const expected = { '8101_1': REEL_DETAILS, '8202_1': CAROUSEL_DETAILS, '8202_2': CAROUSEL_DETAILS };
  const placed = async () => Object.fromEntries((await detected()).filter(item => item.source === 'instagram').map(item => [
    item.mediaUrl.match(/(\d+_\d)_n\.jpg/)?.[1] ?? item.mediaUrl,
    { post: item.postUrl.match(/\/p\/(\w+)\//)?.[1] ?? item.postUrl, username: item.username, caption: item.caption, postedAt: item.postedAt, likes: item.likes },
  ]));
  const sorted = object => JSON.stringify(Object.fromEntries(Object.entries(object).sort()));
  for (let tries = 0; tries < 80 && sorted(await placed()) !== sorted(expected); tries++) await page.waitForTimeout(100);
  assert.equal(sorted(await placed()), sorted(expected), 'each post\'s media under its own author, caption and date; no profile picture among them');
  console.log('PASS: two feed posts back to back each give their media their own author (not the audio line\'s account or a liker), caption (without "... more"), date and likes.');
} finally {
  await context.close();
}
