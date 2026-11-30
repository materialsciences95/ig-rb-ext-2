import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const result = await build({ entryPoints: ['src/lib/sequenceGroups.ts'], bundle: true, write: false, platform: 'node', format: 'esm' });
const { groupSequences } = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);

const item = path => ({ mediaUrl: `https://cdn.test/${path}` });
const names = entries => entries.map(entry => Array.isArray(entry) ? entry.map(member => member.mediaUrl.slice(17)) : entry.mediaUrl.slice(17));

test('groups sequential bursts at the position of their first member', () => {
  const list = ['a.jpg', 'frame_002.jpg', 'frame_001.jpg', 'b.jpg', 'frame_003.jpg', 'c.jpg'].map(item);
  assert.deepEqual(names(groupSequences(list)), [
    'a.jpg', ['frame_001.jpg', 'frame_002.jpg', 'frame_003.jpg'], 'b.jpg', 'c.jpg',
  ]);
});

test('unrelated IDs sharing a URL pattern are not grouped', () => {
  const list = ['images/48213.jpg', 'images/90377.jpg', 'images/12002.jpg'].map(item);
  assert.deepEqual(names(groupSequences(list)), ['images/48213.jpg', 'images/90377.jpg', 'images/12002.jpg']);
});

test('needs three members, tolerates one missing, and splits at larger gaps', () => {
  assert.equal(groupSequences(['p1.jpg', 'p2.jpg'].map(item)).length, 2);
  assert.deepEqual(names(groupSequences(['p1.jpg', 'p2.jpg', 'p4.jpg', 'p9.jpg', 'p10.jpg', 'p11.jpg'].map(item))), [
    ['p1.jpg', 'p2.jpg', 'p4.jpg'], ['p9.jpg', 'p10.jpg', 'p11.jpg'],
  ]);
});

test('finds the counter among several numbers and ignores query strings', () => {
  const list = ['v/77/shot_1_720.jpg?t=9', 'v/77/shot_2_720.jpg?t=4', 'v/77/shot_3_720.jpg?t=1'].map(item);
  assert.equal(groupSequences(list).length, 1);
  const kvsThumbs = ['videos_screenshots/1000/1234/320x180/1.jpg', 'videos_screenshots/1000/1234/320x180/2.jpg', 'videos_screenshots/1000/1234/320x180/3.jpg'].map(item);
  assert.equal(groupSequences(kvsThumbs).length, 1);
});

test('long numeric IDs compare exactly', () => {
  // Beyond 2^53 these round to equal/near floats; exact comparison must still see the gaps.
  const consecutive = ['123456789012345671.jpg', '123456789012345672.jpg', '123456789012345673.jpg'].map(item);
  assert.equal(groupSequences(consecutive).length, 1);
  const spread = ['123456789012345671.jpg', '123456789012345681.jpg', '123456789012345691.jpg'].map(item);
  assert.equal(groupSequences(spread).length, 3);
});
