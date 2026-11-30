import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const result = await build({ entryPoints: ['src/lib/library/filter.ts'], bundle: true, write: false, platform: 'node', format: 'esm' });
const { nearestShowing } = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);

const SIZES = [0, 65, 200, 480, 800, 1280, 1920];
// Items of a size, a video or not, on this page or not; text stands for the search field (kept as it is).
const shows = (item, { minSize, videosOnly, thisPageOnly }) => item.size >= minSize && (!videosOnly || item.video) && (!thisPageOnly || item.here) && !item.searchedOut;
const chips = (minSize, videosOnly = false, thisPageOnly = false) => ({ minSize, videosOnly, thisPageOnly });

test('the size filter steps down only as far as it must', () => {
  const items = [{ size: 300 }, { size: 500 }, { size: 700 }];
  assert.deepEqual(nearestShowing(items, chips(1280), shows, SIZES), { chips: chips(480), count: 2 });
});

test('videos come off when no size shows any, the size kept', () => {
  const items = [{ size: 2000 }, { size: 30 }];
  assert.deepEqual(nearestShowing(items, chips(1920, true), shows, SIZES), { chips: chips(1920), count: 1 });
});

test('a lower size is tried before a chip comes off', () => {
  const items = [{ size: 300, video: true }, { size: 2000 }];
  assert.deepEqual(nearestShowing(items, chips(1920, true), shows, SIZES), { chips: chips(200, true), count: 1 });
});

test('this page comes off for media found elsewhere', () => {
  assert.deepEqual(nearestShowing([{ size: 900 }], chips(800, false, true), shows, SIZES), { chips: chips(800), count: 1 });
});

test('without sizes the size filter stays as it is', () => {
  assert.deepEqual(nearestShowing([{ size: 10 }], chips(480, true), shows), null);
  assert.deepEqual(nearestShowing([{ size: 900 }], chips(480, true), shows), { chips: chips(480), count: 1 });
});

test('nothing when the search hides them all, or nothing is there', () => {
  assert.equal(nearestShowing([{ size: 900, searchedOut: true }], chips(1920, true, true), shows, SIZES), null);
  assert.equal(nearestShowing([], chips(1920), shows, SIZES), null);
});
