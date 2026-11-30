// Minimal HTML → Markdown for rendered chat messages. Covers what chat UIs emit; everything else falls back to text.
// A fold is the one thing written as HTML (`fold`), by html.ts, which takes its helpers from here: each imports
// the other, and neither calls the other while loading.
import { escapeHtml, isPictureData } from '../library/export';
import { foldHtml } from './html';
import { pictureSources, playerMarkdown, playerOf, videoFileOf, videoMarkdown } from '../saveMedia';
import type { MediaChoices, Player } from '../saveMedia';
import type { Resources } from '../saveResources';

const SKIP = new Set(['BUTTON', 'SVG', 'svg', 'STYLE', 'SCRIPT', 'TEMPLATE', 'TEXTAREA']);

/** Page furniture inside a message: buttons, icons, text for screen readers only. */
export const skipped = (element: Element) => SKIP.has(element.tagName) || element.classList.contains('sr-only');

/** Text shown as typed (a prompt's line breaks, under `white-space: pre-wrap`): kept as it is, not collapsed or escaped. */
export function preformatted(element: Element | null): boolean {
  return !!element?.isConnected && !!element.ownerDocument.defaultView && getComputedStyle(element).whiteSpace.startsWith('pre');
}

/** A rendered formula's TeX source (KaTeX keeps it in an annotation, Gemini in data-math), and whether it stands alone. */
export function mathSource(element: Element): { tex: string; display: boolean } | null {
  const katex = element.classList.contains('katex');
  if (!katex && !element.hasAttribute('data-math')) return null;
  const tex = (katex ? element.querySelector('annotation[encoding="application/x-tex"]')?.textContent : element.getAttribute('data-math'))?.trim();
  return tex ? { tex, display: !!element.closest('.katex-display, .math-block') } : null;
}

/** An element's heading level, 0 when it is not one. `role="heading"` counts: Google's AI Mode has no <h4>. */
export function headingLevel(element: Element): number {
  if (/^H[1-6]$/.test(element.tagName)) return Number(element.tagName[1]);
  if (element.getAttribute('role') !== 'heading') return 0;
  return Math.min(6, Math.max(1, Number(element.getAttribute('aria-level')) || 2));
}

/** An icon font's glyphs (private-use characters) are pictures only in the site's own font: not text. */
export const shownText = (value: string) => value.replace(/[\uE000-\uF8FF]/g, '');

/** What an icon is called (role="img" with a label), when it shows no text of its own: a glyph, a drawing. */
export function iconLabel(element: Element): string | null {
  if (element.getAttribute('role') !== 'img') return null;
  const label = element.getAttribute('aria-label')?.trim();
  return label && (element.tagName.toLowerCase() === 'svg' || !shownText(element.textContent ?? '').trim()) ? label : null;
}

/** Text the page shows literally must not become Markdown: `2 * 3 * 4` is not italics, `<div>` not HTML. */
export const escapeText = (value: string) => value.replace(/[\\`*]|_(?!\w)|(?<!\w)_|<(?=[a-zA-Z/!])/g, '\\$&');

/** Resolve links before checking their scheme, as browsers do (including whitespace). */
export function markdownUrl(value: string | null, base: string): string | null {
  if (!value) return null;
  try {
    const url = new URL(value, base);
    if (!['http:', 'https:', 'mailto:'].includes(url.protocol)) return null;
    return url.href.replace(/[()<>]/g, character => '%' + character.charCodeAt(0).toString(16).toUpperCase());
  } catch { return null; }
}

export { isPictureData };

// The longest side of a picture kept in the file; a larger one is scaled down to it. Saving the largest
// pictures (`withMedia`), a picture is kept at its own size up to the largest a canvas draws well.
const PICTURE_SIDE = 2000;
const LARGEST_SIDE = 8192;
const pixels = new WeakMap<Element, { shows: string; side: number; data: string }>();

// An SVG is drawn at twice the size its viewBox gives (sharp on any screen), the same however the page lays it out:
// a diagram's raster, and so the item it is in the library, stays one.
const SVG_SCALE = 2;
const SVG_DATA = /^data:image\/svg\+xml[;,]/i;
const isSvg = (src: string) => SVG_DATA.test(src) || /\.svg([?#]|$)/i.test(src);

/** The size an SVG's viewBox gives it, read from an address that holds the SVG (`data:image/svg+xml,…`). */
function viewBoxSize(src: string): { width: number; height: number } | null {
  if (!SVG_DATA.test(src) || /;base64,/i.test(src.slice(0, 80))) return null;
  // Its opening tag is near the start: read that far, not a cut escape (`%3`) at the end.
  const start = src.slice(src.indexOf(',') + 1, src.indexOf(',') + 4000).replace(/%[0-9a-f]?$/i, '');
  let text: string;
  try { text = decodeURIComponent(start); } catch { return null; }
  const [, width, height] = text.match(/<svg\b[^>]*\bviewBox=["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i) ?? [];
  return Number(width) > 0 && Number(height) > 0 ? { width: Number(width), height: Number(height) } : null;
}

/**
 * The size to draw a picture at: its own, or an SVG's (`svg`, drawn on white: its `currentColor` is black in an
 * <img>), from its viewBox, else the larger of what the browser says its size is (Chrome makes one up for a
 * viewBox alone: 150 high) and the size it is shown at, in the screen's pixels.
 */
function pictureSize(picture: Element): { width: number; height: number; svg: boolean } {
  if (!(picture instanceof HTMLImageElement)) return { width: (picture as HTMLCanvasElement).width, height: (picture as HTMLCanvasElement).height, svg: false };
  const src = picture.currentSrc || picture.src;
  if (!isSvg(src)) return { width: picture.naturalWidth, height: picture.naturalHeight, svg: false };
  const box = viewBoxSize(src);
  if (box) return { width: box.width * SVG_SCALE, height: box.height * SVG_SCALE, svg: true };
  const { width, height } = picture.getBoundingClientRect();
  const ratio = picture.ownerDocument.defaultView?.devicePixelRatio || 1;
  return width * ratio > picture.naturalWidth
    ? { width: width * ratio, height: height * ratio, svg: true }
    : { width: picture.naturalWidth, height: picture.naturalHeight, svg: true };
}

/**
 * A picture's pixels as a data: address, read from what the page already holds (a loaded <img>, a drawn
 * <canvas>): no request is made. Null where the page may not read them (another site's picture) or has none yet.
 * An SVG becomes a raster: never kept as itself, as it can carry script. Kept for the picture while it shows the same.
 */
export function pictureData(picture: Element, side = PICTURE_SIDE): string | null {
  const image = picture instanceof HTMLImageElement ? picture : null;
  const shows = image ? image.currentSrc || image.src : '';
  const kept = pixels.get(picture);
  if (kept && kept.shows === shows && kept.side === side) return kept.data;
  const { width, height, svg } = pictureSize(picture);
  if (!picture.ownerDocument.defaultView || (image && !image.complete) || !width || !height) return null;
  try {
    const scale = Math.min(1, side / Math.max(width, height));
    const canvas = picture.ownerDocument.createElement('canvas');
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const context = canvas.getContext('2d')!;
    if (svg) {
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
    }
    context.drawImage(picture as HTMLImageElement | HTMLCanvasElement, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL('image/webp', 0.9);
    if (!isPictureData(data)) return null;
    // A canvas's pixels change as it is drawn on: kept for an image only.
    if (image) pixels.set(picture, { shows, side, data });
    return data;
  } catch { return null; }
}

/** What Save chat saves while it reads a chat (`withMedia`): where its files go, and which (saveMedia.ts). */
export interface MediaSaving { resources: Resources; choices: MediaChoices }
let saving: MediaSaving | null = null;

/**
 * Reads a chat (`read`) with its pictures, videos and players kept as `media` says: each a marker in the
 * text, which `media.resources.assemble` makes the file (or what stands in for it). One read at a time.
 */
export async function withMedia<T>(media: MediaSaving, read: () => Promise<T>): Promise<T> {
  saving = media;
  try { return await read(); } finally { saving = null; }
}

/** The media being saved, for html.ts. */
export const mediaSaving = () => saving;

/**
 * A picture's address in an export: the picture itself where the page holds it; else its pixels, read from the
 * page (no request), else where the web has it. While Save chat saves the largest (`withMedia`): its pixels at
 * their own size, or where the site offers a larger size than the page shows, that one, fetched into the file
 * (the pixels if it can't be).
 */
export function pictureUrl(image: Element): string | null {
  const src = image.getAttribute('src') ?? '';
  if (isPictureData(src) || saving?.resources.isMarker(src)) return src;
  const largest = saving?.choices.pictures === 'largest' && !!image.ownerDocument.defaultView && image.localName === 'img';
  const shown = pictureData(image, largest ? LARGEST_SIDE : PICTURE_SIDE) ?? markdownUrl(src, image.baseURI);
  if (!largest) return shown;
  const sources = pictureSources(image as HTMLImageElement);
  const showing = (image as HTMLImageElement).currentSrc;
  const larger = showing && sources.includes(showing) ? sources.slice(0, sources.indexOf(showing)) : sources;
  return larger.length ? saving!.resources.embed(larger, shown ?? undefined, isPictureData) : shown;
}

/**
 * A player's picture, as the file is put together (a `later` piece of `resources`): its largest that exists,
 * fetched into the file, or none (the file never asks its site for it when opened).
 */
export const posterData = (player: Player, resources: Resources) =>
  player.posters.length ? resources.embedNow(player.posters, isPictureData) : Promise.resolve(null);

/** A video's picture (its poster) in an export. */
export function videoPoster(video: Element): string | null {
  const poster = markdownUrl(video.getAttribute('poster'), video.baseURI);
  return poster && saving ? saving.resources.embed(poster, poster, isPictureData) : poster;
}

/**
 * Another site's player in Markdown: playable when asked for (or when it is one already: Save article keeps a
 * player only so, its link in the caption under it), else its picture and link. A video file is never put into
 * a Markdown file: it is linked.
 */
function playerText(frame: Element): string {
  const player = playerOf(frame);
  if (!player) return '';
  const withLink = !frame.closest('figure')?.querySelector('figcaption');
  if (!saving || saving.choices.videos === 'player') return `\n\n${playerMarkdown(player, true, null, withLink)}\n\n`;
  const { resources } = saving;
  return `\n\n${resources.later(async () => playerMarkdown(player, false, await posterData(player, resources), withLink))}\n\n`;
}

function videoText(video: Element): string {
  const src = videoFileOf(video);
  const poster = videoPoster(video);
  if (src) return `\n\n${videoMarkdown(src, poster)}\n\n`;
  return poster ? `![Video](${poster})` : '';
}

function inline(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    const value = shownText(node.textContent ?? '');
    return preformatted(node.parentElement) ? value : escapeText(value.replace(/\s+/g, ' '));
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return '';
  const element = node as Element;
  const icon = iconLabel(element);
  if (icon) return `${escapeText(icon)} `;
  if (skipped(element)) return '';
  const math = mathSource(element);
  if (math) return math.display ? `\n\n$$\n${math.tex}\n$$\n\n` : `$${math.tex}$`;
  const inner = () => [...element.childNodes].map(inline).join('');
  // Bold inside bold (a highlight within it) is still one run of bold.
  const within = (selector: string) => !!element.parentElement?.closest(selector);
  switch (element.tagName) {
    case 'BR': return '\n';
    case 'STRONG': case 'B': return within('strong, b') ? inner() : wrap('**', inner());
    case 'EM': case 'I': return within('em, i') ? inner() : wrap('*', inner());
    case 'DEL': case 'S': return wrap('~~', inner());
    case 'INPUT': return element.getAttribute('type') !== 'checkbox' ? '' : (element as HTMLInputElement).checked ? '[x] ' : '[ ] ';
    case 'CODE': {
      const code = element.textContent ?? '';
      // Some UIs render code blocks without <pre>; multi-line code is a block either way.
      return code.includes('\n') ? `\n\n${fenceElement(element)}\n\n` : inlineCode(code);
    }
    case 'A': {
      const href = markdownUrl(element.getAttribute('href'), element.baseURI);
      // A source chip is a link with no text of its own: its name is its label.
      const text = inner().trim();
      const label = text || escapeText(element.getAttribute('aria-label')?.trim() ?? '');
      return href ? `${text ? '' : ' '}[${label || href}](${href})` : label;
    }
    case 'IMG': {
      const src = pictureUrl(element);
      const alt = (element.getAttribute('alt') ?? '').replace(/[\[\]\\]/g, '\\$&');
      return src ? `![${alt}](${src})` : alt;
    }
    case 'IFRAME': return playerText(element);
    case 'VIDEO': return videoText(element);
    default: return isBlock(element) ? `\n\n${block(element)}\n\n` : inner();
  }
}

const wrap = (marker: string, value: string) => {
  const trimmed = value.trim();
  return trimmed ? value.replace(trimmed, () => `${marker}${trimmed}${marker}`) : value;
};

/** Inline code, its delimiter longer than any backtick run inside it. */
function inlineCode(code: string) {
  const marker = '`'.repeat(Math.max(0, ...(code.match(/`+/g) ?? []).map(run => run.length)) + 1);
  const pad = code.startsWith('`') || code.endsWith('`') ? ' ' : '';
  return `${marker}${pad}${code}${pad}${marker}`;
}

const BLOCKS = /^(P|DIV|SECTION|ARTICLE|HEADER|FIGURE|FIGCAPTION|UL|OL|LI|PRE|BLOCKQUOTE|TABLE|HR|DETAILS)$/;
const isBlock = (element: Element) => BLOCKS.test(element.tagName) || headingLevel(element) > 0;

function children(element: Element) {
  return [...element.childNodes].map(inline).join('').replace(/\n{3,}/g, '\n\n').trim();
}

function list(element: Element, depth: number): string {
  const ordered = element.tagName === 'OL';
  const start = Number(element.getAttribute('start')) || 1;
  return [...element.children].filter(child => child.tagName === 'LI').map((item, index) => {
    const nested = [...item.children].filter(child => child.tagName === 'UL' || child.tagName === 'OL');
    const content = [...item.childNodes].filter(child => !nested.includes(child as Element)).map(inline).join('').trim()
      .replace(/^(\[[ x]\]) +/, '$1 ');
    const indent = '   '.repeat(depth);
    const marker = ordered ? `${start + index}.` : '-';
    // Lines after the first sit under the item's text, or a code block in it would end the list. Without one the item stays tight.
    const own = (content.includes('```') ? content.replace(/\n{3,}/g, '\n\n') : content.replace(/\n{2,}/g, '\n'))
      .replace(/\n(?=[^\n])/g, `\n${indent}${' '.repeat(marker.length + 1)}`);
    // An item with nothing to say (a placeholder the page left empty) is not listed.
    return [...(own ? [`${indent}${marker} ${own}`] : []), ...nested.map(child => list(child, depth + 1))].filter(Boolean).join('\n');
  }).filter(Boolean).join('\n');
}

function table(element: Element) {
  const rows = [...element.querySelectorAll('tr')].map(row =>
    [...row.children].map(cell => children(cell).replace(/\n+/g, ' ').replace(/\|/g, '\\|')));
  if (!rows.length) return '';
  const line = (cells: string[]) => `| ${cells.join(' | ')} |`;
  return [line(rows[0]), line(rows[0].map(() => '---')), ...rows.slice(1).map(line)].join('\n');
}

/**
 * A fold (thinking, a step, a <details> of the page), shut: Markdown has none of its own, so it is HTML's, and
 * what it holds is HTML too (`body`), with no line of it blank. Markdown inside it would need blank lines around
 * it, and a blank line ends the HTML: an app that draws each block of a file on its own (Obsidian) then shows an
 * empty fold with its text under it, unfolded. Where code has a blank line, `&#10;` is its line break; and code
 * that starts a line with a fence of its own has its first backtick as `&#96;`, so no line here looks like one.
 */
export function fold(title: string, body: string, part = '') {
  return [`<details${part ? ` data-part="${part}"` : ''}>`, `<summary>${escapeHtml(title)}</summary>`, body, '</details>'].filter(Boolean).join('\n')
    .replace(/\n(?=[ \t]*\n)/g, '&#10;').replace(/^([ \t]*)`(?=``)/gm, '$1&#96;');
}

function details(element: Element) {
  const summary = [...element.children].find(child => child.tagName === 'SUMMARY');
  return fold(shownText(summary?.textContent ?? '').replace(/\s+/g, ' ').trim(), foldHtml(element));
}

function block(element: Element): string {
  const tag = element.tagName;
  const level = headingLevel(element);
  if (level) return `${'#'.repeat(level)} ${children(element)}`;
  if (tag === 'DETAILS') return details(element);
  if (tag === 'UL' || tag === 'OL') return list(element, 0);
  if (tag === 'TABLE') return table(element);
  if (tag === 'HR') return '---';
  if (tag === 'BLOCKQUOTE') return children(element).split('\n').map(line => `> ${line}`).join('\n');
  if (tag === 'PRE') return fenceElement(element.querySelector('code') ?? element);
  return children(element);
}

export const codeLanguage = (code: Element) => /language-([\w+-]+)/.exec(code.className)?.[1] ?? '';

const fenceElement = (code: Element) => fence(code.textContent ?? '', codeLanguage(code));

/** Fences code, lengthening the fence past any backtick run inside it. */
export function fence(code: string, language = '') {
  const marker = '`'.repeat(Math.max(3, ...(code.match(/`+/g) ?? []).map(run => run.length + 1)));
  return `${marker}${language}\n${code.replace(/\n$/, '')}\n${marker}`;
}

export function toMarkdown(element: Element): string {
  return block(element).replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
