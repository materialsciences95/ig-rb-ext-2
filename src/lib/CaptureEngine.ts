// Capture Engine - Instagram Media URL Collector
// Main orchestrator that combines all capture modules
// Applies Dependency Inversion Principle - depends on abstractions

import type { CaptureEngineOptions, CaptureStats, MediaItem, LogType } from './capture/types';
import { MediaCollection } from './capture/MediaCollection';
import { DomScanner } from './capture/DomScanner';
import { NetworkInterceptor } from './capture/NetworkInterceptor';
import { PostDetector } from './capture/PostDetector';
import { CarouselNavigator } from './capture/CarouselNavigator';
import { AutoNavigator } from './capture/AutoNavigator';
import { DomObservers } from './capture/DomObservers';

// Build ID generated at compile time - changes only when rebuilt
const BUILD_ID = __BUILD_ID__;

export class CaptureEngine {
  // A unique identifier for this build of the engine
  public readonly buildId = BUILD_ID;

  // State
  private isRunning = false;
  // Rescan as the page adds media (the DOM observers); off, only a scan (or auto-capture) looks.
  private autoDetect = true;

  // Modules
  private collection: MediaCollection;
  private domScanner: DomScanner;
  private networkInterceptor: NetworkInterceptor;
  private postDetector: PostDetector;
  private carouselNavigator: CarouselNavigator;
  private autoNavigator: AutoNavigator;
  private domObservers: DomObservers;

  constructor(private options: CaptureEngineOptions) {
    // Initialize logger shorthand
    const log = (msg: string, type: LogType) => this.options.onLog(msg, type);

    // Initialize modules in dependency order
    this.collection = new MediaCollection(log, options.onStatsChange);
    
    // PostDetector uses IUsernameStore interface from collection
    this.postDetector = new PostDetector(log, this.collection);
    
    // DomScanner uses IMediaWriter & IVideoCandidateStore from collection
    this.domScanner = new DomScanner(
      log,
      this.collection,
      () => this.postDetector.getCurrentPostUrl()
    );
    
    // NetworkInterceptor uses IMediaWriter & IVideoCandidateStore from collection
    this.networkInterceptor = new NetworkInterceptor(
      log,
      this.collection,
      () => this.postDetector.getCurrentPostUrl(),
      () => this.isRunning,
      () => this.autoDetect
    );
    
    // CarouselNavigator uses IVisibilityChecker from domScanner
    this.carouselNavigator = new CarouselNavigator(
      log,
      this.domScanner,
      () => this.isRunning,
      () => this.autoNavigator.isActive()
    );
    
    // AutoNavigator uses multiple interfaces from collection, scanner, postDetector, carouselNavigator
    this.autoNavigator = new AutoNavigator(
      log,
      this.collection,
      this.domScanner,
      this.postDetector,
      this.carouselNavigator,
      () => this.isRunning,
      options.onPostCounterChange
    );
    
    // DomObservers uses IMediaWriter, IPostUrlExtractor from domScanner
    this.domObservers = new DomObservers(
      log,
      this.collection,
      this.domScanner,
      () => this.postDetector.getCurrentPostUrl(),
      () => this.isRunning,
      () => this.scanCurrentPage()
    );
    
  }

  private log(message: string, type: LogType = 'info') {
    this.options.onLog(message, type);
  }

  // ==================== PUBLIC API ====================

  start(): void {
    if (this.isRunning) return;
    this.isRunning = true;

    this.log(`Capture Engine starting. Build ID: ${this.buildId}`, 'info');

    // Start all interceptors and observers. Videos and sound are caught as they load, whatever
    // auto-detect says: a stream played (blob:) can't be found on the page afterwards. Pictures
    // as they load only with auto-detect (a scan finds them).
    this.networkInterceptor.start();
    if (this.autoDetect) this.startObservers();

    // Initial scan, once the page has drawn its first posts
    setTimeout(() => {
      if (this.autoDetect) this.domObservers.observeFeedImages();
      const found = this.scanCurrentPage();
      if (found === 0) {
        this.log('Ready - browse Instagram', 'info');
      }
    }, 500);
  }

  stop(): void {
    this.isRunning = false;
    this.autoNavigator.stop();
    
    this.stopObservers();
    this.networkInterceptor.stop();
  }

  /**
   * Auto-detect: rescan as the page adds media (posts scrolled to, slides swapped), as the
   * gallery's auto does. Off, the page is looked at only on a scan, or by auto-capture.
   */
  setAutoDetect(on: boolean): void {
    if (on === this.autoDetect) return;
    this.autoDetect = on;
    if (!this.isRunning) return;
    if (on) {
      this.startObservers();
      this.scanCurrentPage();
    } else {
      this.stopObservers();
    }
  }

  private startObservers(): void {
    this.domObservers.startMutationObserver();
    this.domObservers.startIntersectionObserver(); // and watches the feed's images drawn so far
  }

  private stopObservers(): void {
    this.domObservers.stopMutationObserver();
    this.domObservers.stopIntersectionObserver();
  }

  clear(): void {
    this.collection.clear();
  }

  // ==================== SCANNING ====================

  scanCurrentPage(): number {
    if (!this.isRunning) return 0;
    
    const postUrl = this.postDetector.getCurrentPostUrl();
    if (postUrl) {
      this.postDetector.setPostUsername(postUrl);
    }
    
    let found = 0;
    found += this.domScanner.scanCurrentPage();
    found += this.domScanner.scanPerformanceEntries(postUrl);
    found += this.domScanner.scanPerformanceForVideos(postUrl);
    found += this.collection.collectBestVideos(postUrl);
    
    return found;
  }

  // ==================== AUTO NAVIGATION ====================

  startAutoNav(onComplete: () => void): boolean {
    return this.autoNavigator.start(onComplete);
  }

  stopAutoNav(): void {
    this.autoNavigator.stop();
  }

  // ==================== DATA ACCESS ====================

  getStats(): CaptureStats {
    return this.collection.getStats();
  }

  getMediaItems(): MediaItem[] {
    return this.collection.getMediaItems();
  }

  /** The pictures listed that are now on their videos' cards (`MediaCollection.getFoldedCovers`). */
  getFoldedCovers(): { postUrl: string; mediaUrl: string }[] {
    return this.collection.getFoldedCovers();
  }

  /** Media found outside the engine's own scans (the page's API answers), for `postUrl`. */
  addMedia(postUrl: string, mediaUrl: string, source: string): boolean {
    return this.collection.addMedia(postUrl, mediaUrl, source);
  }

  /** The pages Instagram's own answers name for media (`MediaCollection.notePages`). */
  notePages(media: { postUrl: string; mediaUrl: string }[]): void {
    this.collection.notePages(media);
  }

  removeMedia(postUrl: string, mediaUrl: string): boolean {
    return this.collection.removeMedia(postUrl, mediaUrl);
  }
}
