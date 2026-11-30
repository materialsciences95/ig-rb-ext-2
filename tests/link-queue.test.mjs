// The queue of links (src/lib/linkQueue.ts): what counts as a link in a pasted text, how links
// are added and which is taken next.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const result = await build({ entryPoints: ['src/lib/linkQueue.ts'], bundle: true, write: false, platform: 'node', format: 'esm' });
const { linksIn, queuedWith, stepTo, queuePosition, atAfterDropping, linkLabel, linkPicture, readerUrl, READER_ID_DEFAULT, QUEUE_MOST, ADDRESS_MOST, fitLink, addingNote, queueAsJson, queueAsMarkdown, queueFromFile } = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);

const link = (url, more) => ({ url, ...more });

test('the web links of a pasted text, in order; nothing else', () => {
  assert.deepEqual(linksIn('  https://www.youtube.com/watch?v=a\nsee http://b.example/x\tjavascript:alert(1) file:///etc/passwd chrome://settings b.example '),
    [link('https://www.youtube.com/watch?v=a'), link('http://b.example/x')]);
  assert.deepEqual(linksIn(''), []);
});

test('links are added at the end, each address once; one waiting keeps its place and what is known of it', () => {
  const waiting = [link('https://a/', { title: 'A' }), link('https://b/')];
  const { queue, adding } = queuedWith(waiting, [link('https://c/', { thumbnail: 'https://c/c.jpg' }), link('https://a/'), link('https://c/')]);
  assert.deepEqual(queue, [...waiting, link('https://c/', { thumbnail: 'https://c/c.jpg' })]);
  assert.deepEqual(adding, { added: 1, queued: 2, full: 0, tooLong: 0 });
  assert.equal(addingNote(adding), '1 added; 2 already queued');
  assert.equal(addingNote(queuedWith(waiting, [link('https://a/')]).adding), 'already queued', 'a link there already is said so');
  assert.equal(addingNote({ added: 2, queued: 0, full: 0, tooLong: 0 }), '', 'all added: nothing to say');
});

test('full, the queue makes room by dropping links seen, the oldest first; with none seen it says so', () => {
  const full = Array.from({ length: QUEUE_MOST }, (_, at) => link(`https://a/${at}`));
  // At none, or at the first: nothing seen, so nothing goes and the new link is refused, said.
  for (const at of ['', 'https://a/0']) {
    const { queue, adding } = queuedWith(full, [link('https://new/')], at);
    assert.deepEqual(queue, full, at);
    assert.deepEqual(adding, { added: 0, queued: 0, full: 1, tooLong: 0 });
    assert.match(addingNote(adding), /^queue full/);
  }
  // At the third: the two seen make room for two, the oldest first; the third new one is refused.
  const { queue, adding } = queuedWith(full, ['https://x/', 'https://y/', 'https://z/'].map(url => link(url)), 'https://a/2');
  assert.equal(queue.length, QUEUE_MOST);
  assert.deepEqual([queue[0].url, queue.at(-2).url, queue.at(-1).url], ['https://a/2', 'https://x/', 'https://y/']);
  assert.equal(queuePosition(queue, 'https://a/2'), 0, 'the link it is at stays');
  assert.deepEqual(adding, { added: 2, queued: 0, full: 1, tooLong: 0 });
  const many = Array.from({ length: QUEUE_MOST + 5 }, (_, at) => link(`https://a/${at}`));
  assert.equal(queuedWith([], many).queue.length, QUEUE_MOST);
});

test('an address or a picture\'s address too long is not kept; a title is cut', () => {
  const long = `https://a.example/${'x'.repeat(ADDRESS_MOST)}`;
  assert.equal(fitLink(link(long)), null);
  assert.deepEqual(fitLink(link('https://a/', { title: 't'.repeat(1000), thumbnail: long, extra: 1 })), link('https://a/', { title: 't'.repeat(160) }));
  const { queue, adding } = queuedWith([], [link(long), link('https://a/', { thumbnail: 'https://a/t.jpg' })]);
  assert.deepEqual(queue, [link('https://a/', { thumbnail: 'https://a/t.jpg' })]);
  assert.deepEqual(adding, { added: 1, queued: 0, full: 0, tooLong: 1 });
  assert.equal(addingNote(adding), '1 added; 1 address too long');
});

test('the queue exported as JSON and as a Markdown list, and imported again from either, or from any text', () => {
  const queue = [link('https://a.example/x', { title: 'A [talk]', thumbnail: 'https://a.example/t.jpg' }), link('https://en.wikipedia.org/wiki/Pi_(disambiguation)'), link('https://b.example/?q=1')];
  assert.deepEqual(queueFromFile(queueAsJson(queue)), queue);
  const markdown = queueAsMarkdown(queue);
  assert.equal(markdown, '- [A \\[talk\\]](https://a.example/x)\n- [en.wikipedia.org/wiki/Pi_(disambiguation)](<https://en.wikipedia.org/wiki/Pi_(disambiguation)>)\n- [b.example/?q=1](https://b.example/?q=1)\n');
  assert.deepEqual(queueFromFile(markdown), queue.map(({ url, title }) => link(url, title ? { title } : {})), 'a title that is only the address is none');
  // Only web addresses: none of a file's javascript: or file: links.
  assert.deepEqual(queueFromFile('[x](javascript:alert(1)) [y](file:///etc/passwd) [z](https://z.example/)'), [link('https://z.example/', { title: 'z' })]);
  assert.deepEqual(queueFromFile(JSON.stringify([{ url: 'javascript:alert(1)' }, 'https://c.example/', { url: 'https://d.example/', thumbnail: 'data:x' }])), [link('https://c.example/'), link('https://d.example/')]);
  assert.deepEqual(queueFromFile('see https://e.example/ and http://f.example/'), [link('https://e.example/'), link('http://f.example/')]);
});

test('the queue keeps its links and steps through them from the one it is at', () => {
  const queue = [link('https://a/'), link('https://b/', { title: 'B' }), link('https://c/')];
  // At none yet: next is the first, there is no previous.
  assert.equal(queuePosition(queue, ''), -1);
  assert.equal(stepTo(queue, '', 'next'), 'https://a/');
  assert.equal(stepTo(queue, '', 'previous'), null);
  // In the middle: one each way; at the end, no next; at the start, no previous.
  assert.equal(queuePosition(queue, 'https://b/'), 1);
  assert.equal(stepTo(queue, 'https://b/', 'next'), 'https://c/');
  assert.equal(stepTo(queue, 'https://b/', 'previous'), 'https://a/');
  assert.equal(stepTo(queue, 'https://c/', 'next'), null);
  assert.equal(stepTo(queue, 'https://a/', 'previous'), null);
  // To a link by its address, if it is queued; an address that isn't is no step.
  assert.equal(stepTo(queue, 'https://a/', 'https://c/'), 'https://c/');
  assert.equal(stepTo(queue, 'https://a/', 'https://elsewhere/'), null);
  // At a link no longer queued: as at none.
  assert.equal(stepTo(queue, 'https://gone/', 'next'), 'https://a/');
  assert.equal(stepTo([], '', 'next'), null);
});

test('dropping the link the queue is at leaves it at the one before, so next leads on', () => {
  const queue = [link('https://a/'), link('https://b/'), link('https://c/')];
  assert.equal(atAfterDropping(queue, 'https://b/', 'https://b/'), 'https://a/');
  assert.equal(atAfterDropping(queue, 'https://a/', 'https://a/'), '');
  assert.equal(atAfterDropping(queue, 'https://b/', 'https://c/'), 'https://b/', 'another link dropped: where it was');
});

test('a link as the queue shows it: its title and picture, else its address and a YouTube video\'s own picture', () => {
  assert.equal(linkLabel(link('https://www.youtube.com/watch?v=a')), 'youtube.com/watch?v=a');
  assert.equal(linkLabel(link('https://a/', { title: 'A talk' })), 'A talk');
  const window = (item) => linkPicture(item, '', true);
  assert.equal(window(link('https://www.youtube.com/watch?v=AAAAAAAAAAA')), 'https://i.ytimg.com/vi/AAAAAAAAAAA/hqdefault.jpg');
  assert.equal(window(link('https://www.youtube.com/watch?v=AAAAAAAAAAA', { thumbnail: 'https://a.example/t.jpg' })), 'https://a.example/t.jpg');
  assert.equal(window(link('https://a/')), null);
});

test('a link\'s picture loads in a page only from that page\'s own site; in the window from any public one', () => {
  const video = link('https://www.youtube.com/watch?v=AAAAAAAAAAA');
  const other = link('https://a.example/x', { thumbnail: 'https://tracker.example/t.jpg' });
  const own = link('https://b.example/x', { thumbnail: 'https://b.example/t.jpg' });
  const router = link('https://a.example/y', { thumbnail: 'http://192.168.1.1/admin.png' });
  // In a page: another site's picture would tell it what is queued and that the user is here.
  assert.equal(linkPicture(other, 'https://b.example/page', false), null);
  assert.equal(linkPicture(own, 'https://b.example/page', false), 'https://b.example/t.jpg');
  // YouTube's thumbnails on YouTube's own pages; not on another site's.
  assert.equal(linkPicture(video, 'https://www.youtube.com/watch?v=BBBBBBBBBBB', false), 'https://i.ytimg.com/vi/AAAAAAAAAAA/hqdefault.jpg');
  assert.equal(linkPicture(video, 'https://b.example/page', false), null);
  // In the window (anonymous): any public picture, but none on the local network unless the tab is that same page's site.
  assert.equal(linkPicture(other, 'https://b.example/page', true), 'https://tracker.example/t.jpg');
  assert.equal(linkPicture(router, '', true), null, 'a tab with no web page: the local block is off, so the queue holds back');
  assert.equal(linkPicture(router, 'https://b.example/page', true), null);
  assert.equal(linkPicture(router, 'http://192.168.1.1/', true), 'http://192.168.1.1/admin.png');
  assert.equal(linkPicture(link('http://[::1]:8000/x', { thumbnail: 'http://localhost:8000/t.jpg' }), '', true), null);
});

test('the Reader\'s page for a link, in the extension with the id set; none for what is no id', () => {
  assert.equal(readerUrl(` ${READER_ID_DEFAULT} `, 'https://a.example/x?y=1&z=2#h'), `chrome-extension://${READER_ID_DEFAULT}/reader.html?url=https%3A%2F%2Fa.example%2Fx%3Fy%3D1%26z%3D2%23h`);
  for (const id of ['', 'not an id', 'a'.repeat(31), 'q'.repeat(32), `${'a'.repeat(32)}/x`]) assert.equal(readerUrl(id, 'https://a.example/'), null, id);
});
