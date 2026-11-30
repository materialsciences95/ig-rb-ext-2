// DOM Observers - MutationObserver and IntersectionObserver
// Implements IDomObserver (Lifecycle interface)

import type { LogFn } from './types';
import type { IMediaWriter, IPostUrlExtractor, IDomObserver } from './interfaces';
import { SCAN_DEBOUNCE } from './constants';

// Feed media watched for preemptive capture as it nears the screen.
const FEED_SELECTOR = 'article img[srcset], article video, main article, section article';
// Added content worth a rescan; everything else (buttons, counters, text) is ignored.
const MEDIA_SELECTOR = 'img, video, article';

export class DomObservers implements IDomObserver {
  private observer: MutationObserver | null = null;
  private intersectionObserver: IntersectionObserver | null = null;
  private observedElements = new WeakSet<Element>();
  private scanTimeout: number | null = null;

  constructor(
    _log: LogFn,  // Reserved for future logging
    private collection: IMediaWriter,
    private postUrlExtractor: IPostUrlExtractor,
    _getCurrentPostUrl: () => string | null,  // Reserved for future use
    private isRunning: () => boolean,
    private onScan: () => void
  ) {}

  // ==================== MUTATION OBSERVER ====================

  startMutationObserver(): void {
    // Only newly added subtrees are searched, and a scan runs at most once per
    // SCAN_DEBOUNCE while media keeps arriving (Instagram mutates constantly).
    this.observer = new MutationObserver(mutations => {
      if (!this.isRunning()) return;
      let addedMedia = false;
      for (const mutation of mutations) {
        // Instagram reuses <img>/<video> elements between posts and slides, swapping src/srcset.
        if (mutation.type === 'attributes') {
          addedMedia ||= ['IMG', 'VIDEO', 'SOURCE'].includes((mutation.target as Element).tagName);
          continue;
        }
        for (const node of mutation.addedNodes) {
          if (!(node instanceof Element) || !(node.matches(MEDIA_SELECTOR) || node.querySelector(MEDIA_SELECTOR))) continue;
          addedMedia = true;
          this.observeWithin(node);
        }
      }
      if (!addedMedia || this.scanTimeout) return;
      this.scanTimeout = window.setTimeout(() => {
        this.scanTimeout = null;
        this.onScan();
      }, SCAN_DEBOUNCE);
    });
    
    this.observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'srcset'] });
  }

  stopMutationObserver(): void {
    if (this.scanTimeout) clearTimeout(this.scanTimeout);
    this.scanTimeout = null;
    this.observer?.disconnect();
    this.observer = null;
  }

  // ==================== INTERSECTION OBSERVER ====================

  startIntersectionObserver(): void {
    this.intersectionObserver = new IntersectionObserver(
      (entries) => {
        if (!this.isRunning()) return;
        entries
          .filter(e => e.isIntersecting)
          .forEach(e => this.preemptiveScan(e.target));
      },
      { rootMargin: '200px', threshold: 0.1 } // Start scanning 200px before visible
    );
    
    this.observeFeedImages();
  }

  stopIntersectionObserver(): void {
    this.intersectionObserver?.disconnect();
    this.intersectionObserver = null;
  }

  // ==================== FEED OBSERVATION ====================

  observeFeedImages(): void {
    this.observeWithin(document.body);
  }

  /** Watch feed images, videos and articles in `root` (inclusive) that aren't watched yet. */
  private observeWithin(root: Element): void {
    if (!this.intersectionObserver) return;
    const found = root.matches(FEED_SELECTOR) ? [root, ...root.querySelectorAll(FEED_SELECTOR)] : root.querySelectorAll(FEED_SELECTOR);
    for (const element of found) {
      if (this.observedElements.has(element)) continue;
      this.observedElements.add(element);
      this.intersectionObserver.observe(element);
    }
  }

  // ==================== PREEMPTIVE SCANNING ====================

  private preemptiveScan(element: Element): void {
    if (!this.isRunning()) return;
    
    // Get post URL from article
    const article = element.tagName === 'ARTICLE' ? element : element.closest('article');
    const postUrl = this.postUrlExtractor.getPostUrlFromArticle(article, null);
    if (!postUrl) return;
    
    // Handle article elements - trigger a full scan
    if (element.tagName === 'ARTICLE') {
      this.onScan();
      this.intersectionObserver?.unobserve(element);
      return;
    }
    
    // Handle video elements
    if (element.tagName === 'VIDEO') {
      const video = element as HTMLVideoElement;
      const src = video.currentSrc || video.src || video.getAttribute('src');
      if (src && !src.startsWith('blob:')) {
        this.collection.addMedia(postUrl, src, 'Preemptive Video');
      }
      this.intersectionObserver?.unobserve(element);
      return;
    }
    
    // Handle image elements - extract srcset URLs
    const srcset = element.getAttribute('srcset');
    if (srcset) {
      for (const entry of srcset.split(',')) {
        const url = entry.trim().split(/\s+/)[0];
        if (url) this.collection.addMedia(postUrl, url, 'Preemptive');
      }
    }
    
    // Also get src/currentSrc
    const img = element as HTMLImageElement;
    const src = img.currentSrc || img.src;
    if (src && !src.startsWith('blob:')) {
      this.collection.addMedia(postUrl, src, 'Preemptive');
    }
    
    // Stop observing this element
    this.intersectionObserver?.unobserve(element);
  }
}
