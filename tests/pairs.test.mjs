import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const load = async entry => {
  const result = await build({ entryPoints: [entry], bundle: true, write: false, platform: 'node', format: 'esm',
    plugins: [{ name: 'no-store', setup(b) { b.onResolve({ filter: /\/store$/ }, () => ({ path: 'store', namespace: 'no-store' })); b.onLoad({ filter: /.*/, namespace: 'no-store' }, () => ({ contents: '' })); } }] });
  return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
};
const { imageKey, pairUp } = await load('src/lib/library/pairs.ts');
const model = await load('src/lib/library/model.ts');

const LIST = 'https://site.test/gallery';
const PAGE = 'https://site.test/photo/2041';
const picture = (url, postUrl, fields = {}) => ({ mediaUrl: url, postUrl, source: 'gallery', isVideo: false, username: null, ...fields });
const thumb = picture('https://thumbs.site.test/t/IMG_2041_thumb.jpg', LIST, { linkUrl: PAGE });
const full = picture('https://i.site.test/full/IMG_2041-1600x1200.webp', PAGE);

test('an image key is the site and the file name without its size words', () => {
  assert.equal(imageKey(thumb.mediaUrl), 'site.test/img_2041');
  assert.equal(imageKey(full.mediaUrl), 'site.test/img_2041');
  assert.equal(imageKey('https://cdn.site.co.uk/a/photo_88123@2x.png'), 'site.co.uk/photo_88123');
  // Too plain to name one picture: no digit, or too short.
  assert.equal(imageKey('https://site.test/cover.jpg'), undefined);
  assert.equal(imageKey('https://site.test/a1.jpg'), undefined);
});

test('a thumbnail pairs with the picture of its name, wherever that was found', () => {
  const elsewhere = { ...full, postUrl: 'https://site.test/search' };
  const other = picture('https://i.site.test/full/IMG_9999.jpg', PAGE);
  const [t, f, o] = pairUp([thumb, elsewhere, other]);
  assert.equal(t.sizeGroup, f.sizeGroup);
  assert.equal(f.linkUrl, PAGE);
  assert.ok(f.sizeRank < (t.sizeRank ?? 0), 'the full picture ranks first');
  assert.equal(o, other);
});

test('a thumbnail pairs with the picture its page is about, else with nothing on that page', () => {
  const main = picture('https://i.site.test/u/a8f3.jpg', PAGE, { pageImage: true });
  const aside = picture('https://i.site.test/u/b7e2.jpg', PAGE);
  const shown = pairUp([{ ...thumb, mediaUrl: 'https://thumbs.site.test/t/x1.jpg' }, main, aside]);
  assert.equal(shown[1].linkUrl, PAGE);
  assert.equal(shown[0].sizeGroup, shown[1].sizeGroup);
  assert.equal(shown[2].sizeGroup, undefined);
  // Without the page's picture marked, nothing on the page is singled out.
  const plain = [{ ...thumb, mediaUrl: 'https://thumbs.site.test/t/x1.jpg' }, { ...main, pageImage: undefined }, aside];
  assert.deepEqual(pairUp(plain), plain);
});

test('a picture claimed by two pages, or two pictures by one, stay unpaired', () => {
  const second = { ...thumb, mediaUrl: 'https://thumbs.site.test/t/IMG_2041_small.jpg', linkUrl: 'https://site.test/photo/other' };
  assert.equal(pairUp([thumb, second, full])[2].linkUrl, undefined);
  const twin = picture('https://i.site.test/orig/IMG_2041.jpg', PAGE);
  assert.equal(pairUp([thumb, full, twin])[1].linkUrl, undefined);
  // Videos and Instagram media are not pictures to pair.
  assert.equal(pairUp([thumb, { ...full, isVideo: true }])[1].linkUrl, undefined);
  assert.equal(pairUp([thumb, { ...full, source: 'instagram' }])[1].linkUrl, undefined);
});

test('saved, a thumbnail and its full picture are one item of the page, holding the full picture, in either order', () => {
  // The thumbnail first: the full picture takes its place (as the detected list sends it, linked).
  const [, linkedFull] = pairUp([thumb, full]);
  let state = model.applyAction(model.emptyLibrary(), { type: 'save', items: [thumb] });
  // Shown saved in the size saved only.
  assert.equal(model.savedLookup(state.saved)(linkedFull), undefined);
  state = model.applyAction(state, { type: 'save', items: [linkedFull] });
  assert.deepEqual(state.saved.map(item => [item.id, item.mediaUrl, item.linkUrl]), [[`page:${PAGE}`, full.mediaUrl, PAGE]]);
  // Even unlinked (the thumbnail no longer in the detected list), the full picture lands there.
  state = model.applyAction(model.applyAction(model.emptyLibrary(), { type: 'save', items: [thumb] }), { type: 'save', items: [full] });
  assert.deepEqual(state.saved.map(item => [item.id, item.mediaUrl]), [[`page:${PAGE}`, full.mediaUrl]]);
  // The full picture first: the thumbnail brings the page, the full picture stays.
  state = model.applyAction(model.emptyLibrary(), { type: 'save', items: [full] });
  state = model.applyAction(state, { type: 'save', items: [thumb] });
  assert.deepEqual(state.saved.map(item => [item.id, item.mediaUrl, item.linkUrl, item.postUrl]), [[`page:${PAGE}`, full.mediaUrl, PAGE, PAGE]]);
  // Two pictures of the name saved: which one is the thumbnail's is open, so it is saved on its own.
  state = model.applyAction(model.emptyLibrary(), { type: 'save', items: [full, picture('https://i.site.test/orig/IMG_2041.jpg', 'https://site.test/x')] });
  state = model.applyAction(state, { type: 'save', items: [thumb] });
  assert.equal(state.saved.length, 3);
});

test('the detected-only page picture mark is not saved', () => {
  const state = model.applyAction(model.emptyLibrary(), { type: 'save', items: [{ ...full, pageImage: true }] });
  assert.equal(state.saved[0].pageImage, undefined);
});

// 4.56.0: a thumbnail seen on a page gives its saved item the page it links to (`link`, ThumbnailSaver useLinkCheck).
const OTHER = 'https://site.test/photo/7777';
const savedOnly = item => model.applyAction(model.emptyLibrary(), { type: 'save', items: [item] });

test('a saved picture with no link takes the one a thumbnail of it links to, and becomes that page', () => {
  // As builds before 4.56 saved it: the page it was found on, no link.
  let state = savedOnly(picture(thumb.mediaUrl, LIST));
  const [held] = state.saved;
  assert.equal(held.id, `file:${thumb.mediaUrl}`);
  state = model.applyAction(state, { type: 'link', id: held.id, linkUrl: PAGE });
  assert.equal(state.saved.length, 1);
  assert.equal(state.saved[0].linkUrl, PAGE);
  assert.equal(state.saved[0].postUrl, LIST, 'the page it was found on stays');
  assert.equal(state.saved[0].id, model.savedId(state.saved[0]));
  assert.ok(state.saved[0].id.startsWith('page:'));
  // Seen again linking there: nothing changes.
  assert.equal(model.applyAction(state, { type: 'link', id: state.saved[0].id, linkUrl: PAGE }), state);
});

test('a saved picture seen linking elsewhere takes the new link, and the user can switch back', () => {
  // 4.128.1: the link just found wins ("prioritize new detections always"); the old one is offered.
  const found = model.applyAction(savedOnly(thumb), { type: 'link', id: savedOnly(thumb).saved[0].id, linkUrl: OTHER });
  assert.deepEqual([found.saved[0].linkUrl, found.saved[0].linkSuggestion], [OTHER, PAGE]);
  assert.equal(found.saved[0].id, model.savedId(found.saved[0]));
  // The old page seen again: nothing changes (no flip-flop).
  assert.equal(model.applyAction(found, { type: 'link', id: found.saved[0].id, linkUrl: PAGE }), found);
  // X's, or a post's own video, keep their post's link: only offered another.
  const post = picture(thumb.mediaUrl, LIST, { linkUrl: 'https://x.com/someone/status/123' });
  const offered = model.applyAction(savedOnly(post), { type: 'link', id: savedOnly(post).saved[0].id, linkUrl: OTHER });
  assert.deepEqual([offered.saved[0].linkUrl, offered.saved[0].linkSuggestion], [post.linkUrl, OTHER]);
});

test('the user switches a saved picture\'s link, and keeping one declines the other', () => {
  let state = savedOnly(thumb);
  const id = state.saved[0].id;
  state = model.applyAction(state, { type: 'link', id, linkUrl: OTHER, chosen: true });
  assert.equal(state.saved[0].linkUrl, OTHER);
  assert.equal(state.saved[0].linkSuggestion, PAGE);
  assert.equal(state.saved[0].id, model.savedId(state.saved[0]));
  // Keeping the current one declines the other, which is not offered again.
  const switched = state.saved[0].id;
  state = model.applyAction(state, { type: 'link', id: switched, linkUrl: OTHER, chosen: true });
  assert.equal(state.saved[0].linkSuggestion, undefined);
  assert.equal(state.saved[0].linkDeclined, PAGE);
  assert.equal(model.applyAction(state, { type: 'link', id: switched, linkUrl: PAGE }), state);
});

test('a video linked to the page it was found on (a hover preview, before 4.118.0) takes its thumbnail\'s link', () => {
  const preview = { mediaUrl: 'https://cdn.site.test/v/p8008.webm', postUrl: LIST, linkUrl: LIST, source: 'gallery', isVideo: true, username: null };
  let state = savedOnly(preview);
  state = model.applyAction(state, { type: 'link', id: state.saved[0].id, linkUrl: PAGE });
  assert.equal(state.saved[0].linkUrl, PAGE, 'switched without asking');
  assert.equal(state.saved[0].linkSuggestion, LIST, 'the old link offered, to switch back');
  assert.equal(state.saved[0].id, model.savedId(state.saved[0]));
  // Switched back by the user, it stays.
  const back = model.applyAction(state, { type: 'link', id: state.saved[0].id, linkUrl: LIST, chosen: true });
  assert.equal(back.saved[0].linkUrl, LIST);
  assert.equal(model.applyAction(back, { type: 'link', id: back.saved[0].id, linkUrl: PAGE }), back);
  // The page another saved item is (the card's picture, saved too): offered, not switched, as any other link.
  let both = model.applyAction(savedOnly(preview), { type: 'save', items: [picture('https://cdn.site.test/t/p8008.jpg', LIST, { linkUrl: PAGE })] });
  const webm = both.saved.find(item => item.isVideo);
  both = model.applyAction(both, { type: 'link', id: webm.id, linkUrl: PAGE });
  assert.deepEqual([both.saved.find(item => item.isVideo).linkUrl, both.saved.find(item => item.isVideo).linkSuggestion], [LIST, PAGE]);
  // A video standing for its page's own (pageVideo) is only offered the link.
  for (const other of [{ ...preview, pageVideo: true }]) {
    const offered = model.applyAction(savedOnly(other), { type: 'link', id: savedOnly(other).saved[0].id, linkUrl: PAGE });
    assert.deepEqual([offered.saved[0].linkUrl, offered.saved[0].linkSuggestion], [LIST, PAGE]);
  }
});

test('a link never makes a saved item the page another saved item is', () => {
  const other = picture('https://i.site.test/u/zz99123.jpg', LIST, { linkUrl: PAGE });
  let state = model.applyAction(savedOnly(other), { type: 'save', items: [picture(thumb.mediaUrl, LIST)] });
  const bare = state.saved.find(item => !item.linkUrl);
  assert.equal(model.applyAction(state, { type: 'link', id: bare.id, linkUrl: PAGE }), state);
  // Nor does the user's switch.
  state = model.applyAction(state, { type: 'link', id: bare.id, linkUrl: OTHER });
  const linked = state.saved.find(item => item.linkUrl === OTHER);
  state = model.applyAction(state, { type: 'link', id: linked.id, linkUrl: PAGE });
  assert.equal(model.applyAction(state, { type: 'link', id: linked.id, linkUrl: PAGE, chosen: true }), state);
  // Instagram's items are their post, never a link.
  const ig = savedOnly({ mediaUrl: 'https://scontent.cdninstagram.com/v/a_n.jpg', postUrl: 'https://www.instagram.com/p/X1/', source: 'instagram', isVideo: false, username: null });
  assert.equal(model.applyAction(ig, { type: 'link', id: ig.saved[0].id, linkUrl: PAGE }), ig);
});

test('a file name\'s long numbers are what a card names its item by', () => {
  assert.deepEqual(model.fileNumbers('https://cdn.site.test/thumbs/static4/1/54/545/463364364334-preview.webm'), ['463364364334']);
  assert.deepEqual(model.fileNumbers('https://cdn.site.test/123456/clip-12345.webm'), [], 'not the folders\', nor short numbers');
  assert.deepEqual(model.fileNumbers('not a url'), []);
  // A picture of the item is filed under its number.
  assert.deepEqual(model.pathNumbers('https://cdn.site.test/thumbs/1/24/142/54356778/8_240.jpg?t=1732838400'), ['54356778']);
  assert.deepEqual(model.pathNumbers('https://cdn.site.test/thumbs/20241128/8_240.jpg'), []);
  // Dates and times are on other cards too (a folder's day, a cache-buster): not an item's number.
  assert.deepEqual(model.fileNumbers('https://cdn.site.test/p/clip_20241128_1732838400_1732838400123_17675047.webm'), ['17675047']);
});

test('a video saved again from another link is the same item, with the new link', () => {
  const webm = { mediaUrl: 'https://cdn.site.test/v/54356778-preview.webm', postUrl: LIST, source: 'gallery', isVideo: true, username: null };
  let state = savedOnly({ ...webm, linkUrl: LIST });
  state = model.applyAction(state, { type: 'save', items: [{ ...webm, linkUrl: PAGE }] });
  assert.equal(state.saved.length, 1);
  assert.deepEqual([state.saved[0].linkUrl, state.saved[0].linkSuggestion, state.saved[0].id], [PAGE, LIST, model.savedId(state.saved[0])]);
});

test('a card\'s picture and its preview saved one after the other are one video card, the picture its poster', () => {
  const jpg = { mediaUrl: 'https://cdn.site.test/thumbs/1/24/142/54356778/8_240.jpg', postUrl: LIST, linkUrl: PAGE, source: 'gallery', isVideo: false, username: null, width: 240, height: 160 };
  const webm = { ...jpg, mediaUrl: 'https://cdn.site.test/thumbs/1/124/142/54356778/54356778-preview.webm', isVideo: true, width: undefined, height: undefined };
  for (const [first, then] of [[jpg, webm], [webm, jpg]]) {
    const state = model.applyAction(savedOnly(first), { type: 'save', items: [then] });
    assert.equal(state.saved.length, 1);
    assert.deepEqual([state.saved[0].mediaUrl, state.saved[0].isVideo, state.saved[0].thumbnailUrl, state.saved[0].width],
      [webm.mediaUrl, true, jpg.mediaUrl, undefined]);
  }
});
