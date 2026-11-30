import { offeredSizes } from './imageSizes';
import type { ImageSize } from './imageSizes';
import { extractKvsVideo } from './kvsPlayer';
import { enclosingPageUrl, sharedLinkPages, thumbnailLinkUrl } from './thumbnailLink';
import { imageKey } from './library/pairs';
import { googleResults, isGoogleHost, isGoogleOwn, previewImages, previewResult } from './googleImages';
import { diagrams, isChatGptHost, isChatGptImage, viewerImages } from './chatgptImages';
import { isPictureData } from './library/export';
import { isYouTubeChrome, pageKey, thumbnailVideoId, youTubeId, youTubePage, youTubeThumbnail } from './youtube';
import { findPageVideo, isStreamUrl } from './pageVideo';
import { MAX_DETECTED } from './library/model';
import type { LibraryItem } from './library/model';

// Where YouTube shows a video (home, search, the watch page's side list, Shorts, playlists).
const YOUTUBE_RENDERER = [
  'ytd-rich-item-renderer', 'ytd-video-renderer', 'ytd-compact-video-renderer', 'ytd-grid-video-renderer',
  'ytd-playlist-video-renderer', 'ytd-playlist-panel-video-renderer', 'ytd-reel-item-renderer',
  'yt-lockup-view-model', 'ytm-shorts-lockup-view-model', 'ytm-shorts-lockup-view-model-v2',
].join(', ');

export interface GalleryOptions {
  preferFullSize: boolean;
  gifsOnly: boolean;
}

/** Media reported by a Python detector (see python/README.md). */
export interface ExternalMedia {
  url: string;
  thumbnail?: string;
  video?: boolean;
}

/** What a tweet shows besides its media. */
export interface TweetDetails {
  caption?: string;
  postedAt?: string;
  avatarUrl?: string;
  likes?: number;
  reposts?: number;
}

type LogFn = (message: string, type: 'info' | 'success' | 'error' | 'warn') => void;

const IMAGE_EXTENSIONS = /\.(jpg|jpeg|png|gif|webp|bmp|svg|avif|jfif)(\?.*)?$/i;
// An optional trailing slash covers KVS-style `/get_file/.../video.mp4/` URLs.
// A picture shown at least this large, linking to no other page, can be what its page is about.
const PAGE_IMAGE_MIN = { width: 400, height: 300 };

// A linked picture shown this large is the page's own (a lightbox's), not a card's thumbnail in a
// list: at least `PAGE_IMAGE_MIN`'s area and this share of the window.
const LARGE_VIEWPORT_SHARE = 0.15;
function isShownLarge(element: Element): boolean {
  const { width, height } = element.getBoundingClientRect();
  return width * height >= Math.max(PAGE_IMAGE_MIN.width * PAGE_IMAGE_MIN.height, LARGE_VIEWPORT_SHARE * window.innerWidth * window.innerHeight);
}

// Sites whose videos have code of their own: no page's video is looked for there (playerVideo).
const OWN_VIDEO_HANDLING = /(^|\.)(youtube\.com|instagram\.com|reddit\.com|x\.com|twitter\.com)$/i;
// The most stream playlists noted for a tab (a player loads one per quality as it switches).
const MAX_STREAMS = 50;

const VIDEO_EXTENSIONS = /\.(gif|webm|mp4|mov|m4v)\/?(\?.*)?$/i;
const VIDEO_FILE = /\.(mp4|webm|mov|m4v)\/?(\?|$)/i;

export const isVideoUrl = (url: string) => VIDEO_FILE.test(url);
/** Whether a URL points straight at an image or video file rather than a page. */
export const isMediaFileUrl = (url: string) => IMAGE_EXTENSIONS.test(url) || VIDEO_EXTENSIONS.test(url);
const ICON_URL = /\.(svg|ico)(\?|$)|favicon|icons?[\/_.-]|logo|sprite|emoji|badge/i;

/** Minimum longest-side thresholds offered in the size filter dropdown. */
export const SIZE_FILTERS = [
  { minSize: 0, label: 'any size' },
  { minSize: 65, label: 'no icons' },
  { minSize: 200, label: '200px+' },
  { minSize: 480, label: '480px+' },
  { minSize: 800, label: '800px+' },
  { minSize: 1280, label: 'HD+' },
  { minSize: 1920, label: 'Full HD+' },
] as const;
export const DEFAULT_MIN_SIZE = 65;

/** Whether an element of a tweet is in a post the tweet quotes (shown as a link to it), not the tweet's own. */
export function isQuoted(tweet: Element, element: Element): boolean {
  const quote = element.closest('div[role="link"]');
  return !!quote && quote !== tweet && tweet.contains(quote);
}

/**
 * The canonical link and author of an X/Twitter post URL (x.com/username/status/id),
 * dropping extras like /photo/1 or a query. Null for anything else.
 */
export function parseTweetUrl(url: string): { postUrl: string; username: string } | null {
  const match = url.match(/^https?:\/\/(?:[\w-]+\.)?(?:x|twitter)\.com\/(\w+)\/status\/(\d+)/i);
  // x.com/i/status/id links carry no username.
  if (!match || match[1].toLowerCase() === 'i') return null;
  return { postUrl: `https://x.com/${match[1]}/status/${match[2]}`, username: match[1] };
}

/**
 * Whether media passes a minimum longest-side size. Any active filter also drops
 * icon-like URLs (favicons, logos, emoji). Unmeasured items stay visible so their
 * thumbnail can load and report its size.
 */
export function passesSizeFilter(url: string, minSize: number, width?: number, height?: number): boolean {
  if (!minSize) return true;
  // A data: address's path is the picture itself (its base64 can spell "logo"): only addresses are named as icons.
  if (!url.startsWith('data:') && ICON_URL.test(new URL(url, location.href).pathname)) return false;
  if (!width || !height) return true;
  return Math.max(width, height) >= minSize;
}

/** A link's address as a string: an SVG <a> has an animated one, and a bad one resolves to nothing. */
export function linkHref(a: Element): string {
  const href: unknown = (a as HTMLAnchorElement).href;
  if (typeof href === 'string') return href;
  try { return new URL((href as SVGAnimatedString | undefined)?.baseVal ?? '', a.baseURI).href; } catch { return ''; }
}

/**
 * An image that is no media: a tracking pixel (1×1, by its size or its attributes), or
 * one the page could not load, often because the browser's tracker blocking stopped it.
 * Neither is listed, previewed or saved, so nothing asks for it again. (An SVG with no
 * size of its own reports a width of 0 although it loaded.)
 */
export function isPixelOrUnloaded(img: HTMLImageElement): boolean {
  const unloaded = img.complete && img.naturalWidth <= 1 && !/^data:|\.svg([?#]|$)/i.test(img.currentSrc || img.src);
  return unloaded || ['width', 'height'].some(name => /^[01]$/.test(img.getAttribute(name) ?? ''));
}

// Elements a scan can pull media from. DOM changes that touch none of them
// (menus, counters, animations) don't trigger an auto scan.
const MEDIA_SELECTOR = [
  'img', 'video', 'source', 'iframe', 'script', 'shreddit-player', '[style*="url("]',
  ...['.jpg', '.jpeg', '.png', '.gif', '.webp', '.mp4'].map(ext => `a[href*="${ext}" i]`),
].join(', ');

/** Whether a DOM change could reveal new media. */
export function touchesMedia(mutation: MutationRecord): boolean {
  if (mutation.type === 'attributes') {
    const target = mutation.target as Element;
    // A link only when it comes to name a picture's full size (Google Images sets a result's when hovered).
    if (mutation.attributeName === 'href') return /[?&]imgurl=/.test(target.getAttribute('href') ?? '');
    return mutation.attributeName !== 'style' || !!target.getAttribute('style')?.includes('url(');
  }
  for (const node of mutation.addedNodes) {
    if (node instanceof Element && (node.matches(MEDIA_SELECTOR) || node.querySelector(MEDIA_SELECTOR))) return true;
  }
  return false;
}

export class GalleryEngine {
  private collectedUrls: string[] = [];
  /** URLs found by the most recent quick scan (the collection accumulates across scans) */
  lastScanUrls: string[] = [];
  /** The video the YouTube page was last seen playing, and the title read for it then (pageVideoTitle). */
  private pageVideo?: { id: string; title: string };
  private onLog: LogFn;

  /** video URL → poster/thumbnail URL (public so context can read it) */
  readonly videoThumbnails = new Map<string, string>();
  /** media URL → source post URL (e.g., https://x.com/user/status/123) */
  readonly videoPostUrls = new Map<string, string>();
  /** tweet URL → its text, date, author picture and counts, as first seen */
  readonly postDetails = new Map<string, TweetDetails>();
  /** media URL → the page it stands for, and its title there (a YouTube video's thumbnail → its watch page; a thumbnail → the page it links to) */
  readonly pageLinks = new Map<string, { linkUrl: string; title?: string }>();
  /** media URL → the title the page gives it, linked or not (a Google Images result's: its page's title) */
  readonly titles = new Map<string, string>();
  /** image URL → natural size observed on the page */
  readonly imageSizes = new Map<string, { width: number; height: number }>();
  /** media URL → the address the page displayed for it, when that is another (a smaller size, the picture its full size was worked out from) */
  readonly shownAs = new Map<string, string>();
  /** full-size address worked out by `getFullSizeUrl` → the addresses the page showed that it was worked out from */
  readonly shownUrls = new Map<string, Set<string>>();
  /** The sizes of the picture this page is about, as of the last scan (`pageImageOf`): a thumbnail linking here pairs with it (pairs.ts). */
  pageImages = new Set<string>();
  /** media URL → another size of the same image: the sizes of one image form a tree (see groupBySize) */
  private sameImage = new Map<string, string>();
  /** a page several images link to (pageKey, in `sharedLinkPages`) → the media URLs found linking to it, over every scan (see scanPage) */
  private linkedFrom = new Map<string, Set<string>>();
  /** page (pageKey) → the media URLs found linking to it while shown large (`isShownLarge`), over every scan */
  private linkedLarge = new Map<string, Set<string>>();
  /** media URL → its width as the site tells it (ImageSize.width) */
  private sizeWidths = new Map<string, number>();
  /** URLs that Python detectors marked as video (their URL may not look like one) */
  private externalVideos = new Set<string>();
  /** video ID → poster URL (internal, used during scan) */
  private postersByVideoId = new Map<string, string>();
  /** page (pageKey) → the address its video is listed under (`playerVideo`), the first it was found with */
  private pageVideoKeys = new Map<string, string>();
  /** media URL → what a page's video carries besides (`playerVideo`): its page, title, picture, file or stream, player */
  readonly pageVideoFields = new Map<string, Partial<LibraryItem>>();
  /** The file, stream and picture of the page's video, as of the last look: on its item, not listed on their own. */
  private absorbed = new Set<string>();
  /** X's video posters this tab listed as pictures before their videos were known (`absorbTwitterPosters`): no longer items of their own. */
  readonly withdrawn = new Set<string>();
  /** The stream playlists the page loaded, oldest first, with the page it showed then (`watchStreams`). */
  private streams: { url: string; page: string }[] = [];
  /** What each scan step read from a script element, so its text is read once, not on every scan. */
  private scriptFindings = new WeakMap<Element, Map<string, unknown>>();

  constructor(onLog: LogFn) {
    this.onLog = onLog;
  }

  /** What `read` finds in a script's text, remembered per element and scan step. */
  private fromScript<T>(script: Element, step: string, read: (text: string) => T): T {
    let findings = this.scriptFindings.get(script);
    if (!findings) this.scriptFindings.set(script, findings = new Map());
    if (!findings.has(step)) findings.set(step, read(script.textContent ?? ''));
    return findings.get(step) as T;
  }

  getCollectedUrls(): string[] {
    return this.collectedUrls;
  }

  isVideo(url: string): boolean {
    return isVideoUrl(url) || this.externalVideos.has(url);
  }

  /** Add media found outside the DOM scan (Python detectors). Returns how many were new. */
  addExternal(media: ExternalMedia[]): number {
    const previousCount = this.collectedUrls.length;
    for (const { url, thumbnail, video } of media) {
      if (video) this.externalVideos.add(url);
      if (thumbnail) this.videoThumbnails.set(url, thumbnail);
    }
    this.collectedUrls = [...new Set([...this.collectedUrls, ...media.map(item => item.url)])];
    const added = this.collectedUrls.length - previousCount;
    this.keepNewest(media.map(item => item.url));
    return added;
  }

  /**
   * The collection keeps what the library can (`MAX_DETECTED`), its oldest going first but never
   * `kept` (what was just found: found again, it keeps its old place). Without it every scan would
   * send everything the tab ever found, for as long as it shows the page (deep review of 4.101.0, M3).
   */
  private keepNewest(kept: Iterable<string>): void {
    let excess = this.collectedUrls.length - MAX_DETECTED;
    if (excess <= 0) return;
    const keep = new Set(kept);
    this.collectedUrls = this.collectedUrls.filter(url => excess <= 0 || keep.has(url) || !excess--).slice(-MAX_DETECTED);
  }

  clear(): void {
    this.collectedUrls = [];
    this.videoThumbnails.clear();
    this.videoPostUrls.clear();
    this.postDetails.clear();
    this.pageLinks.clear();
    this.titles.clear();
    this.pageImages.clear();
    this.linkedFrom.clear();
    this.linkedLarge.clear();
    sharedLinkPages.clear();
    this.imageSizes.clear();
    this.sameImage.clear();
    this.sizeWidths.clear();
    this.externalVideos.clear();
    this.shownAs.clear();
    this.shownUrls.clear();
    this.pageVideoKeys.clear();
    this.pageVideoFields.clear();
    this.withdrawn.clear();
  }

  /** The width the site tells for a size of an image (a `srcset`'s `800w`), when it tells one. */
  offeredWidth(url: string): number | undefined {
    const width = this.sizeWidths.get(url);
    return width !== undefined && Number.isFinite(width) && width > 0 ? width : undefined;
  }

  /** The media URLs found linking to a page several images link to: none of theirs, so they are sent without it. */
  get unlinked(): string[] {
    return [...sharedLinkPages].flatMap(key => [...this.linkedFrom.get(key) ?? []]);
  }

  removeUrl(url: string): void {
    this.collectedUrls = this.collectedUrls.filter(value => value !== url);
    this.videoThumbnails.delete(url);
    this.videoPostUrls.delete(url);
  }

  /**
   * The sizes of the picture the page is about: the one picture it names as its share image
   * (`og:image`, `twitter:image`), else its only picture shown large (`PAGE_IMAGE_MIN`) that links to no
   * other page. None when that leaves it open (two pictures, or none).
   */
  private pageImageOf(images: { img: HTMLImageElement; urls: string[] }[]): Set<string> {
    const shared = document.querySelector<HTMLMetaElement>('meta[property="og:image"], meta[name="twitter:image"], meta[property="og:image:url"]')?.content ?? '';
    const sharedUrl = URL.canParse(shared, location.href) ? new URL(shared, location.href).href : '';
    const sharedKey = sharedUrl && imageKey(sharedUrl);
    const isShared = (url: string) => !!sharedUrl && (url === sharedUrl || (!!sharedKey && imageKey(url) === sharedKey));
    const large = ({ img }: { img: HTMLImageElement }) => {
      const { width, height } = img.getBoundingClientRect();
      return width >= PAGE_IMAGE_MIN.width && height >= PAGE_IMAGE_MIN.height && !enclosingPageUrl(img);
    };
    // One picture: the images picked all show it (each shares an address, or a noted size, with the first).
    const one = (picked: { urls: string[] }[]) => {
      if (!picked.length) return undefined;
      const first = new Set(picked[0].urls.map(url => this.imageOf(url)));
      return picked.every(({ urls }) => urls.some(url => first.has(this.imageOf(url)))) ? new Set(picked.flatMap(({ urls }) => urls)) : undefined;
    };
    const withUrls = images.filter(({ urls }) => urls.length);
    return one(withUrls.filter(({ urls }) => urls.some(isShared))) ?? one(withUrls.filter(large)) ?? new Set();
  }

  /** The URL standing for the image `url` is a size of. */
  private imageOf(url: string): string {
    let image = url;
    for (let next = this.sameImage.get(image); next; next = this.sameImage.get(image)) image = next;
    // Every URL on the way points straight at the image now: the next lookup is one step.
    for (let at = url, next = this.sameImage.get(at); next && next !== image; at = next, next = this.sameImage.get(at)) this.sameImage.set(at, image);
    return image;
  }

  /** Remembers that these are sizes of one image, and the width of each where the site tells it. */
  private noteSizes(sizes: ImageSize[]): void {
    const [first, ...others] = sizes.map(({ url }) => this.imageOf(url));
    others.forEach(image => { if (image !== first) this.sameImage.set(image, first); });
    for (const { url, width } of sizes) {
      if (width !== undefined && width > (this.sizeWidths.get(url) ?? -1)) this.sizeWidths.set(url, width);
    }
  }

  /**
   * `urls` by image: the sizes of each together, largest first (by the widths the site
   * tells; those it doesn't come last), in the order the images first appear.
   */
  groupBySize(urls: string[]): string[][] {
    const images = new Map<string, string[]>();
    for (const url of urls) {
      const image = this.imageOf(url);
      const sizes = images.get(image);
      if (sizes) sizes.push(url);
      else images.set(image, [url]);
    }
    const width = (url: string) => this.sizeWidths.get(url) ?? -1;
    return [...images.values()].map(sizes => sizes.sort((a, b) => width(a) === width(b) ? 0 : width(b) > width(a) ? 1 : -1));
  }

  /** Try to convert a thumbnail URL to its full-size counterpart. */
  private getFullSizeUrl(url: string): string {
    let full = url
      .replace(/_thumb\./gi, '.')
      .replace(/_small\./gi, '.')
      .replace(/_medium\./gi, '.')
      .replace(/\/thumb\//gi, '/')
      .replace(/\/thumbnails?\//gi, '/')
      .replace(/\/small\//gi, '/')
      .replace(/\/preview\//gi, '/');

    // Remove size-related query params; the others stay as written (a signature must not be re-encoded)
    const query = full.indexOf('?');
    if (query >= 0) {
      const [params, ...fragment] = full.slice(query + 1).split('#');
      const kept = params.split('&').filter(param => !/^(w|h|width|height|size|quality|resize)=/i.test(param));
      full = full.slice(0, query) + (kept.length ? `?${kept.join('&')}` : '') + (fragment.length ? `#${fragment.join('#')}` : '');
    }

    // Remove dimension suffixes like _150x150
    full = full.replace(/(_|-)\d{2,3}x\d{2,3}(\.[a-z]+)$/i, '$2');

    return full;
  }


  private isImageUrl(url: string): boolean {
    return (
      IMAGE_EXTENSIONS.test(url) ||
      (url.includes('format=') &&
        (url.includes('jpg') ||
          url.includes('png') ||
          url.includes('gif') ||
          url.includes('webp')))
    );
  }

  /** Perform a single-pass DOM scan and return discovered media URLs. */
  scanPage(options: GalleryOptions): string[] {
    const urls = new Set<string>();
    // Media URL → the page the thumbnails showing it link to; null when they link to
    // different pages (a placeholder every card shows), where it stands for none of them.
    const links = new Map<string, string | null>();
    // The linked media this scan found shown large (`isShownLarge`).
    const shownLarge = new Set<string>();
    /** Adds the media an element shows, with the page it links to when it is a thumbnail of one (or `linkUrl`, when known otherwise). */
    const addShown = (element: Element, found: string[], linkUrl = found.length ? thumbnailLinkUrl(element) : null) => {
      found.forEach(url => urls.add(url));
      if (!linkUrl) return;
      if (isShownLarge(element)) found.forEach(url => shownLarge.add(url));
      for (const url of found) {
        const known = links.get(url);
        if (known === undefined) links.set(url, linkUrl);
        else if (known && pageKey(known) !== pageKey(linkUrl)) links.set(url, null);
      }
    };
    // A full-size address is a guess: the address the page showed is kept beside it (`shownUrls`).
    const sized = (url: string) => {
      const full = options.preferFullSize ? this.getFullSizeUrl(url) : url;
      if (full !== url) {
        if (!this.shownUrls.has(full)) this.shownUrls.set(full, new Set());
        this.shownUrls.get(full)!.add(url);
      }
      return full;
    };

    // 1. Scan all <img> elements, each with every size the site offers of it (its srcset,
    // its <picture>'s sources, a lazy loader's addresses), noted as one image's.
    const images = [...document.querySelectorAll('img')].map((img) => {
      if (img.naturalWidth && img.currentSrc) {
        this.imageSizes.set(img.currentSrc, { width: img.naturalWidth, height: img.naturalHeight });
      }
      // A pixel or an image that did not load is nothing.
      const sizes = offeredSizes(img).filter(({ url }) => this.isImageUrl(url) && !(url === img.src && isPixelOrUnloaded(img)));
      // A link around it, and it alone, to an image file is its full size.
      const fileLink = img.closest('a[href]');
      if (fileLink && this.isImageUrl(linkHref(fileLink)) && fileLink.querySelectorAll('img').length === 1) sizes.push({ url: linkHref(fileLink), width: Infinity });
      // Its own address is found even as a placeholder that a lazy loader shows until it puts the real image in (no size of it).
      const own = isPixelOrUnloaded(img) || !this.isImageUrl(img.src) ? [] : [sized(img.src)];
      // What it displays, which the other sizes found with it keep as their thumbnail.
      const displayed = isPixelOrUnloaded(img) ? '' : img.currentSrc || img.src;
      return { img, own, found: sizes.map(size => ({ ...size, url: sized(size.url) })), shown: this.isImageUrl(displayed) ? displayed : '' };
    });
    // A URL that images offering other sizes all offer (a fallback every card names) is a
    // size of none of them: noted as one, it would make them all one image.
    const offeredBy = new Map<string, Set<string>>();
    for (const { found } of images) {
      const offer = found.map(({ url }) => url).sort().join(' ');
      for (const { url } of found) {
        if (!offeredBy.has(url)) offeredBy.set(url, new Set());
        offeredBy.get(url)!.add(offer);
      }
    }
    for (const { img, own, found, shown } of images) {
      const sizes = found.filter(({ url }) => offeredBy.get(url)!.size === 1);
      this.noteSizes(sizes);
      addShown(img, [...new Set([...own, ...found.map(({ url }) => url)])]);
      // Its own sizes only: a fallback every card names is no size of this picture.
      for (const url of shown ? [...own, ...sizes.map(size => size.url)] : []) {
        if (url === shown) this.shownAs.delete(url);
        else this.shownAs.set(url, shown);
      }
    }

    // Once its sizes are noted as one picture's.
    this.pageImages = this.pageImageOf(images.map(({ img, own, found }) => ({ img, urls: [...own, ...found.map(({ url }) => url)] })));

    // 2. Scan <a> links pointing to images
    document.querySelectorAll('a[href]').forEach((a) => {
      const href = linkHref(a);
      if (this.isImageUrl(href)) {
        urls.add(sized(href));
      }
    });

    // 3. Scan <video> and <source> elements
    document.querySelectorAll('video source, video').forEach((v) => {
      const el = v as HTMLVideoElement;
      const src = el.src || el.querySelector('source')?.src;
      if (src && !src.startsWith('blob:') && VIDEO_EXTENSIONS.test(src)) {
        const video = (el.closest('video') ?? el) as HTMLVideoElement;
        addShown(video, [src]);
        // Its poster is its thumbnail, and its size is known where the page loaded it (a card with a poster doesn't load the video to measure it).
        if (/^https?:\/\//i.test(video.poster ?? '') && !this.videoThumbnails.has(src)) this.videoThumbnails.set(src, video.poster);
        if (video.videoWidth && video.videoHeight) this.imageSizes.set(src, { width: video.videoWidth, height: video.videoHeight });
      }
    });

    // 3b. Platform-specific: resolve blob: video URLs to actual downloadable links
    const host = location.hostname;
    if (host.includes('reddit.com')) {
      this.scanRedditVideos(urls);
    } else if (host.includes('x.com') || host.includes('twitter.com')) {
      this.scanTwitterVideos(urls);
    } else if (host.includes('redgifs.com')) {
      this.scanRedGifsVideos(urls);
    }

    // 3c. KVS players (any host): video URLs live in inline flashvars scripts
    this.scanKvsVideos(urls);

    // 4. Scan inline background-image styles
    document.querySelectorAll('[style*="background"]').forEach((el) => {
      const style = el.getAttribute('style');
      const match = style?.match(/url\(["']?([^"')]+)["']?\)/i);
      if (match && this.isImageUrl(match[1])) {
        addShown(el, [sized(match[1])]);
      }
    });

    // 5. Google Images: each result at full size, with Google's thumbnail as its smaller size
    if (isGoogleHost(host)) this.scanGoogleImages(urls, addShown);

    // 6. ChatGPT: its pictures (no file extension), and its image viewer's linked to their page and titled
    if (isChatGptHost(host)) this.scanChatGpt(addShown);


    // A page several images link to (an album in one link, an author's page on every card)
    // is none of theirs: as the saved item each would be, it would make them one. Counted in
    // this scan, and over every scan for the pictures shown large: a lightbox shows one picture
    // at a time, each under the same links (back to the album). A card's thumbnail that changes
    // (a lazy loader's placeholder, the frames a hover plays) is still that card's page's, and so is its preview video.
    const linkedNow = new Map<string, Set<string>>();
    links.forEach((linkUrl, url) => {
      if (!linkUrl) return;
      const key = pageKey(linkUrl);
      linkedNow.set(key, (linkedNow.get(key) ?? new Set()).add(url));
      if (shownLarge.has(url)) this.linkedLarge.set(key, (this.linkedLarge.get(key) ?? new Set()).add(url));
    });
    // An image's sizes are one image, as far as they are known now. A video and a picture are not two: a card's hover
    // preview (a webm in the picture's link, or a link of its own to the same page) plays the page its picture shows.
    const several = (found?: Set<string>) => {
      const [videos, images] = [true, false].map(video => [...found ?? []].filter(url => this.isVideo(url) === video));
      return new Set(images.map(url => this.imageOf(url))).size > 1 || videos.length > 1;
    };
    for (const [key, found] of linkedNow) {
      if (!sharedLinkPages.has(key) && (several(found) || several(this.linkedLarge.get(key)))) sharedLinkPages.add(key);
      if (!sharedLinkPages.has(key)) continue;
      const unlinked = this.linkedFrom.get(key) ?? new Set();
      this.linkedFrom.set(key, unlinked);
      for (const url of [...found, ...this.linkedLarge.get(key) ?? []]) {
        unlinked.add(url);
        this.pageLinks.delete(url);
      }
    }
    links.forEach((linkUrl, url) => linkUrl && !sharedLinkPages.has(pageKey(linkUrl))
      ? this.pageLinks.set(url, { linkUrl }) : this.pageLinks.delete(url));
    if (host.includes('x.com') || host.includes('twitter.com')) {
      this.absorbTwitterPosters(urls);
      this.mapTwitterMediaToPosts(urls);
    }
    if (/(^|\.)youtube\.com$/.test(host)) this.scanYouTube(urls);
    else {
      const video = this.playerVideo();
      this.absorbed.forEach(url => urls.delete(url));
      if (video) urls.add(video);
    }

    // Web addresses, and on ChatGPT its diagrams' rasters (`scanChatGpt`).
    let results = [...urls].filter((u) => u && (u.startsWith('http') || (isChatGptHost(host) && isPictureData(u))));

    if (options.gifsOnly) {
      results = results.filter((u) => /\.gif(\?.*)?$/i.test(u));
    }

    return results;
  }

  /** Quick scan (no scrolling). Adds to internal collection. `quiet` skips logging when nothing is new. */
  quickScan(options: GalleryOptions, quiet = false): string[] {
    const newUrls = this.scanPage(options);
    this.lastScanUrls = newUrls;
    const previousCount = this.collectedUrls.length;
    // Accumulate new URLs
    this.collectedUrls = [...this.collectedUrls, ...newUrls];
    // Deduplicate after accumulation
    this.collectedUrls = [...new Set(this.collectedUrls)];
    const addedCount = this.collectedUrls.length - previousCount;
    this.keepNewest(newUrls);
    if (!quiet || addedCount) this.onLog(`Quick scan found ${newUrls.length} items (${addedCount} new)`, 'success');
    return this.collectedUrls;
  }

  // ---------------------------------------------------------------------------
  // Google Images
  // ---------------------------------------------------------------------------

  /**
   * Google Images (googleImages.ts): each result as its full size, when the page tells it, with
   * Google's thumbnail as its smaller size (so the size the page tells is the one the size filter
   * reads, before anything loads), linked to the page the picture is on and titled as that page
   * (titled still where two results share their page, which then links neither, as `sharedLinkPages` has it).
   * A result whose full size isn't told yet is its thumbnail until it is (hovered, or opened). The
   * preview a click opens is its result's full size. Google's own pictures (logos, icons) are left out.
   */
  private scanGoogleImages(urls: Set<string>, addShown: (element: Element, found: string[], linkUrl?: string | null) => void): void {
    for (const url of [...urls]) if (isGoogleOwn(url)) urls.delete(url);
    const results = googleResults();
    const add = (element: Element, page: string, title: string | undefined, full: string | undefined, thumbnail: string | undefined) => {
      const found = [full, thumbnail].filter((url): url is string => !!url);
      if (!found.length) return;
      this.noteSizes(found.map(url => ({ url, width: url === full ? this.imageSizes.get(url)?.width ?? Infinity : this.imageSizes.get(url)?.width })));
      if (full && thumbnail && full !== thumbnail) this.shownAs.set(full, thumbnail);
      addShown(element, found, page);
      if (title) found.forEach(url => this.titles.set(url, title));
    };
    for (const { page, title, thumbnail, full, tile, img } of results) {
      // Its size as Google tells it, unless the page has shown it (its preview): what was seen wins.
      if (full?.width && full.height && !this.imageSizes.has(full.url)) this.imageSizes.set(full.url, { width: full.width, height: full.height });
      add(img ?? tile, page, title, full?.url, thumbnail);
    }
    for (const img of previewImages()) {
      const shown = img.currentSrc || img.src;
      const result = previewResult(img, results);
      if (result) add(img, result.page, result.title, shown, result.thumbnail);
      else addShown(img, [shown]);
    }
  }

  // ---------------------------------------------------------------------------
  // ChatGPT
  // ---------------------------------------------------------------------------

  /**
   * ChatGPT (chatgptImages.ts): the pictures it serves from images.openai.com, whose addresses have
   * no file extension; the one its image viewer shows at full size linked to the page it came from
   * (the link under it, past the levels a card is looked for in) and titled by its alt; its diagrams
   * (SVGs in their addresses) as rasters (`diagrams`), titled by their captions.
   */
  private scanChatGpt(addShown: (element: Element, found: string[], linkUrl?: string | null) => void): void {
    const viewed = viewerImages();
    for (const img of document.images) {
      const src = img.currentSrc || img.src;
      if (isChatGptImage(src) && !isPixelOrUnloaded(img) && !viewed.some(view => view.img === img)) addShown(img, [src]);
    }
    for (const { img, url, page, title } of viewed) {
      addShown(img, [url], page ?? null);
      if (title) this.titles.set(url, title);
    }
    // A diagram is its raster, linked to nothing (a citation around it is no page of its); the panel measures it as it loads.
    for (const { img, url, title } of diagrams()) {
      addShown(img, [url], null);
      this.titles.set(url, title);
    }
  }

  // ---------------------------------------------------------------------------
  // YouTube
  // ---------------------------------------------------------------------------

  /**
   * The title of the video a YouTube page plays. YouTube moves to another video without
   * loading, its heading and the tab's title following a moment later: a title last read for
   * another video is not this one's yet.
   */
  private pageVideoTitle(id: string): string | undefined {
    const title = (document.querySelector('ytd-watch-metadata h1')?.textContent || document.title.replace(/ - YouTube$/, '')).replace(/\s+/g, ' ').trim();
    const stale = this.pageVideo && this.pageVideo.id !== id && this.pageVideo.title === title;
    if (!stale) this.pageVideo = { id, title };
    return stale ? undefined : title || undefined;
  }

  /**
   * The video the page plays, listed without a scan: a YouTube video's thumbnail standing for its
   * page, or any other page's video (`playerVideo`). The address it is listed under, or null when
   * the page plays none.
   */
  notePageVideo(): string | null {
    const host = location.hostname;
    if (/(^|\.)youtube\.com$/.test(host)) {
      const id = youTubeId(location.href);
      if (!id) return null;
      const thumbnail = youTubeThumbnail(id);
      const title = this.pageVideoTitle(id) ?? this.pageLinks.get(thumbnail)?.title;
      this.pageLinks.set(thumbnail, { linkUrl: youTubePage(id), ...(title ? { title } : {}) });
      if (!this.collectedUrls.includes(thumbnail)) this.collectedUrls = [...this.collectedUrls, thumbnail];
      this.keepNewest([thumbnail]);
      return thumbnail;
    }
    const key = this.playerVideo();
    if (key && !this.collectedUrls.includes(key)) this.collectedUrls = [...this.collectedUrls, key];
    if (key) this.keepNewest([key]);
    return key;
  }

  // ---------------------------------------------------------------------------
  // Any page's video
  // ---------------------------------------------------------------------------

  /**
   * The video this page plays, as found by `findPageVideo` (pageVideo.ts), as one item: under the
   * first address it was listed under on this page (its file, else its picture, else its stream,
   * else the page), which stays its key while the tab is on the page, linked to the page and
   * titled as it, carrying its file or stream (`directUrls`) and the player it plays in. Its file,
   * stream and picture are not listed on their own (`absorbed`). Its key, or null when the page
   * plays none, or is of a site handled on its own.
   */
  private playerVideo(): string | null {
    this.absorbed = new Set();
    if (OWN_VIDEO_HANDLING.test(location.hostname)) return null;
    const page = location.href.split('#')[0];
    const loaded = this.streams.filter(stream => stream.page === pageKey(page)).map(stream => stream.url);
    const video = findPageVideo(loaded, (script, step, read) => this.fromScript(script, step, read));
    if (!video) return null;
    const key = this.pageVideoKeys.get(pageKey(page)) ?? video.file ?? video.cover ?? video.stream ?? page;
    if (!this.pageVideoKeys.has(pageKey(page))) {
      this.pageVideoKeys.set(pageKey(page), key);
      this.onLog(`This page's video: found by ${video.from.join(', ')}, ${video.file ? 'a file' : video.stream ? 'a stream' : 'its player only'}`, 'info');
    }
    const playable = video.file ?? video.stream;
    this.pageVideoFields.set(key, {
      linkUrl: page, pageVideo: true, isVideo: true,
      ...(video.title ? { title: video.title } : {}),
      ...(video.cover ? { thumbnailUrl: video.cover } : {}),
      ...(playable ? { directUrls: [playable] } : {}),
      ...(video.player ? { playerUrl: video.player } : {}),
    });
    const absorbed = [video.file, video.stream, video.cover].filter((url): url is string => !!url && url !== key);
    if (absorbed.some(url => this.collectedUrls.includes(url))) this.collectedUrls = this.collectedUrls.filter(url => !absorbed.includes(url));
    this.absorbed = new Set(absorbed);
    return key;
  }

  /**
   * Notes the stream playlists (HLS .m3u8, DASH .mpd) the page loads, from the browser's own record
   * of what it loaded (resource timing, earlier loads too): no request, nothing the page can see.
   * `onNew` is told of each new one. Returns the way to stop.
   */
  watchStreams(onNew: () => void): () => void {
    if (typeof PerformanceObserver === 'undefined') return () => {};
    const observer = new PerformanceObserver(list => {
      const found = list.getEntries().map(entry => entry.name)
        .filter(url => isStreamUrl(url) && this.streams.length < MAX_STREAMS && !this.streams.some(stream => stream.url === url));
      found.forEach(url => this.streams.push({ url, page: pageKey(location.href) }));
      if (found.length) onNew();
    });
    try { observer.observe({ type: 'resource', buffered: true }); } catch { return () => {}; }
    return () => observer.disconnect();
  }

  /**
   * YouTube: each video once, as its thumbnail (one address, whichever size or format
   * the page showed) standing for its watch page, titled as the page titles it. Videos
   * are found by their thumbnails and by the links that show them, so one whose
   * thumbnail has not loaded yet is found too, and the video playing always is.
   * Avatars, emoji, storyboards and animated previews are left out.
   */
  private scanYouTube(urls: Set<string>): void {
    const titles = new Map<string, string | undefined>();
    const note = (id: string, title?: string | null) => {
      const clean = title?.replace(/\s+/g, ' ').trim();
      if (clean || !titles.has(id)) titles.set(id, clean || titles.get(id));
    };
    const titleIn = (element: Element) => element.closest(YOUTUBE_RENDERER)?.querySelector('#video-title, h3')?.textContent;

    const playing = youTubeId(location.href);
    if (playing) note(playing, this.pageVideoTitle(playing));
    // Links around a thumbnail or in a video's listing; not links in text (a description's timestamps).
    document.querySelectorAll('a[href]').forEach(a => {
      const id = youTubeId(linkHref(a));
      if (id && (a.closest(YOUTUBE_RENDERER) || a.querySelector('img'))) note(id, a.getAttribute('title') || titleIn(a));
    });
    document.querySelectorAll('img').forEach(img => {
      const id = thumbnailVideoId(img.currentSrc || img.src);
      if (id) note(id, titleIn(img));
    });
    for (const url of [...urls]) {
      const id = thumbnailVideoId(url);
      if (id) note(id);
      if (id || isYouTubeChrome(url)) urls.delete(url);
    }

    for (const [id, title] of titles) {
      const thumbnail = youTubeThumbnail(id);
      urls.add(thumbnail);
      this.pageLinks.set(thumbnail, { linkUrl: youTubePage(id), ...(title ? { title } : {}) });
    }
  }

  // ---------------------------------------------------------------------------
  // Reddit video detection
  // ---------------------------------------------------------------------------

  /** Scan Reddit-specific elements to find actual video URLs behind blob: sources. */
  private scanKvsVideos(urls: Set<string>): void {
    for (const script of document.scripts) {
      if (script.src) continue;
      const video = this.fromScript(script, 'kvs', text => text.includes('license_code') ? extractKvsVideo(text, location.href) : null);
      if (!video) continue;
      urls.add(video.url);
      if (video.thumbnailUrl) this.videoThumbnails.set(video.url, video.thumbnailUrl);
    }
  }

  private scanRedditVideos(urls: Set<string>): void {
    // Track v.redd.it candidates to pick best quality per video ID
    const redditCandidates = new Map<string, string[]>(); // videoId → [urls]

    const addRedditCandidate = (url: string) => {
      const idMatch = url.match(/v\.redd\.it\/([a-zA-Z0-9_-]+)/);
      if (!idMatch) { urls.add(url); return; }
      const id = idMatch[1];
      if (!redditCandidates.has(id)) redditCandidates.set(id, []);
      redditCandidates.get(id)!.push(url);
    };

    // 1. <shreddit-player> elements carry video metadata
    document.querySelectorAll('shreddit-player').forEach((player) => {
      const src = player.getAttribute('src');
      if (src && src.includes('v.redd.it')) {
        const mp4 = this.redditDeriveVideoUrl(src);
        if (mp4) addRedditCandidate(mp4);
      }

      // packaged-media-json contains all available renditions
      const mediaJson = player.getAttribute('packaged-media-json');
      if (mediaJson) {
        try {
          const jsonUrls = new Set<string>();
          this.extractRedditVideoUrlsFromJson(JSON.parse(mediaJson), jsonUrls);
          for (const u of jsonUrls) addRedditCandidate(u);
        } catch { /* malformed JSON, skip */ }
      }
    });

    // 2. Walk up from blob-src <video> elements looking for v.redd.it refs
    document.querySelectorAll('video').forEach((video) => {
      const src = video.src || video.getAttribute('src') || '';
      if (!src.startsWith('blob:')) return;

      // Check ancestors (up to 10 levels) for data attributes with v.redd.it
      let parent: Element | null = video.parentElement;
      for (let i = 0; i < 10 && parent; i++) {
        for (const attr of Array.from(parent.attributes)) {
          if (attr.value.includes('v.redd.it')) {
            const mp4 = this.redditDeriveVideoUrl(attr.value);
            if (mp4) addRedditCandidate(mp4);
          }
        }
        parent = parent.parentElement;
      }

      // Collect poster image as fallback
      const poster = video.poster || video.getAttribute('poster');
      if (poster && poster.startsWith('http') && this.isImageUrl(poster)) {
        urls.add(poster);
      }
    });

    // 3. Scan inline scripts / JSON for direct v.redd.it MP4 links
    document.querySelectorAll('script').forEach((script) => this.fromScript(script, 'reddit', (text) => {
      const found: string[] = [];
      if (text.length < 50) return found;

      // 3a. Direct DASH MP4 URLs
      const matches = text.matchAll(
        /(https?:\/\/v\.redd\.it\/[a-zA-Z0-9_-]+\/DASH_\d+\.mp4)/gi,
      );
      for (const m of matches) {
        found.push(m[1].replace(/\\u0026/g, '&').replace(/\\\//g, '/'));
      }

      // 3b. Reddit JSON fallback_url (direct MP4 link in post data)
      const fallbackMatches = text.matchAll(
        /"fallback_url"\s*:\s*"(https?:\/\/v\.redd\.it\/[^"]+\.mp4[^"]*)"/gi,
      );
      for (const m of fallbackMatches) {
        found.push(m[1].replace(/\\u0026/g, '&').replace(/\\\//g, '/').replace(/&amp;/g, '&'));
      }

      // 3c. Reddit preview.redd.it video URLs (HLS fallback with mp4 variant)
      const previewMatches = text.matchAll(
        /(https?:\/\/preview\.redd\.it\/[^\s"'<>]+\.mp4[^\s"'<>]*)/gi,
      );
      for (const m of previewMatches) {
        found.push(m[1].replace(/\\u0026/g, '&').replace(/\\\//g, '/').replace(/&amp;/g, '&'));
      }
      return found;
    }).forEach(addRedditCandidate)); // adds a URL that isn't a v.redd.it video (a preview) as it is

    // 4. Scan <a> links to v.redd.it or i.redd.it video files
    document.querySelectorAll('a[href]').forEach((a) => {
      const href = linkHref(a);
      if (VIDEO_EXTENSIONS.test(href) && /v\.redd\.it|i\.redd\.it/i.test(href)) {
        addRedditCandidate(href);
      }
    });

    // 5. Detect embedded videos from external hosts (RedGifs, Imgur, Streamable)
    this.scanRedditEmbeds(urls);

    // 6. Scan <script type="application/json"> for structured post data
    document.querySelectorAll('script[type="application/json"]').forEach((el) => {
      const found = this.fromScript(el, 'reddit-json', (text) => {
        const candidates: string[] = [];
        const direct = new Set<string>();
        try {
          this.extractRedditPostMediaFromJson(JSON.parse(text || '{}'), url => candidates.push(url), direct);
        } catch { /* malformed JSON */ }
        return { candidates, direct };
      });
      found.candidates.forEach(addRedditCandidate);
      found.direct.forEach(url => urls.add(url));
    });

    // -- Pick best quality per v.redd.it video ID --
    for (const [id, candidates] of redditCandidates) {
      const best = this.pickBestRedditQuality(id, candidates);
      urls.add(best);
    }
  }

  /**
   * Given a v.redd.it URL (HLS playlist, DASH manifest, or partial path),
   * derive the highest-quality direct MP4 URL.
   */
  private redditDeriveVideoUrl(url: string): string | null {
    // Already a direct MP4 — keep as-is (strip query params)
    if (/v\.redd\.it\/[a-zA-Z0-9_-]+\/DASH_\d+\.mp4/i.test(url)) {
      return url.split('?')[0];
    }

    // Extract base: https://v.redd.it/{id}
    const base = url.match(/(https?:\/\/v\.redd\.it\/[a-zA-Z0-9_-]+)/);
    if (base) {
      // Return highest quality — pickBestRedditQuality will resolve later
      return `${base[1]}/DASH_1080.mp4`;
    }
    return null;
  }

  /**
   * Pick the best quality MP4 from a set of candidates for a single v.redd.it video.
   * Prefers highest DASH number (resolution).
   */
  private pickBestRedditQuality(_id: string, candidates: string[]): string {
    let best = candidates[0];
    let bestRes = 0;

    for (const url of candidates) {
      const dashMatch = url.match(/DASH_(\d+)\.mp4/i);
      if (dashMatch) {
        const res = parseInt(dashMatch[1], 10);
        if (res > bestRes) {
          bestRes = res;
          best = url;
        }
      }
    }

    return best;
  }

  /** Scan Reddit embedded iframes and links for external video hosts. */
  private scanRedditEmbeds(urls: Set<string>): void {
    // Detect <iframe> embeds from known video hosts
    document.querySelectorAll('iframe[src]').forEach((iframe) => {
      const src = iframe.getAttribute('src') || '';

      // RedGifs embeds: https://www.redgifs.com/ifr/someid
      if (/redgifs\.com\/(?:ifr|watch)\//i.test(src)) {
        // Extract the GIF ID and store the watch URL (direct CDN can't be derived without API)
        const gifId = src.match(/redgifs\.com\/(?:ifr|watch)\/([a-zA-Z0-9]+)/i);
        if (gifId) {
          // Add the watch page URL so user can navigate; also scan iframe for CDN URLs
          urls.add(`https://www.redgifs.com/watch/${gifId[1].toLowerCase()}`);
        }
      }

      // Streamable embeds: https://streamable.com/e/xxxxx or /s/xxxxx
      if (/streamable\.com\//i.test(src)) {
        const streamId = src.match(/streamable\.com\/(?:e|s|o)\/([a-zA-Z0-9]+)/i);
        if (streamId) {
          urls.add(`https://streamable.com/${streamId[1]}`);
        }
      }

      // Imgur embeds (gifv / mp4)
      if (/imgur\.com\//i.test(src)) {
        const imgurId = src.match(/imgur\.com\/(?:a\/)?([a-zA-Z0-9]+)/i);
        if (imgurId) {
          urls.add(`https://i.imgur.com/${imgurId[1]}.mp4`);
        }
      }
    });

    // Detect <a> links to known video hosts in post content
    document.querySelectorAll('a[href]').forEach((a) => {
      const href = linkHref(a);

      // RedGifs links
      if (/redgifs\.com\/watch\//i.test(href)) {
        urls.add(href);
      }

      // Imgur .gifv links → convert to .mp4
      if (/imgur\.com\/.*\.gifv/i.test(href)) {
        urls.add(href.replace(/\.gifv$/i, '.mp4'));
      }

      // Streamable links
      if (/streamable\.com\/[a-zA-Z0-9]+/i.test(href) && !/streamable\.com\/(e|s|o)\//i.test(href)) {
        urls.add(href);
      }
    });
  }

  /**
   * Walk Reddit's structured JSON (from <script type="application/json">) to extract
   * video URLs including fallback_url, reddit_video objects, and external media links.
   */
  private extractRedditPostMediaFromJson(
    data: unknown,
    addCandidate: (url: string) => void,
    urls: Set<string>,
  ): void {
    if (!data || typeof data !== 'object') return;
    if (Array.isArray(data)) {
      data.forEach((item) => this.extractRedditPostMediaFromJson(item, addCandidate, urls));
      return;
    }

    const obj = data as Record<string, unknown>;

    // reddit_video object: { fallback_url, dash_url, hls_url, ... }
    if (obj['reddit_video'] && typeof obj['reddit_video'] === 'object') {
      const rv = obj['reddit_video'] as Record<string, unknown>;
      if (typeof rv['fallback_url'] === 'string' && rv['fallback_url'].includes('v.redd.it')) {
        const url = (rv['fallback_url'] as string).replace(/&amp;/g, '&');
        addCandidate(url);
      }
    }

    // Detect external URLs (redgifs, imgur, streamable) in url/url_overridden_by_dest fields
    for (const key of ['url', 'url_overridden_by_dest']) {
      if (typeof obj[key] === 'string') {
        const val = obj[key] as string;
        if (/redgifs\.com\/watch\//i.test(val)) urls.add(val);
        if (/imgur\.com\/.*\.gifv/i.test(val)) urls.add(val.replace(/\.gifv$/i, '.mp4'));
        if (/imgur\.com\/.*\.mp4/i.test(val)) urls.add(val);
      }
    }

    // Recurse into all values
    for (const value of Object.values(obj)) {
      this.extractRedditPostMediaFromJson(value, addCandidate, urls);
    }
  }

  /** Recursively walk Reddit's packaged-media-json to find MP4 URLs. */
  private extractRedditVideoUrlsFromJson(data: unknown, urls: Set<string>): void {
    if (!data || typeof data !== 'object') {
      if (typeof data === 'string' && data.includes('v.redd.it') && /\.mp4/i.test(data)) {
        urls.add(data);
      }
      return;
    }
    if (Array.isArray(data)) {
      data.forEach((item) => this.extractRedditVideoUrlsFromJson(item, urls));
      return;
    }
    for (const value of Object.values(data as Record<string, unknown>)) {
      this.extractRedditVideoUrlsFromJson(value, urls);
    }
  }

  // ---------------------------------------------------------------------------
  // RedGifs video detection
  // ---------------------------------------------------------------------------

  /** Scan RedGifs pages for direct video URLs. */
  private scanRedGifsVideos(urls: Set<string>): void {
    const candidates: string[] = [];

    // 1. Scan <video> and <source> elements for CDN URLs (src + data-src)
    document.querySelectorAll('video, video source').forEach((el) => {
      for (const attr of ['src', 'data-src']) {
        const val = el.getAttribute(attr) || (attr === 'src' ? (el as HTMLVideoElement).src : '');
        if (val && !val.startsWith('blob:') && this.isRedGifsCdnUrl(val)) {
          candidates.push(val);
        }
      }
    });

    // 1b. Extract thumbnails from video poster attributes
    document.querySelectorAll('video').forEach((video) => {
      const poster = video.poster || video.getAttribute('poster') || '';
      if (!poster || !poster.startsWith('http')) return;
      const videoSrc = video.src || video.querySelector('source')?.getAttribute('src') || '';
      if (videoSrc && this.isRedGifsCdnUrl(videoSrc)) {
        this.videoThumbnails.set(videoSrc, poster);
      }
    });

    // 2. Check <meta> og:video / twitter:player:stream tags
    document.querySelectorAll(
      'meta[property="og:video"], meta[property="og:video:url"], meta[property="og:video:secure_url"], meta[name="twitter:player:stream"]',
    ).forEach((meta) => {
      const content = meta.getAttribute('content');
      if (content && this.isRedGifsCdnUrl(content)) {
        candidates.push(content);
      }
    });

    // 2b. Capture og:image as fallback thumbnail for single-video pages
    const ogImage = document.querySelector('meta[property="og:image"]')?.getAttribute('content') || '';

    // 3. Scan <link rel="preload"> tags (videos sometimes preloaded)
    document.querySelectorAll('link[rel="preload"]').forEach((link) => {
      const href = link.getAttribute('href');
      if (href && this.isRedGifsCdnUrl(href)) {
        candidates.push(href);
      }
    });

    // 4. Scan __NEXT_DATA__ (RedGifs is a Next.js app)
    const redGifsJson = (text: string) => {
      const found: string[] = [];
      try {
        this.extractRedGifsFromJson(JSON.parse(text || '{}'), found);
      } catch { /* malformed JSON */ }
      return found;
    };
    const nextDataEl = document.getElementById('__NEXT_DATA__');
    if (nextDataEl) candidates.push(...this.fromScript(nextDataEl, 'redgifs-json', redGifsJson));

    // 5. Scan inline scripts for CDN URLs
    const cdnPattern = /https?:\/\/(?:thumbs\d*|files|giant)\.redgifs\.com\/[^\s"'<>\\]*\.(?:mp4|webm)(?:\?[^\s"'<>\\]*)?/gi;
    document.querySelectorAll('script').forEach((script) => {
      if (script.id === '__NEXT_DATA__') return;
      candidates.push(...this.fromScript(script, 'redgifs', text => text.length < 30 ? []
        : [...text.matchAll(cdnPattern)].map(m => m[0].replace(/\\u0026/g, '&').replace(/\\\//g, '/'))));
    });

    // 6. Scan <script type="application/json"> and ld+json for CDN URLs
    document.querySelectorAll('script[type="application/json"], script[type="application/ld+json"]').forEach((el) => {
      if (el.id !== '__NEXT_DATA__') candidates.push(...this.fromScript(el, 'redgifs-json', redGifsJson));
    });

    // 7. Scan <a> links pointing to CDN videos
    document.querySelectorAll('a[href]').forEach((a) => {
      const href = linkHref(a);
      if (this.isRedGifsCdnUrl(href)) {
        candidates.push(href);
      }
    });

    // -- Group by GIF slug, pick best quality per slug --
    const bySlug = new Map<string, string[]>();
    const ungrouped: string[] = [];

    for (const url of candidates) {
      const slug = this.extractRedGifsSlug(url);
      if (slug) {
        if (!bySlug.has(slug)) bySlug.set(slug, []);
        bySlug.get(slug)!.push(url);
      } else {
        ungrouped.push(url);
      }
    }

    const singleVideo = bySlug.size === 1;
    for (const [, group] of bySlug) {
      const best = this.pickBestRedGifsQuality(group);
      urls.add(best);
      if (singleVideo && ogImage && !this.videoThumbnails.has(best)) {
        this.videoThumbnails.set(best, ogImage);
      }
    }
    for (const url of ungrouped) urls.add(url);
  }

  /** Check if a URL points to a RedGifs CDN media file. */
  private isRedGifsCdnUrl(url: string): boolean {
    return /(?:thumbs\d*|files|giant)\.redgifs\.com\/.*\.(?:mp4|webm)/i.test(url);
  }

  /** Extract GIF slug from a RedGifs CDN URL for grouping duplicates. */
  private extractRedGifsSlug(url: string): string | null {
    const match = url.match(/(?:thumbs\d*|files|giant)\.redgifs\.com\/([^/.?]+)/i);
    if (!match) return null;
    return match[1].replace(/[-_](?:mobile|small|silent)$/i, '').toLowerCase();
  }

  /** Pick the best quality URL from a group of RedGifs CDN URLs for the same GIF. */
  private pickBestRedGifsQuality(candidates: string[]): string {
    let best = candidates[0];
    let bestScore = -1;
    for (const url of candidates) {
      let score = 0;
      if (!/-(?:mobile|small)\./i.test(url)) score += 10; // HD
      if (/\.mp4/i.test(url)) score += 1; // prefer mp4 over webm
      if (score > bestScore) { bestScore = score; best = url; }
    }
    return best;
  }

  /**
   * Recursively walk JSON data to find RedGifs CDN video URLs.
   * Recognizes the RedGifs API shape: { urls: { hd, sd, poster, thumbnail } }.
   */
  private extractRedGifsFromJson(data: unknown, out: string[]): void {
    if (!data || typeof data !== 'object') {
      if (typeof data === 'string' && this.isRedGifsCdnUrl(data)) {
        out.push(data);
      }
      return;
    }
    if (Array.isArray(data)) {
      for (const item of data) this.extractRedGifsFromJson(item, out);
      return;
    }
    const obj = data as Record<string, unknown>;

    // Recognize RedGifs API shape: { urls: { hd, sd, poster, thumbnail, vthumbnail } }
    if (obj['urls'] && typeof obj['urls'] === 'object') {
      const u = obj['urls'] as Record<string, unknown>;
      for (const key of ['hd', 'sd', 'vthumbnail']) {
        if (typeof u[key] === 'string' && this.isRedGifsCdnUrl(u[key] as string)) {
          out.push(u[key] as string);
        }
      }
      // Map poster/thumbnail to HD URL for thumbnail display
      const hdUrl = typeof u['hd'] === 'string' ? (u['hd'] as string) : null;
      if (hdUrl) {
        for (const key of ['poster', 'thumbnail']) {
          const thumb = typeof u[key] === 'string' ? (u[key] as string) : null;
          if (thumb && thumb.startsWith('http') && !this.videoThumbnails.has(hdUrl)) {
            this.videoThumbnails.set(hdUrl, thumb);
          }
        }
      }
    }

    for (const value of Object.values(obj)) {
      this.extractRedGifsFromJson(value, out);
    }
  }

  // ---------------------------------------------------------------------------
  // Twitter / X video detection
  // ---------------------------------------------------------------------------

  /** The hidden store tw-interceptor.js writes the video files X's API names into (also read by xArchive.ts). */
  static readonly TW_STORE_ID = '__gallery_tw_videos';
  /** The hidden store tw-interceptor.js writes each post's media into, as X's API names it (read by xArchive.ts). */
  static readonly TW_POST_STORE_ID = '__gallery_tw_posts';
  private static readonly TW_THUMB_STORE_ID = '__gallery_tw_thumbnails';

  /**
   * Ensure the hidden store element exists for reading video URLs captured by
   * the MAIN-world tw-interceptor.js script (declared in manifest.json).
   * The interceptor hooks fetch/XHR in the page context and writes URLs here.
   */
  private ensureTwitterStore(): void {
    if (!document.getElementById(GalleryEngine.TW_STORE_ID)) {
      const store = document.createElement('textarea');
      store.id = GalleryEngine.TW_STORE_ID;
      store.style.display = 'none';
      document.body.appendChild(store);
    }
    // Also ensure thumbnail store exists
    if (!document.getElementById(GalleryEngine.TW_THUMB_STORE_ID)) {
      const thumbStore = document.createElement('textarea');
      thumbStore.id = GalleryEngine.TW_THUMB_STORE_ID;
      thumbStore.style.display = 'none';
      document.body.appendChild(thumbStore);
    }
  }

  /**
   * Link media to the tweet it appears in. Media is matched by ID, since the
   * page shows a different URL (size variant, blob: video) than the one collected.
   */
  private mapTwitterMediaToPosts(urls: Set<string>): void {
    const postsByMedia = new Map<string, string>();
    for (const tweet of document.querySelectorAll('article[data-testid="tweet"]')) {
      // The timestamp links to the tweet itself; other status links may be quotes or replies.
      const linked = parseTweetUrl(tweet.querySelector('time')?.closest('a')?.href ?? '');
      if (!linked) continue;
      // Kept as first seen: the counts change constantly, and each change would be a library write.
      if (!this.postDetails.has(linked.postUrl)) this.postDetails.set(linked.postUrl, GalleryEngine.readTweetDetails(tweet));
      for (const media of tweet.querySelectorAll('img, video')) {
        const src = media instanceof HTMLVideoElement ? media.poster : (media as HTMLImageElement).src;
        const id = GalleryEngine.extractTwMediaId(src);
        if (id && !postsByMedia.has(id)) postsByMedia.set(id, linked.postUrl);
      }
    }
    for (const url of urls) {
      const postUrl = postsByMedia.get(GalleryEngine.extractTwMediaId(url) ?? '');
      if (postUrl) this.videoPostUrls.set(url, postUrl);
    }
  }

  /**
   * A video's poster is the video's picture, on its card (`videoThumbnails`), not a picture listed beside
   * it: X draws it as an image of its own (a player not mounted yet, a tile of a media grid), which the
   * scan of images finds in whatever size the page shows. Told by the video's id, which every address of
   * its poster carries. A video whose file isn't known keeps its poster listed: it is all there is of it.
   */
  private absorbTwitterPosters(urls: Set<string>): void {
    const videos = new Set([...urls, ...this.collectedUrls].filter(isVideoUrl).map(url => GalleryEngine.extractTwVideoId(url)));
    const isPoster = (url: string) => !isVideoUrl(url) && videos.has(GalleryEngine.extractTwVideoId(url) ?? '');
    for (const url of urls) if (isPoster(url)) urls.delete(url);
    // Listed by an earlier scan, before X's answer named the video: taken back, here and in the library.
    const listed = this.collectedUrls.filter(isPoster);
    if (!listed.length) return;
    listed.forEach(url => this.withdrawn.add(url));
    this.collectedUrls = this.collectedUrls.filter(url => !isPoster(url));
  }

  /** The text, date, author picture and counts a tweet shows, on a timeline as well as on its own page. */
  static readTweetDetails(tweet: Element): TweetDetails {
    // A post it quotes has its own text, date and author inside it: the first not in a quote is the tweet's.
    const own = <T extends Element>(selector: string) => [...tweet.querySelectorAll<T>(selector)].find(el => !isQuoted(tweet, el));
    const caption = own<HTMLElement>('[data-testid="tweetText"]')?.innerText.trim();
    const postedAt = own<HTMLTimeElement>('time')?.dateTime;
    const avatarUrl = own<HTMLImageElement>('[data-testid="Tweet-User-Avatar"] img')?.src;
    // The action bar spells the counts out in full: "419 replies, 13861 reposts, 230117 likes, ...".
    const counts = tweet.querySelector('[role="group"][aria-label]')?.getAttribute('aria-label') ?? '';
    const count = (name: string) => {
      const match = counts.match(new RegExp(`([\\d,.]+)\\s+${name}`, 'i'));
      return match ? Number(match[1].replace(/[,.]/g, '')) : undefined;
    };
    const details: TweetDetails = { caption, postedAt, avatarUrl, likes: count('likes?'), reposts: count('reposts?') };
    // Only what the tweet has, so empty fields don't end up in the saved data.
    return Object.fromEntries(Object.entries(details).filter(([, value]) => value !== undefined && value !== ''));
  }

  /** Scan Twitter/X-specific elements to find video URLs behind blob: sources. */
  private scanTwitterVideos(urls: Set<string>): void {
    // Ensure the store element exists (tw-interceptor.js writes URLs here)
    this.ensureTwitterStore();

    // -- Collect all candidate video URLs from every source --
    const candidates: string[] = [];

    // 1. Read intercepted video URLs from the hidden store
    const store = document.getElementById(GalleryEngine.TW_STORE_ID) as HTMLTextAreaElement | null;
    if (store?.value) {
      for (const line of store.value.split('\n')) {
        if (line && line.startsWith('http')) candidates.push(line);
      }
    }

    // 1b. Read intercepted thumbnail URLs from the hidden thumbnail store
    const thumbStore = document.getElementById(GalleryEngine.TW_THUMB_STORE_ID) as HTMLTextAreaElement | null;
    if (thumbStore?.value) {
      for (const line of thumbStore.value.split('\n')) {
        if (line && line.includes('twimg.com')) {
          const id = GalleryEngine.extractTwVideoId(line);
          if (id && !this.postersByVideoId.has(id)) {
            const fullThumb = line.includes('name=')
              ? line.replace(/([?&])name=[^&]*/i, '$1name=orig')
              : line;
            this.postersByVideoId.set(id, fullThumb);
          }
        }
      }
    }

    // 2. Collect poster images from <video> elements → postersByVideoId map
    document.querySelectorAll('video').forEach((video) => {
      const poster = video.poster || video.getAttribute('poster');
      if (poster && poster.startsWith('http') && poster.includes('twimg.com')) {
        const fullPoster = poster.includes('name=')
          ? poster.replace(/([?&])name=[^&]*/i, '$1name=orig')
          : poster;
        const id = GalleryEngine.extractTwVideoId(fullPoster);
        if (id) this.postersByVideoId.set(id, fullPoster);
      }
    });

    // 2b. Scan <img> elements for Twitter video thumbnails (shown before autoplay)
    // These are often in the same container as the video element
    document.querySelectorAll('img').forEach((img) => {
      // Check src, data-src, and any other common lazy-loading attributes
      const src = img.src || img.getAttribute('src') || img.dataset.src ||
                   img.dataset.originalSrc || img.getAttribute('data-src') || '';
      if (!src || !src.includes('twimg.com')) return;

      // Check if this is a Twitter video thumbnail URL
      // Patterns: amplify_video_thumb, tweet_video_thumb, ext_tw_video_thumb
      const isThumbnail = /amplify_video_thumb|tweet_video_thumb|ext_tw_video_thumb/i.test(src);
      if (!isThumbnail) return;

      // Get full-size version of thumbnail
      const fullThumb = src.includes('name=')
        ? src.replace(/([?&])name=[^&]*/i, '$1name=orig')
        : src;

      const id = GalleryEngine.extractTwVideoId(fullThumb);
      if (id && !this.postersByVideoId.has(id)) {
        this.postersByVideoId.set(id, fullThumb);
      }
    });

    // 2c. Scan CSS background images for Twitter video thumbnails
    document.querySelectorAll('[style*="background"]').forEach((el) => {
      const style = el.getAttribute('style');
      if (!style) return;
      // Extract background-image URLs
      const bgUrlMatch = style.match(/background(?:-image)?:\s*url\(['"]?([^'"()]+)['"]?\)/i);
      if (!bgUrlMatch) return;
      const bgUrl = bgUrlMatch[1];
      if (!bgUrl.includes('twimg.com')) return;

      // Check if this is a Twitter video thumbnail URL
      const isThumbnail = /amplify_video_thumb|tweet_video_thumb|ext_tw_video_thumb/i.test(bgUrl);
      if (!isThumbnail) return;

      const id = GalleryEngine.extractTwVideoId(bgUrl);
      if (id && !this.postersByVideoId.has(id)) {
        const fullThumb = bgUrl.includes('name=')
          ? bgUrl.replace(/([?&])name=[^&]*/i, '$1name=orig')
          : bgUrl;
        this.postersByVideoId.set(id, fullThumb);
      }
    });

    // 2d. Check data attributes on video elements and their containers for poster URLs
    document.querySelectorAll('video').forEach((video) => {
      // Check data-poster and other common data attributes
      const dataPoster = video.dataset.poster || video.dataset.posterUrl || video.dataset.thumbnail;
      if (dataPoster && dataPoster.includes('twimg.com')) {
        const fullPoster = dataPoster.includes('name=')
          ? dataPoster.replace(/([?&])name=[^&]*/i, '$1name=orig')
          : dataPoster;
        const id = GalleryEngine.extractTwVideoId(fullPoster);
        if (id && !this.postersByVideoId.has(id)) {
          this.postersByVideoId.set(id, fullPoster);
        }
      }

      // Check parent container (up to 5 levels) for poster in data attributes
      let parent: Element | null = video.parentElement;
      for (let i = 0; i < 5 && parent; i++) {
        // Check all attributes on parent for twimg.com URLs
        for (const attr of Array.from(parent.attributes)) {
          const val = attr.value;
          if (val && val.includes('twimg.com') && /amplify_video_thumb|tweet_video_thumb|ext_tw_video_thumb/i.test(val)) {
            const id = GalleryEngine.extractTwVideoId(val);
            if (id && !this.postersByVideoId.has(id)) {
              const fullPoster = val.includes('name=')
                ? val.replace(/([?&])name=[^&]*/i, '$1name=orig')
                : val;
              this.postersByVideoId.set(id, fullPoster);
            }
          }
        }

        // Also check for img children of this parent that might be the poster
        parent.querySelectorAll('img').forEach((img) => {
          const src = img.src || img.getAttribute('src') || img.dataset.src || img.dataset.originalSrc || '';
          if (src && src.includes('twimg.com') && /amplify_video_thumb|tweet_video_thumb|ext_tw_video_thumb/i.test(src)) {
            const id = GalleryEngine.extractTwVideoId(src);
            if (id && !this.postersByVideoId.has(id)) {
              const fullThumb = src.includes('name=')
                ? src.replace(/([?&])name=[^&]*/i, '$1name=orig')
                : src;
              this.postersByVideoId.set(id, fullThumb);
            }
          }
        });

        parent = parent.parentElement;
      }
    });

    // 3. Scan inline scripts for video.twimg.com URLs (initial page data)
    document.querySelectorAll('script').forEach((el) => candidates.push(...this.fromScript(el, 'twitter-videos', (text) => {
      const found: string[] = [];
      if (!text.includes('video.twimg.com')) return found;

      let idx = 0;
      while (true) {
        const p = text.indexOf('video.twimg.com', idx);
        if (p === -1) break;
        let start = p;
        while (start > 0 && text.charCodeAt(start - 1) > 32
          && text[start - 1] !== '"' && text[start - 1] !== "'") start--;
        let end = p + 15;
        while (end < text.length && text.charCodeAt(end) > 32
          && text[end] !== '"' && text[end] !== "'") end++;
        const raw = text.substring(start, end);
        if (raw.includes('.mp4')) {
          const url = raw.replace(/\\\//g, '/').replace(/\\u0026/g, '&').replace(/&amp;/g, '&');
          if (url.startsWith('http')) found.push(url);
        }
        idx = end;
      }
      return found;
    })));

    // 3b. Scan inline scripts for pbs.twimg.com thumbnail URLs (posters are kept, so each script is read once)
    document.querySelectorAll('script').forEach((el) => this.fromScript(el, 'twitter-posters', (text) => {
      if (!text.includes('pbs.twimg.com')) return;

      // Match both amplify_video_thumb and tweet_video_thumb patterns
      const thumbPatterns = [
        /https?:[^"'\\]*pbs\.twimg\.com[^"'\\]*amplify_video_thumb[^"'\\]*/gi,
        /https?:[^"'\\]*pbs\.twimg\.com[^"'\\]*tweet_video_thumb[^"'\\]*/gi,
        /https?:[^"'\\]*pbs\.twimg\.com[^"'\\]*ext_tw_video_thumb[^"'\\]*/gi,
      ];

      for (const pattern of thumbPatterns) {
        let match: RegExpExecArray | null;
        while ((match = pattern.exec(text)) !== null) {
          let url = match[0];
          // Clean up escaped characters
          url = url.replace(/\\\//g, '/').replace(/\\u0026/g, '&').replace(/&amp;/g, '&');
          if (url.includes('twimg.com')) {
            const id = GalleryEngine.extractTwVideoId(url);
            if (id && !this.postersByVideoId.has(id)) {
              const fullThumb = url.includes('name=')
                ? url.replace(/([?&])name=[^&]*/i, '$1name=orig')
                : url;
              this.postersByVideoId.set(id, fullThumb);
            }
          }
        }
      }
    }));

    // 3c. Scan JSON script tags and window objects for thumbnail URLs
    // Twitter often stores media metadata in <script type="application/json"> or window.__INITIAL_STATE__
    this.scanJsonForThumbnails();

    // 4. Scan <a> links and <source> elements
    document.querySelectorAll('a[href]').forEach((a) => {
      const href = linkHref(a);
      if (href.includes('video.twimg.com') && /\.mp4/i.test(href)) {
        candidates.push(href);
      }
    });
    document.querySelectorAll('source[src]').forEach((source) => {
      const src = source.getAttribute('src') || '';
      if (src.includes('video.twimg.com') && /\.mp4/i.test(src)) {
        candidates.push(src);
      }
    });

    // -- Deduplicate: group by video ID, keep highest resolution --
    const bestByKey = new Map<string, { url: string; pixels: number }>();
    const ungrouped: string[] = [];

    for (const url of candidates) {
      const key = GalleryEngine.extractTwVideoId(url);
      if (!key) {
        ungrouped.push(url);
        continue;
      }
      const pixels = GalleryEngine.parseTwResolution(url);
      const existing = bestByKey.get(key);
      if (!existing || pixels > existing.pixels) {
        bestByKey.set(key, { url, pixels });
      }
    }

    // Add best-resolution URLs to the result set
    for (const [key, { url }] of bestByKey) {
      urls.add(url);
      // Map video URL → poster thumbnail
      const poster = this.postersByVideoId.get(key);
      if (poster) this.videoThumbnails.set(url, poster);
    }
    for (const url of ungrouped) {
      urls.add(url);
    }
  }

  // ---------------------------------------------------------------------------
  // Twitter video helpers
  // ---------------------------------------------------------------------------

  /**
   * Extract a stable video identifier from a Twitter video or poster URL.
   * Works for both video.twimg.com and pbs.twimg.com URLs.
   *
   *   video.twimg.com/amplify_video/12345/vid/…  → "12345"
   *   pbs.twimg.com/amplify_video_thumb/12345/…  → "12345"
   *   video.twimg.com/tweet_video/AbCd.mp4       → "tw_AbCd"
   */
  static extractTwVideoId(url: string): string | null {
    // Numeric-ID types: amplify_video, ext_tw_video (and their _thumb variants)
    const numId = url.match(
      /(?:amplify_video(?:_thumb)?|ext_tw_video(?:_thumb)?)\/(\d+)/,
    );
    if (numId) return numId[1];

    // tweet_video / tweet_video_thumb — filename is the key
    const twVid = url.match(/tweet_video(?:_thumb)?\/([^/.?]+)/);
    if (twVid) return 'tw_' + twVid[1];

    return null;
  }

  /** Identify Twitter media across its variants: a video with its poster, or an image at any size. */
  static extractTwMediaId(url: string): string | null {
    return GalleryEngine.extractTwVideoId(url) ?? url.match(/pbs\.twimg\.com\/media\/([^/.?]+)/)?.[1] ?? null;
  }

  /** Scan JSON data for Twitter video thumbnails */
  private scanJsonForThumbnails(): void {
    // Helper to extract URLs from a string or object
    const extractUrls = (data: any, urls: Set<string>) => {
      if (typeof data === 'string') {
        // Check if this string contains a twimg.com URL
        if (data.includes('twimg.com') && /amplify_video_thumb|tweet_video_thumb|ext_tw_video_thumb/i.test(data)) {
          urls.add(data);
        }
      } else if (typeof data === 'object' && data !== null) {
        for (const value of Object.values(data)) {
          extractUrls(value, urls);
        }
      }
    };

    const foundUrls = new Set<string>();

    // 1. Scan <script type="application/json"> or <script type="application/ld+json">
    document.querySelectorAll('script[type="application/json"], script[type="application/ld+json"]').forEach((el) => {
      this.fromScript(el, 'twitter-json', (text) => {
        const found = new Set<string>();
        try {
          extractUrls(JSON.parse(text || '{}'), found);
        } catch {
          // Invalid JSON, skip
        }
        return found;
      }).forEach(url => foundUrls.add(url));
    });

    // 2. Scan window object for common Twitter state objects
    const windowKeys = [
      '__INITIAL_STATE__',
      '__STATE__',
      '__MEDIA__',
      '___INITIAL_STATE__',  // Extra underscores sometimes used
      '__INITIAL_DATA__',
    ];

    for (const key of windowKeys) {
      if ((window as any)[key]) {
        try {
          extractUrls((window as any)[key], foundUrls);
        } catch {
          // Access error, skip
        }
      }
    }

    // 3. Also check for Twitter-specific objects
    if ((window as any).__twitterData) {
      try {
        extractUrls((window as any).__twitterData, foundUrls);
      } catch {}
    }

    // 4. Process all found URLs
    for (const url of foundUrls) {
      if (url.includes('twimg.com')) {
        const id = GalleryEngine.extractTwVideoId(url);
        if (id && !this.postersByVideoId.has(id)) {
          const fullThumb = url.includes('name=')
            ? url.replace(/([?&])name=[^&]*/i, '$1name=orig')
            : url;
          this.postersByVideoId.set(id, fullThumb);
        }
      }
    }
  }

  /** Parse WxH resolution from a Twitter video URL path and return pixel count. */
  static parseTwResolution(url: string): number {
    const m = url.match(/\/(\d+)x(\d+)\//);
    if (m) return parseInt(m[1], 10) * parseInt(m[2], 10);
    return 0;
  }
}
