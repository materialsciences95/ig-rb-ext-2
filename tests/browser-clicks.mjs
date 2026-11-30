// The extension takes no click meant for the page: outside what it shows (the panel,
// its flyouts, its buttons and menus), every point of the page is the page's, in
// every layout. Run like browser-smoke.mjs, after `npm run build:test`.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { activate } from './activate.mjs';
import { launchWithExtension } from '../packages/browser-guard/testing/extensionBrowser.mjs';
import { clicksTaken } from '../packages/browser-guard/testing/pageProbes.mjs';

const server = createServer((request, response) => {
  if (request.url.endsWith('.jpg')) {
    response.setHeader('Content-Type', 'image/svg+xml');
    return void response.end('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"><rect width="640" height="480" fill="#888"/></svg>');
  }
  response.setHeader('Content-Type', 'text/html');
  response.end(`<title>Clicks</title><body style="margin:0">${Array.from({ length: 8 }, (_, n) => `<img src="/photo${n}a.jpg" width="300" height="200">`).join('')}</body>`);
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const context = await launchWithExtension('dist-test', { viewport: { width: 1280, height: 800 } });
try {
  const worker = await activate(context);
  const page = await context.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/`);

  /** Points of the page (a 6px grid) the extension would take a click from, though nothing of it is shown there. */
  const taken = () => page.evaluate(clicksTaken, '#gallery-collector-root');

  assert.equal(await taken(), 0, 'the panel closed');
  const trigger = page.getByTitle('Open Gallery Collector');
  await trigger.hover();
  const quick = page.getByRole('button', { name: 'save page', exact: true });
  await quick.waitFor();
  assert.equal(await taken(), 0, 'the quick actions shown');
  // The pointer crosses the gap from the button to them, and they are still there.
  await quick.hover();
  await page.waitForTimeout(600);
  assert.ok(await quick.isVisible(), 'the quick actions can be reached');

  await trigger.click();
  await page.getByRole('button', { name: 'scan', exact: true }).click();
  for (const name of [/^saved/, /^logs/, /^options$/]) await page.getByRole('button', { name }).click();
  for (const dock of ['right', 'left', 'bottom', 'float']) {
    await worker.evaluate(dock => chrome.storage.local.set({ panelDock: dock }), dock);
    await page.waitForTimeout(500);
    assert.equal(await taken(), 0, `three flyouts, docked ${dock}`);
  }
  // Ctrl held sees through what the extension shows: clicks go to the page under it. Let
  // go, it still does until a click went through or the pointer left it. A Ctrl the page
  // makes up, or a shortcut, does nothing.
  await worker.evaluate(() => chrome.storage.local.set({ panelDock: 'right' }));
  await page.waitForTimeout(400);
  const box = await page.getByRole('button', { name: 'scan', exact: true }).boundingBox();
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  const clickGoesTo = async () => {
    await page.evaluate(() => addEventListener('click', event => { window.__clicked = event.target.id === 'gallery-collector-root' ? 'extension' : 'page'; }, { capture: true, once: true }));
    await page.mouse.click(x, y);
    return page.evaluate(() => window.__clicked);
  };
  const faded = () => page.evaluate(() => getComputedStyle(document.getElementById('gallery-collector-root').shadowRoot.getElementById('app')).opacity !== '1');
  assert.equal(await clickGoesTo(), 'extension', 'the panel takes its own clicks');
  await page.evaluate(() => dispatchEvent(new KeyboardEvent('keydown', { key: 'Control', ctrlKey: true })));
  await page.waitForTimeout(400);
  assert.equal(await clickGoesTo(), 'extension', 'a Ctrl the page made up');
  await page.keyboard.press('Control+KeyC');
  assert.equal(await clickGoesTo(), 'extension', 'Ctrl+C');
  await page.keyboard.down('Control');
  await page.waitForTimeout(400);
  assert.ok(await faded(), 'faded while Ctrl is held');
  assert.equal(await clickGoesTo(), 'page', 'Ctrl held');
  await page.keyboard.up('Control');
  assert.equal(await clickGoesTo(), 'page', 'Ctrl let go over the panel');
  assert.equal(await clickGoesTo(), 'extension', 'after a click went through');
  await page.keyboard.down('Control');
  await page.waitForTimeout(400);
  await page.keyboard.up('Control');
  await page.mouse.move(10, 10);
  await page.mouse.move(x, y);
  assert.ok(!await faded(), 'shown again');
  assert.equal(await clickGoesTo(), 'extension', 'after the pointer left the panel');

  // No background (⋯): the panel's surfaces go and its text floats on the theme's accent. It is a
  // setting (kept on reload), its clicks are the panel's as before, and Ctrl still sees through it.
  await page.getByRole('button', { name: '⋯', exact: true }).click();
  await page.getByRole('button', { name: /No background$/ }).click();
  const look = () => page.evaluate(() => {
    const root = document.getElementById('gallery-collector-root').shadowRoot;
    const themeRoot = root.querySelector('[data-theme-root]');
    const accent = themeRoot.appendChild(Object.assign(document.createElement('i'), { style: 'background: var(--ink); color: var(--on-ink)' }));
    const want = [getComputedStyle(accent).backgroundColor, getComputedStyle(accent).color];
    accent.remove();
    const scan = getComputedStyle([...root.querySelectorAll('button')].find(button => button.textContent === 'scan'));
    const panel = getComputedStyle(root.querySelector('[data-panel]'));
    const savedToggle = getComputedStyle(root.querySelector('[data-saved-toggle] > button'));
    return { clear: themeRoot.hasAttribute('data-clear'), panel: [panel.backgroundColor, panel.boxShadow], scan: [scan.backgroundColor, scan.color],
      saved: [savedToggle.backgroundColor, savedToggle.color], want };
  });
  // An open menu's elements have a white outline.
  await page.getByRole('button', { name: '⋯', exact: true }).click();
  assert.match(await page.evaluate(() => getComputedStyle(document.getElementById('gallery-collector-root').shadowRoot.querySelector('.menu .menu__label')).boxShadow), /rgb\(255, 255, 255\)/, 'a menu item is outlined in white');
  await page.getByRole('button', { name: '⋯', exact: true }).click();
  let shown = await look();
  assert.ok(shown.clear, 'on');
  assert.deepEqual(shown.panel, ['rgba(0, 0, 0, 0)', 'none'], 'the panel has no surface or frame');
  assert.deepEqual(shown.scan, shown.want, 'its words float on the theme\'s accent');
  // The saved button stands out: its own color, the accent for its words.
  assert.notEqual(shown.saved[0], shown.want[0], 'the saved button has its own color');
  assert.equal(shown.saved[1], shown.want[0], 'its words in the accent');
  assert.equal(await clickGoesTo(), 'extension', 'a word takes its click');
  // Its empty parts are the page's (the panel's body between its words), and a visible handle moves it.
  const empty = await page.evaluate(() => {
    const root = document.getElementById('gallery-collector-root');
    const panel = root.shadowRoot.querySelector('[data-panel]').getBoundingClientRect();
    for (let y = panel.top + panel.height - 20; y > panel.top + 40; y -= 6) for (let x = panel.left + 20; x < panel.right - 20; x += 6) {
      if (document.elementFromPoint(x, y) !== root) return [x, y];
    }
    return null;
  });
  assert.ok(empty, 'the panel has an empty part the page gets');
  const handle = await page.evaluate(() => {
    const box = document.getElementById('gallery-collector-root').shadowRoot.querySelector('[data-drag-handle]')?.getBoundingClientRect();
    return box && [box.x + box.width / 2, box.y + box.height / 2];
  });
  assert.ok(handle, 'a drag handle is shown at the top');
  assert.equal(await page.evaluate(([x, y]) => document.elementFromPoint(x, y) === document.getElementById('gallery-collector-root'), handle), true, 'and takes the click');
  const before = await worker.evaluate(() => chrome.storage.local.get('panelDock'));
  await page.mouse.move(...handle);
  await page.mouse.down();
  await page.mouse.move(handle[0] - 200, handle[1] + 150, { steps: 5 });
  await page.mouse.up();
  await page.waitForTimeout(400);
  assert.equal((await worker.evaluate(() => chrome.storage.local.get('panelDock'))).panelDock, 'float', `dragging the handle moves the panel (was ${before.panelDock})`);
  await worker.evaluate(() => chrome.storage.local.set({ panelDock: 'right' }));
  await page.waitForTimeout(400);
  await page.keyboard.down('Control');
  await page.waitForTimeout(400);
  assert.ok(await faded(), 'Ctrl held fades it');
  assert.equal(await clickGoesTo(), 'page', 'and clicks go through');
  await page.keyboard.up('Control');
  await page.mouse.move(10, 10);
  await page.reload();
  await page.getByRole('button', { name: 'scan', exact: true }).waitFor();
  shown = await look();
  assert.ok(shown.clear && shown.scan[0] === shown.want[0], 'kept on reload');
  // From the work branch: one visible grip and no invisible edge in every dock; the wheel
  // scrolls a list over its items; the grip resizes.
  for (const dock of ['right', 'left', 'bottom', 'float']) {
    await worker.evaluate(dock => chrome.storage.local.set({ panelDock: dock }), dock);
    await page.waitForTimeout(400);
    assert.equal(await page.locator('[data-resize-grip]').count(), 1, `one visible resize grip docked ${dock}`);
    assert.equal(await page.locator('[data-panel] > div').evaluateAll(elements => elements.filter(element => getComputedStyle(element).cursor.endsWith('resize') && !element.hasAttribute('data-resize-grip')).length), 0, `no invisible resize edges docked ${dock}`);
  }
  await worker.evaluate(() => chrome.storage.local.set({ panelDock: 'right' }));
  await page.waitForTimeout(400);
  const wheelTarget = await page.evaluate(() => {
    const root = document.getElementById('gallery-collector-root').shadowRoot;
    for (const list of root.querySelectorAll('[data-panel] *')) {
      if (!['auto', 'scroll'].includes(getComputedStyle(list).overflowY) || list.scrollHeight <= list.clientHeight + 100) continue;
      list.scrollTop = 0;
      const box = list.getBoundingClientRect();
      for (let y = Math.max(0, box.top) + 10; y < Math.min(innerHeight, box.bottom) - 10; y += 10)
        for (let x = box.left + 10; x < box.right - 10; x += 10) {
          const hit = root.elementFromPoint(x, y);
          if (hit && list.contains(hit) && getComputedStyle(hit).pointerEvents === 'auto') {
            list.setAttribute('data-wheel-test', '');
            return { x, y };
          }
        }
    }
  });
  assert.ok(wheelTarget, 'a visible item in a scrollable list');
  await page.mouse.move(wheelTarget.x, wheelTarget.y);
  await page.mouse.wheel(0, 200);
  await page.waitForFunction(() => document.getElementById('gallery-collector-root').shadowRoot.querySelector('[data-wheel-test]').scrollTop > 0);
  // A wheel over a gap in the list (the page's, for clicks) scrolls the list too, not the page.
  const gapInList = await page.evaluate(() => {
    const host = document.getElementById('gallery-collector-root');
    const list = host.shadowRoot.querySelector('[data-wheel-test]');
    list.scrollTop = 0;
    const box = list.getBoundingClientRect();
    for (let y = Math.max(0, box.top) + 10; y < Math.min(innerHeight, box.bottom) - 10; y += 6)
      for (let x = box.left + 10; x < box.right - 10; x += 6) if (document.elementFromPoint(x, y) !== host) return { x, y };
  });
  assert.ok(gapInList, 'the list has a gap the page gets');
  const pageScroll = await page.evaluate(() => scrollY);
  await page.mouse.move(gapInList.x, gapInList.y);
  await page.mouse.wheel(0, 200);
  await page.waitForFunction(() => document.getElementById('gallery-collector-root').shadowRoot.querySelector('[data-wheel-test]').scrollTop > 0);
  assert.equal(await page.evaluate(() => scrollY), pageScroll, 'the page did not scroll');
  const panelBox = page.locator('[data-panel]');
  const beforeResize = await panelBox.boundingBox();
  const resize = await page.getByTitle('Resize panel', { exact: true }).boundingBox();
  await page.mouse.move(resize.x + resize.width / 2, resize.y + resize.height / 2);
  await page.mouse.down();
  await page.mouse.move(resize.x + resize.width / 2 + 30, resize.y + resize.height / 2 - 30, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(400);
  assert.ok((await panelBox.boundingBox()).width < beforeResize.width - 20, 'the visible grip resizes the panel');
  await worker.evaluate(() => chrome.storage.local.set({ panelClear: false }));
  await page.waitForFunction(() => !document.getElementById('gallery-collector-root').shadowRoot.querySelector('[data-clear]'));

  // A card's picture (a group's too) opens its media in a new tab.
  const opened = context.waitForEvent('page');
  await page.getByLabel('Open media').first().click();
  await (await opened).waitForURL(/\/photo\d+a\.jpg$/, { timeout: 5000 }); // a card opens its media in a new tab (which exists before it navigates)
  await worker.evaluate(() => chrome.storage.local.set({ panelDock: 'right', panelMinimized: true }));
  await page.waitForTimeout(400);
  assert.equal(await taken(), 0, 'minimized');

  // A link clicked through the panel with Ctrl held opens as a plain click does, in this tab;
  // off the panel, Ctrl+click is the browser's own (a new tab).
  await worker.evaluate(() => chrome.storage.local.set({ panelMinimized: false }));
  await page.waitForTimeout(400);
  const scan = await page.getByRole('button', { name: 'scan', exact: true }).boundingBox();
  const linkAt = (left, top, path) => page.evaluate(([left, top, path]) => {
    const link = Object.assign(document.createElement('a'), { href: path, textContent: path });
    link.style.cssText = `position:fixed;left:${left - 20}px;top:${top - 20}px;width:40px;height:40px;display:block;background:#f0f;z-index:1`;
    document.body.append(link);
  }, [left, top, path]);
  await linkAt(scan.x + scan.width / 2, scan.y + scan.height / 2, '/under-panel');
  // To another site: a new tab of this one would take the extension from this tab (src/lib/siteTab.ts; a real browser opens it in the background, a test's is in front).
  await linkAt(100, 400, `http://localhost:${server.address().port}/off-panel`);
  let newTabs = 0;
  context.on('page', () => newTabs++);
  await page.keyboard.down('Control');
  await page.waitForTimeout(400);
  await page.mouse.click(100, 400);
  await page.waitForTimeout(800);
  assert.equal(newTabs, 1, 'Ctrl+click off the panel opens a new tab');
  await Promise.all([page.waitForURL(/\/under-panel$/), page.mouse.click(scan.x + scan.width / 2, scan.y + scan.height / 2)]);
  await page.keyboard.up('Control');
  await page.waitForTimeout(500);
  assert.equal(newTabs, 1, 'Ctrl+click through the panel opened no new tab');

  // On a Mac, Control+click is a right click (the menu, no click): through the panel, held, it is a plain click.
  // The browser here is told it runs on a Mac, and the right click is made as the Mac makes it of Control+click.
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setUserAgentOverride', { userAgent: await page.evaluate(() => navigator.userAgent), platform: 'MacIntel' });
  await page.reload();
  const again = await page.getByRole('button', { name: 'scan', exact: true }).boundingBox();
  await linkAt(again.x + again.width / 2, again.y + again.height / 2, '/under-panel-mac');
  await page.mouse.move(again.x + again.width / 2, again.y + again.height / 2);
  await page.keyboard.down('Control');
  await page.waitForTimeout(400);
  await Promise.all([page.waitForURL(/\/under-panel-mac$/), page.mouse.click(again.x + again.width / 2, again.y + again.height / 2, { button: 'right' })]);
  await page.keyboard.up('Control');
  assert.equal(newTabs, 1, 'no new tab');
  console.log('PASS: no click taken from the page outside what the extension shows, in every layout; with no background its words float on the theme\'s accent, a setting; Ctrl held sees through it, and a link clicked through it opens in the tab (a Mac\'s Control+click too); cards open their media in a new tab.');
} finally {
  await context.close();
  server.close();
}
