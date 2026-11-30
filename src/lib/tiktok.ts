// TikTok's web app (tiktok.com): the video a hovered feed item, grid tile or video page shows, as one
// video card for the overlay's + (ThumbnailSaver.tsx). The page names no link to the video's own page and
// plays it from a blob, so the card is put together from the item: its id (the player's `xgwrapper-…-<id>`,
// or the more menu's `data-more-menu-item-id`), its author's handle, its cover, caption and avatar. Its file
// comes from TikTok's own answers to its page, read only while a hovered item lacks one (browser-guard's
// pageResponses, started by `wantTikTokFiles`), or from a video page's rehydration data. Everything read
// from the page is page input: every address is checked to be TikTok's, every number and text its type.

import { listenForPageResponses } from '../../packages/browser-guard/src/pageResponses';
import type { LibraryItem } from './library/model';

const ID = /^\d{15,20}$/;
const HANDLE = /^[\w.]{1,30}$/;
const TIKTOK_HOST = /(^|\.)(tiktok\.com|tiktokv\.com|tiktokcdn(-us|-eu)?\.com)$/;
const FEED_ITEM = 'article[data-e2e="recommend-list-item-container"]';
// Answers that name a video's file: what the tap hands over (background.ts).
export const TIKTOK_API_NEEDLE = '"playAddr"';
// How many videos' records are kept, the oldest dropped first.
const MAX_RECORDS = 500;
// How many of an answer's values are looked at, at most: a page could send a huge one.
const MAX_NODES = 200_000;
const MAX_CAPTION = 2200;
// A larger rehydration script isn't read (as the tap leaves out larger answers).
const MAX_REHYDRATION = 8_000_000;
// The tap stops this long after the last hover that wanted a file.
const TAP_IDLE_MS = 120_000;

export const onTikTok = (host = location.hostname) => /(^|\.)tiktok\.com$/.test(host);

/** The video's own page, which TikTok's share link names. */
export const tikTokVideoPage = (handle: string, id: string) => `https://www.tiktok.com/@${handle}/video/${id}`;

/** The handle and id of a TikTok video page's address (`/@handle/video/<id>`), else null. */
export function parseTikTokVideoPage(url: string): { handle: string; id: string } | null {
  let parsed: URL;
  try { parsed = new URL(url); } catch { return null; }
  if (parsed.protocol !== 'https:' || !onTikTok(parsed.hostname)) return null;
  const [, handle, id] = parsed.pathname.match(/^\/@([^/]+)\/video\/([^/]+)\/?$/) ?? [];
  return handle && HANDLE.test(handle) && ID.test(id) ? { handle, id } : null;
}

/** A time in seconds as a date, when it can be a TikTok video's: from 2016 to a day from now. */
const postedAt = (seconds: number) => seconds >= Date.UTC(2016, 0, 1) / 1000 && seconds * 1000 <= Date.now() + 86_400_000
  ? new Date(seconds * 1000).toISOString() : undefined;

/** When a video was posted, from its id (its top 32 bits are the second); undefined for one that can't be. */
export const postedAtOf = (id: string) => ID.test(id) ? postedAt(Number(BigInt(id) >> 32n)) : undefined;

/** What TikTok's answers say of one video. */
export interface TikTokRecord {
  id: string;
  handle?: string;
  /** Its file (an MP4 TikTok serves to its own pages). */
  file?: string;
  cover?: string;
  width?: number;
  height?: number;
  caption?: string;
  postedAt?: string;
  avatarUrl?: string;
  likes?: number;
  reposts?: number;
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/** A web address of TikTok's own, else undefined. */
export function tikTokUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && !url.port && TIKTOK_HOST.test(url.hostname) ? url.href : undefined;
  } catch { return undefined; }
}

const count = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
const firstUrl = (value: unknown) => Array.isArray(value) ? tikTokUrl(value[0]) : tikTokUrl(value);

/** One video's record, read field by field from an object shaped like TikTok's item (`id`, `video`, `author`, `stats`). */
function recordOf(node: Record<string, unknown>): TikTokRecord | null {
  const { id, video, author, stats, desc, createTime } = node;
  if (typeof id !== 'string' || !ID.test(id) || !isObject(video)) return null;
  const handle = isObject(author) && typeof author.uniqueId === 'string' && HANDLE.test(author.uniqueId) ? author.uniqueId : undefined;
  const fields: Omit<TikTokRecord, 'id'> = {
    handle,
    file: tikTokUrl(video.playAddr) ?? tikTokUrl(video.downloadAddr),
    cover: tikTokUrl(video.cover) ?? tikTokUrl(video.originCover),
    width: count(video.width) || undefined,
    height: count(video.height) || undefined,
    caption: typeof desc === 'string' && desc.trim() ? desc.trim().slice(0, MAX_CAPTION) : undefined,
    postedAt: typeof createTime === 'number' ? postedAt(createTime) : undefined,
    avatarUrl: isObject(author) ? firstUrl(author.avatarThumb) ?? firstUrl(isObject(author.avatarThumb) ? author.avatarThumb.urlList : undefined) : undefined,
    likes: isObject(stats) ? count(stats.diggCount) : undefined,
    reposts: isObject(stats) ? count(stats.shareCount) : undefined,
  };
  return { id, ...definedOnly(fields) };
}

function definedOnly<T extends object>(fields: T): Partial<T> {
  return Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined)) as Partial<T>;
}

/** Every video an answer (JSON text: an item list, a video's details, the rehydration data) describes. */
export function tikTokRecords(text: string): TikTokRecord[] {
  let root: unknown;
  try { root = JSON.parse(text); } catch { return []; }
  const records: TikTokRecord[] = [];
  const stack = [root];
  for (let looked = 0; stack.length && looked < MAX_NODES; looked++) {
    const node = stack.pop();
    if (!isObject(node)) continue;
    const record = recordOf(node);
    if (record) records.push(record);
    // Pushed last to first, so the answer's items come out in its order (the last of them the newest kept).
    const children = Object.values(node).filter(value => typeof value === 'object' && value !== null);
    for (let at = children.length - 1; at >= 0; at--) stack.push(children[at]);
  }
  return records;
}

const records = new Map<string, TikTokRecord>();

/** Keeps what an answer says of each video, a newer word over an older one, the newest `MAX_RECORDS`. */
export function rememberTikTok(text: string): void {
  for (const record of tikTokRecords(text)) {
    const known = records.get(record.id);
    records.delete(record.id);
    records.set(record.id, { ...known, ...record });
  }
  for (const id of records.keys()) {
    if (records.size <= MAX_RECORDS) break;
    records.delete(id);
  }
}

export const tikTokRecord = (id: string) => records.get(id);

let stopTap: (() => void) | null = null;
let idle = 0;
// The videos the tap was started or kept on for: each keeps it on once (one TikTok never names again doesn't keep it on).
const awaited = new Set<string>();

/** Puts the page's `fetch` and XHR back, and forgets what was awaited (the overlay's going, the page's leaving). */
export function stopTikTokFiles(): void {
  clearTimeout(idle);
  stopTap?.();
  stopTap = null;
  awaited.clear();
  window.removeEventListener('pagehide', stopTikTokFiles);
}

/**
 * Reads TikTok's answers to its page once a hovered video (`id`) lacks its file, for `TAP_IDLE_MS` after
 * the last such video: the page's `fetch` and XHR are wrapped only meanwhile (browser-guard RULES.md 1.1b).
 * Answers TikTok sent before are not seen: a video of those is saved without its file (yt-dlp can find it).
 */
export function wantTikTokFiles(id: string): void {
  if (awaited.has(id)) return;
  awaited.add(id);
  if (!stopTap) {
    stopTap = listenForPageResponses('tiktok-api-tap', rememberTikTok);
    window.addEventListener('pagehide', stopTikTokFiles);
  }
  clearTimeout(idle);
  idle = window.setTimeout(stopTikTokFiles, TAP_IDLE_MS);
}

/**
 * The page's rehydration data, which a page loaded at a video's address holds that video in: read again only
 * when it changed. Kept by id, so what it says stays true of its videos after the page moves on without loading.
 */
const rehydrations = new WeakMap<Element, number>(); // each script read → the length its text had
function readRehydration(): void {
  const script = document.getElementById('__UNIVERSAL_DATA_FOR_REHYDRATION__');
  const text = script?.textContent;
  if (!script || !text || rehydrations.get(script) === text.length) return;
  rehydrations.set(script, text.length);
  if (text.length <= MAX_REHYDRATION && text.includes(TIKTOK_API_NEEDLE)) rememberTikTok(text);
}

/** What the overlay's + saves for a TikTok video, and what its × hides. */
export interface TikTokVideo {
  item: LibraryItem;
  hides: Element;
  id: string;
  /** Whether TikTok's answers have named its file yet. */
  hasFile: boolean;
}

const WRAPPER_ID = /^xgwrapper-\d+-(\d{15,20})$/;
const PROFILE_LINK = /^\/@([\w.]{1,30})\/?$/;

/** The ids of the videos a container plays: its players', and its more menus'. */
function videoIdsIn(container: Element): Set<string> {
  const ids = new Set<string>();
  for (const wrapper of container.querySelectorAll('[id^="xgwrapper-"]')) {
    const id = wrapper.id.match(WRAPPER_ID)?.[1];
    if (id) ids.add(id);
  }
  for (const menu of container.querySelectorAll('[data-more-menu-item-id]')) {
    const id = menu.getAttribute('data-more-menu-item-id') ?? '';
    if (ID.test(id)) ids.add(id);
  }
  return ids;
}

/** The id of the one video a container plays, else undefined (none, or several). */
function videoIdIn(container: Element): string | undefined {
  const ids = videoIdsIn(container);
  return ids.size === 1 ? [...ids][0] : undefined;
}

/** The handle of the author a container links to: its avatar's link, else the first link to a profile. */
function handleIn(container: Element): string | undefined {
  const links = [container.querySelector('a[data-e2e="video-author-avatar"]'), ...container.querySelectorAll('a[href^="/@"]')];
  for (const link of links) {
    const handle = link?.getAttribute('href')?.match(PROFILE_LINK)?.[1];
    if (handle) return handle;
  }
}

/** What the page shows of a video, where it plays: its cover, caption, avatar and size. */
function shownIn(container: Element) {
  const cover = container.querySelector<HTMLImageElement>('picture img, img[alt]:not([class*="avatar" i])');
  const video = container.querySelector('video');
  const caption = container.querySelector('[data-e2e="video-desc"]')?.textContent?.replace(/\s+/g, ' ').trim();
  const avatar = container.querySelector<HTMLImageElement>('a[data-e2e="video-author-avatar"] img');
  return {
    cover: tikTokUrl(cover?.currentSrc || cover?.src),
    file: tikTokUrl(video?.currentSrc || video?.src),
    caption: caption ? caption.slice(0, MAX_CAPTION) : undefined,
    avatarUrl: tikTokUrl(avatar?.currentSrc || avatar?.src),
    width: video?.videoWidth || undefined,
    height: video?.videoHeight || undefined,
  };
}

/** Where a hovered element's video is shown: the feed item, a grid tile linking to it, or this video page's player. */
function placeOf(element: Element): { id: string; handle: string; container: Element } | null {
  const item = element.closest(FEED_ITEM);
  if (item) {
    if (!element.closest('section[data-e2e="feed-video"]')) return null;
    const id = videoIdIn(item);
    const handle = handleIn(item);
    return id && handle ? { id, handle, container: item } : null;
  }
  const tile = element.closest<HTMLAnchorElement>('a[href]');
  const linked = tile && parseTikTokVideoPage(tile.href);
  if (tile && linked) return { ...linked, container: tile };
  const page = parseTikTokVideoPage(location.href);
  if (!page) return null;
  // This video page's player: the largest container around it playing this page's video and no other (its cover beside its player).
  let found: Element | null = null;
  for (let container = element.parentElement, level = 0; container && container !== document.body && level < 8; container = container.parentElement, level++) {
    const ids = videoIdsIn(container);
    if (ids.size > 1 || (ids.size === 1 && !ids.has(page.id))) break;
    if (ids.size === 1) found = container;
  }
  return found && { ...page, container: found };
}

/**
 * Whether an element is of a TikTok video's player or item, where only the video is saved (`tikTokVideoAt`):
 * a feed item, a LIVE card, a player. Other pictures on TikTok (a photo post's tile, a search result) are as anywhere.
 */
export const isTikTokPlayer = (element: Element) => !!element.closest(`${FEED_ITEM}, a[href*="/live"], [id^="xgwrapper-"]`);

/**
 * The video card for a hovered element on TikTok, or null: a LIVE card (it links to `/live` and names no
 * video), a placeholder, anything else. Linked to the video's own page, which is also its identity (its
 * cover's and file's addresses are signed and change); the file when TikTok's answers named it.
 */
export function tikTokVideoAt(element: Element): TikTokVideo | null {
  if (element.closest('a[href*="/live"]')) return null;
  const place = placeOf(element);
  if (!place) return null;
  const { id, handle, container } = place;
  readRehydration();
  const known = records.get(id);
  const shown = shownIn(container);
  const page = tikTokVideoPage(known?.handle ?? handle, id);
  const cover = known?.cover ?? shown.cover;
  const file = known?.file ?? shown.file;
  const item: LibraryItem = {
    mediaUrl: cover ?? page, postUrl: page, linkUrl: page, source: 'gallery', isVideo: true, pageVideo: true,
    username: known?.handle ?? handle,
    ...definedOnly({
      thumbnailUrl: cover,
      directUrls: file ? [file] : undefined,
      width: known?.width ?? shown.width,
      height: known?.height ?? shown.height,
      caption: known?.caption ?? shown.caption,
      avatarUrl: known?.avatarUrl ?? shown.avatarUrl,
      postedAt: known?.postedAt ?? postedAtOf(id),
      // The page's counts are rounded ("10.8K"): only TikTok's answers say them.
      likes: known?.likes,
      reposts: known?.reposts,
    }),
  };
  // A grid tile is hidden as its card; a feed item or the player as the whole item, its actions too.
  return { item, hides: container, id, hasFile: !!file };
}
