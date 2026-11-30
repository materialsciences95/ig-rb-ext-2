// The Reels tab on a made-up instagram.com: the reel showing is the one the address names; the
// next one, partly on screen, is another's. Its account is the name on its overlay, not the next
// reel's nor the first "username" in the page's scripts (the viewer's own). The next reel's video,
// which the page loads too, goes to its own reel once Instagram's answer names it (read while the
// panel is open on the Reels tab). Run like browser-smoke.mjs, after `npm run build:test`.
import assert from 'node:assert/strict';
import { activate } from './activate.mjs';
import { launchWithExtension } from '../packages/browser-guard/testing/extensionBrowser.mjs';
import { pageSees } from '../packages/browser-guard/testing/pageProbes.mjs';

const REELS = 'https://www.instagram.com/reels/REELshown1/';
const efg = id => encodeURIComponent(Buffer.from(JSON.stringify({ xpv_asset_id: id, vencode_tag: 'xpv_progressive.INSTAGRAM.CLIPS.C3.720' })).toString('base64'));
const video = (name, id) => `https://scontent.cdninstagram.com/o1/v/t2/f2/m86/${name}.mp4?efg=${efg(id)}&_nc_ht=scontent.cdninstagram.com&oh=${name}`;
const SHOWN = video('SHOWN', 11);
const NEXT = video('NEXT', 22);
const reel = (src, account, top) => `<div style="position:absolute;left:400px;top:${top}px;width:400px;height:700px">
    <video src="${src}" muted style="width:400px;height:640px;background:#333"></video>
    <div><a href="/${account}/">${account}</a> <a href="/reels/audio/123/">Original audio</a></div>
  </div>`;
const PAGE = `<title>Reels • Instagram</title><body style="margin:0"><main>
  <script>window.__config = {"viewer":{"username":"viewer.me","id":"1"},"padding":"${'x'.repeat(100)}"}</script>
  ${reel(SHOWN, 'author.one', 40)}
  ${reel(NEXT, 'next.author', 760)}
</main></body>`;

// What Instagram answers the Reels tab: the reels, by shortcode, with their videos.
const ANSWER = JSON.stringify({ data: { items: [
  { media: { code: 'REELshown1', product_type: 'clips', video_versions: [{ url: SHOWN }] } },
  { media: { code: 'REELnext01', product_type: 'clips', video_versions: [{ url: NEXT }] } },
] } });

const context = await launchWithExtension('dist-test', { viewport: { width: 1280, height: 900 } });
await context.route(/^https:\/\/(www\.instagram\.com|scontent\.cdninstagram\.com)\//, route => {
  const url = route.request().url();
  if (url.includes('/api/graphql')) return route.fulfill({ contentType: 'application/json', body: ANSWER });
  return url.startsWith('https://www.instagram.com/')
    ? route.fulfill({ contentType: 'text/html', body: PAGE })
    : route.fulfill({ contentType: 'video/mp4', body: '' });
});
try {
  await activate(context, 'www.instagram.com');
  const page = await context.newPage();
  await page.goto(REELS);
  await page.getByTitle('Start IG Capture').click();
  await page.getByRole('button', { name: 'scan', exact: true }).click();

  const card = page.getByLabel('Open media');
  await card.first().waitFor({ timeout: 5000 });
  const cardOf = url => page.locator('.card').filter({ has: page.locator(`a[aria-label="Open media"][href="${url}"]`) });
  // On the Reels tab the page's answers are read; the one naming the next reel moves its video
  // there (before, the page loaded it with the reel showing, and the list grouped them as one post).
  for (let tries = 0; tries < 50 && (await page.evaluate(pageSees)).fetchNative; tries++) await page.waitForTimeout(100);
  await page.evaluate(() => fetch('/api/graphql/query', { method: 'POST' }).then(response => response.text()));
  await page.getByRole('button', { name: 'scan', exact: true }).click();
  for (let tries = 0; tries < 50 && await cardOf(NEXT).getByRole('link', { name: 'Source post ↗' }).getAttribute('href').catch(() => null) !== 'https://www.instagram.com/reel/REELnext01/'; tries++) await page.waitForTimeout(100);
  assert.equal(await cardOf(NEXT).getByRole('link', { name: 'Source post ↗' }).getAttribute('href'), 'https://www.instagram.com/reel/REELnext01/', 'the next reel\'s video is its own reel\'s');
  await cardOf(SHOWN).getByText('@author.one', { exact: true }).waitFor();
  assert.equal(await cardOf(SHOWN).getByRole('link', { name: 'Source post ↗' }).getAttribute('href'), 'https://www.instagram.com/reel/REELshown1/');
  assert.equal(await cardOf(SHOWN).getByRole('link', { name: 'Profile ↗' }).getAttribute('href'), 'https://www.instagram.com/author.one/');
  assert.equal(await page.getByText('@viewer.me').count(), 0, 'not the viewer named in the scripts');
  assert.equal(await page.getByText('@next.author').count(), 0, 'not the next reel\'s account');

  console.log('PASS: Instagram Reels tab: the reel showing\'s account from its overlay (not the next reel\'s, not the scripts\'); the next reel\'s video goes to its own reel once Instagram\'s answer names it.');
} finally {
  await context.close();
}
