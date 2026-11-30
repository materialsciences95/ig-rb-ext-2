// Two clicks, one file: an Instagram post's media (a carousel's slides), in order, the post's
// account, date, caption and link first. A PDF by default: one file that keeps each slide
// whole (a JPEG goes in untouched) as a page of its own, in order, opens and prints anywhere, and
// keeps the post's details as text (its properties) and its link clickable. A long image is for
// scrolling or sending; a zip keeps the original files, numbered, with caption.txt.

import type { LibraryItem } from './library/model';
import { buildPdf, jpegInfo, type PdfPage } from './pdf';
import { zip } from './zip';

/** What the top of the export says about the post. */
export interface PostInfo { postUrl: string; username?: string; postedAt?: string; caption?: string; likes?: number }

/**
 * The post's details as its media carry them: the first account and date any of them names, the
 * longest caption (a feed shows it cut short until the post is opened, and a later read has it all), the most likes.
 */
export function postInfo(postUrl: string, items: LibraryItem[]): PostInfo {
  const username = items.find(item => item.username)?.username ?? undefined;
  const postedAt = items.find(item => item.postedAt)?.postedAt;
  const caption = items.map(item => item.caption?.trim() ?? '').reduce((longest, text) => text.length > longest.length ? text : longest, '');
  const likes = Math.max(...items.map(item => item.likes ?? -1));
  return { postUrl, ...(username ? { username } : {}), ...(postedAt ? { postedAt } : {}), ...(caption ? { caption } : {}), ...(likes >= 0 ? { likes } : {}) };
}

/** `user_CODE_2026-11-18.pdf`: whose post, which, and when it was posted. */
export function exportFileName({ postUrl, username, postedAt }: PostInfo): string {
  const code = postUrl.match(/\/(?:p|reels?|tv)\/([\w-]+)/)?.[1];
  const date = postedAt && !Number.isNaN(Date.parse(postedAt)) ? new Date(postedAt).toISOString().slice(0, 10) : '';
  return [username?.replace(/[^\w.-]/g, '') || 'instagram', code, date].filter(Boolean).join('_') + '.pdf';
}

/** The post's date as the reader would say it, else as given. */
export function postedDate(postedAt: string | undefined): string | undefined {
  if (!postedAt || Number.isNaN(Date.parse(postedAt))) return postedAt;
  return new Date(postedAt).toLocaleString(undefined, { dateStyle: 'long', timeStyle: 'short' });
}

// A page is as many points as the picture has pixels at 96 per inch: a 1080-pixel slide is 11.25 inches wide.
const POINTS_PER_PIXEL = 0.75;
// The header is drawn this many pixels wide, then fitted to the first page.
const HEADER_WIDTH = 1080;
const JPEG_QUALITY = 0.95;
const COLORS = { paper: '#ffffff', ink: '#111111', muted: '#5f6368', link: '#00376b', rule: '#dbdbdb' };
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';

interface Picture { jpeg: Uint8Array; width: number; height: number }

const canvasJpeg = async (canvas: OffscreenCanvas): Promise<Uint8Array> =>
  new Uint8Array(await (await canvas.convertToBlob({ type: 'image/jpeg', quality: JPEG_QUALITY })).arrayBuffer());

/** A file's bytes, fetched by the background worker without cookies (the same way saving a page fetches its pictures). */
async function fetchBytes(url: string): Promise<Uint8Array> {
  const reply: { base64?: string; error?: string } | undefined = await chrome.runtime.sendMessage({ channel: 'fetch-resource', url }).catch(() => undefined);
  if (reply?.base64 === undefined) throw new Error(reply?.error ?? 'not fetched');
  return Uint8Array.from(atob(reply.base64), char => char.charCodeAt(0));
}

/** A picture as a JPEG the PDF can hold: a JPEG as it is (no quality lost), anything else drawn and encoded. */
async function asJpeg(bytes: Uint8Array): Promise<Picture> {
  const info = jpegInfo(bytes);
  if (info && (info.components === 1 || info.components === 3)) return { jpeg: bytes, width: info.width, height: info.height };
  const bitmap = await createImageBitmap(new Blob([bytes as Uint8Array<ArrayBuffer>]));
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const context = canvas.getContext('2d')!;
  context.fillStyle = COLORS.paper; // a transparent picture on white, not black
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0);
  bitmap.close();
  return { jpeg: await canvasJpeg(canvas), width: canvas.width, height: canvas.height };
}

/** Lines of text as wide as `width` at most: its own line breaks kept, words wrapped, a word too long broken. */
function wrap(context: OffscreenCanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of paragraph.split(/(?<=\s)/)) {
      if (context.measureText(line + word).width <= width) { line += word; continue; }
      if (line.trim()) lines.push(line.trimEnd());
      line = '';
      for (const char of word) {
        if (line && context.measureText(line + char).width > width) { lines.push(line); line = ''; }
        line += char;
      }
    }
    lines.push(line.trimEnd());
  }
  return lines;
}

interface Line { text: string; font: string; color: string; size: number; link?: boolean }

/** Lines drawn on white, `HEADER_WIDTH` wide; where the link line is, in pixels from the top. */
async function textPicture(lines: Line[], width = HEADER_WIDTH): Promise<Picture & { link?: { top: number; height: number; width: number } }> {
  const padding = Math.round(width * 0.05);
  const measure = new OffscreenCanvas(1, 1).getContext('2d')!;
  const laidOut = lines.flatMap(line => {
    measure.font = line.font;
    return wrap(measure, line.text, width - 2 * padding).map(text => ({ ...line, text }));
  });
  const lineHeight = (line: Line) => Math.round(line.size * 1.4);
  const height = padding * 2 + laidOut.reduce((sum, line) => sum + lineHeight(line), 0);
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d')!;
  context.fillStyle = COLORS.paper;
  context.fillRect(0, 0, width, height);
  context.fillStyle = COLORS.rule;
  context.fillRect(0, height - 2, width, 2);
  context.textBaseline = 'top';
  let top = padding;
  let link: { top: number; height: number; width: number } | undefined;
  for (const line of laidOut) {
    context.font = line.font;
    context.fillStyle = line.color;
    context.fillText(line.text, padding, top + (lineHeight(line) - line.size) / 2);
    if (line.link && !link) link = { top, height: lineHeight(line), width: context.measureText(line.text).width + padding };
    top += lineHeight(line);
  }
  return { jpeg: await canvasJpeg(canvas), width, height, ...(link ? { link } : {}) };
}

const font = (size: number, weight = 400) => ({ size, font: `${weight} ${size}px ${FONT}` });

/** How many slides and likes, as the header and caption.txt say it. */
const counts = (info: PostInfo, slides: number) => [`${slides} slide${slides === 1 ? '' : 's'}`,
  ...info.likes !== undefined ? [`${info.likes.toLocaleString('en-US')} like${info.likes === 1 ? '' : 's'}`] : []].join(' · ');

/** The top of the first page: the account, the date, the post's address (a link), how many slides and likes, the caption. */
export function headerLines(info: PostInfo, slides: number): Line[] {
  const date = postedDate(info.postedAt);
  return [
    { text: info.username ? `@${info.username}` : 'Instagram post', color: COLORS.ink, ...font(40, 700) },
    ...date ? [{ text: date, color: COLORS.muted, ...font(26) }] : [],
    { text: info.postUrl.replace(/^https:\/\/(www\.)?/, ''), color: COLORS.link, link: true, ...font(26) },
    { text: counts(info, slides), color: COLORS.muted, ...font(26) },
    ...info.caption ? [{ text: ' ', color: COLORS.ink, ...font(14) }, { text: info.caption, color: COLORS.ink, ...font(30) }] : [],
  ];
}

/** A slide as fetched: the picture's bytes (a video's poster), or none when it could not be fetched. */
interface Slide { item: LibraryItem; number: number; bytes?: Uint8Array }

/** Each slide's picture, fetched one at a time: a carousel holds up to 20, and each comes through the worker as one message. */
async function fetchSlides(items: LibraryItem[]): Promise<Slide[]> {
  const slides: Slide[] = [];
  for (const [at, item] of items.entries()) {
    const picture = item.isVideo ? item.thumbnailUrl : item.mediaUrl;
    slides.push({ item, number: at + 1, ...picture ? { bytes: await fetchBytes(picture).catch(() => undefined) } : {} });
  }
  return slides;
}

/** A slide as a picture: an image itself; a video as its poster, marked, since neither file can play it; what failed, said. */
async function slidePicture({ item, number, bytes }: Slide): Promise<Picture> {
  if (bytes) {
    try {
      const picture = await asJpeg(bytes);
      return item.isVideo ? await markedVideo(picture) : picture;
    } catch { /* said on its page, below */ }
  }
  return textPicture([
    { text: `Slide ${number}: ${item.isVideo ? 'a video, with no picture of it found' : 'not fetched'}`, color: COLORS.ink, ...font(30, 700) },
    { text: item.mediaUrl, color: COLORS.muted, ...font(20) },
  ]);
}

/** A video's poster with ▶ VIDEO on it. */
async function markedVideo(poster: Picture): Promise<Picture> {
  const bitmap = await createImageBitmap(new Blob([poster.jpeg as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' }));
  const canvas = new OffscreenCanvas(poster.width, poster.height);
  const context = canvas.getContext('2d')!;
  context.drawImage(bitmap, 0, 0);
  bitmap.close();
  const size = Math.round(poster.width / 24);
  context.font = `700 ${size}px ${FONT}`;
  context.textBaseline = 'top';
  const label = '▶ VIDEO';
  const margin = Math.round(size * 0.6);
  context.fillStyle = 'rgba(0, 0, 0, 0.6)';
  context.fillRect(margin, margin, context.measureText(label).width + size, size * 1.6);
  context.fillStyle = '#ffffff';
  context.fillText(label, margin + size / 2, margin + size * 0.3);
  return { ...poster, jpeg: await canvasJpeg(canvas) };
}

/** The ways a post exports, as its card's menu offers them, the first the default. */
export const POST_EXPORTS = [
  { format: 'pdf', label: 'PDF', hint: 'One file: the post\'s details on the first page, then a page per slide in order, the original pictures untouched' },
  { format: 'image', label: 'long image', hint: 'One tall picture: the post\'s details on top, then every slide, to scroll or send' },
  { format: 'zip', label: 'zip', hint: '00-caption.txt with the post\'s details, then the original files numbered in order' },
] as const;
export type PostExportFormat = typeof POST_EXPORTS[number]['format'];

/** The post as one file, in the format asked: what to download, and its name. */
export async function exportPost(postUrl: string, items: LibraryItem[], format: PostExportFormat): Promise<{ blob: Blob; filename: string }> {
  const info = postInfo(postUrl, items);
  const slides = await fetchSlides(items);
  const filename = exportFileName(info).replace(/\.pdf$/, { pdf: '.pdf', image: '.jpg', zip: '.zip' }[format]);
  if (format === 'zip') return { blob: new Blob([zipSlides(info, slides) as Uint8Array<ArrayBuffer>], { type: 'application/zip' }), filename };
  const pictures: Picture[] = [];
  for (const slide of slides) pictures.push(await slidePicture(slide));
  const header = await textPicture(headerLines(info, items.length));
  return { blob: format === 'pdf' ? pdfOf(info, header, pictures) : await stackedImage(header, pictures), filename };
}

/** The header a page of its own, first; then each slide a page of its own, the size of the slide. */
function pdfOf(info: PostInfo, header: Awaited<ReturnType<typeof textPicture>>, slides: Picture[]): Blob {
  // Every page as wide as the first slide, so a reader shows them at one zoom; the header fitted to it.
  const scale = (slides[0]?.width ?? header.width) * POINTS_PER_PIXEL / header.width;
  const cover: PdfPage = { width: header.width * scale, height: header.height * scale,
    images: [{ jpeg: header.jpeg, x: 0, y: 0, width: header.width * scale, height: header.height * scale }],
    ...header.link ? { links: [{ url: info.postUrl, x: 0, y: (header.height - header.link.top - header.link.height) * scale,
      width: header.link.width * scale, height: header.link.height * scale }] } : {} };
  const pages: PdfPage[] = [cover, ...slides.map(slide => {
    const width = slide.width * POINTS_PER_PIXEL, height = slide.height * POINTS_PER_PIXEL;
    return { width, height, images: [{ jpeg: slide.jpeg, x: 0, y: 0, width, height }] };
  })];
  const pdf = buildPdf(pages, {
    title: [info.username ? `@${info.username}` : 'Instagram post', postedDate(info.postedAt)].filter(Boolean).join(' · '),
    ...(info.username ? { author: info.username } : {}),
    ...(info.caption ? { subject: info.caption } : {}),
    keywords: info.postUrl,
    creator: 'IG Capture',
  });
  return new Blob([pdf as Uint8Array<ArrayBuffer>], { type: 'application/pdf' });
}

// The tallest picture a browser's canvas reliably draws.
const MAX_IMAGE_HEIGHT = 32000;

/** The header and every slide one under another, each fitted to the header's width (narrower when that would be too tall). */
async function stackedImage(header: Picture, slides: Picture[]): Promise<Blob> {
  const parts = [header, ...slides];
  const tall = parts.reduce((sum, part) => sum + part.height * HEADER_WIDTH / part.width, 0);
  const width = Math.floor(HEADER_WIDTH * Math.min(1, MAX_IMAGE_HEIGHT / tall));
  const heights = parts.map(part => Math.round(part.height * width / part.width));
  const canvas = new OffscreenCanvas(width, heights.reduce((sum, height) => sum + height, 0));
  const context = canvas.getContext('2d')!;
  let top = 0;
  for (const [at, part] of parts.entries()) {
    const bitmap = await createImageBitmap(new Blob([part.jpeg as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' }));
    context.drawImage(bitmap, 0, top, width, heights[at]);
    bitmap.close();
    top += heights[at];
  }
  return canvas.convertToBlob({ type: 'image/jpeg', quality: JPEG_QUALITY });
}

/** The post's details as caption.txt says them. */
export function captionText(info: PostInfo, slides: number): string {
  return [
    info.username ? `@${info.username}` : 'Instagram post',
    ...info.postedAt ? [`${postedDate(info.postedAt)} (${info.postedAt})`] : [],
    info.postUrl,
    counts(info, slides),
    ...info.caption ? ['', info.caption] : [],
  ].join('\n') + '\n';
}

/** A file's extension from its first bytes. */
const extensionOf = (bytes: Uint8Array) =>
  bytes[0] === 0xff && bytes[1] === 0xd8 ? 'jpg'
    : bytes[0] === 0x89 && bytes[1] === 0x50 ? 'png'
      : bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50 ? 'webp'
        : /^\s*<(\?xml|svg)/.test(new TextDecoder().decode(bytes.subarray(0, 64))) ? 'svg' : 'bin';

/** 00-caption.txt, then each slide's file as fetched, numbered in order (a video as its poster, the video at the post's link). */
function zipSlides(info: PostInfo, slides: Slide[]): Uint8Array {
  const digits = Math.max(2, String(slides.length).length);
  const files = slides.flatMap(({ item, number, bytes }) => bytes
    ? [{ name: `${String(number).padStart(digits, '0')}${item.isVideo ? '-video-poster' : ''}.${extensionOf(bytes)}`, bytes }] : []);
  const missing = slides.filter(slide => !slide.bytes).map(slide => `Slide ${slide.number} not fetched: ${slide.item.mediaUrl}`);
  const text = captionText(info, slides.length) + (missing.length ? `\n${missing.join('\n')}\n` : '');
  // First in the list: the post's details, then its slides.
  return zip([{ name: '00-caption.txt', bytes: new TextEncoder().encode(text) }, ...files]);
}
