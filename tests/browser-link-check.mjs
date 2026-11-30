// A thumbnail on a page showing a saved picture gives its saved item the page it links to (ThumbnailSaver
// `useLinkCheck`, model.ts `link`): an item with no link (as builds before 4.56 saved it) takes it, archived
// too; one with another link is offered it on its card (⇄ beside Link), switched only by the user; a page
// several pictures link to (an album) gives none; the option off, nothing. Run like browser-smoke.mjs,
// after `npm run build:test`.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { activate } from './activate.mjs';
import { launchWithExtension } from '../packages/browser-guard/testing/extensionBrowser.mjs';

const small = 'width="240" height="160"';
const PAGES = {
  '/list': `<title>List</title><body>
    <a href="/photo/1001"><img src="/t/a1001.jpg" ${small}></a>
    <a href="/photo/2002"><img src="/t/b2002.jpg" ${small}></a>
    <a href="/album"><img src="/t/c3003.jpg" ${small}></a>
    <a href="/album"><img src="/t/d4004.jpg" ${small}></a>
    <a href="/photo/6006"><img src="/t/f6006.jpg" ${small}></a></body>`,
  // A video site's card: hovered, it hides the picture and plays a webm preview in its place, in no link.
  '/previews': `<title>Previews</title><body><div class="card"><div class="media"><a href="/video/p8008/"><img src="/t/p8008.jpg" ${small}></a></div>
    <p class="caption"><a href="/v/p8008-title">Preview</a></p><a href="/user/someone/">uploader</a></div>
    <script>document.querySelector('.media').addEventListener('mouseenter', event => {
      event.currentTarget.querySelector('img').style.display = 'none';
      event.currentTarget.insertAdjacentHTML('beforeend', '<video src="/v/p8008.webm" width="320" height="200" muted></video>');
    }, { once: true });</script></body>`,
  // The owner's site: a layer of the site's own, its link around the webm (to the card's page), shown over the picture while
  // the pointer is on the card and taken away as it leaves: the page changes again within the check's settling second.
  '/shown': `<title>Shown</title><body><div class="card" style="position:relative"><div class="media"><a href="/video/p9009/"><img src="/t/p9009.jpg" ${small}></a></div></div>
    <script>const media = document.querySelector('.media');
      media.addEventListener('mouseenter', () => media.insertAdjacentHTML('beforeend',
        '<div id="preview" style="position:absolute;left:0;top:0"><a href="/video/p9009/"><video src="/v/p9009.webm" width="240" height="160" muted></video></a></div>'));
      media.addEventListener('mouseleave', () => document.getElementById('preview')?.remove());</script></body>`,
  // No hover: the number in a saved preview's file name is named by its card (its picture's folder, its data-id).
  '/numbered': `<title>Numbered</title><body>
    <div class="card"><a href="/video/n1/"><img src="/t/1/24/142/463364364334/8_240.jpg" ${small}></a><a href="/user/someone/">someone</a></div>
    <div class="card"><a href="/video/n4/"><img src="/t/1/24/142/54356778/8_240.jpg" ${small}></a></div>
    <div class="card" data-id="7777777"><a href="/video/n2/"><img src="/t/n2.jpg" ${small}></a></div>
    <div class="card" data-vp="7777777|12|2"><a href="/video/n3/"><img src="/t/n3.jpg" ${small}></a></div></body>`,
  '/later': `<title>Later</title><body><a href="/photo/7007"><img src="/t/g7007.jpg" ${small}></a></body>`,
};
const server = createServer((request, response) => {
  if (request.url.endsWith('.jpg')) {
    response.setHeader('Content-Type', 'image/svg+xml');
    return void response.end('<svg xmlns="http://www.w3.org/2000/svg" width="240" height="160"><rect width="240" height="160" fill="#6778cd"/></svg>');
  }
  response.setHeader('Content-Type', 'text/html');
  response.end(PAGES[request.url.replace(/^\/numbered\/2$/, '/numbered')] ?? '<title>Page</title><body>A page</body>');
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const base = `http://127.0.0.1:${server.address().port}`;
const context = await launchWithExtension('dist-test', { viewport: { width: 1280, height: 900 } });
try {
  const worker = await activate(context);
  const read = key => worker.evaluate(key => new Promise(done => {
    const request = indexedDB.open('media-library', 1);
    request.onsuccess = () => {
      const got = request.result.transaction('library').objectStore('library').get(key);
      got.onsuccess = () => { request.result.close(); done(got.result); };
    };
  }), key);
  const saved = async () => (await read('saved')) ?? [];
  const byFile = async name => [...await saved(), ...await read('archive') ?? []].find(item => item.mediaUrl.endsWith(name));
  const path = url => url && new URL(url).pathname;
  const until = async (check, message) => {
    for (let tries = 0; tries < 60 && !await check(); tries++) await new Promise(done => setTimeout(done, 100));
    assert.ok(await check(), message);
  };
  const extensionId = new URL(worker.url()).host;
  const extensionPage = await context.newPage();
  await extensionPage.goto(`chrome-extension://${extensionId}/panel.html`);
  const send = action => extensionPage.evaluate(action => chrome.runtime.sendMessage({ channel: 'media-library', action }), action);
  const picture = (name, fields = {}) => ({ mediaUrl: `${base}/t/${name}`, postUrl: `${base}/old`, source: 'gallery', isVideo: false, username: null, ...fields });

  // Saved as older builds did (the page found on, no link), one with a wrong link, the album's pictures, one archived.
  await send({ type: 'save', items: [picture('a1001.jpg'), picture('b2002.jpg', { linkUrl: `${base}/photo/9999` }), picture('c3003.jpg'),
    picture('f6006.jpg'), picture('g7007.jpg')] });
  const archived = (await byFile('f6006.jpg')).id;
  await send({ type: 'archive', ids: [archived] });
  await until(async () => (await read('archive'))?.some(item => item.id === archived), 'one archived');

  // The option off: nothing is looked up.
  await worker.evaluate(() => chrome.storage.local.set({ galleryLinkCheck: false }));
  const page = await context.newPage();
  await page.goto(`${base}/later`);
  await page.waitForTimeout(2500);
  assert.equal((await byFile('g7007.jpg')).linkUrl, undefined, 'the option off, no link taken');
  await worker.evaluate(() => chrome.storage.local.remove('galleryLinkCheck'));

  await page.goto(`${base}/list`);
  await until(async () => path((await byFile('a1001.jpg')).linkUrl) === '/photo/1001', 'the item with no link takes the thumbnail\'s');
  const a = await byFile('a1001.jpg');
  assert.ok(a.id.startsWith('page:'), `it is the page's item now: ${a.id}`);
  assert.equal(path(a.postUrl), '/old', 'the page it was found on stays');
  // 4.128.1: the link just found wins, the old one offered to switch back.
  await until(async () => path((await byFile('b2002.jpg')).linkUrl) === '/photo/2002', 'the link found wins');
  assert.equal(path((await byFile('b2002.jpg')).linkSuggestion), '/photo/9999', 'the old one offered');
  await until(async () => path((await byFile('f6006.jpg')).linkUrl) === '/photo/6006', 'an archived item takes its link too');
  await until(async () => (await saved()).some(item => item.mediaUrl.endsWith('f6006.jpg')), 'and comes back to the saved list');
  assert.ok(!((await read('archive')) ?? []).some(item => item.mediaUrl.endsWith('f6006.jpg')), 'out of the archive');
  assert.equal((await byFile('c3003.jpg')).linkUrl, undefined, 'a page several pictures link to is none of theirs');

  // On the card: ⇄ beside Link, both links on hover, the current marked; "use this" switches back.
  await page.getByTitle('Open Gallery Collector').click();
  await page.getByRole('button', { name: /^saved/ }).click();
  const card = page.locator('#gallery-collector-root .card').filter({ has: page.locator('a[aria-label="Open media"][href$="b2002.jpg"]') }).first();
  await card.getByRole('button', { name: 'Another link was found for this item' }).hover();
  const box = page.getByRole('dialog', { name: 'Choose this item\'s link' });
  await box.waitFor();
  assert.match(await box.innerText(), /current[\s\S]*photo\/2002[\s\S]*found[\s\S]*photo\/9999/);
  await box.getByRole('button', { name: 'use this' }).click();
  await until(async () => path((await byFile('b2002.jpg')).linkUrl) === '/photo/9999', 'switched back by the user');
  assert.equal(path((await byFile('b2002.jpg')).linkSuggestion), '/photo/2002', 'the other offered again');
  // Keep declines the other.
  await card.getByRole('button', { name: 'Another link was found for this item' }).hover();
  await box.getByRole('button', { name: 'keep' }).click();
  await until(async () => !(await byFile('b2002.jpg')).linkSuggestion, 'declined');
  assert.equal(await card.getByRole('button', { name: 'Another link was found for this item' }).count(), 0);

  // A hover preview saved before 4.118.0, linked to the page it was found on: the preview shown again takes its card's link.
  await send({ type: 'save', items: [{ ...picture('p8008.webm'), mediaUrl: `${base}/v/p8008.webm`, isVideo: true,
    postUrl: `${base}/previews`, linkUrl: `${base}/previews` }] });
  await until(async () => !!await byFile('p8008.webm'), 'the preview saved');
  await page.goto(`${base}/previews`);
  await page.waitForTimeout(1500);
  assert.equal(path((await byFile('p8008.webm')).linkUrl), '/previews', 'not before the preview is shown');
  const { x, y } = await page.locator('img[src$="p8008.jpg"]').boundingBox();
  await page.mouse.move(x + 20, y + 20);
  await until(async () => path((await byFile('p8008.webm')).linkUrl) === '/video/p8008/', 'the preview takes its card\'s picture link');
  assert.equal(path((await byFile('p8008.webm')).linkSuggestion), '/previews', 'the old link offered, to switch back');
  // Shown for half a second, then taken away: still looked at, and the webm in the picture's link is that picture, not a second one.
  await send({ type: 'save', items: [{ ...picture('p9009.webm'), mediaUrl: `${base}/v/p9009.webm`, isVideo: true,
    postUrl: `${base}/shown`, linkUrl: `${base}/shown` }] });
  await until(async () => !!await byFile('p9009.webm'), 'the shown preview saved');
  await page.mouse.move(5, 600);
  await page.goto(`${base}/shown`);
  await page.waitForTimeout(1500);
  const at = await page.locator('img[src$="p9009.jpg"]').boundingBox();
  await page.mouse.move(at.x + 120, at.y + 80);
  await page.waitForTimeout(500);
  await page.mouse.move(5, 600);
  await until(async () => path((await byFile('p9009.webm')).linkUrl) === '/video/p9009/', 'a preview shown a moment takes its link');
  // Saved previews, never hovered: the one whose number one card names takes that card's link; one two cards name keeps its own.
  // (Each found on a page of its own: two items linked to one page would be one.)
  const numbered = (name, on) => ({ ...picture(name), mediaUrl: `${base}/v/1/54/545/${name}`, isVideo: true, postUrl: `${base}${on}`, linkUrl: `${base}${on}` });
  // And one saved with no link at all, on another page of the site (a listing's newest push a card to its next page).
  const { linkUrl: _none, ...unlinked } = numbered('54356778-preview.webm', '/list?page=1');
  await send({ type: 'save', items: [numbered('463364364334-preview.webm', '/numbered'), numbered('7777777-preview.webm', '/numbered/2'), unlinked] });
  await until(async () => !!await byFile('7777777-preview.webm'), 'the numbered previews saved');
  await page.goto(`${base}/numbered`);
  await until(async () => path((await byFile('463364364334-preview.webm')).linkUrl) === '/video/n1/', 'a saved preview takes the link of the card naming its number');
  await until(async () => path((await byFile('54356778-preview.webm')).linkUrl) === '/video/n4/', 'one with no link, found on another page of the site, too');
  await page.goto(`${base}/numbered/2`);
  await page.waitForTimeout(2000);
  assert.equal(path((await byFile('7777777-preview.webm')).linkUrl), '/numbered/2', 'a number two cards name is neither\'s');
  console.log('browser-link-check: ok');
} finally {
  await context.close();
  server.close();
}
