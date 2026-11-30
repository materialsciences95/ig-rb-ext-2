// What a saved page, article or chat keeps of its pictures and videos, worked out the way the
// detection engine does: a picture's sizes as the gallery scan finds them (imageSizes.ts
// offeredSizes, a link around it to its file, Twitter's original), another site's player as the
// video detection knows it (pageVideo.ts isPlayerFrame, youtube.ts), and a player's own file as
// yt-dlp finds it (the Python helper). Save page, Save styled article and chat (savePage.ts),
// Save chat (chat/markdown.ts, chat/html.ts) and Save article (article.ts) all go through here,
// with the user's choices (the html menu's "media in saves"; uiState savePictures, saveVideos).

import { offeredSizes } from './imageSizes';
import { isPlayerFrame, isStreamUrl } from './pageVideo';
import { youTubeId, youTubePage } from './youtube';
import { escapeHtml } from './library/export';
import { reachableFrom } from '../../packages/browser-guard/src/localNetwork';

/** Pictures: the largest size the site offers (its original where it has one), or the one the page showed. */
export type PictureChoice = 'largest' | 'shown';
/**
 * Another site's player (YouTube, Vimeo, …) and a video file: `link` its picture, linked to its page (the
 * saved file asks nothing of anyone when opened; a page's own video file stays a player, loaded only when
 * played); `player` the player itself, playable (it loads from its site whenever the file is opened); `file`
 * the video file itself, in the saved file (a player's as yt-dlp finds it, when the Python helper is
 * installed), else its picture and link.
 */
export type VideoChoice = 'link' | 'player' | 'file';
export interface MediaChoices { pictures: PictureChoice; videos: VideoChoice }
export const DEFAULT_MEDIA_CHOICES: MediaChoices = { pictures: 'largest', videos: 'link' };

export const PICTURE_CHOICES: [PictureChoice, string, string][] = [
  ['largest', 'largest', 'The largest size the site offers of each picture (its original, where it has one)'],
  ['shown', 'as shown', 'Each picture at the size the page showed it'],
];
export const VIDEO_CHOICES: [VideoChoice, string, string][] = [
  ['link', 'picture + link', 'Its picture, linked to its page (Save article: its link): the saved file loads nothing when opened'],
  ['player', 'player', 'The player itself, playable: it loads from its site (YouTube, Vimeo…) whenever the saved file is opened'],
  ['file', 'video file', 'The video file in the saved file (up to 40 MB; another site\'s through yt-dlp, when installed), else its picture and link'],
];

// An address that names a picture file (not an SVG: kept as itself, it could carry script).
const PICTURE_FILE = /\.(jpe?g|png|gif|webp|avif|bmp|jfif)([?#].*)?$/i;

const webAddress = (value: string | null | undefined, base: string): string | null => {
  if (!value) return null;
  try {
    const url = new URL(value, base);
    return /^https?:$/.test(url.protocol) ? url.href : null;
  } catch { return null; }
};

/** A picture's original where its site has one by a rule: Twitter's (`name=orig`). Other addresses as they are. */
export function originalOf(url: string): string {
  try {
    const address = new URL(url);
    if (address.hostname !== 'pbs.twimg.com' || !address.pathname.startsWith('/media/')) return url;
    address.searchParams.set('name', 'orig');
    return address.href;
  } catch { return url; }
}

/**
 * The addresses of a picture, largest first: the sizes the site offers (largest by the widths it tells,
 * then those it doesn't: a lazy loader's), a link around it, and it alone, to its file (its full size, as
 * the gallery scan takes it), each preceded by its original (`originalOf`); last, the one the page shows.
 */
export function pictureSources(img: HTMLImageElement, { linked: withLink = true } = {}): string[] {
  const sizes = offeredSizes(img);
  // Not where nothing checks what it answers (Save article links the picture): a link may lead to a viewer's page.
  const link = withLink ? img.closest('a[href]') : null;
  const linked = link && link.querySelectorAll('img').length === 1 ? webAddress(link.getAttribute('href'), img.baseURI) : null;
  if (linked && PICTURE_FILE.test(new URL(linked).pathname)) sizes.push({ url: linked, width: Infinity });
  const told = sizes.filter(size => size.width !== undefined).sort((a, b) => b.width! - a.width!);
  const shown = webAddress(img.currentSrc || img.getAttribute('src'), img.baseURI);
  return [...new Set([...told, ...sizes.filter(size => size.width === undefined)]
    .flatMap(({ url }) => [originalOf(url), url]).concat(shown ? [shown] : []))];
}

/** Another site's player in a frame, as a saved file keeps it. */
export interface Player {
  /** The video's own page (YouTube's watch page), or the player's address where nothing better is known. */
  page: string;
  /** The address it plays from in a saved file: YouTube's without cookies, Vimeo's not tracking. */
  embed: string;
  /** The site's name, for the link: "YouTube", "vimeo.com". */
  site: string;
  title: string;
  /** Its picture's addresses, largest first (YouTube's); none known for the others. */
  posters: string[];
  width: number;
  height: number;
}

/**
 * The player a frame shows (pageVideo.ts isPlayerFrame: a known site's, or one shaped and named as one), or null.
 * None on the local network from a public page: a saved file would ask it each time it is opened.
 */
export function playerOf(frame: Element): Player | null {
  const src = webAddress(frame.getAttribute('src') || frame.getAttribute('data-src'), frame.baseURI);
  if (!src || !reachableFrom(src, location.href)) return null;
  const box = frame.ownerDocument.defaultView ? frame.getBoundingClientRect() : null;
  const width = Math.round(box?.width || Number(frame.getAttribute('width')) || 0);
  const height = Math.round(box?.height || Number(frame.getAttribute('height')) || 0);
  if (!isPlayerFrame(src, width, height)) return null;
  const title = frame.getAttribute('title')?.trim() ?? '';
  // YouTube's player without cookies (as a saved file keeps it playable, and some sites embed it) is YouTube's.
  const id = youTubeId(src.replace(/^(https?:\/\/(?:www\.)?youtube)-nocookie\.com\//i, '$1.com/'));
  if (id) {
    return { page: youTubePage(id), embed: `https://www.youtube-nocookie.com/embed/${id}`, site: 'YouTube', title, width, height,
      posters: ['maxresdefault', 'hqdefault'].map(name => `https://i.ytimg.com/vi/${id}/${name}.jpg`) };
  }
  const embed = new URL(src);
  const vimeo = embed.hostname === 'player.vimeo.com' && /^\/video\/(\d+)/.exec(embed.pathname)?.[1];
  if (vimeo) embed.searchParams.set('dnt', '1');
  return { page: vimeo ? `https://vimeo.com/${vimeo}` : src, embed: embed.href, site: vimeo ? 'Vimeo' : embed.hostname.replace(/^www\./, ''), title, width, height, posters: [] };
}

/** Whether a saved file can keep a player playable: over https only (its policy lets nothing else load). */
export const isPlayable = (player: Player) => player.embed.startsWith('https://');

/** A saved file's Content-Security-Policy, letting the players it keeps playable load (and nothing else more). */
export function withPlayers(policy: string, origins: Iterable<string>): string {
  const frames = [...origins].filter(origin => /^https:\/\/[\w.-]+(:\d+)?$/.test(origin));
  return frames.length ? `${policy}; frame-src ${frames.join(' ')}` : policy;
}

// A kept player runs as its own site, with its scripts and fullscreen; it can't take over the saved file's window.
const PLAYER_SANDBOX = 'allow-scripts allow-same-origin allow-popups allow-presentation';

/** What a player's link says: "▶ Its title (YouTube)". */
const watchText = (player: Player) => `▶ ${player.title || 'Video'} (${player.site})`;

/**
 * A player as a saved file shows it (in `doc`, a copy's document): playable, its link under it; or its picture
 * (`poster`: an address the file may show, a data: URL or a marker for one) linked to its page.
 */
export function playerElement(doc: Document, player: Player, playable: boolean, poster?: string | null): Element {
  const figure = doc.createElement('figure');
  figure.setAttribute('style', 'margin:1em 0;max-width:100%');
  const width = player.width || 640;
  const ratio = player.width && player.height ? `${player.width}/${player.height}` : '16/9';
  const link = (text: string) => {
    const a = doc.createElement('a');
    a.setAttribute('href', player.page);
    a.textContent = text;
    return a;
  };
  if (playable && isPlayable(player)) {
    const frame = doc.createElement('iframe');
    frame.setAttribute('src', player.embed);
    frame.setAttribute('title', player.title || `${player.site} video`);
    frame.setAttribute('sandbox', PLAYER_SANDBOX);
    frame.setAttribute('allow', 'fullscreen; picture-in-picture; encrypted-media');
    frame.setAttribute('allowfullscreen', '');
    frame.setAttribute('loading', 'lazy');
    frame.setAttribute('style', `display:block;width:${width}px;max-width:100%;aspect-ratio:${ratio};height:auto;border:0`);
    figure.append(frame);
  } else if (poster) {
    const a = link('');
    const img = doc.createElement('img');
    img.setAttribute('src', poster);
    img.setAttribute('alt', watchText(player));
    img.setAttribute('style', `display:block;width:${width}px;max-width:100%;height:auto`);
    a.append(img);
    figure.append(a);
  }
  const caption = doc.createElement('figcaption');
  caption.append(link(watchText(player)));
  figure.append(caption);
  return figure;
}

/** A video file as a saved file plays it: its own controls, loaded only when played. */
export function videoElement(doc: Document, src: string, poster?: string | null): Element {
  const video = doc.createElement('video');
  video.setAttribute('controls', '');
  video.setAttribute('preload', 'none');
  video.setAttribute('src', src);
  if (poster) video.setAttribute('poster', poster);
  video.setAttribute('style', 'max-width:100%;height:auto');
  return video;
}

/** HTML of `element` built in a document of its own (nothing in it loads). */
export const outerHtml = (build: (doc: Document) => Element) => build(document.implementation.createHTMLDocument('')).outerHTML;

const markdownText = (value: string) => value.replace(/[\\`*_[\]<]/g, '\\$&');
const markdownLink = (url: string) => url.replace(/[()<> ]/g, character => '%' + character.charCodeAt(0).toString(16).toUpperCase());

/**
 * A player in Markdown: playable, as Obsidian embeds a YouTube video (`![title](its page)`), another site's
 * as its frame (sandboxed as the HTML saves keep it; https only); else its picture linked to its page. Its
 * link under it (`withLink`: not where the file already has it, a saved article's caption).
 */
export function playerMarkdown(player: Player, playable: boolean, poster?: string | null, withLink = true): string {
  const text = markdownText(watchText(player));
  const link = `[${text}](${markdownLink(player.page)})`;
  const under = (shown: string) => withLink ? `${shown}\n\n${link}` : shown;
  if (playable && player.site === 'YouTube') return under(`![${markdownText(player.title || 'YouTube video')}](${markdownLink(player.page)})`);
  if (playable && player.embed.startsWith('https://')) {
    return under(`<iframe src="${escapeHtml(player.embed)}" title="${escapeHtml(player.title || `${player.site} video`)}" width="${player.width || 640}" height="${player.height || 360}"`
      + ` sandbox="${PLAYER_SANDBOX}" referrerpolicy="no-referrer" allowfullscreen></iframe>`);
  }
  return poster ? under(`[![${text}](${poster})](${markdownLink(player.page)})`) : link;
}

/** A video file in Markdown: a player (Obsidian shows the HTML), loaded only when played. */
export const videoMarkdown = (src: string, poster?: string | null) =>
  `<video src="${escapeHtml(src)}"${poster ? ` poster="${escapeHtml(poster)}"` : ''} controls preload="none"></video>`;

/** A video element's own file: its address, else its first source's; none for a player's own assembly of a stream (blob:). */
export function videoFileOf(video: Element): string | null {
  const own = video instanceof HTMLMediaElement ? video.currentSrc : '';
  return [own, video.getAttribute('src'), ...[...video.querySelectorAll('source')].map(source => source.getAttribute('src'))]
    .map(src => webAddress(src, video.baseURI)).find(src => src && !isStreamUrl(src)) ?? null;
}

/** Whether a fetched file is a video or a sound (a player's file, as the server says it is). */
export const isMediaData = (data: string) => /^data:(video|audio)\/[\w.+-]+;base64,/.test(data);

/**
 * The file a player's page plays, with picture and sound, as yt-dlp finds it (the Python helper, background.ts
 * yt-dlp-run); null when it isn't installed or finds none. Its address is signed for a few hours: kept only embedded.
 */
export async function playerFile(player: Player): Promise<string | null> {
  const reply: { urls?: string[]; withSound?: boolean } | undefined =
    await chrome.runtime.sendMessage({ channel: 'yt-dlp-run', url: player.page }).catch(() => undefined);
  const url = reply?.withSound ? reply.urls?.[0] : undefined;
  return url && /^https?:\/\//.test(url) && !isStreamUrl(url) ? url : null;
}
