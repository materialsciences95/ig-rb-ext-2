// Capture Engine Constants

// ==================== TIMING ====================
export const AUTO_NAV_DELAY = 1200;
export const SCAN_DEBOUNCE = 500;
export const CLEANUP_INTERVAL = 60000; // 1 minute
export const MAX_RETRIES = 3;
export const VIDEO_WAIT_TIME = 1500;
export const IMAGE_WAIT_TIME = 800;
export const CAROUSEL_SLIDE_DELAY = 600;
export const CAROUSEL_SCAN_DELAY = 300;

// ==================== LIMITS ====================
export const MAX_SEEN_URLS = 10000;
export const MAX_CAROUSEL_SLIDES = 20;

// ==================== URL PATTERNS ====================
export const CDN_PATTERN = /cdninstagram|fbcdn/i;
// /p/CODE, /reel/CODE, /reels/CODE (the Reels tab) and /tv/CODE; not /reels/audio/ID.
export const POST_URL_REGEX = /\/(p|reels?|tv)\/(?!audio\/)([\w-]+)/;
export const MEDIA_URL_REGEX = /(https?:[^"'\s]*(?:cdninstagram|fbcdn)[^"'\s]*)/gi;

// ==================== EXCLUDED URL PATTERNS ====================
// Profile pics, small thumbnails, non-media paths
export const EXCLUDED_PATTERNS = [
  '/rsrc.php',
  '150x150', '240x240', '320x320', // Small sizes
  '_s.jpg', 's150x150', 's240x240', // Size suffixes
  '/liked_by/', '/stories/', '/comments/',
  'emoji', '/static/', '/images/ico/',
];

// ==================== DOM SELECTORS ====================
// Fallback selectors for resilience against DOM changes

export const ARTICLE_SELECTORS = [
  'div[role="dialog"] article',
  'div[role="presentation"] article',
  'main article',
  'section > main article',
  'article[role="presentation"]',
];

export const IMAGE_SELECTORS = [
  'article img[srcset]',
  'article div[role="presentation"] img',
  'article div[class*="_a"] img[src*="cdninstagram"]',
  'article img[src*="fbcdn"]',
  'article img[sizes]',
];

export const VIDEO_SELECTORS = [
  'article video',
  'article video[src]',
  'div[role="dialog"] video',
  'main video',
];

export const AUDIO_SELECTORS = [
  'article audio',
  'article audio[src]',
  'div[role="dialog"] audio',
  'main audio',
];

export const CAROUSEL_INDICATOR_SELECTORS = [
  'div[style*="flex-direction: row"] > div',
  'div[class*="_acay"] > div',
  'div[class*="Indicator"] > div',
];

export const NEXT_BUTTON_LABELS = [
  'Next',
  'Go to next slide',
  'Next slide',
  'Go forward',
];

// ==================== IMAGE QUALITY PATTERNS ====================
export const IMAGE_SIZE_PATTERNS = [
  /_p(\d+)x(\d+)/,      // _p1080x1080
  /_(\d{3,4})x(\d{3,4})/, // _1080x1080
  /w(\d{3,4})/,          // w1080
  /s(\d{3,4})x(\d{3,4})/, // s1080x1080
  /_(\d{3,4})\./         // _1080.
];
