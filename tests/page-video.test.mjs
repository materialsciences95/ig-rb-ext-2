// A page's video read from what the page says of itself: a JSON-LD VideoObject, a player set up
// in a script, a frame that is another site's player; and what its card can do by its addresses.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const result = await build({ entryPoints: ['src/lib/pageVideo.ts'], bundle: true, write: false, platform: 'node', format: 'esm' });
const { jsonLdVideo, scriptVideo, isPlayerFrame, videoKind, isPageVideo, isStreamUrl } =
  await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);

test('JSON-LD: the page\'s own VideoObject, not the related videos it lists', () => {
  const own = { '@type': 'VideoObject', name: 'The clip', contentUrl: 'https://cdn.test/clip.mp4', embedUrl: 'https://site.test/embed/1',
    thumbnailUrl: ['https://cdn.test/clip.jpg', 'https://cdn.test/clip-small.jpg'] };
  const related = { '@type': 'ItemList', itemListElement: [{ '@type': 'VideoObject', name: 'Another', contentUrl: 'https://cdn.test/other.mp4' }] };
  assert.deepEqual(jsonLdVideo([related, own]), { contentUrl: 'https://cdn.test/clip.mp4', embedUrl: 'https://site.test/embed/1', thumbnail: 'https://cdn.test/clip.jpg', name: 'The clip' });
  assert.equal(jsonLdVideo(related), undefined, 'a list of other videos is not the page\'s');
  assert.equal(jsonLdVideo({ '@context': 'https://schema.org', '@graph': [{ '@type': 'WebPage' }, own] }).name, 'The clip', 'in an @graph');
  assert.equal(jsonLdVideo({ '@type': 'NewsArticle', video: { '@type': ['VideoObject'], name: 'In the article', thumbnailUrl: { url: 'https://cdn.test/a.jpg' } } }).thumbnail,
    'https://cdn.test/a.jpg', 'an article\'s own video, its thumbnail as an ImageObject');
  assert.equal(jsonLdVideo({ '@type': 'Article' }), undefined);
  assert.equal(jsonLdVideo(null), undefined);
});

test('a script that sets up a player names its file or stream, and its picture; other scripts nothing', () => {
  assert.deepEqual(scriptVideo('jwplayer("p").setup({ file: "https://cdn.test/v/master.m3u8", image: "https://cdn.test/v/poster.jpg" });', 'https://site.test/watch/1'),
    { file: undefined, stream: 'https://cdn.test/v/master.m3u8', cover: 'https://cdn.test/v/poster.jpg' });
  assert.deepEqual(scriptVideo('var player = videojs("v"); player.src({ src: "/media/clip.mp4" }); // poster: "/media/clip.jpg"', 'https://site.test/watch/1'),
    { file: 'https://site.test/media/clip.mp4', stream: undefined, cover: 'https://site.test/media/clip.jpg' }, 'relative addresses, as the page resolves them');
  assert.equal(scriptVideo('{"hls":"https:\\/\\/cdn.test\\/a\\/index.m3u8?token=1\\u00262","plyr":true}', 'https://site.test/').stream,
    'https://cdn.test/a/index.m3u8?token=1&2', 'JSON escapes undone');
  assert.equal(scriptVideo('const related = ["https://cdn.test/other.mp4"];', 'https://site.test/'), undefined, 'no player named');
  assert.equal(scriptVideo('jwplayer("p").setup({ playlist: "/feed.json" })', 'https://site.test/'), undefined, 'a player but no media');
});

test('a frame is another site\'s player when its address says so', () => {
  assert.equal(isPlayerFrame('https://player.vimeo.com/video/123?h=abc', 640, 360), true);
  assert.equal(isPlayerFrame('https://iframe.mediadelivery.net/embed/1/abc', 300, 300), true, 'known players at any proportions');
  assert.equal(isPlayerFrame('https://video.example/embed/77', 640, 360), true, 'an embed of a video\'s proportions');
  assert.equal(isPlayerFrame('https://ads.example/embed/77', 300, 250), false, 'an advert\'s box');
  assert.equal(isPlayerFrame('https://comments.example/thread?id=1', 640, 360), false);
  assert.equal(isPlayerFrame('about:blank', 640, 360), false);
});

test('what a page\'s video card can do, by its addresses', () => {
  assert.equal(videoKind({ mediaUrl: 'https://cdn.test/clip.mp4', isVideo: true }), 'file');
  assert.equal(videoKind({ mediaUrl: 'https://cdn.test/poster.jpg', isVideo: true, directUrls: ['https://cdn.test/a/master.m3u8'] }), 'stream');
  assert.equal(videoKind({ mediaUrl: 'https://site.test/watch/1', isVideo: true }), 'player');
  assert.equal(isStreamUrl('https://cdn.test/a/manifest.mpd?x=1'), true);
  assert.equal(isStreamUrl('https://cdn.test/a/clip.mp4'), false);
});

test('the page\'s video is its own page\'s, marked as such or a YouTube video\'s', () => {
  assert.equal(isPageVideo({ linkUrl: 'https://site.test/watch/1', pageVideo: true }, 'https://site.test/watch/1'), true);
  assert.equal(isPageVideo({ linkUrl: 'https://site.test/watch/2', pageVideo: true }, 'https://site.test/watch/1'), false, 'found on another page');
  assert.equal(isPageVideo({ linkUrl: 'https://site.test/watch/1' }, 'https://site.test/watch/1'), false, 'a thumbnail linking here is not it');
});
