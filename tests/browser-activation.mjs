// Turning the extension on for a site holds for every tab of the site and across
// browser restarts, until it is turned off; scripts an extension reload dropped are
// registered again from the kept list, which a content script's write to storage.local doesn't change. Run like browser-smoke.mjs, after `npm run build:test`.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { activate } from './activate.mjs';
import { launchWithExtension } from '../packages/browser-guard/testing/extensionBrowser.mjs';

const server = createServer((request, response) => {
  response.setHeader('Content-Type', 'text/html');
  response.end('<title>Site</title><body>Hello</body>');
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const port = server.address().port;
const profile = await mkdtemp(join(tmpdir(), 'activation-browser-'));

const launch = () => launchWithExtension('dist-test', { profile });
/** The extension's worker, once it has made the registered scripts match the kept sites. */
const ready = async context => {
  const isExtension = worker => worker.url().startsWith('chrome-extension://');
  const worker = context.serviceWorkers().find(isExtension) ?? await context.waitForEvent('serviceworker', { predicate: isExtension });
  for (let tries = 0; !await worker.evaluate(() => !!globalThis.sitesSynced); tries++) {
    if (tries > 50) throw new Error('the extension\'s worker never got ready');
    await new Promise(done => setTimeout(done, 100));
  }
  await worker.evaluate(() => globalThis.sitesSynced);
  return worker;
};
/** Whether a newly opened tab on `host` gets the extension. */
const hasPanel = async (context, host) => {
  const page = await context.newPage();
  await page.goto(`http://${host}:${port}/`);
  await page.waitForTimeout(800);
  const has = await page.evaluate(() => !!document.getElementById('gallery-collector-root'));
  await page.close();
  return has;
};

try {
  let context = await launch();
  let worker = await activate(context);
  assert.ok(await hasPanel(context, '127.0.0.1'), 'on: a new tab of the site has it');
  assert.ok(!await hasPanel(context, 'localhost'), 'another site does not');
  // Turned on again with a tab open: the copy injected into it replaces the one running there.
  const open = await context.newPage();
  await open.goto(`http://127.0.0.1:${port}/`);
  await open.waitForTimeout(800);
  await worker.evaluate(() => globalThis.activateSite('127.0.0.1'));
  await open.waitForTimeout(800);
  assert.equal(await open.evaluate(() => document.querySelectorAll('#gallery-collector-root').length), 1, 'one copy, not two');
  await open.close();
  assert.deepEqual(await worker.evaluate(() => chrome.storage.local.get('activeSites')), { activeSites: ['127.0.0.1'] });
  await context.close();

  context = await launch();
  worker = await ready(context);
  assert.ok(await hasPanel(context, '127.0.0.1'), 'still on after a restart');
  // An extension reload or update can drop registered scripts: the kept list puts them back.
  await worker.evaluate(() => chrome.scripting.unregisterContentScripts());
  // A site added to chrome.storage.local, as a content script could (any of ours, or a compromised renderer
  // on a site that is on): not the kept list, which content scripts can't write (trustedStore.ts).
  await worker.evaluate(() => chrome.storage.local.set({ activeSites: ['127.0.0.1', 'localhost'] }));
  await context.close();

  context = await launch();
  worker = await ready(context);
  assert.ok(await hasPanel(context, '127.0.0.1'), 'registered again from the kept list');
  assert.ok(!await hasPanel(context, 'localhost'), 'a site written into storage.local is not turned on');
  assert.deepEqual(await worker.evaluate(() => chrome.storage.local.get('activeSites')), { activeSites: ['127.0.0.1'] }, 'and what pages show is put right');
  await worker.evaluate(() => globalThis.deactivateSite('127.0.0.1'));
  assert.ok(!await hasPanel(context, '127.0.0.1'), 'off: a new tab does not have it');
  await context.close();

  context = await launch();
  worker = await ready(context);
  assert.ok(!await hasPanel(context, '127.0.0.1'), 'still off after a restart');
  assert.deepEqual(await worker.evaluate(() => chrome.storage.local.get('activeSites')), { activeSites: [] });
  await context.close();
  console.log('PASS: on and off per site hold for every tab and across restarts; dropped scripts are registered again.');
} finally {
  server.close();
}
