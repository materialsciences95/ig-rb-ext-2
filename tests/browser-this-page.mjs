// "this page": the detected list (every tab's) narrowed to what was found on the page
// the tab shows; one setting for every tab, kept as the site moves to another address
// without loading. Run like browser-smoke.mjs, after `npm run build:test`.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { activate, use } from './activate.mjs';
import { launchWithExtension } from '../packages/browser-guard/testing/extensionBrowser.mjs';

const photos = names => names.map(name => `<img src="/${name}.jpg" width="300" height="200">`).join('');
const server = createServer((request, response) => {
  if (request.url.endsWith('.jpg')) {
    response.setHeader('Content-Type', 'image/svg+xml');
    return void response.end('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><rect width="300" height="200" fill="#6778cd"/></svg>');
  }
  response.setHeader('Content-Type', 'text/html');
  // A banner on every page of the site, as a site's header has.
  response.end(`<title>${request.url}</title><body>${photos(['banner'])}${request.url === '/a' ? photos(['cat', 'dog']) : photos(['bird'])}</body>`);
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const base = `http://127.0.0.1:${server.address().port}`;
const context = await launchWithExtension('dist-test', { viewport: { width: 1280, height: 900 } });
try {
  const worker = await activate(context);
  /** The media the tab's detected list shows, by file name. */
  const listed = tab => tab.getByLabel('Open media').evaluateAll(links => links
    .filter(link => !link.closest('section.box')?.querySelector('[title="Saved media: export, import, clear"]'))
    .map(link => link.href.split('/').pop()));
  const shown = tab => listed(tab).then(names => names.sort());
  const until = async (tab, expected, message) => {
    for (let tries = 0; tries < 50; tries++) {
      if (JSON.stringify(await shown(tab)) === JSON.stringify(expected)) return;
      await tab.waitForTimeout(100);
    }
    assert.deepEqual(await shown(tab), expected, message);
  };
  const scan = tab => tab.getByRole('button', { name: 'scan', exact: true }).click();

  const a = await context.newPage();
  await a.goto(`${base}/a`);
  await a.getByTitle('Open Gallery Collector').click();
  await scan(a);
  const b = await context.newPage();
  await b.goto(`${base}/b`);
  await scan(b);
  await until(b, ['banner.jpg', 'bird.jpg', 'cat.jpg', 'dog.jpg'], 'off, the list holds every tab\'s media');
  // In the order first detected, this page's last, as the newest: the banner, found again here, comes with them.
  assert.deepEqual(await listed(b), ['cat.jpg', 'dog.jpg', 'banner.jpg', 'bird.jpg'], 'in order of first detection, this page\'s as the newest');
  await b.reload();
  await scan(b);
  await b.waitForTimeout(500);
  assert.deepEqual(await listed(b), ['cat.jpg', 'dog.jpg', 'banner.jpg', 'bird.jpg'], 'a reload reorders nothing');

  // "go to tab": a card found on another page brings forward the tab showing it; none on this page's own.
  const card = name => b.locator('#gallery-collector-root .card').filter({ has: b.locator(`a[aria-label="Open media"][href$="/${name}"]`) }).first();
  const active = () => worker.evaluate(async () => (await chrome.tabs.query({ active: true })).map(tab => new URL(tab.url || 'about:blank').pathname).sort());
  const tabIds = await worker.evaluate(async () => Object.fromEntries((await chrome.tabs.query({})).map(tab => [new URL(tab.url || 'about:blank').pathname, tab.id])));
  const front = async path => {
    await worker.evaluate(id => chrome.tabs.update(id, { active: true }), tabIds[path]);
    for (let tries = 0; tries < 50 && !(await active()).includes(path); tries++) await b.waitForTimeout(100);
  };
  assert.equal(await card('bird.jpg').getByRole('button', { name: 'go to tab' }).count(), 0, 'not on what this page showed');
  // A click the page makes is not the user's: nothing moves.
  await front('/b');
  const before = await active();
  await b.evaluate(() => [...document.getElementById('gallery-collector-root').shadowRoot.querySelectorAll('button')].find(button => button.textContent === 'go to tab').click());
  await b.waitForTimeout(500);
  assert.deepEqual(await active(), before, 'a made-up click switches no tab');
  await card('cat.jpg').getByRole('button', { name: 'go to tab' }).click();
  for (let tries = 0; tries < 50 && !(await active()).includes('/a'); tries++) await b.waitForTimeout(100);
  assert.ok((await active()).includes('/a'), 'the tab cat.jpg was found in is in front');
  await front('/b');

  // The saved list: newest first, whatever page; the chips are the detected list's alone, the search field every list's.
  await card('bird.jpg').getByTitle('Add to Saved').click();
  await card('bird.jpg').getByTitle('Remove from Saved').waitFor();
  await card('cat.jpg').getByTitle('Add to Saved').click();
  await card('cat.jpg').getByTitle('Remove from Saved').waitFor();
  const savedPane = b.locator('#gallery-collector-root section.box').filter({ has: b.getByTitle('Saved media: export, import, clear') });
  if (!await savedPane.count()) await b.getByRole('button', { name: /^saved \d/ }).click();
  const savedListed = () => savedPane.getByLabel('Open media').evaluateAll(links => links.map(link => link.href.split('/').pop()));
  const untilSaved = async (expected, message) => {
    for (let tries = 0; tries < 50 && JSON.stringify(await savedListed()) !== JSON.stringify(expected); tries++) await b.waitForTimeout(100);
    assert.deepEqual(await savedListed(), expected, message);
  };
  await untilSaved(['cat.jpg', 'bird.jpg'], 'newest first, this page\'s or not');

  // The filter field narrows every list, the saved one too; × empties it, and so does emptying the field.
  const field = b.getByLabel('Filter every list');
  await field.fill('cat');
  await until(b, ['cat.jpg'], 'the detected list filtered');
  await untilSaved(['cat.jpg'], 'the saved list filtered');
  await savedPane.getByText('1 of 2 shown').waitFor();
  await b.getByRole('button', { name: 'Clear the filter' }).click();
  assert.equal(await field.inputValue(), '');
  await until(b, ['banner.jpg', 'bird.jpg', 'cat.jpg', 'dog.jpg'], '× clears it');
  await untilSaved(['cat.jpg', 'bird.jpg'], '× clears it for the saved list');
  assert.equal(await b.getByRole('button', { name: 'Clear the filter' }).count(), 0, 'no × while empty');
  await field.fill('zzz');
  await untilSaved([], 'nothing matches');
  await savedPane.getByText('None match the filters').waitFor();
  await field.fill('');
  await until(b, ['banner.jpg', 'bird.jpg', 'cat.jpg', 'dog.jpg'], 'an emptied field filters nothing');
  await untilSaved(['cat.jpg', 'bird.jpg'], 'nor the saved list');

  await b.getByRole('button', { name: 'this page', exact: true }).click();
  await until(b, ['banner.jpg', 'bird.jpg'], 'on, only this page\'s');
  await untilSaved(['cat.jpg', 'bird.jpg'], 'the saved list is not narrowed by this page');
  assert.equal(await savedPane.getByText(/shown: filtered/).count(), 0);
  await use(a);
  assert.equal(await a.getByRole('button', { name: 'this page', exact: true }).getAttribute('aria-pressed'), 'true', 'the setting is every tab\'s');
  await until(a, ['banner.jpg', 'cat.jpg', 'dog.jpg'], 'and each tab shows its own page\'s');

  // The site moves to another address without loading, showing other media.
  await a.evaluate(() => {
    document.querySelectorAll('img').forEach(img => img.remove());
    history.pushState({}, '', '/a/next');
    document.body.insertAdjacentHTML('beforeend', '<img src="/fish.jpg" width="300" height="200">');
  });
  await scan(a);
  await until(a, ['fish.jpg'], 'after moving to another address');
  await a.goBack();
  await until(a, ['banner.jpg', 'cat.jpg', 'dog.jpg'], 'back again');

  await a.getByRole('button', { name: 'this page', exact: true }).click();
  await until(a, ['banner.jpg', 'bird.jpg', 'cat.jpg', 'dog.jpg', 'fish.jpg'], 'off again, everything');

  // The detected list full of other media (2,000 items, as other tabs find them) drops this page's, its oldest.
  await a.getByRole('button', { name: 'this page', exact: true }).click();
  await until(a, ['banner.jpg', 'cat.jpg', 'dog.jpg'], 'on again');
  const extensionId = new URL(context.serviceWorkers().find(worker => worker.url().startsWith('chrome-extension://')).url()).host;
  const extensionPage = await context.newPage();
  await extensionPage.goto(`chrome-extension://${extensionId}/panel.html`);
  const flood = start => extensionPage.evaluate(start => chrome.runtime.sendMessage({ channel: 'media-library', action: { type: 'collect', updated: [],
    added: Array.from({ length: 2000 }, (_, i) => ({ mediaUrl: `https://cdn.test/${start + i}.jpg`, postUrl: 'https://elsewhere.test/', source: 'gallery', isVideo: false, username: null })) } }), start);
  await flood(0);
  await use(a);
  await until(a, [], 'gone from the full list');
  // Scan finds it all again, though this tab sent it before (4.44.0 sent nothing: only a reload brought it back).
  // (The page still shows the fish it put up at /a/next: found here now, it is this page's too.)
  await scan(a);
  await until(a, ['banner.jpg', 'cat.jpg', 'dog.jpg', 'fish.jpg'], 'a scan brings back the page\'s media');
  // Dropped again, and the tab moves to another page and back: it sends what it found again, unasked.
  await flood(5000);
  await until(a, [], 'gone again');
  await a.evaluate(() => history.pushState({}, '', '/a/other'));
  await a.goBack();
  await until(a, ['banner.jpg', 'cat.jpg', 'dog.jpg', 'fish.jpg'], 'back on the page, its media is listed again');
  await extensionPage.close();
  console.log('PASS: the detected list in order of first detection, this page\'s as the newest; the search field narrows both lists (× and an emptied field clear it), "this page" the detected one only, and shows only the tab\'s page\'s media, for every tab, across in-page navigation; a scan, or coming back to the page, brings back what the full list dropped.');
} finally {
  await context.close();
  server.close();
}
