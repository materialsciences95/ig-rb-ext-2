// Article capture - the readable content of the article on this page, as clean HTML.
// Works on what the site sent to this browser: the article in the page (also when an
// overlay covers it), the full text in the page's structured data, or a chord sheet.

import { captureChordSheet } from './chordSheet';
import { escapeHtml, frontmatter, propertyDate, today } from './library/export';
import { toMarkdown } from './chat/markdown';
import { inertCopy } from '../../packages/browser-guard/src/inertCopy';
import { hasTranscript, readerDetails, reflowTranscripts } from './transcript';
import { DEFAULT_MEDIA_CHOICES, pictureSources, playerElement, playerOf, videoFileOf } from './saveMedia';
import type { MediaChoices, Player } from './saveMedia';

export interface Article {
  title: string;
  byline?: string;
  publishedAt?: string;
  url: string;
  /** The article body: cleaned HTML. */
  html: string;
  words: number;
  /** Where the body came from. */
  source: 'page' | 'structured data';
}

// Containers that usually hold an article body.
const BODY_SELECTOR = 'article, [itemprop="articleBody"], [role="article"], main, [class*="article-body" i], [class*="story-body" i], [class*="post-content" i], [class*="entry-content" i]';
// Parts of a page around an article that are not the article: controls, menus, ads, teasers.
const FURNITURE_SELECTOR = [
  'iframe, embed, object, form, button, input, select, textarea, nav, aside, footer, [role="dialog"]',
  ...['advert', 'paywall', 'newsletter', 'subscribe', 'related', 'recommend', 'share', 'social', 'comment', 'promo']
    .flatMap(word => [`[class*="${word}" i]`, `[id*="${word}" i]`]),
  '[class^="ad-" i], [class*=" ad-" i], [id^="ad-" i]',
].join(', ');
// What Save article leaves out: the furniture, and what draws with the site's styles or scripts. (An article
// kept in its site's style, savePage's articleOnly, leaves out the furniture only.)
const NOISE_SELECTOR = `script, style, noscript, template, link, meta, base, svg, canvas, ${FURNITURE_SELECTOR}`;
const KEPT_ATTRIBUTES = new Set(['href', 'src', 'srcset', 'alt', 'title', 'colspan', 'rowspan', 'datetime', 'width', 'height']);
// A picture shown this small (a byline's headshot, a logo) is the page's furniture: left out of the Markdown.
export const ICON_SIZE = 100;
// A body with less text than this is a teaser, not the article.
const MIN_BODY_LENGTH = 200;
// A narrower container holding at least this share of the best one's text is the better pick.
const SPECIFIC_ENOUGH = 0.8;
// The structured data wins when it has this much more text than the page shows.
const STRUCTURED_DATA_MARGIN = 1.3;

// Fewer words than this means the site sent only an excerpt.
export const EXCERPT_WORDS = 150;

/** The article's text: the page's, or its structured data's when that holds clearly more. */
function articleText(doc: Document) {
  const data = structuredArticle(doc);
  const body = findBody(doc);
  const pageText = body?.textContent?.trim() ?? '';
  const dataText = data.articleBody?.trim() ?? '';
  const fromData = dataText.length > pageText.length * STRUCTURED_DATA_MARGIN;
  return { data, body, fromData, text: fromData ? dataText : pageText };
}

const wordCount = (text: string) => text.split(/\s+/).length;

// Pages that say they are one article (JSON-LD @type): news, blog posts, reviews, recipes, how-tos.
const ARTICLE_TYPES = /^(\w*Article|BlogPosting|LiveBlogPosting|Report|Review|Recipe|HowTo)$/;
// Without saying so, a page is an article only with this much prose in one <article> of its own.
const UNDECLARED_PROSE_WORDS = 300;

/** Words of prose: the text of the body's paragraphs (not its menus, buttons, captions or teasers' links). */
const proseWords = (body: Element) =>
  [...body.querySelectorAll('p')].reduce((words, paragraph) => {
    const text = paragraph.textContent?.trim();
    return text ? words + wordCount(text) : words;
  }, 0);

export interface ArticleFit {
  /** Words of the article's prose (or its structured data's text, when that holds more); Infinity for a chord sheet. */
  words: number;
  /** The page is an article: it says so and holds one, or holds one long article in an <article> of its own. */
  isArticle: boolean;
}

/**
 * Whether this page is an article, read without copying it (the html menu's glowing dot). Most pages have
 * some paragraphs and a <main>, which Save article will take, so text alone isn't enough: the page must
 * say it is an article (JSON-LD, og:type, article:published_time, itemprop="articleBody", or a video's
 * transcript in it: Obsidian's reader on a YouTube page) and hold at least an excerpt's worth of it, or
 * keep a long one in its own <article>, not one card among many (a front page).
 */
export function articleFit(doc: Document = document): ArticleFit {
  if (doc === document && captureChordSheet()) return { words: Infinity, isArticle: true };
  const { data, body } = articleText(doc);
  const words = Math.max(body ? proseWords(body) : 0, data.articleBody ? wordCount(data.articleBody.trim()) : 0);
  const declared = data.declared
    || /^article$/i.test(doc.querySelector('meta[property="og:type"]')?.getAttribute('content')?.trim() ?? '')
    || !!doc.querySelector('meta[property="article:published_time"], [itemprop="articleBody"]')
    || hasTranscript(body);
  const ownArticle = !!body?.closest('article, [role="article"]') && doc.querySelectorAll('article, [role="article"]').length <= 2;
  return { words, isArticle: declared ? words >= EXCERPT_WORDS : ownArticle && words >= UNDECLARED_PROSE_WORDS };
}

/**
 * The article on this page (or in `doc`, a copy of the page at `url`), or null when there is none.
 * `omitTranscripts`: without a video's transcript (Save slides writes that itself, under the rest).
 * `media`: which size of its pictures, and what of its videos and other sites' players (saveMedia.ts); null:
 * its pictures as the page has them, no players (Save slides shows the video itself).
 */
export function captureArticle(doc: Document = document, url = location.href, omitTranscripts = false, media: MediaChoices | null = DEFAULT_MEDIA_CHOICES): Article | null {
  const sheet = doc === document ? captureChordSheet() : null;
  if (sheet) return { ...sheet, url, source: 'structured data' };
  const { data, body, fromData, text } = articleText(doc);
  if (!text) return null;
  const meta = (selector: string) => doc.querySelector(selector)?.getAttribute('content')?.trim();
  const reader = readerDetails(doc);
  return {
    title: reader.title || data.headline || meta('meta[property="og:title"]') || doc.querySelector('h1')?.textContent?.trim() || doc.title,
    byline: reader.byline || data.author || meta('meta[name="author"]') || doc.querySelector('[rel="author"]')?.textContent?.trim() || undefined,
    publishedAt: reader.publishedAt || data.datePublished || meta('meta[property="article:published_time"]') || doc.querySelector('time[datetime]')?.getAttribute('datetime') || undefined,
    url,
    html: fromData ? text.split(/\n+/).map(paragraph => `<p>${escapeHtml(paragraph.trim())}</p>`).join('\n') : cleanHtml(body!, url, omitTranscripts, media),
    words: wordCount(text),
    source: fromData ? 'structured data' : 'page',
  };
}

/** The article as a standalone, readable HTML document. */
export function articleDocument(article: Article): string {
  const published = publishedDate(article);
  const details = [
    article.byline && escapeHtml(article.byline),
    published && escapeHtml(published),
    `<a href="${escapeHtml(article.url)}">Source</a>`,
  ].filter(Boolean).join(' · ');
  return `<!DOCTYPE html>
<html lang="${escapeHtml(document.documentElement.lang || 'en')}">
<head>
<meta charset="utf-8">
<title>${escapeHtml(article.title)}</title>
<style>body{max-width:42rem;margin:2rem auto;padding:0 1rem;font:18px/1.6 Georgia,serif}img,video{max-width:100%;height:auto}.graphic{position:relative;max-width:100%}.graphic img{display:block;width:100%}.label{position:absolute}.label *{margin:0}.details{color:#666;font-size:.85em}.sheet{font:13px/1.5 ui-monospace,Menlo,Consolas,monospace;overflow-x:auto}.sheet b{color:#b45309}.chords{display:flex;flex-wrap:wrap;gap:1rem}.chords figure{margin:0;text-align:center;font:12px sans-serif}</style>
</head>
<body>
<article>
<h1>${escapeHtml(article.title)}</h1>
<p class="details">${details}</p>
${article.html}
</article>
</body>
</html>`;
}

const paragraphText = (element: Element) =>
  [...element.querySelectorAll('p')].reduce((length, paragraph) => length + (paragraph.textContent?.trim().length ?? 0), 0);

/** The element holding the article body: the most specific container with (nearly) the most paragraph text. */
function findBody(doc: Document): Element | null {
  const candidates = [...doc.querySelectorAll(BODY_SELECTOR)].map(element => ({ element, length: paragraphText(element) }));
  const most = Math.max(0, ...candidates.map(candidate => candidate.length));
  if (most >= MIN_BODY_LENGTH) {
    const good = candidates.filter(candidate => candidate.length >= most * SPECIFIC_ENOUGH).map(candidate => candidate.element);
    // The innermost of them: one that contains no other.
    return good.find(element => !good.some(other => other !== element && element.contains(other))) ?? null;
  }
  // No usual container: the element whose own paragraphs hold the most text.
  const byParent = new Map<Element, number>();
  for (const paragraph of doc.querySelectorAll('p')) {
    const parent = paragraph.parentElement;
    if (parent) byParent.set(parent, (byParent.get(parent) ?? 0) + (paragraph.textContent?.trim().length ?? 0));
  }
  const [best] = [...byParent].sort((a, b) => b[1] - a[1]);
  return best?.[0] ?? null;
}

/** A copy of the body without page furniture, styling hooks or relative addresses. */
function cleanHtml(body: Element, url: string, omitTranscripts: boolean, media: MediaChoices | null): string {
  // Copied into a document with no window: setting an image's src there loads nothing.
  const copy = inertCopy(body);
  // Read from the page (its layout, its pictures' sizes) while the copy's elements are still its own, in order.
  const kept = media ? keptMedia(body, copy, media) : null;
  const layout = readLayout(body, copy);
  // Before the player and the lines' classes and times go.
  reflowTranscripts(copy, url, omitTranscripts);
  // Another site's player is furniture, but not its video: a stand-in for it goes in its place, filled in below.
  const players = new Map<Element, Player>();
  for (const [frame, player] of kept?.players ?? []) {
    if (!copy.contains(frame)) continue;
    const stand = copy.ownerDocument.createElement('span');
    frame.replaceWith(stand);
    players.set(stand, player);
  }
  copy.querySelectorAll(NOISE_SELECTOR).forEach(element => element.remove());
  for (const element of copy.querySelectorAll('*')) {
    // Lazy-loaded images keep their real address in data-src.
    const lazySource = element.getAttribute('data-src');
    if (lazySource && element.tagName === 'IMG') element.setAttribute('src', lazySource);
    for (const { name } of [...element.attributes]) {
      if (!KEPT_ATTRIBUTES.has(name)) element.removeAttribute(name);
    }
    // The export is opened as a local file, so only web addresses are kept (no javascript: or data: links).
    for (const name of ['href', 'src']) {
      const value = element.getAttribute(name);
      if (!value) continue;
      const absolute = new URL(value, body.baseURI);
      if (/^https?:$/.test(absolute.protocol)) element.setAttribute(name, absolute.href);
      else element.removeAttribute(name);
    }
  }
  for (const [element, { className, style }] of layout) {
    element.setAttribute('class', className);
    if (style) element.setAttribute('style', style);
  }
  if (kept) keepMedia(copy, kept, players, media!);
  removeEmpty(copy);
  return copy.innerHTML.trim();
}

interface KeptMedia {
  /** Each picture's largest address (saveMedia.ts pictureSources), by its copy. */
  largest: Map<Element, string>;
  players: Map<Element, Player>;
  /** Each video's file (none for a stream a player assembles) and picture, by its copy. */
  videos: Map<Element, { src: string | null; poster: string | null }>;
}

/** What the copy keeps of the page's pictures, players and videos, read from the page's own elements. */
function keptMedia(body: Element, copy: Element, media: MediaChoices): KeptMedia {
  const kept: KeptMedia = { largest: new Map(), players: new Map(), videos: new Map() };
  const selector = 'img, iframe, video';
  const copies = [...copy.querySelectorAll(selector)];
  [...body.querySelectorAll(selector)].forEach((original, at) => {
    const twin = copies[at];
    if (original.localName === 'img') {
      const largest = media.pictures === 'largest' ? pictureSources(original as HTMLImageElement, { linked: false })[0] : undefined;
      if (largest) kept.largest.set(twin, largest);
    } else if (original.localName === 'iframe') {
      const player = playerOf(original);
      if (player) kept.players.set(twin, player);
    } else {
      let poster: string | null = null;
      try { poster = original.getAttribute('poster') ? new URL(original.getAttribute('poster')!, original.baseURI).href : null; } catch { /* no address */ }
      kept.videos.set(twin, { src: videoFileOf(original), poster: poster && /^https?:/.test(poster) ? poster : null });
    }
  });
  return kept;
}

/**
 * The pictures at their largest (none of the page's other sizes left to pick a smaller one), each player as
 * asked (its link, or playable: an article's file holds no video, and fetches no picture of it), each video a player of its file.
 */
function keepMedia(copy: Element, kept: KeptMedia, players: Map<Element, Player>, media: MediaChoices) {
  for (const [img, largest] of kept.largest) {
    if (!copy.contains(img)) continue;
    img.setAttribute('src', largest);
    img.removeAttribute('srcset');
    if (img.parentElement?.localName === 'picture') img.parentElement.querySelectorAll('source').forEach(source => source.remove());
  }
  // Its link only, unless kept playable: a picture of it would be asked of its site (YouTube's) each time the file is opened.
  for (const [stand, player] of players) stand.replaceWith(playerElement(copy.ownerDocument, player, media.videos === 'player'));
  for (const [video, { src, poster }] of kept.videos) {
    if (!copy.contains(video)) continue;
    if (!src) {
      // A stream only the site's player can play: its picture, if it has one.
      if (!poster) { video.remove(); continue; }
      const img = copy.ownerDocument.createElement('img');
      img.setAttribute('src', poster);
      img.setAttribute('alt', 'Video');
      video.replaceWith(img);
      continue;
    }
    video.setAttribute('src', src);
    video.querySelectorAll('source').forEach(source => source.remove());
    video.setAttribute('controls', '');
    video.setAttribute('preload', 'none');
    if (poster) video.setAttribute('poster', poster);
  }
}

const MEDIA = 'img, video, audio, picture, iframe, hr, td, th';

/** What removing the page's furniture left empty: a list item that held only a button, the list around it. */
function removeEmpty(root: Element) {
  for (const element of [...root.querySelectorAll('*')].reverse()) {
    if (!element.matches(`${MEDIA}, br, tr, tbody, thead, table`) && !element.textContent?.trim() && !element.querySelector(MEDIA)) element.remove();
  }
}

type Layout = Map<Element, { className: string; style?: string }>;

/**
 * What only the page's layout says, written onto the copy (its elements are the body's, in the same
 * order: read before anything is removed). The export has none of the site's styles, so:
 * - each picture keeps the size it was shown at (a byline's 40px headshot, sent as a 600px file,
 *   filled the column);
 * - text the page laid over a picture (a diagram's labels, as ai2html draws them: one <p> per line)
 *   stays where it was on it, or each line stood alone, a column of fragments under the picture;
 *   the graphic's other versions, hidden at this width, are left out.
 * A copy not laid out (a fetched clean copy) has none of this: the page's width and height stand.
 */
function readLayout(body: Element, copy: Element): Layout {
  const layout: Layout = new Map();
  const view = body.ownerDocument.defaultView;
  if (!view) return layout;
  const originals = [...body.querySelectorAll('*')];
  const copies = [...copy.querySelectorAll('*')];
  const copyOf = (element: Element) => copies[originals.indexOf(element)];
  originals.forEach((element, at) => {
    if (element.tagName === 'IMG') {
      const { width, height } = element.getBoundingClientRect();
      if (!width || !height) return;
      copies[at].setAttribute('width', String(Math.round(width)));
      copies[at].setAttribute('height', String(Math.round(height)));
      return;
    }
    const label = element as HTMLElement;
    const graphic = label.offsetParent;
    if (!graphic || !body.contains(graphic)) return;
    const shown = view.getComputedStyle(label);
    if (shown.position !== 'absolute' || !label.textContent?.trim() || !graphic.querySelector('img')) return;
    const box = graphic.getBoundingClientRect();
    const own = label.getBoundingClientRect();
    if (!box.width || !box.height || own.width <= 1 || own.height <= 1) return; // text for screen readers only
    const percent = (value: number, of: number) => `${(value / of * 100).toFixed(2)}%`;
    layout.set(copies[at], {
      className: 'label',
      style: `left:${percent(own.left - box.left, box.width)};top:${percent(own.top - box.top, box.height)};width:${percent(own.width, box.width)};`
        + `font-size:${shown.fontSize};line-height:${shown.lineHeight};font-weight:${shown.fontWeight};text-align:${shown.textAlign};white-space:${shown.whiteSpace};color:${shown.color}`,
    });
    if (layout.has(copyOf(graphic))) return;
    layout.set(copyOf(graphic), { className: 'graphic', style: `width:${Math.round(box.width)}px` });
    // A graphic drawn for other widths sits beside this one, hidden.
    for (const other of graphic.parentElement?.children ?? []) {
      if (other !== graphic && view.getComputedStyle(other).display === 'none') copyOf(other)?.remove();
    }
  });
  return layout;
}

/** The element holding the article on a page: the body found, with its headline when an <article> holds both. */
export function articleContainer(doc: Document): Element | null {
  const body = findBody(doc);
  return body?.closest('article') ?? body;
}

/**
 * For Save page with articleOnly: whether the page's element is left out of the copy. Kept: the
 * article (without what Save article removes, but with its pictures and drawings), what holds it,
 * the page's <head> and stylesheets, so the site's styles apply as they did. Elements of a shadow
 * root or a frame are its host's to decide.
 */
export function outsideArticle(article: Element): (element: Element) => boolean {
  const root = article.getRootNode();
  return element => {
    if (element.getRootNode() !== root || element.contains(article)) return false;
    if (article.contains(element)) return element.matches(FURNITURE_SELECTOR);
    return !element.closest('head') && !element.matches('style, link[rel~="stylesheet" i]');
  };
}

/** Whether a picture of the saved article is one the page showed as an icon. */
const isIcon = (image: Element) => {
  const width = Number(image.getAttribute('width'));
  const height = Number(image.getAttribute('height'));
  return (width > 0 && width < ICON_SIZE) || (height > 0 && height < ICON_SIZE);
};

/**
 * The article as Markdown: its properties (Obsidian's), then its title, byline, date and source, then the body
 * without icons. A video's (Save slides) is `type: video`, its byline the channel.
 */
export function articleMarkdown(article: Article, type: 'article' | 'video' = 'article'): string {
  // Parsed into a document with no window: nothing in it loads.
  const body = new DOMParser().parseFromString(article.html, 'text/html').body;
  body.querySelectorAll('img').forEach(image => { if (isIcon(image)) image.remove(); });
  // A diagram's labels say nothing without the picture they sit on (Markdown can't lay them over it).
  body.querySelectorAll('.label').forEach(label => label.remove());
  // The page's own headline repeats the title above it.
  const first = body.querySelector('h1, h2');
  if (first && first.textContent?.trim() === article.title.trim()) first.remove();
  const details = [article.byline, publishedDate(article), `<${article.url}>`].filter(Boolean).join(' · ');
  const properties = frontmatter({
    title: article.title, source: article.url, [type === 'video' ? 'channel' : 'author']: article.byline,
    published: article.publishedAt && propertyDate(article.publishedAt), created: today(), type,
  });
  return `${properties}# ${article.title}\n\n${details}\n\n${toMarkdown(body)}\n`;
}

/** The article's date as the reader's locale writes it; one the browser can't parse, as the page wrote it. */
function publishedDate(article: Article) {
  if (!article.publishedAt) return undefined;
  const published = new Date(article.publishedAt);
  return Number.isNaN(published.getTime()) ? article.publishedAt : published.toLocaleDateString();
}

interface StructuredArticle {
  /** The page calls itself an article (`ARTICLE_TYPES`). */
  declared?: boolean;
  articleBody?: string;
  headline?: string;
  author?: string;
  datePublished?: string;
}

/** The article as the page describes it to search engines (JSON-LD), when it does. */
function structuredArticle(doc: Document): StructuredArticle {
  const found: StructuredArticle = {};
  const visit = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!node || typeof node !== 'object') return;
    const entry = node as Record<string, unknown>;
    if ([entry['@type']].flat().some(type => typeof type === 'string' && ARTICLE_TYPES.test(type))) found.declared = true;
    if (typeof entry.articleBody === 'string' && entry.articleBody.length > (found.articleBody?.length ?? 0)) {
      const authors = [entry.author].flat().map(author => typeof author === 'string' ? author : (author as { name?: unknown } | undefined)?.name);
      Object.assign(found, {
        articleBody: entry.articleBody,
        headline: typeof entry.headline === 'string' ? entry.headline : undefined,
        author: authors.filter(name => typeof name === 'string').join(', ') || undefined,
        datePublished: typeof entry.datePublished === 'string' ? entry.datePublished : undefined,
      });
    }
    Object.values(entry).forEach(visit);
  };
  for (const script of doc.querySelectorAll('script[type="application/ld+json"]')) {
    try { visit(JSON.parse(script.textContent ?? '')); } catch { /* malformed JSON */ }
  }
  return found;
}
