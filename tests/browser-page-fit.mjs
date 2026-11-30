// What applies to a page (src/lib/pageFit.ts: the glowing dot on the html button, the row marked in its
// menu, the action above the on-page button), on made-up pages of each kind. At most one lights, the most
// specific: a chat, else an article, else a video's page; never what most pages have (some paragraphs in a
// <main>, a <video>). The library alone, bundled into the pages: no extension, so no build needed.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { chromium } from '../packages/browser-guard/testing/extensionBrowser.mjs';

const bundle = (await build({ entryPoints: ['src/lib/pageFit.ts'], bundle: true, write: false, format: 'iife', globalName: 'fit' })).outputFiles[0].text;
const words = (count, word = 'word') => Array.from({ length: count }, () => word).join(' ');
const prose = (count, per = 50) => Array.from({ length: Math.ceil(count / per) }, () => `<p>${words(per)}.</p>`).join('');
const nav = '<nav><a href="/">Home</a> <a href="/news">News</a></nav><footer><p>About us. Contact. Privacy policy.</p></footer>';
const jsonLd = type => `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': type, headline: 'A story' })}</script>`;

const PAGES = {
  // Says it is a news article (JSON-LD), its body in a plain <div>.
  'https://news.example/story': `<title>Story</title>${jsonLd('NewsArticle')}${nav}<div class="article-body">${prose(400)}</div>`,
  // A front page: many cards, each an <article> with a teaser, together plenty of words.
  'https://news.example/': `<title>News</title>${nav}<main>${Array.from({ length: 12 }, (_, at) => `<article><h2><a href="/s/${at}">Headline ${at}</a></h2><p>${words(40, 'teaser')}.</p></article>`).join('')}</main>`,
  // Says nothing, but keeps one long article in its own <article>.
  'https://blog.example/post': `<title>Post</title>${nav}<article><h1>Post</h1>${prose(500)}</article>`,
  // The same, too short to be more than an excerpt.
  'https://blog.example/short': `<title>Short</title>${nav}<article><h1>Short</h1>${prose(120, 40)}</article>`,
  // Says it is an article (og:type), but sends only the first lines (a paywall).
  'https://paper.example/locked': `<title>Locked</title><meta property="og:type" content="article">${nav}<article><h1>Locked</h1>${prose(60, 30)}<div class="paywall">Subscribe</div></article>`,
  // A recipe (JSON-LD @type as a list) is an article to save too.
  'https://food.example/soup': `<title>Soup</title>${jsonLd(['Recipe'])}${nav}<main><h1>Soup</h1>${prose(220, 55)}</main>`,
  // Documentation: long prose in <main>, no <article>, nothing declared: Save article works there, but nothing lights.
  'https://docs.example/guide': `<title>Guide</title><meta property="og:type" content="website">${nav}<main><h1>Guide</h1>${prose(900)}</main>`,
  // A video's page, with a long description under it.
  'https://www.youtube.com/watch?v=AAAAAAAAAAA': `<title>A video - YouTube</title><video src="/v.mp4"></video><div id="description">${prose(200)}</div>`,
  // A page that plays a video (an ad, a background) but is about something else.
  'https://shop.example/item': `<title>Item</title>${nav}<video src="/ad.mp4"></video><main><h1>Item</h1><p>${words(30)}</p></main>`,
  // A chat site's page that also reads like an article: the chat wins.
  'https://claude.ai/chat/1': `<title>Chat</title><meta property="og:type" content="article"><article>${prose(400)}</article>`,
  // A chat at an address of its own, made like ChatGPT's newer pages: known by its markup.
  // X: its bookmarks and a profile's likes are lists to archive; any other page of it only offers that.
  'https://x.com/i/bookmarks': `<title>Bookmarks / X</title><main><article data-testid="tweet"><p>${words(20)}</p></article></main>`,
  'https://x.com/i/history': `<title>History / X</title><main><article data-testid="tweet"><p>${words(20)}</p></article></main>`,
  'https://x.com/i/history/likes': `<title>Likes / X</title><main><article data-testid="tweet"><p>${words(20)}</p></article></main>`,
  'https://x.com/someone/with_replies': `<title>Someone / X</title><main><article data-testid="tweet"><p>${words(20)}</p></article></main>`,
  'https://x.com/someone/likes': `<title>Likes / X</title><main><article data-testid="tweet"><p>${words(20)}</p></article></main>`,
  'https://x.com/home': `<title>Home / X</title><main><article data-testid="tweet"><p>${words(20)}</p></article></main>`,
  'https://chat.example/c/1': `<title>My chat</title><div data-chatgpt-search-unit-key="turn-0:0:user">${words(20)}</div><div data-chatgpt-search-unit-key="turn-0:1:assistant">${prose(100)}</div>`,
};

const browser = await chromium.launch({ executablePath: process.env.CHROME_EXECUTABLE });
const page = await browser.newPage();
await page.route('**/*', route => {
  const body = PAGES[route.request().url()];
  return body ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>${body}</body></html>` }) : route.abort();
});
const fitOf = async url => {
  await page.goto(url);
  await page.addScriptTag({ content: bundle });
  return page.evaluate(() => {
    const { best, groups } = fit.pageFit();
    return { best, article: groups.Article.note, video: groups['yt-dlp']?.note ?? null };
  });
};

try {
  const expected = {
    'https://news.example/story': { best: 'Article', article: '400 words', video: null },
    'https://news.example/': { best: 'Page', article: '480 words, not an article page', video: null },
    'https://blog.example/post': { best: 'Article', article: '500 words', video: null },
    'https://blog.example/short': { best: 'Page', article: 'only 120 words', video: null },
    'https://paper.example/locked': { best: 'Page', article: 'only 60 words', video: null },
    'https://food.example/soup': { best: 'Article', article: '220 words', video: null },
    'https://docs.example/guide': { best: 'Page', article: '900 words, not an article page', video: null },
    'https://www.youtube.com/watch?v=AAAAAAAAAAA': { best: 'yt-dlp', article: '200 words, not an article page', video: 'a video\'s page' },
    'https://shop.example/item': { best: 'Page', article: 'only 30 words', video: 'a video on the page' },
    'https://claude.ai/chat/1': { best: 'Chat', article: '400 words', video: null },
    'https://chat.example/c/1': { best: 'Chat', article: 'only 100 words', video: null },
  };
  for (const [url, fitted] of Object.entries(expected)) assert.deepEqual(await fitOf(url), fitted, url);
  const xOf = async url => {
    await page.goto(url);
    await page.addScriptTag({ content: bundle });
    return page.evaluate(() => { const { best, groups } = fit.pageFit(); return [best, groups.X?.note ?? null]; });
  };
  assert.deepEqual(await xOf('https://x.com/i/bookmarks'), ['X', 'your bookmarks']);
  assert.deepEqual(await xOf('https://x.com/someone/likes'), ['X', 'your likes']);
  assert.deepEqual(await xOf('https://x.com/i/history'), ['X', 'your bookmarks']);
  assert.deepEqual(await xOf('https://x.com/i/history/likes'), ['X', 'your likes']);
  assert.deepEqual(await xOf('https://x.com/someone/with_replies'), ['X', '@someone\'s posts']);
  assert.deepEqual(await xOf('https://x.com/home'), ['Page', 'a list of posts']);
  assert.deepEqual(await xOf('https://blog.example/post'), ['Article', null]);
  console.log('browser-page-fit: ok');
} finally {
  await browser.close();
}
