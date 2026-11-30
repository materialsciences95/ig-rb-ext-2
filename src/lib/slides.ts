// Save slides: a video's transcript (transcript.ts) as one slide per paragraph, the video's picture at
// that moment beside its words. The pictures come from the player in the page: the video is moved to
// each paragraph's time, silenced and paused, and the frame it shows is copied. Nothing is requested
// but what the player itself loads to show those moments.

import { articleMarkdown, captureArticle, type Article } from './article';
import { escapeText } from './chat/markdown';
import { escapeHtml } from './library/export';
import { clock, transcriptParagraphs, transcriptVideo, videoAt, type TranscriptParagraph } from './transcript';
import { SAVED_PAGE_POLICY } from '../../packages/browser-guard/src/inertCopy';

// A frame wider than this is scaled down to it, and written at this quality: a lecture's hundred frames at
// 1280 and 0.85 made a file of 15 MB, more than a phone's reader opened. So wide, words on a slide still read.
const FRAME_WIDTH = 960;
const FRAME_QUALITY = 0.7;
// A frame that looks as the one before it did is not written again: its paragraph goes under that picture
// (a slide that stays up while several paragraphs are said). How two are compared: each drawn this small, in
// greys; they look the same when no more than this share of the cells differ, a cell by more than this of 255.
// Strict on purpose: a line added to a slide, or a speaker moving in a corner, is a different picture.
const LOOK_WIDTH = 64;
const LOOK_HEIGHT = 36;
const CELL_DIFFERS = 32;
const CELLS_MAY_DIFFER = 0.01;
// How long the player may take to show a moment (it loads that part of the video first).
const SEEK_MS = 10_000;
// After the player says it is there, how long its picture may take to be drawn.
const DRAW_MS = 500;

export interface Slide extends TranscriptParagraph {
  /** The video's frame at its time, as a data: address; none where it could not be read, or for a `repeat`. */
  picture?: string;
  /** The video showed what it showed for the slide before: this one is written under that slide's picture. */
  repeat?: true;
}

/** A page's slides, to be written as a file (`slidesDocument`, `slidesMarkdown`). */
export interface Slides {
  /** The page's article without its transcript: the title, channel and date, and the video's description. */
  article: Article;
  slides: Slide[];
  /** The YouTube video they are of, when the page says which: its times are links to it. */
  video: string | null;
  /** How many slides have a picture. */
  pictures: number;
  /** How many more are under the picture of the slide before (`Slide.repeat`). */
  repeats: number;
}

/**
 * The video the page plays: the largest one with a picture, in the page or in a frame of the page's own
 * site (Obsidian's reader plays YouTube's embed inside YouTube's page). Another site's frame can't be read.
 */
export function findVideo(doc: Document = document): HTMLVideoElement | null {
  const frames = [...doc.querySelectorAll('iframe')].flatMap(frame => {
    try { return frame.contentDocument ? [frame.contentDocument] : []; } catch { return []; }
  });
  const area = (video: HTMLVideoElement) => video.videoWidth * video.videoHeight;
  const [largest] = [doc, ...frames].flatMap(holder => [...holder.querySelectorAll('video')]).filter(area).sort((a, b) => area(b) - area(a));
  return largest ?? null;
}

/** Resolves true when `subscribe` calls back, false after `ms`. */
const within = (ms: number, subscribe: (done: () => void) => void) => new Promise<boolean>(resolve => {
  const timer = setTimeout(() => resolve(false), ms);
  subscribe(() => { clearTimeout(timer); resolve(true); });
});

/** The size a frame of the video is written at: its own, or `FRAME_WIDTH` wide in the same shape. */
export function frameSize(width: number, height: number) {
  const scale = Math.min(1, FRAME_WIDTH / width);
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

/** The canvas as a data: address: WebP (a third to a half of the JPEG), or JPEG where the browser writes no WebP (WebKit). */
function framePicture(canvas: HTMLCanvasElement): string {
  const webp = canvas.toDataURL('image/webp', FRAME_QUALITY);
  return webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', FRAME_QUALITY);
}

/** A picture drawn small, in greys: what `sameLook` compares. */
function lookOf(picture: HTMLCanvasElement): Uint8Array {
  const small = Object.assign(document.createElement('canvas'), { width: LOOK_WIDTH, height: LOOK_HEIGHT });
  const context = small.getContext('2d', { willReadFrequently: true })!;
  context.drawImage(picture, 0, 0, LOOK_WIDTH, LOOK_HEIGHT);
  const { data } = context.getImageData(0, 0, LOOK_WIDTH, LOOK_HEIGHT);
  return Uint8Array.from({ length: LOOK_WIDTH * LOOK_HEIGHT }, (_, cell) => (data[cell * 4] * 3 + data[cell * 4 + 1] * 6 + data[cell * 4 + 2]) / 10);
}

/** Whether two pictures (`lookOf`) look the same: all but a few of their cells alike. */
export function sameLook(one: Uint8Array, other: Uint8Array): boolean {
  let differ = 0;
  for (let cell = 0; cell < one.length; cell++) if (Math.abs(one[cell] - other[cell]) > CELL_DIFFERS) differ++;
  return one.length === other.length && differ <= one.length * CELLS_MAY_DIFFER;
}

/** The video's picture at `seconds`, or null when the player never got there or its picture may not be read. */
async function frameAt(video: HTMLVideoElement, seconds: number): Promise<{ picture: string; look: Uint8Array } | null> {
  const end = Number.isFinite(video.duration) ? Math.max(0, video.duration - 0.1) : seconds;
  const there = within(SEEK_MS, done => video.addEventListener('seeked', done, { once: true }));
  const drawn = within(SEEK_MS + DRAW_MS, done => video.requestVideoFrameCallback?.(done));
  video.currentTime = Math.min(seconds, end);
  if (!await there) return null;
  // The new picture reaches the screen a moment after 'seeked' (never, in a tab not shown: then what is there is drawn).
  await Promise.race([drawn, new Promise(resolve => setTimeout(resolve, DRAW_MS))]);
  const canvas = Object.assign(document.createElement('canvas'), frameSize(video.videoWidth, video.videoHeight));
  try {
    canvas.getContext('2d')!.drawImage(video, 0, 0, canvas.width, canvas.height);
    return { picture: framePicture(canvas), look: lookOf(canvas) };
  } catch { return null; } // another site's file, played without its leave to read it
}

/**
 * Fills each slide's picture from the video, in order; a slide the video shows the same picture for as for
 * the one before is marked `repeat` instead, and has none. Only slides one after another share a picture:
 * a picture the video comes back to later is written again, at that time. While it runs the video is silent and paused;
 * afterwards it is where it was, as loud, and playing if it was. `signal` ends it early: the slides
 * after that keep no picture.
 */
export async function captureFrames(video: HTMLVideoElement, slides: Slide[], signal: AbortSignal, onProgress: (status: string) => void) {
  const was = { time: video.currentTime, muted: video.muted, paused: video.paused };
  video.muted = true;
  video.pause();
  // What the last picture written looks like; none after a slide without one.
  let shown: Uint8Array | undefined;
  try {
    for (const [at, slide] of slides.entries()) {
      if (signal.aborted) break;
      if (Number.isNaN(slide.seconds)) { shown = undefined; continue; }
      onProgress(`Reading the video at ${clock(slide.seconds)} (${at + 1} of ${slides.length})`);
      const frame = await frameAt(video, slide.seconds);
      if (frame && shown && sameLook(frame.look, shown)) { slide.repeat = true; continue; }
      slide.picture = frame?.picture;
      shown = frame?.look;
    }
  } finally {
    video.currentTime = was.time;
    video.muted = was.muted;
    if (!was.paused) void video.play().catch(() => { /* the player's to start again */ });
  }
}

/** The slides as they are written: each with those after it that its picture stayed up for (`Slide.repeat`). */
function grouped(slides: Slide[]): Slide[][] {
  const groups: Slide[][] = [];
  for (const slide of slides) {
    if (slide.repeat && groups.length) groups[groups.length - 1].push(slide);
    else groups.push([slide]);
  }
  return groups;
}

/** The slides as one HTML file that asks the network for nothing: a slide a screen, and a page when printed. */
export function slidesDocument({ article, slides, video }: Slides): string {
  const details = [article.byline, article.publishedAt].filter(Boolean).map(detail => escapeHtml(detail!))
    .concat(`<a href="${escapeHtml(article.url)}">Source</a>`).join(' · ');
  // Cleaned by captureArticle: no script, style or handler of the page's.
  const description = article.html && `<div class="description">\n${article.html}\n</div>\n`;
  const time = (seconds: number) => Number.isNaN(seconds) ? ''
    : video ? `<a href="${escapeHtml(videoAt(video, seconds))}">${clock(seconds)}</a> ` : `<strong>${clock(seconds)}</strong> `;
  // A slide's words, and after them those of the slides its picture stayed up for; the chapter where it changes.
  const notes = (group: Slide[]) => group.map((slide, at) =>
    `${slide.chapter && slide.chapter !== group[at - 1]?.chapter ? `<h2>${escapeHtml(slide.chapter)}</h2>\n` : ''}<p>${time(slide.seconds)}${escapeHtml(slide.text)}</p>`).join('\n');
  const sections = grouped(slides).map(group => `<section class="slide">
${group[0].picture ? `<figure><img src="${group[0].picture}" alt="The video at ${clock(group[0].seconds)}"></figure>\n` : ''}<div class="notes">
${notes(group)}
</div>
</section>`).join('\n');
  return `<!DOCTYPE html>
<html lang="${escapeHtml(document.documentElement.lang || 'en')}">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${SAVED_PAGE_POLICY}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(article.title)}</title>
<style>:root{color-scheme:light dark}body{margin:0;font:17px/1.55 system-ui,sans-serif}header{padding:2rem;max-width:50rem}h1{margin:0 0 .5rem}.details{opacity:.7;margin:0}.description{margin-top:1.5rem;overflow-wrap:anywhere}.description p{margin:0 0 1em}.slide{display:flex;gap:2rem;align-items:center;box-sizing:border-box;min-height:100vh;padding:2rem;border-top:1px solid #8884}figure{flex:3;min-width:0;margin:0}img{display:block;width:100%;height:auto;border-radius:6px}.notes{flex:2;min-width:0}h2{font-size:1.1em;margin:0 0 .5rem}p{margin:0}.notes p+p{margin-top:.8em}.notes p+h2{margin-top:1.2em}@media (max-width:800px){.slide{flex-direction:column;align-items:stretch;min-height:0}}@media print{.slide{display:flow-root;min-height:0;break-after:page;border:0}figure{float:left;width:58%;margin:0 2rem 1rem 0;break-inside:avoid}.notes p{break-inside:avoid}.notes h2{break-after:avoid}}@page{size:landscape}</style>
</head>
<body>
<header>
<h1>${escapeHtml(article.title)}</h1>
<p class="details">${details}</p>
${description}</header>
${sections}
</body>
</html>`;
}

/**
 * The slides as Markdown, for a reader that shows it (the cs-learning hub, Obsidian): Markdown has no side
 * by side, so each slide is its picture, then its words (and those of the slides its picture stayed up
 * for, a paragraph each), a rule between slides and a heading where the chapter changes. The pictures are in the file, named in the text and kept at its end (as Save chat's
 * are), so the text stays readable.
 */
export function slidesMarkdown({ article, slides, video }: Slides): string {
  const pictures: string[] = [];
  let chapter: string | undefined;
  const paragraph = (slide: Slide) => {
    const time = Number.isNaN(slide.seconds) ? '' : video ? `[${clock(slide.seconds)}](${videoAt(video, slide.seconds)}) ` : `**${clock(slide.seconds)}** `;
    const heading = slide.chapter && slide.chapter !== chapter ? `## ${escapeText(slide.chapter)}\n\n` : '';
    chapter = slide.chapter;
    const picture = slide.picture ? `![The video at ${clock(slide.seconds)}][frame-${pictures.push(slide.picture)}]\n\n` : '';
    return `${heading}${picture}${time}${escapeText(slide.text)}`;
  };
  const sections = grouped(slides).map(group => group.map(paragraph).join('\n\n'));
  const frames = pictures.map((data, at) => `[frame-${at + 1}]: ${data}`).join('\n');
  // The title, channel, date and source, then the video's description, as Save article's Markdown has them.
  return `${articleMarkdown(article, 'video').trimEnd()}\n\n---\n\n${sections.join('\n\n---\n\n')}\n${frames && `\n${frames}\n`}`;
}

/** The page's transcript as slides, each with the video's picture at its time. */
export async function captureSlides(signal: AbortSignal, onProgress: (status: string) => void): Promise<Slides> {
  const slides: Slide[] = transcriptParagraphs(document);
  if (!slides.length) throw new Error('no video transcript on this page (open the video in Obsidian\'s reader)');
  const video = findVideo();
  if (!video) throw new Error('no video with a picture yet: play it for a moment first');
  if (video.closest('.ad-showing')) throw new Error('an advert is playing: try again after it');
  await captureFrames(video, slides, signal, onProgress);
  const pictures = slides.filter(slide => slide.picture).length;
  if (!pictures) throw new Error('the video\'s picture could not be read (a protected video, or one that never loaded)');
  const article: Article = captureArticle(document, location.href, true, null) ?? { title: document.title, url: location.href, html: '', words: 0, source: 'page' };
  return { article, slides, video: transcriptVideo(document.body, location.href), pictures, repeats: slides.filter(slide => slide.repeat).length };
}
