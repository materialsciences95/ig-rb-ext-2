// pageResponses' page-world tap (src/pageResponses.ts) against a stand-in of the page's fetch, XHR and
// document: it hands over the answers holding its needle, and stopped puts back only what is still its own,
// so two taps of one frame stopped in either order never leave one wrapped for good (RULES.md 1.1b).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const load = async entry => {
  const result = await build({ entryPoints: [entry], bundle: true, write: false, platform: 'node', format: 'esm' });
  return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
};
const { tapPageResponses } = await load(new URL('../src/pageResponses.ts', import.meta.url).pathname);

const pageFetch = async () => new Response('{"needle":1}', { headers: { 'content-type': 'application/json' } });
const pageOpen = function open() {};
const setUp = () => {
  globalThis.window = globalThis;
  globalThis.fetch = pageFetch;
  globalThis.XMLHttpRequest = class { addEventListener() {} };
  XMLHttpRequest.prototype.open = pageOpen;
  globalThis.document = new EventTarget();
};
const handed = name => {
  const texts = [];
  document.addEventListener(name, event => { if (typeof event.detail === 'string') texts.push(event.detail); });
  return texts;
};
const stop = name => document.dispatchEvent(new CustomEvent(name));
const settle = () => new Promise(resolve => setTimeout(resolve, 10));

test('a tap hands over the answers holding its needle, and stopped puts the page\'s own back', async () => {
  setUp();
  const texts = handed('one');
  tapPageResponses('one', '"needle"', 1000);
  assert.notEqual(window.fetch, pageFetch);
  await (await fetch('/a')).text();
  await settle();
  assert.deepEqual(texts, ['{"needle":1}']);
  stop('one');
  assert.equal(window.fetch, pageFetch);
  assert.equal(XMLHttpRequest.prototype.open, pageOpen);
});

for (const order of [['first', 'second'], ['second', 'first']]) {
  test(`two taps stopped ${order.join(' then ')}: neither hands over anything after, the page's own is back once the outer one stops`, async () => {
    setUp();
    const texts = { first: handed('first'), second: handed('second') };
    tapPageResponses('first', '"needle"', 1000);
    tapPageResponses('second', '"needle"', 1000);
    for (const name of order) stop(name);
    await (await fetch('/a')).text();
    await settle();
    assert.deepEqual(texts, { first: [], second: [] }, 'nothing handed over once stopped');
    if (order[0] === 'second') {
      assert.equal(window.fetch, pageFetch, 'the page\'s own fetch');
      assert.equal(XMLHttpRequest.prototype.open, pageOpen, 'the page\'s own open');
    } else {
      // The first, wrapped over, could not be taken out: the second put it back, and it only passes calls on.
      assert.equal(await (await fetch('/b')).text(), '{"needle":1}');
    }
  });
}
