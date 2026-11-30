// X's in-page stores (src/tw-interceptor.js, deep review of 4.101.0 M5): one address per video, the
// largest of its files, at most 2,000 videos, and new lines appended rather than the store rewritten.
// The script alone in a made-up x.com page whose API answers name 5,000 videos in three sizes each.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from '../packages/browser-guard/testing/extensionBrowser.mjs';

const interceptor = await readFile(new URL('../src/tw-interceptor.js', import.meta.url), 'utf8');
const ANSWERS = 50, PER_ANSWER = 100;
const answer = n => JSON.stringify({ media: Array.from({ length: PER_ANSWER }, (_, i) => {
  const id = 100000 + n * PER_ANSWER + i;
  return {
    poster: `https://pbs.twimg.com/amplify_video_thumb/${id}/img/still.jpg?name=small`,
    variants: ['320x180', '1280x720', '640x360'].map(size => `https:\\/\\/video.twimg.com\\/amplify_video\\/${id}\\/vid\\/avc1\\/${size}\\/f.mp4?tag=14`),
  };
}) });

const tweet = (id, media, extra = {}) => ({ __typename: 'Tweet', rest_id: id, legacy: { id_str: id, full_text: 'Post ' + id,
  ...(media ? { extended_entities: { media } } : {}) }, ...extra });
const GRAPHQL = JSON.stringify({ data: { bookmark_timeline_v2: { timeline: { instructions: [{ type: 'TimelineAddEntries', entries: [
  { entryId: 'tweet-501', content: { itemContent: { tweet_results: { result: tweet('501', [
    { type: 'photo', media_url_https: 'https://pbs.twimg.com/media/Ph1.jpg' },
    { type: 'animated_gif', media_url_https: 'https://pbs.twimg.com/tweet_video_thumb/Gif1.jpg',
      video_info: { variants: [{ bitrate: 0, content_type: 'video/mp4', url: 'https://video.twimg.com/tweet_video/Gif1.mp4' }] } },
  ], { quoted_status_result: { result: tweet('502', [{ type: 'video', media_url_https: 'https://pbs.twimg.com/amplify_video_thumb/77/img/p.jpg',
    video_info: { variants: [
      { content_type: 'application/x-mpegURL', url: 'https://video.twimg.com/amplify_video/77/pl/list.m3u8' },
      { bitrate: 256000, content_type: 'video/mp4', url: 'https://video.twimg.com/amplify_video/77/vid/avc1/480x270/lo.mp4' },
      { bitrate: 2176000, content_type: 'video/mp4', url: 'https://video.twimg.com/amplify_video/77/vid/avc1/1280x720/hi.mp4' },
    ] } }]) } }) } } } },
  { entryId: 'tweet-503', content: { itemContent: { tweet_results: { result: tweet('503') } } } },
] }] } } } });

const browser = await chromium.launch({ executablePath: process.env.CHROME_EXECUTABLE });
const page = await browser.newPage();
await page.route('**/*', route => {
  const url = route.request().url();
  if (url === 'https://x.com/home') return route.fulfill({ contentType: 'text/html', body: '<!DOCTYPE html><title>X</title><body></body>' });
  if (url === 'https://x.com/api/graphql') return route.fulfill({ contentType: 'application/json', body: GRAPHQL });
  const n = url.match(/^https:\/\/x\.com\/api\/(\d+)$/)?.[1];
  return n ? route.fulfill({ contentType: 'application/json', body: answer(Number(n)) }) : route.abort();
});
await page.addInitScript(interceptor);

try {
  await page.goto('https://x.com/home');
  const store = await page.evaluate(async count => {
    const writes = [];
    for (let n = 0; n < count; n++) {
      await (await fetch(`/api/${n}`)).text();
      await new Promise(resolve => setTimeout(resolve, 150)); // past the store's 100 ms flush
      writes.push(document.getElementById('__gallery_tw_videos').value.length);
    }
    const lines = document.getElementById('__gallery_tw_videos').value.split('\n');
    return { lines, writes, posters: document.getElementById('__gallery_tw_thumbnails').value.split('\n').length };
  }, ANSWERS);
  const ids = new Set(store.lines.map(line => line.match(/amplify_video\/(\d+)\//)[1]));
  console.log(`browser-tw-store: ${ANSWERS * PER_ANSWER * 3} files named, ${store.lines.length} lines kept (${store.writes.at(-1)} characters), ${store.posters} posters`);
  assert.ok(store.lines.every(line => line.includes('/1280x720/')), 'only the largest file of each video');
  assert.equal(ids.size, store.lines.length, 'one line per video');
  assert.ok(store.lines.length <= 4000, `at most twice the 2,000 videos kept (${store.lines.length})`);
  assert.ok(ids.has(String(100000 + ANSWERS * PER_ANSWER - 1)), 'the newest are kept');
  assert.ok(store.posters <= 4000, `posters capped too (${store.posters})`);
  // Appended until the cap: each write but the one that trims made the store longer.
  assert.equal(store.writes.filter((length, i) => i && length < store.writes[i - 1]).length, 1, 'rewritten once, at the cap');

  // Each post's own media, from a GraphQL answer shaped like X's: the post's photo, a quoted post's video
  // (its largest MP4, not its playlist) under the quoted post's id, a GIF; a post without media writes nothing.
  const posts = await page.evaluate(async () => {
    await (await fetch('/api/graphql')).text();
    await new Promise(resolve => setTimeout(resolve, 150));
    return document.getElementById('__gallery_tw_posts').value.split('\n');
  });
  assert.deepEqual(posts.sort(), [
    '501\t[{"type":"photo","url":"https://pbs.twimg.com/media/Ph1.jpg"},{"type":"animated_gif","url":"https://pbs.twimg.com/tweet_video_thumb/Gif1.jpg","video":"https://video.twimg.com/tweet_video/Gif1.mp4"}]',
    '502\t[{"type":"video","url":"https://pbs.twimg.com/amplify_video_thumb/77/img/p.jpg","video":"https://video.twimg.com/amplify_video/77/vid/avc1/1280x720/hi.mp4"}]',
  ], 'one line a post with media; a quoted post\'s under its own id, its video\'s largest MP4');
  console.log('browser-tw-store: ok');
} finally {
  await browser.close();
}
