// What saves keep of pictures and players (src/lib/saveMedia.ts): the parts that need no page.
// Picking a picture's largest size and reading a player from a page: browser-save-page.mjs,
// browser-features.mjs (Save article) and browser-chat.mjs (Save chat).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const result = await build({ entryPoints: ['src/lib/saveMedia.ts'], bundle: true, write: false, platform: 'node', format: 'esm' });
const media = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);

const youtube = { page: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', embed: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ', site: 'YouTube',
  title: 'A [clip] *with* <marks>', posters: ['https://i.ytimg.com/vi/dQw4w9WgXcQ/maxresdefault.jpg'], width: 560, height: 315 };

test('a Twitter picture\'s original is asked for by name; other addresses stay as they are', () => {
  assert.equal(media.originalOf('https://pbs.twimg.com/media/Abc.jpg?name=small'), 'https://pbs.twimg.com/media/Abc.jpg?name=orig');
  assert.equal(media.originalOf('https://pbs.twimg.com/media/Abc?format=jpg&name=900x900'), 'https://pbs.twimg.com/media/Abc?format=jpg&name=orig');
  assert.equal(media.originalOf('https://pbs.twimg.com/profile_images/1/a_normal.jpg'), 'https://pbs.twimg.com/profile_images/1/a_normal.jpg');
  assert.equal(media.originalOf('https://example.org/a.jpg?name=small'), 'https://example.org/a.jpg?name=small');
  assert.equal(media.originalOf('not a url'), 'not a url');
});

test('a saved file\'s policy lets only the players it keeps load, and only from https origins', () => {
  const policy = "default-src 'none'";
  assert.equal(media.withPlayers(policy, []), policy);
  assert.equal(media.withPlayers(policy, ['https://www.youtube-nocookie.com', 'https://player.vimeo.com']),
    `${policy}; frame-src https://www.youtube-nocookie.com https://player.vimeo.com`);
  for (const origin of ['http://insecure.example', "https://a.example; script-src 'unsafe-inline'", 'https://a.example/path', '*', 'data:']) {
    assert.equal(media.withPlayers(policy, [origin]), policy, origin);
  }
});

test('a player in Markdown: its picture linked to its page, or playable (YouTube as Obsidian embeds it), its title escaped', () => {
  const text = '▶ A \\[clip\\] \\*with\\* \\<marks> (YouTube)';
  assert.equal(media.playerMarkdown(youtube, false, 'data:image/png;base64,AAAA'),
    `[![${text}](data:image/png;base64,AAAA)](https://www.youtube.com/watch?v=dQw4w9WgXcQ)\n\n[${text}](https://www.youtube.com/watch?v=dQw4w9WgXcQ)`);
  assert.equal(media.playerMarkdown(youtube, false, null), `[${text}](https://www.youtube.com/watch?v=dQw4w9WgXcQ)`);
  assert.ok(media.playerMarkdown(youtube, true).startsWith('![A \\[clip\\] \\*with\\* \\<marks>](https://www.youtube.com/watch?v=dQw4w9WgXcQ)\n\n'));
  const other = { ...youtube, site: 'vimeo.com', page: 'https://vimeo.com/1', embed: 'https://player.vimeo.com/video/1?dnt=1&a="b"', title: 'x" onload="y' };
  const frame = media.playerMarkdown(other, true);
  assert.ok(frame.startsWith('<iframe src="https://player.vimeo.com/video/1?dnt=1&amp;a=&quot;b&quot;" title="x&quot; onload=&quot;y"'), frame);
});

test('a video file in Markdown is a player of its address, nothing in it unescaped', () => {
  assert.equal(media.videoMarkdown('https://example.org/a.mp4?x="1"', 'https://example.org/a.jpg'),
    '<video src="https://example.org/a.mp4?x=&quot;1&quot;" poster="https://example.org/a.jpg" controls preload="none"></video>');
});

test('only a video or a sound counts as a player\'s file, whatever else a server sends', () => {
  assert.ok(media.isMediaData('data:video/mp4;base64,AAAA'));
  assert.ok(media.isMediaData('data:audio/mpeg;base64,AAAA'));
  for (const data of ['data:text/html;base64,PGI+', 'data:image/svg+xml;base64,PHN2Zy8+', 'data:application/octet-stream;base64,AAAA']) assert.ok(!media.isMediaData(data), data);
});
