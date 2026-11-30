// The on-page button on pages that change under it. A reader view made of the page (Obsidian Web
// Clipper's empties <body> and builds its own) takes the extension's element out with the rest:
// it is put back as it was (browser-guard's keepInPage). And the arrow beside the button that
// leads to the top of a long page (src/lib/pageTop.ts): shown once scrolled far down, whether the
// page scrolls or a part of it filling the screen does (a chat's messages, a reader's column).
// Run like browser-smoke.mjs, after `npm run build:test`.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { activate } from './activate.mjs';
import { launchWithExtension } from '../packages/browser-guard/testing/extensionBrowser.mjs';

const lines = Array.from({ length: 300 }, (_, at) => `<p>Line ${at}</p>`).join('');
const PAGES = {
  '/long': `<title>Long</title><body>${lines}</body>`,
  // The page stays still; its column scrolls, and a small list beside it.
  '/part': `<title>Part</title><body style="margin:0;height:100vh;overflow:hidden;display:flex">
    <div id="side" style="width:200px;height:300px;overflow:auto">${lines}</div>
    <div id="column" style="flex:1;height:100vh;overflow:auto">${lines}</div></body>`,
};
const server = createServer((request, response) => {
  response.setHeader('Content-Type', 'text/html');
  response.end(PAGES[request.url] ?? '');
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const base = `http://127.0.0.1:${server.address().port}`;

const context = await launchWithExtension('dist-test', { viewport: { width: 1280, height: 800 } });
try {
  await activate(context);
  const page = await context.newPage();
  const button = page.getByTitle('Open Gallery Collector');
  const arrow = page.getByTitle('To the top of the page');
  const host = page.locator('#gallery-collector-root');

  await page.goto(`${base}/long`);
  await button.waitFor();
  assert.equal(await arrow.count(), 0, 'no arrow at the top of a page');
  await page.mouse.wheel(0, 300);
  await page.waitForTimeout(300);
  assert.equal(await arrow.count(), 0, 'no arrow a little way down');
  await page.mouse.wheel(0, 3000);
  await arrow.waitFor();
  // Left of the button, on its row, smaller than it, and still a target to click.
  const [arrowBox, buttonBox, drawn] = [await arrow.boundingBox(), await button.boundingBox(), await arrow.locator('svg').boundingBox()];
  assert.ok(arrowBox.x + arrowBox.width <= buttonBox.x + 1, `left of the button: ${JSON.stringify([arrowBox, buttonBox])}`);
  assert.ok(Math.abs((arrowBox.y + arrowBox.height / 2) - (buttonBox.y + buttonBox.height / 2)) < 4, 'on the button\'s row');
  assert.ok(drawn.width <= 16 && drawn.height <= 14, `drawn small: ${JSON.stringify(drawn)}`);
  assert.ok(arrowBox.width >= 24 && arrowBox.height >= 24, `still a target: ${JSON.stringify(arrowBox)}`);
  await arrow.click();
  assert.equal(await page.evaluate(() => window.scrollY), 0, 'the arrow leads to the top, at once');
  await arrow.waitFor({ state: 'detached' });

  // A reader view empties the body and builds its own: the button is there again, and works.
  await page.mouse.wheel(0, 3000);
  await arrow.waitFor();
  await page.evaluate(() => {
    document.body.textContent = '';
    const reader = document.createElement('article');
    reader.innerHTML = Array.from({ length: 300 }, (_, at) => `<p>Read ${at}</p>`).join('');
    document.body.appendChild(reader);
  });
  assert.equal(await host.count(), 0, 'the page took the extension\'s element out');
  await button.waitFor();
  assert.equal(await page.evaluate(() => document.body.lastElementChild.id), 'gallery-collector-root', 'put back into the body');
  await page.mouse.wheel(0, 3000);
  await arrow.waitFor();
  await arrow.click();
  assert.equal(await page.evaluate(() => window.scrollY), 0);
  await button.click();
  await page.getByTitle('Close').first().waitFor();

  // A body replaced whole, too.
  await page.evaluate(() => { document.body = document.createElement('body'); });
  await host.waitFor({ state: 'attached' });
  assert.equal(await page.evaluate(() => document.body.childElementCount), 1);
  await page.getByTitle('Close').first().click();
  await button.waitFor();
  // Turned off, it goes and stays out: nothing watches the page any more.
  const worker = context.serviceWorkers()[0];
  await worker.evaluate(() => globalThis.deactivateSite('127.0.0.1'));
  await host.waitFor({ state: 'detached' });
  await page.evaluate(() => { document.body.textContent = ''; });
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => document.body.childElementCount), 0, 'turned off, nothing is put back');

  // A page that scrolls a part of itself: the part filling the screen counts, a small list does not.
  await activate(context);
  await page.goto(`${base}/part`);
  await button.waitFor();
  await page.mouse.move(100, 150);
  await page.mouse.wheel(0, 3000);
  await page.waitForFunction(() => document.getElementById('side').scrollTop > 600);
  await page.waitForTimeout(300);
  assert.equal(await arrow.count(), 0, 'a small list scrolled is not the page scrolled');
  await page.mouse.move(700, 400);
  await page.mouse.wheel(0, 3000);
  await arrow.waitFor();
  await arrow.click();
  assert.equal(await page.evaluate(() => document.getElementById('column').scrollTop), 0, 'the arrow leads to the top of the part that scrolls');
  assert.ok(await page.evaluate(() => document.getElementById('side').scrollTop > 600), 'the small list stays where it was');
  await arrow.waitFor({ state: 'detached' });

  console.log('PASS: the on-page button is put back when a reader view empties the page; the arrow leads to the top of a long page, or of the part of it that scrolls.');
} finally {
  await context.close();
  server.close();
}
