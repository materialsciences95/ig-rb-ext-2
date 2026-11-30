// TikTok's web app (src/lib/tiktok.ts): a video's own page from its handle and id, when it was posted
// from its id, and what TikTok's answers say of each video, everything a page could write checked. The
// overlay on a stand-in feed is tested in browser-tiktok.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

globalThis.location = new URL('https://www.tiktok.com/following');
const load = async entry => {
  const result = await build({ entryPoints: [entry], bundle: true, write: false, platform: 'node', format: 'esm' });
  return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
};
const { tikTokVideoPage, parseTikTokVideoPage, postedAtOf, tikTokRecords, rememberTikTok, tikTokRecord, onTikTok } = await load('src/lib/tiktok.ts');
const { isVideoFile } = await load('src/lib/pageVideo.ts');

// A made-up id posted at 2023-11-14T22:13:20Z (its top 32 bits are the second).
const ID = String((1700000000n << 32n) + 12345n);
const FILE = 'https://v16-webapp-prime.tiktok.com/video/tos/useast2a/abc/?a=1988&mime_type=video_mp4&qs=0';
const COVER = 'https://p16-sign.tiktokcdn-us.com/obj/cover.image?x-expires=1&x-signature=a';
const item = (overrides = {}) => ({
  id: ID, desc: '  A made-up caption #fyp ', createTime: 1700000000,
  author: { id: '6800000000000000001', uniqueId: 'some.maker', avatarThumb: 'https://p16-sign.tiktokcdn-us.com/avatar.jpeg' },
  video: { playAddr: FILE, downloadAddr: 'https://v16-webapp.tiktok.com/dl/?mime_type=video_mp4', cover: COVER, width: 576, height: 1024 },
  stats: { diggCount: 10812, shareCount: 725 },
  ...overrides,
});

test('a video\'s own page, built and read back', () => {
  assert.equal(tikTokVideoPage('some.maker', ID), `https://www.tiktok.com/@some.maker/video/${ID}`);
  assert.deepEqual(parseTikTokVideoPage(`https://www.tiktok.com/@some.maker/video/${ID}?is_from_webapp=1#x`), { handle: 'some.maker', id: ID });
  assert.deepEqual(parseTikTokVideoPage(`https://m.tiktok.com/@a_b/video/${ID}/`), { handle: 'a_b', id: ID });
  for (const url of [`https://www.tiktok.com/@some.maker/live`, `https://www.tiktok.com/@some.maker/photo/${ID}`, 'https://www.tiktok.com/@some.maker/video/12ab',
    `https://www.tiktok.com/@bad"handle/video/${ID}`, `http://www.tiktok.com/@some.maker/video/${ID}`, `https://tiktok.com.example/@some.maker/video/${ID}`, 'not a url'])
    assert.equal(parseTikTokVideoPage(url), null, url);
  assert.ok(onTikTok('www.tiktok.com') && onTikTok('tiktok.com') && !onTikTok('nottiktok.com') && !onTikTok('tiktok.com.example'));
});

test('when a video was posted, from its id', () => {
  assert.equal(postedAtOf(ID), '2023-11-14T22:13:20.000Z');
  assert.equal(postedAtOf('123'), undefined, 'too short for an id');
  assert.equal(postedAtOf('100000000000000000'), undefined, 'before TikTok');
  assert.equal(postedAtOf(String(BigInt(Math.floor(Date.now() / 1000) + 30 * 86400) << 32n)), undefined, 'in the future');
});

test('the videos an item list and a video page\'s rehydration data describe', () => {
  const expected = { id: ID, handle: 'some.maker', file: FILE, cover: COVER, width: 576, height: 1024, caption: 'A made-up caption #fyp',
    postedAt: '2023-11-14T22:13:20.000Z', avatarUrl: 'https://p16-sign.tiktokcdn-us.com/avatar.jpeg', likes: 10812, reposts: 725 };
  assert.deepEqual(tikTokRecords(JSON.stringify({ itemList: [item()], hasMore: true })), [expected]);
  const rehydration = { __DEFAULT_SCOPE__: { 'webapp.video-detail': { itemInfo: { itemStruct: item({ author: { uniqueId: 'some.maker', avatarThumb: { urlList: ['https://p16-sign.tiktokcdn-us.com/avatar.jpeg'] } } }) } } } };
  assert.deepEqual(tikTokRecords(JSON.stringify(rehydration)), [expected], 'the avatar as a list too');
  // Only what is there: a video without counts or a caption has none.
  assert.deepEqual(tikTokRecords(JSON.stringify({ itemList: [{ id: ID, video: { cover: COVER } }] })), [{ id: ID, cover: COVER }]);
});

test('what a page could write is checked: TikTok\'s addresses only, ids of digits, texts and counts of their type', () => {
  const hostile = item({
    id: ID, desc: { toString: 'x' }, createTime: 'soon',
    author: { uniqueId: 'a"><img>', avatarThumb: 'javascript:alert(1)' },
    video: { playAddr: 'https://evil.example/v.mp4?mime_type=video_mp4', downloadAddr: 'http://v16-webapp.tiktok.com/dl/?mime_type=video_mp4',
      cover: 'https://p16-sign.tiktokcdn-us.com:8443/c.image', originCover: 'https://user:pw@p16-sign.tiktokcdn-us.com/c.image', width: -1, height: 1.5 },
    stats: { diggCount: Infinity, shareCount: '725' },
  });
  assert.deepEqual(tikTokRecords(JSON.stringify({ itemList: [hostile] })), [{ id: ID }]);
  // A time past any date leaves the date out, not the answer.
  assert.deepEqual(tikTokRecords(JSON.stringify({ itemList: [item({ createTime: Number.MAX_SAFE_INTEGER })] }))[0].postedAt, undefined);
  assert.equal(tikTokRecords(JSON.stringify({ itemList: [item({ createTime: Number.MAX_SAFE_INTEGER })] }))[0].file, FILE);
  assert.deepEqual(tikTokRecords(JSON.stringify({ itemList: [item({ id: 'abc' }), item({ id: 1234567890123456789 }), item({ video: 'x' })] })), [], 'no id of digits, or no video');
  assert.deepEqual(tikTokRecords('not json'), []);
  // A deep answer, and a huge one, are looked at only so far, without throwing.
  assert.doesNotThrow(() => tikTokRecords('{"n":'.repeat(5000) + JSON.stringify(item()) + '}'.repeat(5000)));
  const huge = `{"filler":[${'{},'.repeat(300_000)}{}],"itemList":[${JSON.stringify(item())}]}`;
  assert.deepEqual(tikTokRecords(huge), [], 'past the 200,000 values looked at');
});

test('what is remembered: a newer answer over an older, the newest 500 videos', () => {
  rememberTikTok(JSON.stringify({ itemList: [item({ video: { cover: COVER } })] }));
  assert.equal(tikTokRecord(ID).file, undefined);
  rememberTikTok(JSON.stringify({ itemList: [item()] }));
  assert.equal(tikTokRecord(ID).file, FILE, 'the file, once an answer names it');
  rememberTikTok(JSON.stringify({ itemList: [{ id: ID, video: {} }] }));
  assert.equal(tikTokRecord(ID).file, FILE, 'an answer naming less keeps what is known');
  const ids = Array.from({ length: 600 }, (_, n) => String((1700000000n << 32n) + BigInt(n + 1)));
  rememberTikTok(JSON.stringify({ itemList: ids.map(id => ({ id, video: { cover: COVER } })) }));
  assert.equal(tikTokRecord(ids[0]), undefined, 'the oldest dropped');
  assert.ok(tikTokRecord(ids[599]));
  assert.equal(tikTokRecord(ID), undefined);
});

test('a file named by its type is a video file', () => {
  assert.ok(isVideoFile(FILE));
  assert.ok(isVideoFile('https://example.com/a.mp4?x=1'));
  assert.ok(!isVideoFile('https://example.com/a?mime_type=video_mp4x'));
  assert.ok(!isVideoFile(COVER));
});
