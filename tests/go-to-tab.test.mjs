// "go to tab": which open tab shows the page an item was found on (goToTab.ts tabShowing).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const result = await build({ entryPoints: ['src/lib/goToTab.ts'], bundle: true, write: false, platform: 'node', format: 'esm' });
const { tabShowing } = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);

const tabs = [
  { id: 1, windowId: 1, url: 'https://example.com/a', lastAccessed: 10 },
  { id: 2, windowId: 2, url: 'https://example.com/a#top', lastAccessed: 30 },
  { id: 3, windowId: 1, url: 'https://example.com/b', lastAccessed: 50 },
  { id: 4, windowId: 3, url: 'chrome-extension://x/panel.html', lastAccessed: 90 },
  { id: 5, windowId: 1, url: 'https://other.org/a', lastAccessed: 70 },
];

test('the tab showing the page, the one used last of them', () => {
  const found = tabShowing(tabs, 'https://example.com/a/');
  assert.equal(found.tab.id, 2);
  assert.equal(found.exact, true);
});

test('else the tab used last on its site, saying so', () => {
  const found = tabShowing(tabs, 'https://example.com/c');
  assert.equal(found.tab.id, 3);
  assert.equal(found.exact, false);
});

test('none on another site, nor for what is no web page', () => {
  assert.equal(tabShowing(tabs, 'https://nowhere.net/a'), null);
  assert.equal(tabShowing(tabs, 'chrome-extension://x/panel.html'), null);
  assert.equal(tabShowing(tabs, 'not a url'), null);
});
