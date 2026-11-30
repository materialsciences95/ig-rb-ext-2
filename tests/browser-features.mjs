// Browser check of the thumbnail overlay (+ and ×), link and title capture, titles
// from linked pages, article capture, the pinned detected list, importing several
// files (into their own tab), replacing expired URLs, and exporting the checked
// items. Run like browser-smoke.mjs, after `npm run build`.
import assert from 'node:assert/strict';
import { COLOUR_PLAYER } from './colourPlayer.mjs';
import { createServer } from 'node:http';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { activate, use } from './activate.mjs';
import { launchWithExtension } from '../packages/browser-guard/testing/extensionBrowser.mjs';

const card = (href, image, title) =>
  `<div class="card" style="margin:20px"><a href="${href}"><img src="${image}" width="320" height="180"></a>${title ? `<h3><a href="${href}">${title}</a></h3>` : ''}</div>`;
// Named ten apart, so they are not grouped as a numbered sequence.
const photos = (from, count) => Array.from({ length: count }, (_, index) => `<img src="/photo-${(from + index) * 10}.jpg" width="640" height="480">`).join('');
// Long enough that the capture counts it as a full article rather than an excerpt.
const paragraph = word => `<p>${`${word} paragraph of the article body. `.repeat(30)}</p>`;
// A diagram as ai2html draws one (NYT): a picture, its labels laid over it one <p> per line, and the
// same graphic for narrower screens beside it, hidden. The spacer gives the graphic the picture's shape.
const GRAPHIC_STYLE = '<style>.artboard{position:relative;width:400px}.artboard .bg{position:absolute;top:0;left:0;width:100%}.spacer{padding-bottom:56.25%}.lab{position:absolute;font-size:12px;white-space:nowrap}.lab p{margin:0}.narrow{display:none}</style>';
const GRAPHIC = '<div class="g-box"><div class="artboard narrow"><img class="bg" src="/graphic-narrow.jpg"><div class="lab" style="top:5%;left:5%"><p>Narrow label</p></div></div>'
  + '<div class="artboard"><div class="spacer"></div><img class="bg" src="/graphic.jpg"><div class="lab" style="top:10%;left:25%"><p>Suspected</p><p>of spying</p></div></div></div>';
// A row of buttons as a list: nothing is left of it once the buttons go.
const TOOLS = '<ul class="tools"><li><button>Save</button></li><li><button>Print</button></li></ul>';
// A picture offered in two sizes, the page showing the smaller; and a YouTube player (its site is faked: context.route).
const WIDE = '<img src="/wide-400.jpg" srcset="/wide-400.jpg 400w, /wide-1600.jpg 1600w" sizes="300px" style="width:300px">';
const YOUTUBE = '<iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ" width="560" height="315" title="Clip"></iframe>';
const pages = {
  '/list': `<title>List</title>${card('/video/working-out-at-home', '/thumb-1.jpg', 'Working Out At Home')}${card('/video/second-clip-here', '/thumb-2.jpg', 'Second Clip Here')}`,
  // The first video again, under another thumbnail and with a #fragment on its link.
  '/again': `<title>Again</title>${card('/video/working-out-at-home#comments', '/thumb-1-large.jpg', 'Working Out At Home')}`,
  // No title on the page and none in the address: the item is saved without one.
  '/untitled': `<title>Untitled list</title>${card('/v/123', '/thumb-3.jpg', '')}`,
  '/v/123': '<title>Tab title</title><meta property="og:title" content="Real Title"><h1>Real Title</h1>',
  '/article': `<title>News</title>${GRAPHIC_STYLE}<nav>Site menu</nav><article><h1>Headline</h1>${TOOLS}<p><img src="/headshot.jpg" style="width:40px;height:40px"> By A. Writer</p>${paragraph('First')}${GRAPHIC}<figure><img src="/figure-photo.jpg" style="width:320px"><figcaption>A caption</figcaption></figure><div class="share-bar">Share this</div>${paragraph('Second')}<img data-src="/article-lazy.jpg">${WIDE}${YOUTUBE}</article>`,
  '/many': `<title>Many</title>${photos(0, 30)}`,
  // A page that took scrolling away (a dialog's scroll lock on <body>) and cuts its article off after 300px (a paywall's box).
  // The site's header (its title) outside the <article>, as Taylor & Francis has it: Save styled article puts the title back on top.
  '/headerless': `<title>Full article: Outside header</title><header><h1>Outside header</h1><p>The site's byline block</p></header><article>${paragraph('Body')}${paragraph('More')}</article>`,
  '/locked': `<title>Locked</title><style>.clipped{max-height:300px;overflow:hidden}</style><article><h1>Locked story</h1><div class="clipped">${
    ['Opening', 'Second', 'Third', 'Fourth', 'Fifth', 'Closing'].map(paragraph).join('')}</div></article>
    <script>document.body.style.cssText = 'overflow: hidden; height: 100vh; position: fixed; top: -200px; width: 100%';</script>`,
  // A self-hosted chat made like ChatGPT's newer pages: a list of chats, one of them opened later without loading a page.
  '/chats': `<title>Chats</title><main><a href="/chats/1">The garden</a></main><script>setTimeout(() => {
    history.pushState({}, '', '/chats/1');
    document.querySelector('main').innerHTML = '<div data-turn-key="a"><time datetime="2025-06-03T20:50:19.931Z">Jun 3</time>'
      + '<h4 class="sr-only" data-conversation-role="user">You said:</h4><div data-chatgpt-search-unit-key="turn-0:0:user" data-chatgpt-search-message-ids="a"><div style="white-space: pre-wrap">What goes where?</div><button>Copy message</button></div>'
      + '<div data-chatgpt-search-unit-key="turn-0:1:assistant" data-chatgpt-search-message-ids="b"><h4 class="sr-only" data-conversation-role="assistant">ChatGPT said:</h4><div data-markdown-text-style="assistant-message"><p><span>Beans along the fence.</span></p><p><img src="/thumb-1.jpg" alt="the bed"></p></div></div></div>';
  }, 2500);</script>`,
  // A video's transcript, as Obsidian's reader shows one, beside the video's player in a frame of the same site.
  '/talk': `<title>Talk</title><article><h1>Talk</h1><iframe src="/talk-player" width="320" height="180"></iframe>${paragraph('Described')}
    <div class="transcript"><h2>Transcript</h2>${[['0.5', 'Red.'], ['1.5', 'Green.'], ['2.5', 'Blue.']].map(([seconds, text], at) =>
      `<p class="transcript-segment speaker-${at}"><strong><span data-timestamp="${seconds}">0:0${at}</span></strong> ${text}</p>`).join('')}</div></article>`,
  '/talk-player': COLOUR_PLAYER,
  // Shows its photo under a newer token than the one a file was exported with.
  '/gallery/7': '<title>Gallery</title><img src="/photos/7/original.jpg?token=NEW" width="800" height="600">',
};
// Like a site that refuses a burst of requests: its first two answers for a file are errors.
const flakyTries = new Map();
const requested = [];
const server = createServer((request, response) => {
  requested.push(request.url);
  const flaky = request.url?.startsWith('/flaky/') && (flakyTries.set(request.url, (flakyTries.get(request.url) ?? 0) + 1).get(request.url) ?? 0) <= 2;
  if (flaky) {
    response.statusCode = 429;
    response.end();
  } else if (request.url?.startsWith('/guarded/') && request.headers.referer) {
    // Like a site that refuses its media to the pages of other sites.
    response.statusCode = 403;
    response.end();
  } else if (request.url?.split('?')[0].endsWith('.jpg')) {
    response.setHeader('Content-Type', 'image/svg+xml');
    response.end('<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#6778cd"/></svg>');
  } else {
    response.setHeader('Content-Type', 'text/html');
    response.end(`<html><head><meta charset="utf-8"></head><body>${pages[request.url] ?? '<title>Page</title><h1>Page</h1>'}</body></html>`);
  }
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const base = `http://127.0.0.1:${server.address().port}`;
const profile = await mkdtemp(join(tmpdir(), 'media-library-features-'));
const context = await launchWithExtension('dist-test', { profile, viewport: { width: 1280, height: 900 } });
try {
  await activate(context);
  await context.route('https://www.youtube.com/**', route => route.fulfill({ contentType: 'text/html', body: '<p>player</p>' }));
  const errors = [];
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  const save = page.getByTitle('Save thumbnail and its link');
  // The overlay's button on a saved thumbnail; cards in the panel say "✓ Saved".
  const savedMark = page.getByTitle('Remove from Saved').and(page.getByText('✓', { exact: true }));
  const download = async click => {
    const event = page.waitForEvent('download');
    await click();
    return readFile(await (await event).path(), 'utf8');
  };

  // A page is ready for hovering once the extension has mounted on it: a hover before that goes unseen.
  // The mouse is moved off first, so a hover where it already rests is a real move.
  const open = async path => {
    await page.goto(`${base}${path}`);
    await page.locator('#gallery-collector-root :is([data-panel], button[title="Open Gallery Collector"])').first().waitFor();
    await page.mouse.move(0, 0);
  };

  // + on a linked thumbnail saves it; the button then shows it as saved.
  await open('/list');
  await page.locator('img').first().hover();
  await save.click();
  await savedMark.waitFor();

  // × hides the second thumbnail's whole card, not the first.
  await page.locator('img').nth(1).hover();
  await page.getByTitle('Hide from this page until reload').click();
  assert.deepEqual(await page.locator('.card').evaluateAll(cards => cards.map(element => getComputedStyle(element).display)), ['block', 'none']);

  // A saved thumbnail is the page it leads to: another thumbnail of that page shows as saved.
  await open('/again');
  await page.locator('img').first().hover();
  await savedMark.waitFor();

  // A thumbnail saved without a title gets one later, from the page it links to (an option, off by default).
  await open('/untitled');
  await page.locator('img').first().hover();
  await save.click();
  await savedMark.waitFor();
  await page.goto(`${base}/v/123`);
  await page.getByTitle('Open Gallery Collector').click();
  await page.getByRole('button', { name: 'options', exact: true }).click();
  await page.getByLabel('Take titles from linked pages').check();
  await page.getByRole('button', { name: 'saved 2', exact: true }).click();
  await page.locator('#gallery-collector-root').getByText('Real Title', { exact: true }).waitFor(); // on the saved card

  const exportSaved = async format => {
    await page.getByTitle('Saved media: export, import, clear').click();
    return download(() => page.getByRole('button', { name: format, exact: true }).click());
  };
  const saved = JSON.parse(await exportSaved('Details (.json)'));
  const titled = saved.find(item => item.linkUrl === `${base}/video/working-out-at-home`);
  assert.deepEqual(
    { mediaUrl: titled?.mediaUrl, postUrl: titled?.postUrl, title: titled?.title, source: titled?.source },
    { mediaUrl: `${base}/thumb-1.jpg`, postUrl: `${base}/list`, title: 'Working Out At Home', source: 'gallery' });
  const backfilled = saved.find(item => item.linkUrl === `${base}/v/123`);
  assert.equal(backfilled?.title, 'Real Title');
  assert.equal(backfilled?.postUrl, `${base}/untitled`);

  // Article capture keeps the body and drops navigation and share bars.
  await page.goto(`${base}/article`);
  // Something applies to the page (an article): the html button has a glowing dot before its menu is opened;
  // the menu marks the article's row, the only one marked, and says what each group found.
  const htmlButton = page.getByRole('button', { name: 'html', exact: true });
  await htmlButton.locator('.glow-dot').waitFor();
  await htmlButton.click();
  await page.locator('.menu__choices--marked').getByRole('button', { name: 'Save article (.html)', exact: true }).waitFor();
  assert.equal(await page.locator('.menu__choices--marked').count(), 1);
  assert.deepEqual((await page.locator('.menu__note').allTextContents()).map(note => note.replace(/\d[\d,]*/, 'n')),
    ['everything on it', 'n words', 'not a chat site: a guess']);
  assert.equal(await page.getByRole('button', { name: 'Save slides (.html)', exact: true }).count(), 0, 'no slides without a transcript');
  if (process.env.MENU_SHOT) await page.locator('.menu').screenshot({ path: process.env.MENU_SHOT });
  const article = await download(() => page.getByRole('button', { name: 'Save article (.html)', exact: true }).click());
  await page.getByText(/Article saved: \d+ words/).waitFor();
  assert.ok(article.includes('<h1>Headline</h1>') && article.includes('First paragraph') && article.includes('Second paragraph'));
  assert.ok(!article.includes('Share this') && !article.includes('Site menu'));
  // The lazy image's address is kept, but capturing it loads nothing the page did not.
  assert.ok(article.includes('/article-lazy.jpg'), 'the lazy image is kept');
  assert.ok(!requested.includes('/article-lazy.jpg'), 'capturing the article loaded its lazy image');
  // Each picture at the size the page showed it: a 40px headshot sent as a larger file stays 40px.
  assert.match(article, /<img src="[^"]*\/headshot\.jpg" width="40" height="40">/);
  assert.match(article, /<img src="[^"]*\/figure-photo\.jpg" width="320" height="180">/);
  // A diagram's labels stay on its picture where the page showed them, its hidden other version is left out,
  // and the list that held only buttons is gone (it was a column of empty bullets).
  assert.ok(!article.includes('Narrow label') && !article.includes('<ul') && !article.includes('<li'));
  // Each picture at the largest size its site offers (media in saves: largest), its smaller sizes gone.
  assert.ok(article.includes(`<img src="${base}/wide-1600.jpg"`) && !article.includes('wide-400'), 'the largest size of a picture');
  // A YouTube player is its picture, linked to the video's page (Videos: picture + link).
  // Its link only: a picture of it would be asked of YouTube each time the file is opened.
  assert.ok(article.includes('<figcaption><a href="https://www.youtube.com/watch?v=dQw4w9WgXcQ">▶ Clip (YouTube)</a></figcaption>')
    && !article.includes('<iframe') && !article.includes('i.ytimg.com'), 'a player becomes its link');
  /** Where the label "Suspected" sits on the picture `picture` (a selector) in a saved file, opened. */
  const labelOffset = async (html, picture) => {
    const opened = await context.newPage();
    await opened.setContent(html);
    const image = await opened.locator(picture).boundingBox();
    const label = await opened.getByText('Suspected', { exact: true }).boundingBox();
    await opened.close();
    return { x: Math.round(label.x - image.x), y: Math.round(label.y - image.y) };
  };
  // 25% across and 10% down the 400×225 picture.
  const near = (actual, message) => assert.ok(Math.abs(actual.x - 100) <= 2 && Math.abs(actual.y - 22.5) <= 2, `${message}: ${JSON.stringify(actual)}`);
  near(await labelOffset(article, 'img[src$="/graphic.jpg"]'), 'the label sits on the picture where the page showed it');
  // As Markdown: the title, then the body; the headline once, the headshot left out, the photo and its caption kept.
  await page.getByRole('button', { name: 'html', exact: true }).click();
  const markdown = await download(() => page.getByRole('button', { name: 'Save article (.md)', exact: true }).click());
  // Obsidian's properties first, each a quoted line.
  assert.match(markdown, new RegExp(`^---\\ntitle: "Headline"\\nsource: "${base}/article"\\ncreated: "\\d{4}-\\d{2}-\\d{2}"\\ntype: "article"\\n---\\n\\n`
    + `# Headline\\n\\n<${base}/article>\\n\\nBy A\\. Writer\\n\\nFirst paragraph`));
  assert.equal(markdown.split('\n---\n')[1].match(/Headline/g).length, 1, 'the headline once under the properties');
  assert.ok(!markdown.includes('headshot') && !markdown.includes('Share this') && !markdown.includes('Site menu'));
  assert.ok(markdown.includes(`![](${base}/figure-photo.jpg)\n\nA caption`) && markdown.includes('Second paragraph'));
  assert.ok(markdown.includes(`![](${base}/wide-1600.jpg)`), 'the Markdown links the largest size too');
  assert.ok(markdown.includes('[▶ Clip (YouTube)](https://www.youtube.com/watch?v=dQw4w9WgXcQ)') && !markdown.includes('i.ytimg.com'), 'and the player\'s link');
  assert.ok(markdown.includes(`![](${base}/graphic.jpg)`) && !markdown.includes('Suspected'), 'the picture, without labels that make no sense off it');

  // In the site's style: the article only (not the menu, the share bar or the buttons), its markup and the site's
  // styles as they were, so the labels sit where the site puts them; pictures embedded.
  await page.getByRole('button', { name: 'html', exact: true }).click();
  const styled = await download(() => page.getByRole('button', { name: 'Save styled article (.html)', exact: true }).click());
  assert.ok(styled.includes('<h1>Headline</h1>') && styled.includes('First paragraph') && styled.includes('Second paragraph'));
  assert.ok(!styled.includes('Site menu') && !styled.includes('Share this') && !styled.includes('<button'));
  assert.match(styled, /\.artboard \{ position: relative; width: 400px; \}/, 'the site\'s styles are kept');
  assert.ok(!styled.includes(`${base}/graphic.jpg`), 'the picture is embedded, not linked');
  near(await labelOffset(styled, '.artboard:not(.narrow) img'), 'the site\'s styles place the label');

  // A page with a video's transcript: the menu offers slides, made of the frames its player (in a frame of the
  // page's own site) shows at each paragraph's time.
  await page.goto(`${base}/talk`);
  await page.frames().find(frame => frame.url().endsWith('/talk-player')).waitForFunction(() => window.ready, null, { timeout: 15_000 });
  await htmlButton.locator('.glow-dot').waitFor();
  await htmlButton.click();
  assert.match((await page.locator('.menu__note').allTextContents())[1], /^\d+ words, with a video's transcript$/);
  const slides = await download(() => page.getByRole('button', { name: 'Save slides (.html)', exact: true }).click());
  await page.getByText('Slides saved: 3, 3 with the video\'s picture').waitFor();
  assert.equal(slides.match(/<img src="data:image\/webp;base64,/g).length, 3);
  assert.ok(slides.includes('<p><strong>0:00</strong> Red.</p>') && slides.includes('<h1>Talk</h1>'));
  await htmlButton.click();
  const slidesMarkdown = await download(() => page.getByRole('button', { name: 'Save slides (.md)', exact: true }).click());
  assert.match(slidesMarkdown, /^---\ntitle: "Talk"\nsource: "[^"]+\/talk"\ncreated: "[\d-]+"\ntype: "video"\n---\n\n# Talk\n\n<[^>]+\/talk>\n\n(Described paragraph of the article body\. ?)+\n\n---\n\n!\[The video at 0:00\]\[frame-1\]\n\n\*\*0:00\*\* Red\.\n\n---\n\n/);
  assert.equal(slidesMarkdown.match(/^\[frame-\d\]: data:image\/webp;base64,/gm).length, 3);
  await page.goto(`${base}/article`);
  await htmlButton.waitFor();

  // With the panel closed, what applies shows above the on-page button without hovering it, and runs.
  await page.locator('#gallery-collector-root [data-panel]').getByTitle('Close', { exact: true }).last().click();
  await page.mouse.move(5, 5);
  const hint = page.locator('#gallery-collector-root').getByRole('button', { name: 'save article', exact: true });
  await hint.locator('.glow-dot').waitFor();
  assert.ok((await download(() => hint.click())).includes('Second paragraph'), 'the hint saves the article');
  // A chat at an address of its own, opened from the site's list without loading a page, long after the page
  // settled: known by its markup, so saving it shows above the button too, and saves its turns.
  const thumbsAsked = requested.filter(url => url === '/thumb-1.jpg').length + 1; // and once more, by the chat's page
  await page.goto(`${base}/chats`);
  const chatHint = page.locator('#gallery-collector-root').getByRole('button', { name: 'save chat', exact: true });
  await chatHint.locator('.glow-dot').waitFor();
  assert.equal(new URL(page.url()).pathname, '/chats/1');
  await page.waitForFunction(() => document.querySelector('main img').naturalWidth > 0);
  const chat = await download(() => chatHint.click());
  assert.match(chat, new RegExp(`^---\\ntitle: "[^"\\n]+"\\nsource: "${base}/chats/1"\\nsite: "chatgpt"\\ncreated: "\\d{4}-\\d{2}-\\d{2}"\\ntype: "chat"\\n---\\n\\n# `));
  // The site's own picture is in the file, read from the page by the extension (no second request for it).
  assert.match(chat, /## You · 2025-06-03T20:50:19\.931Z\n\nWhat goes where\?\n\n---\n\n## ChatGPT\n\nBeans along the fence\.\n\n!\[the bed\]\[picture-1\]\n\n\[picture-1\]: data:image\/webp;base64,[A-Za-z0-9+/=]+\n$/);
  assert.equal(requested.filter(url => url === '/thumb-1.jpg').length, thumbsAsked, 'saving the chat asked for its picture again');
  await page.getByTitle('Open Gallery Collector').click();

  // A styled article whose page keeps its title outside the article starts with that title, as a heading.
  await page.goto(`${base}/headerless`);
  await page.getByRole('button', { name: 'html', exact: true }).click();
  const headerless = await download(() => page.getByRole('button', { name: 'Save styled article (.html)', exact: true }).click());
  assert.match(headerless, /<article><h1 style="[^"]+">Full article: Outside header<\/h1><p>Body paragraph/, 'the title heads the article');
  assert.equal(styled.match(/<h1/g).length, 1, 'an article with its own h1 gets none added');

  // A styled article scrolls to its end, though the page had locked scrolling and cut the article off.
  await page.goto(`${base}/locked`);
  await page.getByRole('button', { name: 'html', exact: true }).click();
  const locked = await download(() => page.getByRole('button', { name: 'Save styled article (.html)', exact: true }).click());
  const lockedCopy = await context.newPage();
  await lockedCopy.setViewportSize({ width: 800, height: 400 }); // shorter than the article
  await lockedCopy.setContent(locked);
  await lockedCopy.mouse.wheel(0, 100000);
  await lockedCopy.waitForFunction(() => document.scrollingElement.scrollTop > 0, null, { timeout: 3000 }).catch(() => {}); // asserted below
  const closing = await lockedCopy.getByText(/^Closing paragraph/).boundingBox();
  const viewport = lockedCopy.viewportSize();
  assert.ok(closing.y < viewport.height && closing.y + closing.height > 0, `the article's last paragraph is reached by scrolling: ${JSON.stringify(closing)}`);
  assert.ok(await lockedCopy.evaluate(() => document.scrollingElement.scrollHeight > innerHeight), 'the saved article is taller than the window');
  await lockedCopy.close();

  // The detected list stays at its bottom, where new media arrives, until it is
  // scrolled up; the arrow brings it back and keeps it there. It follows once the
  // arrivals settle, gliding, not with every card.
  const detectedCards = page.getByRole('button', { name: 'Add to Saved', exact: true });
  const arrow = page.getByRole('button', { name: 'Skip to bottom' });
  /** Whether the list is at its bottom, after scrolling it to the top when asked to. */
  const atBottom = (scrollUp = false) => detectedCards.first().evaluate((button, toTop) => {
    const list = button.closest('div[style*="overflow-y: auto"]');
    if (toTop) list.scrollTop = 0;
    return list.scrollHeight - list.scrollTop - list.clientHeight < 2;
  }, scrollUp);
  const scanTo = async count => {
    await page.getByRole('button', { name: 'scan', exact: true }).click();
    await detectedCards.nth(count - 1).waitFor();
    await page.waitForTimeout(1600); // settled, and glided there, if it does
  };
  const morePhotos = (from, count) => page.evaluate(html => document.body.insertAdjacentHTML('beforeend', html), photos(from, count));
  await page.goto(`${base}/many`);
  await scanTo(30);
  assert.ok(await atBottom() && !await arrow.isVisible());
  await atBottom(true);
  await arrow.waitFor();
  await morePhotos(30, 10);
  await scanTo(40);
  assert.ok(!await atBottom() && await arrow.isVisible());
  await arrow.click();
  await arrow.waitFor({ state: 'hidden' });
  await morePhotos(40, 10);
  await scanTo(50);
  assert.ok(await atBottom());

  // Newest at the top (⋯ menu): the newest card comes first and the list stays at the top as media arrives;
  // scrolled down, it keeps its place, and the arrow goes back up.
  await page.getByTitle('Window: dock, size, theme, font').click();
  await page.getByRole('button', { name: /Newest at the top/ }).click();
  const topOf = (scrollDown = false) => detectedCards.first().evaluate((button, down) => {
    const list = button.closest('div[style*="overflow-y: auto"]');
    if (down) list.scrollTop = list.scrollHeight;
    const first = list.querySelector('a[aria-label="Open media"]');
    return { atTop: list.scrollTop < 2, first: first?.getAttribute('href') };
  }, scrollDown);
  await morePhotos(50, 5);
  await scanTo(55);
  assert.deepEqual(await topOf(), { atTop: true, first: `${base}/photo-540.jpg` });
  await topOf(true);
  await page.getByRole('button', { name: 'Skip to top' }).waitFor();
  await morePhotos(55, 5);
  await scanTo(60);
  assert.equal((await topOf()).atTop, false);
  await page.getByRole('button', { name: 'Skip to top' }).click();
  await page.waitForTimeout(800);
  assert.deepEqual(await topOf(), { atTop: true, first: `${base}/photo-590.jpg` });
  await page.getByTitle('Window: dock, size, theme, font').click();
  await page.getByRole('button', { name: /Newest at the top/ }).click();

  // Two files picked together: all their media is imported, and media both hold only once.
  const expired = `${base}/photos/7/original.jpg?token=OLD`;
  const files = {
    'urls.txt': `${expired}\n${base}/x.jpg\n`,
    'details.json': JSON.stringify([{ mediaUrl: expired, postUrl: `${base}/gallery/7`, title: 'Seven' }, { mediaUrl: `${base}/y.jpg`, postUrl: `${base}/album` },
      { mediaUrl: 'https://elsewhere.test/photo.jpg', postUrl: 'https://elsewhere.test/album' },
      { mediaUrl: `${base}/guarded/z.jpg`, postUrl: `${base}/album` },
      { mediaUrl: `${base}/flaky/w.jpg`, postUrl: `${base}/album` }]),
  };
  for (const [name, content] of Object.entries(files)) await writeFile(join(profile, name), content);
  // Items from files go to the archive, but those a re-dl keyword names: these keywords name all of them, so their cards show.
  const listTab = (tab, name) => tab.getByRole('tab', { name, exact: true });
  await listTab(page, 're-dl 0').click();
  await page.getByLabel('Keywords of URLs that expire').fill('127.0.0.1,\nelsewhere.test');
  await page.locator('#gallery-collector-root input[type=file]').setInputFiles(Object.keys(files).map(name => join(profile, name)));
  await page.getByText('Imported 6 new item(s) from 2 file(s): 6 in re-dl (a keyword names them). Already saved or listed more than once: 1.').waitFor();
  // The import shows re-dl; the imported tab has their cards, the saved tab only what was saved.
  const savedListOf = tab => tab.locator('#gallery-collector-root section.box').filter({ has: tab.getByTitle('Saved media: export, import, clear') });
  const savedList = savedListOf(page);
  const savedOrder = (tab = page) => savedListOf(tab).locator('a[aria-label="Open media"]').evaluateAll(links => links.map(link => link.getAttribute('href')));
  assert.equal(await listTab(page, 're-dl 6').getAttribute('aria-selected'), 'true');
  await listTab(page, 'imported 6').click();
  assert.equal((await savedOrder()).length, 6);
  assert.ok(!(await savedOrder()).includes(`${base}/thumb-1.jpg`));

  // Media its site refuses to other pages still gets its preview: it is asked for again without the Referer.
  // Cards load their media once they are scrolled to.
  const showCard = path => page.locator(`#gallery-collector-root a[aria-label="Open media"][href*="${path}"]`).scrollIntoViewIfNeeded();
  await showCard('/guarded/');
  const guarded = page.locator('#gallery-collector-root img[src*="/guarded/"][referrerpolicy="no-referrer"]');
  await guarded.waitFor();
  await guarded.evaluate(image => image.decode());
  // One refused twice still shows: the last try comes after a moment.
  await showCard('/flaky/');
  const flaky = page.locator('#gallery-collector-root img[src*="/flaky/"]');
  let shown = false;
  for (let waited = 0; !shown && waited < 6000; waited += 200) {
    shown = await flaky.evaluateAll(images => images.some(image => image.complete && image.naturalWidth > 0));
    if (!shown) await page.waitForTimeout(200);
  }
  assert.ok(shown, 'an image refused twice loads on the last try');
  assert.equal(flakyTries.get('/flaky/w.jpg'), 3);
  // An item found on another site shows no media here: loading it would tell this site what is saved.
  const elsewhere = page.locator('#gallery-collector-root a[aria-label="Open media"][href*="elsewhere.test"]');
  await elsewhere.scrollIntoViewIfNeeded();
  await elsewhere.locator('span[title^="Shown only on the site it was found on"]').waitFor();
  assert.equal(await elsewhere.locator('img, video').count(), 0);
  await listTab(page, 'saved 2').click();
  assert.deepEqual(await savedOrder(), [`${base}/thumb-3.jpg`, `${base}/thumb-1.jpg`]);

  // A keyword lists the imported URL that contains it, in the re-dl tab. Its page, opened
  // from the list, marks it opened, shows the media again, and marks it as its own; replace
  // then replaces the URL, the row shows the new one, to open, the item tops the saved tab,
  // and the saved list's menu says so until the export.
  await listTab(page, 're-dl 6').click();
  await page.getByLabel('Keywords of URLs that expire').fill('nothing-with-this,\ntoken=');
  await listTab(page, 're-dl 1').waitFor();
  // The imports no keyword names now go to the archive.
  await listTab(page, 'archived 5').waitFor();
  await listTab(page, 'imported 1').waitFor();
  // Groups by day and page (4.120.0; by day 4.121.0; JSON with every field, to save or copy, 4.128.0): today's
  // saves, a group per page found on; this page's alone (on /list).
  const pagesOf = file => JSON.parse(file).pages.map(({ page, items }) => [page, items.map(item => item.mediaUrl)]);
  const dayFile = await exportSaved('Save Today, all pages (2) (.json)');
  assert.equal(JSON.parse(dayFile).export, 'Today, all pages');
  assert.deepEqual(pagesOf(dayFile), [[`${base}/list`, [`${base}/thumb-1.jpg`]], [`${base}/untitled`, [`${base}/thumb-3.jpg`]]]);
  assert.equal(JSON.parse(dayFile).pages[0].items[0].title, 'Working Out At Home', 'every field');
  // Copy puts the same JSON on the clipboard.
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.getByTitle('Saved media: export, import, clear').click();
  await page.getByRole('button', { name: 'Copy Today, all pages (2) (JSON)', exact: true }).click();
  assert.deepEqual(pagesOf(await page.evaluate(() => navigator.clipboard.readText())), pagesOf(dayFile));
  // No saved item is of this page: no row for it.
  await page.getByTitle('Saved media: export, import, clear').click();
  assert.equal(await page.getByRole('button', { name: /^Save Today, this page/ }).count(), 0);
  await page.keyboard.press('Escape');
  const listPage = await context.newPage();
  await listPage.goto(`${base}/list`);
  const panelOrButton = listPage.locator('#gallery-collector-root :is([data-panel], button[title="Open Gallery Collector"])').first();
  await panelOrButton.waitFor();
  if (await panelOrButton.getAttribute('title')) await panelOrButton.click();
  await listPage.getByTitle('Saved media: export, import, clear').click();
  const hereDownload = listPage.waitForEvent('download');
  await listPage.getByRole('button', { name: 'Save Today, this page (1) (.json)', exact: true }).click();
  assert.deepEqual(pagesOf(await readFile(await (await hereDownload).path(), 'utf8')), [[`${base}/list`, [`${base}/thumb-1.jpg`]]]);
  await listPage.close();
  await use(page);
  const everyDay = JSON.parse(await exportSaved('Save Every day (.json)'));
  assert.match(everyDay.days[0].day, /^\d{4}-\d\d-\d\d$/);
  assert.equal(everyDay.days[0].count, 2);
  assert.ok(await page.getByRole('button', { name: 'Replace URL' }).isDisabled());
  const replaceRow = tab => tab.locator('#gallery-collector-root .card').filter({ has: tab.getByLabel('Open the page it came from') });
  assert.equal(await page.getByText('this page · 1', { exact: true }).count(), 0);
  assert.equal(await replaceRow(page).locator('[data-stand]').textContent(), 'open its page');
  const opened = context.waitForEvent('page');
  await page.getByLabel('Open the page it came from').click();
  const source = await opened;
  source.on('pageerror', error => errors.push(error.message));
  await source.waitForURL(`${base}/gallery/7`, { timeout: 5000 }); // a new tab exists before it has navigated
  // Opened from the list, the page is scanned on its own (4.50.0); the re-dl tab is open in this tab too.
  await source.getByText('this page · 1', { exact: true }).waitFor();
  assert.match(await replaceRow(source).getAttribute('class'), /card--new/);
  await replaceRow(source).locator('[data-stand]').filter({ hasText: 'ready' }).waitFor();
  await source.getByText('1 to replace · 1 ready · 1 opened').waitFor();
  await source.getByRole('button', { name: 'Replace URL' }).click();
  await listTab(source, 're-dl 0').waitFor();
  const freshUrl = `${base}/photos/7/original.jpg?token=NEW`;
  const newLink = replaceRow(source).getByRole('link', { name: `✓ ${freshUrl}` });
  await newLink.waitFor();
  const mediaTab = context.waitForEvent('page');
  await newLink.click();
  await (await mediaTab).waitForURL(freshUrl, { timeout: 5000 });
  await listTab(source, 'saved 3').click();
  assert.equal((await savedOrder(source))[0], freshUrl);
  await source.close();
  await use(page);
  const savedMenu = page.getByTitle('Saved media: export, import, clear');
  await savedMenu.filter({ hasText: /^exp\*$/ }).waitFor();
  // The saved tab's export carries the replaced URL, and none of what is still imported.
  const urls = await exportSaved('URLs (.txt)');
  assert.ok(urls.includes('token=NEW') && !urls.includes('token=OLD') && !urls.includes('/x.jpg'));
  await savedMenu.filter({ hasText: /^exp$/ }).waitFor();

  // Choosing what to export: a checkbox on every saved item, select all and deselect all, and the exports of the checked ones.
  await savedMenu.click();
  await page.getByRole('button', { name: 'Choose items to export…', exact: true }).click();
  const checks = savedList.getByRole('checkbox');
  const total = (await savedOrder()).length;
  await savedList.getByText(`0 of ${total} checked`).waitFor();
  assert.equal(await checks.count(), total);
  const chosenUrls = savedList.getByRole('button', { name: 'URLs (.txt)', exact: true });
  assert.ok(await chosenUrls.isDisabled());
  await savedList.getByRole('button', { name: 'select all', exact: true }).click();
  await savedList.getByText(`${total} of ${total} checked`).waitFor();
  assert.ok(await checks.evaluateAll(boxes => boxes.every(box => box.checked)));
  await savedList.getByRole('button', { name: 'deselect all', exact: true }).click();
  await savedList.getByText(`0 of ${total} checked`).waitFor();
  await savedList.getByRole('checkbox', { name: 'Export Seven', exact: true }).check();
  assert.equal((await download(() => chosenUrls.click())).trim(), freshUrl);
  await savedList.getByRole('button', { name: 'done', exact: true }).click();
  assert.equal(await checks.count(), 0);

  // What the background says of a yt-dlp run shows under Logs.
  const background = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
  await background.evaluate(async () => {
    for (const tab of await chrome.tabs.query({})) {
      chrome.tabs.sendMessage(tab.id, { channel: 'yt-dlp-log', text: 'Run: yt-dlp -g --no-playlist -- https://site.test/watch/1', type: 'info' }).catch(() => {});
    }
  });
  await page.getByRole('button', { name: /^logs \d+$/ }).click();
  await page.getByText('[yt-dlp] Run: yt-dlp -g --no-playlist -- https://site.test/watch/1').waitFor();

  assert.deepEqual(errors, []);
  console.log('PASS: thumbnail + and ×, one item per page, link and title capture, titles from linked pages, article capture, pinned list, import of several files into their own tab, replacing expired URLs (to the saved tab), exporting the checked items.');
} finally {
  await context.close();
  server.close();
}
