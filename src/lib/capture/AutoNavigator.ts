// Auto Navigator - post-to-post navigation
// Implements IAutoNavigator interface

import type { LogFn } from './types';
import type {
  IMediaCollection,
  IScanner,
  IPerformanceScanner,
  IPostUrlProvider,
  IContentTypeDetector,
  IUsernameExtractor,
  ICarouselNavigator,
  IAutoNavigator,
} from './interfaces';
import {
  AUTO_NAV_DELAY,
  MAX_RETRIES,
  VIDEO_WAIT_TIME,
  IMAGE_WAIT_TIME,
} from './constants';

export class AutoNavigator implements IAutoNavigator {
  private autoNavActive = false;
  private autoNavTimeout: number | null = null;
  private postCounter = 0;

  constructor(
    private log: LogFn,
    private collection: IMediaCollection,
    private scanner: IScanner & IPerformanceScanner,
    private postDetector: IPostUrlProvider & IContentTypeDetector & IUsernameExtractor,
    private carouselNavigator: ICarouselNavigator,
    private isRunning: () => boolean,
    private onPostCounterChange: (count: number) => void
  ) {}

  // ==================== PUBLIC API ====================

  isActive(): boolean {
    return this.autoNavActive;
  }

  start(onComplete: () => void): boolean {
    if (!this.postDetector.getCurrentPostUrl()) return false;
    this.autoNavActive = true;
    this.postCounter = 0;
    this.autoNavigateLoop(onComplete);
    return true;
  }

  stop(): void {
    this.autoNavActive = false;
    if (this.autoNavTimeout) {
      clearTimeout(this.autoNavTimeout);
      this.autoNavTimeout = null;
    }
  }

  getPostCounter(): number {
    return this.postCounter;
  }

  // ==================== NAVIGATION LOOP ====================

  private async autoNavigateLoop(onComplete: () => void): Promise<void> {
    if (!this.autoNavActive || !this.isRunning()) return;
    
    const currentUrl = this.postDetector.getCurrentPostUrl();
    if (!currentUrl) {
      this.log('Navigate to a post first', 'warn');
      this.stop();
      onComplete();
      return;
    }
    
    this.postCounter++;
    this.onPostCounterChange(this.postCounter);
    
    const postId = this.postDetector.getPostId(currentUrl);
    const contentType = this.postDetector.getCurrentContentType(() => this.carouselNavigator.isCarouselPost());
    this.log(`Post #${this.postCounter}: ${postId} [${contentType}]`, 'info');
    this.postDetector.setPostUsername(currentUrl);
    
    // Scan current page
    let mediaFound = this.scanner.scanCurrentPage();
    mediaFound += this.scanner.scanPerformanceEntries(currentUrl);
    mediaFound += this.scanner.scanPerformanceForVideos(currentUrl);
    
    // For video content, wait longer for quality variants
    const waitTime = contentType === 'video' ? VIDEO_WAIT_TIME : IMAGE_WAIT_TIME;
    await this.sleep(waitTime);
    if (!this.autoNavActive || !this.isRunning()) return;
    
    // Collect best quality videos
    if (contentType === 'video' || this.postDetector.hasVideoInCurrentPost()) {
      mediaFound += this.collection.collectBestVideos(currentUrl);
      
      // If still no video, wait a bit more and try again
      if (mediaFound === 0) {
        this.log('Waiting for video quality variants...', 'info');
        await this.sleep(1500);
        if (!this.autoNavActive || !this.isRunning()) return;
        mediaFound += this.scanner.scanPerformanceForVideos(currentUrl);
        mediaFound += this.collection.collectBestVideos(currentUrl);
      }
    }
    
    // Try carousel navigation only if it's a carousel post
    if (this.carouselNavigator.isCarouselPost()) {
      const carouselFound = await this.carouselNavigator.navigateCarousel(() => {
        let found = this.scanner.scanCurrentPage();
        found += this.scanner.scanPerformanceEntries(currentUrl);
        return found;
      });
      if (carouselFound > 0) {
        this.log(`Carousel: ${carouselFound} slides scanned`, 'info');
        mediaFound += carouselFound;
      }
    }
    
    // Retry logic if no media found
    if (mediaFound === 0) {
      mediaFound = await this.retryMediaCollection(postId, currentUrl);
    }
    
    const postMedia = this.collection.getCollectedUrls(currentUrl);
    this.log(`Post ${postId}: ${postMedia?.size || 0} raw URLs`, postMedia?.size ? 'success' : 'warn');
    
    // Navigate to next post
    await this.sleep(AUTO_NAV_DELAY);
    if (!this.autoNavActive || !this.isRunning()) return;
    
    const navigated = await this.navigateToNext(currentUrl);
    if (!navigated) {
      this.log('Auto-navigation complete', 'success');
      this.stop();
      onComplete();
      return;
    }
    
    // Schedule next iteration
    this.autoNavTimeout = window.setTimeout(() => this.autoNavigateLoop(onComplete), 500);
  }

  // ==================== RETRY LOGIC ====================

  private async retryMediaCollection(postId: string, currentUrl: string): Promise<number> {
    let mediaFound = 0;
    
    for (let retry = 1; retry <= MAX_RETRIES; retry++) {
      this.log(`Retry ${retry}/${MAX_RETRIES} for ${postId}...`, 'info');
      await this.sleep(500 * retry);
      if (!this.autoNavActive || !this.isRunning()) return mediaFound;
      
      // Scan again and try to collect best videos
      mediaFound = this.scanner.scanCurrentPage();
      mediaFound += this.collection.collectBestVideos(currentUrl);
      if (mediaFound > 0) break;
      
      // Also try scanning performance entries again
      mediaFound += this.scanner.scanPerformanceEntries(currentUrl);
      mediaFound += this.scanner.scanPerformanceForVideos(currentUrl);
      if (mediaFound > 0) break;
    }
    
    return mediaFound;
  }

  // ==================== POST NAVIGATION ====================

  private async navigateToNext(beforeUrl: string): Promise<boolean> {
    const beforePath = location.pathname;
    this.navigateToNextPost();
    
    await this.sleep(1000);
    if (!this.autoNavActive || !this.isRunning()) return false;
    
    const afterUrl = this.postDetector.getCurrentPostUrl();
    const pathChanged = location.pathname !== beforePath;
    const postChanged = afterUrl && beforeUrl && afterUrl !== beforeUrl;
    
    if (!pathChanged && !postChanged) {
      await this.sleep(800);
      const retryUrl = this.postDetector.getCurrentPostUrl();
      if (!retryUrl || retryUrl === beforeUrl) {
        return false; // Navigation complete
      }
    }
    
    return true;
  }

  private findNextPostButton(): Element | null {
    for (const btn of document.querySelectorAll('button[aria-label="Next"], div[role="button"][tabindex="0"]')) {
      const rect = btn.getBoundingClientRect();
      const atEdge = rect.right > window.innerWidth - 60;
      const centered = rect.top > window.innerHeight * 0.3 && rect.bottom < window.innerHeight * 0.7;
      if (atEdge && centered && !btn.closest('article') && (btn as HTMLElement).offsetParent) return btn;
    }
    
    for (const svg of document.querySelectorAll('svg[aria-label="Next"], svg[aria-label="Go to next post"]')) {
      const btn = svg.closest('button, div[role="button"]');
      if (btn && !btn.closest('article') && btn.getBoundingClientRect().right > window.innerWidth - 100) return btn;
    }
    
    return null;
  }

  private navigateToNextPost(): void {
    const btn = this.findNextPostButton();
    if (btn) {
      (btn as HTMLElement).click();
      return;
    }
    
    // Fallback: keyboard navigation
    document.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'ArrowRight',
      code: 'ArrowRight',
      keyCode: 39,
      bubbles: true
    }));
  }

  // ==================== UTILITIES ====================

  private sleep(ms: number): Promise<void> {
    return new Promise(r => setTimeout(r, ms));
  }
}
