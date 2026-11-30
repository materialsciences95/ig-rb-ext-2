// Archive X: scrolls an X timeline (the user's bookmarks, a profile's likes, any list of posts) to its
// end and keeps every post it shows, as saved-items entries (LibraryItem; library/export.ts writes
// the JSON). One page action (PageActionsContext.tsx), from the user's click in the panel.
//
// X keeps only the posts near the screen in the page and drops the rest as it scrolls, so a post is
// read when it is added, when it changes (a picture loads) and once more when it is removed, which
// catches one dropped before the next frame. The page is scrolled only into what it has already laid
// out, so it never outruns X's loading; when X shows its "Something went wrong" banner, its Retry is
// pressed (a few times at most). Paused, it scrolls and presses nothing but still reads what the page
// shows, so the user can scroll by hand. Nothing is requested, written into the page or kept in it: what was
// read stays in this content script, for the page it was read on, so a second run there goes on with it.
import { GalleryEngine, isQuoted, parseTweetUrl, type TweetDetails } from './GalleryEngine';
import { srcsetCandidates } from './imageSizes';
import type { LibraryItem } from './library/model';
import { PauseControl } from './pauseControl';

const X_HOST = /(^|\.)(x|twitter)\.com$/i;
// Scrolled at most this share of a screen a frame.
const STEP = 0.95;
// Nothing new and nowhere to scroll this long: the end of the list.
const IDLE_END_MS = 20000;
// Stuck this long: look for X's error banner and press its Retry.
const RETRY_AFTER_MS = 1500;
const MAX_RETRIES = 5;
const PROGRESS_MS = 250;
// A frame this long after the one before: the tab was hidden (no frames run then), which is no wait for X.
const HIDDEN_GAP_MS = 1000;
const ERROR_TEXT = 'Something went wrong';

export type XListKind = 'bookmarks' | 'likes' | 'profile' | 'posts';

// Addresses of X's own pages that look like a profile's (x.com/<name>).
const X_ROUTES = new Set(['home', 'explore', 'notifications', 'messages', 'i', 'settings', 'search', 'compose', 'about', 'tos',
  'privacy', 'login', 'logout', 'signup', 'hashtag', 'intent', 'download', 'jobs', 'jf', 'communities', 'lists', 'premium']);
// A profile's timelines: its posts, its replies, its reposts, its media, its highlights, its articles.
const PROFILE_PATH = /^\/(\w{1,15})(\/(with_replies|reposts|media|highlights|articles))?$/;

/** The account whose timeline an X address shows (x.com/<name>, /with_replies, /media, …); null for any other page. */
export function xProfileName(url: string): string | null {
  let parsed: URL;
  try { parsed = new URL(url); } catch { return null; }
  const name = X_HOST.test(parsed.hostname) ? parsed.pathname.replace(/\/+$/, '').match(PROFILE_PATH)?.[1] : undefined;
  return name && !X_ROUTES.has(name.toLowerCase()) ? name : null;
}

/**
 * What an X page lists: the user's bookmarks (or a folder of them), their likes, an account's timeline, else posts; null off X.
 * X moved both under History (`/i/history` is the bookmarks, `/i/history/likes` the likes); the
 * older addresses (`/i/bookmarks`, `/<name>/likes`) are still known.
 */
export function xListKind(url: string): XListKind | null {
  let parsed: URL;
  try { parsed = new URL(url); } catch { return null; }
  if (!X_HOST.test(parsed.hostname)) return null;
  const path = parsed.pathname.replace(/\/+$/, '');
  if (/^\/i\/history\/likes$/.test(path) || /^\/\w{1,15}\/likes$/.test(path)) return 'likes';
  if (/^\/i\/history(\/bookmarks(\/\w+)?)?$/.test(path) || /^\/i\/bookmarks(\/\w+)?$/.test(path)) return 'bookmarks';
  return xProfileName(url) ? 'profile' : 'posts';
}

/**
 * The full size of a picture X shows (pbs.twimg.com): `name=orig` for its media and video posters,
 * whatever size the page asked for (`name=small`, `name=900x900`), and the older `/media/ID.jpg:large`
 * as `/media/ID?format=jpg&name=orig`. Any other address is left as it is.
 */
export function fullSizeTwimg(url: string): string {
  let parsed: URL;
  try { parsed = new URL(url); } catch { return url; }
  if (parsed.hostname !== 'pbs.twimg.com' || !/^\/(media|\w+_video_thumb)\//.test(parsed.pathname)) return url;
  const legacy = parsed.pathname.match(/^\/media\/([^/.:]+)\.(\w+)(:\w+)?$/);
  if (legacy) return `https://pbs.twimg.com/media/${legacy[1]}?format=${legacy[2]}&name=orig`;
  if (!parsed.searchParams.has('name')) return url;
  parsed.searchParams.set('name', 'orig');
  return parsed.href;
}

/** One media of a post, as its entry gives it. */
type Media = Pick<LibraryItem, 'mediaUrl' | 'isVideo' | 'thumbnailUrl' | 'linkUrl' | 'pageVideo'>;

interface Post {
  postUrl: string;
  username: string;
  details: TweetDetails;
  media: Media[];
}

/**
 * Reads one of tw-interceptor.js's stores in the page, each line once: `take` keeps what a line holds.
 * The interceptor appends to a store, so only the lines added since are read; a shorter store was
 * written again (to its cap), and is read again whole. The store is in the page, so the page could
 * write anything there: `take` checks what it keeps.
 */
function storeReader<T>(id: string, take: (line: string, into: Map<string, T>) => void): () => Map<string, T> {
  let read = { length: 0, kept: new Map<string, T>() };
  return () => {
    const text = (document.getElementById(id) as HTMLTextAreaElement | null)?.value ?? '';
    if (text.length < read.length) read = { length: 0, kept: new Map() };
    if (text.length > read.length) {
      for (const line of text.slice(read.length).split('\n')) take(line, read.kept);
      read.length = text.length;
    }
    return read.kept;
  };
}

const VIDEO_FILE = /^https:\/\/video\.twimg\.com\/[^\s"'<>]+\.mp4(\?|$)/;
const TWIMG = /^https:\/\/pbs\.twimg\.com\/[^\s"'<>]+$/;

// The video files X's API named to the player, the largest of each video.
const videoFiles = storeReader<string>(GalleryEngine.TW_STORE_ID, (url, files) => {
  if (!VIDEO_FILE.test(url)) return;
  const id = GalleryEngine.extractTwVideoId(url);
  const held = id && files.get(id);
  if (id && (!held || GalleryEngine.parseTwResolution(url) > GalleryEngine.parseTwResolution(held))) files.set(id, url);
});

/** One media of a post as X's API names it: a photo, a video or a GIF (`animated_gif`), its picture and, for a video or GIF, its largest file. */
interface ApiMedia { type: string; url: string; video?: string }

// Each post's own media as X's API answers named it (tw-interceptor.js's post store), by the post's id:
// what the post holds even when the page never drew it (its player not mounted, scrolled past in a frame).
const apiPosts = storeReader<ApiMedia[]>(GalleryEngine.TW_POST_STORE_ID, (line, posts) => {
  const [id, json] = line.split('\t');
  if (!/^\d+$/.test(id) || !json) return;
  let listed: unknown;
  try { listed = JSON.parse(json); } catch { return; }
  if (!Array.isArray(listed)) return;
  const media = listed.filter((item): item is ApiMedia => !!item && typeof item.type === 'string' && typeof item.url === 'string'
    && TWIMG.test(item.url) && (item.video === undefined || (typeof item.video === 'string' && VIDEO_FILE.test(item.video))))
    .map(({ type, url, video }) => ({ type, url, ...(video ? { video } : {}) }));
  if (media.length) posts.set(id, media);
});

/** The largest address an image offers (its srcset's widest), else the one it shows. */
function largest(img: HTMLImageElement): string {
  const offered = srcsetCandidates(img.getAttribute('srcset') ?? '', img.baseURI)
    .sort((a, b) => (b.width ?? b.density ?? 1) - (a.width ?? a.density ?? 1))[0]?.url;
  return offered ?? (img.currentSrc || img.src);
}

const isWeb = (url: string) => /^https:\/\//i.test(url);

/**
 * A video's entry: its file where one is known (a GIF's is at a fixed address; X's API names a video's
 * to the player), its poster beside it; else the poster at full size, standing for the video of the post.
 */
function videoMedia(poster: string, src: string, postUrl: string, files: Map<string, string>): Media | null {
  const id = GalleryEngine.extractTwVideoId(poster) ?? GalleryEngine.extractTwVideoId(src);
  const file = VIDEO_FILE.test(src) ? src
    : id?.startsWith('tw_') ? `https://video.twimg.com/tweet_video/${id.slice(3)}.mp4`
    : id ? files.get(id) : undefined;
  const thumbnail = isWeb(poster) ? fullSizeTwimg(poster) : '';
  if (file) return { mediaUrl: file, isVideo: true, ...(thumbnail ? { thumbnailUrl: thumbnail } : {}) };
  return thumbnail ? { mediaUrl: thumbnail, isVideo: false, thumbnailUrl: thumbnail, linkUrl: postUrl, pageVideo: true } : null;
}

/** What one media is, across the sizes and stand-ins of it: a picture's or video's id, else its address. */
const mediaKey = (media: Media) => GalleryEngine.extractTwMediaId(media.thumbnailUrl ?? media.mediaUrl) ?? media.mediaUrl;

/** A post's media as X's API named it (in the post's order), else none: its photos at full size, its videos' and GIFs' files with their posters. */
function apiMediaOf(postUrl: string): Media[] {
  const files = videoFiles();
  return (apiPosts().get(postUrl.split('/').pop() ?? '') ?? []).flatMap(({ type, url, video }): Media[] => {
    if (type !== 'photo') return [videoMedia(url, video ?? '', postUrl, files)].filter((media): media is Media => !!media);
    const full = fullSizeTwimg(url);
    return [{ mediaUrl: full, isVideo: false, ...(full !== url ? { thumbnailUrl: full.replace('name=orig', 'name=small') } : {}) }];
  });
}

/**
 * The pictures, videos and link previews of a post: those X's API named for it first, in its order,
 * then what the page shows besides (a link preview's picture, media the API answer didn't reach); not those of a post it quotes.
 */
function mediaOf(article: Element, postUrl: string): Media[] {
  const files = videoFiles();
  const found = new Map<string, Media>();
  const add = (media: Media | null) => {
    if (!media) return;
    const key = mediaKey(media);
    if (!found.has(key) || (media.isVideo && !found.get(key)!.isVideo)) found.set(key, media);
  };
  apiMediaOf(postUrl).forEach(add);
  const elements = article.querySelectorAll('[data-testid="tweetPhoto"] img, video, img[src*="_video_thumb/"], [data-testid^="card."] img');
  for (const element of elements) {
    if (isQuoted(article, element)) continue;
    if (element instanceof HTMLVideoElement) {
      add(videoMedia(element.poster, element.currentSrc || element.src, postUrl, files));
      continue;
    }
    const img = element as HTMLImageElement;
    const shown = img.currentSrc || img.src;
    if (!isWeb(shown) || /profile_images|emoji/i.test(shown)) continue;
    if (/_video_thumb\//.test(shown)) {
      add(videoMedia(shown, '', postUrl, files));
      continue;
    }
    const full = /pbs\.twimg\.com\/media\//.test(shown) ? fullSizeTwimg(shown) : largest(img);
    add({ mediaUrl: full, isVideo: false, ...(full !== shown ? { thumbnailUrl: shown } : {}) });
  }
  return [...found.values()];
}

/** The post an article shows: the one its own date links to, not a quoted post's. */
function tweetOf(article: Element): ReturnType<typeof parseTweetUrl> {
  const time = [...article.querySelectorAll('a[href*="/status/"] time')].find(el => !isQuoted(article, el));
  return parseTweetUrl((time?.closest('a') as HTMLAnchorElement | null)?.href ?? '');
}

/** A post as an article shows it now; null for an article that is no post (an ad without a link, a placeholder). */
export function readPost(article: Element): Post | null {
  const tweet = tweetOf(article);
  if (!tweet) return null;
  return { ...tweet, details: GalleryEngine.readTweetDetails(article), media: mediaOf(article, tweet.postUrl) };
}

/**
 * The video an element of X's page shows, as the entry + saves (ThumbnailSaver.tsx): a player, or the
 * picture X draws for a video (a `…_video_thumb/` address: a player not mounted yet, a tile of a media
 * grid). One entry, as the gallery scan and Archive X list it: the video's file with the picture as its
 * poster, or, while X's answers named no file for it, the picture standing for the post's video
 * (`videoMedia`). Its post is the one it is drawn in; outside any post (a grid's tile, the open video),
 * the one it links to, else the page's own. Null for any other element, and for a video no post is
 * known for (one drawn in an article that is no post: an ad).
 */
export function xVideoItem(element: Element): LibraryItem | null {
  const video = element instanceof HTMLVideoElement ? element : null;
  const poster = video ? video.poster : element instanceof HTMLImageElement ? element.currentSrc || element.src : '';
  if (!video && !/^https:\/\/pbs\.twimg\.com\/\w+_video_thumb\//.test(poster)) return null;
  const article = element.closest('article[data-testid="tweet"]');
  const drawnIn = article && tweetOf(article);
  const tweet = article ? drawnIn : parseTweetUrl(element.closest<HTMLAnchorElement>('a[href]')?.href ?? '') ?? parseTweetUrl(location.href);
  const media = tweet && videoMedia(poster, video ? video.currentSrc || video.src : '', tweet.postUrl, videoFiles());
  if (!tweet || !media) return null;
  // The post's text and counts only where the element is drawn in it (a grid's tile shows none).
  const details = drawnIn ? GalleryEngine.readTweetDetails(article!) : {};
  return { ...media, ...tweet, source: 'gallery', ...details };
}

/** A post read again: what was missing is filled in, a picture that loaded since is added, a video's file replaces its poster. */
function merged(held: Post, read: Post): Post {
  const media = new Map(held.media.map(item => [mediaKey(item), item]));
  for (const item of read.media) {
    if (!media.has(mediaKey(item)) || (item.isVideo && !media.get(mediaKey(item))!.isVideo)) media.set(mediaKey(item), item);
  }
  // Counts are kept as first seen, as the gallery scan keeps them.
  return { ...held, details: { ...read.details, ...held.details }, media: [...media.values()] };
}

/**
 * A post's entries: one for each media, all of one post grouped under its address when it has more
 * than one (as **save all** groups a post's slides); a post with none is one entry, its own address.
 */
export function postEntries({ postUrl, username, details, media }: Post): LibraryItem[] {
  const shown: Media[] = media.length ? media : [{ mediaUrl: postUrl, isVideo: false }];
  return shown.map(item => ({
    ...item, postUrl, source: 'gallery' as const, username, ...details,
    ...(shown.length > 1 ? { group: postUrl } : {}),
  }));
}

export interface XArchive {
  kind: XListKind;
  /** What the list is, for the file's name: `bookmarks`, `likes`, `posts`, or the account a timeline is of. */
  name: string;
  /** Every entry so far, in the order the list showed the posts. */
  items: LibraryItem[];
  posts: number;
  withMedia: number;
  /** Why it stopped: the list's end, X's error banner still up after every Retry (the list is cut off), the user's stop, or the page left. */
  ended: 'end' | 'error' | 'stopped' | 'left';
}

// What the last page's runs read (by its address), kept while the tab stays on the site: one page's
// alone, so a run on another page forgets it (a tab's long session never holds every list it archived).
let archived: { page: string; posts: Map<string, Post> } | null = null;

const shortDate = (iso?: string) => {
  const date = iso ? new Date(iso) : null;
  return date && !Number.isNaN(date.getTime()) ? date.toLocaleDateString('en', { year: 'numeric', month: 'short', day: 'numeric' }) : '';
};

/**
 * X's error banner's Retry: the Retry nearest an innermost text saying something went wrong, outside
 * the posts (a post may say those words: it is someone else's text, never X's banner), each such text tried.
 */
function retryButton(): HTMLElement | null {
  const texts = [...document.querySelectorAll('span')]
    .filter(span => span.textContent?.includes(ERROR_TEXT) && !span.closest('article, [data-testid="tweetText"]'));
  for (const text of texts.filter(span => !texts.some(other => other !== span && span.contains(other)))) {
    let scope: Element | null = text;
    for (let depth = 0; depth < 6 && scope; depth++, scope = scope.parentElement) {
      const button = [...scope.querySelectorAll<HTMLElement>('button, [role="button"]')].find(el => /^(retry|try again|reload)$/i.test(el.textContent?.trim() ?? ''));
      if (button) return button;
    }
  }
  return null;
}

/**
 * Scrolls the page's list to its end (or until `signal` aborts, or the page changes), reading every post
 * it shows. Resolves with every post read on this page, this run's and any before it in this tab
 * (only while no run on another page came between).
 * `idleEndMs`: how long nothing new and nowhere to scroll is the list's end (shorter in tests).
 * `pause`: while it is paused, the page is not scrolled, Retry not pressed and the end not counted toward;
 * posts the page shows are still read.
 */
export function archiveX(signal: AbortSignal, onProgress: (status: string) => void, idleEndMs = IDLE_END_MS,
  pause = new PauseControl()): Promise<XArchive> {
  const kind = xListKind(location.href);
  if (!kind) return Promise.reject(new Error('not an X page'));
  const account = xProfileName(location.href);
  const name = account ?? kind;
  const what = account ? `@${account}'s posts` : kind;
  const page = location.origin + location.pathname;
  if (archived?.page !== page) archived = { page, posts: new Map<string, Post>() };
  const { posts } = archived;
  const pending = new Set<Element>();
  let last: string | undefined; // the date of the post read last, for the progress
  const queue = (node: Node) => {
    if (!(node instanceof Element)) return;
    if (node.matches('article')) pending.add(node);
    node.querySelectorAll('article').forEach(article => pending.add(article));
  };

  /** Reads what changed; whether a post was new. */
  const readPending = () => {
    const before = posts.size;
    for (const article of pending) {
      const read = readPost(article);
      if (!read) continue;
      const held = posts.get(read.postUrl);
      posts.set(read.postUrl, held ? merged(held, read) : read);
      last = read.details.postedAt ?? last;
    }
    pending.clear();
    return posts.size > before;
  };

  // A removed post is read too: X may drop one before the next frame.
  const observer = new MutationObserver(records => {
    for (const record of records) {
      const article = record.target instanceof Element ? record.target.closest('article') : null;
      if (article) pending.add(article);
      record.addedNodes.forEach(queue);
      record.removedNodes.forEach(queue);
    }
  });

  return new Promise(resolve => {
    let frame = 0;
    let lastFrame = performance.now();
    let lastGrowth = lastFrame;
    let lastRetry = 0;
    let retries = 0;
    let lastProgress = 0;
    let done = false;

    const summary = () => {
      // X's API answer for a post may come after the post was last drawn: what it named is added.
      const list = [...posts.values()].map(post => merged(post, { ...post, media: apiMediaOf(post.postUrl) }));
      return { posts: list.length, withMedia: list.filter(post => post.media.length).length, items: list.flatMap(postEntries) };
    };
    const progress = () => {
      const { posts: count, withMedia } = summary();
      const date = shortDate(last);
      onProgress(pause.paused ? `Paused at ${count} posts${date ? ` (to ${date})` : ''}: scroll by hand or resume`
        : `Archiving ${what}: ${count} posts (${withMedia} with media)${date ? `, at ${date}` : ''}`);
    };

    const finish = (ended: XArchive['ended']) => {
      if (done) return;
      done = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      signal.removeEventListener('abort', stopped);
      pause.removeEventListener('change', progress);
      if (ended !== 'left') queue(document.body);
      readPending();
      resolve({ kind, name, ended, ...summary() });
    };
    const stopped = () => finish('stopped');

    const tick = (now: number) => {
      if (done) return;
      if (location.origin + location.pathname !== page) return finish('left');
      if (now - lastFrame > HIDDEN_GAP_MS) lastGrowth = now;
      lastFrame = now;
      if (readPending()) lastGrowth = now;
      const gap = document.documentElement.scrollHeight - window.innerHeight - window.scrollY;
      if (pause.paused) {
        // Nothing scrolled or pressed; the end and Retry wait afresh from the resume.
        lastGrowth = lastRetry = now;
      } else if (gap > 2) {
        window.scrollBy(0, Math.min(window.innerHeight * STEP, gap));
        lastGrowth = now;
      } else {
        if (now - lastRetry > RETRY_AFTER_MS) {
          lastRetry = now;
          const retry = retryButton();
          if (!retry) retries = 0;
          else if (retries < MAX_RETRIES) {
            retries++;
            retry.click();
            lastGrowth = now;
          }
        }
        if (now - lastGrowth > idleEndMs) return finish(retries >= MAX_RETRIES && retryButton() ? 'error' : 'end');
      }
      if (now - lastProgress > PROGRESS_MS) {
        lastProgress = now;
        progress();
      }
      frame = requestAnimationFrame(tick);
    };

    if (signal.aborted) return finish('stopped');
    signal.addEventListener('abort', stopped);
    pause.addEventListener('change', progress);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'srcset', 'poster'] });
    queue(document.body);
    readPending();
    progress();
    frame = requestAnimationFrame(tick);
  });
}
