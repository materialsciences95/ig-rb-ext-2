import { pageKey, samePage } from '../youtube';
import type { TabIndex } from './tabIndex';
import { assetKeyOf, isInstagramPost } from '../cdnLookup';
import { canonicalizePageKey, extractBitrate } from '../capture/UrlUtils';
import { imageKey } from './pairs';

export type CollectionSource = 'instagram' | 'gallery';

/** One size a site offers of an image: its address, and its measures where they are known (the width alone, where only the site tells it). */
export interface MediaSize {
  url: string;
  width?: number;
  height?: number;
}

export interface LibraryItem {
  /** Saved items only: what the item is, however its URLs change (see `savedId`). */
  id?: string;
  mediaUrl: string;
  postUrl: string;
  /** Page a saved thumbnail links to (postUrl is the page it was found on). */
  linkUrl?: string;
  /**
   * Saved items only: another page a thumbnail of it was seen linking to since (or the link it had before
   * the user switched): offered on its card beside **Link**, never taken without the user (`link`).
   */
  linkSuggestion?: string;
  /** Saved items only: a suggested link the user declined, not offered again. */
  linkDeclined?: string;
  /** Title the page shows for the media, or of the page it links to. */
  title?: string;
  /** The title was read from the linked page itself, not from a card or an address: it is final. */
  titleFromPage?: boolean;
  /**
   * The video its page (`linkUrl`) plays, found on that page (GalleryEngine `playerVideo`): its
   * `mediaUrl` is its file, or a picture or address standing for it; its file or stream, when the
   * page names one, is in `directUrls`. Its card says so, and what it can do with it (pageVideo.ts `videoKind`).
   */
  pageVideo?: boolean;
  /** Another site's player the video plays in (an embed's address), which yt-dlp is asked about when the page itself gives nothing. */
  playerUrl?: string;
  /** Direct media URLs of the linkUrl page, printed by `yt-dlp -g` when the user asks. Sites usually let them expire. */
  directUrls?: string[];
  source: CollectionSource;
  isVideo: boolean;
  isAudio?: boolean;
  username: string | null;
  /** Caption of the post the media is from. */
  caption?: string;
  /** When the post was published (ISO date). */
  postedAt?: string;
  /** The author's profile picture. */
  avatarUrl?: string;
  /** Like and repost counts of the post, as first seen. */
  likes?: number;
  reposts?: number;
  /**
   * The address the page displayed for the media, when that is another one: the smaller size of an
   * image it showed, the picture a full-size address was worked out from, a video's poster.
   */
  thumbnailUrl?: string;
  /**
   * Saved items only: every size the site offered of the image when it was saved or last replaced,
   * largest first, this one among them (`sizesOf`). Exported with it; which of them is saved is `mediaUrl`.
   */
  sizes?: MediaSize[];
  audioUrl?: string;
  videoUrl?: string;
  /**
   * Saved items only: the group it was saved with (**save all** on a post's slides or a burst): the
   * post's address, or the burst's first file. A JSON export lists a group as one entry (`jsonEntries`);
   * an item saved on its own has none, though the detected list grouped it.
   */
  group?: string;
  width?: number;
  height?: number;
  /**
   * Detected media only: the sizes a site offers of one image share a group (named after
   * its largest), ranked from 0, the largest. The detected list shows them as one entry.
   */
  sizeGroup?: string;
  sizeRank?: number;
  /** Detected media only: its width as the site tells it (a `srcset`'s `800w`), which no file was loaded for. */
  offeredWidth?: number;
  /**
   * Detected media only: `mediaUrl` is a full-size address worked out from these, the addresses
   * the page showed (GalleryEngine `getFullSizeUrl`). A replacement takes one of them (`shownCopy`).
   */
  shownUrls?: string[];
  /** Detected media only: the picture its page is about, its share image or its only large picture (GalleryEngine `pageImages`; `pairUp`). */
  pageImage?: boolean;
  /** When this media was first detected (the detected list's order); set by storage, not by tabs. */
  detectedAt?: number;
  /**
   * Saved items only: when it was first saved from a page (the worker's stamp on `save`), which
   * urlGroups.ts groups exports by. Items saved before 4.119.0, or only imported, have none.
   */
  savedAt?: number;
  /** Saved from a file and not found again since: its URLs are as old as the file and may have expired. */
  imported?: boolean;
  /** Saved items only: an expired URL of it was replaced since it was last exported. */
  replaced?: boolean;
  /**
   * A tab's stand-in for an archived item the saved lookup found (`archivedLookup`): its `id`
   * is `ARCHIVED_ID` and a hash, which the worker turns back into the item's own. Never stored.
   */
  archived?: boolean;
}

export interface LibraryState {
  version: 4;
  revision: number;
  detected: LibraryItem[];
  saved: LibraryItem[];
  /** Media URLs removed with ✕; never collected again. Optional for states stored before it existed. */
  blocked?: string[];
  /** Bumped by every clearDetected, so each tab also drops its in-memory detections. */
  detectedEpoch?: number;
  /**
   * How many saved items are archived: kept by the worker apart (store.ts `loadArchive`), out
   * of every tab's copy, still exported with the saved list (`ARCHIVE_AT`).
   */
  archived?: number;
  /** Bumped with every change to the archive, so tabs read its index again (`archivedLookup`). */
  archiveVersion?: number;
}

/** Where the library lived in chrome.storage before it moved to IndexedDB; read once to migrate. */
export const STORAGE_KEY = 'mediaLibraryV1';
/** A tiny chrome.storage key the background bumps on every change, so tabs know to sync. */
export const REVISION_KEY = 'mediaLibraryRevision';
/** Oldest detected media is dropped past this, so the library can't grow without bound. */
export const MAX_DETECTED = 2000;
/** The oldest blocked media is forgotten past this. */
export const MAX_BLOCKED = 5000;

/**
 * The saved list every tab holds and renders stays small: past `at` items (the user's
 * setting `archiveAt`, one of `ARCHIVE_CHOICES`; 0 never), or `at` × 2 KB as JSON, the worker
 * archives the oldest it may (`archivable`) down to two thirds of `at`. Archived items are
 * still the saved list's in its exports; saved again, or restored from the archived tab, they come back.
 */
export const ARCHIVE_CHOICES = [0, 200, 500, 1000, 1500, 2500, 5000];
export const ARCHIVE_AT = 1500;
const ARCHIVE_BYTES_PER_ITEM = 2000;
export const archiveLimits = (at: number) => ({ keep: Math.round(at * 2 / 3), bytes: at * ARCHIVE_BYTES_PER_ITEM });
/** The setting as stored, if it is one of the choices; else the default. */
export const archiveAtOf = (stored: unknown) => typeof stored === 'number' && ARCHIVE_CHOICES.includes(stored) ? stored : ARCHIVE_AT;
export const ARCHIVE_KEEP = archiveLimits(ARCHIVE_AT).keep;
export const ARCHIVE_BYTES = archiveLimits(ARCHIVE_AT).bytes;
/** What may be archived: not an item from a file (the imported and re-dl tabs are for it), nor one replaced and not exported yet. */
export const archivable = (item: LibraryItem) => !item.imported && !item.replaced;

/**
 * The ids of the saved items to archive now: every item from a file at once, except those
 * `forReplacing` keeps (re-dl's: their URLs contain a keyword, and are replaced from what
 * pages show, so they must be in every tab); then, past `at` items (0: never), the oldest.
 */
export function toArchive(state: LibraryState, at = ARCHIVE_AT, forReplacing: (item: LibraryItem) => boolean = () => false): string[] {
  const imported = state.saved.filter(item => item.imported && !item.replaced && !forReplacing(item));
  const leaving = new Set(imported);
  const saved = leaving.size ? state.saved.filter(item => !leaving.has(item)) : state.saved;
  const ids = imported.map(item => item.id!);
  if (!(at > 0)) return ids;
  const { keep, bytes } = archiveLimits(at);
  if (saved.length <= at && JSON.stringify(saved).length <= bytes) return ids;
  const candidates = saved.filter(archivable);
  // The list is oldest first. Down to `keep`, or by a third when the items are large.
  const excess = Math.max(saved.length - keep, Math.ceil(saved.length / 3));
  return [...ids, ...candidates.slice(0, Math.min(excess, candidates.length)).map(item => item.id!)];
}
export const emptyLibrary = (): LibraryState => ({ version: 4, revision: 0, detected: [], saved: [], blocked: [] });
export const itemKey = (item: Pick<LibraryItem, 'source' | 'mediaUrl'>) => `${item.source}:${item.mediaUrl}`;

export type LibraryAction =
  // `at` is stamped by the background so tabs replaying the action get the same detectedAt.
  // `epoch`: the clear (`detectedEpoch`) the tab's detections come after; one that missed a later clear adds nothing.
  // `unlinked`: gallery media whose page link the tab took back (several images link there: GalleryEngine.scanPage).
  // `withdrawn`: detected items (`itemKey`) the tab takes back: a picture it listed and now knows as a video's poster, which is on the video's card.
  | { type: 'collect'; added: LibraryItem[]; updated: LibraryItem[]; unlinked?: string[]; withdrawn?: string[]; at?: number; epoch?: number }
  // `at`: stamped by the background, as `collect`'s is: the `savedAt` of what it saves first.
  | { type: 'save'; items: LibraryItem[]; at?: number }
  // Items read from files. What is saved already is at least as new, so they only fill in what it lacks.
  | { type: 'import'; items: LibraryItem[] }
  // `archived` (the worker sets it): the item was archived, and this many are left.
  | { type: 'unsave'; id: string; archived?: number }
  // These saved items moved to the archive (the worker keeps them), out of the saved list.
  // `archived`: how many are archived after it, which the worker logs, so a tab without the saved items (tabIndex.ts) counts them too.
  | { type: 'archive'; ids: string[]; archived?: number }
  // An archived item got new data in the archive (the worker's): tabs read the archive's index again.
  | { type: 'archiveTouched' }
  // Archived items back in the saved list, newest. A tab asks with `ids`; the worker turns that into
  // `items`. Restored by the user, an item from a file is saved (no longer imported, which would send
  // it back); `keepImported` (the worker's own, for re-dl's keywords) keeps it imported.
  | { type: 'restore'; items: LibraryItem[] }
  | { type: 'restore'; ids: string[]; keepImported?: boolean }
  // Empties the saved list, or with `imported`, takes out only what came from files and was not found again since.
  // `archived`: how many archived items are left (the worker sets it: it takes the archived imports out too).
  | { type: 'clearSaved'; imported?: boolean; archived?: number }
  // New details for an item that is still saved: a late reply must not bring back a removed one.
  | { type: 'update'; id: string; fields: Partial<LibraryItem> }
  // A saved item's URLs found again: `fields`, else the copy of its media a page showed since.
  | { type: 'refresh'; id: string; fields?: Partial<LibraryItem> }
  // A page a thumbnail of the saved item links to (`linkCheck.ts`): an item without a link takes it, one with
  // another link is offered it (`linkSuggestion`). `chosen` (the user's, on the card): the item takes this
  // link, the one it had becomes the suggestion; choosing the link it has declines the suggestion.
  | { type: 'link'; id: string; linkUrl: string; chosen?: boolean }
  // These saved items (no ids: all of them) were exported, with every URL of theirs replaced so far.
  | { type: 'exported'; ids?: string[] }
  | { type: 'remove'; source: CollectionSource; mediaUrl: string }
  | { type: 'clearDetected'; source?: CollectionSource } // no source: clear everything detected
  | { type: 'clearBlocked' }
  // Undoing: media blocked again (unblock all undone), or unblocked with the detected items × took out put back in their place.
  | { type: 'block'; mediaUrls: string[] }
  | { type: 'unblock'; mediaUrls: string[]; items?: LibraryItem[] }
  // Undoing remove: the saved item back where it was in the saved list (`at`, oldest first), unless it is saved again meanwhile.
  | { type: 'resave'; item: LibraryItem; at: number }
  | { type: 'dimensions'; mediaUrl: string; width: number; height: number };

const isEmpty = (value: unknown) => value == null || value === '' || (Array.isArray(value) && !value.length);

/** `base` with the fields `update` has a value for: an empty one (null, '', []) never replaces a value. */
function mergeItem(base: LibraryItem, update: Partial<LibraryItem>): LibraryItem {
  const merged: Record<string, unknown> = { ...base };
  for (const [field, value] of Object.entries(update)) {
    // An item no page is known for (a bare URL from a file) names its own media as its page: that never replaces a page.
    const noPage = field === 'postUrl' && value === update.mediaUrl;
    if ((!isEmpty(value) && !noPage) || isEmpty(merged[field])) merged[field] = value;
  }
  return merged as unknown as LibraryItem;
}

const withoutQuery = (url: string) => url.split(/[?#]/)[0];

/** What stays of a media URL when its site signs it again or serves it from another host. */
function stableName({ source, mediaUrl }: LibraryItem): string {
  const path = withoutQuery(mediaUrl).replace(/^https?:\/\/[^/]*/i, '');
  // Instagram also moves a file between folders (one per size); its name stays.
  return source === 'instagram' ? path.slice(path.lastIndexOf('/') + 1) : path;
}

/**
 * What a saved item is, however its URLs change: the page a thumbnail leads to
 * (every thumbnail of a video is that video), a file of an Instagram post, else
 * the media URL itself.
 */
export function savedId(item: LibraryItem): string {
  if (item.source === 'instagram') return `instagram:${item.postUrl}:${stableName(item)}`;
  if (item.linkUrl) return `page:${pageKey(item.linkUrl)}`;
  // A picture that is its own address (a ChatGPT diagram's raster, tens of KB) is named by its hash, not held twice.
  return item.mediaUrl.startsWith('data:') ? `file:data:${hashKey(item.mediaUrl)}` : `file:${item.mediaUrl}`;
}

const streamUrls = (item: LibraryItem) => [...(item.directUrls ?? []), ...(item.audioUrl ? [item.audioUrl] : [])];
const itemUrls = (item: LibraryItem) => [item.mediaUrl, ...streamUrls(item)];
/** A bare URL no page is known for: a line of a URL list, or what an export of one leaves of an item. */
const isBare = (item: LibraryItem) => !item.linkUrl && item.postUrl === item.mediaUrl;

/**
 * A saved picture linking to a page: its page is its id (one saved item per page), and another
 * thumbnail of the page (another listing's) shows it saved. But a picture is one size: one of the
 * sizes the site offers of an image (`sizeGroup`), or the picture on the page it links to (its full
 * size), shows it saved only in the same file; saved, it takes this one's place (`save`). A video, a
 * thumbnail resolved to the page's video (`directUrls`), or an item from a file waiting to be found
 * again stands for its page, whatever file shows it.
 */
const isSizeOfPage = (item: LibraryItem) => item.source !== 'instagram' && !!item.linkUrl && !item.isVideo
  && !item.directUrls?.length && !item.audioUrl && !item.imported;
/** An item asked about that is one size of a picture: one of an image's sizes, or shown on the page it links to. */
const isOneSize = (item: LibraryItem) => !item.id && !item.isVideo
  && (!!item.sizeGroup || (!!item.linkUrl && pageKey(item.postUrl) === pageKey(item.linkUrl)));

/** Whether `item` is the saved item `held` with its id, not another size of its picture. */
const isSameSize = (held: LibraryItem, item: LibraryItem) =>
  !isOneSize(item) || !isSizeOfPage(held) || itemUrls(held).includes(item.mediaUrl);

/** Where in `saved` the item that a detected or requested item is about sits. */
function savedIndex(saved: LibraryItem[]) {
  const byId = new Map<string, number>();
  const byMedia = new Map<string, number>(); // the first saved item showing each file
  const byUrl = new Map<string, number>(); // the first saved item each media, direct or audio URL belongs to, whatever its source
  const byImage = new Map<string, Set<number>>(); // a picture's `imageKey` → the saved pictures of it
  const imageOf = (item: LibraryItem) => item.source === 'gallery' && !item.isVideo && !streamUrls(item).length ? imageKey(item.mediaUrl) : undefined;
  const add = (item: LibraryItem, at: number) => {
    byId.set(item.id!, at);
    const image = imageOf(item);
    if (image) byImage.set(image, new Set([...byImage.get(image) ?? [], at]));
    if (!byMedia.has(itemKey(item))) byMedia.set(itemKey(item), at);
    for (const url of itemUrls(item)) if (!byUrl.has(url)) byUrl.set(url, at);
  };
  saved.forEach(add);
  return {
    add,
    remove(item: LibraryItem, at: number) {
      byId.delete(item.id!);
      byImage.get(imageOf(item) ?? '')?.delete(at);
      if (byMedia.get(itemKey(item)) === at) byMedia.delete(itemKey(item));
      for (const url of itemUrls(item)) if (byUrl.get(url) === at) byUrl.delete(url);
    },
    /** The item with this id, whatever file it shows: where a save lands. */
    withId: (item: LibraryItem) => byId.get(item.id ?? savedId(item)),
    /**
     * The item with its id, in the same size if it is one size of a picture (`isSameSize`); else one showing the same
     * file, unless both link to a page (two videos can share a poster); else, for a bare URL, the item it is the media,
     * a direct or the audio URL of.
     */
    find(item: LibraryItem): number | undefined {
      const sameFile = byMedia.get(itemKey(item));
      const sameId = byId.get(item.id ?? savedId(item));
      return (sameId !== undefined && isSameSize(saved[sameId], item) ? sameId : undefined)
        ?? (sameFile !== undefined && !(saved[sameFile].linkUrl && item.linkUrl) ? sameFile : undefined)
        ?? (isBare(item) ? byUrl.get(item.mediaUrl) : undefined);
    },
    /**
     * The saved video showing `item`'s file (not a poster: two videos can share one), whatever page it links to: a video
     * saved again from another link is that item, the new link winning (`save`). Where a save lands, not what shows saved.
     */
    sameVideo(item: LibraryItem): number | undefined {
      const at = item.isVideo ? byMedia.get(itemKey(item)) : undefined;
      return at !== undefined && saved[at].isVideo && saved[at].mediaUrl === item.mediaUrl ? at : undefined;
    },
    /**
     * The saved picture `item` pairs with (pairs.ts): a thumbnail linking to a page and a picture linking nowhere,
     * of one `imageKey`, when it is the only saved picture of that key. Where a save lands, not what shows saved:
     * one size of a picture shows saved in its own file only (`isSameSize`).
     */
    sameImage(item: LibraryItem): number | undefined {
      const image = imageOf(item);
      const held = image ? [...byImage.get(image) ?? []] : [];
      return held.length === 1 && !saved[held[0]].linkUrl !== !item.linkUrl ? held[0] : undefined;
    },
    /** Where the bare URLs saved on their own sit that are URLs of `item`, which is now at `at`. */
    bareCopies(item: LibraryItem, at: number): number[] {
      const found = itemUrls(item).map(url => byUrl.get(url)).filter((other): other is number => other !== undefined && other !== at && isBare(saved[other]));
      return [...new Set(found)];
    },
  };
}

/** A short fixed-length hash of a key (cyrb53, base 36): what the archive index holds instead of URLs. */
export function hashKey(text: string): string {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let at = 0; at < text.length; at++) {
    const code = text.charCodeAt(at);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/** How a tab names an archived item: this, then its id's hash (the worker turns it back). */
export const ARCHIVED_ID = 'archived:';

/**
 * What a tab knows of an archived item, so the saved lookup finds it without the item: the
 * hashes of its id, of its file (`itemKey`) and of each of its URLs, and flags (1: it links
 * to a page; 2: from a file; 4: links to a page whose own title it hasn't taken; 8: a picture of a page, which
 * another size shows saved only in its own file, `isSizeOfPage`). A few dozen bytes an item,
 * where the item is hundreds.
 */
const SIZE_OF_PAGE = 8;
export type ArchiveEntry = [id: string, file: string, flags: number, ...urls: string[]];
export const archiveIndexOf = (items: LibraryItem[]): ArchiveEntry[] => items.map(item =>
  [hashKey(item.id!), hashKey(itemKey(item)),
    (item.linkUrl ? 1 : 0) | (item.imported ? 2 : 0) | (item.linkUrl && !item.titleFromPage ? 4 : 0) | (isSizeOfPage(item) ? SIZE_OF_PAGE : 0),
    ...itemUrls(item).map(hashKey)]);

/**
 * The saved lookup over the archive's index, matching as `savedIndex.find` does: the item
 * with its id; else one of the same file, unless both link to a page; else, for a bare URL, the
 * item it is a URL of. Found, a stand-in: the item asked about, with the archived item's id.
 */
export const archivedLookup = (entries: ArchiveEntry[]) => indexLookup(entries, ARCHIVED_ID, true);

/** The same lookup over any such index: the stand-in's id is `prefix` and the hash (tabIndex.ts: the saved list's). */
export function indexLookup(entries: ArchiveEntry[], prefix: string, archived: boolean): (item: LibraryItem) => LibraryItem | undefined {
  if (!entries.length) return () => undefined;
  const byId = new Map<string, ArchiveEntry>();
  const byFile = new Map<string, ArchiveEntry>();
  const byUrl = new Map<string, ArchiveEntry>();
  for (const entry of entries) {
    byId.set(entry[0], entry);
    if (!byFile.has(entry[1])) byFile.set(entry[1], entry);
    for (const url of entry.slice(3) as string[]) if (!byUrl.has(url)) byUrl.set(url, entry);
  }
  return item => {
    const file = hashKey(itemKey(item));
    const sameFile = byFile.get(file);
    const sameId = byId.get(hashKey(item.id ?? savedId(item)));
    // One size of a picture is saved in that size only (`isSameSize`): its file, or one of its URLs.
    const sameSize = sameId && (!isOneSize(item) || !(sameId[2] & SIZE_OF_PAGE) || sameId[1] === file || sameId.slice(3).includes(hashKey(item.mediaUrl)));
    const entry = (sameSize ? sameId : undefined) ?? (sameFile && !(sameFile[2] & 1 && item.linkUrl) ? sameFile : undefined)
      ?? (isBare(item) ? byUrl.get(hashKey(item.mediaUrl)) : undefined);
    return entry && { ...item, id: `${prefix}${entry[0]}`, imported: !!(entry[2] & 2), ...(archived ? { archived } : {}) };
  };
}

/** Finds the saved item that a detected or requested item is about, if there is one. */
export function savedLookup(saved: LibraryItem[]): (item: LibraryItem) => LibraryItem | undefined {
  const index = savedIndex(saved);
  return item => {
    const at = index.find(item);
    return at === undefined ? undefined : saved[at];
  };
}

/**
 * `saved` with `items` put in: each lands on the saved item it is about, which
 * keeps its place, or goes to the end, which the saved list shows first. An item
 * with a page takes the place of its bare URLs saved before it, so files can be
 * imported in any order. An item that leaves the imports (saved from a page) goes
 * to the end too, as a new one does.
 */
function putSaved(saved: LibraryItem[], items: LibraryItem[], merge: (held: LibraryItem | undefined, item: LibraryItem) => LibraryItem): LibraryItem[] {
  const result = [...saved];
  const index = savedIndex(result);
  const absorbed = new Set<number>(); // places left empty, filtered out at the end
  for (const item of items) {
    let at = index.withId(item) ?? index.find(item) ?? index.sameImage(item) ?? index.sameVideo(item) ?? result.length;
    const held: LibraryItem | undefined = result[at];
    const next = merge(held, item);
    if (held) index.remove(held, at);
    if (held?.imported && !next.imported) {
      absorbed.add(at);
      at = result.length;
    }
    // The id changes only when the item becomes something else (a plain file that gets its page).
    result[at] = { ...next, id: held && savedId(next) === savedId(held) ? held.id : savedId(next) };
    for (const copy of isBare(next) ? [] : index.bareCopies(next, at)) {
      index.remove(result[copy], copy);
      absorbed.add(copy);
    }
    index.add(result[at], at);
  }
  return absorbed.size ? result.filter((_, at) => !absorbed.has(at)) : result;
}

/**
 * Finds the copy of a saved item's media that a page showed since: the detected
 * file of the same name found on the item's page (else on the page it links to),
 * or for an item without a page, the same address with another query. Else, for an Instagram
 * video, a detected rendition of the same asset (`assetKeyOf`) wherever it was shown, the best
 * one, when they are all of one post. None when several fit: taking one could swap in another file.
 */
export const freshLookup = (detected: LibraryItem[]): (item: LibraryItem) => LibraryItem | undefined => {
  const matches = freshMatches(detected);
  return item => matches(item).copy;
};

/** What a page showed again of a saved item: the one `copy` to replace it with, or how many `candidates` fit when it is not one. */
export interface FreshMatch {
  copy?: LibraryItem;
  candidates: number;
}

const queryOf = (url: string) => (url.split('#')[0].split('?')[1] ?? '').split('&').filter(Boolean);

/**
 * `copy` as the page showed it. A detected address can be a full-size one worked out from what the
 * page showed (`shownUrls`): signed, such an address may not load, so the item takes a shown one
 * instead: the only one, else the one whose query has the most in common with the item's own
 * (`w=800` for an item that was `w=800`). When that doesn't single one out, the worked-out address stays.
 */
function shownCopy(held: LibraryItem, copy: LibraryItem): LibraryItem {
  const shown = copy.shownUrls ?? [];
  if (!shown.length || shown.includes(copy.mediaUrl)) return copy;
  const own = new Set(queryOf(held.mediaUrl));
  const alike = (url: string) => queryOf(url).filter(part => own.has(part)).length;
  const most = Math.max(...shown.map(alike));
  const picked = shown.filter(url => alike(url) === most);
  if (picked.length !== 1) return copy;
  const { thumbnailUrl, ...rest } = copy;
  return { ...rest, mediaUrl: picked[0], ...(thumbnailUrl && thumbnailUrl !== picked[0] ? { thumbnailUrl } : {}) };
}

/**
 * The sizes a detected image is one of, largest first, as a saved item keeps them: the detected
 * media of its `sizeGroup`; for a full-size address worked out from several shown ones, those.
 */
function sizesOf(detected: LibraryItem[], copy: LibraryItem): MediaSize[] | undefined {
  const group = copy.sizeGroup ? detected.filter(other => other.source === copy.source && other.sizeGroup === copy.sizeGroup)
    .sort((a, b) => (a.sizeRank ?? 0) - (b.sizeRank ?? 0)) : [];
  if (group.length > 1) return group.map(({ mediaUrl: url, width, height, offeredWidth }) =>
    width && height ? { url, width, height } : offeredWidth ? { url, width: offeredWidth } : { url });
  return (copy.shownUrls?.length ?? 0) > 1 ? copy.shownUrls!.map(url => ({ url })) : undefined;
}

export function freshMatches(detected: LibraryItem[]): (item: LibraryItem) => FreshMatch {
  const byName = new Map<string, LibraryItem[]>();
  for (const found of detected) {
    const key = `${found.source}:${stableName(found)}`;
    let named = byName.get(key);
    if (!named) byName.set(key, named = []);
    named.push(found);
  }
  const byAsset = new Map<string, LibraryItem[]>();
  for (const found of detected) {
    const asset = assetKeyOf(found.mediaUrl);
    if (asset) byAsset.set(asset, [...byAsset.get(asset) ?? [], found]);
  }
  /** The best detected rendition of the item's video, when every one is of the same post. */
  const sameAsset = (item: LibraryItem) => {
    const renditions = byAsset.get(assetKeyOf(item.mediaUrl) ?? '') ?? [];
    if (new Set(renditions.map(found => pageKey(found.postUrl))).size !== 1) return undefined;
    return renditions.reduce((best, found) => extractBitrate(found.mediaUrl) > extractBitrate(best.mediaUrl) ? found : best);
  };
  return item => {
    const hasPage = item.postUrl !== item.mediaUrl;
    const named = byName.get(`${item.source}:${stableName(item)}`) ?? [];
    const shownOn = (page: string) => named.filter(found => samePage(found.postUrl, page));
    let copies = hasPage ? shownOn(item.postUrl) : named.filter(found => withoutQuery(found.mediaUrl) === withoutQuery(item.mediaUrl));
    if (!copies.length && item.linkUrl) copies = shownOn(item.linkUrl);
    const found = copies.length ? (copies.length === 1 ? copies[0] : undefined) : sameAsset(item);
    if (!found) return { candidates: copies.length };
    const copy = shownCopy(item, found);
    // Found elsewhere than the page it was found on, the item keeps that page; one without a page gets the copy's.
    return { candidates: 1, copy: hasPage && !samePage(copy.postUrl, item.postUrl) ? { ...copy, postUrl: item.postUrl } : copy };
  };
}

/** Whether `current` gives an item saved from a file other URLs than the file's: something a new export would carry. */
function replacesExpired(held: LibraryItem, current: LibraryItem): boolean {
  const urls = (item: LibraryItem) => JSON.stringify([item.mediaUrl, item.directUrls, item.audioUrl]);
  return !!held.imported && urls(held) !== urls(current);
}

/** A saved item without what was measured of its file. */
const withoutFileFields = ({ width, height, thumbnailUrl, ...rest }: LibraryItem): LibraryItem => rest;

/** `current`, marked replaced when it replaces an expired URL of `held`, until it is exported. */
const markReplaced = (held: LibraryItem | undefined, current: LibraryItem): LibraryItem =>
  held && replacesExpired(held, current) ? { ...current, replaced: true } : current;

/**
 * `held` after a thumbnail of it was seen linking to `linkUrl` (`link`): with that link when it had none (its id
 * becomes the page's, `savedId`). With another, the link just found wins (the owner: "prioritize new detections
 * always"): it takes `linkUrl`, the link it had offered to switch back (`linkSuggestion`), unless the user declined
 * `linkUrl` or switched back to the link it has (the offered one seen again changes nothing), and unless that page
 * is another saved item's (`taken`, by id): then `linkUrl` is offered. Items whose link is their post's (`keepsItsLink`)
 * are only offered it. `chosen`: the user takes `linkUrl`, and the link it had becomes the suggestion; the link it
 * has already declines the suggestion.
 * `held` itself when nothing changes; undefined for what never takes a link this way (Instagram's, whose id is its post).
 */
export function linkedItem(held: LibraryItem, linkUrl: string, chosen: boolean, taken: (id: string) => boolean = () => false): LibraryItem | undefined {
  if (held.source === 'instagram' || !/^https?:\/\//.test(linkUrl)) return undefined;
  const same = (a?: string) => !!a && pageKey(a) === pageKey(linkUrl);
  const { linkSuggestion, linkDeclined, ...rest } = held;
  const withLink = (link: string, others: Partial<LibraryItem>) => {
    const next = { ...rest, linkUrl: link, ...others };
    return { ...next, id: savedId(next) };
  };
  if (chosen) {
    if (same(held.linkUrl)) return linkSuggestion ? { ...rest, linkDeclined: linkSuggestion } : held;
    return withLink(linkUrl, held.linkUrl ? { linkSuggestion: held.linkUrl } : {});
  }
  if (!held.linkUrl) return withLink(linkUrl, linkDeclined ? { linkDeclined } : {});
  if (same(held.linkUrl) || same(linkSuggestion) || same(linkDeclined)) return held;
  const switched = !keepsItsLink(held) && withLink(linkUrl, { linkSuggestion: held.linkUrl, ...(linkDeclined ? { linkDeclined } : {}) });
  if (switched && !taken(switched.id)) return switched;
  return { ...held, linkSuggestion: linkUrl };
}

/**
 * An item linked to its post on a site whose pictures link elsewhere too (a post's photo page, a profile): X's, TikTok's,
 * or standing for a page's own video (`pageVideo`). Its link is only ever offered another.
 */
const keepsItsLink = (item: LibraryItem) => !!item.pageVideo || item.source !== 'gallery'
  || /^https?:\/\/([^/]+\.)?(x|twitter|tiktok|instagram)\.com\//i.test(item.linkUrl ?? '');

/**
 * A page's picture and its video saved one after the other (a card's thumbnail, then its preview, or the other way):
 * one card, the video with the picture as its poster, whichever came first. Fields to put over the merged item.
 */
function cardOfBoth(held: LibraryItem | undefined, item: LibraryItem): Partial<LibraryItem> {
  if (!held || held.isVideo === item.isVideo || held.source !== 'gallery' || item.source !== 'gallery' || held.pageVideo || item.pageVideo
    || !held.linkUrl || !item.linkUrl || pageKey(held.linkUrl) !== pageKey(item.linkUrl)) return {};
  const [video, picture] = held.isVideo ? [held, item] : [item, held];
  return { mediaUrl: video.mediaUrl, isVideo: true, thumbnailUrl: video.thumbnailUrl ?? picture.mediaUrl };
}

/** A video of a page's thumbnails (not one standing for a page's own video) whose link is the page it was found on. */
export const linkedToFoundOn = (item: LibraryItem) => item.isVideo && !item.pageVideo && item.source === 'gallery'
  && !!item.linkUrl && pageKey(item.linkUrl) === pageKey(item.postUrl);

/**
 * The long numbers (6 digits or more) in a file's name: a site's id of the item, which its card names too (an
 * attribute, its picture's address). `…/545/463364364334-preview.webm` → `463364364334`.
 */
export function fileNumbers(url: string): string[] {
  let name: string;
  try { name = new URL(url).pathname.split('/').pop()!; } catch { return []; }
  return [...new Set((name.match(/\d{6,}/g) ?? []).filter(isItemNumber))];
}

/**
 * The long numbers of a picture's address, its folders' too (not its query): a site files an item's thumbnails
 * under its number (`…/142/54356778/8_240.jpg`) and names its preview after it (`…/54356778-preview.webm`).
 */
export function pathNumbers(url: string): string[] {
  let path: string;
  try { path = new URL(url).pathname; } catch { return []; }
  return [...new Set((path.match(/\d{6,}/g) ?? []).filter(isItemNumber))];
}

/** A long number that may be an item's id: not a date (`20241128`) nor a time in seconds or milliseconds, which other cards carry too. */
export function isItemNumber(number: string): boolean {
  const date = /^(19|20)\d\d(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])$/.test(number);
  const seconds = number.length === 10 && +number > 946_684_800 && +number < 2_000_000_000;
  const millis = number.length === 13 && +number > 946_684_800_000 && +number < 2_000_000_000_000;
  return !date && !seconds && !millis;
}

/**
 * Saved items from before groups were kept (4.76.0) as the groups they most likely were: two or more
 * Instagram items of one post, in no group yet, become that post's group (`group`, the first one's
 * post address), as **save all** would have saved them. Nothing told a single save apart then.
 */
export function groupedByPost(items: LibraryItem[]): LibraryItem[] {
  const postOf = (item: LibraryItem) => item.source === 'instagram' && !item.group && isInstagramPost(item.postUrl) ? canonicalizePageKey(item.postUrl) : undefined;
  const firstOf = new Map<string, LibraryItem>();
  const counts = new Map<string, number>();
  for (const item of items) {
    const post = postOf(item);
    if (!post) continue;
    if (!firstOf.has(post)) firstOf.set(post, item);
    counts.set(post, (counts.get(post) ?? 0) + 1);
  }
  return items.map(item => {
    const post = postOf(item);
    return post && counts.get(post)! > 1 ? { ...item, group: firstOf.get(post)!.postUrl } : item;
  });
}

/** A library as an older build stored it, in today's form. */
export function migrate(stored: Omit<LibraryState, 'version'> & { version: number; replaced?: number }): LibraryState {
  if (stored.version === 4) return stored as LibraryState;
  // 4: what was saved before groups were kept, grouped by post (its archive: background `loadOnce`).
  if (stored.version === 3) return { ...stored, version: 4, saved: groupedByPost(stored.saved ?? []) } as LibraryState;
  let saved = stored.saved ?? []; // a library stored without a saved list has nothing saved
  // 2: every saved item has its id.
  if (stored.version < 2) {
    const taken = new Set<string>();
    saved = saved.map(item => {
      // Items saved apart before ids existed stay apart; a new save lands on the first.
      let id = savedId(item);
      for (let copy = 2; taken.has(id); copy++) id = `${savedId(item)}#${copy}`;
      taken.add(id);
      return { ...item, id };
    });
  }
  // 3: imports have a tab of their own, and what leaves them comes to the top of the saved
  // list. The items replaced (and not exported) before move there once. 4.23.0's save times
  // and the library's count of replaced URLs (a flag on each item since) go.
  saved = [...saved.filter(item => !item.replaced), ...saved.filter(item => item.replaced)]
    .map(({ savedAt, ...item }: LibraryItem & { savedAt?: number }) => item);
  const { replaced, ...state } = stored;
  return { ...state, version: 4, saved: groupedByPost(saved) };
}

/**
 * An Instagram post's author, caption and date are often seen after its media was
 * saved (the media shows on grids, the details only on the open post). Saved media
 * of the same post takes the details it lacks. Matched by post, since Instagram's
 * media URLs change.
 */
function fillPostDetails(saved: LibraryItem[], seen: LibraryItem[]): LibraryItem[] {
  const byPost = new Map<string, LibraryItem>();
  for (const item of seen) {
    if (item.source === 'instagram' && (item.username || item.caption || item.postedAt)) byPost.set(item.postUrl, item);
  }
  if (!byPost.size) return saved;
  let changed = false;
  const filled = saved.map(item => {
    const details = item.source === 'instagram' ? byPost.get(item.postUrl) : undefined;
    const username = item.username ?? details?.username ?? null;
    const caption = item.caption ?? details?.caption;
    const postedAt = item.postedAt ?? details?.postedAt;
    if (username === item.username && caption === item.caption && postedAt === item.postedAt) return item;
    changed = true;
    return { ...item, username, ...(caption ? { caption } : {}), ...(postedAt ? { postedAt } : {}) };
  });
  return changed ? filled : saved;
}

/**
 * The detected list past `MAX_DETECTED` loses its oldest items, but never those a page just
 * sent (`sent`): media found again keeps its old place, so it would otherwise be the first to go,
 * and a page shown again would find its own media gone from the list.
 */
function capDetected(detected: LibraryItem[], sent: Set<string>): LibraryItem[] {
  let excess = detected.length - MAX_DETECTED;
  if (excess <= 0) return detected;
  const kept = detected.filter(item => excess <= 0 || sent.has(itemKey(item)) || !excess--);
  return kept.slice(-MAX_DETECTED);
}

// Operations are applied to the latest persisted state by the single writer.
export function applyAction(state: LibraryState, action: LibraryAction): LibraryState {
  let { detected, saved, blocked = [], detectedEpoch = 0, archived = 0 } = state;
  switch (action.type) {
    case 'collect': {
      const items = new Map(detected.map(item => [itemKey(item), item]));
      const isBlocked = new Set(blocked);
      const now = action.at ?? Date.now();
      let changed = false;
      const put = (key: string, item: LibraryItem, existing?: LibraryItem) => {
        if (existing && JSON.stringify(existing) === JSON.stringify(item)) return;
        items.set(key, item);
        changed = true;
      };
      // The list is in the order media was first detected. Detected again (a reload,
      // another page of the site, another tab), media keeps its place and its time:
      // what is on every page of a site doesn't keep coming last.
      // A tab that hasn't seen the latest clear yet (one shown again sends all it found) brings nothing back.
      const stale = action.epoch !== undefined && action.epoch !== detectedEpoch;
      for (const item of action.added) {
        if (isBlocked.has(item.mediaUrl)) continue;
        const key = itemKey(item);
        const existing = items.get(key);
        if (existing) put(key, mergeItem(existing, item), existing);
        else if (!stale) put(key, { ...item, detectedAt: now });
      }
      // A stale tab updating metadata must not resurrect a removed item.
      for (const item of action.updated) {
        const key = itemKey(item);
        const existing = items.get(key);
        if (existing) put(key, mergeItem(existing, item), existing);
      }
      // A page link several images share is none of theirs: their copies here lose it.
      for (const url of action.unlinked ?? []) {
        const key = itemKey({ source: 'gallery', mediaUrl: url });
        const existing = items.get(key);
        if (!existing?.linkUrl) continue;
        const { linkUrl, ...unlinked } = existing;
        put(key, unlinked, existing);
      }
      // A video's poster the tab listed as a picture before it knew the video: no longer an item of its own.
      for (const key of action.withdrawn ?? []) changed = items.delete(key) || changed;
      const filled = fillPostDetails(saved, [...action.added, ...action.updated]);
      // A tab sending again what the library holds as it is (a tab shown again, a scan) changes nothing.
      if (!changed && filled === saved) return state;
      saved = filled;
      detected = capDetected([...items.values()], new Set([...action.added, ...action.updated].map(itemKey)));
      break;
    }
    case 'save': {
      // Field by field, the detected copy wins over the request, and both over the
      // item saved before; a field one of them lacks is kept from the others. What
      // is saved this way was just seen on a page, so its URLs are current.
      const detectedByKey = new Map(detected.map(value => [itemKey(value), value]));
      const requested = action.items.map(item => {
        const detectedCopy = detectedByKey.get(itemKey(item));
        const sizes = detectedCopy && sizesOf(detected, detectedCopy);
        // Its link is the one the request names, where it names one: what the pointer was on (a card's title, 4.128.2).
        const link = item.linkUrl ? { linkUrl: item.linkUrl, ...(item.linkDeclined ? { linkDeclined: item.linkDeclined } : {}) } : {};
        return detectedCopy ? { ...mergeItem(item, detectedCopy), ...link, ...(sizes ? { sizes } : {}) } : item;
      });
      saved = putSaved(saved, requested, (held, item) => {
        // A saved item is one size: which others there were is the detected list's. Another file of a
        // picture of a page takes the place of the one saved, without that one's measures.
        const base = held && isSizeOfPage(held) && !itemUrls(held).includes(item.mediaUrl) ? withoutFileFields(held) : held;
        // The thumbnail of a full picture saved before (`sameImage`) brings its page; the full picture stays.
        const full = held && !held.linkUrl && item.linkUrl && !itemUrls(held).includes(item.mediaUrl);
        const { imported, sizeGroup, sizeRank, offeredWidth, shownUrls, pageImage, ...current } = full ? { ...mergeItem(item, held), linkUrl: item.linkUrl }
          : base ? mergeItem(base, item) : item;
        // Saved again, it keeps when it was first saved; found again from a file, it is saved now.
        const savedAt = held?.savedAt ?? action.at;
        // Saved again from another link (`sameVideo`): the new link wins, the old one offered to switch back.
        const relinked = held?.linkUrl && current.linkUrl && pageKey(held.linkUrl) !== pageKey(current.linkUrl)
          ? { linkSuggestion: held.linkUrl } : {};
        // A card's picture and its video: one card, the video's (its measures were the picture's, or are the video's).
        const both = cardOfBoth(held, item);
        const { width, height, ...unmeasured } = current;
        const merged = both.mediaUrl ? { ...(both.mediaUrl === current.mediaUrl ? current : unmeasured), ...both } : current;
        return markReplaced(held, { ...merged, ...relinked, ...(savedAt ? { savedAt } : {}) });
      });
      break;
    }
    case 'import':
      saved = putSaved(saved, action.items, (held, item) => {
        const merged = held ? mergeItem(item, held) : item;
        // An item that still shows one of the file's URLs is as old as the file.
        const urls = new Set([merged.mediaUrl, ...streamUrls(merged)]);
        return [item.mediaUrl, ...streamUrls(item)].some(url => urls.has(url)) ? { ...merged, imported: true } : merged;
      });
      break;
    case 'unsave': {
      const kept = saved.filter(item => item.id !== action.id);
      const left = action.archived ?? archived;
      if (kept.length === saved.length && left === archived) return state;
      saved = kept;
      archived = left;
      break;
    }
    case 'clearSaved': {
      const kept = action.imported ? saved.filter(item => !item.imported) : [];
      // Everything cleared takes the archive too, imported items the archived imports (the worker does it).
      const left = action.imported ? action.archived ?? archived : 0;
      if (kept.length === saved.length && left === archived) return state;
      saved = kept;
      archived = left;
      break;
    }
    case 'archiveTouched': break;
    case 'archive': {
      const ids = new Set(action.ids);
      const kept = saved.filter(item => !ids.has(item.id!));
      const left = action.archived ?? archived + saved.length - kept.length;
      if (kept.length === saved.length && left === archived) return state;
      archived = left;
      saved = kept;
      break;
    }
    case 'restore': {
      if (!('items' in action) || !action.items.length) return state;
      const ids = new Set(action.items.map(item => item.id));
      saved = [...saved.filter(item => !ids.has(item.id)), ...action.items];
      archived = Math.max(0, archived - action.items.length);
      break;
    }
    case 'update': {
      const held = saved.find(item => item.id === action.id);
      const updated = held && { ...mergeItem(held, action.fields), id: held.id };
      if (!updated || JSON.stringify(updated) === JSON.stringify(held)) return state;
      saved = saved.map(item => item === held ? updated : item);
      break;
    }
    case 'refresh': {
      const held = saved.find(item => item.id === action.id);
      const found = held && (action.fields ?? freshLookup(detected)(held));
      if (!held || !found) return state;
      // A copy found again brings URLs and a size, not which page the item is: the link
      // a scan gave it may be another saved item's (an author's page), whose item it would take over.
      const { linkUrl, sizeGroup, sizeRank, offeredWidth, shownUrls, pageImage, ...fields } = found;
      const { imported, ...merged } = mergeItem(held, fields);
      // A copy a page showed brings the thumbnail and the sizes that load now; the item's old ones expired with its URL.
      const { thumbnailUrl, sizes, ...bare } = merged;
      const shownSizes = action.fields ? undefined : sizesOf(detected, found as LibraryItem);
      const current: LibraryItem = action.fields ? merged
        : { ...bare, ...(found.thumbnailUrl ? { thumbnailUrl: found.thumbnailUrl } : {}), ...(shownSizes ? { sizes: shownSizes } : {}) };
      const id = savedId(current) === savedId(held) ? held.id : savedId(current);
      const refreshed = { ...markReplaced(held, current), id };
      // A copy of the new URL saved on its own meanwhile is this item now.
      const others = saved.filter(item => item !== held && item.id !== id);
      // Found again, an item from a file leaves the imports for the top of the saved list.
      saved = held.imported ? [...others, refreshed] : saved.filter(item => item === held || item.id !== id).map(item => item === held ? refreshed : item);
      break;
    }
    case 'link': {
      const held = saved.find(item => item.id === action.id);
      const linked = held && linkedItem(held, action.linkUrl, !!action.chosen, id => id !== held.id && saved.some(item => item.id === id));
      if (!held || !linked || linked === held) return state;
      // The page another saved item is stays that item's: two items would be one.
      if (linked.id !== held.id && saved.some(item => item.id === linked.id)) return state;
      saved = saved.map(item => item === held ? linked : item);
      break;
    }
    case 'exported': {
      const exported = action.ids && new Set(action.ids);
      const done = (item: LibraryItem) => !!item.replaced && (!exported || exported.has(item.id!));
      if (!saved.some(done)) return state;
      saved = saved.map(item => done(item) ? (({ replaced, ...rest }) => rest)(item) : item);
      break;
    }
    case 'remove':
      detected = detected.filter(item => item.source !== action.source || item.mediaUrl !== action.mediaUrl);
      if (!blocked.includes(action.mediaUrl)) blocked = [...blocked, action.mediaUrl].slice(-MAX_BLOCKED);
      break;
    case 'clearDetected':
      detected = action.source ? detected.filter(item => item.source !== action.source) : [];
      detectedEpoch++;
      break;
    case 'clearBlocked': blocked = []; break;
    case 'block': {
      const held = new Set(blocked);
      const added = [...new Set(action.mediaUrls)].filter(url => !held.has(url));
      if (!added.length) return state;
      blocked = [...blocked, ...added].slice(-MAX_BLOCKED);
      break;
    }
    case 'unblock': {
      const urls = new Set(action.mediaUrls);
      const held = new Set(detected.map(itemKey));
      const back = (action.items ?? []).filter(item => urls.has(item.mediaUrl) && !held.has(itemKey(item)));
      const kept = blocked.filter(url => !urls.has(url));
      if (kept.length === blocked.length && !back.length) return state;
      blocked = kept;
      // Each back before the first item detected after it: where it was.
      for (const item of back) {
        const at = detected.findIndex(other => (other.detectedAt ?? 0) > (item.detectedAt ?? 0));
        detected = at < 0 ? [...detected, item] : [...detected.slice(0, at), item, ...detected.slice(at)];
      }
      break;
    }
    case 'resave':
      if (saved.some(item => item.id === action.item.id)) return state;
      saved = [...saved.slice(0, action.at), action.item, ...saved.slice(action.at)];
      break;
    case 'dimensions': {
      if (!(action.width > 0 && action.height > 0 && Number.isFinite(action.width) && Number.isFinite(action.height))) return state;
      // A list without the media stays the same list, so nothing is stored or sent for it.
      const update = (items: LibraryItem[]) => !items.some(item => item.mediaUrl === action.mediaUrl) ? items
        : items.map(item => item.mediaUrl === action.mediaUrl ? { ...item, width: action.width, height: action.height } : item);
      detected = update(detected);
      saved = update(saved);
      break;
    }
  }
  // Archiving, restoring or taking out of the archive changes what tabs must look up there.
  const archiveChanged = action.type === 'archive' || action.type === 'restore' || action.type === 'archiveTouched' || archived !== (state.archived ?? 0);
  const archiveVersion = archiveChanged ? (state.archiveVersion ?? 0) + 1 : state.archiveVersion;
  return { ...state, revision: state.revision + 1, detected, saved, blocked, detectedEpoch,
    ...(archived || state.archived ? { archived } : {}), ...(archiveVersion !== undefined ? { archiveVersion } : {}) };
}

/** One applied action and the revision it produced. */
export interface LibraryChange {
  revision: number;
  action: LibraryAction;
}

/** A sync reply: the library, or only the changes the tab is missing; to a tab without a panel, with the saved list's index (tabIndex.ts). */
export type LibrarySync = ({ state: LibraryState } | { changes: LibraryChange[] }) & { index?: TabIndex };

/** Replay missed changes; null when some are missing, so the caller needs the full state. */
export function applyChanges(state: LibraryState, changes: LibraryChange[]): LibraryState | null {
  for (const change of changes) {
    if (change.revision <= state.revision) continue; // already applied
    if (change.revision !== state.revision + 1) return null;
    state = applyAction(state, change.action);
  }
  return state;
}

export function snapshotChanges(previous: Map<string, LibraryItem>, items: LibraryItem[]) {
  const added: LibraryItem[] = [];
  const updated: LibraryItem[] = [];
  for (const item of items) {
    const old = previous.get(itemKey(item));
    if (!old) added.push(item);
    else if (JSON.stringify(old) !== JSON.stringify(item)) updated.push(item);
  }
  return { added, updated };
}
