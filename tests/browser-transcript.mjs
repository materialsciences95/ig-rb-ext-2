// A video's transcript in an article (src/lib/transcript.ts), as Obsidian Web Clipper's reader shows it on a
// YouTube page and as a clipped note has it: Save article regroups its lines into paragraphs, each starting
// with a link to the video at that time, under the reader's own title, channel and date. The library alone,
// bundled into made-up pages of the shapes the owner's saved page had: no extension, so no build needed.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { COLOUR_PLAYER } from './colourPlayer.mjs';
import { chromium } from '../packages/browser-guard/testing/extensionBrowser.mjs';

const bundled = async (entry, globalName) => (await build({ entryPoints: [entry], bundle: true, write: false, format: 'iife', globalName })).outputFiles[0].text;
const bundle = await bundled('src/lib/article.ts', 'lib');
const slidesBundle = await bundled('src/lib/slides.ts', 'deck');
const words = (count, word) => `${Array.from({ length: count - 1 }, () => word).join(' ')} ${word}.`;

// The reader's line: its time in data-timestamp (seconds), its words in a <div> inside the <p>.
const line = (seconds, label, text, speaker = '') =>
  `<p class="transcript-segment ${speaker}"><strong><span class="timestamp" data-timestamp="${seconds}">${label}</span></strong><div class="transcript-segment-text">${text}</div></p>`;
// A clipped note's line: the time, a dot, the words.
const noteLine = (label, text) => `<p class="transcript-segment"><strong>${label}</strong> · ${text}</p>`;

// Long enough to be the article's body by itself, as a video's description is.
const DESCRIPTION = words(60, 'description');
const VIDEO = 'https://www.youtube.com/watch?v=AAAAAAAAAAA';
const READER = `https://www.youtube.com/watch?v=AAAAAAAAAAA&list=PL1&index=3`;
const PAGES = {
  // YouTube's <head> still describes the video the tab opened on; the reader replaced the page's body.
  [READER]: `<title>Another video - YouTube</title><meta property="og:title" content="Another video"><meta name="author" content="Someone else">
    <div class="obsidian-reader-content"><main><h1>A talk</h1>
    <div class="metadata"><div class="metadata-details"><span class="metadata-author">The Channel</span><span> · </span><span>August 11, 2026</span><span> · </span><span><a href="${READER}">youtube.com</a></span></div></div>
    <article><div class="player-container"><iframe src="https://www.youtube.com/embed/AAAAAAAAAAA?start=8"></iframe><div class="player-toggles"><label><span>Pin player</span><input type="checkbox"></label></div></div>
    <p>${DESCRIPTION}</p>
    <div class="youtube transcript"><div class="transcript-scrub-track">scrub</div>
    <h2>Transcript</h2><h3>Opening</h3>
    ${line(0, '0:00', words(40, 'one'), 'speaker-0')}${line(13.8, '0:13', words(40, 'two'), 'speaker-0')}${line(30.2, '0:30', words(40, 'three'), 'speaker-0')}${line(47, '0:47', words(40, 'four'), 'speaker-0')}
    ${line(70.5, '1:10', 'A clip of <b>someone else</b>.', 'speaker-1')}${line(75, '1:15', words(5, 'five'), 'speaker-0')}
    <h3>Later</h3>
    ${line(3723.9, '1:02:03', words(5, 'six'), 'speaker-0')}${line(3730, '1:02:10', '', 'speaker-0')}${line(3735, '1:02:15', words(5, 'seven'), 'speaker-0')}
    </div></article></main></div>`,
  // A clipped note on another site, with the video's player in it.
  'https://notes.example/clip': `<title>Clip</title><article><h1>Clip</h1><iframe src="https://www.youtube.com/embed/BBBBBBBBBBB"></iframe>
    <div class="youtube transcript"><h2>Transcript</h2>${noteLine('0:05', words(60, 'one'))}${noteLine('1:01:05', words(60, 'two'))}${noteLine('soon', words(60, 'three'))}</div></article>`,
  // The same without a player: nothing says which video.
  'https://notes.example/bare': `<title>Bare</title><article><h1>Bare</h1><div class="transcript">${noteLine('0:05', words(120, 'one'))}${noteLine('2:00', words(120, 'two'))}</div></article>`,
};
// Save slides. The reader's page again, its player a frame of the page's own site, as YouTube's embed is on
// YouTube (colourPlayer.mjs: red, green, then blue, a second each).
const SLIDES = 'https://www.youtube.com/watch?v=CCCCCCCCCCC';
PAGES[SLIDES] = `<title>Stale - YouTube</title><div class="obsidian-reader-content"><main><h1>Three colours</h1>
  <div class="metadata"><div class="metadata-details"><span class="metadata-author">The Channel</span><span> · </span><span>August 11, 2026</span></div></div>
  <article><iframe src="https://www.youtube.com/embed/CCCCCCCCCCC" width="320" height="180"></iframe><p>${DESCRIPTION}<br>Chapters:<br>00:00 Warm<br>00:01 Cool, not 2:30pm's 12:345</p>
  <div class="youtube transcript"><h2>Transcript</h2><h3>Warm</h3>${line(0.5, '0:00', 'Red <i>&amp;</i> "first".', 'speaker-0')}
  <h3>Cool</h3>${line(1.5, '0:01', 'Green.', 'speaker-0')}${line(2.5, '0:02', 'Blue.', 'speaker-1')}${line('', 'later', 'No time.', 'speaker-0')}</div></article></main></div>`;
PAGES['https://www.youtube.com/embed/CCCCCCCCCCC'] = COLOUR_PLAYER;
// The same player under a transcript whose paragraphs stay on a picture, leave it and come back to it: red three
// times (the chapter changing under it), green, red again, blue twice.
const STAYS = 'https://www.youtube.com/watch?v=DDDDDDDDDDD';
PAGES[STAYS] = `<title>Stays - YouTube</title><div class="obsidian-reader-content"><main><h1>Stays</h1>
  <article><iframe src="https://www.youtube.com/embed/CCCCCCCCCCC" width="320" height="180"></iframe>
  <div class="youtube transcript"><h2>Transcript</h2><h3>Warm</h3>${line(0.3, '0:00', 'One.', 'speaker-0')}${line(0.5, '0:00', 'Two.', 'speaker-1')}
  <h3>Cool</h3>${line(0.7, '0:00', 'Three.', 'speaker-0')}${line(1.5, '0:01', 'Four.', 'speaker-1')}${line(0.6, '0:00', 'Five.', 'speaker-0')}${line(2.4, '0:02', 'Six.', 'speaker-1')}${line(2.7, '0:02', 'Seven.', 'speaker-0')}</div></article></main></div>`;

const EXPECTED = [
  '## Transcript', '### Opening',
  `[0:00](${VIDEO}&t=0s) ${words(40, 'one')} ${words(40, 'two')} ${words(40, 'three')}`,
  `[0:47](${VIDEO}&t=47s) ${words(40, 'four')}`,
  `[1:10](${VIDEO}&t=70s) A clip of someone else.`,
  `[1:15](${VIDEO}&t=75s) ${words(5, 'five')}`,
  '### Later',
  `[1:02:03](${VIDEO}&t=3723s) ${words(5, 'six')} ${words(5, 'seven')}`,
].join('\n\n');

const browser = await chromium.launch({ executablePath: process.env.CHROME_EXECUTABLE });
const page = await browser.newPage();
await page.route('**/*', route => {
  const body = PAGES[route.request().url()];
  return body ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>${body}</body></html>` }) : route.abort();
});
/** The page's article; `nest` first puts each line's words back inside its <p>, where the reader's script has them. */
const capture = async (url, nest = false) => {
  await page.goto(url);
  if (nest) await page.evaluate(() => {
    for (const text of document.querySelectorAll('.transcript-segment-text')) {
      const stray = text.nextElementSibling;
      text.previousElementSibling.append(text);
      if (stray?.matches('p:empty')) stray.remove();
    }
  });
  await page.addScriptTag({ content: bundle });
  return page.evaluate(() => {
    const article = lib.captureArticle();
    return { article, fit: lib.articleFit(), markdown: lib.articleMarkdown(article) };
  });
};

try {
  const reader = await capture(READER, true);
  assert.equal(await page.locator('.transcript-segment .transcript-segment-text').count(), 9, 'the words are inside their lines, as the reader has them');
  const { title, byline, publishedAt } = reader.article;
  assert.deepEqual({ title, byline, publishedAt }, { title: 'A talk', byline: 'The Channel', publishedAt: 'August 11, 2026' }, 'the reader\'s details, not the stale <head>');
  assert.ok(reader.fit.isArticle, 'a page with a transcript is one to save as an article');
  assert.ok(reader.markdown.endsWith(`${DESCRIPTION}\n\n${EXPECTED}\n`), reader.markdown);
  assert.ok(!/Pin player|scrub/.test(reader.markdown), 'the reader\'s controls are not the article');
  const html = reader.article.html;
  assert.ok(html.includes(`<h3>Later</h3><p><a href="${VIDEO}&amp;t=3723s">1:02:03</a> six`), html);
  assert.equal(html.match(/<p>/g).length, 6, 'the description and five paragraphs for nine lines');
  assert.ok(!/class=|data-timestamp|<strong/.test(html), 'none of the lines\' own markup is left');

  // A saved copy of the reader's page, read by the HTML parser: each line's words follow its <p>.
  const parsed = await capture(READER);
  assert.equal(await page.locator('.transcript-segment .transcript-segment-text').count(), 0);
  assert.equal(parsed.markdown, reader.markdown);

  // A clipped note: the time's words say when; a time that is none ("soon") starts no paragraph of its own words.
  const note = await capture('https://notes.example/clip');
  const clip = 'https://www.youtube.com/watch?v=BBBBBBBBBBB';
  assert.ok(note.markdown.endsWith(`## Transcript\n\n[0:05](${clip}&t=5s) ${words(60, 'one')} ${words(60, 'two')}\n\n${words(60, 'three')}\n`), note.markdown);

  const bare = await capture('https://notes.example/bare');
  assert.ok(bare.markdown.endsWith(`\n\n**0:05** ${words(120, 'one')}\n\n**2:00** ${words(120, 'two')}\n`), bare.markdown);
  assert.ok(!bare.article.html.includes('<a '), 'no link without a video to link to');

  // Save slides: a slide for each paragraph, the video's picture at its time beside it.
  await page.goto(SLIDES);
  const player = page.frames().find(frame => frame.url().includes('/embed/'));
  await player.waitForFunction(() => window.ready, null, { timeout: 15_000 });
  await page.addScriptTag({ content: slidesBundle });
  const made = await page.evaluate(async () => {
    const statuses = [];
    const slides = await deck.captureSlides(new AbortController().signal, status => statuses.push(status));
    return { title: slides.article.title, slides: slides.slides.length, pictures: slides.pictures, html: deck.slidesDocument(slides), markdown: deck.slidesMarkdown(slides), statuses };
  });
  assert.deepEqual({ title: made.title, slides: made.slides, pictures: made.pictures }, { title: 'Three colours', slides: 4, pictures: 3 });
  // As Markdown: the title, channel, date and source, then the video's description, its chapter times
  // linked to the video; then each slide its picture, then its words; a heading where the chapter changes;
  // the pictures at the end. The transcript is not written twice.
  // Each picture is a WebP (Chromium writes one; where a browser does not, a JPEG), no wider than 960.
  const frame = at => `\\[frame-${at}\\]: data:image/webp;base64,[A-Za-z0-9+/=]+`;
  assert.deepEqual(await page.evaluate(() => [deck.frameSize(1920, 1080), deck.frameSize(1280, 720), deck.frameSize(320, 180), deck.frameSize(1080, 1920)]),
    [{ width: 960, height: 540 }, { width: 960, height: 540 }, { width: 320, height: 180 }, { width: 960, height: 1707 }], 'a frame is written at most 960 wide, in its shape; a smaller one as it is');
  assert.match(made.markdown, new RegExp(`^${[
    `---\ntitle: "Three colours"\nsource: "${SLIDES}"\nchannel: "The Channel"\npublished: "2026-08-11"\ncreated: "\\d{4}-\\d{2}-\\d{2}"\ntype: "video"\n---`,
    '# Three colours', `The Channel · 8/11/2026 · <${SLIDES}>`,
    `${DESCRIPTION}\nChapters:\n\\[00:00\\]\\(${SLIDES}&t=0s\\) Warm\n\\[00:01\\]\\(${SLIDES}&t=1s\\) Cool, not \\[2:30\\]\\(${SLIDES}&t=150s\\)pm's 12:345`, '---',
    '## Warm', '!\\[The video at 0:00\\]\\[frame-1\\]', `\\[0:00\\]\\(${SLIDES}&t=0s\\) Red & "first"\\.`, '---',
    '## Cool', '!\\[The video at 0:01\\]\\[frame-2\\]', `\\[0:01\\]\\(${SLIDES}&t=1s\\) Green\\.`, '---',
    '!\\[The video at 0:02\\]\\[frame-3\\]', `\\[0:02\\]\\(${SLIDES}&t=2s\\) Blue\\.`, '---',
    'No time\\.',
  ].join('\n\n').replaceAll('?', '\\?')}\n\n${frame(1)}\n${frame(2)}\n${frame(3)}\n$`));
  assert.deepEqual(made.statuses, ['Reading the video at 0:00 (1 of 4)', 'Reading the video at 0:01 (2 of 4)', 'Reading the video at 0:02 (3 of 4)']);
  // While it ran the video was silent and paused at each move; afterwards it is where and as it was.
  const moves = await player.evaluate(() => window.moves);
  assert.deepEqual(moves.slice(1, -1), [0.5, 1.5, 2.5].map(to => ({ to, muted: true, paused: true })), 'after the page\'s own move, before the one back');
  assert.equal(moves.length, 5);
  assert.deepEqual(await player.evaluate(() => { const video = document.querySelector('video'); return [video.currentTime, video.muted, video.volume, video.paused]; }), [1, false, 0.6, true]);
  // The file: opened alone, it asks for nothing, and each slide's picture is the video's at its time.
  const requests = [];
  page.on('request', request => requests.push(request.url()));
  await page.goto('about:blank');
  await page.setContent(made.html);
  const shown = await page.evaluate(() => Promise.all([...document.querySelectorAll('.slide')].map(async slide => {
    const image = slide.querySelector('img');
    let colour = null;
    if (image) {
      await image.decode();
      const canvas = Object.assign(document.createElement('canvas'), { width: 1, height: 1 });
      const context = canvas.getContext('2d');
      context.drawImage(image, image.naturalWidth / 2, image.naturalHeight / 2, 1, 1, 0, 0, 1, 1);
      const [red, green, blue] = context.getImageData(0, 0, 1, 1).data;
      colour = red > 150 && green < 100 ? 'red' : green > 150 && red < 100 && blue < 100 ? 'green' : blue > 150 && green < 100 ? 'blue' : `${red},${green},${blue}`;
    }
    const link = slide.querySelector('a');
    return { colour, width: image?.naturalWidth, chapter: slide.querySelector('h2')?.textContent, words: slide.querySelector('p').textContent, link: link?.getAttribute('href') };
  })));
  assert.deepEqual(shown, [
    { colour: 'red', width: 320, chapter: 'Warm', words: '0:00 Red & "first".', link: `${SLIDES}&t=0s` },
    { colour: 'green', width: 320, chapter: 'Cool', words: '0:01 Green.', link: `${SLIDES}&t=1s` },
    { colour: 'blue', width: 320, chapter: 'Cool', words: '0:02 Blue.', link: `${SLIDES}&t=2s` },
    { colour: null, width: undefined, chapter: 'Cool', words: 'No time.', link: undefined },
  ]);
  assert.equal(await page.locator('h1').textContent(), 'Three colours');
  assert.equal(await page.locator('header .details').textContent(), 'The Channel · August 11, 2026 · Source');
  assert.deepEqual(await page.locator('header .description a').evaluateAll(links => links.map(link => [link.textContent, link.getAttribute('href')])),
    [['00:00', `${SLIDES}&t=0s`], ['00:01', `${SLIDES}&t=1s`], ['2:30', `${SLIDES}&t=150s`]], 'the description\'s times link to the video');
  assert.equal(await page.locator('.transcript, header h2').count(), 0, 'the transcript is in the slides only');
  assert.deepEqual(requests, [], 'the slides ask the network for nothing');
  assert.ok(!/<script|<i>/.test(made.html), 'the page\'s words are text in the file');

  // A picture that stays up is written once, the paragraphs said over it under it; only one after another:
  // left and come back to, it is written again at that time.
  await page.goto(STAYS);
  await page.frames().find(frame => frame.url().includes('/embed/')).waitForFunction(() => window.ready, null, { timeout: 15_000 });
  await page.addScriptTag({ content: slidesBundle });
  assert.deepEqual(await page.evaluate(() => {
    const grey = (...cells) => Uint8Array.from({ length: 2304 }, (_, at) => cells[at] ?? 100);
    return [deck.sameLook(grey(), grey()), deck.sameLook(grey(120, 120), grey()), deck.sameLook(grey(...Array(23).fill(200)), grey()),
      deck.sameLook(grey(...Array(24).fill(200)), grey()), deck.sameLook(grey(), grey().subarray(1))];
  }), [true, true, true, false, false], 'the same but for noise, or for 23 of 2304 cells; not for 24, or another size');
  const stays = await page.evaluate(async () => {
    const slides = await deck.captureSlides(new AbortController().signal, () => {});
    return { slides: slides.slides.map(slide => [slide.text, !!slide.picture, !!slide.repeat]), pictures: slides.pictures, repeats: slides.repeats, html: deck.slidesDocument(slides), markdown: deck.slidesMarkdown(slides) };
  });
  assert.deepEqual(stays.slides, [['One.', true, false], ['Two.', false, true], ['Three.', false, true], ['Four.', true, false], ['Five.', true, false], ['Six.', true, false], ['Seven.', false, true]]);
  assert.deepEqual([stays.pictures, stays.repeats], [4, 3]);
  const t = seconds => `\\[0:0${seconds}\\]\\(${STAYS}&t=${seconds}s\\)`.replaceAll('?', '\\?');
  assert.match(stays.markdown, new RegExp(`\n\n---\n\n${[
    `## Warm\n\n!\\[The video at 0:00\\]\\[frame-1\\]\n\n${t(0)} One\\.\n\n${t(0)} Two\\.\n\n## Cool\n\n${t(0)} Three\\.`,
    `!\\[The video at 0:01\\]\\[frame-2\\]\n\n${t(1)} Four\\.`,
    `!\\[The video at 0:00\\]\\[frame-3\\]\n\n${t(0)} Five\\.`,
    `!\\[The video at 0:02\\]\\[frame-4\\]\n\n${t(2)} Six\\.\n\n${t(2)} Seven\\.`,
  ].join('\n\n---\n\n')}\n\n(\\[frame-\\d\\]: data:image/webp;base64,[A-Za-z0-9+/=]+\n){4}$`));
  await page.goto('about:blank');
  await page.setContent(stays.html);
  assert.deepEqual(await page.locator('.slide').evaluateAll(slides => slides.map(slide => [slide.querySelectorAll('img').length, ...[...slide.querySelectorAll('.notes > *')].map(part => `${part.tagName} ${part.textContent}`)])), [
    [1, 'H2 Warm', 'P 0:00 One.', 'P 0:00 Two.', 'H2 Cool', 'P 0:00 Three.'],
    [1, 'H2 Cool', 'P 0:01 Four.'],
    [1, 'H2 Cool', 'P 0:00 Five.'],
    [1, 'H2 Cool', 'P 0:02 Six.', 'P 0:02 Seven.'],
  ], 'a slide for each picture, its paragraphs beside it, the chapter where it changes');

  // Printed, a slide is a landscape page; one with more paragraphs than fit goes on over the next page, none of
  // its words cut off (4.89.0 gave a slide the page's height, and what did not fit was lost).
  await page.goto(STAYS);
  await page.addScriptTag({ content: slidesBundle });
  const long = await page.evaluate(picture => deck.slidesDocument({
    article: { title: 'Long', url: 'https://notes.example/long', html: '', words: 0, source: 'page' }, video: null, pictures: 2, repeats: 40,
    slides: [{ seconds: 0, text: 'Short.', picture }, ...Array.from({ length: 41 }, (_, at) => ({ seconds: 10 + at, text: `Paragraph ${at + 1} ${'of what was said over the slide '.repeat(4)}end ${at + 1}.`, ...(at ? { repeat: true } : { picture }) }))],
  }), stays.markdown.match(/data:image\/webp;base64,[A-Za-z0-9+/=]+/)[0]);
  await page.goto('about:blank');
  await page.setContent(long);
  await page.emulateMedia({ media: 'print' });
  const cut = await page.locator('.slide').evaluateAll(slides => slides.map(slide => {
    const box = slide.getBoundingClientRect(), last = [...slide.querySelectorAll('.notes p')].pop().getBoundingClientRect();
    return Math.round(last.bottom - box.bottom);
  }));
  assert.ok(cut.every(over => over <= 0), `every slide holds its last paragraph when printed (${cut} px past its end)`);
  const pdf = (await page.pdf({ landscape: true, format: 'A4' })).toString('latin1');
  const pages = pdf.match(/\/Type\s*\/Page[^s]/g)?.length;
  assert.ok(pages >= 4, `the long slide goes on over pages of its own (${pages} pages)`);
  await page.emulateMedia({ media: 'screen' });

  // No transcript, no video: said, and nothing is made.
  await page.goto('https://notes.example/bare');
  await page.addScriptTag({ content: slidesBundle });
  const failure = () => page.evaluate(() => deck.captureSlides(new AbortController().signal, () => {}).then(() => 'made', error => error.message));
  assert.match(await failure(), /no video with a picture yet/);
  await page.evaluate(() => document.querySelector('.transcript').remove());
  assert.match(await failure(), /no video transcript on this page/);

  console.log('PASS: slides of a transcript, each with the frame the player showed at its time (silent and paused meanwhile, put back after), in a file that asks for nothing; a picture that stays up written once, its paragraphs under it.');
  console.log('PASS: a transcript\'s lines regrouped into paragraphs at chapters, speakers and 100 words, each linked to its time in the video; the reader\'s title, channel and date; a parsed copy and a clipped note the same; times alone without a video.');
} finally {
  await browser.close();
}
