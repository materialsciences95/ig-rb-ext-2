// Save chat from a message on (Save chat → here): how that message is named, in the question and in the files.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const result = await build({ entryPoints: ['src/lib/chat/extract.ts'], bundle: true, write: false, platform: 'node', format: 'esm' });
const { shortened, startName, transcriptToMarkdown } = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);

test('a message is known by its first words, on one line, cut after a word', () => {
  assert.equal(shortened('  How do I\n keep   the beds  '), 'How do I keep the beds');
  assert.equal(shortened('How do I keep the beds watered in a dry summer?', 20), 'How do I keep the…');
  assert.equal(shortened('Hello, there world', 8), 'Hello…', 'no comma left before the ellipsis');
  assert.equal(shortened('Supercalifragilisticexpialidocious', 10), 'Supercalif…', 'a word longer than the line is cut');
  assert.equal(shortened(''), '');
});

test('the message a chat is saved from: its number where the site gives one (counted from 1), its words, its sub-thread', () => {
  assert.equal(startName({ index: 13, words: 'How do I…' }), 'message 14, “How do I…”');
  assert.equal(startName({ words: 'continue' }), '“continue”');
  assert.equal(startName({ index: 0, words: '' }), 'message 1');
  assert.equal(startName({ words: '' }), 'a message');
  assert.equal(startName({ index: 2, words: 'Added it', thread: 'Fix the latch' }), 'message 3, “Added it” in the sub-thread “Fix the latch”');
});

test('the Markdown file says under its title where the chat saved in it starts, as text', () => {
  const transcript = { site: 'chatgpt', assistant: 'ChatGPT', title: 'A chat', url: 'https://chat.example/c/1', capturedAt: 'now', messages: [] };
  // Past the Obsidian properties (the first block, between the two --- lines).
  const body = (markdown) => markdown.replace(/^---\n[\s\S]*?\n---\n\n/, '');
  assert.equal(body(transcriptToMarkdown(transcript)), '# A chat\n\n<https://chat.example/c/1>\n\nCaptured now\n');
  assert.equal(body(transcriptToMarkdown({ ...transcript, from: { index: 4, words: 'Use *this* <b>' } })),
    '# A chat\n\n<https://chat.example/c/1>\n\nCaptured now\n\nSaved from message 5, “Use \\*this\\* \\<b>”: the messages before it are left out.\n');
});
