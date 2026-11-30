// The queue of links (src/lib/linkQueue.ts, src/components/LinkQueue.tsx): opened from the hovered
// on-page button, links pasted or typed into its field, added by the worker (as the right-click
// menu on a link does), **next** sending the tab to the first, which stays in the queue (the queue then at it); the same
// queue on the next page and in another site's tab. Run like browser-smoke.mjs, after `npm run build:test`.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { activate, use } from './activate.mjs';
import { launchWithExtension } from '../packages/browser-guard/testing/extensionBrowser.mjs';

const server = createServer((request, response) => {
  if (request.url.endsWith('.jpg')) {
    response.setHeader('Content-Type', 'image/svg+xml');
    return void response.end('<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#6778cd"/></svg>');
  }
  response.setHeader('Content-Type', 'text/html');
  // A list of cards, as sites have them: the picture and the title link apart to the same page.
  if (request.url === '/list') return void response.end(`<title>List</title><meta property="og:image" content="/list.jpg"><body><h1>List</h1>
    ${['first', 'second'].map(name => `<div class="card"><a href="/watch/${name}"><img src="/thumbs/${name}.jpg" width="320" height="180"></a>
      <h3><a href="/watch/${name}">The ${name} video's   title</a></h3><a href="/channel">A channel</a></div>`).join('')}
    <p><a href="/plain">a plain link</a></p></body>`);
  response.end(`<title>${request.url}</title><body><h1>${request.url}</h1><script>window.keys = []; document.addEventListener('keydown', event => window.keys.push(event.key));</script></body>`);
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const port = server.address().port;
const base = `http://127.0.0.1:${port}`;

// Beside the extension, a stand-in for Obsidian Web Clipper with the few lines its fork needs
// (clipper-reader-request.md): asked for its Reader over a tab, it does to the page what the
// clipper's Reader does (empties <body>, builds its view). Its id comes of its key.
const READER_ID = 'cgfoliaaocmfjeodblnikcgefgemcpbo';
const both = [resolve('dist-test'), resolve('tests/fixtures/reader-extension')].join(',');
const context = await launchWithExtension('dist-test', { viewport: { width: 1280, height: 800 }, args: [`--disable-extensions-except=${both}`, `--load-extension=${both}`] });
try {
  const worker = await activate(context);
  const links = () => worker.evaluate(async () => (await chrome.storage.local.get('linkQueue')).linkQueue ?? []);
  const stored = async () => (await links()).map(({ url }) => url);
  let page = await context.newPage();
  let button, queue, field;
  /** The page the test is on. */
  const onPage = tab => {
    page = tab;
    button = page.getByTitle('Open Gallery Collector');
    queue = page.locator('[data-link-queue]');
    field = page.getByLabel('A link to add to the queue');
  };
  onPage(page);

  await page.goto(`${base}/start`);
  await button.waitFor();
  assert.equal(await queue.count(), 0, 'no queue shown while no link waits');

  // The quick actions are the keyboard's too (deep review 4.101.0, D1): focus on the button shows
  // them, Shift+Tab reaches them, Escape hides them with the focus back on the button.
  const toggle = page.getByTitle(/^A queue of links/);
  assert.equal(await toggle.count(), 0, 'no quick actions before the button is hovered or focused');
  await button.focus();
  await toggle.waitFor();
  await page.keyboard.press('Shift+Tab');
  const buttonFocused = () => button.evaluate(element => element.getRootNode().activeElement === element);
  assert.equal(await buttonFocused(), false, 'Shift+Tab leaves the button');
  assert.equal(await toggle.count(), 1, 'the quick actions stay while the focus is among them');
  await page.keyboard.press('Escape');
  await toggle.waitFor({ state: 'detached' });
  assert.equal(await buttonFocused(), true, 'Escape puts the focus back on the button');
  // Focus gone to the page hides them.
  await page.evaluate(() => document.querySelector('h1').setAttribute('tabindex', '-1'));
  await page.locator('h1').focus();
  await button.focus();
  await toggle.waitFor();
  await page.locator('h1').focus();
  await toggle.waitFor({ state: 'detached' });
  await page.evaluate(() => { window.keys = []; }); // the page hears Tab, as any page does

  // Opened from the hovered button; a link typed, then two pasted with other words around them.
  await button.hover();
  await page.getByTitle(/^A queue of links/).click();
  await field.fill(`${base}/one`);
  await field.press('Enter');
  await queue.getByText('queue 1').waitFor();
  assert.equal(await field.inputValue(), '', 'the field is emptied once its link waits');
  assert.deepEqual(await page.evaluate(() => window.keys), [], 'the page\'s shortcuts hear nothing typed in the field');
  await field.evaluate((input, text) => {
    const data = new DataTransfer();
    data.setData('text', text);
    input.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  }, `watch ${base}/two and\n${base}/one then javascript:alert(1) ${base}/three`);
  await queue.getByText('queue 3').waitFor();
  await field.fill('not a link');
  await field.press('Enter');
  assert.equal(await field.inputValue(), 'not a link', 'what is no link stays in the field');
  // The worker adds one, as its menu on a link does.
  await worker.evaluate(url => globalThis.queueLinks([{ url }]), `http://localhost:${port}/four`);
  await queue.getByText('queue 4').waitFor();
  assert.deepEqual(await stored(), [`${base}/one`, `${base}/two`, `${base}/three`, `http://localhost:${port}/four`]);
  // Escape folds the opened queue to its count, the focus on its toggle (deep review 4.101.0, D9).
  await page.getByTitle(`Go to ${base}/one`).focus();
  await page.keyboard.press('Escape');
  await field.waitFor({ state: 'detached' });
  assert.equal(await queue.getByTitle('Show the links in the queue, and add to it').evaluate(element => element.getRootNode().activeElement === element), true, 'the focus is on the queue\'s toggle');
  await queue.getByTitle('Show the links in the queue, and add to it').click();
  await field.waitFor();

  // One taken out; next goes to the first, and the queue is at it: the links stay, "1 / 3", no previous.
  // The queue is there on the page arrived at, the link it is at marked.
  const queueAt = () => worker.evaluate(async () => (await chrome.storage.local.get('linkQueueAt')).linkQueueAt);
  await page.getByTitle(`Take ${base}/two out of the queue`).click();
  await queue.getByText('queue 3').waitFor();
  await page.getByTitle(/^Go to the next link/).click();
  await page.waitForURL(`${base}/one`);
  await queue.getByText('1 / 3').waitFor();
  assert.deepEqual(await stored(), [`${base}/one`, `${base}/three`, `http://localhost:${port}/four`], 'opened, a link stays in the queue');
  assert.equal(await queueAt(), `${base}/one`);
  assert.ok(await page.getByTitle('No link before this one').isDisabled(), 'at the first: no previous');
  assert.match(await queue.locator('[data-queue-current]').textContent(), /^1\. /, 'the link the queue is at is marked');
  // A link of the list clicked: gone to, out of its turn, and the queue is at it.
  await page.getByTitle(`Go to http://localhost:${port}/four`).click();
  await page.waitForURL(`http://localhost:${port}/four`);
  assert.equal(await queueAt(), `http://localhost:${port}/four`);
  assert.equal((await stored()).length, 3);
  // That site is off: nothing of the extension there. The toolbar button's menu still leads on (the worker's part of it).
  await page.waitForTimeout(500);
  assert.equal(await page.locator('#gallery-collector-root').count(), 0);
  const tabId = await worker.evaluate(async () => (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0].id);
  // At the last link: no next. The previous one, then.
  assert.equal(await worker.evaluate(id => globalThis.goToQueued(id), tabId), false, 'at the last link, no next');
  assert.equal(await worker.evaluate(id => globalThis.goToQueued(id, 'previous'), tabId), true);
  await page.waitForURL(`${base}/three`);
  await queue.getByText('2 / 3').waitFor();
  await page.getByTitle(`Back to the previous link: ${base}/one`).click();
  await page.waitForURL(`${base}/one`);
  assert.equal(await queueAt(), `${base}/one`);
  // A queue begun anew for what follows.
  await worker.evaluate(() => chrome.storage.local.set({ linkQueue: [], linkQueueAt: '' }));
  // A link right-clicked on a page the extension is on waits with what the page shows of it: its card's
  // picture and its title's text. A plain link has neither; the page itself has its title and og:image.
  await page.goto(`${base}/list`);
  await button.waitFor();
  for (const path of ['/watch/second', '/plain']) await worker.evaluate(([id, linkUrl]) => globalThis.queueMenuLink({ linkUrl }, { id }), [tabId, base + path]);
  await queue.getByText('queue 2').waitFor();
  await page.getByTitle('Add the page you are on to the queue').click();
  await queue.getByText('queue 3').waitFor();
  assert.deepEqual(await links(), [
    { url: `${base}/watch/second`, title: 'The second video\'s title', thumbnail: `${base}/thumbs/second.jpg` },
    { url: `${base}/plain`, title: 'a plain link' },
    { url: `${base}/list`, title: 'List', thumbnail: `${base}/list.jpg` },
  ]);
  const shown = queue.locator('img');
  assert.deepEqual(await shown.evaluateAll(images => images.map(image => [new URL(image.src).pathname, image.referrerPolicy])), [['/thumbs/second.jpg', 'no-referrer'], ['/list.jpg', 'no-referrer']]);
  await queue.getByText('1. The second video\'s title').waitFor();
  // The queue has what the panel has. Its theme and face: the panel's own variables. Transparent when
  // idle: faded while the pointer is elsewhere. No background: its box has no surface, its words sit on
  // the ink. Ctrl held: a click on **next** goes through to the page, and nothing is gone to.
  const set = values => worker.evaluate(values => chrome.storage.local.set(values), values);
  const next = page.getByTitle(/^Go to the next link/);
  const look = () => queue.evaluate(box => {
    const style = getComputedStyle(box);
    return { opacity: style.opacity, surface: style.backgroundColor, ink: getComputedStyle(box.querySelector('button.control span, button.control')).backgroundColor };
  });
  const theme = async name => {
    await set({ theme: name });
    await page.waitForTimeout(300);
    return queue.evaluate(box => [getComputedStyle(box).backgroundColor, getComputedStyle(box.querySelector('button.control')).fontFamily]);
  };
  const [gold, midnight] = [await theme('gold'), await theme('midnight')];
  assert.notEqual(gold[0], midnight[0], 'the queue takes the theme\'s surface');
  await set({ uiFont: 'space-mono' });
  await page.waitForTimeout(300);
  assert.notEqual((await theme('midnight'))[1], midnight[1], 'the queue\'s words are set in the face chosen');
  await page.mouse.move(10, 10);
  await set({ panelTransparent: true });
  await page.waitForFunction(() => getComputedStyle(document.getElementById('gallery-collector-root').shadowRoot.querySelector('[data-link-queue]')).opacity === '0.4');
  await next.hover();
  await page.waitForFunction(() => getComputedStyle(document.getElementById('gallery-collector-root').shadowRoot.querySelector('[data-link-queue]')).opacity === '1');
  await set({ panelTransparent: false, panelClear: true });
  await page.waitForFunction(() => getComputedStyle(document.getElementById('gallery-collector-root').shadowRoot.querySelector('[data-link-queue]')).backgroundColor === 'rgba(0, 0, 0, 0)');
  const clear = await look();
  assert.notEqual(clear.ink, 'rgba(0, 0, 0, 0)', 'with no background, the queue\'s words sit on the ink');
  await set({ panelClear: false });
  await page.evaluate(() => { window.pageClicks = 0; document.addEventListener('click', event => { if (event.target === document.documentElement || document.body.contains(event.target)) window.pageClicks++; }); });
  const at = await next.boundingBox();
  await page.keyboard.down('Control');
  await page.waitForTimeout(400);
  await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
  await page.keyboard.up('Control');
  await page.mouse.move(10, 10);
  await page.waitForTimeout(300);
  assert.equal(page.url(), `${base}/list`, 'Ctrl held: the click on next went through, nothing was gone to');
  assert.equal((await links()).length, 3);
  assert.equal(await page.evaluate(() => window.pageClicks), 1, 'the page under the queue got that click');

  // Each link's title is the link itself (clicked plainly it is gone to and the queue is at it, as above;
  // opened in a new tab, the queue stays where it was), and beside it **reader**: the tab goes to the
  // link, as next does, the queue then at it, and the extension whose id is set is asked for its Reader over it.
  const direct = queue.getByTitle(`Go to ${base}/plain`);
  assert.deepEqual(await direct.evaluate(link => [link.tagName, link.href, link.rel]), ['A', `${base}/plain`, 'noreferrer noopener'], 'a link\'s title is the link');
  assert.equal(await queue.getByText('link', { exact: true }).count(), 0, 'no button for the link beside its title');
  // Opened in a new tab (a middle click), it stays in the queue.
  const [beside] = await Promise.all([context.waitForEvent('page'), direct.click({ button: 'middle' })]);
  await beside.waitForURL(`${base}/plain`);
  await beside.close();
  await use(page);
  await button.waitFor();
  assert.equal((await stored()).length, 3, 'opened in a new tab, the link still waits');
  assert.equal(await queueAt(), '', 'opened in a new tab, the queue is where it was');
  const reader = page.getByTitle(`Go to it in Obsidian Web Clipper's Reader: ${base}/plain`);
  // Which extension is told a tab's id is set in the extension's window only (the worker keeps it where
  // content scripts can't write: deep review S2): the page's queue has no **reader id**.
  assert.equal(await queue.getByTitle(/^Which extension's Reader/).count(), 0, 'no reader id on the page');
  /** The extension's window, on a blank tab (its queue there), with the reader id typed in; closed after. */
  const setReaderId = async (id, before) => {
    const blank = await context.newPage();
    await worker.evaluate(() => chrome.windows.create({ url: chrome.runtime.getURL('panel.html'), type: 'popup', width: 420, height: 600 }));
    let shown;
    for (let tries = 0; tries < 50 && !shown; tries++) {
      shown = context.pages().find(tab => tab.url().endsWith('/panel.html'));
      if (!shown) await new Promise(done => setTimeout(done, 100));
    }
    const windowQueue = shown.locator('[data-link-queue]');
    await windowQueue.getByTitle(/^Which extension's Reader/).click();
    const field = shown.getByLabel('The id of the extension whose Reader opens queued links');
    if (before) assert.equal(await field.inputValue(), before);
    await field.fill(id);
    await new Promise(done => setTimeout(done, 300));
    await shown.close();
    await blank.close();
    await page.bringToFront();
  };
  await setReaderId('not an id', 'cnjifjpddelmedmihgijeibhnjfabmlf'); // the Chrome Web Store's clipper by default
  await page.getByTitle(/^Set the Reader's extension id first \(reader id, in the extension's window's queue\)/).first().waitFor(); // not on the page
  // The clipper as published (here: an id no extension has) answers nothing: the tab is on the link, the
  // page as it is, and the queue says how to turn the Reader on, until dismissed.
  await setReaderId('a'.repeat(32));
  await queue.getByTitle(`Go to it in Obsidian Web Clipper's Reader: ${base}/watch/second`).click();
  await page.waitForURL(`${base}/watch/second`);
  await queue.getByRole('alert').getByText(/press Alt\+Shift\+R/).waitFor();
  assert.equal(await page.locator('#reading').count(), 0);
  await queue.getByRole('alert').getByTitle('Dismiss').click();
  await queue.getByRole('alert').waitFor({ state: 'detached' });
  // What a content script writes where pages read the id (chrome.storage.local) is not the id the worker uses.
  await worker.evaluate(id => chrome.storage.local.set({ readerExtensionId: id }), READER_ID);
  await queue.getByTitle(`Go to it in Obsidian Web Clipper's Reader: ${base}/plain`).click();
  await page.waitForURL(`${base}/plain`);
  await queue.getByRole('alert').getByText(/press Alt\+Shift\+R/).waitFor();
  assert.equal(await page.locator('#reading').count(), 0, 'the id written into storage.local was not asked');
  await queue.getByRole('alert').getByTitle('Dismiss').click();
  await queue.getByRole('alert').waitFor({ state: 'detached' });
  await page.goBack();
  await page.waitForURL(`${base}/watch/second`);
  await button.waitFor();
  // The stand-in: the tab goes to the link, the Reader is over it, and the extension shows there at once,
  // with the queue: nothing to turn off and on.
  await setReaderId(READER_ID);
  await reader.click();
  await page.waitForURL(`${base}/plain`);
  await page.locator('#reading').waitFor();
  assert.equal(await page.locator('#reading').textContent(), `Reader: ${base}/plain`, 'the Reader is over the link\'s page');
  await button.waitFor();
  await queue.getByText('2 / 3').waitFor();
  assert.equal(await queue.getByRole('alert').count(), 0, 'nothing to say: the Reader opened');
  assert.deepEqual(await stored(), [`${base}/watch/second`, `${base}/plain`, `${base}/list`], 'read, the link stays');
  assert.equal(await queueAt(), `${base}/plain`, 'and the queue is at it');
  await worker.evaluate(urls => globalThis.queueLinks(urls.map(url => ({ url }))), [`${base}/watch/second`, `${base}/plain`]);
  // On a tab with no web page (here a blank one), the extension's window has the queue.
  await page.goto('about:blank');
  await worker.evaluate(() => chrome.windows.create({ url: chrome.runtime.getURL('panel.html'), type: 'popup', width: 420, height: 600 }));
  let panelWindow;
  for (let tries = 0; tries < 50 && !panelWindow; tries++) {
    panelWindow = context.pages().find(tab => tab.url().endsWith('/panel.html'));
    if (!panelWindow) await new Promise(done => setTimeout(done, 100));
  }
  const windowQueue = panelWindow.locator('[data-link-queue]');
  await windowQueue.getByText('queue 3').waitFor();
  await windowQueue.getByText('2 / 3').waitFor();
  assert.equal(await windowQueue.getByTitle(`Go to ${base}/list`).count(), 1, 'the queue\'s links, in the window');
  await panelWindow.close();
  await page.goto(`${base}/list`);
  await button.waitFor();
  await queue.getByText('queue 3').waitFor();

  // On a page the extension is off for, the picture right-clicked on is the link's.
  const off = await context.newPage();
  await off.goto(`http://localhost:${port}/list`);
  const offTab = await worker.evaluate(async url => (await chrome.tabs.query({ url }))[0].id, `http://localhost:${port}/list`);
  await worker.evaluate(([id, linkUrl, srcUrl]) => globalThis.queueMenuLink({ linkUrl, srcUrl, mediaType: 'image' }, { id }), [offTab, `http://localhost:${port}/watch/first`, `http://localhost:${port}/thumbs/first.jpg`]);
  assert.deepEqual((await links())[3], { url: `http://localhost:${port}/watch/first`, thumbnail: `http://localhost:${port}/thumbs/first.jpg` });
  await off.close();
  await use(page);
  await button.waitFor();
  // Back on 127.0.0.1, that link's picture (from localhost, another site) is not asked for: only the page's own load.
  await queue.locator('img').first().waitFor();
  assert.deepEqual(await queue.locator('img').evaluateAll(images => images.map(image => new URL(image.src).origin)), [base, base],
    'a picture from another site than the page\'s is not loaded beside the button');

  // × closes the queue on the page; a link added brings it back.
  await queue.getByTitle(/^Hide the queue/).click();
  await queue.waitFor({ state: 'detached' });
  await worker.evaluate(url => globalThis.queueLinks([{ url }]), `${base}/after-close`);
  await queue.getByText('queue 5').waitFor();
  // ⋯ → Queue: the queue as a flyout beside the panel, with its own ×.
  await button.click();
  await page.getByTitle('Window: dock, size, theme, font').click();
  await page.getByRole('button', { name: /Queue$/ }).click();
  const flyout = page.locator('#gallery-collector-root section.box').filter({ has: page.locator('[data-link-queue]') });
  await flyout.getByText('queue 5').waitFor();
  assert.equal(await flyout.getByTitle(`Go to ${base}/after-close`).count(), 1, 'the queue\'s links beside the panel');
  await flyout.getByTitle('Close', { exact: true }).click();
  await flyout.waitFor({ state: 'detached' });
  assert.equal(await worker.evaluate(async () => (await chrome.storage.local.get('queueInPanel')).queueInPanel), false);
  await page.locator('#gallery-collector-root').getByTitle('Close', { exact: true }).click(); // the panel's own ×
  await button.waitFor();
  // Back from ×, the queue is folded to its count: unfolded, its links and clear.
  await queue.getByTitle('Show the links in the queue, and add to it').click();
  // clear is away from reader id, and undone by undo (deep review 4.101.0, D8); the two × are told
  // apart: a link's takes it out, the queue's own is "hide".
  const clearButton = queue.getByTitle(/^Take every link out of the queue/);
  assert.equal(await clearButton.evaluate(element => element.parentElement.textContent.includes('reader id')), false, 'clear is not beside reader id');
  assert.equal(await queue.getByRole('button', { name: 'Take link 1 out of the queue' }).count(), 1, 'a link\'s × says what it does');
  assert.equal(await queue.getByRole('button', { name: '×' }).count(), 0, 'no control named only ×');
  const before = await stored();
  await clearButton.click();
  await queue.getByText('queue 0').waitFor();
  await queue.getByTitle('Put the links back in the queue').click();
  await queue.getByText(`queue ${before.length}`).waitFor();
  assert.deepEqual(await stored(), before, 'undo puts every link back');
  await clearButton.click();
  // Nothing waits: next is off, and the worker says so; closed, the queue is gone from the page.
  await queue.getByText('queue 0').waitFor();
  assert.ok(await page.getByTitle('No link waits').isDisabled());
  assert.equal(await worker.evaluate(id => globalThis.goToQueued(id), tabId), false);
  // A link a content script wrote into the stored queue that is no web address: not gone to.
  await worker.evaluate(() => chrome.storage.local.set({ linkQueue: [{ url: 'chrome://settings/' }], linkQueueAt: '' }));
  assert.equal(await worker.evaluate(id => globalThis.goToQueued(id), tabId), false, 'only a web address is gone to');
  assert.equal(page.url(), `${base}/list`);
  await worker.evaluate(() => chrome.storage.local.set({ linkQueue: [] }));
  await queue.getByText('queue 0').waitFor();
  await page.getByTitle(/^Hide the queue/).click();
  await queue.waitFor({ state: 'detached' });

  console.log('PASS: the queue of links: typed, pasted and added by the worker, each once; it keeps its links and steps through them (next, previous, a link clicked, 2 / 3); it follows to the next page; reader goes to the link with the clipper\'s Reader over it, the button and queue there at once; the window has the queue on a tab with no web page.');
} finally {
  await context.close();
  server.close();
}
