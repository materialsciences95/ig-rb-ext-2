// A lightbox shows one picture at a time under the same links (back to the album): none of
// them is that page, so each is saved, and shows saved, on its own (the owner: saving Dress
// (102) marked (103), (104)… saved, and unsaving any unsaved them all). Run like
// browser-smoke.mjs, after `npm run build:test`.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { activate } from './activate.mjs';
import { launchWithExtension } from '../packages/browser-guard/testing/extensionBrowser.mjs';

const file = n => `/photos/Dress%20(${n}).jpg-fullview.jpg`;
const server = createServer((request, response) => {
  if (request.url.includes('.jpg')) {
    response.setHeader('Content-Type', 'image/svg+xml');
    return void response.end('<svg xmlns="http://www.w3.org/2000/svg" width="900" height="600"><rect width="900" height="600" fill="#6778cd"/></svg>');
  }
  response.setHeader('Content-Type', 'text/html');
  response.end(`<title>Album</title><body style="margin:40px"><div id="box"><a href="/album">Back to album</a> <a href="/album">close</a><br>
    <img id="big" src="${file(102)}" width="600" height="400"><br><a href="/album">all photos</a></div></body>`);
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
  const until = async (check, message) => {
    for (let tries = 0; tries < 50 && !await check(); tries++) await new Promise(done => setTimeout(done, 100));
    assert.ok(await check(), message);
  };
  const name = url => decodeURIComponent(new URL(url).pathname.split('/').pop());
  const page = await context.newPage();
  await page.goto(`${base}/viewer`);
  await page.getByTitle('Open Gallery Collector').click();
  const scan = () => page.getByRole('button', { name: 'scan', exact: true }).click();
  // Each picture's card's save button, by file: the detected list's, not the saved list's.
  const buttons = () => page.locator('#gallery-collector-root .card').evaluateAll(cards => Object.fromEntries(cards
    .filter(card => !card.closest('section.box')?.querySelector('[title="Saved media: export, import, clear"]'))
    .flatMap(card => {
      const link = card.querySelector('a[aria-label="Open media"]');
      const button = card.querySelector('button[title="Remove from Saved"], button[title="Add to Saved"]');
      return link && button ? [[decodeURIComponent(new URL(link.href).pathname.split('/').pop()), button.title === 'Remove from Saved']] : [];
    })));
  const card = n => page.locator('#gallery-collector-root .card').filter({ has: page.locator(`a[aria-label="Open media"][href$="${file(n)}"]`) }).first();
  const show = async n => {
    await page.evaluate(src => { document.getElementById('big').src = src; }, file(n));
    await scan();
  };

  // The first picture alone links to the album as far as anything shows yet: saved, it is filed under it.
  await scan();
  await card(102).getByTitle('Add to Saved').click();
  await until(async () => (await stored('saved')).length === 1, 'the first saved');
  // The next pictures link there too: the album is none of theirs, and the detected copies let go of it.
  await show(103);
  await show(104);
  await until(async () => (await stored('detected')).length === 3 && (await stored('detected')).every(item => !item.linkUrl),
    'no picture keeps the album as its page');
  // Numbered alike, they may be shown as one entry: opened, each picture has its own card.
  const expand = page.getByRole('button', { name: 'expand', exact: true });
  if (await expand.count()) await expand.click();
  const saved = n => ({ 'Dress (102).jpg-fullview.jpg': n.includes(102), 'Dress (103).jpg-fullview.jpg': n.includes(103), 'Dress (104).jpg-fullview.jpg': n.includes(104) });
  await until(async () => JSON.stringify(await buttons()) === JSON.stringify(saved([102])), `only the one saved shows saved: ${JSON.stringify(await buttons())}`);

  // Each saves on its own, alongside the others, and unsaves alone.
  await card(103).getByTitle('Add to Saved').click();
  await until(async () => JSON.stringify(await buttons()) === JSON.stringify(saved([102, 103])), 'the second saved alongside');
  assert.deepEqual((await stored('saved')).map(item => name(item.mediaUrl)).sort(), ['Dress (102).jpg-fullview.jpg', 'Dress (103).jpg-fullview.jpg']);
  await card(102).getByTitle('Remove from Saved').click();
  await until(async () => JSON.stringify(await buttons()) === JSON.stringify(saved([103])), 'unsaving one leaves the other');
  await card(102).getByTitle('Add to Saved').click();
  await until(async () => JSON.stringify(await buttons()) === JSON.stringify(saved([102, 103])), 'saved again, alone');

  // + on the page: the picture shown, saved as itself (not under the album), and only it shows ✓.
  await page.mouse.move(5, 5);
  await page.locator('#big').hover();
  await page.getByTitle('Save this picture').click();
  await until(async () => (await stored('saved')).length === 3, '+ saves the picture shown');
  const shown = (await stored('saved')).find(item => name(item.mediaUrl) === 'Dress (104).jpg-fullview.jpg');
  assert.equal(shown.linkUrl, undefined, 'not filed under the album');
  await until(async () => JSON.stringify(await buttons()) === JSON.stringify(saved([102, 103, 104])), 'each saved, each its own');
  await show(103);
  await page.mouse.move(5, 5);
  await page.locator('#big').hover();
  await page.getByTitle('Remove from Saved').and(page.getByText('✓', { exact: true })).click();
  await until(async () => JSON.stringify(await buttons()) === JSON.stringify(saved([102, 104])), '✓ unsaves the picture shown, alone');
  console.log('PASS: a lightbox\'s pictures, all linking back to the album, are each saved, shown saved and unsaved on their own, in the panel and with + on the page.');
} finally {
  await context.close();
  server.close();
}
