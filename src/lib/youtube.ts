// YouTube - the one site whose videos get special handling: every thumbnail of a
// video is the same saved item, and its streams (picture and sound are served
// separately, from googlevideo.com) are kept on that item.

import { isAudioUrl } from './library/export';
import { POST_URL_REGEX } from './capture/constants';
import type { LibraryItem } from './library/model';

/** A YouTube page, or one of its googlevideo streams. */
export const isYouTubeUrl = (url = '') => /^https?:\/\/([\w-]+\.)*(youtube\.com|youtu\.be|googlevideo\.com)\//i.test(url);

/** The video a YouTube address is about (watch, shorts, embed, live and youtu.be links). */
export function youTubeId(url = ''): string | null {
  const match = url.match(/^https?:\/\/(?:[\w-]+\.)*(?:youtube\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})/i);
  return match?.[1] ?? null;
}

export const youTubePage = (id: string) => `https://www.youtube.com/watch?v=${id}`;
export const youTubeThumbnail = (id: string) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

/** A YouTube video's page under one address, whatever extras (list, time, tracking) the link had. Other URLs unchanged. */
export function canonicalYouTubeUrl(url: string): string {
  const id = youTubeId(url);
  return id ? youTubePage(id) : url;
}

/** A page's address without the parts that vary between links to it (the #fragment, a trailing slash, YouTube extras). */
export const pageKey = (url: string) => canonicalYouTubeUrl(url.split('#')[0]).replace(/\/$/, '');

/**
 * Whether two addresses are the same page, as `pageKey` has them, and an Instagram post the same
 * however it is written: /p/CODE/, /reel/CODE/, /reels/CODE/, /USER/p/CODE/, ?img_index=2 (a
 * carousel's slide). Not in `pageKey` itself, which saved items' ids are made of.
 */
export function samePage(a: string, b: string): boolean {
  const post = (url: string) => /^https:\/\/(www\.)?instagram\.com\//i.test(url) ? url.match(POST_URL_REGEX)?.[2] : undefined;
  const postA = post(a);
  return postA ? postA === post(b) : pageKey(a) === pageKey(b);
}

/**
 * The video an image of YouTube's is a thumbnail of: i.ytimg.com serves each video's
 * thumbnails under its id (`/vi/ID/hqdefault.jpg`, `hq720.jpg?sqp=…`, `/vi_webp/ID/…`).
 * Storyboard sprites (`/sb/`) and animated previews (`/an_webp/`) are not thumbnails.
 */
export function thumbnailVideoId(url = ''): string | null {
  return url.match(/^https?:\/\/i\d*\.ytimg\.com\/vi(?:_webp)?\/([\w-]{11})\//i)?.[1] ?? null;
}

/**
 * YouTube's own pictures, which are no one's media: storyboards, animated previews and
 * the site's images on its CDN, and channel avatars and emoji (yt3.ggpht.com at a
 * small size; community posts' pictures there are large and are kept).
 */
export function isYouTubeChrome(url = ''): boolean {
  if (/^https?:\/\/[\w.-]*ytimg\.com\//i.test(url)) return !thumbnailVideoId(url);
  const avatar = url.match(/^https?:\/\/yt\d*\.(?:ggpht|googleusercontent)\.com\/.*=s(\d+)/i);
  return !!avatar && Number(avatar[1]) <= 240 || /^https?:\/\/(www|fonts)\.gstatic\.com\//i.test(url);
}

// What YouTube's stream numbers (itag) carry: picture height, or sound bitrate.
const ITAG_VIDEO: Record<string, string> = {
  18: '360p', 22: '720p', 133: '240p', 134: '360p', 135: '480p', 136: '720p', 137: '1080p', 160: '144p',
  242: '240p', 243: '360p', 244: '480p', 247: '720p', 248: '1080p', 271: '1440p', 278: '144p', 298: '720p60',
  299: '1080p60', 302: '720p60', 303: '1080p60', 308: '1440p60', 313: '2160p', 315: '2160p60', 394: '144p',
  395: '240p', 396: '360p', 397: '480p', 398: '720p', 399: '1080p', 400: '1440p', 401: '2160p',
};
const ITAG_AUDIO: Record<string, string> = { 139: '48k', 140: '128k', 141: '256k', 249: '50k', 250: '70k', 251: '160k' };
// Streams with picture and sound in one file.
const ITAG_WITH_SOUND = new Set(['18', '22']);

export interface GoogleVideoStream {
  kind: 'audio' | 'video';
  /** What a link to it says: "720p", "720p + sound", "audio 160k", or just the kind. */
  label: string;
  /** When its address stops working (YouTube signs each for a few hours), if it says. */
  expiresAt?: number;
}

/** What a googlevideo.com stream address (YouTube's video CDN) says about the stream; null for other URLs. */
export function googleVideoStream(url = ''): GoogleVideoStream | null {
  if (!/^https?:\/\/[\w.-]+\.googlevideo\.com\/videoplayback/i.test(url)) return null;
  const params = new URL(url).searchParams;
  const itag = params.get('itag') ?? '';
  const mime = params.get('mime') ?? '';
  const kind = mime.startsWith('audio/') || itag in ITAG_AUDIO ? 'audio' : 'video';
  const quality = kind === 'audio' ? ITAG_AUDIO[itag] : ITAG_VIDEO[itag];
  const label = kind === 'audio' ? `audio${quality ? ` ${quality}` : ''}`
    : `${quality ?? 'video'}${ITAG_WITH_SOUND.has(itag) ? ' + sound' : ''}`;
  const expire = Number(params.get('expire'));
  return { kind, label, ...(expire ? { expiresAt: expire * 1000 } : {}) };
}

/**
 * How the URLs yt-dlp finds for a YouTube video are kept on its item: the audio
 * stream as audioUrl, and video URLs only when they have sound (`withSound`: yt-dlp
 * was asked for single-file formats). A video stream without sound is of no use.
 */
export function youTubeStreams(urls: string[], withSound: boolean): Pick<LibraryItem, 'directUrls' | 'audioUrl'> {
  const audioUrl = urls.find(isAudioUrl);
  const videos = withSound ? urls.filter(url => !isAudioUrl(url)) : [];
  return { ...(videos.length ? { directUrls: videos } : {}), ...(audioUrl ? { audioUrl } : {}) };
}
