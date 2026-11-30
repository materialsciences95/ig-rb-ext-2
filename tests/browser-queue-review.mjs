// The queue of links, from the deep review of 4.101.0 (Q1 to Q6, Q8): what isn't added is said,
// and a full queue makes room by dropping links seen; the worker is its one writer (× is one write);
// addresses too long are refused; the window following no tab moves nothing; reader is asked only
// while the tab is still on the link; the reader's note shows only where the queue is open; the
// queue's ⋯ exports it (JSON, Markdown) and imports such a file. Run after `npm run build:test`.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { activate } from './activate.mjs';
import { launchWithExtension } from '../packages/browser-guard/testing/extensionBrowser.mjs';

const server = createServer((request, response) => {
  if (request.url === '/redirect') return void response.writeHead(302, { Location: '/landed' }).end();
  response.setHeader('Content-Type', 'text/html');
  const page = () => response.end(`<title>${request.url}</title><body><h1>${request.url}</h1></body>`);
  // A link that is slow to load: the user goes on elsewhere meanwhile.
  if (request.url === '/slow') return void setTimeout(page, 3000);
  page();
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const base = `http://127.0.0.1:${server.address().port}`;

// The stand-in for Obsidian Web Clipper's fork, as browser-link-queue.mjs has it.
const READER_ID = 'cgfoliaaocmfjeodblnikcgefgemcpbo';
const both = [resolve('dist-test'), resolve('tests/fixtures/reader-extension')].join(',');
const context = await launchWithExtension('dist-test', { viewport: { width: 1280, height: 800 }, acceptDownloads: true,
  args: [`--disable-extensions-except=${both}`, `--load-extension=${both}`] });
try {
  const worker = await activate(context);
  const set = values => worker.evaluate(values => chrome.storage.local.set(values), values);
  const get = key => worker.evaluate(async key => (await chrome.storage.local.get(key))[key], key);
  const page = await context.newPage();
  const queue = page.locator('[data-link-queue]');
  const field = page.getByLabel('A link to add to the queue');
  const note = queue.locator('[data-queue-adding]');
  const tabId = async () => worker.evaluate(async () => (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0].id);

  // Q1. Full, with none seen: a link typed is refused and said so, and stays in the field.
  const full = Array.from({ length: 200 }, (_, at) => ({ url: `${base}/q/${at}` }));
  await set({ linkQueue: full, linkQueueAt: '', queueOpen: true, queueHidden: false });
  await page.goto(`${base}/start`);
  await queue.getByText('queue 200').waitFor();
  await field.fill(`${base}/new`);
  await field.press('Enter');
  await note.getByText(/^queue full/).waitFor();
  assert.equal(await field.inputValue(), `${base}/new`, 'refused, the link stays in the field');
  assert.equal((await get('linkQueue')).length, 200);
  // One there already: "already queued".
  await field.fill(`${base}/q/3`);
  await field.press('Enter');
  await note.getByText('already queued', { exact: true }).waitFor();
  // Two seen (the queue at the third): room is made, the oldest seen dropped first.
  await set({ linkQueueAt: `${base}/q/2` });
  await queue.getByText('3 / 200').waitFor();
  await field.fill(`${base}/new`);
  await field.press('Enter');
  await queue.getByText('2 / 200').waitFor();
  assert.equal(await field.inputValue(), '', 'added, the field is emptied');
  assert.equal(await note.count(), 0, 'all added: nothing said');
  const made = (await get('linkQueue')).map(({ url }) => url);
  assert.deepEqual([made[0], made.at(-1), made.length], [`${base}/q/1`, `${base}/new`, 200], 'the oldest seen link made room');
  // Right-clicked into a full queue with none seen: the toolbar button says so for that tab.
  await set({ linkQueueAt: '' });
  const tab = await tabId();
  await worker.evaluate(([id, url, linkUrl]) => globalThis.queueMenuLink({ linkUrl }, { id, url }), [tab, `${base}/start`, `${base}/other`]);
  assert.equal(await worker.evaluate(tabId => chrome.action.getBadgeText({ tabId }), tab), 'full', 'the badge says the queue is full');
  assert.match(await worker.evaluate(tabId => chrome.action.getTitle({ tabId }), tab), /queue full/);

  // Q5. An address of a million characters is not queued; a picture's too long is left out.
  const long = `${base}/${'x'.repeat(1000000)}`;
  await set({ linkQueue: [], linkQueueAt: '' });
  const adding = await worker.evaluate(([long, base]) => globalThis.queueLinks([{ url: long }, { url: `${base}/fine`, thumbnail: long, title: 't'.repeat(500) }]), [long, base]);
  assert.deepEqual(adding, { added: 1, queued: 0, full: 0, tooLong: 1 });
  assert.deepEqual(await get('linkQueue'), [{ url: `${base}/fine`, title: 't'.repeat(160) }]);

  // Q4. The page writes nothing of the queue: × is one change by the worker, the queue and where it is at together.
  await set({ linkQueue: ['a', 'b', 'c'].map(name => ({ url: `${base}/${name}` })), linkQueueAt: `${base}/b` });
  await queue.getByText('2 / 3').waitFor();
  await worker.evaluate(() => {
    globalThis.queueWrites = [];
    chrome.storage.onChanged.addListener(changes => {
      const keys = Object.keys(changes).filter(key => key === 'linkQueue' || key === 'linkQueueAt');
      if (keys.length) globalThis.queueWrites.push(keys.sort());
    });
  });
  await page.getByTitle(`Take ${base}/b out of the queue`).click();
  await queue.getByText('1 / 2').waitFor();
  await page.waitForTimeout(300);
  assert.deepEqual(await worker.evaluate(() => globalThis.queueWrites), [['linkQueue', 'linkQueueAt']], 'dropped in one write');
  assert.equal(await get('linkQueueAt'), `${base}/a`);

  // Q6. The reader's note shows only where the queue is open: not beside a folded or closed queue.
  await set({ readerNote: 'a note', queueOpen: false });
  await queue.getByText('queue 2').waitFor();
  await page.waitForTimeout(300);
  assert.equal(await queue.getByRole('alert').count(), 0, 'folded: no note');
  await set({ queueHidden: true });
  await queue.waitFor({ state: 'detached' });
  await set({ queueHidden: false, queueOpen: true });
  await queue.getByRole('alert').getByText('a note').waitFor();
  await set({ readerNote: '' });

  // Q8. Exported as JSON and as a Markdown list, and imported again.
  await set({ linkQueue: [{ url: `${base}/a`, title: 'A [talk]' }, { url: `${base}/b` }], linkQueueAt: '' });
  await queue.getByText('queue 2').waitFor();
  const exported = async label => {
    await queue.getByTitle('The queue: export it, import links').click();
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: label }).click()]);
    return [download.suggestedFilename(), await readFile(await download.path(), 'utf8')];
  };
  const [jsonName, json] = await exported('Links (.json)');
  assert.match(jsonName, /^link-queue-.*\.json$/);
  assert.deepEqual(JSON.parse(json), [{ url: `${base}/a`, title: 'A [talk]' }, { url: `${base}/b` }]);
  const [mdName, markdown] = await exported('Markdown list (.md)');
  assert.match(mdName, /\.md$/);
  assert.equal(markdown, `- [A \\[talk\\]](${base}/a)\n- [127.0.0.1:${server.address().port}/b](${base}/b)\n`);
  await set({ linkQueue: [], linkQueueAt: '' });
  await queue.getByText('queue 0').waitFor();
  await queue.getByLabel('A file of links to add to the queue').setInputFiles({ name: 'links.md', mimeType: 'text/markdown', buffer: Buffer.from(`${markdown}- [c](javascript:alert(1))\n`) });
  await queue.getByText('queue 2').waitFor();
  assert.deepEqual(await get('linkQueue'), [{ url: `${base}/a`, title: 'A [talk]' }, { url: `${base}/b` }], 'imported, with titles; no javascript: link');

  // Q3. reader: the user goes on elsewhere while the link loads; the clipper isn't asked over that page.
  await set({ linkQueue: [{ url: `${base}/slow` }, { url: `${base}/redirect` }], linkQueueAt: '' });
  // The Reader's id as the extension's window keeps it: in the worker's trusted store, not storage.local (S2).
  await worker.evaluate(id => new Promise((done, failed) => {
    const request = indexedDB.open('browser-guard-trusted', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('values');
    request.onsuccess = () => {
      const write = request.result.transaction('values', 'readwrite').objectStore('values').put(id, 'readerExtensionId');
      write.onsuccess = () => { request.result.close(); done(); };
      write.onerror = () => failed(write.error);
    };
    request.onerror = () => failed(request.error);
  }), READER_ID);
  await queue.getByText('queue 2').waitFor();
  const reading = worker.evaluate(([id, url]) => globalThis.readQueued(id, url), [await tabId(), `${base}/slow`]);
  await page.waitForTimeout(500);
  await page.goto(`${base}/elsewhere`);
  await reading;
  await page.waitForTimeout(300);
  assert.equal(await page.locator('#reading').count(), 0, 'gone on elsewhere: no Reader over that page');
  assert.match(await get('readerNote'), /isn't on the link/, 'and the queue says the Reader wasn\'t asked');
  // A link that redirects: left as it is too (the browser tells no redirect apart from a page gone on to).
  await set({ readerNote: '' });
  await worker.evaluate(([id, url]) => globalThis.readQueued(id, url), [await tabId(), `${base}/redirect`]);
  assert.equal(page.url(), `${base}/landed`);
  assert.equal(await page.locator('#reading').count(), 0);
  // On the link itself, as asked: the Reader is over it.
  await set({ linkQueue: [{ url: `${base}/plain` }], linkQueueAt: '' });
  await worker.evaluate(([id, url]) => globalThis.readQueued(id, url), [await tabId(), `${base}/plain`]);
  await page.locator('#reading').waitFor();
  assert.equal(await get('readerNote'), '');

  // Q2. The window following no tab sends no tab id: nothing moves, not the window's own tab.
  await worker.evaluate(() => chrome.windows.create({ url: chrome.runtime.getURL('panel.html'), type: 'popup', width: 420, height: 600 }));
  let panelWindow;
  for (let tries = 0; tries < 50 && !panelWindow; tries++) {
    panelWindow = context.pages().find(tab => tab.url().endsWith('/panel.html'));
    if (!panelWindow) await new Promise(done => setTimeout(done, 100));
  }
  await panelWindow.waitForLoadState();
  const panelUrl = panelWindow.url();
  await set({ linkQueue: [{ url: `${base}/plain` }], linkQueueAt: '' });
  await panelWindow.evaluate(url => chrome.runtime.sendMessage({ channel: 'queue-next', url }), `${base}/plain`);
  await panelWindow.waitForTimeout(800);
  assert.equal(panelWindow.url(), panelUrl, 'the window is still the panel');
  await panelWindow.close();

  console.log('PASS: the queue says what it did not add and makes room by dropping seen links; the worker is its one writer; long addresses refused; the window with no tab moves nothing; reader only over the link; the note only where the queue is open; export and import as JSON and Markdown.');
} finally {
  await context.close();
  server.close();
}
