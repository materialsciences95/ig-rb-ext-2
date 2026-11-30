import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const load = async entry => {
  const result = await build({ entryPoints: [entry], bundle: true, write: false, platform: 'node', format: 'esm' });
  return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
};
const { fileName, datedName, frontmatter, propertyDate } = await load('src/lib/library/export.ts');

test('a file name keeps the letters and digits of every script; only what a file system forbids is replaced', () => {
  assert.equal(fileName('Café au lait: résumé'), 'Café au lait- résumé');
  assert.equal(fileName('日本語のチャット'), '日本語のチャット');
  assert.equal(fileName('Ответ №2 — مرحبا ١٢٣'), 'Ответ №2 — مرحبا ١٢٣');
  assert.equal(fileName('a/b\\c<d>e|f?g*h"i#j^k[l]'), 'a-b-c-d-e-f-g-h-i-j-k-l');
  assert.equal(fileName('line\none\ttab'), 'line-one-tab');
  assert.equal(fileName('..hidden. '), 'hidden', 'no first dot (a hidden file) and no last dot or space (Windows drops them)');
  assert.equal(fileName('evil\u202Egpj.exe'), 'evil-gpj.exe', 'a direction mark can\'t turn the end of the name around');
  assert.equal(fileName('???'), 'page');
  assert.equal(fileName('', 'saved-media'), 'saved-media');
});

test('a long name is cut at 60 characters, never between the two halves of one', () => {
  const name = fileName('😀'.repeat(100));
  assert.equal(Array.from(name).length, 60);
  assert.equal(name, '😀'.repeat(60));
  assert.ok(name.isWellFormed(), 'no half of a surrogate pair left at the end');
  assert.equal(fileName('a'.repeat(59) + '😀b'), 'a'.repeat(59) + '😀');
});

test('two titles in other scripts saved the same day are two names, with the date and extension after', () => {
  const first = datedName('日本語のチャット', 'md');
  const second = datedName('中文聊天', 'md');
  assert.match(first, /^日本語のチャット-\d{4}-\d{2}-\d{2}\.md$/);
  assert.notEqual(first, second);
});

test('properties: one double-quoted line each, so page text can\'t end the block or add a key', () => {
  const block = frontmatter({ title: 'Evil\n---\nevil: 1', source: 'https://example.com/"a"\\b', author: undefined, type: 'article' });
  assert.equal(block, '---\ntitle: "Evil --- evil: 1"\nsource: "https://example.com/\\"a\\"\\\\b"\ntype: "article"\n---\n\n');
  const lines = block.trimEnd().split('\n');
  assert.equal(lines.filter(line => line === '---').length, 2, 'only the block\'s own rules');
  assert.deepEqual(lines.slice(1, -1).map(line => line.split(':')[0]), ['title', 'source', 'type'], 'no key of the page\'s');
  assert.equal(frontmatter({ title: 'a\u2028b\r\nc\u0085d' }), '---\ntitle: "a b c d"\n---\n\n', 'every kind of line break');
  assert.equal(frontmatter({ title: 'x'.repeat(2000) }).length, '---\ntitle: ""\n---\n\n'.length + 500, 'capped');
  assert.equal(frontmatter({ title: '"'.repeat(600) }), `---\ntitle: "${'\\"'.repeat(500)}"\n---\n\n`, 'capped before escaping: no escape cut in half');
});

test('a property date is the day; one that can\'t be read stays as the page wrote it', () => {
  assert.equal(propertyDate('2024-05-01T23:30:00-05:00'), '2024-05-01');
  assert.equal(propertyDate('August 11, 2026'), '2026-08-11');
  assert.equal(propertyDate('last Tuesday'), 'last Tuesday');
});
