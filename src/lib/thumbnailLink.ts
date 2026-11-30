// The page a thumbnail links to, read from where it sits in the DOM. The thumbnail
// overlay's + (ThumbnailSaver.tsx) and the gallery scan (GalleryEngine.ts) both use it,
// so a picture saved from either lands on the same item, with the same link.

import { isMediaFileUrl, linkHref } from './GalleryEngine';
import { imgresLink, resultPage } from './googleImages';
import { pageKey } from './youtube';

// Smaller linked images are icons and avatars, not thumbnails.
const MIN_THUMBNAIL_SIZE = 60;
// How far up from a thumbnail to look for the card that holds its link.
const MAX_CARD_LEVELS = 5;
// How far up from a picture to look for the video drawn in its place.
const POSTER_LEVELS = 3;
// What links to a page: anchors, and the cards some sites link with a script and an attribute instead.
export const LINK_SELECTOR = 'a[href], area[href], [data-href], [data-permalink]';
export const HEADING_SELECTOR = 'h1, h2, h3, h4, h5, h6, [class*="title" i], [id*="title" i]';
// Narrower videos are previews in a list, not the page's own player.
const MAIN_PLAYER_MIN_WIDTH = 480;
const PLAYER_SELECTOR = 'video, [class*="player" i], [class*="play-" i], [class*="-play" i], [aria-label^="play" i]';

export type MediaElement = HTMLImageElement | HTMLVideoElement;

const withoutHash = (url: string) => url.split('#')[0];

const isThumbnailSized = (element: Element) => {
  const { width, height } = element.getBoundingClientRect();
  return width >= MIN_THUMBNAIL_SIZE && height >= MIN_THUMBNAIL_SIZE;
};
const isMediaElement = (element: Element): element is MediaElement =>
  element instanceof HTMLImageElement || element instanceof HTMLVideoElement;
export const isThumbnailElement = (element: Element): element is MediaElement => isMediaElement(element) && isThumbnailSized(element);
export const thumbnailsIn = (container: Element) => [...container.querySelectorAll('img, video')].filter(isThumbnailElement);

/**
 * Where a link leads: an anchor's href, or a scripted card's data-href / data-permalink. A link to
 * Google's /imgres page (a Google Images result's, once hovered) leads to the page it names, and
 * Google's id on links to shops (`srsltid`) is left off (googleImages.ts).
 */
function linkTarget(element: Element): string {
  if (element.hasAttribute('href')) {
    const href = linkHref(element);
    const imgres = imgresLink(href);
    return imgres ? imgres.page ?? '' : resultPage(href);
  }
  const value = element.getAttribute('data-href') ?? element.getAttribute('data-permalink') ?? '';
  try { return value ? new URL(value, location.href).href : ''; } catch { return ''; }
}

/**
 * Pages (`pageKey`) that several images of this page have linked to, over every scan
 * (GalleryEngine.scanPage): an album the lightbox's pictures all lead back to, an author's
 * page. None of those images is that page, so neither the scan nor + files one under it.
 */
export const sharedLinkPages = new Set<string>();

/** The link's URL when it leads to another page, not to a media file or back to this page. */
function pageUrl(link: Element | null | undefined): string | null {
  const href = link ? linkTarget(link) : '';
  if (!/^https?:/.test(href) || isMediaFileUrl(href)) return null;
  return withoutHash(href) === withoutHash(location.href) ? null : href;
}

/** `closest`, also across the boundaries of the (open) shadow roots an element sits in. */
export function composedClosest(element: Element, selector: string): Element | null {
  for (let node: Element | null = element; node;) {
    const found = node.closest(selector);
    if (found) return found;
    const root = node.getRootNode();
    node = root instanceof ShadowRoot ? root.host : null;
  }
  return null;
}
export const enclosingPageUrl = (element: Element) => pageUrl(composedClosest(element, LINK_SELECTOR));

/** How much of the smaller of two elements the other covers (`of`: `Math.max` for the larger), from 0 to 1. */
function coveredShare(a: Element, b: Element, of: (...areas: number[]) => number = Math.min): number {
  return rectShare(a.getBoundingClientRect(), b.getBoundingClientRect(), of);
}

type Box = Pick<DOMRect, 'left' | 'top' | 'right' | 'bottom' | 'width' | 'height'>;
function rectShare(first: Box, second: Box, of: (...areas: number[]) => number): number {
  const width = Math.min(first.right, second.right) - Math.max(first.left, second.left);
  const height = Math.min(first.bottom, second.bottom) - Math.max(first.top, second.top);
  return width > 0 && height > 0 ? width * height / of(first.width * first.height, second.width * second.height) : 0;
}

/** Whether two elements cover each other (a hover preview video sits on top of its thumbnail image). */
const overlap = (a: Element, b: Element) => coveredShare(a, b) > 0.5;

/**
 * Whether a picture and a video are drawn in one place: each covers most of the other. Instagram draws
 * a reel's cover as an image of its own under the player until it plays; the two are one video.
 */
export const samePlace = (a: Element, b: Element) => coveredShare(a, b, Math.max) > 0.5;

/** The video drawn in a picture's place (`samePlace`), looked for around the picture, `POSTER_LEVELS` up. */
export function videoDrawnWith(image: HTMLImageElement): HTMLVideoElement | undefined {
  for (let scope = image.parentElement, level = 0; scope && level < POSTER_LEVELS; scope = scope.parentElement, level++) {
    const video = [...scope.querySelectorAll('video')].find(candidate => samePlace(candidate, image));
    if (video) return video;
  }
}

/** The thumbnail's card: its largest container that holds no other thumbnail. */
export function cardOf(thumbnail: HTMLElement): HTMLElement {
  // A container with other thumbnails is the grid, not this thumbnail's card. Read from
  // the browser's live lists, which stop at the first one found (a scan asks this of
  // every picture in a grid).
  const holdsAnother = (container: Element) => ['img', 'video'].some(tag => {
    const elements = container.getElementsByTagName(tag);
    for (let index = 0; index < elements.length; index++) {
      const other = elements[index];
      if (other !== thumbnail && isThumbnailElement(other) && !overlap(other, thumbnail)) return true;
    }
    return false;
  });
  let card = thumbnail;
  for (let level = 0; level < MAX_CARD_LEVELS; level++) {
    const parent = card.parentElement;
    if (!parent || parent === document.body || holdsAnother(parent)) break;
    card = parent;
  }
  return card;
}

/**
 * The page a card links to: its only page, else the one most of its links lead to,
 * else the one its picture links to (`wrapsPicture`), else the one its title links to (a card's title and picture link to the item; its
 * author or channel link does not). Null when that still leaves it open: the page is
 * what a saved item is filed under, and picking one could file the thumbnail under
 * another item's page.
 */
export function cardLinkUrl(card: HTMLElement): string | null {
  const links = [...card.querySelectorAll(LINK_SELECTOR)].flatMap(link => {
    const url = pageUrl(link);
    return url ? [{ link, url, key: pageKey(url) }] : [];
  });
  const only = (candidates: typeof links) => new Set(candidates.map(({ key }) => key)).size === 1 ? candidates[0].url : null;
  if (!links.length) return null;
  const counts = new Map<string, number>();
  links.forEach(({ key }) => counts.set(key, (counts.get(key) ?? 0) + 1));
  const [first, second] = [...counts].sort((a, b) => b[1] - a[1]);
  if (!second || first[1] > second[1]) return links.find(({ key }) => key === first[0])!.url;
  const pictured = links.filter(({ link }) => wrapsPicture(link));
  if (pictured.length) return only(pictured);
  // A title within the card: not the card itself, nor something around it, which may be named "title" too.
  const inTitle = (link: Element) => {
    const heading = link.closest(HEADING_SELECTOR);
    return !!heading && heading !== card && card.contains(heading);
  };
  const titled = links.filter(({ link }) => !!link.querySelector(HEADING_SELECTOR) || inTitle(link));
  return titled.length ? only(titled) : null;
}

/**
 * Whether a link is drawn as a picture: it holds an image or video that is a thumbnail, or one not drawn
 * at all (a site hides its picture while the hover preview plays). A drawn icon or avatar isn't one.
 */
function wrapsPicture(link: Element): boolean {
  return [...link.querySelectorAll('img, video')].some(media => {
    const { width, height } = media.getBoundingClientRect();
    return (width === 0 && height === 0) || isThumbnailSized(media);
  });
}

/**
 * The page an element of a card leads to, as its picture does: the link it is in, else the one page the links
 * drawn as pictures inside it lead to (`wrapsPicture`). Null when that is none or several.
 */
export function pictureLinkUrl(element: Element): string | null {
  const enclosing = enclosingPageUrl(element);
  if (enclosing) return enclosing;
  const pages = new Map<string, string>();
  for (const link of element.querySelectorAll(LINK_SELECTOR)) {
    const url = wrapsPicture(link) ? pageUrl(link) : null;
    if (url) pages.set(pageKey(url), url);
  }
  return pages.size === 1 ? [...pages.values()][0] : null;
}

/**
 * The page a video that is no link leads to when it plays in place of its card's picture, and that picture links
 * to one page (`<a href><img></a>`): a site's hover preview is the video behind that link. The picture is drawn
 * under the video (`overlap`), or not drawn at all (a site hides it while its preview plays) beside a video
 * smaller than a page's own player: a large player's hidden pictures are its end screen's other videos. Else the
 * page of the linked picture the pointer last found in the video's place (`handedOverLinkUrl`). Null for anything
 * else, as for the page's own player beside a share link.
 */
export function previewLinkUrl(element: MediaElement): string | null {
  if (!(element instanceof HTMLVideoElement)) return null;
  const small = element.getBoundingClientRect().width < MAIN_PLAYER_MIN_WIDTH;
  const inItsPlace = (media: Element) => {
    const { width, height } = media.getBoundingClientRect();
    return width === 0 && height === 0 ? small : isThumbnailSized(media) && overlap(media, element);
  };
  const pages = new Map<string, string>();
  for (const link of cardOf(element).querySelectorAll(LINK_SELECTOR)) {
    const url = [...link.querySelectorAll('img, video')].some(inItsPlace) ? pageUrl(link) : null;
    if (url) pages.set(pageKey(url), url);
  }
  return pages.size === 1 ? [...pages.values()][0] : handedOverLinkUrl(element);
}

/** The linked picture the pointer last found (+), where it was drawn on the page: `handedOverLinkUrl`. */
let lastLinked: { picture: Element; url: string; box: Box; page: string; at: number } | null = null;
// A preview plays within a moment of the hover; after this long, or on another page, the picture noted says nothing.
const HANDOVER_MS = 10_000;
const pageBox = (element: Element): Box => {
  const { left, top, right, bottom, width, height } = element.getBoundingClientRect();
  return { left: left + scrollX, top: top + scrollY, right: right + scrollX, bottom: bottom + scrollY, width, height };
};

/** + found a picture linking to `url`: a video the site then plays in its place is that page's (`handedOverLinkUrl`). */
export function noteLinkedPicture(picture: Element, url: string) {
  lastLinked = { picture, url, box: pageBox(picture), page: location.href, at: performance.now() };
}

/**
 * The page of the linked picture the pointer last found, in this page and moments ago (`HANDOVER_MS`), for a video
 * now drawn where it was (`samePlace`) while the picture, still in the page, is hidden or under the video: a site's hover preview, wherever in the page the site put its player
 * (a layer of its own, a card shaped otherwise). A page's own player is far larger than a thumbnail: not in its place.
 */
function handedOverLinkUrl(video: HTMLVideoElement): string | null {
  if (!lastLinked) return null;
  const { picture, url, box, page, at } = lastLinked;
  // Still in the page (a picture taken away with its card, as a page moving on does, is no longer this place's).
  if (!picture.isConnected || page !== location.href || performance.now() - at > HANDOVER_MS) return null;
  const { width, height } = picture.getBoundingClientRect();
  const replaced = (width === 0 && height === 0) || getComputedStyle(picture).visibility === 'hidden' || overlap(picture, video);
  return replaced && rectShare(pageBox(video), box, Math.max) > 0.5 ? url : null;
}

/**
 * Whether this is the page's own video waiting to be played: a large video, or a
 * large poster image inside a player or next to a play button.
 */
export function isMainPlayer(element: MediaElement): boolean {
  if (element.getBoundingClientRect().width < MAIN_PLAYER_MIN_WIDTH) return false;
  return element instanceof HTMLVideoElement || !!element.closest(PLAYER_SELECTOR) || !!cardOf(element).querySelector(PLAYER_SELECTOR);
}

/**
 * The page a thumbnail leads to, from the DOM alone (the overlay also looks under the
 * pointer): the link it is inside, else, for an image or video, its card's
 * (cardLinkUrl). Null for anything smaller than a thumbnail, for the page's own player
 * (the links around it, share or channel, aren't its link), and when it can't be told.
 */
export function thumbnailLinkUrl(element: Element): string | null {
  if (!isThumbnailSized(element)) return null;
  const enclosing = enclosingPageUrl(element);
  if (enclosing || !isMediaElement(element)) return enclosing;
  const preview = previewLinkUrl(element);
  if (preview || isMainPlayer(element)) return preview;
  return cardLinkUrl(cardOf(element));
}
