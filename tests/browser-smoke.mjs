import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { activate } from './activate.mjs';
import { launchWithExtension } from '../packages/browser-guard/testing/extensionBrowser.mjs';
const profile = process.env.SMOKE_PROFILE || await mkdtemp(join(tmpdir(), 'media-library-browser-'));
const server = createServer((request, response) => {
  if (request.url?.endsWith('.jpg')) {
    response.setHeader('Content-Type', 'image/svg+xml');
    response.end('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"><rect width="640" height="480" fill="#6778cd"/><circle cx="320" cy="240" r="130" fill="#f7bd70"/></svg>');
  } else {
    response.setHeader('Content-Type', 'text/html');
    response.end(`<html><head><title>Collector test</title></head><body><h1>Media test page</h1><img src="/media-${request.url?.includes('second') ? 'b' : 'a'}.jpg" width="640" height="480"></body></html>`);
  }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
let context;
const launch = () => launchWithExtension('dist-test', { profile, viewport: { width: 1280, height: 900 } });
try {
  context = await launch();
  await activate(context); // turned on for the session: again after a restart
  // The second tab is another site's, under the server's other name: one tab of a site holds the extension at a time (browser-site-tab.mjs).
  await activate(context, 'localhost');
  const errors = [];
  context.on('page', page => page.on('pageerror', error => errors.push(error.message)));
  const first = await context.newPage();
  const second = await context.newPage();
  await first.goto(`${base}/first`);
  await second.goto(`${base.replace('127.0.0.1', 'localhost')}/second`);
  // The panel's open state is shared: opening it in one tab opens it in every tab.
  await first.getByTitle('Open Gallery Collector').click();
  await second.getByRole('button', { name: 'scan', exact: true }).waitFor();
  await Promise.all([first.getByRole('button', { name: 'scan', exact: true }).click(), second.getByRole('button', { name: 'scan', exact: true }).click()]);
  await first.getByRole('button', { name: 'Add to Saved', exact: true }).nth(1).waitFor();
  await first.getByText('640 × 480', { exact: false }).first().waitFor();
  await first.getByRole('button', { name: 'Add to Saved', exact: true }).first().click();
  await second.getByRole('button', { name: 'saved 1', exact: true }).waitFor();
  await second.getByRole('button', { name: 'Add to Saved', exact: true }).click();
  await first.getByRole('button', { name: 'saved 2', exact: true }).waitFor();
  await first.locator('a[aria-label="Open media"][href*="127.0.0.1"]').first().hover(); // this site's: the other's shows no preview here
  await first.getByRole('tooltip').waitFor();
  const box = await first.getByRole('tooltip').boundingBox();
  assert.ok(box.width >= 300 && box.x >= 0 && box.x + box.width <= 1280);
  await first.screenshot({ path: join(tmpdir(), 'media-library-hover.png') });
  await first.keyboard.press('Escape');
  await first.getByRole('tooltip').waitFor({ state: 'hidden' });
  // The preview is the thumbnail's only, after the pointer rests on it, and never over its card
  // (deep review 4.101.0, D4): a card's buttons focused, or the pointer passing over, open none.
  const thumb = first.locator('a[aria-label="Open media"][href*="127.0.0.1"]').first();
  const card = first.locator('#gallery-collector-root .card').filter({ has: thumb });
  await card.getByRole('button').first().focus();
  await first.waitForTimeout(500);
  assert.equal(await first.getByRole('tooltip').count(), 0, 'a card\'s button focused opens no preview');
  await thumb.hover();
  await first.mouse.move(5, 5);
  await first.waitForTimeout(500);
  assert.equal(await first.getByRole('tooltip').count(), 0, 'the pointer passing over a thumbnail opens no preview');
  await thumb.focus();
  await first.getByRole('tooltip').waitFor();
  await thumb.evaluate(link => link.blur());
  await first.getByRole('tooltip').waitFor({ state: 'hidden' });
  await first.setViewportSize({ width: 420, height: 800 });
  await first.waitForTimeout(400);
  await thumb.hover();
  await first.waitForTimeout(600);
  if (await first.getByRole('tooltip').count()) {
    const [over, under] = [await first.getByRole('tooltip').boundingBox(), await card.boundingBox()];
    assert.ok(over.y >= under.y + under.height || over.y + over.height <= under.y || over.x >= under.x + under.width || over.x + over.width <= under.x,
      `in a narrow window the preview ${JSON.stringify(over)} covers its card ${JSON.stringify(under)}`);
  }
  await first.mouse.move(5, 5);
  await first.setViewportSize({ width: 1280, height: 900 });
  await first.getByTitle('Detected media: export, clear').click();
  await first.getByRole('button', { name: 'Clear detected', exact: true }).click();
  await second.getByText('No media found. Scan a page to collect items.').waitFor();
  await second.getByRole('button', { name: 'saved 2', exact: true }).click();
  await second.getByRole('button', { name: 'Remove from Saved', exact: true }).nth(1).waitFor();
  // The saved list's menu clears it, after asking; declined, nothing is removed.
  second.once('dialog', dialog => void dialog.dismiss());
  await second.getByTitle('Saved media: export, import, clear').click();
  await second.getByRole('button', { name: 'Everything (2)', exact: true }).click();
  await second.getByRole('button', { name: 'saved 2', exact: true }).waitFor();
  const downloadEvent = second.waitForEvent('download');
  await second.getByTitle('Saved media: export, import, clear').click();
  await second.getByRole('button', { name: 'Details (.json)', exact: true }).click();
  const download = await downloadEvent;
  const exported = JSON.parse(await readFile(await download.path(), 'utf8'));
  assert.equal(exported.length, 2);
  assert.equal(exported[0].width, 640);
  assert.equal(exported[0].height, 480);
  // The open panel and the open saved list are settings, so both come back after a reload and a restart.
  await second.reload();
  await second.getByRole('button', { name: 'saved 2', exact: true }).waitFor();
  await context.close();
  context = await launch();
  await activate(context); // turned on for the session: again after a restart
  const restored = await context.newPage();
  await restored.goto(`${base}/first`);
  await restored.getByRole('button', { name: 'saved 2', exact: true }).waitFor();
  await restored.getByRole('button', { name: 'Remove from Saved', exact: true }).first().click();
  await restored.getByRole('button', { name: 'saved 1', exact: true }).waitFor();
  // Accepted, clearing everything empties the list.
  restored.once('dialog', dialog => void dialog.accept());
  await restored.getByTitle('Saved media: export, import, clear').click();
  await restored.getByRole('button', { name: 'Everything (1)', exact: true }).click();
  await restored.getByRole('button', { name: 'saved 0', exact: true }).waitFor();
  assert.deepEqual(errors, []);
  console.log('PASS: concurrent tabs, saved list, dimensions, hover, clear, JSON export, reload, browser restart, unsave.');
} finally {
  await context?.close();
  server.close();
}
