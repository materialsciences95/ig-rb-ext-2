// Segregated Interfaces - Interface Segregation Principle
// Small, focused interfaces that clients depend on only what they need

import type { LogType, CaptureStats, MediaItem, ContentType, PostDetails } from './types';

// ==================== CORE INTERFACES ====================

/** For components that need logging */
export interface ILogger {
  log(message: string, type: LogType): void;
}

/** For components with lifecycle management */
export interface ILifecycle {
  start(): void;
  stop(): void;
}

/** For checking running state */
export interface IRunningState {
  isRunning(): boolean;
}

// ==================== MEDIA INTERFACES ====================

/** For components that only need to read media */
export interface IMediaReader {
  getStats(): CaptureStats;
  getMediaItems(): MediaItem[];
  getCollectedUrls(postUrl: string): Set<string> | undefined;
}

/** For components that only need to write media */
export interface IMediaWriter {
  addMedia(postUrl: string, mediaUrl: string, source: string, guessed?: boolean): boolean;
  /** The pages known for media: what is found of them goes there, and what was put under another moves there. */
  notePages(media: { postUrl: string; mediaUrl: string }[]): void;
  /** A picture the page draws in a video's place until it plays: the video's cover, not a picture of the post. */
  noteCover(imageUrl: string): void;
}

/** For components that need to match video with audio */
export interface IVideoAudioMatcher {
  matchVideoToAudio(mediaUrl: string, postUrl: string): void;
}

/** For components that handle video candidates */
export interface IVideoCandidateStore {
  addVideoCandidate(url: string): void;
  getBestVideoUrl(pageKey: string): string | null;
  collectBestVideos(postUrl: string | null): number;
}

/** For username management */
export interface IUsernameStore {
  setPostUsername(postUrl: string, username: string): void;
  /** Keep the caption and date of a post; the date known is kept, the caption replaced only by a longer one. */
  setPostDetails(postUrl: string, details: PostDetails): void;
  getPostUsername(postUrl: string): string | null;
}

/** Full media collection - composite interface */
export interface IMediaCollection extends IMediaReader, IMediaWriter, IVideoCandidateStore, IUsernameStore, IVideoAudioMatcher {
  clear(): void;
}

// ==================== DETECTION INTERFACES ====================

/** For components that detect post URLs */
export interface IPostUrlProvider {
  getCurrentPostUrl(): string | null;
  getPostId(postUrl: string): string;
}

/** For components that detect content type */
export interface IContentTypeDetector {
  getCurrentContentType(isCarouselFn: () => boolean): ContentType;
  hasVideoInCurrentPost(): boolean;
}

/** For username extraction */
export interface IUsernameExtractor {
  extractUsername(): string | null;
  setPostUsername(postUrl: string): void;
}

// ==================== SCANNING INTERFACES ====================

/** For DOM scanning */
export interface IScanner {
  scanCurrentPage(): number;
}

/** For Performance API scanning */
export interface IPerformanceScanner {
  scanPerformanceEntries(postUrl: string | null): number;
  scanPerformanceForVideos(postUrl: string | null): number;
}

/** For element visibility */
export interface IVisibilityChecker {
  isElementVisible(el: Element): boolean;
  getForegroundContainer(): Element;
}

/** For post URL extraction from DOM */
export interface IPostUrlExtractor {
  getPostUrlFromArticle(article: Element | null, fallback: string | null): string | null;
}

// ==================== NAVIGATION INTERFACES ====================

/** For auto-navigation control */
export interface IAutoNavigator {
  start(onComplete: () => void): boolean;
  stop(): void;
  isActive(): boolean;
  getPostCounter(): number;
}

/** For carousel detection and navigation */
export interface ICarouselNavigator {
  isCarouselPost(): boolean;
  findCarouselNextButton(): Element | null;
  navigateCarousel(scanPage: () => number): Promise<number>;
}

// ==================== OBSERVER INTERFACES ====================

/** For DOM observation - separate methods for mutation and intersection observers */
export interface IDomObserver {
  startMutationObserver(): void;
  stopMutationObserver(): void;
  startIntersectionObserver(): void;
  stopIntersectionObserver(): void;
  observeFeedImages(): void;
}

/** For network interception */
export interface INetworkInterceptor extends ILifecycle {}
