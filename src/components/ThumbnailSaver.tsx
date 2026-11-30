import React, { useEffect, useRef, useState } from 'react';
import { STAYS_SOLID } from '../../packages/browser-guard/src/pageHost';
import { reportRepeated } from '../../packages/browser-guard/src/guardLog';
import { useLibrary, useLibraryActions, useSavedLookup } from '../context/LibraryContext';
import { fileNumbers, hashKey, isItemNumber, pathNumbers } from '../lib/library/model';
import { largestSize, offeredSizes } from '../lib/imageSizes';
import { cardLinkUrl, cardOf, composedClosest, enclosingPageUrl, HEADING_SELECTOR, isMainPlayer, isThumbnailElement, LINK_SELECTOR, noteLinkedPicture, pictureLinkUrl, previewLinkUrl, samePlace, sharedLinkPages, thumbnailLinkUrl, thumbnailsIn, videoDrawnWith } from '../lib/thumbnailLink';
import type { MediaElement } from '../lib/thumbnailLink';
import { postUrlForElement, postUrlFromHref } from '../lib/capture/postUrl';
import type { LibraryItem } from '../lib/library/model';
import { imageKey } from '../lib/library/pairs';
import { useUiState } from '../lib/uiState';
import { boxOf } from '../lib/panelScale';
import { useTheme } from '../context/ThemeContext';
import { fromPanel } from '../mountPanel';
import { canonicalYouTubeUrl, pageKey, youTubeId, youTubeThumbnail } from '../lib/youtube';
import { googleResultOf } from '../lib/googleImages';
import type { GoogleResult } from '../lib/googleImages';
import { xVideoItem } from '../lib/xArchive';
import { isTikTokPlayer, onTikTok, stopTikTokFiles, tikTokVideoAt, wantTikTokFiles } from '../lib/tiktok';

const BUTTON_SIZE = 26;
const INSET = 6;
// A page's title is read this long after the page, or its address, last changed.
const PAGE_TITLE_DELAY_MS = 1000;
const MAX_TITLE_LENGTH = 300;
// How far above a card to look for a title that matches the linked address, and how many elements to weigh there.
const TITLE_WIDER_LEVELS = 3;
const MAX_TITLE_CANDIDATES = 300;
// The saved items' links are checked this long after the page last added or changed media (`useLinkCheck`).
const LINK_CHECK_DELAY_MS = 1000;
// …and this long after a video was shown (a hover preview, gone once the pointer leaves its card).
const PREVIEW_CHECK_MS = 200;
// A site may set a thumbnail's link with its own hover script, after this one has looked: looked for again this much later.
const RELOOK_MS = 250;

interface Media {
  mediaUrl: string;
  isVideo: boolean;
  thumbnailUrl?: string;
  width: number;
  height: number;
  /** An image the site offers in several sizes: named after the one saved, as the detected list names its sizes. */
  sizeGroup?: string;
}

interface Place {
  element: MediaElement;
  /** Viewport position of the thumbnail's left edge, inset for the buttons. */
  left: number;
  top: number;
  bottom: number;
}

/** A thumbnail that links to another page. */
interface LinkedThumbnail extends Place, Media {
  /** The link as the page has it, and as it is saved (YouTube links in one form). */
  hrefUrl: string;
  linkUrl: string;
  /** The linked page's title, where the page names it (a Google Images result's); else it is looked for when saving. */
  title?: string;
  /** A Google Images result whose full size the page hasn't told yet: Google tells it once hovered, so it is looked at again. */
  fullSizeUnknown?: boolean;
}

/** Media of an Instagram post shown in place (the open post, a feed post): it stands for the post. */
interface PostMedia extends Place {
  post: string;
  /** What the element itself shows, when that can be saved (a playing reel's stream cannot). */
  media: Media | null;
}

/**
 * A site's video as one entry: + saves `item`. An X post's (xArchive.ts `xVideoItem`); a TikTok video's
 * (tiktok.ts `tikTokVideoAt`), which × hides as `hides` and which is read again when saving (`fresh`:
 * its file may have been named since the hover).
 */
interface PostVideo extends Place {
  item: LibraryItem;
  hides?: Element;
  fresh?: () => LibraryItem;
  /** On a card's title link (`titleLinkThumbnail`): + alone, over the link. */
  onTitle?: boolean;
}

type Thumbnail = LinkedThumbnail | PostMedia | PostVideo;

const ON_INSTAGRAM = /(^|\.)instagram\.com$/.test(location.hostname);
const ON_X = /(^|\.)(x|twitter)\.com$/.test(location.hostname);
const ON_TIKTOK = onTikTok();

const withoutHash = (url: string) => url.split('#')[0];
const hostOf = (url: string) => { try { return new URL(url).hostname; } catch { return ''; } };
const isWebUrl = (url: string) => url.startsWith('http');

/**
 * Everything stacked at a point, topmost first, inside open shadow roots too: a
 * component's media and links (web components keep theirs in a shadow root, where
 * the document's own lookup sees only the component).
 */
function stackAt(x: number, y: number): Element[] {
  const stack: Element[] = [];
  const add = (elements: Element[], depth: number) => {
    for (const element of elements) {
      if (stack.includes(element)) continue;
      if (element.shadowRoot && depth < 3) add(element.shadowRoot.elementsFromPoint(x, y).filter(inner => inner !== element), depth + 1);
      stack.push(element);
    }
  };
  add(document.elementsFromPoint(x, y), 0);
  return stack;
}

/** The thumbnail at a point of the viewport, with the page it links to. */
function findThumbnail(x: number, y: number): Thumbnail | null {
  // Everything stacked at the pointer, topmost first: overlays, the media, its containers.
  const stack = stackAt(x, y);
  const element = stack.find(isThumbnailElement) ?? thumbnailInHoveredLink(stack);
  if (!element) return ON_INSTAGRAM || ON_X || ON_TIKTOK ? null : titleLinkThumbnail(stack);
  const bounds = boxOf(element);
  const place = { element, left: bounds.left + INSET, top: bounds.top + INSET, bottom: bounds.bottom - INSET };
  // A Google Images result: its full size, linked to the page it is on.
  const result = googleResultOf(element);
  if (result) return googleThumbnail(place, result);
  // On X a video's player, and the picture drawn for a video, are the video of its post: one entry, not the picture.
  const postVideo = ON_X ? xVideoItem(element) : null;
  if (postVideo) return { ...place, item: postVideo };
  // On TikTok a feed item's, a grid tile's or a video page's video, put together from the item (tiktok.ts); nothing of
  // its player is saved otherwise (it would be linked to the feed or a profile). Other pictures there are as anywhere.
  if (ON_TIKTOK) {
    const tikTok = tikTokThumbnail(place, element);
    if (tikTok || isTikTokPlayer(element)) return tikTok;
  }
  // On Instagram, media that isn't itself a link to a post belongs to the post it is shown in.
  const post = ON_INSTAGRAM && !postUrlFromHref(directLinkUrl(element, stack)) ? postUrlForElement(element) : null;
  if (post) return { ...place, post, media: postMedia(element, stack) };
  const hrefUrl = findLinkUrl(element, stack);
  if (!hrefUrl) return null;
  // A hover preview the site then plays in this picture's place is this page's (thumbnailLink.ts handedOverLinkUrl).
  if (element instanceof HTMLImageElement && hrefUrl !== location.href) noteLinkedPicture(element, hrefUrl);
  // Every thumbnail of a YouTube video is the same item, however the page sized or linked it.
  const videoId = youTubeId(hrefUrl);
  const found = videoId ? { mediaUrl: youTubeThumbnail(videoId), isVideo: false, width: 0, height: 0 } : thumbnailMedia(element);
  const media = found && !videoId ? withCardPreview(element, found) : found;
  return media && { ...place, ...media, hrefUrl, linkUrl: canonicalYouTubeUrl(hrefUrl) };
}

/**
 * What + saves for a Google Images result (googleImages.ts): its full size where the page tells it,
 * with Google's thumbnail as its smaller size, else the thumbnail; linked to its page, under its title.
 */
function googleThumbnail(place: Place, { page, title, thumbnail, full, img }: GoogleResult): LinkedThumbnail | null {
  const media: Media | null = full
    ? { mediaUrl: full.url, isVideo: false, width: full.width ?? 0, height: full.height ?? 0,
      ...(thumbnail && thumbnail !== full.url ? { thumbnailUrl: thumbnail, sizeGroup: full.url } : {}) }
    : thumbnail ? { mediaUrl: thumbnail, isVideo: false, width: img?.naturalWidth ?? 0, height: img?.naturalHeight ?? 0 } : null;
  return media && { ...place, ...media, hrefUrl: page, linkUrl: page, ...(title ? { title } : {}), ...(full ? {} : { fullSizeUnknown: true }) };
}

// The detected videos of this tab (its detected list's), where a card's title + looks for the card's preview (`titleLinkThumbnail`).
let detectedVideos: LibraryItem[] = [];
// How far up from a title link to look for its card's one picture.
const TITLE_CARD_LEVELS = 5;
// The most text a card has (its title, uploader and counts): more is an article or a post, its links no card's title.
const MAX_CARD_TEXT = 400;

/**
 * + on a card's title link (the owner: "add a + for the title link on the card, and get it from there, look for the webm
 * as a secondary url"): a text link to a page, in a card with one picture, that no link outside the card leads to (an
 * author's or a tag's page is many cards'). It saves the title's page with the card's picture, and, as the video, the
 * card's preview: the one playing in the card, else the one detected video whose file name carries a number the card
 * names (its picture's address, its id and data-*: `numbersOf`), the picture as its poster.
 */
function titleLinkThumbnail(stack: Element[]): PostVideo | null {
  const link = stack.map(element => composedClosest(element, 'a[href]')).find(Boolean);
  if (!link || link.querySelector('img, video, picture, svg')) return null;
  const linkUrl = enclosingPageUrl(link);
  if (!linkUrl) return null;
  const held = cardWithPicture(link);
  // A card: its picture links to a page (an article's lead image, a post's avatar in a body of text, don't make one),
  // and it says little (a title, a few counts), where an article or a post says much.
  if (!held || !enclosingPageUrl(held.picture) || (held.card.textContent ?? '').length > MAX_CARD_TEXT) return null;
  const { card, picture } = held;
  const page = pageKey(linkUrl);
  if ([...document.querySelectorAll('a[href]')].some(other => !card.contains(other) && enclosingPageUrl(other) && pageKey(enclosingPageUrl(other)!) === page)) return null;
  const build = (): LibraryItem => {
    const poster = picture.currentSrc || picture.src;
    const video = cardPreview(card, picture);
    const title = cleanText(link.textContent) || cleanText(link.getAttribute('title'));
    // The link chosen is the title's: the card's picture leading elsewhere doesn't switch it later (`useLinkCheck`).
    const pictureLink = enclosingPageUrl(picture);
    const declined = pictureLink && pageKey(pictureLink) !== page ? { linkDeclined: pictureLink } : {};
    const fields = { linkUrl, postUrl: location.href, source: 'gallery' as const, username: null, ...(title ? { title } : {}), ...declined };
    return video ? { ...fields, mediaUrl: video, isVideo: true, thumbnailUrl: poster } : { ...fields, mediaUrl: poster, isVideo: false };
  };
  // + over the link's start, inside it: the pointer going to it never leaves the link (and with it, +). No ×.
  const bounds = boxOf(link);
  const top = bounds.top + (bounds.height - BUTTON_SIZE) / 2;
  const place = { element: picture, left: bounds.left, top, bottom: top + BUTTON_SIZE };
  return { ...place, item: build(), hides: card, fresh: build, onTitle: true };
}

/** A card's pictures: drawn as thumbnails, or hidden while the card's preview plays (a video in it). */
function cardPicturesIn(container: Element): HTMLImageElement[] {
  const playing = !!container.querySelector('video');
  return [...new Set([...container.querySelectorAll('img')].filter(img => {
    const { width, height } = img.getBoundingClientRect();
    return isWebUrl(img.currentSrc || img.src) && ((width === 0 && height === 0 && playing) || isThumbnailElement(img));
  }))];
}

/**
 * The card around `start` (its title link, its picture, its preview video) and the card's one picture: the nearest
 * of `TITLE_CARD_LEVELS` ancestors holding a picture, when it holds no other (a grid holds several). Null where there is none.
 */
function cardWithPicture(start: Element): { card: Element; picture: HTMLImageElement } | null {
  let scope: Element | null = start.parentElement;
  for (let level = 0; scope && scope !== document.body && level < TITLE_CARD_LEVELS; level++, scope = scope.parentElement) {
    const pictures = cardPicturesIn(scope);
    if (pictures.length > 1) return null;
    if (pictures.length === 1) return { card: scope, picture: pictures[0] };
  }
  return null;
}

/**
 * A card's preview video: the one playing in it, else the one detected video of this site whose file name carries a
 * number the card names (its pictures' paths, its id and data-*: `numbersOf`), as `…/54356778/8_240.jpg` and
 * `…/54356778-preview.webm` do. The site draws its preview only while the card is hovered.
 */
function cardPreview(card: Element, picture: HTMLImageElement): string | undefined {
  // Playing in the picture's place (over it, or with it hidden): not another video the card happens to hold.
  const { width, height } = picture.getBoundingClientRect();
  const inPlace = (video: HTMLVideoElement) => (width === 0 && height === 0) || samePlace(video, picture);
  const playing = [...card.querySelectorAll('video')].filter(inPlace).map(video => video.currentSrc || video.src).find(isWebUrl);
  if (playing) return playing;
  if (!detectedVideos.length) return undefined;
  const numbers = new Set([card, ...card.querySelectorAll('*')].flatMap(numbersOf));
  if (!numbers.size) return undefined;
  const named = [...new Set(detectedVideos.filter(video => fileNumbers(video.mediaUrl).some(number => numbers.has(number))).map(video => video.mediaUrl))];
  return named.length === 1 ? named[0] : undefined;
}

/**
 * A card's picture and its preview video are one card: a video gets the card's picture as its poster, and a picture
 * whose card has a preview (playing, or detected: `cardPreview`) is saved as that video with itself as the poster.
 * Elsewhere media is as found (an image with no video in its card stays a picture).
 */
function withCardPreview(element: MediaElement, media: Media): Media {
  const held = cardWithPicture(element);
  if (!held) return media;
  if (element instanceof HTMLVideoElement) {
    // The poster is the picture of its card the video plays for: one linking to the video's page, or drawn in its
    // place; not a picture the card happens to hold beside it (an article's photo, a hidden logo or beacon).
    const { picture } = held;
    const videoPage = enclosingPageUrl(element);
    const picturePage = enclosingPageUrl(picture);
    const forIt = videoPage && picturePage ? pageKey(videoPage) === pageKey(picturePage) : samePlace(element, picture);
    return media.isVideo && !media.thumbnailUrl && forIt ? { ...media, thumbnailUrl: picture.currentSrc || picture.src } : media;
  }
  const video = held.picture === element ? cardPreview(held.card, held.picture) : undefined;
  return video ? { mediaUrl: video, isVideo: true, thumbnailUrl: media.mediaUrl, width: 0, height: 0 } : media;
}

/** A TikTok video's card, asking for TikTok's answers (its file) while the hovered video has none. */
function tikTokThumbnail(place: Place, element: MediaElement): PostVideo | null {
  const found = tikTokVideoAt(element);
  if (!found) return null;
  if (!found.hasFile) wantTikTokFiles(found.id);
  return { ...place, item: found.item, hides: found.hides, fresh: () => tikTokVideoAt(element)?.item ?? found.item };
}

/** Media that ignores the pointer (pointer-events: none) isn't in the stack; find it through the hovered link. */
function thumbnailInHoveredLink(stack: Element[]): MediaElement | undefined {
  for (const element of stack) {
    const anchor = composedClosest(element, LINK_SELECTOR);
    const thumbnail = anchor && thumbnailsIn(anchor)[0];
    if (thumbnail) return thumbnail;
  }
}

/**
 * The page a thumbnail links to, from where it sits in the DOM:
 * 1. the link it is inside;
 * 2. a link stacked over it (a card-wide overlay link);
 * 3. for a video, the page its card's picture links to (previewLinkUrl: a site's hover preview);
 * 4. this page, for the page's own video player;
 * 5. the page its card links to (cardLinkUrl).
 * The gallery scan, with no pointer, takes 1, 3 and 5 (thumbnailLinkUrl).
 */
function findLinkUrl(thumbnail: MediaElement, stack: Element[]): string | null {
  const direct = directLinkUrl(thumbnail, stack);
  if (direct) return direct;
  // A hover preview video plays the page its card's picture links to.
  const preview = previewLinkUrl(thumbnail);
  if (preview) return preview;
  // The page's own player links nowhere: the links around it (share, channel) aren't its link.
  if (isMainPlayer(thumbnail)) return location.href;
  return cardLinkUrl(cardOf(thumbnail));
}

/** The link a thumbnail is inside, or one stacked over it. */
function directLinkUrl(thumbnail: MediaElement, stack: Element[]): string | null {
  const enclosing = enclosingPageUrl(thumbnail);
  if (enclosing) return enclosing;
  for (const element of stack) {
    const stacked = enclosingPageUrl(element);
    if (stacked) return stacked;
  }
  return null;
}

const cleanText = (text: string | null | undefined) => text?.replace(/\s+/g, ' ').trim().slice(0, MAX_TITLE_LENGTH) ?? '';

/**
 * The title shown for a thumbnail (usually that of the page it links to). The
 * candidates, from the most to the least explicit source:
 * 1. the `title` attribute of a link to the same page;
 * 2. the card's headings and title elements;
 * 3. the texts of links to the same page, longest first (the thumbnail's own link may only hold a duration);
 * 4. the media's own label.
 */
function findTitle(thumbnail: HTMLElement, linkUrl: string): string {
  const card = cardOf(thumbnail);
  const links = [...card.querySelectorAll<HTMLAnchorElement>('a[href]'), thumbnail.closest<HTMLAnchorElement>('a[href]')]
    .filter((anchor): anchor is HTMLAnchorElement => !!anchor && samePage(anchor.href, linkUrl));
  const linkTexts = links.map(anchor => cleanText(anchor.textContent)).sort((a, b) => b.length - a.length);
  const candidates = [
    ...links.map(anchor => anchor.title),
    ...[...card.querySelectorAll(HEADING_SELECTOR)].map(element => element.textContent),
    ...linkTexts,
    thumbnail instanceof HTMLImageElement ? thumbnail.alt : '',
    thumbnail.title,
    ...links.map(anchor => anchor.getAttribute('aria-label')),
    samePage(linkUrl, location.href) ? document.title : '', // the page's own player
  ].map(cleanText).filter(Boolean);
  // A page's address usually spells out its title (".../working-out" for "Working Out"),
  // so the candidate sharing the most words with it wins; ties go to the more explicit source.
  const slugWords = wordsOf(decodedPath(linkUrl));
  const score = (candidate: string) => [...wordsOf(candidate)].filter(word => slugWords.has(word)).length;
  const best = (texts: string[]) => texts.reduce((top, text) => score(text) > score(top) ? text : top, texts[0] ?? '');
  const inCard = best(candidates);
  if (!slugWords.size || score(inCard) > 0) return inCard;

  // The address has words but nothing in the card matches them: the title sits
  // outside the card. Look around it for text that clearly matches the address.
  const enough = Math.max(Math.min(2, slugWords.size), Math.ceil(slugWords.size / 2));
  let scope = card.parentElement;
  for (let level = 0; scope && scope !== document.body && level < TITLE_WIDER_LEVELS; level++, scope = scope.parentElement) {
    const nearby = best([...scope.querySelectorAll<HTMLElement>(`a[href], [title], ${HEADING_SELECTOR}`)].slice(0, MAX_TITLE_CANDIDATES)
      .flatMap(element => [element.title, element.textContent]).map(cleanText).filter(Boolean));
    if (score(nearby) >= enough) return nearby;
  }
  return inCard;
}

/** The words of a text, lowercased: letters and digits split at anything else. */
const wordsOf = (text: string) => new Set(text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(word => word.length > 1));

function decodedPath(url: string): string {
  const { pathname, search } = new URL(url);
  try { return decodeURIComponent(pathname + search); } catch { return pathname + search; }
}

/**
 * A title read off the address itself (".../working-out-at-home" → "Working out at home"),
 * for when the page shows none. Empty unless a path segment has at least two words.
 */
function slugTitle(url: string): string {
  const segments = decodedPath(withoutHash(url)).split(/[/?&=]/).map(segment => segment.replace(/\.[a-z0-9]{2,5}$/i, ''));
  const words = segments.map(segment => segment.split(/[-_+.\s]+/).filter(word => /\p{L}{2}/u.test(word)))
    .reduce((longest, current) => current.length > longest.length ? current : longest, []);
  if (words.length < 2) return '';
  const text = words.join(' ');
  return text[0].toUpperCase() + text.slice(1);
}

const samePage = (a: string, b: string) => pageKey(a) === pageKey(b);

/**
 * The title a page gives itself: the one it shares itself with (og:title), else
 * its tab title. A page that moved to another address without loading (YouTube)
 * still carries the shared title of the address it was loaded at, so there only
 * the tab title counts.
 */
function pageTitle(): string {
  const loadedAt = performance.getEntriesByType('navigation')[0]?.name ?? location.href;
  const shared = samePage(loadedAt, location.href) ? document.querySelector('meta[property="og:title"]')?.getAttribute('content') : '';
  return cleanText(shared || document.title.replace(/ - YouTube$/, ''));
}

/**
 * What to save for a thumbnail element: its image in the largest size the site offers
 * (as the detected list shows it), or for a video preview the video with its poster.
 */
function thumbnailMedia(element: MediaElement): Media | null {
  if (element instanceof HTMLImageElement) {
    const shown = element.currentSrc || element.src;
    const mediaUrl = largestSize(element)?.url ?? shown;
    const measured = mediaUrl === shown ? { width: element.naturalWidth, height: element.naturalHeight } : { width: 0, height: 0 };
    // One size of several: ✓ only when that size is the one saved (model.ts isSameSize), as in the panel's n sizes.
    const oneOfSizes = offeredSizes(element).length > 1 ? { sizeGroup: mediaUrl } : {};
    return isWebUrl(mediaUrl) ? { mediaUrl, isVideo: false, ...measured, ...oneOfSizes } : null;
  }
  // Streamed previews have a blob: source that can't be saved; their poster still can.
  const videoUrl = element.currentSrc || element.src;
  if (isWebUrl(videoUrl)) {
    return { mediaUrl: videoUrl, isVideo: true, width: element.videoWidth, height: element.videoHeight,
      ...(isWebUrl(element.poster) ? { thumbnailUrl: element.poster } : {}) };
  }
  return isWebUrl(element.poster) ? { mediaUrl: element.poster, isVideo: false, width: 0, height: 0 } : null;
}

/**
 * What an element of an Instagram post shows. A video and its cover are two elements there, the cover
 * an image of its own drawn in the player's place until it plays: under the pointer, either is the
 * video with the cover as its poster, once the video has a file (a stream has none: the cover alone).
 * `stack`: what is under the pointer, where a player's cover is.
 */
function postMedia(element: MediaElement, stack: Element[]): Media | null {
  const [video, cover] = element instanceof HTMLVideoElement
    ? [element, stack.find((under): under is HTMLImageElement => under instanceof HTMLImageElement && samePlace(under, element))]
    : [videoDrawnWith(element), element];
  const played = video ? thumbnailMedia(video) : null;
  if (!played?.isVideo) return thumbnailMedia(element);
  const poster = cover ? cover.currentSrc || cover.src : '';
  return { ...played, ...(!played.thumbnailUrl && isWebUrl(poster) ? { thumbnailUrl: poster } : {}) };
}

/**
 * While enabled, a saved item that links to this page takes the title the page
 * gives itself, in place of one read from a card or off its address. That is the
 * only thing looked up from the pages visited: a link is never guessed for a saved
 * item, and direct URLs only come from the yt-dlp buttons.
 */
function usePageTitle(enabled: boolean) {
  // The saved item that links to this page, until its title is that page's own.
  const { untitledFor, dispatch } = useLibrary();

  useEffect(() => {
    if (!enabled) return;
    let pending: number | undefined;
    const takeTitle = () => {
      pending = undefined;
      const id = untitledFor(location.href);
      const title = pageTitle();
      if (id && title && !document.hidden) void dispatch({ type: 'update', id, fields: { title, titleFromPage: true } });
    };
    // A page that moves to another address without loading (YouTube) changes its title when it does.
    const schedule = () => { pending ??= window.setTimeout(takeTitle, PAGE_TITLE_DELAY_MS); };
    const observer = new MutationObserver(schedule);
    observer.observe(document.head, { childList: true, subtree: true, characterData: true });
    document.addEventListener('visibilitychange', schedule);
    schedule();
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', schedule);
      clearTimeout(pending);
    };
  }, [enabled, untitledFor, dispatch]);
}

/**
 * While enabled (the gallery's option "Check saved items' links"), a thumbnail on this page showing a saved
 * picture tells its saved item, archived or not, the page it links to (model.ts `link`): an item without a
 * link takes it (what builds before 4.56 saved: the page found on, not the one linked to), one with another
 * is offered it on its card, to switch or not. Only a link one picture of the page leads to (as the scan's
 * `sharedLinkPages`), and only once a tab for each item and page. It looks up the saved list's index the tab
 * holds anyway, and sends nothing for what isn't saved: no request, no element, nothing in the page.
 */
function useLinkCheck(enabled: boolean) {
  const { dispatch } = useLibraryActions();
  const savedItem = useSavedLookup();
  const { previewsOn } = useLibrary();
  // Item and page (`pageKey`) told already, kept as the saved list changes.
  const sent = useRef(new Set<string>());

  useEffect(() => {
    if (!enabled || ON_INSTAGRAM || ON_TIKTOK) return;
    // What each thumbnail showed and linked to when last looked at: unchanged, it isn't looked up again.
    const looked = new WeakMap<Element, string>();
    // A linked page (`pageKey`) → the pictures linking to it (`imageKey`: one picture's sizes are one).
    const picturesOf = new Map<string, Set<string>>();
    const videosOf = new Map<string, Set<string>>();
    let pending: number | undefined;
    // The previews (id and page) told their card's link already, or offered it: not read for again in this tab.
    const toldPreviews = new Set<string>();
    const check = (settled = true) => {
      pending = undefined;
      if (document.hidden) return;
      const found: Array<{ linkUrl: string; urls: string[]; isVideo: boolean }> = [];
      for (const element of thumbnailsIn(document.body)) {
        const linkUrl = thumbnailLinkUrl(element);
        const media = linkUrl ? thumbnailMedia(element) : null;
        const shown = element instanceof HTMLImageElement ? element.currentSrc || element.src : '';
        const seen = media ? `${media.mediaUrl} ${shown} ${linkUrl}` : '';
        if (looked.get(element) === seen) continue;
        looked.set(element, seen);
        if (!media || !linkUrl) continue;
        const page = pageKey(linkUrl);
        // A video plays its page's picture (a hover preview, in the picture's link or a link of its own to the same page):
        // counted apart, as the scan does (GalleryEngine `several`). A page several pictures, or videos, link to is none of theirs.
        const counted = element instanceof HTMLVideoElement ? videosOf : picturesOf;
        counted.set(page, (counted.get(page) ?? new Set<string>()).add(imageKey(media.mediaUrl) ?? media.mediaUrl));
        const urls = [...new Set([media.mediaUrl, shown, media.thumbnailUrl ?? ''])].filter(isWebUrl);
        found.push({ linkUrl: canonicalYouTubeUrl(linkUrl), urls, isVideo: media.isVideo });
      }
      for (const { linkUrl, urls, isVideo } of found) {
        const page = pageKey(linkUrl);
        if (sharedLinkPages.has(page) || (picturesOf.get(page)?.size ?? 0) > 1 || (videosOf.get(page)?.size ?? 0) > 1) continue;
        const held = urls.map(mediaUrl => savedItem({ mediaUrl, postUrl: location.href, source: 'gallery', isVideo, username: null }))
          .find(item => item?.id);
        const told = held && `${held.id} ${page}`;
        if (!held || !told || sent.current.has(told)) continue;
        sent.current.add(told);
        void dispatch({ type: 'link', id: held.id!, linkUrl });
      }
      // Saved previews of this page linked to it, whose preview needn't be shown: their card names their file's number.
      // The page read whole for them only once it is still (not on a preview shown), and only for those not told yet.
      const untold = settled ? previewsOn(location.href).filter(({ id }) => !toldPreviews.has(`${id} ${pageKey(location.href)}`)) : [];
      for (const { id, linkUrl } of previewCards(untold)) {
        const page = pageKey(linkUrl);
        const told = `${id} ${page}`;
        if (sharedLinkPages.has(page) || (picturesOf.get(page)?.size ?? 0) > 1 || sent.current.has(told)) continue;
        sent.current.add(told);
        toldPreviews.add(`${id} ${pageKey(location.href)}`);
        void dispatch({ type: 'link', id, linkUrl: canonicalYouTubeUrl(linkUrl) });
      }
    };
    const schedule = () => {
      clearTimeout(pending);
      pending = window.setTimeout(() => check(), LINK_CHECK_DELAY_MS);
    };
    // A hover preview is shown only while the pointer is on its card, and taken away (a page change that would put
    // the check off again) as it leaves: a video shown is looked at soon, whatever changes after.
    let previewPending: number | undefined;
    const hidden = (style: string | null) => /display\s*:\s*none/i.test(style ?? '');
    // A layer the site shows or hides (one preview element moved from card to card): not a style animating.
    const shownOrHidden = (record: MutationRecord) => hidden(record.oldValue) !== hidden((record.target as Element).getAttribute('style'));
    const showsVideo = (node: Node) => node instanceof Element && (node.localName === 'video' || node.getElementsByTagName('video').length > 0);
    const changed = (records: MutationRecord[]) => {
      const video = records.some(record => record.type === 'childList' ? [...record.addedNodes].some(showsVideo)
        : record.attributeName === 'style' ? shownOrHidden(record) && showsVideo(record.target) : showsVideo(record.target));
      if (video) previewPending ??= window.setTimeout(() => { previewPending = undefined; check(false); }, PREVIEW_CHECK_MS);
      // A shown or hidden layer (`style`) is looked at for a video only; anything else changed waits for the page to settle.
      if (records.some(record => record.attributeName !== 'style')) schedule();
    };
    const observer = new MutationObserver(changed);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'srcset', 'href', 'style'], attributeOldValue: true });
    document.addEventListener('visibilitychange', schedule);
    schedule();
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', schedule);
      clearTimeout(pending);
      clearTimeout(previewPending);
    };
  }, [enabled, savedItem, previewsOn, dispatch]);
}

// Where a card names its item's number: its own short attributes (an id, data-*: not a page's data in JSON), and its
// picture's address, the folders' too (`pathNumbers`: not its query; dates and times are no item's number).
const NUMBERS_IN = /\d{6,}/g;
const MAX_NUMBERED_VALUE = 100;
const numbersOf = (element: Element): string[] => {
  const named = [...element.attributes].filter(({ name, value }) => (name === 'id' || name.startsWith('data-')) && value.length <= MAX_NUMBERED_VALUE)
    .flatMap(({ value }) => (value.match(NUMBERS_IN) ?? []).filter(isItemNumber));
  return element instanceof HTMLImageElement && isWebUrl(element.src) ? [...named, ...pathNumbers(element.src)] : named;
};

/**
 * The page of each saved preview (`previews`: its id, the hashes of the numbers in its file's name) whose number a
 * card of this page names (`numbersOf`) and leads to as its picture does (`pictureLinkUrl`): one page for all the
 * elements naming it, else none. Read only while some preview of the page is saved linked to it; nothing is sent
 * for a number no preview has (only hashes are compared).
 */
function previewCards(previews: { id: string; numbers: string[] }[]): { id: string; linkUrl: string }[] {
  if (!previews.length) return [];
  const wanted = new Set(previews.flatMap(({ numbers }) => numbers));
  const pagesOf = new Map<string, Map<string, string>>();
  for (const element of document.body.querySelectorAll('*')) {
    for (const number of numbersOf(element)) {
      const hash = hashKey(number);
      if (!wanted.has(hash)) continue;
      const linkUrl = pictureLinkUrl(element);
      const pages = pagesOf.get(hash) ?? new Map<string, string>();
      pagesOf.set(hash, pages);
      // An element naming it that leads nowhere (a stats box) says nothing; one leading elsewhere makes it open.
      if (linkUrl) pages.set(pageKey(linkUrl), linkUrl);
    }
  }
  return previews.flatMap(({ id, numbers }) => {
    const pages = new Map(numbers.flatMap(number => [...pagesOf.get(number) ?? []]));
    return pages.size === 1 ? [{ id, linkUrl: [...pages.values()][0] }] : [];
  });
}

/**
 * Buttons over the left corners of the hovered thumbnail. + (top) saves the
 * thumbnail, the page it links to, and the page it was found on; × (bottom)
 * hides the thumbnail's card from the page until it is reloaded.
 */
export function ThumbnailSaver() {
  const { ready, dispatch } = useLibraryActions();
  const { state, savedOfPost } = useLibrary();
  // Of this site only: the detected list is every tab's.
  detectedVideos = state.detected.filter(item => item.isVideo && hostOf(item.postUrl) === location.hostname);
  const { colors } = useTheme();
  const savedItem = useSavedLookup();
  const [thumbnail, setThumbnail] = useState<Thumbnail | null>(null);
  const [pageTitles] = useUiState('galleryPageTitles');
  usePageTitle(pageTitles);
  const [linkCheck] = useUiState('galleryLinkCheck');
  useLinkCheck(linkCheck);
  // TikTok's answers are read only while the overlay is here: turned off, or the tab resting, the page's own fetch is back.
  useEffect(() => ON_TIKTOK ? stopTikTokFiles : undefined, []);

  useEffect(() => {
    let frame = 0;
    let pointer = { x: 0, y: 0 };
    const hovered = (event: MouseEvent) => {
      // Only the user's own pointer counts: a page can make up events. Over the
      // buttons, or the panel, the thumbnail stays as it is.
      if (!event.isTrusted) return void reportRepeated('thumbnail:made-up', { kind: 'ignored', code: { file: 'src/components/ThumbnailSaver.tsx', name: 'hovered' },
        message: 'The page made up a mouse hover: ignored, no + or × shown for it' });
      if (fromPanel(event)) return;
      // Mouseover fires for every element the pointer crosses and the lookup reads
      // layout, so it runs once per frame, for where the pointer ended up.
      pointer = { x: event.clientX, y: event.clientY };
      // A site may hide a linked picture the moment it is hovered and play its preview there, before the frame below.
      const target = event.target;
      const linked = target instanceof HTMLImageElement && isThumbnailElement(target) && enclosingPageUrl(target);
      if (linked) noteLinkedPicture(target, linked);
      frame ||= requestAnimationFrame(() => {
        frame = 0;
        look();
        // Over a picture with no link found (yet), or a Google result's full size: the site's own hover script may add it, so look again in a moment.
        clearTimeout(relook);
        if (!settled) relook = window.setTimeout(look, RELOOK_MS);
      });
    };
    let relook = 0;
    let settled = false;
    const look = () => {
      const found = findThumbnail(pointer.x, pointer.y);
      settled = !!found && !('fullSizeUnknown' in found && found.fullSizeUnknown);
      const media = (thumbnail: Thumbnail) => 'item' in thumbnail ? `${thumbnail.item.linkUrl} ${thumbnail.item.mediaUrl}` : 'mediaUrl' in thumbnail ? thumbnail.mediaUrl : '';
      // Still over the same thumbnail, where it was, showing the same: no re-render.
      setThumbnail(shown => shown && found && shown.element === found.element && media(shown) === media(found)
        && shown.left === found.left && shown.top === found.top && shown.bottom === found.bottom ? shown : found);
    };
    const hide = () => setThumbnail(null);
    document.addEventListener('mouseover', hovered, true);
    window.addEventListener('scroll', hide, true);
    window.addEventListener('resize', hide);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(relook);
      document.removeEventListener('mouseover', hovered, true);
      window.removeEventListener('scroll', hide, true);
      window.removeEventListener('resize', hide);
    };
  }, []);

  if (!thumbnail) return null;
  const { element, left, top, bottom } = thumbnail;
  const mediaFields = ({ mediaUrl, isVideo, thumbnailUrl, width, height, sizeGroup }: Media) =>
    ({ mediaUrl, isVideo, ...(thumbnailUrl ? { thumbnailUrl } : {}), ...(width && height ? { width, height } : {}), ...(sizeGroup ? { sizeGroup } : {}) });
  // The Instagram post the thumbnail shows or leads to. It is saved as that post's, so its details and media find it later.
  const post = 'post' in thumbnail ? thumbnail.post : 'item' in thumbnail ? null : postUrlFromHref(thumbnail.hrefUrl);
  // An Instagram post's captured media: its video with its sound, every slide.
  const captured = 'post' in thumbnail ? state.detected.filter(item => item.source === 'instagram' && item.postUrl === thumbnail.post) : [];
  /** What + saves. The title is only looked up when saving (`titled`), not on every hover. */
  // An X video's poster saved standing for it before its file was known (xVideoItem): the same picture, linked to the post.
  // Saving the video takes its place, so the video stays one saved item.
  const video = 'item' in thumbnail && thumbnail.item.isVideo && thumbnail.item.thumbnailUrl ? thumbnail.item : null;
  const standIn = video && savedItem({ ...video, mediaUrl: video.thumbnailUrl!, isVideo: false, linkUrl: video.postUrl, pageVideo: true });
  const itemsToSave = (titled: boolean): LibraryItem[] => {
    if ('item' in thumbnail) return [titled && thumbnail.fresh ? thumbnail.fresh() : thumbnail.item];
    if ('post' in thumbnail) {
      // Nothing captured yet (the panel is closed): what the element itself shows.
      if (captured.length || !thumbnail.media) return captured;
      return [{ ...mediaFields(thumbnail.media), postUrl: thumbnail.post, linkUrl: thumbnail.post, source: 'instagram', username: null }];
    }
    const { hrefUrl, linkUrl } = thumbnail;
    // A page several pictures here link to (a lightbox's way back to its album) is none of theirs: saved as itself.
    if (!post && sharedLinkPages.has(pageKey(linkUrl))) return [{ ...mediaFields(thumbnail), postUrl: location.href, source: 'gallery', username: null,
      ...(thumbnail.title ? { title: thumbnail.title } : {}) }];
    const title = titled && !post ? thumbnail.title || findTitle(element, hrefUrl) || slugTitle(hrefUrl) : '';
    return [{ ...mediaFields(thumbnail), linkUrl, postUrl: post ?? location.href, source: post ? 'instagram' : 'gallery', username: null, ...(title ? { title } : {}) }];
  };
  const items = itemsToSave(false);
  // What is saved of it already: any media of the Instagram post (its URLs change, the
  // post stays), else the item the thumbnail's page is saved as.
  const held = post ? savedOfPost(post)
    : items.map(savedItem).filter((item): item is LibraryItem => !!item);
  if (!items.length && !held.length) return null; // a playing reel with nothing captured yet: open the panel to capture it
  const saved = held.length > 0;
  const toggleSaved = async () => {
    if (!saved) {
      if (await dispatch({ type: 'save', items: itemsToSave(true) }) && standIn?.id) await dispatch({ type: 'unsave', id: standIn.id });
      return;
    }
    for (const item of held) await dispatch({ type: 'unsave', id: item.id! });
  };

  const hideCard = () => {
    const card = 'hides' in thumbnail && thumbnail.hides ? thumbnail.hides : cardOf(element);
    // A hidden video would go on playing, heard and unseen.
    [card, ...card.querySelectorAll('video')].forEach(video => video instanceof HTMLVideoElement && video.pause());
    (card as HTMLElement).style.setProperty('display', 'none', 'important');
    setThumbnail(null);
  };

  // Small tiles in the panel's look; the save tile is inked while the item is saved.
  const button: React.CSSProperties = { position: 'fixed', left, pointerEvents: 'auto', width: BUTTON_SIZE, height: BUTTON_SIZE,
    background: colors.panelBg, color: colors.textPrimary, fontSize: 16, lineHeight: 1, display: 'grid', placeItems: 'center', cursor: 'pointer' };
  // On a card's title (titleLinkThumbnail): told apart from the picture's +, a wider tile naming what it takes, dashed.
  const onTitle = 'onTitle' in thumbnail && !!thumbnail.onTitle;
  const titleButton: React.CSSProperties = { width: 'auto', padding: '0 6px', fontSize: 12, gap: 2, gridAutoFlow: 'column', borderStyle: 'dashed' };
  const saveLabel = saved ? 'Remove from Saved'
    : onTitle ? (items[0]?.isVideo ? 'Save this title with its video' : 'Save this title with its thumbnail')
    : 'item' in thumbnail ? 'Save this video' : 'post' in thumbnail ? 'Save this post\'s media'
    : items[0]?.linkUrl ? (items[0].isVideo ? 'Save video and its link' : 'Save thumbnail and its link') : 'Save this picture';
  const hideLabel = 'Hide from this page until reload';
  // Holding Ctrl to click through to the page leaves these two as they are: they sit on the page's own thumbnails.
  const solid = { [STAYS_SOLID]: '' };
  return <div>
    <button {...solid} className="box pixel-text" style={{ ...button, top, ...onTitle ? titleButton : {}, ...saved ? { background: colors.hoverBg, color: colors.hoverFg } : {} }}
      disabled={!ready} onClick={() => void toggleSaved()} title={saveLabel} aria-label={saveLabel}>{saved ? '✓' : '+'}{onTitle ? ' link' : ''}</button>
    {onTitle ? null
      : <button {...solid} className="box pixel-text" style={{ ...button, top: bottom - BUTTON_SIZE }} onClick={hideCard} title={hideLabel} aria-label={hideLabel}>×</button>}
  </div>;
}
