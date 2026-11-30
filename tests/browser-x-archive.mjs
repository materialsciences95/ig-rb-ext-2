// Archive X (src/lib/xArchive.ts) on a made-up page built like X's bookmarks: a list that keeps only the
// posts near the screen in the page (the rest are removed as it scrolls), loads ten more at its end,
// and once shows "Something went wrong" with a Retry. Posts of each kind: a picture, two pictures and a
// quoted post, a video (its files named in tw-interceptor.js's store, or not), a GIF, text alone; one
// picture arrives late. The library first, bundled into the page; then the action in the extension (the
// build of `npm run build:test`): pause and resume on its status line, and stop & save while paused.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';
import { activate } from './activate.mjs';
import { chromium, launchWithExtension } from '../packages/browser-guard/testing/extensionBrowser.mjs';

const bundle = (await build({
  stdin: { contents: `export * from './src/lib/xArchive'; export { PauseControl } from './src/lib/pauseControl'; export { exportContent, importContent } from './src/lib/library/export';`, resolveDir: '.', loader: 'ts' },
  bundle: true, write: false, format: 'iife', globalName: 'xa',
})).outputFiles[0].text;

const TOTAL = 40;
const PAGE = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Bookmarks / X</title>
<style>body{margin:0}#list{position:relative}article{position:absolute;left:0;height:300px;width:600px;overflow:hidden}img,video{width:100px;height:100px}</style></head><body>
<textarea id="__gallery_tw_videos" style="display:none">https://video.twimg.com/amplify_video/10002/vid/avc1/320x180/low.mp4?tag=14
https://video.twimg.com/amplify_video/10002/vid/avc1/1280x720/high.mp4?tag=14
https://video.twimg.com/amplify_video/10002/pl/list.m3u8
https://evil.example/amplify_video/10007/vid/avc1/1280x720/x.mp4
javascript:alert(1)//video.twimg.com/amplify_video/10012/vid/1280x720/x.mp4</textarea>
<textarea id="__gallery_tw_posts" style="display:none">1019\t[{"type":"video","url":"https://pbs.twimg.com/amplify_video_thumb/20019/img/p.jpg","video":"https://video.twimg.com/amplify_video/20019/vid/avc1/1280x720/v.mp4?tag=16"}]
1024\t[{"type":"photo","url":"https://pbs.twimg.com/media/Api1.jpg"},{"type":"photo","url":"https://pbs.twimg.com/media/Api2.png"}]
1029\t[{"type":"photo","url":"https://evil.example/media/x.jpg"},{"type":"video","url":"https://pbs.twimg.com/x.jpg","video":"javascript:alert(1)"}]
1034\tnot json</textarea>
<div id="list"></div>
<script>
const TOTAL = ${TOTAL}, H = 300, list = document.getElementById('list'), shown = new Map();
let loaded = 10, loading = false, failedOnce = false;
window.retryClicks = 0;
const header = (user, id) => '<div data-testid="Tweet-User-Avatar"><img src="https://pbs.twimg.com/profile_images/' + id + '/a_normal.jpg"></div>'
  + '<a href="/' + user + '/status/' + id + '"><time datetime="2025-03-' + String(1 + id % 28).padStart(2, '0') + 'T10:00:00.000Z">Mar</time></a>';
const photo = name => '<div data-testid="tweetPhoto"><img src="https://pbs.twimg.com/media/' + name + '?format=jpg&name=small"></div>';
function post(i) {
  const article = document.createElement('article');
  article.setAttribute('data-testid', 'tweet');
  article.style.top = i * H + 'px';
  // Post 18, on screen when the banner shows, says X's error words, deep in it as X nests a post's text: not X's banner.
  const text = i === 18 ? '<div><div><div><div><div><div data-testid="tweetText"><span>Something went wrong. Try reloading.</span></div></div></div></div></div></div>'
    : '<div data-testid="tweetText">Post ' + i + '</div>';
  const kind = i % 5;
  let body = '';
  if (kind === 0) body = text + (i === 10 ? '<div data-testid="tweetPhoto"><img id="late"></div>' : photo('P' + i));
  // Two pictures, and a quoted post with a picture, text and date of its own; post 6 says nothing itself.
  if (kind === 1) body = (i === 6 ? '' : text) + photo('A' + i) + '<a href="/user' + i + '/status/' + (1000 + i) + '/photo/2">' + photo('B' + i) + '</a>'
    + '<div role="link" tabindex="0">' + header('quoted', 9000 + i) + '<div data-testid="tweetText">Quoted words</div>' + photo('Q' + i) + '</div>';
  if (kind === 2) body = text + '<div data-testid="videoPlayer"><video poster="https://pbs.twimg.com/amplify_video_thumb/' + (10000 + i) + '/img/still.jpg" src="blob:https://x.com/' + i + '"></video></div>';
  if (kind === 3) body = text + '<div data-testid="tweetPhoto"><img src="https://pbs.twimg.com/tweet_video_thumb/G' + i + '?format=jpg&name=small"></div>';
  // Post 19's player isn't mounted yet and post 24 shows no pictures: what X's API named for them is their media.
  if (kind === 4) body = text + (i === 19 ? '<div data-testid="videoPlayer"></div>' : '');
  article.innerHTML = header('user' + i, 1000 + i) + body
    + '<div role="group" aria-label="3 replies, ' + (10 + i) + ' reposts, 1,2' + String(i).padStart(2, '0') + ' likes, 5 bookmarks"></div>';
  if (i === 10) setTimeout(() => { article.querySelector('#late').src = 'https://pbs.twimg.com/media/Late?format=png&name=360x360'; }, 5);
  return article;
}
function render() {
  list.style.height = loaded * H + 'px';
  for (let i = 0; i < loaded; i++) {
    const near = i * H > scrollY - 600 && i * H < scrollY + 1400;
    if (near && !shown.has(i)) { shown.set(i, post(i)); list.append(shown.get(i)); }
    if (!near && shown.has(i)) { shown.get(i).remove(); shown.delete(i); }
  }
}
function more() {
  if (loading || loaded >= TOTAL) return;
  loading = true;
  if (loaded === 20 && !failedOnce) {
    failedOnce = true;
    const banner = document.createElement('div');
    banner.innerHTML = '<span><span>Something went wrong. Try reloading.</span></span><div><button><span>Retry</span></button></div>';
    banner.querySelector('button').onclick = () => { window.retryClicks++; banner.remove(); loading = false; more(); };
    document.body.append(banner);
    return;
  }
  setTimeout(() => { loaded += 10; loading = false; render(); }, 60);
}
addEventListener('scroll', () => { render(); if (scrollY + innerHeight >= document.documentElement.scrollHeight - 50) more(); });
render();
</script></body></html>`;

const browser = await chromium.launch({ executablePath: process.env.CHROME_EXECUTABLE });
const page = await browser.newPage();
await page.route('**/*', route => route.request().url() === 'https://x.com/i/bookmarks'
  ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: PAGE }) : route.abort());

try {
  await page.goto('https://x.com/i/bookmarks');
  await page.addScriptTag({ content: bundle });

  // What a page lists, and a picture's full size.
  assert.deepEqual(await page.evaluate(() => [
    'https://x.com/i/history', 'https://x.com/i/history/', 'https://x.com/i/history/likes', 'https://x.com/i/history/bookmarks',
    'https://x.com/i/bookmarks', 'https://x.com/i/bookmarks/1790000000000000000', 'https://twitter.com/someone/likes',
    'https://x.com/someone', 'https://x.com/someone/', 'https://x.com/someone/with_replies', 'https://x.com/NASA/reposts', 'https://x.com/someone/media', 'https://x.com/someone/status/1',
    'https://x.com/home', 'https://x.com/explore', 'https://x.com/i/lists/1', 'https://example.com/i/bookmarks', 'nonsense',
  ].map(xa.xListKind)), ['bookmarks', 'bookmarks', 'likes', 'bookmarks', 'bookmarks', 'bookmarks', 'likes',
    'profile', 'profile', 'profile', 'profile', 'profile', 'posts', 'posts', 'posts', 'posts', null, null]);
  assert.deepEqual(await page.evaluate(() => ['https://x.com/someone/media', 'https://x.com/Home', 'https://x.com/i/history', 'https://example.com/someone'].map(xa.xProfileName)),
    ['someone', null, null, null]);
  assert.deepEqual(await page.evaluate(() => [
    'https://pbs.twimg.com/media/GZx1?format=jpg&name=small',
    'https://pbs.twimg.com/media/GZx1?format=png&name=900x900',
    'https://pbs.twimg.com/media/GZx1.jpg:large',
    'https://pbs.twimg.com/media/GZx1.png',
    'https://pbs.twimg.com/amplify_video_thumb/123/img/still.jpg?name=small',
    'https://pbs.twimg.com/amplify_video_thumb/123/img/still.jpg',
    'https://pbs.twimg.com/card_img/123/abc?format=jpg&name=small',
    'https://pbs.twimg.com/profile_images/1/a_normal.jpg',
    'https://example.com/media/a?name=small',
  ].map(xa.fullSizeTwimg)), [
    'https://pbs.twimg.com/media/GZx1?format=jpg&name=orig',
    'https://pbs.twimg.com/media/GZx1?format=png&name=orig',
    'https://pbs.twimg.com/media/GZx1?format=jpg&name=orig',
    'https://pbs.twimg.com/media/GZx1?format=png&name=orig',
    'https://pbs.twimg.com/amplify_video_thumb/123/img/still.jpg?name=orig',
    'https://pbs.twimg.com/amplify_video_thumb/123/img/still.jpg',
    'https://pbs.twimg.com/card_img/123/abc?format=jpg&name=small',
    'https://pbs.twimg.com/profile_images/1/a_normal.jpg',
    'https://example.com/media/a?name=small',
  ]);

  // The whole list, to its end: every post, though at most a few are in the page at once.
  const run = await page.evaluate(async () => {
    const statuses = [];
    const archive = await xa.archiveX(new AbortController().signal, status => statuses.push(status), 1500);
    const json = xa.exportContent(archive.items, 'json');
    return { ...archive, statuses, json, imported: xa.importContent(json, 'x.json').length, inPage: document.querySelectorAll('article').length,
      marked: [...document.querySelectorAll('article, article *')].filter(el => [...el.attributes].some(({ name }) => !['data-testid', 'style', 'src', 'href', 'datetime', 'role', 'aria-label', 'poster', 'tabindex', 'id'].includes(name))).length };
  });
  assert.equal(run.kind, 'bookmarks');
  assert.equal(run.name, 'bookmarks');
  assert.equal(run.ended, 'end');
  assert.equal(run.posts, TOTAL);
  assert.ok(run.inPage < 12, `the page holds only the posts near the screen (${run.inPage})`);
  assert.equal(run.withMedia, 34, 'all but the 6 posts of text alone');
  assert.equal(run.items.length, 6 + 16 + 8 + 8 + 8 + 1 + 2, 'an entry for each media, one for a post with none');
  assert.equal(await page.evaluate(() => window.retryClicks), 1, 'Retry pressed once, when the list stopped loading, though a post above says the same words');
  assert.equal(run.marked, 0, 'nothing is written on the page\'s posts');
  assert.match(run.statuses.at(-1), /^Archiving bookmarks: \d+ posts \(\d+ with media\), at Mar \d+, 2025$/);
  assert.equal(run.imported, run.items.length, 'the file reads back whole');

  const entries = JSON.parse(run.json);
  assert.equal(entries.length, TOTAL, 'one entry a post: its pictures grouped');
  const of = id => entries.find(entry => (entry.items?.[0] ?? entry).postUrl === `https://x.com/user${id}/status/${1000 + id}`);
  // A picture: its full size, the size the page showed beside it, and what the post says.
  assert.deepEqual(of(0), {
    mediaUrl: 'https://pbs.twimg.com/media/P0?format=jpg&name=orig', postUrl: 'https://x.com/user0/status/1000', isVideo: false,
    thumbnailUrl: 'https://pbs.twimg.com/media/P0?format=jpg&name=small', source: 'gallery', username: 'user0', caption: 'Post 0',
    postedAt: '2025-03-21T10:00:00.000Z', avatarUrl: 'https://pbs.twimg.com/profile_images/1000/a_normal.jpg', likes: 1200, reposts: 10,
  });
  // A picture that came after its post did.
  assert.equal(of(10).mediaUrl, 'https://pbs.twimg.com/media/Late?format=png&name=orig');
  // Two pictures: one group under the post's address; the quoted post's picture, text and date are not its own.
  assert.equal(of(1).group, 'https://x.com/user1/status/1001');
  assert.deepEqual(of(1).items.map(item => item.mediaUrl), ['https://pbs.twimg.com/media/A1?format=jpg&name=orig', 'https://pbs.twimg.com/media/B1?format=jpg&name=orig']);
  assert.equal(of(1).items[0].caption, 'Post 1');
  assert.equal(of(6).items[0].caption, undefined, 'a post that says nothing has no caption, not the quoted post\'s');
  assert.equal(of(6).items[0].postedAt, '2025-03-27T10:00:00.000Z');
  // A video whose files X named: the largest, its poster beside it.
  assert.deepEqual([of(2).mediaUrl, of(2).isVideo, of(2).thumbnailUrl],
    ['https://video.twimg.com/amplify_video/10002/vid/avc1/1280x720/high.mp4?tag=14', true, 'https://pbs.twimg.com/amplify_video_thumb/10002/img/still.jpg']);
  // One it named none for (what else the page wrote into the store is no file of X's): the poster, standing for the post's video.
  for (const id of [7, 12]) {
    const poster = `https://pbs.twimg.com/amplify_video_thumb/${10000 + id}/img/still.jpg`;
    assert.deepEqual([of(id).mediaUrl, of(id).thumbnailUrl, of(id).isVideo, of(id).linkUrl, of(id).pageVideo],
      [poster, poster, false, `https://x.com/user${id}/status/${1000 + id}`, true], 'the poster is its picture, so the card shows it');
  }
  // A GIF: its file is where X keeps every GIF's.
  assert.deepEqual([of(3).mediaUrl, of(3).isVideo, of(3).thumbnailUrl],
    ['https://video.twimg.com/tweet_video/G3.mp4', true, 'https://pbs.twimg.com/tweet_video_thumb/G3?format=jpg&name=orig']);
  // Media the page never drew, as X's API named it (tw-interceptor.js's post store): a video's file and poster, two photos at full size.
  assert.deepEqual([of(19).mediaUrl, of(19).isVideo, of(19).thumbnailUrl],
    ['https://video.twimg.com/amplify_video/20019/vid/avc1/1280x720/v.mp4?tag=16', true, 'https://pbs.twimg.com/amplify_video_thumb/20019/img/p.jpg']);
  assert.deepEqual(of(24).items.map(item => [item.mediaUrl, item.thumbnailUrl]), [
    ['https://pbs.twimg.com/media/Api1?format=jpg&name=orig', 'https://pbs.twimg.com/media/Api1?format=jpg&name=small'],
    ['https://pbs.twimg.com/media/Api2?format=png&name=orig', 'https://pbs.twimg.com/media/Api2?format=png&name=small']]);
  // What the page wrote there that is no media of X's, or no list of it, is left out.
  for (const id of [29, 34]) assert.equal(of(id).mediaUrl, `https://x.com/user${id}/status/${1000 + id}`);
  // Text alone: the post's own address.
  assert.deepEqual([of(4).mediaUrl, of(4).caption, of(4).thumbnailUrl], ['https://x.com/user4/status/1004', 'Post 4', undefined]);

  // A second run on the page goes on with what the first read, though the page shows only its last posts now.
  const again = await page.evaluate(async () => {
    const stop = new AbortController();
    setTimeout(() => stop.abort(), 200);
    const { posts, ended, items } = await xa.archiveX(stop.signal, () => {});
    return { posts, ended, entries: items.length };
  });
  assert.deepEqual(again, { posts: TOTAL, ended: 'stopped', entries: run.items.length });

  // An account's timeline: named after the account, in the status and the file.
  const profile = await page.evaluate(async () => {
    history.pushState(null, '', '/someone/media');
    const statuses = [];
    const stop = new AbortController();
    setTimeout(() => stop.abort(), 300);
    const { kind, name } = await xa.archiveX(stop.signal, status => statuses.push(status));
    history.pushState(null, '', '/i/bookmarks');
    return { kind, name, status: statuses[0] };
  });
  assert.deepEqual([profile.kind, profile.name], ['profile', 'someone']);
  assert.match(profile.status, /^Archiving @someone's posts: /);

  // Only the last page's posts are kept (M6): the run on the account's page forgot the bookmarks, so a
  // run back on them starts again from the posts the page shows now.
  const forgotten = await page.evaluate(async () => {
    const stop = new AbortController();
    setTimeout(() => stop.abort(), 200);
    return (await xa.archiveX(stop.signal, () => {})).posts;
  });
  assert.ok(forgotten > 0 && forgotten < TOTAL, `the bookmarks read before are forgotten (${forgotten} of ${TOTAL})`);

  // Leaving the page (X moves between its pages without loading) ends it with what it has.
  const left = await page.evaluate(async () => {
    setTimeout(() => history.pushState(null, '', '/home'), 100);
    return (await xa.archiveX(new AbortController().signal, () => {})).ended;
  });
  assert.equal(left, 'left');

  // Paused (src/lib/pauseControl.ts): nothing scrolled or pressed and no end, though it takes longer than
  // Retry's wait and the end's (1.5 s each here); what the user scrolls to by hand is read all the same.
  // A page loaded afresh: nothing read on it yet. Paused the moment X shows its error banner, before
  // the run's next frame.
  await page.goto('https://x.com/i/bookmarks');
  await page.addScriptTag({ content: bundle });
  await page.evaluate(() => {
    window.pause = new xa.PauseControl();
    window.statuses = [];
    window.archiving = xa.archiveX(new AbortController().signal, status => statuses.push(status), 1500, pause).then(archive => (window.ended = archive));
    new MutationObserver((records, observer) => {
      if (!records.some(record => [...record.addedNodes].some(node => node.textContent.includes('Something went wrong')))) return;
      pause.setPaused(true);
      observer.disconnect();
    }).observe(document.body, { childList: true });
  });
  await page.waitForFunction(() => pause.paused);
  const atBanner = await page.evaluate(() => scrollY);
  await page.waitForTimeout(2500);
  assert.deepEqual(await page.evaluate(() => [scrollY, window.retryClicks, !!window.ended]), [atBanner, 0, false],
    'paused: the page is not scrolled, Retry is not pressed, the run does not end');
  assert.match(await page.evaluate(() => statuses.at(-1)), /^Paused at 20 posts \(to Mar \d+, 2025\): scroll by hand or resume$/);
  // By hand: Retry pressed, and the list scrolled on a little at a time, not to its end; the run reads the posts that come.
  await page.getByRole('button', { name: 'Retry' }).click();
  await page.waitForFunction(() => loaded === 30);
  for (const y of [5810, 6340, 6870, 7400]) {
    await page.evaluate(y => scrollTo(0, y), y);
    await page.waitForTimeout(100);
  }
  await page.waitForTimeout(1000);
  assert.equal(await page.evaluate(() => scrollY), 7400, 'paused: the page stays where it was scrolled by hand');
  assert.match(await page.evaluate(() => statuses.at(-1)), /^Paused at 30 posts /, 'the posts scrolled to by hand are read');
  // Resumed, it scrolls on from there, to the list's end. Paused there, it does not end; resumed, it ends a whole wait later.
  await page.evaluate(() => pause.setPaused(false));
  await page.waitForFunction(() => scrollY > 7400);
  assert.match(await page.evaluate(() => statuses.at(-1)), /^Archiving bookmarks: /);
  await page.waitForFunction(() => loaded === 40 && scrollY >= document.documentElement.scrollHeight - innerHeight - 2);
  await page.evaluate(() => pause.setPaused(true));
  await page.waitForTimeout(2500);
  assert.equal(await page.evaluate(() => !!window.ended), false, 'paused at the list\'s end: no end');
  const resumedAt = await page.evaluate(() => { pause.setPaused(false); return performance.now(); });
  const resumed = await page.evaluate(() => archiving.then(({ ended, posts, items }) => ({ ended, posts, entries: items.length, at: performance.now() })));
  assert.deepEqual([resumed.ended, resumed.posts, resumed.entries], ['end', TOTAL, run.items.length], 'it ends and saves as before');
  assert.ok(resumed.at - resumedAt > 1400, `the end is waited for afresh from the resume (${Math.round(resumed.at - resumedAt)} ms)`);
  assert.equal(await page.evaluate(() => window.retryClicks), 1, 'only the user pressed Retry');
  // X's banner that every Retry leaves up: the run says the list is cut off, not that it reached its end.
  const cut = await page.evaluate(async () => {
    const banner = document.createElement('div');
    banner.innerHTML = '<span><span>Something went wrong. Try reloading.</span></span><div><button><span>Retry</span></button></div>';
    let presses = 0;
    banner.querySelector('button').onclick = () => { presses++; };
    document.body.append(banner);
    scrollTo(0, document.documentElement.scrollHeight);
    const { ended } = await xa.archiveX(new AbortController().signal, () => {}, 1500);
    banner.remove();
    return { ended, presses };
  });
  assert.deepEqual(cut, { ended: 'error', presses: 5 });
  console.log('browser-x-archive: ok');
} finally {
  await browser.close();
}

// The action in the extension: on X's bookmarks, html → X → Archive these posts.
const context = await launchWithExtension('dist-test', { viewport: { width: 1280, height: 720 } });
await context.route(/^https:\/\/x\.com\//, route => route.request().url() === 'https://x.com/i/bookmarks'
  ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: PAGE }) : route.abort());
try {
  const worker = await activate(context, 'x.com');
  const tab = await context.newPage();
  await tab.goto('https://x.com/i/bookmarks');
  await tab.getByTitle('Open Gallery Collector').click();
  await tab.getByRole('button', { name: 'html', exact: true }).click();
  await tab.getByRole('button', { name: 'Archive these posts (.json)', exact: true }).click();
  const status = tab.getByRole('status').filter({ hasText: /^(Archiving|Paused)/ });
  await status.filter({ hasText: /^Archiving bookmarks: 40 posts/ }).waitFor();

  // Paused from the panel: the button says resume, the status says so, and the page stays where the user scrolls it.
  await status.getByRole('button', { name: 'pause', exact: true }).click();
  const resume = status.getByRole('button', { name: 'resume', exact: true });
  await resume.waitFor();
  assert.equal(await resume.getAttribute('title'), 'Resume: scroll on from where the page is now');
  await status.filter({ hasText: /^Paused at 40 posts \(to Mar \d+, 2025\): scroll by hand or resume/ }).waitFor();
  await tab.evaluate(() => scrollTo(0, 0));
  await tab.waitForTimeout(1000);
  assert.equal(await tab.evaluate(() => scrollY), 0, 'paused: not scrolled');

  // The panel closed, the same line above the on-page button: resumed there, it scrolls on; paused
  // again, stop & save saves what there is.
  await tab.locator('#gallery-collector-root [data-panel]').getByTitle('Close', { exact: true }).last().click();
  await resume.click();
  await tab.waitForFunction(() => scrollY > 1000);
  await status.getByRole('button', { name: 'pause', exact: true }).click();
  await resume.waitFor();
  const downloaded = tab.waitForEvent('download');
  await status.getByRole('button', { name: 'stop & save', exact: true }).click();
  const file = await downloaded;
  assert.match(file.suggestedFilename(), /^x-bookmarks-\d{4}-\d\d-\d\d\.json$/);
  assert.equal(JSON.parse(await readFile(await file.path(), 'utf8')).length, TOTAL, 'every post saved');
  // Ended: its line keeps the result, without pause, resume or stop (the action's slots are cleared).
  const archived = tab.getByRole('status').filter({ hasText: 'Archived 40 posts (34 with media), stopped: 49 entries' });
  await archived.waitFor();
  assert.equal(await archived.getByRole('button').count(), 0, 'ended: no pause, resume or stop & save left on its line');

  // From the extension's window, which shows the tab's status through its agent: paused there, the page's own line says so too.
  await worker.evaluate(() => chrome.storage.local.set({ panelHome: 'window' }));
  await tab.getByTitle('Open Gallery Collector').click();
  let win;
  for (let tries = 0; tries < 50 && !win; tries++) {
    win = context.pages().find(candidate => candidate.url().endsWith('/panel.html'));
    await tab.waitForTimeout(100);
  }
  await win.getByText(/Connecting/).waitFor({ state: 'detached' });
  await win.getByRole('button', { name: 'html', exact: true }).click();
  await win.getByRole('button', { name: 'Archive these posts (.json)', exact: true }).click();
  const winStatus = win.getByRole('status').filter({ hasText: /^(Archiving|Paused)/ });
  await winStatus.getByRole('button', { name: 'pause', exact: true }).click();
  await winStatus.filter({ hasText: /^Paused at 40 posts/ }).getByRole('button', { name: 'resume', exact: true }).waitFor();
  await status.filter({ hasText: /^Paused at 40 posts/ }).getByRole('button', { name: 'resume', exact: true }).waitFor();
  const fromWindow = tab.waitForEvent('download');
  await winStatus.getByRole('button', { name: 'stop & save', exact: true }).click();
  assert.match((await fromWindow).suggestedFilename(), /^x-bookmarks-\d{4}-\d\d-\d\d\.json$/);
  const winArchived = win.getByRole('status').filter({ hasText: /^Archived 40 posts .*, stopped: / });
  await winArchived.waitFor();
  assert.equal(await winArchived.getByRole('button').count(), 0, 'ended, in the window: no pause, resume or stop & save left');

  // Turned off while paused: it stops, and saves nothing.
  await win.getByRole('button', { name: 'html', exact: true }).click();
  await win.getByRole('button', { name: 'Archive these posts (.json)', exact: true }).click();
  await winStatus.getByRole('button', { name: 'pause', exact: true }).click();
  await winStatus.getByRole('button', { name: 'resume', exact: true }).waitFor();
  let saved = 0;
  tab.on('download', () => saved++);
  await worker.evaluate(() => globalThis.deactivateSite('x.com'));
  await tab.locator('#gallery-collector-root').waitFor({ state: 'detached' });
  await tab.waitForTimeout(1500);
  assert.equal(saved, 0, 'turned off while paused: nothing is saved');
  console.log('browser-x-archive (extension): ok');
} finally {
  await context.close();
}
