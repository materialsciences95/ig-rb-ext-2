// KVS (Kernel Video Sharing) player support. Pages configure the player with an
// inline `flashvars` object whose video URLs may be obfuscated as
// `function/0/<url>`: the 32-char hash in the path is shuffled using a token
// derived from `license_code`. Ported from yt-dlp's GenericIE._kvs_get_real_url.

const OBFUSCATED_PREFIX = 'function/0/';
const HASH_LENGTH = 32;

export interface KvsVideo {
  url: string;
  thumbnailUrl?: string;
}

function licenseToken(licenseCode: string): number[] {
  const license = licenseCode.replace(/\$/g, '');
  const values = [...license].map(Number);
  const modified = license.replace(/0/g, '1');
  const center = Math.floor(modified.length / 2);
  const frontHalf = Number(modified.slice(0, center + 1));
  const backHalf = Number(modified.slice(center));
  const mixed = String(4 * Math.abs(frontHalf - backHalf)).slice(0, center + 1);
  return [...mixed].flatMap((digit, index) =>
    [0, 1, 2, 3].map(offset => (values[index + offset] + Number(digit)) % 10));
}

/** Decode a KVS `function/0/` URL; plain URLs are returned unchanged. */
export function decodeKvsUrl(videoUrl: string, licenseCode: string): string {
  if (!videoUrl.startsWith(OBFUSCATED_PREFIX)) return videoUrl;
  const url = new URL(videoUrl.slice(OBFUSCATED_PREFIX.length));
  const token = licenseToken(licenseCode);
  const parts = url.pathname.split('/');
  if (token.length < HASH_LENGTH || !parts[3] || parts[3].length < HASH_LENGTH) return url.href; // unknown scheme
  const hash = parts[3].slice(0, HASH_LENGTH);
  const indices = [...Array(HASH_LENGTH).keys()];
  let accum = 0;
  for (let src = HASH_LENGTH - 1; src >= 0; src--) {
    accum += token[src];
    const dest = (src + accum) % HASH_LENGTH;
    [indices[src], indices[dest]] = [indices[dest], indices[src]];
  }
  parts[3] = indices.map(index => hash[index]).join('') + parts[3].slice(HASH_LENGTH);
  url.pathname = parts.join('/');
  return url.href;
}

const quoted = (key: string) => new RegExp(`\\b${key}\\s*:\\s*(['"])(.*?)\\1`);

/**
 * Find the best-quality video in a script that defines KVS flashvars.
 * Quality comes from `<key>_text` labels like "720p"; unlabeled later
 * alternates win ties, matching KVS's usual low-to-high ordering.
 */
export function extractKvsVideo(script: string, pageUrl: string): KvsVideo | null {
  const licenseCode = script.match(quoted('license_code'))?.[2];
  if (!licenseCode) return null;
  let best: { url: string; quality: number } | null = null;
  for (const match of script.matchAll(/\b(video_(?:url|alt_url\d*))\s*:\s*(['"])(.*?)\2/g)) {
    const [, key, , value] = match;
    if (!value.includes('/get_file/')) continue;
    const quality = Number(script.match(quoted(`${key}_text`))?.[2].match(/\d+/)?.[0] ?? 0);
    if (!best || quality >= best.quality) {
      best = { url: new URL(decodeKvsUrl(value, licenseCode), pageUrl).href, quality };
    }
  }
  if (!best) return null;
  const preview = script.match(quoted('preview_url'))?.[2];
  return { url: best.url, ...(preview ? { thumbnailUrl: new URL(preview, pageUrl).href } : {}) };
}
