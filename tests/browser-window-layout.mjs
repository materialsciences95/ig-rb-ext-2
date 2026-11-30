// The extension's window keeps its header in view however long the detected list,
// with the saved list beside the panel (or below it in a narrow window). Run like
// browser-smoke.mjs, after `npm run build:test`.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { activate } from './activate.mjs';
import { launchWithExtension } from '../packages/browser-guard/testing/extensionBrowser.mjs';

const server = createServer((request, response) => {
  if (request.url.endsWith('.jpg')) {
    response.setHeader('Content-Type', 'image/svg+xml');
    return void response.end('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><rect width="300" height="200" fill="#888"/></svg>');
  }
  response.setHeader('Content-Type', 'text/html');
  // Sixty pictures: a list far taller than the window.
  response.end(`<title>Long</title><body>${Array.from({ length: 60 }, (_, n) => `<img src="/p${n * 7 + 3}q.jpg" width="300" height="200">`).join('')}</body>`);
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const context = await launchWithExtension('dist-test');
try {
  const worker = await activate(context, '127.0.0.1', { home: 'window' });
  const page = await context.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByTitle('Open Gallery Collector').click();
  let win;
  for (let tries = 0; tries < 50 && !win; tries++) {
    win = context.pages().find(tab => tab.url().endsWith('/panel.html'));
    await page.waitForTimeout(100);
  }
  await page.bringToFront();
  await win.getByText(/Connecting/).waitFor({ state: 'detached' });
  await win.getByRole('button', { name: 'scan', exact: true }).click();
  await win.getByLabel('Open media').nth(40).waitFor({ state: 'attached' });
  const boxes = () => win.evaluate(() => {
    const root = document.getElementById('panel-window-root').shadowRoot;
    const box = element => { const { top, bottom, left, right } = element.getBoundingClientRect(); return { top, bottom, left, right }; };
    return { scan: box([...root.querySelectorAll('button')].find(button => button.textContent === 'scan')), panel: box(root.querySelector('[data-panel]')),
      saved: root.querySelector('.flyouts section') && box(root.querySelector('.flyouts section')), height: innerHeight };
  });
  await win.getByRole('button', { name: /^saved/ }).click();
  // The popup itself is resized (its width decides side by side, not the viewport's).
  const { panelWindowId } = await worker.evaluate(() => chrome.storage.session.get('panelWindowId'));
  for (const [width, beside] of [[900, true], [450, false]]) {
    await worker.evaluate(([id, width]) => chrome.windows.update(id, { width, height: 600 }), [panelWindowId, width]);
    await win.waitForTimeout(600);
    const { scan, panel, saved, height } = await boxes();
    assert.ok(scan.top >= 0 && scan.bottom <= height, `the header in view at ${width}px: ${JSON.stringify(scan)}`);
    assert.ok(panel.bottom <= height + 1, `the panel within the window at ${width}px`);
    assert.ok(beside ? saved.left >= panel.right : saved.top >= panel.bottom, `saved ${beside ? 'beside' : 'below'} the panel at ${width}px: ${JSON.stringify({ panel, saved })}`);
  }
  console.log('PASS: the extension\'s window keeps its header in view with a long list, saved beside the panel (below when narrow).');
} finally {
  await context.close();
  server.close();
}
