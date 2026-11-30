// The page theme: the panel in the page's own colors and font, as glass over it, with a rim
// drawn on a canvas that takes no click; it follows the page when the page restyles itself.
// Run like browser-smoke.mjs, after `npm run build:test`.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { activate } from './activate.mjs';
import { launchWithExtension } from '../packages/browser-guard/testing/extensionBrowser.mjs';

const server = createServer((request, response) => {
  if (request.url.endsWith('.jpg')) {
    response.setHeader('Content-Type', 'image/svg+xml');
    return void response.end('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"><rect width="640" height="480" fill="#6778cd"/></svg>');
  }
  response.setHeader('Content-Type', 'text/html');
  response.end(`<title>Dark</title><body style="margin:0;background:rgb(16,24,32);color:rgb(232,232,232);font-family:Georgia,serif">
    <p><a href="/one" style="color:rgb(255,122,0)">One</a> <a href="/two" style="color:rgb(255,122,0)">Two</a></p>
    <img src="/a.jpg" width="320" height="240"></body>`);
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const context = await launchWithExtension('dist-test', { viewport: { width: 1280, height: 900 } });
try {
  const worker = await activate(context);
  await worker.evaluate(() => chrome.storage.local.set({ theme: 'page' }));
  const page = await context.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByTitle('Open Gallery Collector').click();
  const panel = page.locator('#gallery-collector-root [data-panel]');
  await panel.waitFor();
  const look = () => panel.evaluate(element => {
    const style = getComputedStyle(element);
    const root = element.closest('[data-theme-root]');
    return { background: style.backgroundColor, color: style.color, glass: style.backdropFilter, radius: style.borderTopLeftRadius,
      ink: getComputedStyle(root).getPropertyValue('--ink').trim(), font: getComputedStyle(root).fontFamily };
  });
  const until = async (check, message) => {
    for (let tries = 0; tries < 50 && !await check(); tries++) await page.waitForTimeout(100);
    assert.ok(await check(), message);
  };
  // The page's background (as glass), text, link color and font.
  await until(async () => (await look()).background === 'rgba(16, 24, 32, 0.8)', `the page's background: ${JSON.stringify(await look())}`);
  const dark = await look();
  assert.equal(dark.color, 'rgb(232, 232, 232)');
  assert.equal(dark.ink, 'rgb(255, 122, 0)');
  assert.match(dark.glass, /blur/);
  assert.equal(dark.radius, '10px');
  assert.match(dark.font, /^Georgia/);

  // The rim: a canvas over the panel, in the ink, that takes no click.
  const rim = panel.locator('canvas[data-panel-rim]');
  const drawn = await rim.evaluate(canvas => {
    const { data } = canvas.getContext('2d').getImageData(Math.round(canvas.width / 2), 1, 1, 1);
    return { pointer: getComputedStyle(canvas).pointerEvents, pixel: [...data] };
  });
  assert.equal(drawn.pointer, 'none');
  assert.ok(drawn.pixel[3] > 0 && drawn.pixel[0] > 200 && drawn.pixel[2] < 60, `the rim is drawn in the ink: ${drawn.pixel}`);
  // The panel's controls work under it.
  await page.getByRole('button', { name: 'scan', exact: true }).click();
  await page.locator('#gallery-collector-root a[aria-label="Open media"]').first().waitFor();

  // The page turns light: the panel follows.
  await page.evaluate(() => { document.body.style.background = 'rgb(250, 250, 245)'; document.body.style.color = 'rgb(30, 30, 30)'; });
  await until(async () => (await look()).background === 'rgba(250, 250, 245, 0.8)', 'the panel follows the page');
  assert.equal((await look()).color, 'rgb(30, 30, 30)');
  // Orange on near-white is under 3:1: the ink is the link color, darkened until it reads.
  assert.notEqual((await look()).ink, 'rgb(255, 122, 0)');

  // No background has no panel to rim; another theme has neither glass nor rim.
  await worker.evaluate(() => chrome.storage.local.set({ theme: 'dark' }));
  await until(async () => (await look()).glass === 'none' && await rim.count() === 0, 'another theme: no glass, no rim');
  console.log('PASS: the page theme takes the page\'s background, text, link color and font, as glass with a canvas rim that takes no click, and follows the page.');
} finally {
  await context.close();
  server.close();
}
