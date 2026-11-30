// The panel in a window of the extension's own (⋯ → Open in new window): it shows the
// active tab's page through the tab's agents, follows tabs, survives the tab's page
// loads, offers to turn the extension on for a site that is off, and goes back into the
// page. Run like browser-smoke.mjs, after `npm run build:test`.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { activate } from './activate.mjs';
import { launchWithExtension } from '../packages/browser-guard/testing/extensionBrowser.mjs';

// Picture requests, and what each told the site: the window's must tell it nothing.
const pictures = [];
const server = createServer((request, response) => {
  if (request.url.endsWith('.jpg')) {
    pictures.push({ cookie: request.headers.cookie ?? '', referer: request.headers.referer ?? '', origin: request.headers.origin ?? '' });
    response.setHeader('Set-Cookie', 'planted=1; SameSite=Lax');
    response.setHeader('Content-Type', 'image/svg+xml');
    return void response.end('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"><rect width="640" height="480" fill="#888"/></svg>');
  }
  response.setHeader('Content-Type', 'text/html');
  const photo = request.url === '/b' ? 'house' : 'cat';
  const media = request.url === '/many'
    ? Array.from({ length: 40 }, (_, at) => `<img src="/many-${at}.jpg" width="300" height="200">`).join('')
    : `<img src="/${photo}.jpg" width="300" height="200">`;
  const article = `<article><h1>Story</h1><p>${'Words of the story, enough of them to count as an article. '.repeat(30)}</p></article>`;
  response.end(`<title>Window ${request.url}</title><body>${media}${article}</body>`);
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const port = server.address().port;
const base = `http://127.0.0.1:${port}`;
const context = await launchWithExtension('dist-test', { viewport: { width: 1280, height: 800 } });
/** The extension's window, once open (a new one, not one already seen). */
const seen = new Set();
const panelWindow = async () => {
  for (let tries = 0; tries < 100; tries++) {
    const win = context.pages().find(tab => tab.url().endsWith('/panel.html') && !seen.has(tab));
    if (win) { seen.add(win); return win; }
    await new Promise(done => setTimeout(done, 100));
  }
  throw new Error('the extension\'s window did not open');
};
try {
  const worker = await activate(context);
  // A keyboard shortcut opens the window too.
  assert.ok((await worker.evaluate(() => chrome.commands.getAll())).some(command => command.name === 'open-panel-window'));
  await context.addCookies([{ name: 'session', value: 'secret', url: base, sameSite: 'Lax' }]);
  const page = await context.newPage();
  await page.goto(`${base}/a`);
  await page.getByTitle('Open Gallery Collector').click();

  // Into the extension's window. (From here, pictures asked for are the window's, until the tab loads another page.)
  await context.clearCookies({ name: 'planted' });
  pictures.length = 0;
  // A wide in-page panel must not make the small extension window use wide cards.
  await worker.evaluate(() => chrome.storage.local.set({ panelWidth: 600, savedOpen: true }));
  await page.getByRole('button', { name: '⋯' }).click();
  await page.getByRole('button', { name: /Open in new window/ }).click();
  const win = await panelWindow();
  await win.getByRole('button', { name: 'scan', exact: true }).waitFor();
  await page.waitForFunction(() => !document.getElementById('gallery-collector-root').shadowRoot.querySelector('[data-panel]'));
  assert.ok(await page.getByTitle('Open Gallery Collector').isVisible(), 'the page keeps its button');
  assert.deepEqual(await worker.evaluate(() => chrome.storage.local.get(['panelHome', 'panelOpen'])), { panelHome: 'window', panelOpen: true });

  // It scans the tab's page, through the tab's agent.
  await win.getByText(/Connecting/).waitFor({ state: 'detached' });
  await win.getByRole('button', { name: 'scan', exact: true }).click();
  const cards = win.getByLabel('Open media');
  await cards.first().waitFor();
  assert.match(await cards.first().getAttribute('href'), /\/cat\.jpg$/);
  // It names the tab it shows, and "go to tab" brings that tab and its window forward (what it asks the browser:
  // headless windows take no focus to look at).
  await win.getByText('From: Window /a').waitFor();
  await win.evaluate(() => {
    window.asked = [];
    for (const [api, name] of [[chrome.tabs, 'tabs'], [chrome.windows, 'windows']]) {
      const update = api.update.bind(api);
      api.update = (...args) => { window.asked.push([name, ...args]); return update(...args); };
    }
  });
  await win.getByRole('button', { name: 'go to tab' }).click();
  await win.waitForFunction(() => window.asked.length === 2);
  const shownTab = await worker.evaluate(async () => (await chrome.tabs.query({})).find(tab => tab.url?.endsWith('/a')));
  assert.deepEqual(await win.evaluate(() => window.asked), [['tabs', shownTab.id, { active: true }], ['windows', shownTab.windowId, { focused: true }]], 'the tab shown, in front');
  const panelWindowId = (await worker.evaluate(() => chrome.storage.session.get('panelWindowId'))).panelWindowId;
  // Headless Chromium gives every new native window the context viewport at first;
  // set the bounds the real popup is created with before checking responsive layout.
  await worker.evaluate(id => chrome.windows.update(id, { width: 320 }), panelWindowId);
  await win.waitForFunction(() => document.getElementById('panel-window-root').shadowRoot.querySelector('[aria-label="Open media"]').getBoundingClientRect().width === 60);
  assert.ok(await win.getByRole('button', { name: 'scan', exact: true }).isVisible(), 'header controls stay visible in a narrow window');
  await worker.evaluate(id => chrome.windows.update(id, { width: 240 }), panelWindowId);
  // Headless Chromium clamps native popup windows to 320 px; the real UI itself
  // permits 200 px and must remain usable at the browser's test-time minimum.
  assert.ok(await worker.evaluate(id => chrome.windows.get(id).then(window => window.width <= 320), panelWindowId));
  assert.ok(await win.getByRole('button', { name: '⋯' }).isVisible(), 'header controls wrap in a very narrow window');
  await worker.evaluate(id => chrome.windows.update(id, { width: 700 }), panelWindowId);
  await win.waitForFunction(() => document.getElementById('panel-window-root').shadowRoot.querySelector('[aria-label="Open media"]').getBoundingClientRect().width === 80);
  await worker.evaluate(id => chrome.windows.update(id, { width: 320 }), panelWindowId);
  await win.waitForFunction(() => document.getElementById('panel-window-root').shadowRoot.querySelector('[aria-label="Open media"]').getBoundingClientRect().width === 60);
  // Its preview is asked for without cookies, Referer or Origin, and sets no cookie.
  await win.waitForFunction(() => document.getElementById('panel-window-root').shadowRoot.querySelector('[aria-label="Open media"] img')?.naturalWidth > 0);
  assert.ok(pictures.length > 0, 'the preview was loaded');
  assert.deepEqual(pictures.filter(sent => sent.cookie || sent.origin || sent.referer), [], 'no cookie, Referer or Origin');
  assert.deepEqual((await context.cookies()).filter(cookie => cookie.name === 'planted'), [], 'no cookie set');
  assert.match(await win.title(), /127\.0\.0\.1/);

  // Page actions run in the tab, asked from the window: a download, and a copy.
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base });
  const saved = page.waitForEvent('download');
  await win.getByRole('button', { name: 'html', exact: true }).click();
  await win.getByRole('button', { name: 'Save page (.html)', exact: true }).click();
  assert.match(await (await saved).suggestedFilename(), /\.html$/);
  await win.getByText(/^Saved .*files embedded$/).waitFor();
  await win.getByRole('button', { name: 'html', exact: true }).click();
  await win.getByRole('button', { name: 'Copy article (.html)', exact: true }).click();
  // Headless, every page counts as focused, so the page copies it itself; in a browser it
  // isn't while the window is, and hands the article to the window to copy
  // ("Article copied in the extension's window"), which headless Chromium can't stage.
  await win.getByText(/^Article copied/).waitFor();
  // The browser's clipboard, read back from the page.
  await page.bringToFront();
  assert.match(await page.evaluate(() => navigator.clipboard.readText()), /<h1>Story<\/h1>/);

  // Ctrl+Space on the page saves the newest batch, which the window works out.
  await page.bringToFront();
  await page.mouse.click(600, 600);
  await page.keyboard.press('Control+Space');
  await win.getByRole('button', { name: /^saved 1/ }).waitFor({ timeout: 5000 });

  // The tab's page loads another: the window follows it and still scans.
  await page.goto(`${base}/b`);
  await win.getByRole('button', { name: 'this page', exact: true }).click();
  await win.getByText(/Connecting/).waitFor({ state: 'detached' });
  await win.getByRole('button', { name: 'scan', exact: true }).click();
  await win.waitForFunction(() => [...document.getElementById('panel-window-root').shadowRoot.querySelectorAll('[data-panel] [aria-label="Open media"]')]
    .map(link => link.href.split('/').pop()).join() === 'house.jpg');
  await win.getByRole('button', { name: 'this page', exact: true }).click();

  // A tab on a site that is off: the window says so, and turns it on.
  const other = await context.newPage();
  await other.goto(`http://localhost:${port}/a`);
  await other.bringToFront();
  await win.getByText('Not on for localhost.').waitFor();
  assert.ok(!await other.evaluate(() => !!document.getElementById('gallery-collector-root')), 'nothing of the extension on a site that is off');
  await win.getByRole('button', { name: 'turn on', exact: true }).click();
  await win.getByText(/Not on for|Connecting/).waitFor({ state: 'detached', timeout: 10000 });
  assert.deepEqual((await worker.evaluate(() => chrome.storage.local.get('activeSites'))).activeSites, ['127.0.0.1', 'localhost']);
  // A tab whose page doesn't answer though its site is on (here, opened while it was off,
  // then marked on without putting the extension in; an extension reload does the same):
  // the window offers to reconnect, which puts it in.
  const silent = await context.newPage();
  await silent.goto(`http://localhost:${port}/b`);
  await worker.evaluate(() => globalThis.deactivateSite('localhost'));
  await silent.reload();
  await worker.evaluate(() => chrome.storage.local.set({ activeSites: ['127.0.0.1', 'localhost'] }));
  await silent.bringToFront();
  await win.getByRole('button', { name: 'reconnect', exact: true }).click({ timeout: 10000 });
  await win.getByText(/isn't answering|Connecting/).waitFor({ state: 'detached', timeout: 10000 });
  assert.ok(await silent.evaluate(() => !!document.getElementById('gallery-collector-root')), 'the extension is in the page again');
  await silent.close();
  await page.bringToFront();

  // Back into the page: the window closes and the panel is in the page again.
  await win.getByRole('button', { name: '⋯' }).click();
  const closed = win.waitForEvent('close');
  await win.getByRole('button', { name: /Back into the page/ }).click();
  await closed;
  await page.waitForFunction(() => !!document.getElementById('gallery-collector-root').shadowRoot.querySelector('[data-panel]'));

  // In the window again, closing it closes the panel; the page's button opens the window again.
  await page.getByRole('button', { name: '⋯' }).click();
  await page.getByRole('button', { name: /Open in new window/ }).click();
  const second = await panelWindow();
  await second.getByRole('button', { name: 'scan', exact: true }).waitFor();
  await second.close();
  await page.waitForFunction(() => !document.getElementById('gallery-collector-root').shadowRoot.querySelector('[data-panel]'));
  for (let tries = 0; (await worker.evaluate(() => chrome.storage.local.get('panelOpen'))).panelOpen && tries < 50; tries++) await page.waitForTimeout(100);
  assert.equal((await worker.evaluate(() => chrome.storage.local.get('panelOpen'))).panelOpen, false, 'closing the window closes the panel');
  await page.getByTitle('Open Gallery Collector').click();
  await (await panelWindow()).getByRole('button', { name: 'scan', exact: true }).waitFor();
  await (await panelWindow().catch(() => null))?.close();

  // Where nothing says otherwise the panel lives in the window: turning a site on opens it.
  for (const tab of context.pages().filter(tab => tab.url().endsWith('/panel.html'))) await tab.close();
  await worker.evaluate(async () => {
    await chrome.storage.local.remove('panelHome');
    await globalThis.deactivateSite('localhost');
    await globalThis.activateSite('localhost');
  });
  const defaultWindow = await panelWindow();
  await defaultWindow.getByRole('button', { name: 'scan', exact: true }).waitFor();

  // A freshly mounted, overflowing list starts at its newest end but releases that
  // pin on the first upward scroll, even before its initial scroll event is delivered.
  await worker.evaluate(() => chrome.storage.local.set({ galleryGroupNumbered: false }));
  await page.goto(`${base}/many`);
  await defaultWindow.getByText(/Connecting/).waitFor({ state: 'detached' });
  await defaultWindow.getByRole('button', { name: 'scan', exact: true }).click();
  await defaultWindow.waitForFunction(() => document.getElementById('panel-window-root').shadowRoot.querySelectorAll('[data-panel] [aria-label="Open media"]').length > 30);
  const lastCard = defaultWindow.locator('[data-panel] [aria-label="Open media"]').last();
  const scroll = await lastCard.evaluate(link => {
    const list = link.closest('div[style*="overflow-y: auto"]');
    return { top: list.scrollTop, height: list.scrollHeight, view: list.clientHeight };
  });
  assert.ok(scroll.height > scroll.view, 'the media list overflows');
  await lastCard.hover();
  await defaultWindow.mouse.wheel(0, -10000);
  await defaultWindow.waitForTimeout(800);
  assert.equal(await lastCard.evaluate(link => link.closest('div[style*="overflow-y: auto"]').scrollTop), 0,
    'the media list stays at the top after the user scrolls there');
  console.log('PASS: the panel in the extension\'s window (the default): narrow until resized, scrolls to the top, scans the tab, previews without cookies or Referer, page actions (download, copy), Ctrl+Space, follows page loads and tabs, turns a site on, reconnects a silent page, back into the page, close and reopen.');
} finally {
  await context.close();
  server.close();
}
