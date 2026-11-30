import type { LibraryItem, MediaSize } from './model';
export type ExportFormat = 'text' | 'json' | 'bookmarks';
/** A picture's address may also be the picture itself: a raster image as data:, nothing else of that scheme (an SVG can carry script). */
export const isPictureData = (value: string) => /^data:image\/(png|jpeg|gif|webp|avif);base64,[A-Za-z0-9+/]+=*$/.test(value);
export const escapeHtml = (value: string) => value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]!));

// Bookmarks hold one link each, so the direct media URL is the link and the
// original post URL goes in the title, where it survives import into any browser.
function bookmarkTitle(item: LibraryItem, index: number): string {
  const name = item.username || `Media ${index + 1}`;
  return item.postUrl && item.postUrl !== item.mediaUrl ? `${name} · ${item.postUrl}` : name;
}

/**
 * The URLs an item stands for when exported, copied or downloaded: the direct URLs
 * yt-dlp found for it when there are any (the latest run replaces earlier ones),
 * else its media; then a separate audio stream.
 */
export const exportUrls = (item: LibraryItem) =>
  [...(item.directUrls?.length ? item.directUrls : [item.mediaUrl]), ...(item.audioUrl ? [item.audioUrl] : [])];

/** The keywords of a list the user wrote: one per line or comma, in lower case. */
export const parseKeywords = (text: string) => text.toLowerCase().split(/[\n,]+/).map(word => word.trim()).filter(Boolean);

/**
 * A keyword as a pattern: its text as written, except that `[n]` stands for a number
 * of one or more digits (`pic-s[n]` matches `pic-s3` and `pic-s250`). A run of them is
 * one count of digits (`[n][n]`: two or more), not a pattern that backtracks without end.
 */
const keywordPattern = (word: string) =>
  new RegExp(word.split(/((?:\[n\])+)/).map((part, at) =>
    at % 2 ? `\\d{${part.length / 3},}` : part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join(''));

// The patterns of the last keyword list: one list is matched against every saved item.
let compiled = { key: '', patterns: [] as RegExp[] };
const patternsOf = (keywords: string[]) => {
  const key = keywords.join('\n');
  if (compiled.key !== key) compiled = { key, patterns: keywords.map(keywordPattern) };
  return compiled.patterns;
};

/**
 * The URL that puts a saved item up for replacement: the first one it would export
 * that contains a keyword, for an item that came from a file. Such URLs expire.
 */
export function expiredUrl(item: LibraryItem, keywords: string[]): string | undefined {
  if (!item.imported) return undefined;
  const patterns = patternsOf(keywords);
  return exportUrls(item).find(url => patterns.some(pattern => pattern.test(url.toLowerCase())));
}

/**
 * The items with each sound folded into the video it plays with, when both are in
 * the list: a reel's picture and sound (Instagram, YouTube) are one entry, the
 * video carrying the sound as `audioUrl`. Lists saved before videos carried their
 * sound have them apart, with the sound naming its video as `videoUrl`.
 */
export function bundled(items: LibraryItem[]): LibraryItem[] {
  const byUrl = new Map(items.map(item => [item.mediaUrl, item]));
  const soundOf = new Map<string, string>(); // video → the sound naming it, for videos that carry none
  for (const item of items) {
    const video = item.isAudio && item.videoUrl ? byUrl.get(item.videoUrl) : undefined;
    if (video?.isVideo && !video.audioUrl) soundOf.set(video.mediaUrl, item.mediaUrl);
  }
  const heard = new Set([...items.flatMap(item => item.isVideo && item.audioUrl ? [item.audioUrl] : []), ...soundOf.values()]);
  return items.flatMap(item => item.isAudio && heard.has(item.mediaUrl) ? []
    : soundOf.has(item.mediaUrl) ? [{ ...item, audioUrl: soundOf.get(item.mediaUrl) }] : [item]);
}

// Direct media URL and original post URL first, then the remaining details: with them the
// address the page displayed (`thumbnailUrl`) and every size the site offered (`sizes`). The
// library's own bookkeeping (id, imported, replaced, when it was saved) and the detected list's (when it was detected,
// its size group) stay out: an import works them out again.
const jsonFields = ({ mediaUrl, postUrl, id, imported, replaced, archived, detectedAt, savedAt, sizeGroup, sizeRank,
  offeredWidth, shownUrls, pageImage, ...details }: LibraryItem) => ({ mediaUrl, postUrl, ...details });

/**
 * The entries of a JSON export: each item on its own, except those saved as a group (`group`, two
 * or more of them in the export), which are one entry where the first of them was, `{ group, items }`.
 */
export function jsonEntries(items: LibraryItem[]): unknown[] {
  const members = new Map<string, number>();
  for (const { group } of items) if (group) members.set(group, (members.get(group) ?? 0) + 1);
  const groups = new Map<string, unknown[]>();
  const entries: unknown[] = [];
  for (const item of items) {
    const { group, ...fields } = jsonFields(item);
    if (!group || members.get(group)! < 2) entries.push(fields);
    else if (groups.has(group)) groups.get(group)!.push(fields);
    else {
      groups.set(group, [fields]);
      entries.push({ group, items: groups.get(group) });
    }
  }
  return entries;
}

export function exportContent(all: LibraryItem[], format: ExportFormat): string {
  const items = bundled(all);
  if (format === 'json') return JSON.stringify(jsonEntries(items), null, 2);
  if (format === 'text') return [...new Set(items.flatMap(exportUrls))].join('\n');
  return `<!DOCTYPE NETSCAPE-Bookmark-file-1>\n<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">\n<TITLE>Saved media</TITLE>\n<H1>Saved media</H1>\n<DL><p>\n${items.map((item, index) =>
    `  <DT><A HREF="${escapeHtml(exportUrls(item)[0])}">${escapeHtml(bookmarkTitle(item, index))}</A>${item.audioUrl ? `\n  <DT><A HREF="${escapeHtml(item.audioUrl)}">Audio ${index + 1}</A>` : ''}`).join('\n')}\n</DL><p>`;
}

// What a file name can't hold on some file system (Windows' set, the strictest; Obsidian's link marks `#^[]`),
// control characters, and the direction marks that could show the end of a name as something else.
const NOT_IN_NAME = /[<>:"/\\|?*#^[\]\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]+/g;

/**
 * A title as a file name: letters and digits of every script kept as they are, only what a file system
 * forbids replaced (by `-`), cut to `max` characters, never between the halves of one (an emoji, a rare
 * Chinese character); `fallback` when nothing is left.
 */
export function fileName(title: string, fallback = 'page', max = 60): string {
  const edges = /^[\s.-]+|[\s.-]+$/g; // Windows drops a name's last dots and spaces; a first dot hides the file
  const cleaned = title.replace(NOT_IN_NAME, '-').replace(/\s+/g, ' ').replace(edges, '');
  return Array.from(cleaned).slice(0, max).join('').replace(edges, '') || fallback;
}

/** Today as file names and properties write it, `2026-11-22`. */
export const today = () => new Date().toISOString().slice(0, 10);

/** A save's file name: the title and today's date, `Café au lait-2026-11-22.md`. */
export const datedName = (title: string, extension: string, fallback = 'page') => `${fileName(title, fallback)}-${today()}.${extension}`;

/**
 * A date as a property, `2026-11-22`: the day the page wrote, where it starts so; else the day the browser reads
 * in it (`August 11, 2026`, on this computer's clock); one it can't read, as given.
 */
export function propertyDate(value: string): string {
  if (/^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
  const date = new Date(value);
  const two = (part: number) => String(part).padStart(2, '0');
  return Number.isNaN(date.getTime()) ? value : `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

const PROPERTY_LENGTH = 500;
/**
 * Obsidian's properties, the YAML front matter that opens a Markdown file: one `key: "value"` line each, empty
 * values left out. The keys are the extension's own; the values are the page's text, so each is one double-quoted
 * line, `"` and `\` escaped, line breaks and other characters YAML can't hold as they are made spaces, and capped:
 * no title can end the block or add a key of its own.
 */
export function frontmatter(fields: Record<string, string | undefined>): string {
  const lines = Object.entries(fields).flatMap(([key, value]) => {
    const text = value?.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\ufeff\ufffe\uffff]|\p{Cs}/gu, ' ').replace(/ {2,}/g, ' ').trim();
    if (!text) return [];
    return [`${key}: "${Array.from(text).slice(0, PROPERTY_LENGTH).join('').replace(/["\\]/g, '\\$&')}"`];
  });
  return `---\n${lines.join('\n')}\n---\n\n`;
}

export function downloadText(content: string, filename: string, type: string) {
  downloadBlob(new Blob([content], { type: `${type};charset=utf-8` }), filename);
}

/**
 * Saves the pictures among `urls` that are their own addresses (`isPictureData`: a ChatGPT diagram's raster) as
 * files, from here, and returns the others: the worker downloads web addresses only.
 */
export function savePictureData(urls: string[], name: string): string[] {
  for (const url of urls.filter(isPictureData)) {
    const blob = pictureBlob(url);
    const type = blob.type.slice('image/'.length);
    downloadBlob(blob, datedName(name, type === 'jpeg' ? 'jpg' : type, 'picture'));
  }
  return urls.filter(url => !isPictureData(url));
}

/** The picture an `isPictureData` address holds, as a file. */
function pictureBlob(url: string): Blob {
  const [, type, base64] = url.match(/^data:(image\/\w+);base64,(.*)$/)!;
  return new Blob([Uint8Array.from(atob(base64), character => character.charCodeAt(0))], { type });
}

/** Opens a picture that is its own address in a tab, as a file of the panel's (a browser opens no data: address a page links to). */
export function openPictureData(url: string) {
  const address = URL.createObjectURL(pictureBlob(url));
  window.open(address, '_blank', 'noopener');
  setTimeout(() => URL.revokeObjectURL(address), 60000);
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  // Kept a while: a large file (a saved page) takes the browser time to start downloading.
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

export function downloadItems(items: LibraryItem[], format: ExportFormat, name = 'saved-media') {
  if (!items.length) return;
  const extension = { text: 'txt', json: 'json', bookmarks: 'html' }[format];
  const type = { text: 'text/plain', json: 'application/json', bookmarks: 'text/html' }[format];
  downloadText(exportContent(items, format), datedName(name, extension, 'saved-media'), type);
}

const VIDEO_FILE = /\.(mp4|webm|mov|m4v|m3u8)(\?|#|$)/i;
const AUDIO_FILE = /\.(m4a|mp3|aac|ogg|opus|wav)(\?|#|$)/i;
/** An audio-only stream: an audio file, or a CDN URL typed as audio (YouTube's googlevideo `mime=audio/...`). */
export const isAudioUrl = (url: string) => AUDIO_FILE.test(url) || /[?&]mime=audio(%2F|\/)/i.test(url);
const isWebUrl = (value: unknown): value is string => typeof value === 'string' && /^https?:\/\//i.test(value);
const unescapeHtml = (value: string) => value.replace(/&(amp|lt|gt|quot|#39);/g, (_, name: string) =>
  ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" }[name]!));

const INSTAGRAM_HOST = /^https?:\/\/[^/]*instagram/i;

// Bookmarks and URL lists don't say where media was found. Instagram's is told by its
// addresses, so it lands on the Instagram item saved already instead of beside it.
function itemFromUrl(mediaUrl: string, postUrl = mediaUrl, username: string | null = null): LibraryItem {
  const source = INSTAGRAM_HOST.test(postUrl) || INSTAGRAM_HOST.test(mediaUrl) ? 'instagram' : 'gallery';
  return { mediaUrl, postUrl, source, isVideo: VIDEO_FILE.test(mediaUrl), ...(isAudioUrl(mediaUrl) ? { isAudio: true } : {}), username };
}

const URL_FIELDS = ['linkUrl', 'linkSuggestion', 'linkDeclined', 'thumbnailUrl', 'audioUrl', 'videoUrl', 'avatarUrl', 'playerUrl'] as const;
const TEXT_FIELDS = ['title', 'caption', 'postedAt'] as const;
const NUMBER_FIELDS = ['width', 'height', 'likes', 'reposts'] as const;
// The most sizes of one image taken from a file.
const MAX_SIZES = 24;
const measure = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined;

/** An item's `sizes` as a file gives them: web addresses, each with the measures that are numbers. */
function sizesFrom(value: unknown): MediaSize[] {
  if (!Array.isArray(value)) return [];
  return value.filter(size => isWebUrl(size?.url)).slice(0, MAX_SIZES).map(size => {
    const width = measure(size.width), height = measure(size.height);
    return { url: size.url as string, ...(width ? { width } : {}), ...(height ? { height } : {}) };
  });
}

/**
 * A file is outside input that ends up in links and in the stored library, so
 * only known fields of the right type are taken from it, and only web addresses.
 */
function fromJson(text: string): LibraryItem[] {
  const parsed: unknown = JSON.parse(text);
  // Groups by day and page (urlGroups.ts `groupedJson`): the items of every page of every day.
  const pagesOf = (value: unknown): unknown[] => Array.isArray(value) ? value.flatMap(page => Array.isArray(page?.items) ? page.items : []) : [];
  const object = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as { days?: unknown; pages?: unknown } : undefined;
  const grouped = object && (Array.isArray(object.days) || Array.isArray(object.pages)) ? object : undefined;
  const data = grouped ? [...Array.isArray(grouped.days) ? grouped.days.flatMap(day => pagesOf(day?.pages)) : [], ...pagesOf(grouped.pages)] : parsed;
  if (!Array.isArray(data)) throw new Error('expected a list of media');
  // A group (`jsonEntries`) is its items, each saved with it.
  const entries = data.flatMap(entry => isWebUrl(entry?.group) && Array.isArray(entry.items)
    ? entry.items.filter((member: unknown) => member && typeof member === 'object').map((member: object) => ({ ...member, group: entry.group }))
    : [entry]);
  // A picture that is its own address (a ChatGPT diagram's raster) comes back too; never an SVG or any other data:.
  return entries.filter(entry => isWebUrl(entry?.mediaUrl) || (typeof entry?.mediaUrl === 'string' && isPictureData(entry.mediaUrl))).map(entry => {
    const directUrls = Array.isArray(entry.directUrls) ? entry.directUrls.filter(isWebUrl) : [];
    const sizes = sizesFrom(entry.sizes);
    const details: Partial<LibraryItem> = { ...(directUrls.length ? { directUrls } : {}), ...(sizes.length ? { sizes } : {}), ...(entry.isAudio === true ? { isAudio: true } : {}),
      ...(entry.titleFromPage === true ? { titleFromPage: true } : {}), ...(entry.pageVideo === true ? { pageVideo: true } : {}) };
    if (isWebUrl(entry.group)) details.group = entry.group;
    for (const field of URL_FIELDS) if (isWebUrl(entry[field])) details[field] = entry[field];
    for (const field of TEXT_FIELDS) if (typeof entry[field] === 'string' && entry[field]) details[field] = entry[field];
    for (const field of NUMBER_FIELDS) if (Number.isFinite(entry[field])) details[field] = entry[field];
    return {
      ...itemFromUrl(entry.mediaUrl, isWebUrl(entry.postUrl) ? entry.postUrl : entry.mediaUrl, typeof entry.username === 'string' ? entry.username : null),
      ...details,
      ...(entry.source === 'instagram' || entry.source === 'gallery' ? { source: entry.source } : {}),
      isVideo: typeof entry.isVideo === 'boolean' ? entry.isVideo : VIDEO_FILE.test(entry.mediaUrl),
    };
  });
}

// Reads our bookmark exports ("name · postUrl" titles, "Audio n" entries after
// their media) and plain browser bookmark files alike.
function fromBookmarks(html: string): LibraryItem[] {
  const items: LibraryItem[] = [];
  for (const [, href, rawTitle] of html.matchAll(/<a\s[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi)) {
    const url = unescapeHtml(href);
    if (!isWebUrl(url)) continue;
    const title = unescapeHtml(rawTitle.replace(/<[^>]*>/g, '')).trim();
    const previous = items[items.length - 1];
    if (/^Audio \d+$/.test(title) && previous) {
      previous.audioUrl = url;
      continue;
    }
    const [, name, postUrl] = title.match(/^(.*) · (https?:\/\/\S+)$/) ?? [];
    const username = name && !/^Media \d+$/.test(name) ? name : null;
    items.push(itemFromUrl(url, postUrl ?? url, username));
  }
  return items;
}

// A URL list, or URL groups (urlGroups.ts): a heading `Page: <url>` names the page of the URLs under it, until the next heading.
const PAGE_HEADING = /^#+\s.*\bPage: <(https?:\/\/[^>\s]+)>/i;
function fromText(text: string): LibraryItem[] {
  let page: string | undefined;
  return text.split('\n').flatMap(line => {
    if (/^\s*#/.test(line)) {
      page = PAGE_HEADING.exec(line.trim())?.[1];
      return [];
    }
    return line.split(/\s+/).filter(isWebUrl).map(url => itemFromUrl(url, page));
  });
}

/** Read media back from any export file (.json, bookmarks .html, or a .txt of URLs). */
export function importContent(text: string, fileName: string): LibraryItem[] {
  if (/\.json$/i.test(fileName) || /^\s*[[{]/.test(text)) return fromJson(text);
  if (/\.html?$/i.test(fileName) || /<a\s/i.test(text)) return fromBookmarks(text);
  return fromText(text);
}
