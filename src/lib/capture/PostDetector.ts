// Post Detector - post URL and username detection
// Implements IPostUrlProvider, IContentTypeDetector, IUsernameExtractor (Interface Segregation)

import type { LogFn, ContentType } from './types';
import type { IUsernameStore, IPostUrlProvider, IContentTypeDetector, IUsernameExtractor } from './interfaces';
import { extractPostDetails, overlayDetails } from './postDetails';
import { POST_LINK_SELECTOR, postUrlFromHref, storyUrlFromPath } from './postUrl';

export class PostDetector implements IPostUrlProvider, IContentTypeDetector, IUsernameExtractor {
  constructor(
    private log: LogFn,
    private usernameStore: IUsernameStore
  ) {}

  // ==================== POST URL DETECTION ====================

  getCurrentPostUrl(): string | null {
    // The page's own address: a post, a reel, or the reel showing in the Reels tab
    const fromPath = postUrlFromHref(location.pathname) ?? storyUrlFromPath(location.pathname);
    if (fromPath) return fromPath;

    // A post opened in a modal over a grid or feed
    for (const container of ['div[role="dialog"]', 'div[role="presentation"]']) {
      for (const link of document.querySelectorAll(`${container} :is(${POST_LINK_SELECTOR})`)) {
        const fromLink = postUrlFromHref(link.getAttribute('href'));
        if (fromLink) return fromLink;
      }
    }

    return null;
  }

  getPostId(postUrl: string): string {
    return postUrl.split('/').slice(-2, -1)[0];
  }

  // ==================== USERNAME EXTRACTION ====================

  /**
   * The author when the post's own link doesn't name it: an open post's header, else, on a reel's
   * page or the Reels tab, the name on the reel's overlay. Not a "username" in the page's scripts:
   * the first one there is as likely the viewer's own account or another post's.
   */
  extractUsername(): string | null {
    const article = document.querySelector('div[role="dialog"] article, main article');
    if (article) {
      const link = article.querySelector('header a[href^="/"][role="link"]');
      const href = link?.getAttribute('href');
      if (href && !href.includes('/p/') && !href.includes('/reel/')) {
        const name = href.replace(/^\/|\/$/g, '').split('/')[0];
        if (name && !['explore', 'accounts', 'direct'].includes(name)) return name;
      }
    }
    return /^\/(?:[^/]+\/)?(?:reels?|tv)\//.test(location.pathname) ? overlayDetails().username ?? null : null;
  }

  setPostUsername(postUrl: string): void {
    // The caption and date may load after the media, so they are looked up on every scan.
    const details = extractPostDetails(postUrl);
    this.usernameStore.setPostDetails(postUrl, details);
    if (this.usernameStore.getPostUsername(postUrl)) return;
    // The post's own link names its author; the page-wide guesses can pick up another account.
    const username = details.username ?? this.extractUsername();
    if (username) {
      this.usernameStore.setPostUsername(postUrl, username);
      this.log(`User: @${username}`, 'info');
    }
  }

  // ==================== CONTENT TYPE DETECTION ====================

  hasVideoInCurrentPost(): boolean {
    const article = document.querySelector('div[role="dialog"] article, main article');
    if (!article) return false;
    
    // Check for video elements that are actually visible/playing
    const videos = article.querySelectorAll('video');
    for (const video of videos) {
      const rect = video.getBoundingClientRect();
      if (rect.width > 100 && rect.height > 100) {
        return true;
      }
    }
    
    // Also check if URL indicates a reel
    if (location.pathname.includes('/reel')) {
      return true;
    }
    
    return false;
  }

  getCurrentContentType(isCarouselPost: () => boolean): ContentType {
    if (location.pathname.includes('/reel')) return 'video';
    
    if (isCarouselPost()) return 'carousel';
    
    if (this.hasVideoInCurrentPost()) return 'video';
    
    // Check if there are visible images
    const article = document.querySelector('div[role="dialog"] article, main article');
    if (article) {
      const images = article.querySelectorAll('img[srcset], img[src*="cdninstagram"], img[src*="fbcdn"]');
      for (const img of images) {
        const rect = (img as HTMLElement).getBoundingClientRect();
        if (rect.width > 200 && rect.height > 200) {
          return 'image';
        }
      }
    }
    
    return 'unknown';
  }
}
