// DOM Scanner - element scanning and visibility utilities
// Implements IScanner, IPerformanceScanner, IVisibilityChecker (Interface Segregation)

import type { LogFn } from './types';
import type { IMediaWriter, IVideoCandidateStore, IVideoAudioMatcher, IUsernameStore, IScanner, IPerformanceScanner, IVisibilityChecker, IPostUrlExtractor } from './interfaces';
import {
  isVideo,
  cleanVideoUrl,
  decodeUrl,
  isCdnUrl,
  samePost,
} from './UrlUtils';
import {
  ARTICLE_SELECTORS,
  IMAGE_SELECTORS,
  VIDEO_SELECTORS,
  AUDIO_SELECTORS,
  POST_URL_REGEX,
  MEDIA_URL_REGEX,
  CDN_PATTERN,
} from './constants';
import { POST_LINK_SELECTOR, isReelsTab, isSinglePostPage, isStoryUrl, postUrlFromHref } from './postUrl';
import { articlePostLink, extractArticleDetails, shownMedia } from './postDetails';
import { API_MEDIA_MAX_LENGTH, API_MEDIA_NEEDLE, apiMedia, mediaKeyOf } from '../cdnLookup';
import { videoDrawnWith } from '../thumbnailLink';

export class DomScanner implements IScanner, IPerformanceScanner, IVisibilityChecker, IPostUrlExtractor {
  constructor(
    private log: LogFn,
    private collection: IMediaWriter & IVideoCandidateStore & IVideoAudioMatcher & IUsernameStore,
    private getCurrentPostUrl: () => string | null
  ) {}

  // ==================== VISIBILITY ====================

  isElementVisible(el: Element): boolean {
    const htmlEl = el as HTMLElement;
    if (!htmlEl.offsetParent && htmlEl.style?.display !== 'contents') return false;
    const rect = htmlEl.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  // ==================== CONTAINER DETECTION ====================

  getForegroundContainer(): Element {
    // Try all article selectors for resilience
    for (const sel of ARTICLE_SELECTORS) {
      const el = document.querySelector(sel);
      if (el && this.isElementVisible(el)) {
        return el.closest('div[role="dialog"], div[role="presentation"]') || el.closest('main') || el;
      }
    }
    
    // Fallback: check if we're on a post page
    if (POST_URL_REGEX.test(location.pathname)) {
      const main = document.querySelector('main');
      if (main) return main;
    }
    
    return document.body;
  }

  // ==================== POST URL EXTRACTION ====================

  getPostUrlFromArticle(article: Element | null, fallback: string | null): string | null {
    if (!article) return fallback;
    return postUrlFromHref(articlePostLink(article)?.getAttribute('href')) ?? fallback;
  }

  // ==================== SCANNING ====================

  scanCurrentPage(): number {
    let found = 0;
    const postUrl = this.getCurrentPostUrl();
    this.noteCovers();

    // A story: its picture is in no article (its video comes from the network)
    if (postUrl && isStoryUrl(postUrl)) {
      found += this.scanStory(postUrl);
    } else if (postUrl) {
      found += this.scanOtherPostsThumbnails(postUrl);
      // A specific post URL (modal or direct URL): scan that context. The Reels tab's address
      // names the reel showing; the next and the last are on the page too, and are others'.
      const container = (isReelsTab() && this.shownReel()) || this.getForegroundContainer();
      found += this.scanImages(container, postUrl);
      found += this.scanVideos(container, postUrl);
      found += this.scanAudio(container, postUrl);
      found += this.scanScripts(postUrl);
    } else {
      // Home timeline/feed: scan all visible articles individually
      found += this.scanFeedArticles();
    }

    if (found > 0) this.log(`Scanned: +${found} media`, 'success');
    return found;
  }

  /**
   * The covers of the videos on the page: a picture drawn in a player's place until the video plays,
   * an image of its own (`videoDrawnWith`). It is the video's picture, not one of the post's: told
   * to the collection, which puts it on the video's card however it was found (here, or as it loaded).
   */
  private noteCovers(): void {
    for (const img of document.querySelectorAll('img')) {
      const src = img.currentSrc || img.src;
      if (CDN_PATTERN.test(src) && videoDrawnWith(img)) this.collection.noteCover(src);
    }
  }

  /**
   * On a post's page, or under its modal: a picture inside a link to another post is that post's
   * thumbnail (the "More posts from @user" grid under the post, the grid behind the modal), not this
   * post's media. It goes to the post it links to, which every scan and request then puts it under
   * (`notePages`), with the account the link names (/USER/p/CODE/).
   */
  private scanOtherPostsThumbnails(postUrl: string): number {
    const current = postUrlFromHref(postUrl);
    const media: { postUrl: string; mediaUrl: string }[] = [];
    for (const link of document.querySelectorAll(POST_LINK_SELECTOR)) {
      const href = link.getAttribute('href');
      const post = postUrlFromHref(href);
      if (!post || post === current) continue;
      const pictures = link.querySelectorAll<HTMLImageElement>('img');
      if (!pictures.length) continue;
      const account = href?.match(/^\/([\w.]{1,30})\/(?:p|reels?|tv)\//)?.[1];
      if (account) this.collection.setPostUsername(post, account);
      for (const img of pictures) {
        const sizes = (img.getAttribute('srcset') ?? '').split(',').map(entry => entry.trim().split(/\s+/)[0]);
        for (const url of new Set([img.currentSrc || img.src, ...sizes])) {
          if (url && !url.startsWith('blob:') && CDN_PATTERN.test(url)) media.push({ postUrl: post, mediaUrl: url });
        }
      }
    }
    if (!media.length) return 0;
    this.collection.notePages(media);
    return media.filter(({ postUrl, mediaUrl }) => this.collection.addMedia(postUrl, mediaUrl, 'Post link thumbnail')).length;
  }

  /** On the Reels tab, the reel showing: the largest around the media showing that holds no other video. */
  private shownReel(): Element | null {
    let reel = shownMedia();
    while (reel?.parentElement && reel.parentElement !== document.body && reel.parentElement.querySelectorAll('video').length <= 1) reel = reel.parentElement;
    return reel;
  }

  /** The addresses of the pictures the page shows outside `container`. */
  private picturesOutside(container: Element | null): Set<string> {
    const outside = [...document.querySelectorAll<HTMLImageElement>('img')].filter(img => !container?.contains(img));
    return new Set(outside.map(img => img.currentSrc || img.src));
  }

  /**
   * The story showing: the largest visible picture of the CDN that is no profile picture
   * (`/t51.*-19/`). The viewer also shows the stories before and after it, smaller.
   */
  private scanStory(storyUrl: string): number {
    let largest: { src: string; area: number } | null = null;
    for (const img of document.querySelectorAll<HTMLImageElement>('img')) {
      const src = img.currentSrc || img.src;
      if (!src || !CDN_PATTERN.test(src) || /\/t51\.\d+-19\//.test(src) || !this.isElementVisible(img)) continue;
      const { width, height } = img.getBoundingClientRect();
      if (!largest || width * height > largest.area) largest = { src, area: width * height };
    }
    return largest && this.collection.addMedia(storyUrl, largest.src, 'Story') ? 1 : 0;
  }

  private scanFeedArticles(): number {
    let found = 0;
    const articles = document.querySelectorAll('main article, section article');

    articles.forEach(article => {
      if (!this.isElementVisible(article)) return;

      // Get post URL from this specific article
      const articlePostUrl = this.getPostUrlFromArticle(article, null);
      if (!articlePostUrl) return;

      // Its author, date and caption, read inside this article only, before its media is published.
      this.setArticleDetails(article, articlePostUrl);

      // Scan this article's images
      found += this.scanArticleImages(article, articlePostUrl);

      // Scan this article's videos
      found += this.scanArticleVideos(article, articlePostUrl);

      // Scan this article's audio
      found += this.scanArticleAudio(article, articlePostUrl);
    });

    return found;
  }

  private setArticleDetails(article: Element, postUrl: string): void {
    const details = extractArticleDetails(article);
    if (details.username) this.collection.setPostUsername(postUrl, details.username);
    this.collection.setPostDetails(postUrl, details);
  }

  private scanArticleImages(article: Element, postUrl: string): number {
    let found = 0;
    
    // Get images within this article
    article.querySelectorAll('img[srcset], img[src*="cdninstagram"], img[src*="fbcdn"]').forEach(img => {
      // Try srcset first
      const srcset = img.getAttribute('srcset');
      if (srcset) {
        for (const entry of srcset.split(',')) {
          const url = entry.trim().split(/\s+/)[0];
          if (url && this.collection.addMedia(postUrl, url, 'Feed srcset')) found++;
        }
      }
      
      // Also try src
      const el = img as HTMLImageElement;
      const src = el.currentSrc || el.src;
      if (src && !src.startsWith('blob:') && CDN_PATTERN.test(src)) {
        if (this.collection.addMedia(postUrl, src, 'Feed src')) found++;
      }
    });
    
    return found;
  }

  private scanArticleVideos(article: Element, postUrl: string): number {
    let found = 0;
    
    article.querySelectorAll('video').forEach((video: Element) => {
      const el = video as HTMLVideoElement;
      let src = el.currentSrc || el.src || el.getAttribute('src');
      if (src && !src.startsWith('blob:')) {
        src = cleanVideoUrl(src);
        if (this.collection.addMedia(postUrl, src, 'Feed video')) found++;
      }
      
      // Check source elements
      video.querySelectorAll('source').forEach((source: Element) => {
        let srcUrl = source.getAttribute('src');
        if (srcUrl && !srcUrl.startsWith('blob:')) {
          srcUrl = cleanVideoUrl(srcUrl);
          if (this.collection.addMedia(postUrl, srcUrl, 'Feed video source')) found++;
        }
      });
    });
    
    return found;
  }

  private scanImages(container: Element, postUrl: string | null): number {
    let found = 0;
    const processedImages = new Set<Element>();
    
    for (const selector of IMAGE_SELECTORS) {
      container.querySelectorAll(selector).forEach(img => {
        if (processedImages.has(img)) return;
        processedImages.add(img);
        
        // Try srcset first (highest quality sources)
        const srcset = img.getAttribute('srcset');
        if (srcset) {
          for (const entry of srcset.split(',')) {
            const url = entry.trim().split(/\s+/)[0];
            if (url) {
              const imgPost = this.getPostUrlFromArticle(img.closest('article'), postUrl);
              if (imgPost && this.collection.addMedia(imgPost, url, 'DOM srcset')) found++;
            }
          }
        }
        
        // Also try currentSrc/src
        const el = img as HTMLImageElement;
        const src = el.currentSrc || el.src;
        if (src && !src.startsWith('blob:') && CDN_PATTERN.test(src)) {
          const imgPost = this.getPostUrlFromArticle(img.closest('article'), postUrl);
          if (imgPost && this.collection.addMedia(imgPost, src, 'DOM src')) found++;
        }
      });
    }
    
    return found;
  }

  private scanVideos(container: Element, postUrl: string | null): number {
    let found = 0;
    const processedVideos = new Set<Element>();
    
    for (const selector of VIDEO_SELECTORS) {
      container.querySelectorAll(selector).forEach((video: Element) => {
        if (processedVideos.has(video)) return;
        processedVideos.add(video);
        
        const el = video as HTMLVideoElement;
        let src = el.currentSrc || el.src || el.getAttribute('src');
        if (src && !src.startsWith('blob:')) {
          src = cleanVideoUrl(src);
          const vidPost = this.getPostUrlFromArticle(el.closest('article'), postUrl);
          if (vidPost && this.collection.addMedia(vidPost, src, 'DOM video')) {
            found++;
          }
        }
        
        // Check source elements
        video.querySelectorAll('source').forEach((source: Element) => {
          let srcUrl = source.getAttribute('src');
          if (srcUrl && !srcUrl.startsWith('blob:')) {
            srcUrl = cleanVideoUrl(srcUrl);
            const vidPost = this.getPostUrlFromArticle(el.closest('article'), postUrl);
            if (vidPost && this.collection.addMedia(vidPost, srcUrl, 'DOM video source')) found++;
          }
        });
      });
    }
    
    return found;
  }

  private scanArticleAudio(article: Element, postUrl: string): number {
    let found = 0;

    article.querySelectorAll('audio').forEach((audio: Element) => {
      const el = audio as HTMLAudioElement;
      let src = el.currentSrc || el.src || el.getAttribute('src');
      if (src && !src.startsWith('blob:')) {
        const audPost = this.getPostUrlFromArticle(audio.closest('article'), postUrl);
        if (audPost && this.collection.addMedia(audPost, src, 'Feed audio')) {
          found++;
        }
      }

      // Check source elements
      audio.querySelectorAll('source').forEach((source: Element) => {
        let srcUrl = source.getAttribute('src');
        if (srcUrl && !srcUrl.startsWith('blob:')) {
          const audPost = this.getPostUrlFromArticle(audio.closest('article'), postUrl);
          if (audPost && this.collection.addMedia(audPost, srcUrl, 'Feed audio source')) found++;
        }
      });
    });

    return found;
  }

  private scanAudio(container: Element, postUrl: string | null): number {
    let found = 0;
    const processedAudio = new Set<Element>();

    for (const selector of AUDIO_SELECTORS) {
      container.querySelectorAll(selector).forEach((audio: Element) => {
        if (processedAudio.has(audio)) return;
        processedAudio.add(audio);

        const el = audio as HTMLAudioElement;
        let src = el.currentSrc || el.src || el.getAttribute('src');
        if (src && !src.startsWith('blob:')) {
          const audPost = this.getPostUrlFromArticle(el.closest('article'), postUrl);
          if (audPost && this.collection.addMedia(audPost, src, 'DOM audio')) {
            found++;
          }
        }

        // Check source elements
        audio.querySelectorAll('source').forEach((source: Element) => {
          let srcUrl = source.getAttribute('src');
          if (srcUrl && !srcUrl.startsWith('blob:')) {
            const audPost = this.getPostUrlFromArticle(el.closest('article'), postUrl);
            if (audPost && this.collection.addMedia(audPost, srcUrl, 'DOM audio source')) found++;
          }
        });
      });
    }

    return found;
  }

  private scanScripts(postUrl: string | null): number {
    // Only a post's own page has scripts about just that post (and the grid of its account's
    // other posts, named as theirs). Under a modal, or in the Reels tab, the page's scripts hold
    // other posts' media too.
    if (!postUrl || !isSinglePostPage()) return 0;
    let found = 0;

    document.querySelectorAll('script').forEach(script => {
      const text = script.textContent;
      if (!text || text.length < 100) return;
      // The page's data names each media's post. Another post's (the "More posts from" grid's, the
      // last post's page left in the data as Instagram moves between pages) is not this post's: it is
      // found where the page shows it (`scanOtherPostsThumbnails`), and its requests go to it.
      const named = text.includes(API_MEDIA_NEEDLE) && text.length <= API_MEDIA_MAX_LENGTH ? apiMedia(text) : [];
      this.collection.notePages(named);
      const othersMedia = new Set(named.filter(media => !samePost(media.postUrl, postUrl)).map(({ mediaUrl }) => mediaKeyOf(mediaUrl)));
      const matches = text.matchAll(MEDIA_URL_REGEX);
      for (const match of matches) {
        try {
          let url = decodeUrl(match[1]);
          if (isVideo(url)) url = cleanVideoUrl(url);
          if (othersMedia.has(mediaKeyOf(url))) continue;
          if (this.collection.addMedia(postUrl, url, 'JSON')) found++;
        } catch {}
      }
    });

    return found;
  }

  // ==================== PERFORMANCE API ====================

  scanPerformanceEntries(postUrl: string | null): number {
    if (!postUrl) return 0;
    let found = 0;
    // On the Reels tab, pictures the page shows in another reel (the next one, the last) are theirs.
    const elsewhere = isReelsTab() ? this.picturesOutside(this.shownReel()) : null;

    try {
      for (const entry of performance.getEntriesByType('resource')) {
        const url = (entry as PerformanceResourceTiming).name;
        if (!url || !isCdnUrl(url)) continue;

        if (/\.mp4/i.test(url)) {
          const cleaned = cleanVideoUrl(url);
          if (this.collection.addMedia(postUrl, cleaned, 'Perf API')) {
            found++;
          }
        } else if (/\.(jpg|jpeg|png)/i.test(url) || url.includes('/t51.')) {
          // Not on a story: the viewer loads the stories around it too (scanStory takes its own).
          if (!isStoryUrl(postUrl) && !elsewhere?.has(url) && this.collection.addMedia(postUrl, url, 'Perf API')) found++;
        } else if (/\.(m4a|aac|mp3|wav)/i.test(url)) {
          // Audio files
          if (this.collection.addMedia(postUrl, url, 'Perf API')) found++;
        }
      }
    } catch {}

    return found;
  }

  scanPerformanceForVideos(postUrl: string | null): number {
    if (!postUrl) return 0;
    let found = 0;

    try {
      for (const entry of performance.getEntriesByType('resource')) {
        const url = (entry as PerformanceResourceTiming).name;

        // Add video candidates for quality selection
        if (url && /\.mp4/i.test(url) && isCdnUrl(url) && !url.startsWith('blob:')) {
          this.collection.addVideoCandidate(url);
          const cleaned = cleanVideoUrl(url);
          if (this.collection.addMedia(postUrl, cleaned, 'Perf Scan')) {
            found++;
          }
        }

        // Also add audio candidates for matching
        if (url && /\.(m4a|aac)/i.test(url) && isCdnUrl(url) && !url.startsWith('blob:')) {
          if (this.collection.addMedia(postUrl, url, 'Perf Scan Audio')) {
            found++;
          }
        }
      }
    } catch {}

    return found;
  }
}
