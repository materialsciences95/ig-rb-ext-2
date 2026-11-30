import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const result = await build({ entryPoints: ['src/lib/imageSizes.ts'], bundle: true, write: false, platform: 'node', format: 'esm' });
const { srcsetCandidates, groupSizes } = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);

const base = 'https://site.test/posts/';

test('srcset candidates are resolved, with their width or density', () => {
  assert.deepEqual(srcsetCandidates('/a-400.jpg 400w, a-800.jpg 800w', base), [
    { url: 'https://site.test/a-400.jpg', width: 400 },
    { url: 'https://site.test/posts/a-800.jpg', width: 800 },
  ]);
  assert.deepEqual(srcsetCandidates('one.jpg, two.jpg 1.5x,three.jpg 3x', base), [
    { url: 'https://site.test/posts/one.jpg' },
    { url: 'https://site.test/posts/two.jpg', density: 1.5 },
    { url: 'https://site.test/posts/three.jpg', density: 3 },
  ]);
});

test('a srcset URL may hold commas', () => {
  assert.deepEqual(srcsetCandidates('https://cdn.test/w_400,h_300/cat.jpg 400w, https://cdn.test/w_800,h_600/cat.jpg 800w', base), [
    { url: 'https://cdn.test/w_400,h_300/cat.jpg', width: 400 },
    { url: 'https://cdn.test/w_800,h_600/cat.jpg', width: 800 },
  ]);
});

test('an image\'s sizes are one entry, largest first, where the first of them was detected', () => {
  const item = (name, sizeGroup, sizeRank) => ({ mediaUrl: name, ...(sizeGroup ? { sizeGroup, sizeRank } : {}) });
  const list = [item('a.jpg'), item('b-400', 'b-1600', 2), item('c.jpg'), item('b-1600', 'b-1600', 0), item('b-800', 'b-1600', 1)];
  assert.deepEqual(groupSizes(list).map(sizes => sizes.map(({ mediaUrl }) => mediaUrl)), [['a.jpg'], ['b-1600', 'b-800', 'b-400'], ['c.jpg']]);
});

test('measured sizes go by their pixels, in the places they hold; one not measured keeps its place', () => {
  const size = (name, sizeRank, width) => ({ mediaUrl: name, sizeGroup: 'g', sizeRank, ...(width ? { width, height: width } : {}) });
  const order = list => groupSizes(list)[0].map(({ mediaUrl }) => mediaUrl);
  // The site told 828 and 640; the full size, told nothing, is 1920.
  assert.deepEqual(order([size('828', 0, 828), size('640', 1, 640), size('full', 2, 1920)]), ['full', '828', '640']);
  // Not measured yet: the site's order stands for it.
  assert.deepEqual(order([size('828', 0), size('640', 1, 640), size('full', 2, 1920)]), ['828', 'full', '640']);
  assert.deepEqual(order([size('a', 0, 500), size('b', 1, 500)]), ['a', 'b'], 'equal sizes keep the site\'s order');
});

const engineBundle = await build({ entryPoints: ['src/lib/GalleryEngine.ts'], bundle: true, write: false, platform: 'node', format: 'esm', logLevel: 'error' });
const { GalleryEngine } = await import(`data:text/javascript;base64,${Buffer.from(engineBundle.outputFiles[0].text).toString('base64')}`);

test('the full size drops size parameters and keeps the rest of the query as written', () => {
  const engine = new GalleryEngine(() => {});
  assert.equal(engine.getFullSizeUrl('https://x.test/a.jpg?width=400&format=webp'), 'https://x.test/a.jpg?format=webp'); // was a.jpg&format=webp
  assert.equal(engine.getFullSizeUrl('https://x.test/a.jpg?w=1&h=2'), 'https://x.test/a.jpg');
  assert.equal(engine.getFullSizeUrl('https://x.test/a.jpg?sig=a%2Cb&size=s#f'), 'https://x.test/a.jpg?sig=a%2Cb#f', 'a signature stays as it was');
  assert.equal(engine.getFullSizeUrl('https://x.test/thumb/a_150x150.jpg'), 'https://x.test/a.jpg');
});
