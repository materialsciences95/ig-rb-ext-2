// The browser suites' map (tests/browser-map.mjs) is what `npm run test:browser` and
// `npm run test:changed` run from: a suite left out of it would never run.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, dirname } from 'node:path';
import { browserTests, ALWAYS, FALLBACK } from './browser-map.mjs';
import { pick } from '../scripts/test-browser.mjs';

const listed = browserTests.map(({ file }) => file);

test('every browser suite is in the map, once, and every file the map names exists', () => {
  const suites = readdirSync('tests').filter(name => /^browser-.*\.mjs$/.test(name) && name !== 'browser-map.mjs' && !name.endsWith('.test.mjs')).map(name => `tests/${name}`);
  assert.deepEqual([...listed].sort(), [...suites, 'packages/browser-guard/test/dom.browser.mjs'].sort());
  assert.equal(new Set(listed).size, listed.length);
  for (const file of [...ALWAYS, ...FALLBACK]) assert.ok(listed.includes(file), file);
  const named = prefix => existsSync(prefix) || readdirSync(dirname(prefix)).some(name => name.startsWith(basename(prefix)));
  for (const { covers } of browserTests) for (const prefix of covers) assert.ok(named(prefix), `${prefix} names no file`);
});

test('npm run test:browser runs the whole map; npm run test:changed what the branch changed', () => {
  const { scripts } = JSON.parse(readFileSync('package.json', 'utf8'));
  assert.equal(scripts['test:browser'], 'node scripts/test-browser.mjs --all');
  assert.equal(scripts['test:changed'], 'node scripts/test-browser.mjs');
});

test('a change picks the suites that cover it, smoke and security for anything shipped, none for docs', () => {
  const files = changed => pick(changed).map(({ file }) => file);
  assert.deepEqual(files(['README.md', 'CHANGELOG.md']), []);
  assert.deepEqual(files(['src/lib/linkQueue.ts']), ['tests/browser-smoke.mjs', 'tests/browser-security.mjs', 'tests/browser-link-queue.mjs', 'tests/browser-queue-update.mjs', 'tests/browser-queue-review.mjs', 'tests/browser-undo.mjs']);
  assert.deepEqual(files(['tests/browser-chat.mjs']), ['tests/browser-chat.mjs']);
  assert.deepEqual(files(['tests/fixtures/instagram-post-more-posts.html']), ['tests/browser-instagram-post-page.mjs']);
  assert.deepEqual(files(['src/context/GalleryContext.tsx']), ['tests/browser-smoke.mjs', 'tests/browser-features.mjs', 'tests/browser-security.mjs', 'tests/browser-clicks.mjs', 'tests/browser-window.mjs', 'tests/browser-scan-newest.mjs', 'tests/browser-panel-clarity.mjs']);
  assert.equal(files(['packages/browser-guard/testing/extensionBrowser.mjs']).length, browserTests.length);
  assert.equal(files(['vite.config.ts']).length, browserTests.length);
});
