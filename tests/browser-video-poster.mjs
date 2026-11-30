// A video and the picture drawn for it are one item, the video (4.113.0), on made-up x.com and
// instagram.com pages built as the sites draw them. X: a player with its poster drawn under it as an
// image of its own, a video whose player isn't mounted (the picture alone), a GIF. + over any of them
// saves the video with the picture as its poster, under its post; the scan lists the video and not
// its poster, and takes a poster back once X's answer names its video. Instagram: a reel's cover is
// an image of its own in the player's place; + saves the video with the cover as its poster, and the
// capture lists the cover only until the video is found. Before 4.113.0 + saved the picture, and both
// lists held the picture beside the video. Run like browser-smoke.mjs, after `npm run build:test`.
import assert from 'node:assert/strict';
import { activate } from './activate.mjs';
import { launchWithExtension } from '../packages/browser-guard/testing/extensionBrowser.mjs';

const IMAGE = '<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720"><rect width="1280" height="720" fill="#467"/></svg>';
const stored = (worker, list) => worker.evaluate(list => new Promise(done => {
  const request = indexedDB.open('media-library', 1);
  request.onsuccess = () => {
    const read = request.result.transaction('library').objectStore('library').get(list);
    read.onsuccess = () => { request.result.close(); done(read.result ?? []); };
  };
}), list);
/** Waits until `read()` passes `ready`, and returns what it read last. */
async function until(page, read, ready) {
  let value = await read();
  for (let tries = 0; tries < 60 && !ready(value); tries++) {
    await page.waitForTimeout(100);
    value = await read();
  }
  return value;
}
/** Hovers `target` and presses the + shown for it, which must be titled `title`. */
async function plus(page, target, title) {
  await page.mouse.move(3, 3);
  await page.locator(target).hover();
  await page.getByTitle(title, { exact: true }).click({ timeout: 3000 }).catch(() => assert.fail(`no "${title}" over ${target}`));
}

// ---------------------------------------------------------------------------------------- X
const FILE_1 = 'https://video.twimg.com/amplify_video/5001/vid/avc1/1280x720/a.mp4?tag=14';
const FILE_2 = 'https://video.twimg.com/ext_tw_video/5002/pu/vid/avc1/1280x720/b.mp4?tag=12';
const GIF = 'https://video.twimg.com/tweet_video/Gif3.mp4';
const poster = (path, size = 'small') => `https://pbs.twimg.com/${path}?format=jpg&name=${size}`;
const tweet = (id, body) => `<article data-testid="tweet" id="t${id}" style="width:600px;margin:0 0 40px 80px">
  <div data-testid="Tweet-User-Avatar"><img src="https://pbs.twimg.com/profile_images/${id}/a_normal.jpg" width="40" height="40"></div>
  <a href="/user${id}/status/${id}"><time datetime="2026-11-2${id % 10}T10:00:00.000Z">Nov 2${id % 10}</time></a>
  <div data-testid="tweetText">Post ${id}</div>
  ${body}
  <div role="group" aria-label="3 replies, 14 reposts, 1,2${id} likes"></div></article>`;
const X_PAGE = `<!DOCTYPE html><title>Home / X</title><body style="margin:0">
<textarea id="__gallery_tw_videos" style="display:none">${FILE_1}</textarea>
${tweet(101, `<div data-testid="videoPlayer" style="position:relative;width:520px;height:292px">
  <img src="${poster('amplify_video_thumb/5001/img/a.jpg')}" style="position:absolute;inset:0;width:520px;height:292px">
  <div style="position:absolute;inset:0"><video poster="${poster('amplify_video_thumb/5001/img/a.jpg')}" src="blob:https://x.com/101" style="width:520px;height:292px"></video></div></div>`)}
${tweet(102, `<div data-testid="tweetPhoto"><img src="${poster('ext_tw_video_thumb/5002/pu/img/b.jpg')}" style="width:520px;height:292px"></div>`)}
${tweet(103, `<div data-testid="videoPlayer"><video poster="https://pbs.twimg.com/tweet_video_thumb/Gif3.jpg" src="${GIF}" style="width:300px;height:200px"></video></div>`)}
<article data-testid="tweet" id="ad" style="width:600px;margin:0 0 40px 80px"><div data-testid="tweetText">Promoted</div>
  <div data-testid="videoPlayer"><video poster="${poster('amplify_video_thumb/5009/img/ad.jpg')}" src="blob:https://x.com/ad" style="width:520px;height:292px"></video></div></article>
${tweet(104, `<a href="/user104/status/104/photo/1"><div data-testid="tweetPhoto"><img src="https://pbs.twimg.com/media/Ph4?format=jpg&name=small" style="width:520px;height:292px"></div></a>`)}
</body>`;

// ------------------------------------------------------------------------------- Instagram
const cover = id => `https://scontent.cdninstagram.com/v/t51.82787-15/${id}_n.jpg?stp=dst-jpg_e15_tt6&_nc_ht=scontent.cdninstagram.com`;
// A reel's file names its asset (`xpv_asset_id`), as Instagram's do.
const efg = id => encodeURIComponent(Buffer.from(JSON.stringify({ xpv_asset_id: id, vencode_tag: 'xpv_progressive.INSTAGRAM.CLIPS.C3.720' })).toString('base64'));
const reelFile = name => `https://scontent.cdninstagram.com/o1/v/t2/f2/m86/${name}.mp4?efg=${efg({ ONE: 11, TWO: 22, THREE: 33, FOUR: 44, FIVE: 55 }[name])}&_nc_ht=scontent.cdninstagram.com&oh=${name}`;
const nest = (depth, inner) => '<div>'.repeat(depth) + inner + '</div>'.repeat(depth);
// A reel as the feed draws it: the cover an image of its own, the player beside it, 8 levels down, in the same place.
// `over`: the player is drawn over the cover (else the cover over the player, as before the reel plays).
const reel = (code, id, src, over) => `<article style="margin:0 0 30px 60px;width:400px">
  <header><a href="/someone_${code}/">someone</a></header>
  <div id="${code}" style="position:relative;width:360px;height:480px">
    <img alt="" aria-hidden="true" src="${cover(id).replace(/&/g, '&amp;')}" style="position:absolute;inset:0;width:360px;height:480px">
    <div style="height:480px${over ? ';position:relative' : ''}">${nest(8, `<video playsinline muted ${src ? `src="${src.replace(/&/g, '&amp;')}"` : ''} style="display:block;width:360px;height:480px"></video>`)}</div>
  </div>
  <a href="/reel/${code}/"><time datetime="2026-11-20T10:00:00.000Z">Nov 20</time></a>
</article>`;
const IG_PAGE = `<!DOCTYPE html><title>Instagram</title><body style="margin:0"><main>
  ${reel('RL1', 8101, '', false)}
  ${reel('RL2', 8102, reelFile('TWO'), true)}
  ${reel('RL3', 8103, reelFile('THREE'), false)}
</main></body>`;

const context = await launchWithExtension('dist-test', { viewport: { width: 1280, height: 900 } });
// A short video recorded from a canvas (as browser-video-size.mjs records its): what every video address here answers, so a preview can play it.
const recorder = await context.newPage();
const VIDEO = Buffer.from(await recorder.evaluate(async () => {
  const canvas = Object.assign(document.createElement('canvas'), { width: 320, height: 180 });
  const paint = canvas.getContext('2d');
  const media = new MediaRecorder(canvas.captureStream(10), { mimeType: 'video/webm' });
  const chunks = [];
  media.ondataavailable = event => chunks.push(event.data);
  const done = new Promise(resolve => { media.onstop = resolve; });
  media.start();
  for (let frame = 0; frame < 5; frame++) {
    paint.fillStyle = `hsl(${frame * 60} 60% 50%)`;
    paint.fillRect(0, 0, 320, 180);
    await new Promise(resolve => setTimeout(resolve, 60));
  }
  media.stop();
  await done;
  return btoa(String.fromCharCode(...new Uint8Array(await new Blob(chunks).arrayBuffer())));
}), 'base64');
await recorder.close();
await context.route(/^https:\/\/((www\.)?x\.com|[a-z]+\.twimg\.com|www\.instagram\.com|scontent\.cdninstagram\.com)\//, route => {
  const url = route.request().url();
  if (url === 'https://x.com/home' || url === 'https://x.com/user101/status/101') return route.fulfill({ contentType: 'text/html; charset=utf-8', body: X_PAGE });
  if (url === 'https://www.instagram.com/') return route.fulfill({ contentType: 'text/html; charset=utf-8', body: IG_PAGE });
  if (/\.mp4/.test(url)) return route.fulfill({ contentType: 'video/webm', body: VIDEO });
  return /twimg|cdninstagram/.test(url) ? route.fulfill({ contentType: 'image/svg+xml', body: IMAGE }) : route.abort();
});
try {
  const worker = await activate(context, 'x.com');
  const page = await context.newPage();
  await page.goto('https://x.com/home');
  const saved = () => stored(worker, 'saved');
  const savedAs = async mediaUrl => (await until(page, saved, items => items.some(item => item.mediaUrl === mediaUrl))).find(item => item.mediaUrl === mediaUrl);
  const pick = (item, fields) => item && Object.fromEntries(fields.map(field => [field, item[field]]));

  // A player, its poster drawn under it as an image too: the video's file, the poster its picture, the post's text.
  await plus(page, '#t101 video', 'Save this video');
  assert.deepEqual(pick(await savedAs(FILE_1), ['isVideo', 'thumbnailUrl', 'postUrl', 'username', 'caption', 'source', 'linkUrl']), {
    isVideo: true, thumbnailUrl: poster('amplify_video_thumb/5001/img/a.jpg', 'orig'), postUrl: 'https://x.com/user101/status/101',
    username: 'user101', caption: 'Post 101', source: 'gallery', linkUrl: undefined,
  }, 'the player saves its video, under its post');
  // Saved, the same + shows it saved.
  await page.mouse.move(3, 3);
  await page.locator('#t101 video').hover();
  await page.getByTitle('Remove from Saved', { exact: true }).waitFor({ timeout: 3000 });

  // A GIF: its file is at a fixed address.
  await plus(page, '#t103 video', 'Save this video');
  assert.deepEqual(pick(await savedAs(GIF), ['isVideo', 'thumbnailUrl', 'postUrl']),
    { isVideo: true, thumbnailUrl: 'https://pbs.twimg.com/tweet_video_thumb/Gif3.jpg', postUrl: 'https://x.com/user103/status/103' });

  // A picture of a post is saved as before: the picture, linked to its post.
  await plus(page, '#t104 img[src*="/media/"]', 'Save thumbnail and its link');
  await until(page, saved, items => items.length === 3);
  assert.deepEqual((await saved()).map(item => item.isVideo), [true, true, false]);
  assert.ok(!(await saved()).some(item => /_video_thumb\//.test(item.mediaUrl)), 'no poster saved as a picture');

  // A video X named no file for yet: its picture, standing for the post's video.
  const STAND_IN = poster('ext_tw_video_thumb/5002/pu/img/b.jpg', 'orig');
  await plus(page, '#t102 img[src*="_video_thumb"]', 'Save this video');
  assert.deepEqual(pick(await savedAs(STAND_IN), ['isVideo', 'pageVideo', 'linkUrl', 'postUrl', 'thumbnailUrl']),
    { isVideo: false, pageVideo: true, linkUrl: 'https://x.com/user102/status/102', postUrl: 'https://x.com/user102/status/102', thumbnailUrl: STAND_IN });

  // The scan: the video with its poster, not the poster beside it. A video no answer of X named yet is its poster.
  await page.getByTitle('Open Gallery Collector').click();
  await page.getByRole('button', { name: 'scan', exact: true }).click();
  const detected = () => stored(worker, 'detected');
  const has = (items, part) => items.some(item => item.mediaUrl.includes(part));
  let found = await until(page, detected, items => has(items, 'amplify_video/5001') && has(items, 'ext_tw_video_thumb/5002'));
  assert.deepEqual(pick(found.find(item => item.mediaUrl === FILE_1), ['isVideo', 'thumbnailUrl', 'postUrl']),
    { isVideo: true, thumbnailUrl: poster('amplify_video_thumb/5001/img/a.jpg', 'orig'), postUrl: 'https://x.com/user101/status/101' });
  assert.ok(!has(found, 'amplify_video_thumb/5001'), 'the poster of a listed video is not listed beside it');
  assert.ok(!has(found, 'tweet_video_thumb/Gif3'), 'nor a GIF\'s');
  assert.ok(has(found, 'ext_tw_video_thumb/5002'), 'the picture of a video whose file isn\'t known is listed');

  // X's answer names the video: it is listed, and its poster, listed before, is taken back.
  await page.evaluate(file => { document.getElementById('__gallery_tw_videos').value += '\n' + file; }, FILE_2);
  await page.getByRole('button', { name: 'scan', exact: true }).click();
  found = await until(page, detected, items => has(items, 'ext_tw_video/5002') && !has(items, 'ext_tw_video_thumb/5002'));
  assert.ok(has(found, 'ext_tw_video/5002'), 'the video is listed once its file is known');
  assert.ok(!has(found, 'ext_tw_video_thumb/5002'), 'its poster, listed before, is taken back from the detected list');
  assert.equal(found.find(item => item.mediaUrl === FILE_2).thumbnailUrl, poster('ext_tw_video_thumb/5002/pu/img/b.jpg', 'orig'));

  // The one card: it shows the poster, and resting the pointer on it plays the video in the preview beside it.
  const card = page.locator(`a[aria-label="Open media"][href="${FILE_1}"]`);
  assert.equal(await card.locator('img').getAttribute('src'), poster('amplify_video_thumb/5001/img/a.jpg', 'orig'), 'the card shows the poster');
  // The list glides to its newest after a scan: the card is rested on once it stays where it is.
  const top = () => card.evaluate(link => link.getBoundingClientRect().top);
  for (let same = 0, before = await top(); same < 4; before = await top()) {
    await page.waitForTimeout(300);
    same = await top() === before ? same + 1 : 0;
  }
  await card.hover();
  const playing = page.getByRole('tooltip').locator('video');
  await playing.waitFor({ timeout: 5000 });
  assert.deepEqual(await playing.evaluate(video => [video.src, video.poster, video.autoplay]), [FILE_1, poster('amplify_video_thumb/5001/img/a.jpg', 'orig'), true], 'the preview plays the video');
  await playing.evaluate(video => video.readyState >= 2 || new Promise((resolve, reject) => { video.onloadeddata = resolve; video.onerror = reject; }));
  await page.keyboard.press('Escape');

  // The picture standing for it (its player isn't mounted) now saves the video, onto the item saved for it before: still one.
  await page.locator('#gallery-collector-root [data-panel]').getByTitle('Close', { exact: true }).last().click();
  await plus(page, '#t102 img[src*="_video_thumb"]', 'Save this video');
  assert.deepEqual(pick(await savedAs(FILE_2), ['isVideo', 'thumbnailUrl', 'postUrl', 'caption']),
    { isVideo: true, thumbnailUrl: STAND_IN, postUrl: 'https://x.com/user102/status/102', caption: 'Post 102' });
  assert.deepEqual((await until(page, saved, items => items.length === 4)).map(item => item.mediaUrl).sort(), [FILE_1, FILE_2, GIF, 'https://pbs.twimg.com/media/Ph4?format=jpg&name=small'].sort(), 'the file took the place of the picture that stood for it');
  await page.mouse.move(3, 3);
  await page.locator('#t102 img[src*="_video_thumb"]').hover();
  await page.getByTitle('Remove from Saved', { exact: true }).waitFor({ timeout: 3000 });
  // On a post's own page, a video in an article that is no post (an ad among the replies) is not the page's post's video.
  await page.goto('https://x.com/user101/status/101');
  await page.mouse.move(3, 3);
  await page.locator('#ad video').hover();
  await page.getByTitle('Save thumbnail and its link', { exact: true }).waitFor({ timeout: 3000 });
  assert.equal(await page.getByTitle('Save this video', { exact: true }).count(), 0, 'an ad\'s video is not saved as the post\'s');
  console.log('PASS: X: + over a video\'s player, its preview picture or a GIF saves the video with the picture as its poster, under its post; the scan lists a video without its poster beside it, and takes a poster back once the video is known.');
  await page.close();

  // Instagram. The panel closed: + over a reel whose video has a file saves the video, its cover the poster.
  await activate(context, 'www.instagram.com');
  const insta = await context.newPage();
  await insta.goto('https://www.instagram.com/');
  await plus(insta, '#RL2 video', 'Save this post\'s media');
  const two = (await until(insta, saved, items => items.some(item => item.source === 'instagram'))).find(item => item.source === 'instagram');
  assert.deepEqual(pick(two, ['mediaUrl', 'isVideo', 'thumbnailUrl', 'postUrl']),
    { mediaUrl: reelFile('TWO'), isVideo: true, thumbnailUrl: cover(8102), postUrl: 'https://www.instagram.com/reel/RL2/' }, 'the reel\'s video, its cover as the poster');

  // The cover drawn over the player: + over it is the video too.
  await plus(insta, '#RL3 img', 'Save this post\'s media');
  const three = (await until(insta, saved, items => items.some(item => item.postUrl.includes('/RL3/')))).find(item => item.postUrl.includes('/RL3/'));
  assert.deepEqual(pick(three, ['mediaUrl', 'isVideo', 'thumbnailUrl']), { mediaUrl: reelFile('THREE'), isVideo: true, thumbnailUrl: cover(8103) }, 'over the cover: the video, not the cover');

  // Captured: a reel whose video isn't found yet is its cover; one whose video is found is the video, the cover on it.
  await insta.getByTitle('Start IG Capture').click();
  await insta.getByRole('button', { name: 'scan', exact: true }).click();
  const captured = async () => (await detected()).filter(item => item.source === 'instagram')
    .map(item => `${item.postUrl.match(/reel\/(\w+)/)?.[1]} ${item.isVideo ? 'video' : 'picture'} ${item.mediaUrl.match(/(\w+)\.(mp4|jpg)/)?.[1]}${item.thumbnailUrl ? ` (${item.thumbnailUrl.match(/(\w+)\.jpg/)?.[1]})` : ''}`).sort();
  const first = ['RL1 picture 8101_n', 'RL2 video TWO (8102_n)', 'RL3 video THREE (8103_n)'];
  assert.deepEqual(await until(insta, captured, items => JSON.stringify(items) === JSON.stringify(first)), first);

  // The first reel (the one nearest the middle of the screen: the one watched) plays: its video is found, and the cover listed for it is taken back.
  await insta.evaluate(src => { scrollTo(0, 0); document.querySelector('#RL1 video').src = src; }, reelFile('ONE'));
  await insta.getByRole('button', { name: 'scan', exact: true }).click();
  const both = ['RL1 video ONE (8101_n)', 'RL2 video TWO (8102_n)', 'RL3 video THREE (8103_n)'];
  assert.deepEqual(await until(insta, captured, items => JSON.stringify(items) === JSON.stringify(both)), both, 'one card a reel: the video, its cover as the poster');

  // + over the cover (drawn over the player) saves that one card.
  await plus(insta, '#RL1 img', 'Save this post\'s media');
  const one = (await until(insta, saved, items => items.some(item => item.postUrl.includes('/RL1/')))).filter(item => item.postUrl.includes('/RL1/'));
  assert.deepEqual(one.map(item => pick(item, ['mediaUrl', 'isVideo', 'thumbnailUrl'])), [{ mediaUrl: reelFile('ONE'), isVideo: true, thumbnailUrl: cover(8101) }]);

  // A post of two videos, its second slide drawn later. Its first video and cover: one card. The second slide's cover drawn
  // before its video is found: which cover is whose isn't told, so both are pictures again. Its video found: both covers
  // go again, the first one too (a cover taken back, listed again, is taken back again), without a scan sending the list again.
  const slide = (id, file) => `<div class="slide" style="position:relative;width:360px;height:480px">
    <img alt="" src="${cover(id).replace(/&/g, '&amp;')}" style="position:absolute;inset:0;width:360px;height:480px">
    <div style="height:480px;position:relative">${nest(8, `<video muted ${file ? `src="${file.replace(/&/g, '&amp;')}"` : ''} style="display:block;width:360px;height:480px"></video>`)}</div></div>`;
  await insta.evaluate(html => document.querySelector('main').insertAdjacentHTML('beforeend', html), `<article style="margin:0 0 30px 60px;width:400px">
    <header><a href="/someone_CAR4/">someone</a></header><div id="CAR4">${slide(8104, '')}</div>
    <a href="/p/CAR4/"><time datetime="2026-11-20T10:00:00.000Z">Nov 20</time></a></article>`);
  const read = async () => (await detected()).filter(item => item.source === 'instagram' && item.postUrl.includes('/CAR4/'))
    .map(item => `CAR4 ${item.isVideo ? 'video' : 'picture'} ${item.mediaUrl.match(/(\w+)\.(mp4|jpg)/)?.[1]}`).sort();
  // `scan`: pressed (which sends the whole list again), else what auto-detect sends as the page changes.
  const settle = async (expected, scan = true) => {
    if (scan) await insta.getByRole('button', { name: 'scan', exact: true }).click();
    return until(insta, read, items => JSON.stringify(items) === JSON.stringify(expected));
  };
  // A video's file is put under the post of the video watched (the one nearest the middle of the screen): each is brought there first.
  const play = (at, src) => insta.evaluate(([at, src]) => {
    const video = document.querySelectorAll('#CAR4 video')[at];
    video.scrollIntoView({ block: 'center' });
    video.src = src;
  }, [at, src]);
  await play(0, reelFile('FOUR'));
  assert.deepEqual(await settle(['CAR4 video FOUR']), ['CAR4 video FOUR'], 'one slide: the video, its cover on it');
  await insta.evaluate(html => document.getElementById('CAR4').insertAdjacentHTML('beforeend', html), slide(8105, ''));
  const unfolded = ['CAR4 picture 8104_n', 'CAR4 picture 8105_n', 'CAR4 video FOUR'];
  assert.deepEqual(await settle(unfolded, false), unfolded, 'two covers, one video: both pictures');
  await play(1, reelFile('FIVE'));
  assert.deepEqual(await settle(['CAR4 video FIVE', 'CAR4 video FOUR'], false), ['CAR4 video FIVE', 'CAR4 video FOUR'], 'both videos found: no cover left as a picture');
  console.log('PASS: Instagram: + over a reel (its player or its cover) saves the video with the cover as its poster; the capture lists a reel\'s cover only until its video is found.');
} finally {
  await context.close();
}
