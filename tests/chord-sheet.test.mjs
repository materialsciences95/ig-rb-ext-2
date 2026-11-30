import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const result = await build({ entryPoints: ['src/lib/chordSheet.ts'], bundle: true, write: false, platform: 'node', format: 'esm' });
const { chordSheet } = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);

const page = {
  tab: { song_name: 'Lilac Wine', artist_name: 'Nina Simone' },
  tab_view: {
    wiki_tab: { content: '[Verse]\r\n\r\n[tab][ch]C#[/ch]                  [ch]Bm[/ch]\r\nWas hypnotized by a strange delight[/tab]\r\n' },
    applicature: {
      'C#': [{ frets: [1, 2, 1, 3, 4, -1], fingers: [0, 2, 0, 3, 4, 0], fret: 0, listCapos: [{ fret: 1, startString: 0, lastString: 2, finger: 1 }] }],
      Bm: [{ frets: [2, 3, 4, 4, 2, -1], fingers: [0, 2, 4, 3, 0, 0], fret: 2, listCapos: [{ fret: 2, startString: 0, lastString: 4, finger: 1 }] }],
      Bad: [{ frets: ['<script>'], fingers: [], fret: 0, listCapos: [] }],
    },
  },
};

test('keeps each chord over the same letter of its lyric line', () => {
  const sheet = chordSheet(page);
  assert.ok(sheet.html.includes('<b>C#</b>                  <b>Bm</b>\nWas hypnotized by a strange delight</pre>'));
  assert.deepEqual({ title: sheet.title, byline: sheet.byline, words: sheet.words }, { title: 'Lilac Wine', byline: 'Nina Simone', words: 9 });
});

test('draws one diagram per chord, with barres, muted strings and the starting fret', () => {
  const { html } = chordSheet(page);
  assert.equal(html.match(/<figure>/g).length, 2);
  assert.ok(html.includes('<figcaption>C#</figcaption>') && html.includes('<figcaption>Bm</figcaption>'));
  assert.equal(html.match(/stroke-linecap="round"/g).length, 2);
  assert.ok(html.includes('×') && html.includes('>2fr<'));
  assert.ok(!html.includes('script'));
});

test('a page without a sheet has none', () => {
  assert.equal(chordSheet({ tab_view: {} }), null);
  assert.equal(chordSheet(undefined), null);
});
