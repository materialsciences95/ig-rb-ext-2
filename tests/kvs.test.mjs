import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const result = await build({ entryPoints: ['src/lib/kvsPlayer.ts'], bundle: true, write: false, platform: 'node', format: 'esm' });
const kvs = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);

test('decodes obfuscated URLs like yt-dlp', () => {
  // Expected value generated with yt-dlp's GenericIE._kvs_get_real_url.
  const obfuscated = 'function/0/https://cdn.example.com/get_file/1/0123456789abcdef0123456789abcdefx/1000/1234/1234.mp4/?rnd=1';
  assert.equal(kvs.decodeKvsUrl(obfuscated, '$535555114819645'),
    'https://cdn.example.com/get_file/1/e6593dd0c0421b5fab6a17749c3fe882x/1000/1234/1234.mp4/?rnd=1');
});

test('plain KVS URLs pass through unchanged', () => {
  const url = 'https://cdn.example.com/get_file/1/abc/1234.mp4/';
  assert.equal(kvs.decodeKvsUrl(url, '$123'), url);
});

test('extracts best quality from flashvars and resolves relative preview', () => {
  const script = `var flashvars = {
    video_id: '1234', license_code: '$000000000000000',
    video_url: 'https://cdn.example.com/get_file/1/aaaa/1234_480p.mp4/', video_url_text: '480p',
    video_alt_url: 'https://cdn.example.com/get_file/1/bbbb/1234_1080p.mp4/', video_alt_url_text: '1080p',
    video_alt_url2: 'https://cdn.example.com/get_file/1/cccc/1234_720p.mp4/', video_alt_url2_text: '720p',
    preview_url: '//cdn.example.com/preview.jpg'
  };`;
  assert.deepEqual(kvs.extractKvsVideo(script, 'https://site.example/videos/1234/'), {
    url: 'https://cdn.example.com/get_file/1/bbbb/1234_1080p.mp4/',
    thumbnailUrl: 'https://cdn.example.com/preview.jpg',
  });
});

test('ignores scripts without KVS flashvars', () => {
  assert.equal(kvs.extractKvsVideo(`var video_url = 'x';`, 'https://site.example/'), null);
});

