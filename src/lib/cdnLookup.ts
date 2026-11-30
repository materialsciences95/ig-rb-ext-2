// CDN lookup - what an Instagram CDN address says about the post it came from

const SHORTCODE_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

const queryOf = (url: string, name: string): string | null => {
  try {
    return new URL(url).searchParams.get(name);
  } catch {
    return null;
  }
};

/** Whether an address is a file on Instagram's CDN. */
export const isInstagramCdn = (url: string) => /^https:\/\/[^/?#]*(cdninstagram\.com|fbcdn\.net)\//i.test(url);

/** Whether an address is an Instagram post's page (a post, a reel), not a feed or a profile. */
export const isInstagramPost = (url: string) => /^https:\/\/(www\.)?instagram\.com\/(?:(?:[\w.]+\/)?(?:p|reels?|tv)\/[\w-]+|stories\/[\w.]+\/\d+)/i.test(url);

/** Base64 (plain or URL-safe, padded or not) to text. */
const unbase64 = (blob: string) => atob(blob.replace(/ /g, '+').replace(/-/g, '+').replace(/_/g, '/'));

/** A media primary key in Instagram's shortcode alphabet (base 64). */
function shortcodeOf(pk: bigint): string {
  let code = '';
  for (; pk > 0n; pk /= 64n) code = SHORTCODE_ALPHABET[Number(pk % 64n)] + code;
  return code;
}

/**
 * The post a photo's CDN address belongs to. Photos (`/v/t51.*`) carry `ig_cache_key`,
 * the base64 of the post's media id (then a `.3-ccb7-5` cache tag), which is the
 * shortcode in base 64. Videos carry none: see `cdnVideoHint`.
 */
export function postUrlFromCdn(url: string): string | undefined {
  const key = queryOf(url, 'ig_cache_key');
  // A story's id is no post's: its page needs the account too, which the address doesn't name.
  if (!key || /^story/i.test(efgOf(url)?.vencode_tag ?? '')) return undefined;
  try {
    const id = unbase64(key.split('.')[0]);
    return /^\d+$/.test(id) ? `https://www.instagram.com/p/${shortcodeOf(BigInt(id))}/` : undefined;
  } catch {
    return undefined;
  }
}

interface Efg { xpv_asset_id?: number | string; video_id?: number | string; duration_s?: number; vencode_tag?: string; asset_age_days?: number }

/** The `efg` a video's CDN address carries (base64 JSON), when it does. */
function efgOf(url: string): Efg | undefined {
  const efg = queryOf(url, 'efg');
  try {
    return efg ? JSON.parse(unbase64(efg)) as Efg : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The video asset a CDN address is one rendition of: every size of a post's video shares
 * it, and so does its sound stream (`:audio`, kept apart). Undefined without one.
 */
export function assetKeyOf(url: string): string | undefined {
  const info = efgOf(url);
  const id = info?.xpv_asset_id ?? info?.video_id;
  return id ? `${id}${/audio|aac/i.test(info!.vencode_tag ?? '') ? ':audio' : ''}` : undefined;
}

/**
 * What a video's CDN address says (it names no post, and its `oh=` signature covers every
 * parameter, so it can't be edited): the asset id the post's own video addresses share,
 * the length, and, from the age and the expiry, when it was posted (loosely: the address
 * is made a few days before it expires). Undefined for an address with no asset id.
 */
export function cdnVideoHint(url: string): string | undefined {
  const info = efgOf(url);
  const assetId = info?.xpv_asset_id ?? info?.video_id;
  if (!info || !assetId) return undefined;
  const parts = [`asset id ${assetId}`];
  if (info.duration_s) parts.push(`${Math.round(info.duration_s)} s`);
  if (/clips/i.test(info.vencode_tag ?? '')) parts.push('a Reel');
  const expires = parseInt(queryOf(url, 'oe') ?? '', 16);
  if (info.asset_age_days !== undefined && expires) {
    const latest = expires * 1000 - (info.asset_age_days - 1) * 864e5;
    const day = (time: number) => new Date(time).toISOString().slice(0, 10);
    parts.push(`posted ${day(latest - 9 * 864e5)} to ${day(latest)}`);
  }
  return `${parts.join(', ')}. Scan the account's posts or Reels tab: once Instagram lists this video, replace turns green.`;
}

/**
 * What a find of an Instagram CDN file goes by, however its address changes: a video's asset
 * (`assetKeyOf`: every size shares it), else the file's name (a picture keeps its name across
 * sizes and folders). Undefined for an address that is no Instagram CDN file.
 */
export function mediaKeyOf(url: string): string | undefined {
  if (!isInstagramCdn(url)) return undefined;
  const name = new URL(url).pathname.split('/').pop();
  return assetKeyOf(url) ?? (name ? `file:${name}` : undefined);
}

/** What an API answer must hold to list media (`video_versions`, `image_versions2`), and the most of one read (a grid page is well under). */
export const API_MEDIA_NEEDLE = '_versions';
export const API_MEDIA_MAX_LENGTH = 8_000_000;

/** An https address on Instagram's CDN: what a page-supplied address must be to be kept. */
function cdnAddress(value: unknown): string | undefined {
  if (typeof value !== 'string' || !URL.canParse(value)) return undefined;
  const { protocol, hostname } = new URL(value);
  return protocol === 'https:' && /(^|\.)(cdninstagram\.com|fbcdn\.net)$/.test(hostname) ? value : undefined;
}

/** The JSON documents of an answer: one, or one per line (Instagram streams some that way). */
function jsonDocuments(text: string): unknown[] {
  const body = text.replace(/^for \(;;\);/, '');
  try {
    return [JSON.parse(body)];
  } catch {
    return body.split('\n').flatMap(line => {
      try {
        return [JSON.parse(line)];
      } catch {
        return [];
      }
    });
  }
}

export interface ApiMedia { postUrl: string; mediaUrl: string }

/**
 * The page of a media object in an API answer: a story's (`product_type` story: its account and
 * id, /stories/USER/PK/), a Reel's (clips: /reel/CODE/), else a post's (/p/CODE/). Undefined for
 * an object that names none (a carousel's slide, a user).
 */
function pageOfMedia(media: Record<string, unknown>): string | undefined {
  if (media.product_type === 'story') {
    const user = (media.user as { username?: unknown } | undefined)?.username;
    // As a string: a number past 2^53 has lost its last digits in JSON.parse.
    const pk = typeof media.pk === 'string' ? media.pk : typeof media.id === 'string' ? media.id.split('_')[0] : '';
    return typeof user === 'string' && /^[\w.]{1,30}$/.test(user) && /^\d{1,30}$/.test(pk)
      ? `https://www.instagram.com/stories/${user}/${pk}/` : undefined;
  }
  if (typeof media.code !== 'string' || !/^[\w-]{5,40}$/.test(media.code)) return undefined;
  return `https://www.instagram.com/${media.product_type === 'clips' ? 'reel' : 'p'}/${media.code}/`;
}

/**
 * The media an Instagram API answer lists (a grid, the Reels tab, a post, stories), each with
 * its page (`pageOfMedia`): of every media object under one that names its page, its video by the first
 * (largest) of `video_versions`, and its picture in every size `image_versions2` offers; a
 * carousel's slides are its post's (they carry no code of their own). The answer is the page's:
 * only https CDN addresses and shortcodes of shortcode letters are kept.
 */
export function apiMedia(text: string): ApiMedia[] {
  const found: ApiMedia[] = [];
  const walk = (value: unknown, postUrl: string | undefined, depth: number) => {
    if (!value || typeof value !== 'object' || depth > 64) return;
    const media = value as Record<string, unknown>;
    if (!Array.isArray(value)) postUrl = pageOfMedia(media) ?? postUrl;
    if (postUrl && !Array.isArray(value)) {
      const videos = media.video_versions;
      const candidates = (media.image_versions2 as { candidates?: unknown } | undefined)?.candidates;
      const urls = [Array.isArray(videos) ? videos[0] : undefined, ...Array.isArray(candidates) ? candidates : []]
        .map(version => cdnAddress((version as { url?: unknown } | undefined)?.url));
      for (const mediaUrl of urls) if (mediaUrl) found.push({ postUrl, mediaUrl });
    }
    for (const child of Object.values(value)) walk(child, postUrl, depth + 1);
  };
  for (const document of jsonDocuments(text)) walk(document, undefined, 0);
  return found;
}
