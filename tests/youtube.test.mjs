// YouTube's addresses: which video a thumbnail is of, which of its pictures are the
// site's own, and what a googlevideo.com stream address says about the stream.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const load = async entry => {
  const result = await build({ entryPoints: [entry], bundle: true, write: false, platform: 'node', format: 'esm' });
  return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
};
const { thumbnailVideoId, isYouTubeChrome, googleVideoStream, samePage } = await load('src/lib/youtube.ts');
const { isOfPage } = await load('src/lib/library/filter.ts');

test('every thumbnail of a video names that video', () => {
  for (const url of [
    'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
    'https://i.ytimg.com/vi/dQw4w9WgXcQ/hq720.jpg?sqp=-oaymwEcCNAFEJQDSFXyq4qpAw4IARUAAIhCGAFwAcABBg==&rs=AOn4CLB',
    'https://i9.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg',
    'https://i.ytimg.com/vi_webp/dQw4w9WgXcQ/maxresdefault.webp',
    'https://i.ytimg.com/vi/dQw4w9WgXcQ/oardefault.jpg?sqp=x',
  ]) assert.equal(thumbnailVideoId(url), 'dQw4w9WgXcQ', url);
  for (const url of [
    'https://i.ytimg.com/sb/dQw4w9WgXcQ/storyboard3_L2/M0.jpg?sqp=x',
    'https://i.ytimg.com/an_webp/dQw4w9WgXcQ/mqdefault_6s.webp?du=3000',
    'https://example.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
  ]) assert.equal(thumbnailVideoId(url), null, url);
});

test('the site\'s own pictures are told apart from media', () => {
  for (const url of [
    'https://yt3.ggpht.com/ytc/AIdro_abc=s88-c-k-c0x00ffffff-no-rj',
    'https://yt3.ggpht.com/emoji=s48',
    'https://yt3.googleusercontent.com/abc=s176-c-k',
    'https://i.ytimg.com/sb/dQw4w9WgXcQ/storyboard3_L1/M0.jpg',
    'https://i.ytimg.com/an_webp/dQw4w9WgXcQ/mqdefault_6s.webp',
    'https://www.gstatic.com/youtube/img/branding/logo.png',
  ]) assert.ok(isYouTubeChrome(url), url);
  for (const url of [
    'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
    'https://yt3.ggpht.com/community-post-image=s1080',
    'https://example.com/avatar=s88',
  ]) assert.ok(!isYouTubeChrome(url), url);
});

test('a googlevideo stream says its quality, kind and expiry', () => {
  const stream = (itag, mime, expire = 1800000000) =>
    `https://rr3---sn-abc.googlevideo.com/videoplayback?expire=${expire}&itag=${itag}&mime=${encodeURIComponent(mime)}&id=o-xyz`;
  assert.deepEqual(googleVideoStream(stream(137, 'video/mp4')), { kind: 'video', label: '1080p', expiresAt: 1800000000000 });
  assert.equal(googleVideoStream(stream(18, 'video/mp4')).label, '360p + sound');
  assert.deepEqual(googleVideoStream(stream(251, 'audio/webm')), { kind: 'audio', label: 'audio 160k', expiresAt: 1800000000000 });
  assert.equal(googleVideoStream(stream(999, 'audio/mp4')).label, 'audio');
  assert.equal(googleVideoStream(stream(999, 'video/webm')).label, 'video');
  assert.equal(googleVideoStream('https://example.com/videoplayback?itag=18'), null);
});

test('an Instagram post is one page however it is written; other pages as pageKey has them', () => {
  const post = 'https://www.instagram.com/p/DZeEH5Hs19_/';
  for (const other of ['https://www.instagram.com/reel/DZeEH5Hs19_', 'https://www.instagram.com/reels/DZeEH5Hs19_/', 'https://www.instagram.com/someone/p/DZeEH5Hs19_/',
    'https://www.instagram.com/p/DZeEH5Hs19_/?img_index=2', 'https://instagram.com/tv/DZeEH5Hs19_/']) assert.ok(samePage(post, other), other);
  assert.ok(!samePage(post, 'https://www.instagram.com/p/OTHERcode1/'));
  assert.ok(!samePage(post, 'https://example.com/p/DZeEH5Hs19_/'), 'another site\'s /p/ is no Instagram post');
  assert.ok(samePage('https://example.com/a/', 'https://example.com/a#top'));
  assert.ok(!samePage('https://www.instagram.com/someone/', 'https://www.instagram.com/other/'));
  // re-dl's "this page": a bare photo, whose address names its post, is of that post's page as a reel or a slide.
  const photo = 'https://scontent-x.cdninstagram.com/v/t51.2885-15/1.jpg?ig_cache_key=MzkxNzU4Njg2MDQxMzc3MTY0Nw%3D%3D.3-ccb7-5&oh=1';
  const item = { mediaUrl: photo, postUrl: photo };
  assert.ok(isOfPage(item, 'https://www.instagram.com/reel/DZeEH5Hs19_') && isOfPage(item, 'https://www.instagram.com/p/DZeEH5Hs19_/?img_index=2'));
});

test('the page\'s video is the one the page plays, on a video\'s page only', async () => {
  const { pageKey } = await load('src/lib/youtube.ts');
  const { isPageVideo } = await load('src/lib/pageVideo.ts');
  const watch = pageKey('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=RD1&t=30s');
  assert.equal(isPageVideo({ linkUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }, watch), true);
  assert.equal(isPageVideo({ linkUrl: 'https://www.youtube.com/watch?v=AAAAAAAAAAA' }, watch), false, 'a suggested video');
  assert.equal(isPageVideo({}, watch), false);
  assert.equal(isPageVideo({ linkUrl: 'https://site.test/a' }, pageKey('https://site.test/a')), false, 'not on other sites');
});

test('a download says what it is and how large before it starts', async () => {
  const { describeDownload } = await load('src/lib/ytDlp.ts');
  assert.equal(describeDownload({ size: 84 * 1024 * 1024, quality: '1080p', ext: 'mp4' }), '1080p mp4 · 84 MB');
  assert.equal(describeDownload({ size: 3.5 * 1024 * 1024 * 1024, quality: '2160p' }), '2160p · 3.5 GB');
  assert.equal(describeDownload({ size: 2.25 * 1024 * 1024 }), '2.3 MB');
  assert.equal(describeDownload({ quality: '720p', ext: 'webm' }), '720p webm · size unknown');
  assert.equal(describeDownload({}), 'size unknown');
});
