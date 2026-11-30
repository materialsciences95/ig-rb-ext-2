// The saved list's re-dl tab, from an import to the export: every row says where it stands; a
// page opened from the list is scanned on its own; the list stays on re-dl while its page shows
// saved items; the rows of the page come first, those ready on top; one button replaces all that
// are ready, each with the address the page showed (not a full-size one worked out from it); a
// failure shows in its row. And the export: the thumbnail and every size travel with the media.
// Run like browser-smoke.mjs, after `npm run build:test`.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { activate } from './activate.mjs';
import { launchWithExtension } from '../packages/browser-guard/testing/extensionBrowser.mjs';

const TREES = ['alder', 'birch', 'cedar', 'dogwood', 'elm'];
const size = 'width="320" height="240"';
const pages = {
  '/blank': '<title>Start</title><h1>Start</h1>',
  '/cases': `<title>Cases</title>
    <img src="/cdn/a/same-query.jpg?expires=NEW" ${size}>
    <img src="/img/two-sizes.jpg?w=400&expires=NEW" srcset="/img/two-sizes.jpg?w=400&expires=NEW 400w, /img/two-sizes.jpg?w=800&expires=NEW 800w" sizes="320px" ${size}>
    <img src="/sig/NEW/path-signed.jpg" ${size}>
    <img src="/cdn/twin.jpg?expires=NEW&v=1" ${size}><img src="/cdn/twin.jpg?expires=NEW&v=2" ${size}>
    <a href="/video/clip"><img src="/thumbs/clip.jpg?expires=NEW" ${size}></a>
    <video src="/cdn/v/movie.mp4?expires=NEW" poster="/cdn/v/movie-poster.jpg?expires=NEW" ${size} controls></video>
    <img src="/pics/tree-400.jpg" srcset="/pics/tree-400.jpg 400w, /pics/tree-1600.jpg 1600w" sizes="320px" ${size}>`,
  '/bulk': `<title>Bulk</title>${TREES.map(name => `<img src="/cdn/bulk/${name}.jpg?expires=NEW" ${size}>`).join('')}`,
};
const server = createServer((request, response) => {
  const path = request.url.split('?')[0];
  if (path.endsWith('.jpg')) {
    response.setHeader('Content-Type', 'image/svg+xml');
    return void response.end('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"><rect width="640" height="480" fill="#6778cd"/></svg>');
  }
  if (path.endsWith('.mp4')) { response.statusCode = 404; return void response.end(); }
  response.setHeader('Content-Type', 'text/html');
  response.end(`<html><head><meta charset="utf-8"></head><body>${pages[path] ?? '<title>Page</title><h1>Page</h1>'}</body></html>`);
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const base = `http://127.0.0.1:${server.address().port}`;
const cases = `${base}/cases`;
const items = [
  { title: 'same query', mediaUrl: `${base}/cdn/a/same-query.jpg?expires=OLD`, postUrl: cases },
  { title: 'two sizes', mediaUrl: `${base}/img/two-sizes.jpg?w=800&expires=OLD`, postUrl: cases },
  { title: 'signed path', mediaUrl: `${base}/sig/OLD/path-signed.jpg`, postUrl: cases },
  { title: 'twin', mediaUrl: `${base}/cdn/twin.jpg?expires=OLD`, postUrl: cases },
  { title: 'clip thumbnail', mediaUrl: `${base}/thumbs/clip.jpg?expires=OLD`, postUrl: cases, linkUrl: `${base}/video/clip` },
  { title: 'movie', mediaUrl: `${base}/cdn/v/movie.mp4?expires=OLD`, postUrl: cases, isVideo: true, thumbnailUrl: `${base}/cdn/v/movie-poster.jpg?expires=OLD` },
  { title: 'no page', mediaUrl: `${base}/gone/bare.jpg?expires=OLD` },
  { title: 'streams', mediaUrl: `${base}/thumbs/streams.jpg`, postUrl: `${base}/list`, linkUrl: `${base}/video/streams`, directUrls: [`${base}/streams/one.mp4?expires=OLD`] },
  ...TREES.map(name => ({ title: `tree ${name}`, mediaUrl: `${base}/cdn/bulk/${name}.jpg?expires=OLD`, postUrl: `${base}/bulk` })),
];
const profile = await mkdtemp(join(tmpdir(), 'redl-'));
await writeFile(join(profile, 'old.json'), JSON.stringify(items));

const context = await launchWithExtension('dist-test', { profile, viewport: { width: 1400, height: 900 }, acceptDownloads: true });
context.setDefaultTimeout(15000);
try {
  await activate(context);
  const page = await context.newPage();
  await page.goto(`${base}/blank`);
  await page.getByTitle('Open Gallery Collector').click();
  await page.getByRole('button', { name: /^saved/ }).click();
  await page.getByRole('tab', { name: /^re-dl/ }).click();
  await page.getByLabel('Keywords of URLs that expire').fill('expires=, /sig/');
  await page.locator('#gallery-collector-root input[type=file]').setInputFiles(join(profile, 'old.json'));
  await page.getByRole('tab', { name: 're-dl 13', exact: true }).waitFor();

  const row = (tab, title) => tab.locator('#gallery-collector-root .card').filter({ hasText: title });
  const stand = (tab, title) => row(tab, title).locator('[data-stand]');
  /** Each row's title and where it stands, top to bottom, with the headings between them. */
  const listed = tab => tab.locator('#gallery-collector-root').evaluate(root => {
    const list = [...root.shadowRoot.querySelectorAll('[data-stand]')][0].closest('.card').parentElement;
    return [...list.children].map(child => child.matches('.card')
      ? `${child.querySelector('[data-title]').textContent} | ${child.querySelector('[data-stand]')?.textContent ?? 'replaced'}` : `# ${child.textContent}`);
  });

  // Before any page is opened: where each row stands is written in it.
  await page.getByText('13 to replace · 0 ready · 0 opened').waitFor();
  assert.equal(await stand(page, 'same query').textContent(), 'open its page');
  assert.equal(await stand(page, 'no page').textContent(), 'no page known');
  assert.equal(await stand(page, 'streams').textContent(), 'yt-dlp');
  assert.equal(await page.getByRole('button', { name: /^replace \d+ ready$/ }).count(), 0, 'nothing is ready, so no button offers to replace it');
  // The two pages of an item are told apart by name, and the file's name is whole in a narrow row.
  assert.deepEqual(await row(page, 'clip thumbnail').locator('a[aria-label]').allTextContents(), ['page ↗', 'link ↗']);
  const name = row(page, 'same query').getByText('same-query.jpg', { exact: true });
  assert.ok(await name.evaluate(element => element.scrollWidth <= element.clientWidth), 'the file\'s name is cut');

  // Its page, opened from the list, is scanned without a press of scan (auto is off).
  assert.equal((await context.serviceWorkers()[0].evaluate(() => chrome.storage.local.get('galleryAutoScan'))).galleryAutoScan ?? false, false);
  const opening = context.waitForEvent('page');
  await row(page, 'same query').getByLabel('Open the page it came from').click();
  const tab = await opening;
  await tab.waitForURL(cases);
  await tab.getByText('13 to replace · 4 ready · 1 opened').waitFor().catch(async error => { console.error(await listed(tab), await tab.getByText(/to replace ·/).textContent()); throw error; });
  // The page shows a thumbnail that is an imported item: the list stays on re-dl all the same.
  await tab.waitForTimeout(700);
  assert.match(await tab.getByRole('tab', { selected: true }).textContent(), /^re-dl/);
  // This page's rows first, under a heading, those ready on top; then the other pages'.
  assert.deepEqual(await listed(tab), [
    '# this page · 6',
    'same query | ready', 'two sizes | ready', 'clip thumbnail | ready', 'movie | ready',
    'signed path | not on this page', 'twin | 2 candidates',
    '# other pages',
    'streams | yt-dlp',
    'no page | no page known', ...TREES.map(tree => `tree ${tree} | open its page`),
  ]);
  // The item that was the 800 wide one is offered the 800 wide address the page shows.
  const wide = `${base}/img/two-sizes.jpg?w=800&expires=NEW`;
  assert.ok((await stand(tab, 'two sizes').getAttribute('title')).endsWith(`\n${wide}`), await stand(tab, 'two sizes').getAttribute('title'));

  // A failure is written in its row: no yt-dlp host is installed here.
  await row(tab, 'streams').getByRole('button', { name: 'Replace URL' }).click();
  assert.ok((await row(tab, 'streams').getByRole('alert').textContent()).length > 5);

  // One click replaces all that are ready.
  await tab.getByRole('button', { name: 'replace 4 ready', exact: true }).click();
  await tab.getByText('9 to replace · 0 ready · 0 opened').waitFor();
  await tab.getByText('✓ 4 replaced: export the saved list to get them').waitFor();
  await row(tab, 'two sizes').getByRole('link', { name: `✓ ${wide}` }).waitFor();

  // A size of an image saved from the list keeps the picture the page showed and the other size.
  await tab.getByRole('button', { name: /^saved/ }).first().waitFor();
  const tree = tab.locator('#gallery-collector-root .card').filter({ has: tab.locator(`a[aria-label="Open media"][href="${base}/pics/tree-1600.jpg"]`) });
  await tree.getByRole('button', { name: 'Add to Saved' }).first().click();
  await tab.getByRole('tab', { name: /^saved 5$/ }).waitFor();

  // The export: thumbnails and sizes with the media, and nothing of the detected list's bookkeeping.
  await tab.getByTitle('Saved media: export, import, clear').click();
  const download = tab.waitForEvent('download');
  await tab.getByRole('button', { name: 'Details (.json)', exact: true }).click();
  const exported = JSON.parse(await readFile(await (await download).path(), 'utf8'));
  const entry = title => exported.find(item => item.title === title);
  const narrow = `${base}/img/two-sizes.jpg?w=400&expires=NEW`;
  assert.deepEqual([entry('two sizes').mediaUrl, entry('two sizes').thumbnailUrl, entry('two sizes').sizes], [wide, narrow, [{ url: narrow }, { url: wide }]]);
  assert.deepEqual([entry('movie').mediaUrl, entry('movie').thumbnailUrl], [`${base}/cdn/v/movie.mp4?expires=NEW`, `${base}/cdn/v/movie-poster.jpg?expires=NEW`], 'the poster that loads now');
  const saved = exported.find(item => item.mediaUrl === `${base}/pics/tree-1600.jpg`);
  assert.equal(saved.thumbnailUrl, `${base}/pics/tree-400.jpg`);
  // Largest first, each with a width: the one measured where a file was loaded (here one picture stands for all), else the one the site tells.
  assert.deepEqual(saved.sizes.map(({ url }) => url), [`${base}/pics/tree-1600.jpg`, `${base}/pics/tree-400.jpg`]);
  assert.ok(saved.sizes.every(({ width }) => width > 0), JSON.stringify(saved.sizes));
  assert.deepEqual(exported.flatMap(item => Object.keys(item)).filter(key => ['detectedAt', 'sizeGroup', 'sizeRank', 'offeredWidth', 'shownUrls', 'id', 'imported', 'replaced'].includes(key)), []);

  // A page not opened from the list is not scanned on its own: its rows say what to do; scanned, one click takes them all.
  await tab.goto(`${base}/bulk`);
  await stand(tab, 'tree alder').filter({ hasText: 'scan this page' }).waitFor();
  assert.deepEqual((await listed(tab)).slice(0, 6), ['# this page · 5', ...TREES.map(name => `tree ${name} | scan this page`)]);
  await tab.getByRole('button', { name: 'scan', exact: true }).click();
  await tab.getByRole('button', { name: 'replace 5 ready', exact: true }).click();
  await tab.getByText(/^4 to replace · 0 ready/).waitFor();
  console.log('PASS: re-dl says where each row stands; a page opened from it is scanned once; the list stays on re-dl; this page\'s rows first, the ready on top; one click replaces all ready, with the address the page showed; a failure shows in its row; exports carry thumbnails and sizes.');
} finally {
  await context.close();
  server.close();
}
