import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const result = await build({ entryPoints: ['src/lib/cdnLookup.ts'], bundle: true, write: false, platform: 'node', format: 'esm' });
const { postUrlFromCdn, cdnVideoHint, apiMedia, assetKeyOf, mediaKeyOf, isInstagramCdn, isInstagramPost } = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);

const photo = 'https://scontent-x.cdninstagram.com/v/t51.2885-15/1.jpg?stp=dst-jpg&ig_cache_key=MzkxNzU4Njg2MDQxMzc3MTY0Nw%3D%3D.3-ccb7-5&oh=1';

test('a photo address names its post (the media id in base 64, past 2^53)', () => {
  assert.equal(postUrlFromCdn(photo), 'https://www.instagram.com/p/DZeEH5Hs19_/');
  assert.equal(postUrlFromCdn(photo.replace('%3D%3D', '')), 'https://www.instagram.com/p/DZeEH5Hs19_/');
});

test('an address with no readable media id names no post', () => {
  assert.equal(postUrlFromCdn('https://scontent-x.cdninstagram.com/o1/v/t2/f2/m86/a.mp4?efg=e30'), undefined);
  assert.equal(postUrlFromCdn('https://x/y.jpg?ig_cache_key=bm90IGEgbnVtYmVy'), undefined);
  assert.equal(postUrlFromCdn('not a url'), undefined);
});

test('a video address gives its asset id, length and a loose posting window', () => {
  const efg = Buffer.from(JSON.stringify({ xpv_asset_id: 1477885620913134, duration_s: 128, vencode_tag: 'xpv_clips.dash', asset_age_days: 13 })).toString('base64');
  const oe = Math.floor(Date.parse('2025-11-02T00:00:00Z') / 1000).toString(16);
  const hint = cdnVideoHint(`https://scontent-x.cdninstagram.com/o1/v/t2/f2/m86/a.mp4?efg=${efg}&oe=${oe}`);
  assert.match(hint, /asset id 1477885620913134, 128 s, a Reel, posted 2025-10-12 to 2025-10-21\./);
  assert.equal(cdnVideoHint('https://x/a.mp4'), undefined);
});

const efgOf = info => encodeURIComponent(Buffer.from(JSON.stringify(info)).toString('base64'));
const video = (name, info, host = 'scontent-x.cdninstagram.com') => `https://${host}/o1/v/t2/f2/m86/${name}.mp4?efg=${efgOf(info)}&oh=1`;

test('every size of a video shares its asset, and its sound stream is kept apart', () => {
  assert.equal(assetKeyOf(video('a', { xpv_asset_id: 42, vencode_tag: 'xpv_clips.720' })), '42');
  assert.equal(assetKeyOf(video('b', { xpv_asset_id: 42, vencode_tag: 'dash_ln_heaac_vbr3_audio' })), '42:audio');
  assert.equal(assetKeyOf('https://scontent-x.cdninstagram.com/v/t51.2885-15/1.jpg'), undefined);
});

test('an API answer lists each video with its post (by its largest version), and only what an answer may name', () => {
  const reel = video('reel', { xpv_asset_id: 1 });
  const slide = video('slide', { xpv_asset_id: 2 });
  const answer = { data: { items: [
    { code: 'REEL_code1', product_type: 'clips', video_versions: [{ url: reel }, { url: video('small', { xpv_asset_id: 1 }) }],
      user: { profile_pic_url: 'https://scontent-x.cdninstagram.com/v/t51.2885-19/me.jpg' } },
    { code: 'Carousel1', product_type: 'carousel_container', carousel_media: [{ pk: '9', video_versions: [{ url: slide }] }] },
    { code: 'OtherHost', video_versions: [{ url: video('x', { xpv_asset_id: 3 }, 'evil.test') }] },
    { code: 'PlainHttp', video_versions: [{ url: video('y', { xpv_asset_id: 4 }).replace('https:', 'http:') }] },
    { code: 'bad/code"', video_versions: [{ url: video('z', { xpv_asset_id: 5 }) }] },
  ] } };
  assert.deepEqual(apiMedia(`for (;;);${JSON.stringify(answer)}`), [
    { postUrl: 'https://www.instagram.com/reel/REEL_code1/', mediaUrl: reel },
    { postUrl: 'https://www.instagram.com/p/Carousel1/', mediaUrl: slide },
  ]);
  // Streamed, one document per line; text that is no JSON lists nothing.
  assert.equal(apiMedia(`${JSON.stringify(answer.data.items[0])}\n${JSON.stringify(answer.data.items[1])}`).length, 2);
  assert.deepEqual(apiMedia('<html>"video_versions"</html>'), []);
});

const picture = name => `https://scontent-x.cdninstagram.com/v/t51.2885-15/${name}_n.jpg?stp=dst-jpg_e35_s640x640&oh=1`;

test('an API answer lists pictures in every size, a carousel\'s slides as its post\'s, a story as its own page', () => {
  const answer = { items: [
    { code: 'PhotoPost1', image_versions2: { candidates: [{ url: picture('big') }, { url: picture('small') }] } },
    { code: 'Carousel01', carousel_media: [{ pk: '9', image_versions2: { candidates: [{ url: picture('slide') }] } }] },
    { code: 'ReelCover1', product_type: 'clips', image_versions2: { candidates: [{ url: picture('cover') }] }, video_versions: [{ url: video('r', { xpv_asset_id: 7 }) }] },
    { code: 'StoryCode1', product_type: 'story', pk: '4024111645578676974', user: { username: 'some.one' }, image_versions2: { candidates: [{ url: picture('story') }] } },
    { code: 'StoryCode2', product_type: 'story', id: '4024111645578676975_123', user: { username: 'some.one' }, image_versions2: { candidates: [{ url: picture('story2') }] } },
    // A story's id as a JSON number has lost its last digits: no page from it.
    { product_type: 'story', pk: 4024111645578676976, user: { username: 'some.one' }, image_versions2: { candidates: [{ url: picture('lost') }] } },
  ] };
  assert.deepEqual(apiMedia(JSON.stringify(answer)), [
    { postUrl: 'https://www.instagram.com/p/PhotoPost1/', mediaUrl: picture('big') },
    { postUrl: 'https://www.instagram.com/p/PhotoPost1/', mediaUrl: picture('small') },
    { postUrl: 'https://www.instagram.com/p/Carousel01/', mediaUrl: picture('slide') },
    { postUrl: 'https://www.instagram.com/reel/ReelCover1/', mediaUrl: video('r', { xpv_asset_id: 7 }) },
    { postUrl: 'https://www.instagram.com/reel/ReelCover1/', mediaUrl: picture('cover') },
    { postUrl: 'https://www.instagram.com/stories/some.one/4024111645578676974/', mediaUrl: picture('story') },
    { postUrl: 'https://www.instagram.com/stories/some.one/4024111645578676975/', mediaUrl: picture('story2') },
  ]);
});

test('a find goes by a video\'s asset, else a picture\'s file name, whatever its size', () => {
  assert.equal(mediaKeyOf(video('a', { xpv_asset_id: 42 })), '42');
  assert.equal(mediaKeyOf(picture('abc')), 'file:abc_n.jpg');
  assert.equal(mediaKeyOf(picture('abc').replace('t51.2885-15', 't51.2885-15/e35').replace('s640x640', 'p1080x1080')), 'file:abc_n.jpg');
  assert.equal(mediaKeyOf('https://example.com/abc_n.jpg'), undefined);
});

test('find source is for CDN files whose page is no post', () => {
  assert.ok(isInstagramCdn(photo) && isInstagramCdn('https://video.xx.fbcdn.net/v/a.mp4'));
  assert.ok(!isInstagramCdn('https://evil.test/scontent.cdninstagram.com/a.jpg') && !isInstagramCdn('http://scontent.cdninstagram.com/a.jpg'));
  for (const post of ['https://www.instagram.com/p/ABC/', 'https://www.instagram.com/reel/ABC/', 'https://instagram.com/someone/reels/ABC/']) assert.ok(isInstagramPost(post), post);
  for (const page of ['https://www.instagram.com/feed/', 'https://www.instagram.com/someone/', photo]) assert.ok(!isInstagramPost(page), page);
});

const postUrlBuild = await build({ entryPoints: ['src/lib/capture/postUrl.ts'], bundle: true, write: false, platform: 'node', format: 'esm' });
const { storyUrlFromPath } = await import(`data:text/javascript;base64,${Buffer.from(postUrlBuild.outputFiles[0].text).toString('base64')}`);

test('a story is its own page, and its picture names no post', () => {
  assert.equal(storyUrlFromPath('/stories/shenotaverag3/4024111645578676974/'), 'https://www.instagram.com/stories/shenotaverag3/4024111645578676974/');
  assert.equal(storyUrlFromPath('/stories/highlights/17900000000000000/'), 'https://www.instagram.com/stories/highlights/17900000000000000/');
  assert.equal(storyUrlFromPath('/stories/someone/'), null);
  assert.ok(isInstagramPost('https://www.instagram.com/stories/someone/123/'));
  // A story picture, as Instagram serves it: its ig_cache_key is a story's id, no post's.
  const story = 'https://scontent-phl2-1.cdninstagram.com/v/t51.82787-15/879959420_n.jpg?stp=dst-jpg_e35_p480x480_tt6&ig_cache_key=NDAyNDExMTY0NTU3ODY3Njk3NA%3D%3D.3-ccb7-5&efg=eyJ2ZW5jb2RlX3RhZyI6IlNUT1JZLnhwaWRzLjEzMjAuc2RyLnJlZ3VsYXJfcGhvdG8uQzMifQ%3D%3D&oh=x';
  assert.equal(postUrlFromCdn(story), undefined);
});
