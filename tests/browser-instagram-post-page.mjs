// A post's own page as Instagram draws it (4.75.0, from the page the owner pasted:
// fixtures/instagram-post-more-posts.html, a carousel by @meantimephl with its comments and the
// "More posts from meantimephl" grid under it, in no <article>). The post's own slides are its
// group, the slides clicked to later too; each grid thumbnail goes to the post it links to
// (/USER/p/CODE/), with that account, not into the post's group. Before 4.75.0 the grid's
// pictures (and the commenters' new-path profile pictures, `t51.82787-19`) were all put under the
// post: "37 from one post". The group's title names the account: "3 from one @meantimephl post".
// Run like browser-smoke.mjs, after `npm run build:test`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { activate } from './activate.mjs';
import { launchWithExtension } from '../packages/browser-guard/testing/extensionBrowser.mjs';

const POST = readFileSync(new URL('./fixtures/instagram-post-more-posts.html', import.meta.url), 'utf8');
const PAGE = `<title>MEANTIME on Instagram</title><body style="margin:0"><main>${POST}</main></body>`;
const IMAGE = '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350"><rect width="1080" height="1350" fill="#357"/></svg>';
// The post's third slide, shown when the carousel is clicked on.
const THIRD = 'https://scontent-phl2-1.cdninstagram.com/v/t51.82787-15/899318999_18076617044774791_1111111111111111111_n.jpg?stp=dst-jpg_e35_tt6&_nc_ht=scontent-phl2-1.cdninstagram.com';

const context = await launchWithExtension('dist-test', { viewport: { width: 1280, height: 1000 } });
await context.route(/^https:\/\/(www\.instagram\.com|[\w-]+\.cdninstagram\.com)\//, route =>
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
  await page.goto('https://www.instagram.com/meantimephl/p/Dfka-Ltmt-n/');
  await page.getByTitle('Start IG Capture').click();
  // Clicking through the carousel shows its next slide, beside the others.
  await page.evaluate(src => {
    const second = document.querySelector('img[src*="899318162_"]');
    const third = second.cloneNode();
    third.src = src;
    second.parentElement.append(third);
  }, THIRD);
  await page.getByRole('button', { name: 'scan', exact: true }).click();

  const placed = async () => Object.fromEntries((await detected()).filter(item => item.source === 'instagram')
    .map(item => [item.mediaUrl.match(/\/(\d+)_\d+_\d+_n\.jpg/)?.[1] ?? item.mediaUrl, `${item.postUrl.match(/\/p\/([\w-]+)\//)?.[1] ?? item.postUrl} @${item.username}`]));
  const expected = {
    892505268: 'Dfka-Ltmt-n @meantimephl', 899318162: 'Dfka-Ltmt-n @meantimephl', 899318999: 'Dfka-Ltmt-n @meantimephl',
    696759389: 'DYFVHU1EQxT @rarify', 914395104: 'Df3Jl3ZGxUW @meantimephl', 905941966: 'Df164lFpSD0 @your.clubfriends',
    903914998: 'Dfsv8aKGgJX @membersworking', 900605892: 'DfqJrvHzz7u @membersworking', 860677517: 'DezXa2UK70Y @meantimephl',
  };
  const sorted = object => JSON.stringify(Object.fromEntries(Object.entries(object).sort()));
  for (let tries = 0; tries < 80 && sorted(await placed()) !== sorted(expected); tries++) await page.waitForTimeout(100);
  assert.equal(sorted(await placed()), sorted(expected), 'the post\'s own slides under it, each grid thumbnail under the post it links to, no profile pictures');

  // The list: one group, the post's three slides, titled with its account; the grid's six their own cards.
  await page.getByText('3 from one @meantimephl post').waitFor({ timeout: 5000 });
  assert.equal(await page.getByText(/from one/).count(), 1, 'only the post itself is a group');
  console.log('PASS: a post\'s own page: its slides (one clicked to later too) are one group, "3 from one @meantimephl post"; the "More posts from" grid\'s thumbnails each go to their own post and account; profile pictures are left out.');
} finally {
  await context.close();
}
