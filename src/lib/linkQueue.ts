// The queue of links to open one after another (a run of videos or articles to read: each opened
// in turn in the tab the user is in). One list for every tab, kept in the extension's storage
// (`linkQueue`, uiState.ts). Links come from the queue's own field on the page (pasted or typed)
// and from the browser's right-click menu on a link (background.ts); the worker opens the next.
// Each is shown with a title and a picture where one is known: the link's own on the page it was
// added from (linkOnPage), the page's own (thisPage), or a YouTube video's by its address.
import { webUrl } from '../../packages/browser-guard/src/senders';
import { thumbnailsIn } from './thumbnailLink';
import { youTubeId, youTubeThumbnail } from './youtube';
import { isLocalHost } from './localHost';

/** A link that waits: where it leads and, where known, what it is called and a picture of it. */
export interface QueuedLink {
  url: string;
  title?: string;
  thumbnail?: string;
}

/** The storage key of the queue (a UI setting: uiState.ts `linkQueue`). */
export const QUEUE_KEY = 'linkQueue';
/**
 * The storage key of the link the queue is at (uiState.ts `linkQueueAt`): the one opened last, by its
 * address ('' none yet). Links stay in the queue once opened; next and previous step from this one.
 */
export const QUEUE_AT_KEY = 'linkQueueAt';
/** No more than this many links wait. */
export const QUEUE_MOST = 200;

// Obsidian Web Clipper's Reader, shown in the page the link leads to (the extension stays on it:
// browser-guard's keepInPage), not on the clipper's own reader.html, where no other extension runs.
// The clipper is asked by message (`READER_REQUEST`, with the tab's id); the clipper as published
// answers no other extension, so it needs a few lines that do (`clipper-reader-request.md`, at the repository's root). Its
// extension's id is the Chrome Web Store's by default; a build loaded unpacked (a fork) has another,
// shown on chrome://extensions (`readerExtensionId`).
export const READER_ID_DEFAULT = 'cnjifjpddelmedmihgijeibhnjfabmlf';
export const READER_REQUEST = { action: 'enterReader' } as const;
const EXTENSION_ID = /^[a-p]{32}$/;
/** The Reader's page for an address, in the extension with that id; null: not an extension's id. (Also what tells an id.) */
export function readerUrl(extensionId: string, url: string): string | null {
  const id = extensionId.trim();
  return EXTENSION_ID.test(id) ? `chrome-extension://${id}/reader.html?url=${encodeURIComponent(url)}` : null;
}

/** The web links in a pasted or typed text, one per run of characters without a space, in order. */
export function linksIn(text: string): QueuedLink[] {
  return text.split(/\s+/).map(webUrl).filter((url): url is string => !!url).map(url => ({ url }));
}

/** No longer than this, an address or a picture's address is queued (the worker's backstop: a page could hand it any length). */
export const ADDRESS_MOST = 2048;
const TITLE_MOST = 160;

/** A link as the queue keeps it: null, its address too long; a picture's address too long left out, its title cut. */
export function fitLink({ url, title, thumbnail }: QueuedLink): QueuedLink | null {
  if (typeof url !== 'string' || url.length > ADDRESS_MOST) return null;
  return {
    url,
    ...typeof title === 'string' && title ? { title: title.slice(0, TITLE_MOST) } : {},
    ...typeof thumbnail === 'string' && thumbnail && thumbnail.length <= ADDRESS_MOST ? { thumbnail } : {},
  };
}

/** What adding links did: how many were added, and how many were not because they waited already, the queue was full, or the address was too long. */
export interface QueueAdding { added: number; queued: number; full: number; tooLong: number }

/**
 * The queue with links added at its end, each address once (one already waiting keeps its place, and
 * what is known of it). Full (QUEUE_MOST), room is made by dropping links already seen (those before
 * the one it is at), the oldest first; with none seen, the rest are not added.
 */
export function queuedWith(queue: readonly QueuedLink[], links: readonly QueuedLink[], at = ''): { queue: QueuedLink[]; adding: QueueAdding } {
  const adding: QueueAdding = { added: 0, queued: 0, full: 0, tooLong: 0 };
  const waiting = new Set(queue.map(({ url }) => url));
  let seen = Math.max(0, queuePosition(queue, at));
  const kept = [...queue];
  for (const given of links) {
    const link = fitLink(given);
    if (!link) adding.tooLong++;
    else if (waiting.has(link.url)) adding.queued++;
    else if (kept.length >= QUEUE_MOST && !seen) adding.full++;
    else {
      if (kept.length >= QUEUE_MOST) { waiting.delete(kept.shift()!.url); seen--; }
      kept.push(link);
      waiting.add(link.url);
      adding.added++;
    }
  }
  return { queue: kept, adding };
}

/** What the queue says of links it didn't add; '' when every one was added. */
export function addingNote({ added, queued, full, tooLong }: QueueAdding): string {
  const not = [
    full && `queue full (${QUEUE_MOST}, none seen to make room)`,
    queued && (added || full || tooLong || queued > 1 ? `${queued} already queued` : 'already queued'),
    tooLong && `${tooLong} address${tooLong > 1 ? 'es' : ''} too long`,
  ].filter(Boolean);
  return not.length ? `${added ? `${added} added; ` : ''}${not.join('; ')}` : '';
}

/** Where in the queue the link at `at` is; -1: none yet, or it is no longer in it. */
export const queuePosition = (queue: readonly QueuedLink[], at: string) => at ? queue.findIndex(link => link.url === at) : -1;

/**
 * The link a step leads to from the one the queue is at: `next` the one after it (the first, while
 * it is at none), `previous` the one before, or the link at an address, if it is in the queue. Null:
 * no such link (the end, the start, or an address not queued). The queue stays as it is.
 */
export function stepTo(queue: readonly QueuedLink[], at: string, step: 'next' | 'previous' | string): string | null {
  const here = queuePosition(queue, at);
  if (step === 'next') return queue[here + 1]?.url ?? null;
  if (step === 'previous') return here > 0 ? queue[here - 1].url : null;
  return queue.some(link => link.url === step) ? step : null;
}

/**
 * The link the queue is at once `url` is dropped from it: the one before, so next leads on to the one
 * after; '' if it was the first. Dropping another link leaves it where it is.
 */
export function atAfterDropping(queue: readonly QueuedLink[], at: string, url: string): string {
  if (url !== at) return at;
  const here = queuePosition(queue, at);
  return here > 0 ? queue[here - 1].url : '';
}

/** A link's name in the queue: its title, else its address without scheme and "www.". */
export const linkLabel = ({ url, title }: QueuedLink) => title || url.replace(/^https?:\/\/(www\.)?/, '');
const hostOf = (url: string) => {
  try { return new URL(url).hostname; } catch { return ''; }
};
const originOf = (url: string) => {
  try { return new URL(url).origin; } catch { return ''; }
};
// A site's own picture host, which it already knows the user's pictures from: YouTube's thumbnails.
const ownPictures = (pageHost: string, pictureHost: string) =>
  pictureHost === 'i.ytimg.com' && (pageHost === 'youtube.com' || pageHost.endsWith('.youtube.com'));

/**
 * A link's picture in the queue (the one found with it, else a YouTube video's own), where it may be
 * asked for; else null. The queue shows on every page it is on, so in a page only the page's own
 * pictures load: another site's would learn what is queued, and that the user is here, with its
 * cookies. The extension's window asks anonymously (panelWindow.ts ANONYMOUS_MEDIA) for any public
 * picture; one on the local network only on that same local page (the page named it, and a public
 * one could name a router's address).
 */
export function linkPicture({ url, thumbnail }: QueuedLink, page: string, inWindow: boolean): string | null {
  const video = youTubeId(url);
  const picture = thumbnail ?? (video ? youTubeThumbnail(video) : null);
  if (!picture) return null;
  const pageOrigin = originOf(page);
  if (pageOrigin && originOf(picture) === pageOrigin) return picture;
  if (inWindow) return isLocalHost(hostOf(picture)) ? null : picture;
  return ownPictures(hostOf(page), hostOf(picture)) ? picture : null;
}

// A link's picture is looked for this many levels up from it (its card), while that holds one picture only.
const CARD_LEVELS = 6;
const shortened = (text: string | null | undefined) => text?.replace(/\s+/g, ' ').trim().slice(0, TITLE_MOST) || undefined;
const pictureOf = (element: Element) => webUrl(element instanceof HTMLImageElement ? element.currentSrc || element.src : (element as HTMLVideoElement).poster) ?? undefined;

/**
 * What the page shows of a link it holds (one right-clicked there): the longest text any of its
 * links to that address has (a card's picture and its title often link apart), and the picture in
 * the link, or else the one picture of the card around it. Read from the page as it is now.
 */
export function linkOnPage(url: string): QueuedLink {
  const links = [...document.querySelectorAll<HTMLAnchorElement>('a[href]')].filter(link => link.href === url);
  const texts = links.flatMap(link => [link.textContent, link.title, link.getAttribute('aria-label'), link.querySelector('img')?.alt]).map(shortened);
  const title = texts.reduce<string | undefined>((longest, text) => text && text.length > (longest?.length ?? 0) ? text : longest, undefined);
  for (const link of links) {
    let container: Element | null = link;
    for (let level = 0; container && container !== document.body && level <= CARD_LEVELS; level++, container = container.parentElement) {
      const pictures = thumbnailsIn(container);
      if (pictures.length === 1 && pictureOf(pictures[0])) return { url, title, thumbnail: pictureOf(pictures[0]) };
      if (pictures.length) break; // several: a grid, not this link's card
    }
  }
  return { url, title };
}

/** The page the user is on, as a link: its title and the picture it names for itself (og:image). */
export function thisPage(): QueuedLink {
  const picture = document.querySelector('meta[property="og:image"], meta[name="twitter:image"]')?.getAttribute('content');
  let thumbnail: string | undefined;
  try { thumbnail = webUrl(picture ? new URL(picture, location.href).href : null) ?? undefined; } catch { /* no picture */ }
  return { url: location.href, title: shortened(document.title), thumbnail };
}

/** The queue as a file: JSON, the links as they are kept. */
export const queueAsJson = (queue: readonly QueuedLink[]) => JSON.stringify(queue.map(fitLink).filter(Boolean), null, 2);
/** The queue as a Markdown list, `- [title](address)` each (Obsidian's links), which queueFromFile reads back. */
export const queueAsMarkdown = (queue: readonly QueuedLink[]) => queue.map(link =>
  `- [${linkLabel(link).replace(/[\\[\]]/g, '\\$&')}](${/[()<>]/.test(link.url) ? `<${link.url}>` : link.url})`).join('\n') + '\n';
// [title](address), or [title](<address>) for one with brackets in it.
const MARKDOWN_LINK = /\[((?:\\.|[^\\\]])*)\]\((?:<([^<>\s]+)>|([^()\s]+))\)/g;

/**
 * The links in a file of them: the JSON queueAsJson writes (each with its title and picture), the
 * Markdown links of a list as queueAsMarkdown writes it (each with its title), else every web address
 * in the text (linksIn). Only web addresses; what the queue keeps of each is the worker's (fitLink).
 */
export function queueFromFile(text: string): QueuedLink[] {
  try {
    const parsed: unknown = JSON.parse(text);
    if (Array.isArray(parsed)) return parsed.flatMap(entry => {
      const url = webUrl(typeof entry === 'string' ? entry : entry?.url);
      if (!url) return [];
      const title = typeof entry?.title === 'string' ? entry.title : undefined;
      const thumbnail = webUrl(entry?.thumbnail) ?? undefined;
      return [{ url, ...title ? { title } : {}, ...thumbnail ? { thumbnail } : {} }];
    });
  } catch { /* not JSON */ }
  const marked = [...text.matchAll(MARKDOWN_LINK)].flatMap(([, title, bracketed, plain]) => {
    const url = webUrl(bracketed ?? plain);
    const name = title.replace(/\\(.)/g, '$1').trim();
    // A title that is only the address shortened (linkLabel's) is no title.
    return url ? [{ url, ...name && name !== linkLabel({ url }) ? { title: name } : {} }] : [];
  });
  return marked.length ? marked : linksIn(text);
}
