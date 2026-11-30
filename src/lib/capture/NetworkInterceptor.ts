// Network Interceptor - the page's requests as the PerformanceObserver lists them.
// Implements INetworkInterceptor (Lifecycle interface). The content script's isolated world
// can't see the page's fetch or XMLHttpRequest (wrapping them there caught nothing the page
// asked for: removed in the deep review's F11); a page-world script would (TODO.md section 3).

import type { LogFn } from './types';
import type { IMediaWriter, IVideoCandidateStore, INetworkInterceptor } from './interfaces';
import { isValidVideoUrl, isValidAudioUrl, cleanVideoUrl, isVideo } from './UrlUtils';
import { CDN_PATTERN } from './constants';
import { POST_LINK_SELECTOR, activeVideo, isStoryUrl, postUrlForElement, postUrlFromHref } from './postUrl';

const FEED_URL = 'https://www.instagram.com/feed/';

/** A file's name, which every size and signature of it keeps. */
const fileName = (url: string) => url.split(/[?#]/)[0].split('/').pop() ?? '';

/**
 * The post of the article a picture of this file sits in (its own feed post, not the one beside it),
 * or the post its element otherwise belongs to (`postUrlForElement`); null when no picture shows it.
 */
function shownPost(mediaUrl: string): string | null {
  const name = fileName(mediaUrl);
  if (!/\.(jpe?g|png|webp|heic)$/i.test(name)) return null;
  for (const img of document.querySelectorAll('img')) {
    if (![img.currentSrc, img.src, img.getAttribute('srcset') ?? ''].some(value => value.includes(name))) continue;
    const article = img.closest('article');
    const post = article ? postUrlFromHref(article.querySelector(POST_LINK_SELECTOR)?.getAttribute('href')) : postUrlForElement(img);
    if (post) return post;
  }
  return null;
}

export class NetworkInterceptor implements INetworkInterceptor {
  private performanceObserver: PerformanceObserver | null = null;
  private isActive = false;

  constructor(
    private log: LogFn,
    private collection: IMediaWriter & IVideoCandidateStore,
    private getCurrentPostUrl: () => string | null,
    private isRunning: () => boolean,
    // Auto-detect: pictures as they load too. Off, only streams are caught (a scan finds pictures later; a played stream it can't).
    private detectsPictures: () => boolean = () => true
  ) {}

  // ==================== SETUP ====================

  start(): void {
    if (this.isActive) return;
    this.isActive = true;
    this.setupPerformanceObserver();
  }

  stop(): void {
    this.isActive = false;
    this.stopPerformanceObserver();
  }

  // ==================== POST URL DETECTION ====================

  /**
   * The post a media request belongs to: the open post; else, for a picture the page shows, the
   * post around it (`shownPost`); else the post of the video being watched (a feed or grid plays
   * one at a time, and its picture and sound streams load while it plays); else the one feed
   * article in view. `guessed`: none of those was certain (several articles in view, or none),
   * so a scan that finds the file in its own post moves it there (`MediaCollection.addMedia`).
   */
  private postFor(mediaUrl: string): { postUrl: string; guessed: boolean } {
    const current = this.getCurrentPostUrl();
    if (current) return { postUrl: current, guessed: false };
    const shown = shownPost(mediaUrl);
    if (shown) return { postUrl: shown, guessed: false };
    const playing = postUrlForElement(activeVideo());
    if (playing) return { postUrl: playing, guessed: !isVideo(mediaUrl) };
    const inView = [...document.querySelectorAll('main article, section article')].filter(article => {
      const rect = article.getBoundingClientRect();
      return rect.top < window.innerHeight && rect.bottom > 0;
    });
    const only = inView.length === 1 ? postUrlFromHref(inView[0].querySelector(POST_LINK_SELECTOR)?.getAttribute('href')) : null;
    return { postUrl: only ?? FEED_URL, guessed: true };
  }

  /** Adds a file found by its request, under the post `postFor` names for it. */
  private add(url: string, source: string): boolean {
    const { postUrl, guessed } = this.postFor(url);
    return this.collection.addMedia(postUrl, url, source, guessed);
  }

  // ==================== PERFORMANCE OBSERVER ====================

  private setupPerformanceObserver(): void {
    try {
      this.performanceObserver = new PerformanceObserver((list) => {
        if (!this.isRunning()) return;

        for (const entry of list.getEntries()) {
          const resEntry = entry as PerformanceResourceTiming;
          const url = resEntry.name;

          // Capture video URLs in real-time
          if (isValidVideoUrl(url)) {
            this.collection.addVideoCandidate(url);

            // Always try to add videos - use fallback for feed
            const cleaned = cleanVideoUrl(url);
            if (this.add(cleaned, 'Perf Observer')) {
              this.log(`Perf video: ${cleaned.substring(0, 35)}...`, 'network');
            }
          }

          // Capture audio URLs in real-time
          if (isValidAudioUrl(url)) {
            if (this.add(url, 'Perf Observer')) {
              this.log(`Perf audio: ${url.substring(0, 35)}...`, 'network');
            }
          }

          // Also capture images from Performance API. Not on a story: the viewer loads the
          // stories around it too, and shows its own from the cache (DomScanner.scanStory).
          if ((resEntry.initiatorType === 'img' || resEntry.initiatorType === 'fetch') && this.detectsPictures()) {
            const { postUrl, guessed } = this.postFor(url);
            if (CDN_PATTERN.test(url) && /\.(jpg|jpeg|png)/i.test(url) && !isStoryUrl(postUrl)) {
              this.collection.addMedia(postUrl, url, 'Perf Observer', guessed);
            }
          }
        }
      });

      this.performanceObserver.observe({ entryTypes: ['resource'] });
      this.log('PerformanceObserver started', 'info');
    } catch (e) {
      this.log('PerformanceObserver not supported', 'warn');
    }
  }

  private stopPerformanceObserver(): void {
    try {
      this.performanceObserver?.disconnect();
      this.performanceObserver = null;
    } catch {}
  }
}
