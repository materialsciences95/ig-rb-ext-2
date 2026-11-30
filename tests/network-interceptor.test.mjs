import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

// The content script's isolated world never sees the page's fetch or XMLHttpRequest: the Instagram
// engine must not wrap them there (deep review F11). Only the PerformanceObserver lists the page's requests.
test('the Instagram engine leaves fetch and XMLHttpRequest as they were, and observes resources', async () => {
  const { outputFiles } = await build({ entryPoints: ['src/lib/capture/NetworkInterceptor.ts'], bundle: true, write: false, format: 'esm', platform: 'neutral' });
  const fetch = async () => ({});
  class XMLHttpRequest {}
  const open = XMLHttpRequest.prototype.open = function open() {};
  const send = XMLHttpRequest.prototype.send = function send() {};
  const observed = [];
  class PerformanceObserver { observe(options) { observed.push(options); } disconnect() {} }
  Object.assign(globalThis, { window: { fetch }, XMLHttpRequest, PerformanceObserver });
  const { NetworkInterceptor } = await import(`data:text/javascript,${encodeURIComponent(outputFiles[0].text)}`);
  const interceptor = new NetworkInterceptor(() => {}, { addMedia: () => false, addVideoCandidate: () => {} }, () => null, () => true);
  interceptor.start();
  assert.equal(globalThis.window.fetch, fetch);
  assert.equal(XMLHttpRequest.prototype.open, open);
  assert.equal(XMLHttpRequest.prototype.send, send);
  assert.deepEqual(observed, [{ entryTypes: ['resource'] }]);
  interceptor.stop();
});
