// The queue of links and the link it is at outlast an update of the extension: the build is
// loaded from a folder of its own, the browser closed, the manifest's version raised, and the
// browser started again on the same profile, which sees the same extension at a new version.
// chrome.storage.local is the extension's own, kept until it is removed. The new version, before
// it first writes, keeps a copy of the queue with the saved list's (background.ts loadOnce).
// Run like browser-smoke.mjs, after `npm run build:test`.
import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { activate } from './activate.mjs';
import { launchWithExtension } from '../packages/browser-guard/testing/extensionBrowser.mjs';

const server = createServer((request, response) => {
  response.setHeader('Content-Type', 'text/html');
  response.end(`<title>${request.url}</title><body><h1>${request.url}</h1></body>`);
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const base = `http://127.0.0.1:${server.address().port}`;
const folder = await mkdtemp(join(tmpdir(), 'queue-update-'));
const build = join(folder, 'extension');
const profile = join(folder, 'profile');
await cp('dist-test', build, { recursive: true });
const manifest = JSON.parse(await readFile(join(build, 'manifest.json'), 'utf8'));
const links = ['one', 'two', 'three'].map(name => ({ url: `${base}/${name}`, title: name }));

let context = await launchWithExtension(build, { profile, viewport: { width: 1280, height: 800 } });
try {
  const worker = await activate(context);
  await worker.evaluate(([queue, at]) => chrome.storage.local.set({ linkQueue: queue, linkQueueAt: at }), [links, `${base}/two`]);
  // This version has written the library once (a page asked for it), so the next is an update to it.
  const page = await context.newPage();
  await page.goto(`${base}/two`);
  await page.locator('[data-link-queue]').getByText('2 / 3').waitFor({ timeout: 10000 });
} finally {
  await context.close();
}

// The update: the same folder, a new version.
const [major, minor, patch] = manifest.version.split('.').map(Number);
await writeFile(join(build, 'manifest.json'), JSON.stringify({ ...manifest, version: `${major}.${minor}.${patch + 1}` }));
context = await launchWithExtension(build, { profile, viewport: { width: 1280, height: 800 } });
try {
  const isExtension = candidate => candidate.url().startsWith('chrome-extension://');
  const worker = context.serviceWorkers().find(isExtension) ?? await context.waitForEvent('serviceworker', { predicate: isExtension });
  assert.equal(await worker.evaluate(() => chrome.runtime.getManifest().version), `${major}.${minor}.${patch + 1}`, 'the new version runs');
  const kept = await worker.evaluate(async () => chrome.storage.local.get(['linkQueue', 'linkQueueAt']));
  assert.deepEqual(kept.linkQueue.map(link => link.url), links.map(link => link.url), 'the queue outlasts the update');
  assert.equal(kept.linkQueueAt, `${base}/two`, 'and so does the link it is at');
  // On a page: the queue where it was, and next goes on from there.
  const page = await context.newPage();
  await page.goto(`${base}/two`);
  await page.locator('[data-link-queue]').getByText('2 / 3').waitFor({ timeout: 10000 });
  // The new version kept a copy of the queue before it first wrote (the page's library request).
  const readBackups = () => worker.evaluate(() => new Promise(done => {
    const request = indexedDB.open('media-library');
    request.onsuccess = () => {
      const read = request.result.transaction('library').objectStore('library').get('backups');
      read.onsuccess = () => { request.result.close(); done(read.result ?? []); };
    };
  }));
  // Taken when the new version first loads the library (a page asks for it), which may come after the queue shows.
  let backups = await readBackups();
  for (let tries = 0; tries < 50 && backups.at(-1)?.before !== `${major}.${minor}.${patch + 1}`; tries++) {
    await new Promise(done => setTimeout(done, 200));
    backups = await readBackups();
  }
  // The newest copy is the update's (the first start took one too: a queue, and no version had written yet).
  const newest = backups.at(-1);
  assert.deepEqual([newest.before, newest.queue?.length, newest.queueAt], [`${major}.${minor}.${patch + 1}`, 3, `${base}/two`], 'a copy of the queue');
  await page.getByTitle(`Go to the next link: ${base}/three`).click();
  await page.waitForURL(`${base}/three`);
  console.log('PASS: the queue of links and the link it is at outlast an update of the extension, and the new version keeps a copy of them.');
} finally {
  await context.close();
  server.close();
}
