// Groups the Instagram list: the renditions of one file (a video's sizes and bitrates, an
// image's sizes) as one entry, and the media of one post (a carousel's slides) as one group.

import { assetKeyOf, isInstagramPost } from './cdnLookup';
import { canonicalizePageKey, getMediaId, getQualityScore } from './capture/UrlUtils';

type IgMedia = { mediaUrl: string; postUrl: string; isVideo: boolean; isAudio?: boolean };

/** A post's media, each as its renditions, best first. */
export interface PostGroup<T> { postUrl: string; media: T[][] }

/**
 * What a file is a rendition of: a video's asset id (`efg`'s, shared by all its sizes and
 * bitrates, its sound kept apart), else the file's own id, which an image keeps in every size.
 */
export function renditionKey({ mediaUrl, isVideo, isAudio }: IgMedia): string {
  const kind = isAudio ? 'a' : isVideo ? 'v' : 'i';
  return `${kind}|${assetKeyOf(mediaUrl) ?? getMediaId(mediaUrl)}`;
}

/**
 * The post a file was found on, when that was a post's page (a post, a reel, a story):
 * on a feed or a profile it names no post, and groups nothing.
 */
const postKey = ({ postUrl }: IgMedia) => isInstagramPost(postUrl) ? canonicalizePageKey(postUrl) : undefined;

/** Puts each item under its key, in the order the keys were first seen. */
function bucket<T, K>(items: T[], keyOf: (item: T) => K): T[][] {
  const buckets = new Map<K, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const members = buckets.get(key);
    if (members) members.push(item);
    else buckets.set(key, [item]);
  }
  return [...buckets.values()];
}

/**
 * The list as entries, each where its first member was: one file's renditions (best first,
 * an array of one for most), or a post's media when a post's page showed more than one
 * (`PostGroup`). Renditions found on several pages go with the first post one of them names.
 */
export function groupInstagram<T extends IgMedia>(items: T[]): Array<T[] | PostGroup<T>> {
  const files = bucket(items, renditionKey)
    .map(renditions => [...renditions].sort((a, b) => getQualityScore(b.mediaUrl) - getQualityScore(a.mediaUrl)));
  const postOf = (renditions: T[]) => renditions.map(postKey).find(key => key !== undefined);
  // A file with no post is its own entry, keyed by itself.
  return bucket(files, renditions => postOf(renditions) ?? renditions).map(media => {
    if (media.length === 1) return media[0];
    const post = media.flat().find(item => postKey(item) === postOf(media[0]))!;
    return { postUrl: post.postUrl, media };
  });
}

// Paths of Instagram that are no account's profile.
const NOT_PROFILES = new Set(['explore', 'direct', 'accounts', 'stories', 'reels', 'reel', 'p', 'tv', 'about', 'legal', 'developer', 'web', 'challenge', 'emails', 'session', 'oauth']);

/**
 * What on Instagram a page is, as a card says it: a story (highlights too), a reel, a post, an account's profile
 * (its grid, reels or tagged tab); undefined for the feed, explore and anything else.
 */
export function instagramKind(url: string): 'Story' | 'Reel' | 'Post' | 'Profile' | undefined {
  const match = url.match(/^https:\/\/(?:www\.)?instagram\.com\/([^?#]*)/i);
  if (!match) return undefined;
  const parts = match[1].split('/').filter(Boolean);
  if (parts[0] === 'stories' && parts.length > 1) return 'Story';
  const at = parts.findIndex(part => /^(p|reels?|tv)$/i.test(part));
  if (at >= 0 && at <= 1 && parts[at + 1]) return /^p$/i.test(parts[at]) ? 'Post' : 'Reel';
  return parts.length && /^[\w.]{1,30}$/.test(parts[0]) && !NOT_PROFILES.has(parts[0].toLowerCase()) && parts.length <= 2 ? 'Profile' : undefined;
}
