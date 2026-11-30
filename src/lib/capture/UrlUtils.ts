// URL Utilities - validation, cleaning, scoring

import {
  CDN_PATTERN,
  EXCLUDED_PATTERNS,
  POST_URL_REGEX,
  IMAGE_SIZE_PATTERNS,
  MAX_SEEN_URLS,
} from './constants';

// ==================== VALIDATION ====================

export function isExcluded(url: string): boolean {
  // A profile picture: `t51.2885-19`, and `t51.82787-19` (the newer path) and the like.
  if (!url || /\.webp/i.test(url) || /\/t51\.\d+-19\//.test(url)) return true;
  return EXCLUDED_PATTERNS.some(p => url.includes(p));
}

/**
 * What Instagram's CDN says about a media file in its `efg` parameter (base64
 * JSON): the encoding (`vencode_tag`), the bitrate, and the asset the file is one
 * rendition of (`xpv_asset_id`: a reel's picture and sound streams share it).
 */
interface MediaInfo { vencode_tag?: string; bitrate?: number; xpv_asset_id?: number | string }
// Decoded once per URL: the collection asks about every URL again on each update.
const mediaInfoCache = new Map<string, MediaInfo>();

function mediaInfo(url: string): MediaInfo {
  let info = mediaInfoCache.get(url);
  if (!info) {
    try {
      const efg = new URL(url).searchParams.get('efg');
      info = efg ? JSON.parse(atob(efg)) as MediaInfo : {};
    } catch {
      info = {};
    }
    if (mediaInfoCache.size >= MAX_SEEN_URLS) mediaInfoCache.clear();
    mediaInfoCache.set(url, info);
  }
  return info;
}

export function isVideo(url: string): boolean {
  // Check file extension and Instagram video paths. A reel's sound is an .mp4 too.
  return !isAudio(url) && (/\.mp4/i.test(url) ||
         /\/t50\.|\/t39\.|\/v\/t2\/|\/v\/t16\//i.test(url) ||
         /video_dashinit/i.test(url));
}

export function isAudio(url: string): boolean {
  // Audio file extensions and paths, or an .mp4 whose encoding is an audio one
  // (reels are served as separate picture and sound streams).
  return /\.(m4a|aac|mp3|wav)/i.test(url) ||
         /\/audio\/|audio_dashinit/i.test(url) ||
         /audio|aac/i.test(mediaInfo(url).vencode_tag ?? '');
}

export function isValidAudioUrl(url: string): boolean {
  if (!url || typeof url !== 'string') return false;
  // Must be from Instagram CDN, not a blob, and be audio
  if (url.toLowerCase().startsWith('blob:')) return false;
  if (!url.includes('cdninstagram.com') && !url.includes('fbcdn.net')) return false;
  return isAudio(url);
}

export function isValidVideoUrl(url: string): boolean {
  if (!url || typeof url !== 'string') return false;
  const lower = url.toLowerCase();
  // Must be from Instagram CDN, not a blob, and look like a video
  if (lower.startsWith('blob:')) return false;
  if (!url.includes('cdninstagram.com') && !url.includes('fbcdn.net')) return false;
  
  // Check for video patterns
  return !isAudio(url) && (lower.includes('.mp4') ||
         /\/v\/t\d+\//i.test(url) ||  // /v/t2/, /v/t16/, /v/t50/ etc
         /video/i.test(url));
}

export function isValidMedia(url: string): boolean {
  if (!url || isExcluded(url) || !CDN_PATTERN.test(url)) return false;
  return /\.(jpg|jpeg|png|mp4|mov|m4v|m4a|aac|mp3|wav)/i.test(url) || /\/t5[01]\./i.test(url);
}

export function isCdnUrl(url: string): boolean {
  return CDN_PATTERN.test(url);
}

// ==================== CLEANING ====================

export function cleanVideoUrl(url: string): string {
  // First decode any encoded characters
  let cleaned = decodeUrl(url);
  
  // Remove XML/DASH manifest fragments that might be appended
  // e.g., </BaseURL><SegmentBase... or similar XML tags
  cleaned = cleaned.replace(/<\/?\w+[^>]*>.*$/g, '');
  // Also handle URL-encoded variants like %3C/BaseURL%3E
  cleaned = cleaned.replace(/%3C\/?[^%]+%3E.*$/gi, '');
  
  try {
    const u = new URL(cleaned);
    u.searchParams.delete('bytestart');
    u.searchParams.delete('byteend');
    return u.toString();
  } catch {
    return cleaned.replace(/&bytestart=\d+/g, '').replace(/&byteend=\d+/g, '');
  }
}

export function cleanPostUrl(url: string): string {
  return url.replace(/\/(liked_by|c|comments|saved|tagged|explore)\/.*$/, '/');
}

/** Whether two pages are one post: /p/CODE/ and /reel/CODE/ are (an answer names a video post's page a reel's). */
export function samePost(a: string, b: string): boolean {
  const code = (url: string) => url.match(POST_URL_REGEX)?.[2];
  return cleanPostUrl(a) === cleanPostUrl(b) || (!!code(a) && code(a) === code(b));
}

export function decodeUrl(url: string): string {
  return url
    .replace(/\\u0026/g, '&')   // JSON unicode escape
    .replace(/\\\//g, '/')       // Escaped forward slashes
    .replace(/&amp;/g, '&');     // HTML entity encoded ampersands
}

// ==================== EXTRACTION ====================

export function canonicalizePageKey(url: string): string {
  const match = url.match(/\/(reel|reels|p)\/([^\/?]+)/);
  return match ? match[2] : url;
}

export function extractBitrate(url: string): number {
  return mediaInfo(url).bitrate || 0;
}

/**
 * What a media file is a rendition of: Instagram's asset ID when the URL carries
 * one (shared by every quality of a video and by its sound), else the file's own ID.
 */
export function getAssetId(url: string): string {
  const assetId = mediaInfo(url).xpv_asset_id;
  return assetId ? String(assetId) : getMediaId(url);
}

export function getMediaId(url: string): string {
  const path = url.split('?')[0];
  const match = path.match(/(\d{10,}_\d+_\d+_[a-z])\.(jpg|mp4|m4a|aac)/i) ||
                path.match(/\/v\/t\d+\/([^\/]+)/i) ||
                path.match(/\/([^\/]+)\.(jpg|jpeg|png|mp4|m4a|aac)$/i);
  return match ? match[1] : path.split('/').pop() || path;
}

export function extractPostId(url: string): string | null {
  const match = url.match(POST_URL_REGEX);
  return match ? match[2] : null;
}

export function buildPostUrl(type: string, id: string): string {
  return `https://www.instagram.com/${type}/${id}/`;
}

// ==================== QUALITY SCORING ====================

export function getQualityScore(url: string): number {
  // A reel's sound comes in several bitrates too: the highest is kept.
  if (isAudio(url)) return extractBitrate(url);
  if (isVideo(url)) {
    // Use extractBitrate for accurate quality detection
    const bitrate = extractBitrate(url);
    if (bitrate > 0) return 10000 + Math.floor(bitrate / 1000);
    
    // HD indicators in URL as fallback
    if (url.includes('_hd') || url.includes('bytestart=0')) return 30000;
    return url.includes('/v/t2/') ? 25000 : 15000;
  }
  
  // Images: Parse all possible resolution indicators
  for (const pattern of IMAGE_SIZE_PATTERNS) {
    const match = url.match(pattern);
    if (match) {
      const width = parseInt(match[1], 10);
      if (width >= 150) return width; // Valid resolution, use as score
    }
  }
  
  // URLs without size params are usually full-size
  if (!url.includes('stp=') && !url.includes('_p')) return 25000;
  return url.includes('stp=') ? 19000 : 20000;
}
