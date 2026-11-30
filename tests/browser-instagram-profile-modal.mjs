// An account's profile with one of its posts open in a modal over the grid (4.75.0, from the page the
// owner pasted: fixtures/instagram-profile-post-modal.html, @sfpc.study's profile with a carousel
// open, its page's scripts kept as data, the extension's own panel and Instagram's code taken out).
// The modal's post is one group of its own slides, "2 from one @sfpc.study post"; each grid
// thumbnail behind it goes to the post it links to, with that account (a pinned or shared reel's
// own); and the posts of the page visited before (@meantimephl's, still in the page's data, a
// carousel of 18 among them) are not listed at all. Before 4.75.0 everything the scripts and the
// loaded pictures held was put under the open post. Run like browser-smoke.mjs, after `npm run build:test`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { activate } from './activate.mjs';
import { launchWithExtension } from '../packages/browser-guard/testing/extensionBrowser.mjs';

const BODY = readFileSync(new URL('./fixtures/instagram-profile-post-modal.html', import.meta.url), 'utf8');
const PAGE = `<!doctype html><html><head><title>Instagram</title></head>${BODY}</html>`;
const IMAGE = '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350"><rect width="1080" height="1350" fill="#753"/></svg>';
// Each grid link's post and account, as its address names them (/USER/p/CODE/), and its picture's file.
const GRID = [...BODY.matchAll(/href="\/([\w.]+)\/(p|reel)\/([\w-]+)\/"[^>]*>[\s\S]*?<img[^>]*?src="[^"]*?\/(\d+)_\d+_\d+_n\.jpg/g)]
  .map(([, account, kind, code, file]) => ({ file, post: `https://www.instagram.com/${kind}/${code}/`, account }));

const context = await launchWithExtension('dist-test', { viewport: { width: 1280, height: 1000 } });
await context.route(/^https:\/\/(www\.instagram\.com|[\w-]+\.cdninstagram\.com)\//, route =>
  route.request().url().startsWith('https://www.instagram.com/') && route.request().resourceType() === 'document'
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
  // Instagram puts the open post's address in the bar.
  await page.goto('https://www.instagram.com/p/Df5czZWFe5I/');
  await page.getByTitle('Start IG Capture').click();
  await page.getByRole('button', { name: 'scan', exact: true }).click();

  assert.ok(GRID.length >= 20, `the grid's links are read from the page (${GRID.length})`);
  const expected = Object.fromEntries([
    ...GRID.filter(({ post }) => !post.includes('Df5czZWFe5I')).map(({ file, post, account }) => [file, `${post} @${account}`]),
    ['902586398', 'https://www.instagram.com/p/Df5czZWFe5I/ @sfpc.study'], ['902586440', 'https://www.instagram.com/p/Df5czZWFe5I/ @sfpc.study'],
  ]);
  const placed = async () => Object.fromEntries((await detected()).filter(item => item.source === 'instagram')
    .map(item => [item.mediaUrl.match(/\/(\d+)_\d+_\d+_n\.jpg/)?.[1] ?? item.mediaUrl, `${item.postUrl} @${item.username}`]));
  const sorted = object => JSON.stringify(Object.fromEntries(Object.entries(object).sort()));
  for (let tries = 0; tries < 80 && sorted(await placed()) !== sorted(expected); tries++) await page.waitForTimeout(100);
  assert.equal(sorted(await placed()), sorted(expected), 'the open post\'s slides under it, each grid thumbnail under its own post and account, the last page\'s posts not at all');

  await page.getByText('2 from one @sfpc.study post').waitFor({ timeout: 5000 });
  assert.equal(await page.getByText(/from one/).count(), 1, 'only the open post is a group');
  console.log(`PASS: a profile with a post open in a modal: the post's two slides are one group, "2 from one @sfpc.study post"; the grid's ${Object.keys(expected).length - 2} other thumbnails each under their own post and account; the last page's posts left in the data are not listed.`);
} finally {
  await context.close();
}
