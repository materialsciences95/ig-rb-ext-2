import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const result = await build({ entryPoints: ['src/lib/chat/markdown.ts'], bundle: true, write: false, platform: 'node', format: 'esm' });
const { markdownUrl, isPictureData } = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
const base = 'https://chat.example/conversation/1';

test('chat export rejects executable schemes after browser URL normalization', () => {
  for (const value of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', ' \tjavascript:alert(1)', 'java\nscript:alert(1)', 'java\tscript:alert(1)', 'data:text/html,hello', 'vbscript:msgbox(1)', 'file:///private', null, '']) {
    assert.equal(markdownUrl(value, base), null, String(value));
  }
});

test('chat export resolves safe relative links and escapes Markdown URL delimiters', () => {
  assert.equal(markdownUrl('/docs?q=1', base), 'https://chat.example/docs?q=1');
  assert.equal(markdownUrl('mailto:user@example.com', base), 'mailto:user@example.com');
  assert.equal(markdownUrl('https://example.com/a(b)', base), 'https://example.com/a%28b%29');
});

test('chat export keeps a picture as data: only when it is a raster image in base64, and nothing after it', () => {
  for (const value of ['data:image/png;base64,iVBORw0KGgo=', 'data:image/webp;base64,UklGRg==', 'data:image/jpeg;base64,/9j/4AAQ', 'data:image/gif;base64,R0lGOD+/', 'data:image/avif;base64,AAAA']) {
    assert.ok(isPictureData(value), value);
  }
  for (const value of ['data:image/svg+xml;base64,PHN2Zy8+', 'data:text/html;base64,PGI+', 'data:image/png,raw', 'data:image/png;base64,AAAA" onerror="x', 'data:image/png;base64,AAAA) [x](javascript:alert(1)',
    'data:image/png;base64,AA AA', 'data:image/png;base64,AAAA\n[x]: javascript:alert(1)', 'DATA:image/png;base64,AAAA', ' data:image/png;base64,AAAA', 'data:image/png;charset=utf-8;base64,AAAA', '']) {
    assert.ok(!isPictureData(value), JSON.stringify(value));
    if (value) assert.equal(markdownUrl(value, base), null, 'and it is no web address either');
  }
});
