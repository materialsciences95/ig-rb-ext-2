// A reel's picture and sound (served as separate streams) are one entry: in what the
// Instagram engine lists, and in every export, also of lists saved with them apart.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const load = async entry => {
  const result = await build({ entryPoints: [entry], bundle: true, write: false, platform: 'node', format: 'esm' });
  return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
};
const { MediaCollection } = await load('src/lib/capture/MediaCollection.ts');
const { bundled, exportContent } = await load('src/lib/library/export.ts');

// Instagram's CDN describes each file in its `efg` parameter: encoding, bitrate, and the asset it renders.
const stream = (name, tag, bitrate, asset) => `https://scontent.cdninstagram.com/o1/v/t16/f2/m69/${name}.mp4?efg=${
  Buffer.from(JSON.stringify({ vencode_tag: tag, bitrate, xpv_asset_id: asset })).toString('base64')}&_nc_ht=scontent.cdninstagram.com`;
const video = (name, bitrate, asset = 111) => stream(name, 'xpv_progressive.INSTAGRAM.CLIPS.C3.720.dash_baseline_1_v1', bitrate, asset);
const sound = (name, bitrate, asset = 111) => stream(name, 'xpv_progressive.INSTAGRAM.CLIPS.C3.dash_ln_heaac_vbr3_audio', bitrate, asset);
const POST = 'https://www.instagram.com/reel/ABC123/';

test('the engine lists a reel once: its best video, carrying its best sound', () => {
  const collection = new MediaCollection(() => {}, () => {});
  collection.addMedia(POST, sound('low-sound', 48000));
  collection.addMedia(POST, video('video-sd', 400000));
  collection.addMedia(POST, sound('high-sound', 96000));
  collection.addMedia(POST, video('video-hd', 1200000));
  const items = collection.getMediaItems();
  assert.equal(items.length, 1);
  assert.match(items[0].mediaUrl, /video-hd/);
  assert.match(items[0].audioUrl, /high-sound/);
});

test('streams the asset ID does not tie are still paired by their post; an extra sound stays its own entry', () => {
  const collection = new MediaCollection(() => {}, () => {});
  collection.addMedia(POST, video('video', 800000, 1));
  collection.addMedia(POST, sound('its-sound', 64000, 2));
  assert.deepEqual(collection.getMediaItems().map(item => [item.isVideo, !!item.audioUrl]), [[true, true]]);

  collection.addMedia('https://www.instagram.com/reel/OTHER/', sound('lone-sound', 64000, 3));
  const lone = collection.getMediaItems().find(item => item.isAudio);
  assert.match(lone.mediaUrl, /lone-sound/);
});

test('a video\'s cover is on the video\'s card once the video is found, and a picture of the post until then', () => {
  const picture = id => `https://scontent.cdninstagram.com/v/t51.82787-15/${id}_n.jpg?stp=dst-jpg_e15&_nc_ht=scontent.cdninstagram.com`;
  let published = 0;
  const collection = new MediaCollection(() => {}, () => { published++; });
  collection.addMedia(POST, picture(7001));
  collection.addMedia(POST, picture(7002)); // another slide: a picture, no cover
  const before = published;
  collection.noteCover(picture(7001));
  assert.equal(published, before + 1, 'a cover noted is published');
  collection.noteCover(picture(7001));
  assert.equal(published, before + 1, 'once');
  // No video yet: the cover is all there is of it.
  assert.deepEqual(collection.getMediaItems().map(item => item.mediaUrl), [picture(7001), picture(7002)]);
  assert.deepEqual(collection.getFoldedCovers(), []);

  collection.addMedia(POST, video('the-reel', 800000));
  const items = collection.getMediaItems();
  assert.deepEqual(items.map(item => [item.isVideo, item.mediaUrl.match(/the-reel|\d+_n/)[0], item.thumbnailUrl]),
    [[false, '7002_n', undefined], [true, 'the-reel', picture(7001)]], 'the video carries its cover; the other slide stays');
  assert.deepEqual(collection.getFoldedCovers(), [{ postUrl: POST, mediaUrl: picture(7001) }], 'the cover listed before is what the detected list takes back');

  // Two covers and one video (a second video slide not found yet): which cover is the video's isn't told, so none is taken.
  collection.noteCover(picture(7002));
  assert.deepEqual(collection.getMediaItems().map(item => [item.isVideo, item.thumbnailUrl]), [[false, undefined], [false, undefined], [true, undefined]]);
  assert.deepEqual(collection.getFoldedCovers(), []);
  // Both videos found: both covers are on cards, though not told apart.
  collection.addMedia(POST, video('second-reel', 800000, 222));
  assert.deepEqual(collection.getMediaItems().map(item => [item.isVideo, item.thumbnailUrl]), [[true, undefined], [true, undefined]]);
  assert.equal(collection.getFoldedCovers().length, 2);
});

test('an export folds each sound into its video, also for lists that kept them apart', () => {
  const base = { postUrl: POST, source: 'instagram', username: 'someone' };
  const items = [
    // As saved now: one entry.
    { ...base, mediaUrl: 'https://cdn.test/a.mp4', isVideo: true, audioUrl: 'https://cdn.test/a-sound.mp4' },
    { ...base, mediaUrl: 'https://cdn.test/a-sound.mp4', isVideo: false, isAudio: true, videoUrl: 'https://cdn.test/a.mp4' },
    // As saved before: the sound names its video, the video names nothing.
    { ...base, mediaUrl: 'https://cdn.test/b.mp4', isVideo: true },
    { ...base, mediaUrl: 'https://cdn.test/b-sound.mp4', isVideo: false, isAudio: true, videoUrl: 'https://cdn.test/b.mp4' },
    // A sound whose video is not in the list stays.
    { ...base, mediaUrl: 'https://cdn.test/c-sound.mp4', isVideo: false, isAudio: true, videoUrl: 'https://cdn.test/c.mp4' },
  ];
  assert.deepEqual(bundled(items).map(item => [item.mediaUrl, item.audioUrl]), [
    ['https://cdn.test/a.mp4', 'https://cdn.test/a-sound.mp4'],
    ['https://cdn.test/b.mp4', 'https://cdn.test/b-sound.mp4'],
    ['https://cdn.test/c-sound.mp4', undefined],
  ]);
  const json = JSON.parse(exportContent(items, 'json'));
  assert.equal(json.length, 3);
  assert.deepEqual(Object.keys(json[1]).slice(0, 2), ['mediaUrl', 'postUrl']);
  assert.equal(json[1].audioUrl, 'https://cdn.test/b-sound.mp4');
  assert.equal(exportContent(items, 'text').split('\n').length, 5, 'every file once in a URL list');
});

// M7 (deep review of 4.101.0): the maps beside seenUrls are capped too, the oldest post going first
// with what is known of it, and the page's own resource timings are never cleared.
test('the engine keeps at most 2,000 posts and their details, and leaves the page\'s timings alone', () => {
  let cleared = 0;
  const original = performance.clearResourceTimings;
  performance.clearResourceTimings = () => { cleared++; };
  try {
    const collection = new MediaCollection(() => {}, () => {});
    for (let i = 0; i < 2500; i++) {
      const post = `https://www.instagram.com/p/P${i}/`;
      collection.setPostUsername(post, `user${i}`);
      collection.setPostDetails(post, { caption: `post ${i}` });
      collection.addMedia(post, video(`v${i}`, 400000, 5000 + i));
    }
    const items = collection.getMediaItems();
    assert.equal(items.length, 2000, 'the newest 2,000 posts');
    assert.equal(items[0].postUrl, 'https://www.instagram.com/p/P500/');
    assert.equal(items.at(-1).caption, 'post 2499');
    assert.ok(collection.postUsernames.size <= 2000 && collection.postDetails.size <= 2000, 'their names and details go with them');
    assert.equal(collection.getPostUsername('https://www.instagram.com/p/P0/'), null);
    for (let i = 0; i < 12000; i++) collection.matchVideoToAudio(sound(`s${i}`, 64000, 90000 + i), 'https://www.instagram.com/p/S/');
    assert.ok(collection.videoAudioMap.size <= 10000, `video-sound pairs capped (${collection.videoAudioMap.size})`);
    collection.clear();
    assert.equal(cleared, 0, 'performance.clearResourceTimings is never called');
  } finally {
    performance.clearResourceTimings = original;
  }
});
