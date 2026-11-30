// The saved list's header moves the panel it sits beside, and offers yt-dlp on this
// page, above the list's tabs (saved, imported, re-dl); its toggle points to it while it is open. Run like browser-smoke.mjs, after `npm run build:test`.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { activate } from './activate.mjs';
import { launchWithExtension } from '../packages/browser-guard/testing/extensionBrowser.mjs';

const server = createServer((request, response) => {
  response.setHeader('Content-Type', 'text/html');
  response.end('<title>Saved</title><body style="margin:0"><p>A page</p></body>');
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const context = await launchWithExtension('dist-test', { viewport: { width: 1280, height: 800 } });
try {
  await activate(context);
  const page = await context.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByTitle('Open Gallery Collector').click();
  const arrow = () => page.evaluate(() => {
    const root = document.getElementById('gallery-collector-root').shadowRoot;
    return root.querySelector('[data-flyout-arrow]')?.textContent.trim() ?? null;
  });
  // Which way the saved list sits from the panel: the arrow on its toggle must point there.
  const flyoutSide = () => page.evaluate(() => {
    const root = document.getElementById('gallery-collector-root').shadowRoot;
    const panel = root.querySelector('[data-panel]').getBoundingClientRect();
    const flyout = root.querySelector('section.box').getBoundingClientRect();
    return flyout.x < panel.x ? '←' : '→';
  });
  assert.equal(await arrow(), null, 'no arrow while the saved list is closed');
  await page.getByRole('button', { name: /^saved/ }).click();

  const ytDlp = page.getByRole('button', { name: 'yt-dlp this page' });
  await ytDlp.waitFor();
  const tabs = await page.getByRole('tablist', { name: 'Saved lists' }).getByRole('tab').allTextContents();
  assert.deepEqual(tabs, ['saved 0', 'imported 0', 're-dl 0']);
  assert.equal(await arrow(), '←', 'docked right, the saved toggle points left, to its list');
  assert.equal(await flyoutSide(), '←');
  const replace = page.getByRole('tab', { name: 're-dl 0' });
  assert.ok((await ytDlp.boundingBox()).y < (await replace.boundingBox()).y, 'yt-dlp this page is in the header, above the tabs');

  const panel = () => page.evaluate(() => {
    const box = document.getElementById('gallery-collector-root').shadowRoot.querySelector('[data-panel]').getBoundingClientRect();
    return { x: box.x, y: box.y };
  });
  const before = await panel();
  const saved = await page.getByText(/^Saved \(/).first().boundingBox();
  const header = await page.locator('section.box > div').first().boundingBox();
  // Grab the saved list's header on empty space, left of its buttons.
  const [x, y] = [header.x + 20, header.y + header.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 200, y + 100, { steps: 5 });
  await page.mouse.up();
  const after = await panel();
  assert.ok(Math.abs(after.x - (before.x - 200)) <= 2 && Math.abs(after.y - (before.y + 100)) <= 2,
    `the panel followed the saved header: ${JSON.stringify({ before, after, saved })}`);

  // Docked left, the list moves to the panel's right, and the arrow turns with it; closed, it goes.
  await page.getByRole('button', { name: '⋯' }).click();
  await page.getByText('◧ Dock left').click();
  await page.waitForFunction(() => document.getElementById('gallery-collector-root').shadowRoot.querySelector('[data-flyout-arrow]')?.textContent.includes('→'));
  assert.equal(await flyoutSide(), '→');
  await page.getByRole('button', { name: /^saved/ }).click();
  assert.equal(await arrow(), null, 'the arrow goes when the saved list closes');
  console.log('PASS: the saved list offers yt-dlp on this page above its tabs, its header moves the panel, and its toggle points to it while open.');
} finally {
  await context.close();
  server.close();
}
