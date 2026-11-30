// A thumbnail and the full picture on the page it links to are one picture. The detected list
// shows them as one entry (`pairUp`, read by GalleryMediaPreview through SizesCard), and saving
// either lands on the one saved item of the page (model.ts `savedIndex.sameImage`).

import { pageKey } from '../youtube';

// Size words and measures a site puts in a file's name or folders, which its other sizes lack.
const SIZE_WORD = '(?:thumbs?|thumbnails?|small|medium|large|preview|full|orig|original|scaled|resized|\\d+x\\d+|\\d+w|\\d+px|[wh]\\d+|\\d(?:\\.\\d)?x)';
const SIZE_SUFFIX = new RegExp(`[-_.@]${SIZE_WORD}$`, 'i');
// Two-letter second-level names under a country (co.uk, com.au): the site is the label before them.
const SHORT_SECOND_LEVEL = /^(?:co|com|net|org|ac|gov|ne|or)$/;

/** The site an address is on, without its subdomains (the CDN's `i.` or `thumbs.`). */
function siteOf(host: string): string {
  const labels = host.toLowerCase().split('.');
  const keep = labels.length > 2 && SHORT_SECOND_LEVEL.test(labels[labels.length - 2]) ? 3 : 2;
  return labels.slice(-keep).join('.');
}

/**
 * What stays of an image's address in all its sizes: its site and the name of its file without
 * the extension and the size words (`IMG_2041_thumb.jpg` and `IMG_2041-1600x1200.webp` are both
 * `IMG_2041`). Undefined for a name too plain to tell one picture from another (`image`, `cover`):
 * a name stands for one picture when it holds a digit and is at least 6 characters long.
 */
export function imageKey(url: string): string | undefined {
  let parsed: URL;
  try { parsed = new URL(url); } catch { return undefined; }
  let name: string;
  try { name = decodeURIComponent(parsed.pathname.slice(parsed.pathname.lastIndexOf('/') + 1)); } catch { return undefined; }
  let stem = name.replace(/\.[a-z0-9]{2,5}$/i, '').toLowerCase();
  for (let previous = ''; previous !== stem;) [previous, stem] = [stem, stem.replace(SIZE_SUFFIX, '')];
  return stem.length >= 6 && /\d/.test(stem) ? `${siteOf(parsed.hostname)}/${stem}` : undefined;
}

export interface Pairable {
  mediaUrl: string;
  postUrl: string;
  linkUrl?: string;
  isVideo: boolean;
  source: string;
  sizeGroup?: string;
  sizeRank?: number;
  /** Detected media only: the picture its page is about (GalleryEngine `pageImages`). */
  pageImage?: boolean;
}

const isPicture = (item: Pairable) => item.source === 'gallery' && !item.isVideo;
const groupOf = (item: Pairable) => item.sizeGroup ?? item.mediaUrl;

/**
 * Each full picture a thumbnail of the list leads to, with the thumbnail: the full picture gets the
 * page it stands for (`linkUrl`, so saving it lands on the page's item) and ranks first, and all the
 * sizes of both share one `sizeGroup`, so the list shows them as one entry. A full picture is one
 * not linking anywhere, found anywhere, whose `imageKey` is the thumbnail's; or the picture the
 * linked page is about (`pageImage`). It pairs only when it is the one image found for that page,
 * and that page the only one it is found for: else the items are left as they are.
 */
export function pairUp<T extends Pairable>(items: T[]): T[] {
  const thumbnailsOf = new Map<string, T[]>(); // page (pageKey) → its thumbnails
  for (const item of items) {
    if (!isPicture(item) || !item.linkUrl || pageKey(item.linkUrl) === pageKey(item.postUrl)) continue;
    const page = pageKey(item.linkUrl);
    thumbnailsOf.set(page, [...thumbnailsOf.get(page) ?? [], item]);
  }
  if (!thumbnailsOf.size) return items;
  const pagesOfKey = new Map<string, Set<string>>(); // image key → the pages its thumbnails lead to
  for (const [page, thumbnails] of thumbnailsOf) {
    for (const key of thumbnails.map(item => imageKey(item.mediaUrl)).filter((key): key is string => !!key)) {
      pagesOfKey.set(key, new Set([...pagesOfKey.get(key) ?? [], page]));
    }
  }
  // Each full picture's page: the one its name or its own page leads to, when only one does.
  const fullsOf = new Map<string, T[]>();
  for (const item of items) {
    if (!isPicture(item) || item.linkUrl) continue;
    const key = imageKey(item.mediaUrl);
    const pages = new Set(key ? pagesOfKey.get(key) ?? [] : []);
    if (item.pageImage && thumbnailsOf.has(pageKey(item.postUrl))) pages.add(pageKey(item.postUrl));
    if (pages.size !== 1) continue;
    const [page] = pages;
    fullsOf.set(page, [...fullsOf.get(page) ?? [], item]);
  }
  const paired = new Map<string, { group: string; linkUrl?: string }>(); // a size group → what its items become
  for (const [page, fulls] of fullsOf) {
    const images = new Set(fulls.map(groupOf));
    const thumbnails = thumbnailsOf.get(page)!;
    if (images.size !== 1 || thumbnails.some(item => images.has(groupOf(item)))) continue;
    const group = `pair:${page}`;
    paired.set(groupOf(fulls[0]), { group, linkUrl: thumbnails[0].linkUrl });
    for (const thumbnail of thumbnails) paired.set(groupOf(thumbnail), { group });
  }
  if (!paired.size) return items;
  return items.map(item => {
    const pair = paired.get(groupOf(item));
    if (!pair) return item;
    // The full picture's sizes rank ahead of the thumbnail's until their files are measured.
    return pair.linkUrl ? { ...item, sizeGroup: pair.group, linkUrl: pair.linkUrl, sizeRank: (item.sizeRank ?? 0) - 1000 }
      : { ...item, sizeGroup: pair.group };
  });
}
