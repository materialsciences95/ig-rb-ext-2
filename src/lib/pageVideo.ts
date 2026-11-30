// The video a page is about: the one its title belongs to, ahead of the thumbnails of other
// videos and whatever plays beside it. Read from what the page says of itself (og:video, a
// JSON-LD VideoObject), from its largest player (a video element, or another site's player in a
// frame), and from the players its scripts set up (JW Player, video.js, Flowplayer, hls.js, …).
// A stream the player loaded (an HLS or DASH playlist) comes from the browser's own record of
// what the page loaded. Nothing is requested.
//
// YouTube is not read here: its pages are handled by their addresses (GalleryEngine.scanYouTube).

import { pageKey, youTubeId, youTubeThumbnail } from './youtube';
import type { LibraryItem } from './library/model';

/** A plain video file, which the browser can download as it is. */
const VIDEO_FILE = /\.(mp4|webm|mov|m4v)\/?(\?|#|$)/i;
/** A stream's playlist (HLS, DASH): the player assembles the video from it. */
const STREAM = /\.(m3u8|mpd)(\?|#|$)/i;
export const isStreamUrl = (url = '') => STREAM.test(url);
/** A file named by its type rather than its extension (TikTok's `…/?…&mime_type=video_mp4&…`). */
const TYPED_VIDEO_FILE = /[?&]mime_type=video_mp4(&|#|$)/i;
export const isVideoFile = (url = '') => VIDEO_FILE.test(url) || TYPED_VIDEO_FILE.test(url);
const isWebUrl = (url = '') => /^https?:\/\//i.test(url);

/** What a page's video card can do with it: download a file, follow a stream, or only ask yt-dlp of the page. */
export type VideoKind = 'file' | 'stream' | 'player';

/** What is known of a page's video. Each address only when the page told it. */
export interface PageVideo {
  /** A plain file the browser can download. */
  file?: string;
  /** A stream's playlist (.m3u8, .mpd). */
  stream?: string;
  /** Another site's player it plays in (an embed's page), which yt-dlp can be asked about. */
  player?: string;
  /** A picture of it: the page's, its player's poster, the share image. */
  cover?: string;
  title?: string;
  /** Where it was found, for the log: declared, player, frame, script, loaded. */
  from: string[];
}

/** The page's video as its card has it: an address that stays its key, and the rest of the item. */
export interface PageVideoItem {
  fields: Partial<LibraryItem>;
  /** Its file, stream and cover: on its item, not listed on their own. */
  absorbed: string[];
}

// A player this large can be what the page is about, or on a narrow screen one nearly as wide as it
// (a phone's full-width player); smaller ones are previews, adverts and players beside the content.
const PLAYER_MIN = { width: 400, height: 225 };
const NARROW = { share: 0.8, height: 180 };
// A second player at least this share of the largest one's size leaves it open which is the page's.
const RIVAL_SHARE = 0.8;

// Other sites' players, by the address of their frame.
const EMBED = new RegExp([
  String.raw`(www\.)?youtube(-nocookie)?\.com/embed/`, String.raw`player\.vimeo\.com/video/`, String.raw`(www\.)?dailymotion\.com/embed/`,
  String.raw`geo\.dailymotion\.com/player`, String.raw`(iframe|player)\.mediadelivery\.net/`, String.raw`fast\.wistia\.(net|com)/embed/`,
  String.raw`players\.brightcove\.net/`, String.raw`(cdn\.jwplayer|content\.jwplatform)\.com/players/`, String.raw`streamable\.com/[eos]/`,
  String.raw`rumble\.com/embed/`, String.raw`ok\.ru/videoembed/`, String.raw`vk\.com/video_ext`, String.raw`(player|clips)\.twitch\.tv`,
  String.raw`(www\.)?loom\.com/embed/`, String.raw`odysee\.com/\$/embed/`, String.raw`(www\.)?bitchute\.com/embed/`, String.raw`(www\.)?redgifs\.com/ifr/`,
  String.raw`(www\.)?facebook\.com/plugins/video`, String.raw`embed\.ted\.com/`, String.raw`iframe\.videodelivery\.net/`, String.raw`[\w-]+\.cloudflarestream\.com/`,
  String.raw`(video\.wordpress|videopress)\.com/embed/`, String.raw`play\.vidyard\.com/`, String.raw`(embed|player)\.api\.video/`, String.raw`player\.mux\.com/`,
  String.raw`(videos\.)?sproutvideo\.com/embed/`, String.raw`player\.cloudinary\.com/`, String.raw`(www\.)?tiktok\.com/embed/`, String.raw`streamja\.com/embed/`,
].map(host => `^https?://${host}`).join('|'), 'i');
// Any other frame whose address says it is a player, shown with a video's proportions.
const EMBED_PATH = /\/(embed|player|videoembed|e)\b|[?&](video|v)id=/i;

/**
 * What a frame's address is: another site's player (a known one, or one whose address says
 * so and is shown with a video's proportions: not an advert's 300×250).
 */
export function isPlayerFrame(src: string, width: number, height: number): boolean {
  if (!isWebUrl(src)) return false;
  if (EMBED.test(src)) return true;
  const ratio = width / height;
  return EMBED_PATH.test(new URL(src).pathname + new URL(src).search) && ratio > 1.25 && ratio < 2.5;
}

/** Puts an address where it belongs: a stream, a file, or (with `page`) a player page; the first of each stays. */
function place(video: PageVideo, url: string | undefined, page = false): void {
  if (!url || !isWebUrl(url)) return;
  if (isStreamUrl(url)) video.stream ??= url;
  else if (VIDEO_FILE.test(url) || !page) video.file ??= url;
  else video.player ??= url;
}

const isVideoObject = (value: unknown): value is Record<string, unknown> => {
  if (!value || typeof value !== 'object') return false;
  const type = (value as Record<string, unknown>)['@type'];
  return (Array.isArray(type) ? type : [type]).includes('VideoObject');
};
const firstText = (value: unknown): string | undefined => {
  const first = Array.isArray(value) ? value[0] : value;
  if (typeof first === 'string') return first;
  return first && typeof first === 'object' && typeof (first as { url?: unknown }).url === 'string' ? (first as { url: string }).url : undefined;
};

/**
 * The video a JSON-LD block declares as the page's: a VideoObject at its top level or in its
 * `@graph`, or a page's own `video`. One listed in an ItemList (related videos) is not the page's.
 */
export function jsonLdVideo(data: unknown): { contentUrl?: string; embedUrl?: string; thumbnail?: string; name?: string } | undefined {
  const top = (Array.isArray(data) ? data : [data]).flatMap(entry =>
    entry && typeof entry === 'object' && Array.isArray((entry as { '@graph'?: unknown })['@graph']) ? (entry as { '@graph': unknown[] })['@graph'] : [entry]);
  const candidates = top.flatMap(entry => {
    if (isVideoObject(entry)) return [entry];
    const own = entry && typeof entry === 'object' ? (entry as { video?: unknown }).video : undefined;
    const first = Array.isArray(own) ? own[0] : own;
    return first && typeof first === 'object' && (isVideoObject(first) || !(first as Record<string, unknown>)['@type']) ? [first as Record<string, unknown>] : [];
  });
  const video = candidates[0];
  if (!video) return undefined;
  const text = (field: string) => firstText(video[field]);
  return { contentUrl: text('contentUrl'), embedUrl: text('embedUrl'), thumbnail: text('thumbnailUrl') ?? text('thumbnail'), name: text('name') };
}

// A script that sets up a player names the player.
const PLAYER_SCRIPT = /jwplayer|videojs|video\.js|flowplayer|clappr|loadsource|new hls\b|hls\.js|fluidplayer|plyr|mediaelement|playerjs|dashjs|dash\.js|shaka|fp_?player|player\.setup|\.setup\(\s*\{/i;
// Addresses of media in a script: absolute, with JSON's `\/` escapes too.
const SCRIPT_MEDIA = /https?:(?:\\?\/){2}[^\s"'<>]+?\.(?:m3u8|mpd|mp4|webm|mov|m4v)(?:\?[^\s"'<>]*)?(?=["'\s,)\\]|$)/gi;
// Or relative, as a player's setting: file: "/videos/a.mp4".
const SCRIPT_SETTING = /["']?(?:file|src|source|hls|dash|url|video_url|videoUrl|contentUrl)["']?\s*[:=]\s*["']([^"'\s]+?\.(?:m3u8|mpd|mp4|webm|mov|m4v)(?:\?[^"'\s]*)?)["']/gi;
const SCRIPT_IMAGE = /["']?(?:image|poster|thumbnail|preview_url|thumb)["']?\s*[:=]\s*["']([^"'\s]+?\.(?:jpe?g|png|webp|avif)(?:\?[^"'\s]*)?)["']/i;
const unescapeScript = (url: string) => url.replace(/\\\//g, '/').replace(/\\u0026/gi, '&').replace(/&amp;/g, '&');

/** The video a script that sets up a player names: its file and stream, and its picture. Nothing for other scripts. */
export function scriptVideo(text: string, base: string): Pick<PageVideo, 'file' | 'stream' | 'cover'> | undefined {
  if (!PLAYER_SCRIPT.test(text)) return undefined;
  const resolve = (url: string) => { try { return new URL(unescapeScript(url), base).href; } catch { return undefined; } };
  const found: PageVideo = { from: [] };
  for (const [url] of text.matchAll(SCRIPT_MEDIA)) place(found, resolve(url));
  for (const [, url] of text.matchAll(SCRIPT_SETTING)) place(found, resolve(url));
  if (!found.file && !found.stream) return undefined;
  const image = text.match(SCRIPT_IMAGE)?.[1];
  return { file: found.file, stream: found.stream, ...(image ? { cover: resolve(image) } : {}) };
}

/** What kind of video an item is, by the addresses it carries: a file, a stream, or only a player. */
export function videoKind(item: Pick<LibraryItem, 'mediaUrl' | 'directUrls' | 'isVideo'>): VideoKind {
  const urls = [...item.directUrls ?? [], ...item.isVideo ? [item.mediaUrl] : []];
  return urls.some(isVideoFile) ? 'file' : urls.some(isStreamUrl) ? 'stream' : 'player';
}

/** What a page's video card says it is, and what that lets it do. */
export const VIDEO_KINDS: Record<VideoKind, { label: string; hint: string }> = {
  file: { label: 'direct file', hint: 'The page names the video\'s file: download saves it as it is, copy gives its address' },
  stream: { label: 'stream', hint: 'The page plays a stream (an HLS or DASH playlist): its link plays in VLC, and download joins it into one file through yt-dlp' },
  player: { label: 'player only', hint: 'The page plays it in its own player and names no file: get link and download video ask yt-dlp about the page' },
};

/**
 * Whether an item is the video of this page (`page` as `pageKey` has it): the one the page plays,
 * not one it suggests. A YouTube video's page, or an item found as its page's video (`pageVideo`).
 */
export const isPageVideo = (item: Pick<LibraryItem, 'linkUrl' | 'pageVideo'>, page: string) =>
  (item.pageVideo || !!youTubeId(page)) && !!item.linkUrl && pageKey(item.linkUrl) === page;

// ---------------------------------------------------------------------------
// Reading the page
// ---------------------------------------------------------------------------

// What can make a page's video known or change it: a player, a frame, a declaration, a player's setup.
const PLAYER_SELECTOR = 'video, video-js, iframe, source, script:not([src]), meta[property^="og:video"]';

/** Whether a DOM change could show, change or declare the page's video. */
export function touchesPlayer(mutation: MutationRecord): boolean {
  if (mutation.type === 'attributes') return (mutation.target as Element).matches?.('video, video-js, iframe, source') ?? false;
  return [...mutation.addedNodes].some(node => node instanceof Element && (node.matches(PLAYER_SELECTOR) || !!node.querySelector(PLAYER_SELECTOR)));
}

const meta = (...names: string[]) => names.map(name =>
  document.querySelector<HTMLMetaElement>(`meta[property="${name}"], meta[name="${name}"]`)?.content?.trim()).find(Boolean);
const absolute = (url?: string | null) => {
  if (!url) return undefined;
  try { return new URL(url, location.href).href; } catch { return undefined; }
};
const visibleSize = (element: Element) => {
  const { width, height } = element.getBoundingClientRect();
  const large = (width >= PLAYER_MIN.width && height >= PLAYER_MIN.height) || (width >= NARROW.share * window.innerWidth && height >= NARROW.height);
  return large ? { width, height } : null;
};

/** The video the page declares: its og:video (or Twitter's player), else a JSON-LD VideoObject. */
function declaredVideo(readJson: (script: HTMLScriptElement) => ReturnType<typeof jsonLdVideo>): PageVideo | undefined {
  const video: PageVideo = { from: [] };
  place(video, absolute(meta('og:video:secure_url', 'og:video:url', 'og:video')), true);
  place(video, absolute(meta('twitter:player:stream')));
  place(video, absolute(meta('twitter:player')), true);
  const declared = [...document.querySelectorAll<HTMLScriptElement>('script[type="application/ld+json"]')].map(readJson).find(Boolean);
  if (declared) {
    place(video, absolute(declared.contentUrl), true);
    place(video, absolute(declared.embedUrl), true);
    video.cover = absolute(declared.thumbnail);
    video.title = declared.name?.trim() || undefined;
  }
  return video.file || video.stream || video.player ? { ...video, from: ['declared'] } : undefined;
}

/**
 * The page's largest player: a video element or another site's player in a frame, shown at least
 * `PLAYER_MIN` (`NARROW` on a phone). None when another is nearly as large (a feed of videos is about none of them).
 */
function largestPlayer(): PageVideo | undefined {
  const players = [...document.querySelectorAll('video, video-js, iframe[src]')].flatMap(element => {
    const size = visibleSize(element);
    if (!size) return [];
    if (element instanceof HTMLIFrameElement && !isPlayerFrame(element.src, size.width, size.height)) return [];
    // video.js wraps the video element in its own: the outer one only when it holds none yet.
    if (element.localName === 'video-js' && element.querySelector('video')) return [];
    return [{ element, area: size.width * size.height }];
  }).sort((a, b) => b.area - a.area);
  const [largest, next] = players;
  if (!largest || (next && next.area >= RIVAL_SHARE * largest.area)) return undefined;
  const element = largest.element;
  if (element instanceof HTMLIFrameElement) {
    const id = youTubeId(element.src);
    return { player: element.src, ...(id ? { cover: youTubeThumbnail(id) } : {}), from: ['frame'] };
  }
  const video: PageVideo = { from: ['player'] };
  const own = element instanceof HTMLVideoElement ? element.currentSrc || element.src : '';
  // A blob: address is the player's own assembly of a stream: it names nothing outside the page.
  place(video, own);
  element.querySelectorAll('source').forEach(source => place(video, absolute(source.getAttribute('src'))));
  video.cover = absolute(element.getAttribute('poster'));
  return video;
}

/**
 * The page's video, or undefined when the page is about none: it declares none, shows no player
 * large enough to be the page's, and sets none up in its scripts. `streams`: the stream playlists
 * the page loaded, oldest first (a player loads its master playlist first). `readScript` reads a
 * script once (GalleryEngine.fromScript).
 */
export function findPageVideo(streams: string[], readScript: <T>(script: Element, step: string, read: (text: string) => T) => T): PageVideo | undefined {
  const declared = declaredVideo(script => readScript(script, 'json-ld', text => {
    try { return jsonLdVideo(JSON.parse(text)); } catch { return undefined; }
  }));
  const player = largestPlayer();
  const configured = [...document.scripts].filter(script => !script.src)
    .map(script => readScript(script, 'player-setup', text => scriptVideo(text, location.href))).find(Boolean);
  if (!declared && !player && !configured) return undefined;
  const video: PageVideo = { from: [] };
  for (const [found, from] of [[declared, 'declared'], [player, player?.from[0]], [configured, 'script']] as const) {
    if (!found) continue;
    video.from.push(from!);
    video.file ??= found.file;
    video.stream ??= found.stream;
    video.player ??= 'player' in found ? found.player : undefined;
    video.cover ??= found.cover;
  }
  if (!video.stream && !video.file && streams.length) {
    video.stream = streams[0];
    video.from.push('loaded');
  }
  video.cover ??= absolute(meta('og:image:secure_url', 'og:image', 'twitter:image'));
  video.title = declared?.title || meta('og:title') || document.title.trim() || undefined;
  return video;
}
