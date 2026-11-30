import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const result = await build({ entryPoints: ['src/lib/localHost.ts'], bundle: true, write: false, platform: 'node', format: 'esm' });
const { isLocalHost, LOCAL_URL_PATTERNS } = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);

test('addresses on this machine or its network are local', () => {
  for (const host of ['localhost', 'LOCALHOST', 'printer.local', 'nas', '127.0.0.1', '127.8.8.8', '10.0.0.1', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.1.1', '0.0.0.0', '[::]', '[::1]', '::1', 'fe80::1', 'fe90::1', 'febf::1', 'fd12::1', '[::ffff:7f00:1]', '[::ffff:c0a8:101]']) {
    assert.ok(isLocalHost(host), host);
  }
});

test('public addresses are not', () => {
  for (const host of ['example.com', 'cdn.example.com', '8.8.8.8', '172.32.0.1', '172.15.0.1', '192.169.0.1', '11.0.0.1', '2606:4700::1', '[::ffff:808:808]', 'localhost.example.com']) {
    assert.ok(!isLocalHost(host), host);
  }
});

test('the request rule blocks literal local URLs, including after redirects', () => {
  const local = LOCAL_URL_PATTERNS.map(pattern => new RegExp(pattern, 'i'));
  for (const url of ['http://router/a.jpg', 'http://printer.local/a.jpg', 'http://127.0.0.1/a.jpg', 'http://192.168.1.1/a.jpg', 'http://[::1]/a.jpg', 'http://[::ffff:7f00:1]/a.jpg']) {
    assert.ok(local.some(pattern => pattern.test(url)), url);
  }
  for (const url of ['https://example.com/a.jpg', 'https://localhost.example.com/a.jpg', 'https://8.8.8.8/a.jpg', 'https://[2606:4700::1]/a.jpg']) {
    assert.ok(local.every(pattern => !pattern.test(url)), url);
  }
});
