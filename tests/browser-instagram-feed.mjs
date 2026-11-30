// Instagram's home feed: three posts in view, a carousel of three and two posts of one picture,
// their pictures loading after capture started (as the feed loads them lazily). Each picture is
// its own post's: the carousel is one group of three, the two posts under it are not in it (4.56.0
// put every one under the first article in view, a group of five). Run like browser-smoke.mjs,
// after `npm run build:test`.
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { activate } from './activate.mjs';
import { launchWithExtension } from '../packages/browser-guard/testing/extensionBrowser.mjs';

const photo = id => `https://scontent.cdninstagram.com/v/t51.82787-15/${id}_n.jpg?stp=dst-jpg_e35&_nc_ht=scontent.cdninstagram.com`;
const POSTS = { CAR111: [photo('9021_1'), photo('9021_2'), photo('9021_3')], ONE222: [photo('9022_1')], TWO333: [photo('9023_1')] };
const article = ([code, photos]) => `<article style="margin:0 0 8px">
    <header><a href="/someone_${code}/">someone</a></header>
    <div role="presentation" style="display:flex;overflow:hidden;width:300px">${photos.map(url =>
      `<img data-later="${url.replace(/&/g, '&amp;')}" alt="" width="300" height="200">`).join('')}</div>
    <a href="/p/${code}/"><time datetime="2026-11-10T10:00:00.000Z">Nov 10</time></a>
  </article>`;
// The pictures load a moment after the panel opens, as a feed loads them.
const PAGE = `<title>Instagram</title><body style="margin:0"><main>${Object.entries(POSTS).map(article).join('')}</main>
<script>setTimeout(() => document.querySelectorAll('img[data-later]').forEach(img => { img.src = img.dataset.later; }), 2500);</script></body>`;
const IMAGE = '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1080"><rect width="1080" height="1080" fill="#b35"/></svg>';

const context = await launchWithExtension('dist-test', { viewport: { width: 1280, height: 1000 } });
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

  const placed = async () => Object.fromEntries((await detected()).filter(item => item.source === 'instagram')
    .map(item => [item.mediaUrl.match(/(\d+_\d)_n\.jpg/)?.[1], item.postUrl.match(/\/p\/(\w+)\//)?.[1] ?? item.postUrl]));
  const expected = { '9021_1': 'CAR111', '9021_2': 'CAR111', '9021_3': 'CAR111', '9022_1': 'ONE222', '9023_1': 'TWO333' };
  for (let tries = 0; tries < 80 && JSON.stringify(await placed()) !== JSON.stringify(expected); tries++) await page.waitForTimeout(100);
  const sorted = object => JSON.stringify(Object.fromEntries(Object.entries(object).sort()));
  assert.equal(sorted(await placed()), sorted(expected), 'each picture under its own post');

  // The list: the carousel one group of three; the other two posts their own cards.
  await page.getByText('3 from one @someone_CAR111 post').waitFor({ timeout: 5000 });
  assert.equal(await page.getByText(/from one/).count(), 1);

  // Saved before as single items (a file of them, as a library saved before 4.76.0 holds them): the
  // group offers **save as group** (4.77.0), which saves the three as one (a JSON export lists them as one entry).
  const folder = await mkdtemp(join(tmpdir(), 'ig-feed-'));
  await writeFile(join(folder, 'saved.json'), JSON.stringify(POSTS.CAR111.map(mediaUrl => ({ mediaUrl, postUrl: 'https://www.instagram.com/p/CAR111/', source: 'instagram', isVideo: false, username: null }))));
  const savedButton = page.getByRole('button', { name: /^saved/ });
  await savedButton.click();
  await page.locator('input[type=file]').setInputFiles(join(folder, 'saved.json'));
  await page.getByRole('button', { name: /^saved 3/ }).waitFor({ timeout: 5000 });
  await savedButton.click();
  await page.getByRole('button', { name: 'save as group' }).click();
  await page.getByRole('button', { name: 'all saved' }).waitFor({ timeout: 5000 });
  const saved = await worker.evaluate(() => new Promise(done => {
    const request = indexedDB.open('media-library', 1);
    request.onsuccess = () => {
      const read = request.result.transaction('library').objectStore('library').get('saved');
      read.onsuccess = () => { request.result.close(); done(read.result ?? []); };
    };
  }));
  assert.deepEqual(saved.map(item => item.group).sort(), Array(3).fill('https://www.instagram.com/p/CAR111/'), 'saved as one group, named by its post');

  // The group downloads its three pictures in one click (the browser's downloads, noted here instead of saved).
  await worker.evaluate(() => {
    self.downloaded = [];
    chrome.downloads.download = async ({ url }) => { self.downloaded.push(url); return self.downloaded.length; };
  });
  await page.getByRole('button', { name: 'Download all 3 to disk' }).click();
  let downloaded = [];
  for (let tries = 0; tries < 50 && downloaded.length < 3; tries++) {
    downloaded = await worker.evaluate(() => self.downloaded);
    await page.waitForTimeout(100);
  }
  assert.deepEqual(downloaded.sort(), [...POSTS.CAR111].sort(), 'download all saves the carousel\'s three pictures, nothing else');
  console.log('PASS: the home feed\'s pictures, loaded after capture started, each under its own post: a carousel\'s group holds its own three only, and downloads them in one click.');
} finally {
  await context.close();
}
