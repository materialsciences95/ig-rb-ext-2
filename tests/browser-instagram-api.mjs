// Re-dl on a made-up instagram.com: a saved reel from a file, whose address names no post,
// is replaced from the page's own API answer, read in the page's world only while it waits
// (browser-guard's pageResponses). Run like browser-smoke.mjs, after `npm run build:test`.
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { activate } from './activate.mjs';
import { launchWithExtension } from '../packages/browser-guard/testing/extensionBrowser.mjs';
import { pageSees } from '../packages/browser-guard/testing/pageProbes.mjs';

const POST = 'https://www.instagram.com/p/ABC123/';
const efg = encodeURIComponent(Buffer.from(JSON.stringify({ xpv_asset_id: 1477885620913134, vencode_tag: 'xpv_progressive.INSTAGRAM.CLIPS.C3.720', duration_s: 128 })).toString('base64'));
const reel = name => `https://scontent.cdninstagram.com/o1/v/t2/f2/m86/${name}.mp4?efg=${efg}&_nc_ht=scontent.cdninstagram.com&oh=${name}`;
const EXPIRED = reel('OLD');
const FRESH = reel('NEW');
// For "find source": a photo, whose address names its post, and another reel's video.
const PHOTO = 'https://scontent.cdninstagram.com/v/t51.2885-15/photo.jpg?ig_cache_key=MzkxNzU4Njg2MDQxMzc3MTY0Nw%3D%3D.3-ccb7-5&oh=p';
// And a photo whose address names no post (no ig_cache_key): found by its file name in an answer listing it at another size.
const PLAIN = 'https://scontent.cdninstagram.com/v/t51.2885-15/plain_n.jpg?stp=dst-jpg_e35_s640x640&oh=q';
const other = name => reel(name).replace(/efg=[^&]*/, `efg=${encodeURIComponent(Buffer.from(JSON.stringify({ xpv_asset_id: 555 })).toString('base64'))}`);
// What Instagram answers a grid: posts, by shortcode, with their videos.
const ANSWER = JSON.stringify({ data: { items: [
  { code: 'OTHERpost1', product_type: 'clips', video_versions: [{ url: reel('ELSE').replace(/efg=[^&]*/, 'efg=e30%3D') }] },
  { code: 'REELcode77', product_type: 'clips', video_versions: [{ url: FRESH }] },
  { code: 'SRCvideo01', product_type: 'clips', video_versions: [{ url: other('LIVE') }] },
  { code: 'PLAINphoto', image_versions2: { candidates: [{ url: PLAIN.replace('s640x640', 'p1080x1080').replace('oh=q', 'oh=r') }] } },
] } });

const context = await launchWithExtension('dist-test', { viewport: { width: 1280, height: 900 } });
await context.route(/^https:\/\/(www\.instagram\.com|scontent\.cdninstagram\.com)\//, route => {
  const url = route.request().url();
  if (url.includes('/api/graphql')) return route.fulfill({ contentType: 'application/json', body: ANSWER });
  if (url.startsWith('https://www.instagram.com/')) return route.fulfill({ contentType: 'text/html', body: '<title>A post • Instagram</title><body><main><p>A post</p></main></body>' });
  return route.fulfill({ contentType: 'video/mp4', body: '' });
});
try {
  await activate(context, 'www.instagram.com');
  const page = await context.newPage();
  await page.goto(POST);
  await page.getByTitle('Start IG Capture').click();
  await page.getByRole('button', { name: /^saved/ }).click();
  const fetchNative = async () => (await page.evaluate(pageSees)).fetchNative;
  // Nothing waits for a new address: the page's fetch is its own.
  await page.waitForTimeout(500);
  assert.equal(await fetchNative(), true, 'no saved video waits: the page is not tapped');

  // A reel imported bare: its address names no post, and its page is unknown.
  const folder = await mkdtemp(join(tmpdir(), 'ig-api-'));
  await writeFile(join(folder, 'urls.txt'), `${EXPIRED}\n`);
  await page.locator('input[type=file]').setInputFiles(join(folder, 'urls.txt'));
  const tab = name => page.getByRole('tab', { name, exact: true });
  await tab('re-dl 0').click();
  await page.getByLabel('Keywords of URLs that expire').fill('cdninstagram');
  await tab('re-dl 1').waitFor();
  const replace = page.getByRole('button', { name: 'Replace URL' });
  assert.ok(await replace.isDisabled());
  assert.match(await replace.getAttribute('title'), /asset id 1477885620913134, 128 s, a Reel/);

  // Now the page's answers are read, for that video only.
  for (let tries = 0; tries < 50 && await fetchNative(); tries++) await page.waitForTimeout(100);
  assert.equal(await fetchNative(), false, 'the page is tapped while a saved video waits');
  await page.evaluate(() => fetch('/api/graphql/query', { method: 'POST' }).then(response => response.text()));
  for (let tries = 0; tries < 50 && await replace.isDisabled(); tries++) await page.waitForTimeout(100);
  assert.ok(await replace.isEnabled(), 'the answer naming the same asset makes replace ready');
  // The other post's video was not taken: only waiting videos are.
  assert.equal(await page.locator(`a[href*="ELSE.mp4"]`).count(), 0);

  await replace.click();
  await tab('re-dl 0').waitFor();
  await page.getByRole('link', { name: `✓ ${FRESH}` }).waitFor();
  await tab('saved 1').click();
  const saved = page.locator(`a[aria-label="Open media"][href="${FRESH}"]`);
  await saved.first().waitFor();
  // Replaced, nothing waits: the page's fetch is put back.
  for (let tries = 0; tries < 50 && !await fetchNative(); tries++) await page.waitForTimeout(100);
  assert.equal(await fetchNative(), true, 'nothing waits any more: the page is untapped');

  // "find source" on CDN links with no post: a photo's comes from its address at once; a
  // video's from the page's answer once it lists the video. Saved, each keeps its post.
  await writeFile(join(folder, 'more.txt'), `${PHOTO}\n${other('FIND')}\n${PLAIN}\n`);
  await page.locator('input[type=file]').setInputFiles(join(folder, 'more.txt'));
  await page.getByRole('tab', { name: /^imported/ }).click();
  // In the saved list: a card's own preview of a file can be detected on the page too.
  const savedList = page.locator('section.box').filter({ has: page.getByTitle('Saved media: export, import, clear') });
  const cardOf = part => savedList.locator('.card').filter({ has: page.locator(`a[aria-label="Open media"][href*="${part}"]`) });
  assert.equal(await cardOf('photo.jpg').getByRole('link', { name: 'Source post ↗' }).count(), 0, 'a bare URL has no source to link');
  await cardOf('photo.jpg').getByRole('button', { name: 'Find source post' }).click();
  await cardOf('FIND.mp4').getByRole('button', { name: 'Find source post' }).click();
  await cardOf('FIND.mp4').getByText('searching…').waitFor();
  await cardOf('plain_n.jpg').getByRole('button', { name: 'Find source post' }).click();
  await cardOf('plain_n.jpg').getByText('searching…').waitFor();
  await page.evaluate(() => fetch('/api/graphql/query', { method: 'POST' }).then(response => response.text()));
  await page.getByRole('tab', { name: /^saved/ }).click();
  await cardOf('photo.jpg').getByRole('link', { name: 'Source post ↗' }).waitFor();
  assert.equal(await cardOf('photo.jpg').getByRole('link', { name: 'Source post ↗' }).getAttribute('href'), 'https://www.instagram.com/p/DZeEH5Hs19_/');
  await cardOf('FIND.mp4').getByRole('link', { name: 'Source post ↗' }).waitFor();
  assert.equal(await cardOf('FIND.mp4').getByRole('link', { name: 'Source post ↗' }).getAttribute('href'), 'https://www.instagram.com/reel/SRCvideo01/');
  await cardOf('plain_n.jpg').getByRole('link', { name: 'Source post ↗' }).waitFor();
  assert.equal(await cardOf('plain_n.jpg').getByRole('link', { name: 'Source post ↗' }).getAttribute('href'), 'https://www.instagram.com/p/PLAINphoto/');
  console.log('PASS: find source: a photo\'s post from its address, a video\'s and a photo\'s with none from the page\'s answer, kept on the saved items.');
  console.log('PASS: Instagram re-dl: a saved reel with no page replaced from the page\'s API answer, read only while it waited.');
} finally {
  await context.close();
}
