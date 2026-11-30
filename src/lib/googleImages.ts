// Google Images (a Google search's image results): each result is a tile (`[data-lpage][data-docid]`)
// holding Google's thumbnail of a picture (encrypted-tbn*.gstatic.com, an address with no file
// extension; a 1×1 placeholder until scrolled to), the page the picture is on (`data-lpage`) and that
// page's title (the thumbnail's alt). The full-size picture is told, best first:
// 1. by the tile's link once the pointer has been over it: Google sets it to
//    /imgres?imgurl=FULL&imgrefurl=PAGE&w=…&h=…;
// 2. by the page's data: its scripts follow a result's id with its thumbnail and its full size,
//    "ID",["THUMBNAIL",h,w],["FULL",h,w];
// 3. by the preview Google opens on a click, which shows it large, beside a link to its page.
// The gallery scan (GalleryEngine.scanGoogleImages) and the thumbnail overlay's + (ThumbnailSaver)
// read it here, so a result saved from either is the same item: its full size, its page, its title.

import { pageKey } from './youtube';

const RESULT_SELECTOR = '[data-lpage][data-docid]';
// A picture shown at least this large outside the results is the preview of one (its longer side, and its area).
const PREVIEW_MIN_SIDE = 200;
const PREVIEW_MIN_AREA = 200 * 150;
// How far up from a preview's picture to look for the result's id (its panel's), and for the link to its page.
const PREVIEW_ID_LEVELS = 3;
const PREVIEW_LINK_LEVELS = 8;
// A result's id, its thumbnail and its full size in the page's data, each picture as [address, height, width].
const DATA_ENTRY = /(?:"([\w-]{6,40})",)?\["(https:\/\/encrypted-tbn\d\.gstatic\.com\/images\?[^"]+)",(\d+),(\d+)\],\["(https?:\/\/[^"]+)",(\d+),(\d+)\]/g;

export interface FullSize {
  url: string;
  width?: number;
  height?: number;
}

export interface GoogleResult {
  /** The tile's `data-docid`: Google's id of the thumbnail. */
  id: string;
  /** The page the picture is on (`resultPage`). */
  page: string;
  title?: string;
  /** Google's thumbnail, as the tile shows it or the page's data names it. */
  thumbnail?: string;
  full?: FullSize;
  /** The result's tile, and its picture. */
  tile: Element;
  img: HTMLImageElement | null;
}

/** Google's own sites, whose pages have image results (google.com, google.co.uk, google.com.au, google.de). */
export const isGoogleHost = (host = location.hostname) => /^((www|images)\.)?google\.(com?\.)?[a-z]{2,3}$/i.test(host);

/** Google's own pictures: its logos and icons, and its thumbnails of others' (gstatic.com). */
export const isGoogleOwn = (url: string) => /^https?:\/\/([\w-]+\.)*(google\.(com?\.)?[a-z]{2,3}|gstatic\.com)\//i.test(url);

const isWebUrl = (url = '') => /^https?:\/\//i.test(url);

/** A result's page without the id Google adds to shops' links for their analytics (`srsltid`). Other addresses as they are. */
export function resultPage(url: string): string {
  if (!/[?&]srsltid=/.test(url)) return url;
  try {
    const parsed = new URL(url);
    parsed.searchParams.delete('srsltid');
    return parsed.href;
  } catch { return url; }
}

/** What a link to Google's /imgres page names: the full-size picture, its size, and the page it is on. Null for other links. */
export function imgresLink(href: string): { full: FullSize; page: string | null } | null {
  if (!href.includes('/imgres?')) return null;
  let url: URL;
  try { url = new URL(href, location.href); } catch { return null; }
  if (!isGoogleHost(url.hostname) || url.pathname !== '/imgres') return null;
  const full = url.searchParams.get('imgurl') ?? '';
  if (!isWebUrl(full)) return null;
  const page = url.searchParams.get('imgrefurl') ?? '';
  const size = (name: string) => Number(url.searchParams.get(name)) || undefined;
  return { full: { url: full, width: size('w'), height: size('h') }, page: isWebUrl(page) ? resultPage(page) : null };
}

/**
 * The page a link leads to, as a result's: the page an /imgres link names, and any page without `srsltid`.
 * Empty for a link that leads nowhere.
 */
export function linkedPage(link: Element): string {
  const href = link.getAttribute('href') ?? '';
  const imgres = imgresLink(href);
  if (imgres) return imgres.page ?? '';
  try { return resultPage(new URL(href, link.baseURI).href); } catch { return ''; }
}

/** A string as a script writes it, unescaped (`\u003d`, `\x26`, `\/`). */
function unescapeScript(text: string): string {
  try { return JSON.parse(`"${text.replace(/\\x([0-9a-f]{2})/gi, '\\u00$1')}"`); } catch { return text; }
}

interface DataEntry { id?: string; thumbnail: string; full: FullSize }

// What each script of the page says, read once: a script's text doesn't change once run.
const dataOfScript = new WeakMap<HTMLScriptElement, DataEntry[]>();

/** The page's data on its results, by result id and by thumbnail address. */
function pageData(): Map<string, DataEntry> {
  const entries = new Map<string, DataEntry>();
  for (const script of document.scripts) {
    if (script.src) continue;
    let found = dataOfScript.get(script);
    if (!found) {
      const text = script.textContent ?? '';
      found = text.includes('encrypted-tbn') ? [...text.matchAll(DATA_ENTRY)].map(([, id, thumbnail, , , full, height, width]) => ({
        ...(id ? { id } : {}), thumbnail: unescapeScript(thumbnail),
        full: { url: unescapeScript(full), width: Number(width) || undefined, height: Number(height) || undefined },
      })) : [];
      dataOfScript.set(script, found);
    }
    for (const entry of found) {
      if (entry.id) entries.set(entry.id, entry);
      entries.set(entry.thumbnail, entry);
    }
  }
  return entries;
}

/** What a result tile says about its picture, with what the page's data adds. */
function resultOf(tile: Element, data: Map<string, DataEntry>): GoogleResult | null {
  const page = tile.getAttribute('data-lpage') ?? '';
  if (!isWebUrl(page)) return null;
  const id = tile.getAttribute('data-docid') ?? '';
  // Its thumbnail, not the site's icon in its caption.
  const img = tile.querySelector<HTMLImageElement>('[data-img-wrapper] img') ?? tile.querySelector('img');
  const shown = img?.currentSrc || img?.src || '';
  const known = data.get(id) ?? data.get(shown);
  const thumbnail = isWebUrl(shown) ? shown : known?.thumbnail;
  const linked = [...tile.querySelectorAll('a[href]')].map(link => imgresLink(link.getAttribute('href') ?? '')).find(Boolean);
  const title = img?.alt.replace(/\s+/g, ' ').trim();
  return {
    id, page: resultPage(page), tile, img,
    ...(title ? { title } : {}),
    ...(thumbnail ? { thumbnail } : {}),
    ...(linked ? { full: linked.full } : known ? { full: known.full } : {}),
  };
}

/** Every result on the page. */
export function googleResults(): GoogleResult[] {
  const data = pageData();
  return [...document.querySelectorAll(RESULT_SELECTOR)].flatMap(tile => resultOf(tile, data) ?? []);
}

/** Whether an image is a picture Google shows large outside its results: the preview of one, at full size once loaded. */
function isPreview(img: HTMLImageElement): boolean {
  const src = img.currentSrc || img.src;
  if (!isWebUrl(src) || isGoogleOwn(src) || img.closest(RESULT_SELECTOR)) return false;
  const { width, height } = img.getBoundingClientRect();
  return Math.max(width, height) >= PREVIEW_MIN_SIDE && width * height >= PREVIEW_MIN_AREA;
}

/** The pictures Google shows large outside its results. */
export const previewImages = () => [...document.images].filter(isPreview);

/**
 * The result a preview's picture is of: the one its panel names (Google marks the panel with the
 * result's id, `data-tbnid`, beside the picture's link), else the one result whose page a link near
 * it leads to (the picture's own, "Visit"), else the one titled as its alt. None when that leaves it open.
 */
export function previewResult(img: HTMLImageElement, results: GoogleResult[]): GoogleResult | undefined {
  for (let at = img.parentElement, level = 0; at && at !== document.body && level < PREVIEW_ID_LEVELS; at = at.parentElement, level++) {
    const named = at.querySelector('[data-tbnid]')?.getAttribute('data-tbnid');
    const result = named && results.find(({ id }) => id === named);
    if (result) return result;
    if (named) break;
  }
  const alt = img.alt.replace(/\s+/g, ' ').trim();
  const one = (found: GoogleResult[]) => new Set(found.map(({ id }) => id)).size === 1 ? found[0] : undefined;
  const pick = (found: GoogleResult[]) => one(found) ?? (alt ? one(found.filter(({ title }) => title === alt)) : undefined);
  for (let at: Element | null = img, level = 0; at && at !== document.body && level < PREVIEW_LINK_LEVELS; at = at.parentElement, level++) {
    const links = [...at.querySelectorAll('a[href]'), ...(at.matches('a[href]') ? [at] : [])].filter(link => !link.closest(RESULT_SELECTOR));
    const pages = new Set(links.map(linkedPage).filter(Boolean).map(pageKey));
    const linked = results.filter(({ page }) => pages.has(pageKey(page)));
    if (linked.length) return pick(linked);
  }
  return alt ? one(results.filter(({ title }) => title === alt)) : undefined;
}

/**
 * The result an element shows: the picture of a tile, or the preview of one (whose full size is
 * then what it shows). Null for anything else, and off Google.
 */
export function googleResultOf(element: Element): GoogleResult | null {
  if (!isGoogleHost()) return null;
  const tile = element.closest(RESULT_SELECTOR);
  if (tile) return resultOf(tile, pageData());
  if (!(element instanceof HTMLImageElement) || !isPreview(element)) return null;
  const result = previewResult(element, googleResults());
  const { naturalWidth: width, naturalHeight: height } = element;
  return result ? { ...result, full: { url: element.currentSrc || element.src, ...(width && height ? { width, height } : {}) } } : null;
}
