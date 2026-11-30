// Every size a site offers of an image (srcset, relative or not, <picture> sources, a
// lazy loader's data-srcset, a link to the full-size file) is detected and shown as one
// entry in the detected list, its largest first and the others under "N sizes"; the
// largest is what is saved, with +new and with + on the page. Run like
// browser-smoke.mjs, after `npm run build:test`.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { activate } from './activate.mjs';
import { launchWithExtension } from '../packages/browser-guard/testing/extensionBrowser.mjs';

const shown = 'width="240" height="160"';
const PAGE = `<title>Sizes</title><body style="display:flex;flex-wrap:wrap;gap:40px">
  <a href="/post/photo"><img src="/photo-800.jpg" srcset="/photo-400.jpg 400w, /photo-800.jpg 800w, photo-1600.jpg 1600w" sizes="240px" ${shown}></a>
  <a href="/post/pic"><img src="/pic.jpg" srcset="/pic@2x.jpg 2x, /pic@3x.jpg 3x" ${shown}></a>
  <picture><source type="image/webp" srcset="/pp-1x.webp 1x, /pp-2x.webp 2x"><img src="/pp.jpg" ${shown}></picture>
  <img src="/placeholder.jpg" data-src="/lazy-a-600.jpg" data-srcset="/lazy-a-300.jpg 300w, /lazy-a-900.jpg 900w" ${shown}>
  <img src="/placeholder.jpg" data-src="/lazy-b-600.jpg" data-srcset="/lazy-b-300.jpg 300w, /lazy-b-900.jpg 900w" ${shown}>
  <a href="/full/big.jpg"><img src="/small.jpg" ${shown}></a>
  <img src="/c/w_400,h_300/cat.jpg" srcset="/c/w_400,h_300/cat.jpg 400w, /c/w_800,h_600/cat.jpg 800w" sizes="240px" ${shown}>
  <img src="/alone.jpg" ${shown}>
  <img src="/fb-a-800.jpg" srcset="/fallback.jpg 200w, /fb-a-800.jpg 800w" sizes="240px" ${shown}>
  <img src="/fb-b-800.jpg" srcset="/fallback.jpg 200w, /fb-b-800.jpg 800w" sizes="240px" ${shown}>
  <img src="/rv-828.jpg" srcset="/rv-640.jpg 640w, /rv-828.jpg 828w" data-src="/rv-full.jpg" sizes="240px" ${shown}>
</body>`;
// Each file's real size: the rv image's largest is the one the site tells no width of.
const pixels = url => url.startsWith('/rv-') ? { '/rv-640.jpg': 640, '/rv-828.jpg': 828, '/rv-full.jpg': 1920 }[url] : null;
const server = createServer((request, response) => {
  if (/\.(jpg|webp)$/.test(request.url)) {
    response.setHeader('Content-Type', 'image/svg+xml');
    const [width, height] = pixels(request.url) ? [pixels(request.url), pixels(request.url)] : [480, 320];
    return void response.end(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="${width}" height="${height}" fill="#6778cd"/></svg>`);
  }
  response.setHeader('Content-Type', 'text/html');
  response.end(PAGE);
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const base = `http://127.0.0.1:${server.address().port}`;
const context = await launchWithExtension('dist-test', { viewport: { width: 1280, height: 900 } });
try {
  const worker = await activate(context);
  const stored = list => worker.evaluate(list => new Promise(done => {
    const request = indexedDB.open('media-library', 1);
    request.onsuccess = () => {
      const read = request.result.transaction('library').objectStore('library').get(list);
      read.onsuccess = () => { request.result.close(); done(read.result ?? []); };
    };
  }), list);
  const path = url => new URL(url).pathname;
  const until = async (check, message) => {
    for (let tries = 0; tries < 50 && !await check(); tries++) await new Promise(done => setTimeout(done, 100));
    assert.ok(await check(), message);
  };
  const page = await context.newPage();
  await page.goto(`${base}/`);
  await page.locator('#gallery-collector-root button[title="Open Gallery Collector"]').waitFor();

  // + on the page saves the thumbnail in the largest size its srcset offers.
  await page.mouse.move(5, 5);
  await page.locator('a[href="/post/pic"] img').hover();
  await page.getByTitle('Save thumbnail and its link').click();
  await until(async () => (await stored('saved')).length === 1, '+ saves the thumbnail');
  assert.deepEqual((await stored('saved')).map(item => [path(item.mediaUrl), path(item.linkUrl)]), [['/pic@3x.jpg', '/post/pic']]);

  // The scan finds every size, and notes which are one image's, largest first.
  await page.getByTitle('Open Gallery Collector').click();
  await page.getByRole('button', { name: 'scan', exact: true }).click();
  const images = async () => {
    const groups = new Map();
    for (const item of await stored('detected')) {
      const key = item.sizeGroup ?? item.mediaUrl;
      groups.set(key, [...groups.get(key) ?? [], item]);
    }
    return [...groups.values()].map(sizes => sizes.sort((a, b) => (a.sizeRank ?? 0) - (b.sizeRank ?? 0)).map(item => path(item.mediaUrl)).join(' ')).sort();
  };
  const expected = [
    '/alone.jpg',
    '/c/w_800,h_600/cat.jpg /c/w_400,h_300/cat.jpg', // commas inside srcset URLs
    '/fallback.jpg', // a size two images both offer is neither's: it would make them one
    '/fb-a-800.jpg',
    '/fb-b-800.jpg',
    '/full/big.jpg /small.jpg', // a link around it to its full-size file
    '/lazy-a-900.jpg /lazy-a-300.jpg /lazy-a-600.jpg', // a lazy loader's data-srcset; data-src's width is not told
    '/lazy-b-900.jpg /lazy-b-300.jpg /lazy-b-600.jpg', // their shared placeholder joins neither
    '/photo-1600.jpg /photo-800.jpg /photo-400.jpg', // widths (800w), relative URLs
    '/pic@3x.jpg /pic@2x.jpg /pic.jpg', // densities (2x)
    '/placeholder.jpg',
    '/pp-2x.webp /pp-1x.webp /pp.jpg', // a <picture>'s sources
    '/rv-828.jpg /rv-640.jpg /rv-full.jpg', // as the site tells: data-src's width is not told
  ];
  // On top, each image's largest: the rv image's once its sizes are measured.
  const tops = expected.map(image => image.split(' ')[0]).map(top => top === '/rv-828.jpg' ? '/rv-full.jpg' : top).sort();
  await until(async () => (await images()).length === expected.length, 'every size detected');
  assert.deepEqual(await images(), expected);

  // The list shows each image once, as its largest size; "3 sizes" lists the others under it.
  // The detected list's (the saved list, opened on /pic@3x.jpg below, is left out).
  const listed = () => page.locator('#gallery-collector-root a[aria-label="Open media"]').evaluateAll(links => links
    .filter(link => !link.closest('section.box')?.querySelector('[title="Saved media: export, import, clear"]'))
    .map(link => new URL(link.href).pathname));
  await until(async () => JSON.stringify((await listed()).sort()) === JSON.stringify(tops), `each image listed once, as its largest: ${JSON.stringify((await listed()).sort())}`);
  // The page shows what + saved: the saved toggle counts it, and the list opens on it.
  await page.getByRole('button', { name: 'saved 1 · 1 here', exact: true }).click();
  await page.getByRole('tab', { name: 'saved 1', exact: true }).waitFor();
  const rv = page.locator('#gallery-collector-root .card').filter({ has: page.locator('a[aria-label="Open media"][href$="/rv-full.jpg"]') });
  await rv.getByText('1920 × 1920').waitFor();
  const photo = page.locator('#gallery-collector-root .card').filter({ has: page.locator('a[aria-label="Open media"][href$="/photo-1600.jpg"]') });
  await photo.getByRole('button', { name: '3 sizes', exact: true }).click();
  const after = (await listed()).slice((await listed()).indexOf('/photo-1600.jpg'));
  assert.deepEqual(after.slice(0, 3), ['/photo-1600.jpg', '/photo-800.jpg', '/photo-400.jpg'], 'the others listed under it, largest first');

  // +new saves each new image once, as its largest size; the one saved with + already is not saved again.
  await page.getByTitle('Save the newest batch (Ctrl+Space)').click();
  await until(async () => (await stored('saved')).length === expected.length, '+new saves every image');
  const saved = await stored('saved');
  assert.deepEqual(saved.map(item => path(item.mediaUrl)).sort(), tops);
  assert.equal(path(saved.find(item => path(item.mediaUrl) === '/photo-1600.jpg').linkUrl), '/post/photo', 'with the page its thumbnail links to');
  assert.ok(saved.every(item => !('sizeGroup' in item) && !('sizeRank' in item)), 'a saved item is one size');

  // Each size of a picture of a page shows saved only when it is the size saved: /photo-1600.jpg is (+new),
  // the other two are not. Saving one of them takes the saved one's place: one item for the page, in that size.
  const buttons = () => page.locator('#gallery-collector-root .card').evaluateAll(cards => Object.fromEntries(cards
    .filter(card => !card.closest('section.box')?.querySelector('[title="Saved media: export, import, clear"]'))
    .map(card => [new URL(card.querySelector('a[aria-label="Open media"]')?.href ?? 'http://x/').pathname,
      card.querySelector('button[title="Remove from Saved"], button[title="Add to Saved"]')?.title])
    .filter(([name]) => name.startsWith('/photo-'))));
  await until(async () => (await buttons())['/photo-400.jpg'] === 'Add to Saved', 'the smaller sizes show unsaved');
  assert.deepEqual(await buttons(), { '/photo-1600.jpg': 'Remove from Saved', '/photo-800.jpg': 'Add to Saved', '/photo-400.jpg': 'Add to Saved' });
  const card400 = page.locator('#gallery-collector-root .card').filter({ has: page.locator('a[aria-label="Open media"][href$="/photo-400.jpg"]') }).first();
  await card400.getByTitle('Add to Saved').click();
  await until(async () => (await buttons())['/photo-400.jpg'] === 'Remove from Saved', 'the size saved shows saved');
  assert.deepEqual(await buttons(), { '/photo-1600.jpg': 'Add to Saved', '/photo-800.jpg': 'Add to Saved', '/photo-400.jpg': 'Remove from Saved' });
  const photos = (await stored('saved')).filter(item => item.linkUrl && path(item.linkUrl) === '/post/photo');
  assert.deepEqual(photos.map(item => path(item.mediaUrl)), ['/photo-400.jpg'], 'one item for the page, now in the size saved');
  assert.equal((await stored('saved')).length, expected.length);
  // The stack says another of its sizes is the one saved, and + on the page (which saves the largest) offers to save it.
  await photo.getByRole('button', { name: '3 sizes · 1 saved', exact: true }).waitFor();
  await page.mouse.move(5, 5);
  await page.locator('a[href="/post/photo"] img').hover();
  await page.getByTitle('Save thumbnail and its link').click();
  await until(async () => (await buttons())['/photo-1600.jpg'] === 'Remove from Saved', '+ saves the largest in place of the smallest');
  assert.deepEqual(await buttons(), { '/photo-1600.jpg': 'Remove from Saved', '/photo-800.jpg': 'Add to Saved', '/photo-400.jpg': 'Add to Saved' });
  assert.deepEqual((await stored('saved')).filter(item => item.linkUrl && path(item.linkUrl) === '/post/photo').map(item => path(item.mediaUrl)), ['/photo-1600.jpg']);
  await page.getByTitle('Remove from Saved').and(page.getByText('✓', { exact: true })).waitFor();
  console.log('PASS: every size of an image detected (srcset, picture, data-srcset, full-size link), listed as one entry under its largest (measured when the site tells no width), saved as its largest with + and +new; each size shows saved only when it is the one saved (in the panel and on the page\'s +), and saving another takes its place.');
} finally {
  await context.close();
  server.close();
}
