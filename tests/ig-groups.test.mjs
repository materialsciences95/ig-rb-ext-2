import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const result = await build({ entryPoints: ['src/lib/igGroups.ts'], bundle: true, write: false, platform: 'node', format: 'esm' });
const { groupInstagram, instagramKind } = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);

const efg = info => encodeURIComponent(Buffer.from(JSON.stringify(info)).toString('base64'));
const video = (name, asset, bitrate) => ({ isVideo: true,
  mediaUrl: `https://scontent-x.cdninstagram.com/o1/v/t2/f2/m86/${name}.mp4?efg=${efg({ xpv_asset_id: asset, bitrate, vencode_tag: 'xpv_progressive' })}&oh=1` });
const image = (id, size) => ({ isVideo: false,
  mediaUrl: `https://scontent-x.cdninstagram.com/v/t51.2885-15/${id}_1111_2222_n.jpg?stp=dst-jpg_e35_p${size}x${size}&oh=1` });
const on = (postUrl, media) => ({ ...media, postUrl });
const POST = 'https://www.instagram.com/p/CAROUSEL1/';
const FEED = 'https://www.instagram.com/';
const shape = entries => entries.map(entry => Array.isArray(entry) ? entry.map(item => item.mediaUrl)
  : { postUrl: entry.postUrl, media: entry.media.map(renditions => renditions.map(item => item.mediaUrl)) });

test('the renditions of one video are one entry, the best first', () => {
  const low = video('low', 111, 300000), high = video('high', 111, 1200000), other = video('other', 222, 500000);
  const entries = groupInstagram([on(FEED, low), on(FEED, other), on(FEED, high)]);
  assert.deepEqual(shape(entries), [[high.mediaUrl, low.mediaUrl], [other.mediaUrl]]);
});

test('the sizes of one image are one entry, the largest first', () => {
  const small = image(4812345678901, 640), large = image(4812345678901, 1080);
  assert.deepEqual(shape(groupInstagram([on(FEED, small), on(FEED, large)])), [[large.mediaUrl, small.mediaUrl]]);
});

test("a post's media are one group, each slide with its renditions, where the first was", () => {
  const before = on(FEED, image(9000000000001, 1080));
  const slide1 = on(POST, image(4812345678901, 1080)), slide1Small = on(POST, image(4812345678901, 640));
  const slide2 = on(POST, video('slide2', 333, 900000)), after = on(FEED, image(9000000000002, 1080));
  const entries = groupInstagram([before, slide1, after, slide2, slide1Small]);
  assert.deepEqual(shape(entries), [
    [before.mediaUrl],
    { postUrl: POST, media: [[slide1.mediaUrl, slide1Small.mediaUrl], [slide2.mediaUrl]] },
    [after.mediaUrl],
  ]);
});

test('a post with one file, or files found off any post, are not a group', () => {
  const one = [on(POST, video('a', 444, 900000)), on(POST, video('b', 444, 400000))];
  assert.deepEqual(shape(groupInstagram(one)), [[one[0].mediaUrl, one[1].mediaUrl]]);
  // A feed or a profile names no post: its media stay apart.
  const feed = [on(FEED, image(9000000000003, 1080)), on('https://www.instagram.com/someone/', image(9000000000004, 1080))];
  assert.equal(groupInstagram(feed).length, 2);
});

test("a rendition found on the feed joins its post's group, and a post's reel and p links are one post", () => {
  const fromFeed = on(FEED, video('feed', 555, 300000));
  const onReel = on('https://www.instagram.com/reel/CAROUSEL1/', video('reel', 555, 1200000));
  const slide = on(POST, image(4812345678901, 1080));
  const [entry] = groupInstagram([fromFeed, slide, onReel]);
  assert.deepEqual(shape([entry]), [{ postUrl: 'https://www.instagram.com/reel/CAROUSEL1/',
    media: [[onReel.mediaUrl, fromFeed.mediaUrl], [slide.mediaUrl]] }]);
});

test('a card names what on Instagram its media was found on', () => {
  const kind = path => instagramKind(`https://www.instagram.com/${path}`);
  assert.equal(kind('p/CAROUSEL1/'), 'Post');
  assert.equal(kind('someone/p/CAROUSEL1/'), 'Post');
  assert.equal(kind('reel/ABC123/'), 'Reel');
  assert.equal(kind('reels/ABC123/'), 'Reel');
  assert.equal(kind('stories/someone/3456789/'), 'Story');
  assert.equal(kind('stories/highlights/1789/'), 'Story');
  assert.equal(kind('someone/'), 'Profile');
  assert.equal(kind('some.one/reels/'), 'Profile');
  assert.equal(kind('someone/tagged/'), 'Profile');
  // The feed, explore, the Reels tab itself, and other sites name nothing.
  assert.equal(kind(''), undefined);
  assert.equal(kind('explore/'), undefined);
  assert.equal(kind('reels/'), undefined);
  assert.equal(kind('direct/inbox/'), undefined);
  assert.equal(instagramKind('https://site.test/someone/'), undefined);
});
