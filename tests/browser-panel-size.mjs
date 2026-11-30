// ⋯ → Size draws everything of the extension's smaller or larger (src/lib/panelScale.ts): the
// panel keeps its place and follows the pointer when moved or resized, its menus open at their
// buttons, the hover preview stays in the window, and + sits on its thumbnail's corner, at
// every size. Run like browser-smoke.mjs, after `npm run build:test`.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { activate } from './activate.mjs';
import { launchWithExtension } from '../packages/browser-guard/testing/extensionBrowser.mjs';

const server = createServer((request, response) => {
  if (request.url.endsWith('.jpg')) {
    response.setHeader('Content-Type', 'image/svg+xml');
    return void response.end('<svg xmlns="http://www.w3.org/2000/svg" width="480" height="320"><rect width="480" height="320" fill="#6778cd"/></svg>');
  }
  response.setHeader('Content-Type', 'text/html');
  response.end('<title>Sizes</title><body style="margin:0"><a href="/post/one" style="position:absolute;left:100px;top:300px"><img src="/one.jpg" width="240" height="160" alt=""></a></body>');
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const VIEW = { width: 1280, height: 800 };
const context = await launchWithExtension('dist-test', { viewport: VIEW });
const near = (a, b, slack = 1.5) => Math.abs(a - b) <= slack;
try {
  const worker = await activate(context);
  const page = await context.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  const trigger = page.getByTitle('Open Gallery Collector');
  const triggerAt100 = await trigger.boundingBox();
  await trigger.click();
  const panel = page.locator('[data-panel]');
  const stored = () => worker.evaluate(async () => (await chrome.storage.local.get('panelScale')).panelScale);
  const choose = async size => {
    await page.getByRole('button', { name: '⋯' }).click();
    await page.locator('.menu label', { hasText: 'Size' }).locator('select').selectOption({ label: size });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400); // the panel's width glides
  };

  const full = await panel.boundingBox();
  assert.ok(near(full.width, 380) && near(VIEW.width - full.x - full.width, 12), `as designed at first: ${JSON.stringify(full)}`);

  for (const [label, scale] of [['60%', 0.6], ['150%', 1.5]]) {
    await choose(label);
    assert.equal(await stored(), scale, `${label} is kept`);
    const box = await panel.boundingBox();
    assert.ok(near(box.width, 380 * scale) && near(box.height, 420 * scale), `at ${label} the panel is ${scale} times its size: ${JSON.stringify(box)}`);
    assert.ok(near(VIEW.width - box.x - box.width, 12 * scale) && near(box.y, 12 * scale), `at ${label} it stays docked in the corner: ${JSON.stringify(box)}`);

    // A menu opens under its button, inside the window.
    const more = page.getByRole('button', { name: '⋯' });
    await more.click();
    const [button, menu] = [await more.boundingBox(), await page.locator('.menu').boundingBox()];
    assert.ok(near(menu.y, button.y + button.height + 6 * scale, 2) && near(menu.x + menu.width, button.x + button.width, 2),
      `at ${label} the menu hangs from its button: ${JSON.stringify({ button, menu })}`);
    assert.ok(menu.x >= 0 && menu.y + menu.height <= VIEW.height, `at ${label} the menu is in the window`);
    await page.keyboard.press('Escape');

    // + sits on the thumbnail's corner, the size of everything else.
    await page.mouse.move(5, 5);
    await page.locator('img').hover();
    const plus = await page.getByTitle('Save thumbnail and its link').boundingBox();
    assert.ok(near(plus.x, 100 + 6 * scale, 2) && near(plus.y, 300 + 6 * scale, 2) && near(plus.width, 26 * scale, 2), `at ${label} + is on its thumbnail: ${JSON.stringify(plus)}`);
    await page.mouse.move(5, 5);
  }

  // Dragged by its header, the panel follows the pointer (at 150%).
  const before = await panel.boundingBox();
  const grab = [before.x + 30, before.y + 20];
  await page.mouse.move(...grab);
  await page.mouse.down();
  await page.mouse.move(grab[0] - 300, grab[1] + 100, { steps: 5 });
  await page.mouse.up();
  const moved = await panel.boundingBox();
  assert.ok(near(moved.x, before.x - 300, 2) && near(moved.y, before.y + 100, 2), `the panel followed the pointer: ${JSON.stringify({ before, moved })}`);

  // Resized by its right edge, the edge follows the pointer.
  const edge = [moved.x + moved.width - 2, moved.y + moved.height / 2];
  await page.mouse.move(...edge);
  await page.mouse.down();
  await page.mouse.move(edge[0] + 90, edge[1], { steps: 5 });
  await page.mouse.up();
  await page.waitForTimeout(400);
  const wider = await panel.boundingBox();
  assert.ok(near(wider.width, moved.width + 90, 2) && near(wider.x, moved.x, 2), `the edge followed the pointer: ${JSON.stringify({ moved, wider })}`);

  // No wider than the window, however large.
  await choose('200%');
  await page.getByRole('button', { name: '⋯' }).click();
  await page.getByText('◨ Dock right').click();
  await worker.evaluate(() => chrome.storage.local.set({ panelWidth: 2000 }));
  await page.waitForTimeout(500);
  const widest = await panel.boundingBox();
  assert.ok(near(widest.width, VIEW.width - 2 * 12 * 2, 2), `at 200% the panel stops at the window's sides: ${JSON.stringify(widest)}`);

  // The on-page button too; and a size that was never offered is the designed one.
  await choose('60%');
  await page.getByRole('button', { name: 'Close the panel' }).click();
  const small = await trigger.boundingBox();
  assert.ok(near(small.width, triggerAt100.width * 0.6) && near(VIEW.width - small.x - small.width, (VIEW.width - triggerAt100.x - triggerAt100.width) * 0.6),
    `the on-page button at 60%: ${JSON.stringify({ triggerAt100, small })}`);
  await worker.evaluate(() => chrome.storage.local.set({ panelScale: 40 }));
  await page.waitForTimeout(300);
  assert.ok(near((await trigger.boundingBox()).width, triggerAt100.width), 'a size not offered is the designed size');
  console.log('browser-panel-size: ok');
} finally {
  await context.close();
  server.close();
}
