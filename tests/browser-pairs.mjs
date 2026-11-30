// A thumbnail and the full picture on the page it links to are one entry in the detected list,
// the full picture on top and the thumbnail under "2 sizes", and one saved item of the page
// (pairs.ts). Paired by the file's name, or by the picture the linked page is about (its
// og:image); a page whose picture can't be singled out pairs with nothing. Run like
// browser-smoke.mjs, after `npm run build:test`.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { activate } from './activate.mjs';
import { launchWithExtension } from '../packages/browser-guard/testing/extensionBrowser.mjs';

const small = 'width="240" height="160"';
const large = 'width="800" height="600"';
const PAGES = {
  // A list: three thumbnails, each linking to its photo's page.
  '/list': `<title>List</title><body>
    <a href="/photo/2041"><img src="/t/IMG_2041_thumb.jpg" ${small}></a>
    <a href="/photo/3050"><img src="/t/x3050.jpg" ${small}></a>
    <a href="/photo/4060"><img src="/t/y4060.jpg" ${small}></a></body>`,
  // Its full picture has the thumbnail's name; a related photo's thumbnail beside it pairs with nothing here.
  '/photo/2041': `<title>2041</title><body><img src="/full/IMG_2041-1600x1200.jpg" ${large}>
    <a href="/photo/9999"><img src="/t/z9999.jpg" ${small}></a></body>`,
  // Two large pictures: the share image says which the page is about.
  '/photo/3050': `<title>3050</title><head><meta property="og:image" content="/u/main-a3050.jpg"></head><body>
    <img src="/u/main-a3050.jpg" ${large}><img src="/u/other-b77.jpg" ${large}></body>`,
  // Two large pictures and no share image: neither is singled out.
  '/photo/4060': `<title>4060</title><body><img src="/u/c4060-one.jpg" ${large}><img src="/u/d4060-two.jpg" ${large}></body>`,
};
const server = createServer((request, response) => {
  if (request.url.endsWith('.jpg')) {
    response.setHeader('Content-Type', 'image/svg+xml');
    const side = request.url.startsWith('/t/') ? 240 : 1600;
    return void response.end(`<svg xmlns="http://www.w3.org/2000/svg" width="${side}" height="${side}"><rect width="${side}" height="${side}" fill="#6778cd"/></svg>`);
  }
  response.setHeader('Content-Type', 'text/html');
  response.end(PAGES[request.url] ?? '');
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
  const path = url => url && new URL(url).pathname;
  const until = async (check, message) => {
    for (let tries = 0; tries < 50 && !await check(); tries++) await new Promise(done => setTimeout(done, 100));
    assert.ok(await check(), message);
  };

  const page = await context.newPage();
  for (const at of ['/list', '/photo/2041', '/photo/3050', '/photo/4060']) {
    await page.goto(`${base}${at}`);
    if (at === '/list') await page.getByTitle('Open Gallery Collector').click();
    const found = (await stored('detected')).length;
    await page.getByRole('button', { name: 'scan', exact: true }).click();
    await until(async () => (await stored('detected')).length > found, `${at} scanned`);
  }
  await until(async () => (await stored('detected')).length === 9, 'everything detected');

  // The detected list, by entry: the top card of each and how many sizes it says.
  const entries = () => page.locator('#gallery-collector-root .card').evaluateAll(cards => cards
    .filter(card => !card.closest('section.box')?.querySelector('[title="Saved media: export, import, clear"]'))
    .map(card => [new URL(card.querySelector('a[aria-label="Open media"]').href).pathname,
      [...card.querySelectorAll('button')].map(button => button.textContent).find(text => / sizes/.test(text)) ?? null]));
  const expected = [
    ['/full/IMG_2041-1600x1200.jpg', '2 sizes'], // by its name
    ['/u/main-a3050.jpg', '2 sizes'], // the page's share image
    ['/t/y4060.jpg', null], ['/u/c4060-one.jpg', null], ['/u/d4060-two.jpg', null], // nothing singled out
    ['/t/z9999.jpg', null], ['/u/other-b77.jpg', null],
  ];
  const sorted = list => [...list].sort((a, b) => a[0].localeCompare(b[0]));
  await until(async () => JSON.stringify(sorted(await entries())) === JSON.stringify(sorted(expected)), `paired entries: ${JSON.stringify(await entries())}`);

  // The thumbnail saved first, from under its full picture; then the full picture takes its place: one item for the page.
  const card = name => page.locator('#gallery-collector-root .card').filter({ has: page.locator(`a[aria-label="Open media"][href$="${name}"]`) }).first();
  await card('/u/main-a3050.jpg').getByRole('button', { name: '2 sizes', exact: true }).click();
  await card('/t/x3050.jpg').getByTitle('Add to Saved').click();
  await until(async () => (await stored('saved')).length === 1, 'the thumbnail saved');
  await card('/u/main-a3050.jpg').getByRole('button', { name: '2 sizes · 1 saved', exact: true }).waitFor();
  assert.equal(await card('/u/main-a3050.jpg').getByTitle('Add to Saved').count(), 1, 'the full picture shows unsaved: another size is saved');
  await card('/u/main-a3050.jpg').getByTitle('Add to Saved').click();
  await until(async () => path((await stored('saved'))[0]?.mediaUrl) === '/u/main-a3050.jpg', 'the full picture takes its place');
  assert.deepEqual((await stored('saved')).map(item => [item.id.replace(base, ''), path(item.mediaUrl), path(item.linkUrl)]),
    [['page:/photo/3050', '/u/main-a3050.jpg', '/photo/3050']]);

  // The full picture saved alone: it is the page's item, linked to it.
  await card('/full/IMG_2041-1600x1200.jpg').getByTitle('Add to Saved').click();
  await until(async () => (await stored('saved')).length === 2, 'the second pair saved');
  const pair = (await stored('saved')).find(item => path(item.mediaUrl) === '/full/IMG_2041-1600x1200.jpg');
  assert.equal(path(pair.linkUrl), '/photo/2041');
  assert.ok(!('pageImage' in pair) && !('sizeGroup' in pair), 'the detected list\'s marks are not saved');
  console.log('PASS: a thumbnail and the full picture on its page are one entry (by the file\'s name, or the page\'s share image) and one saved item of the page, the full picture taking the thumbnail\'s place; a page whose picture can\'t be singled out pairs with nothing.');
} finally {
  await context.close();
  server.close();
}
