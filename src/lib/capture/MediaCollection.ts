// Media Collection - storage and deduplication logic
// Implements IMediaCollection interface (Interface Segregation Principle)

import type { LogFn, VideoCandidate, MediaItem, CaptureStats, PostDetails } from './types';
import type { IMediaCollection } from './interfaces';
import {
  isExcluded,
  isVideo,
  isAudio,
  isValidMedia,
  isValidVideoUrl,
  cleanVideoUrl,
  cleanPostUrl,
  samePost,
  canonicalizePageKey,
  extractBitrate,
  getAssetId,
  getQualityScore,
} from './UrlUtils';
import { MAX_SEEN_URLS, CLEANUP_INTERVAL } from './constants';
import { mediaKeyOf } from '../cdnLookup';

// The most pages Instagram's answers named that are kept (the oldest go first).
const MAX_KNOWN_PAGES = 5000;
// The most posts kept, with what is known of them (the library's detected list keeps no more:
// MAX_DETECTED); and the most video streams a page's candidates or the video-sound pairs hold.
const MAX_POSTS = 2000;
const MAX_CANDIDATES_PER_PAGE = 50;

/** Sets `key` in a map kept to `max` entries: past it the oldest goes. */
function setCapped<K, V>(map: Map<K, V>, key: K, value: V, max: number): void {
  map.set(key, value);
  if (map.size > max) map.delete(map.keys().next().value!);
}

export class MediaCollection implements IMediaCollection {
  private collected = new Map<string, Set<string>>();
  private postUsernames = new Map<string, string>();
  private postDetails = new Map<string, PostDetails>();
  private seenUrls = new Set<string>();
  private videoCandidatesPerPage = new Map<string, VideoCandidate[]>();
  private lastCleanup = Date.now();
  // Media (cdnLookup's mediaKeyOf) → its page, as Instagram's own answers name it (`notePages`).
  private knownPages = new Map<string, string>();
  // Files (their address without the query) put under a post that was a guess (`addMedia`'s `guessed`).
  private guessedKeys = new Set<string>();
  // The pictures (`getAssetId`) the page drew in a video's place until it played (`noteCover`).
  private covers = new Set<string>();

  // Map to track video-audio pairs by media ID
  private videoAudioMap = new Map<string, { videoUrl: string; audioUrl: string }>();

  constructor(private log: LogFn, private onStatsChange: () => void) {}

  // ==================== MEDIA ADDITION ====================

  /**
   * `guessed`: the post was a guess (NetworkInterceptor `postFor`: a feed's request with several
   * posts in view). Found later under a post for certain (the article it sits in), the file moves there.
   */
  addMedia(postUrl: string, mediaUrl: string, source: string = 'unknown', guessed = false): boolean {
    if (!postUrl || !mediaUrl) return false;

    // Clean URLs. The page Instagram's answers name for it wins over the one guessed.
    const known = this.knownPageOf(mediaUrl);
    postUrl = cleanPostUrl(known && !samePost(known, postUrl) ? known : postUrl);
    if (known) guessed = false;
    if (isVideo(mediaUrl) || isAudio(mediaUrl)) {
      mediaUrl = cleanVideoUrl(mediaUrl); // streams are requested in byte ranges
    }

    if (!isValidMedia(mediaUrl)) return false;

    const key = mediaUrl.split('?')[0];
    if (this.seenUrls.has(key)) {
      if (guessed || !this.guessedKeys.has(key)) return false;
      const placed = [...this.collected].flatMap(([post, urls]) => [...urls].filter(url => url.split('?')[0] === key).map(url => [post, url] as const));
      if (placed.every(([post]) => post === postUrl)) {
        this.guessedKeys.delete(key);
        return false;
      }
      for (const [post, url] of placed) this.removeMedia(post, url);
      this.log(`Moved to its own post: ${key.split('/').pop()?.substring(0, 25) || 'media'}`, 'info');
    }
    if (guessed) {
      this.guessedKeys.add(key);
      if (this.guessedKeys.size > MAX_SEEN_URLS) this.guessedKeys.delete(this.guessedKeys.values().next().value!);
    }
    else this.guessedKeys.delete(key);

    // Periodic cleanup
    this.performCleanup();

    // Trim if too many URLs
    if (this.seenUrls.size >= MAX_SEEN_URLS) {
      const first = this.seenUrls.values().next().value;
      if (first) this.seenUrls.delete(first);
    }

    this.seenUrls.add(key);
    if (!this.collected.has(postUrl)) {
      this.collected.set(postUrl, new Set());
      if (this.collected.size > MAX_POSTS) this.forgetPost(this.collected.keys().next().value!);
    }
    this.collected.get(postUrl)!.add(mediaUrl);
    this.onStatsChange();

    // Attempt to match video/audio after adding
    if (isVideo(mediaUrl) || isAudio(mediaUrl)) {
      this.matchVideoToAudio(mediaUrl, postUrl);
    }

    const isVid = isVideo(mediaUrl);
    const isAud = isAudio(mediaUrl);
    const typeLabel = isVid ? 'video' : isAud ? 'audio' : 'image';
    this.log(`+1 ${typeLabel} from ${source}: ${key.split('/').pop()?.substring(0, 25) || 'media'}...`, 'success');
    return true;
  }

  // ==================== MEDIA REMOVAL ====================

  /** The page Instagram's answers named for a file (a video's sound stream: its video's). */
  private knownPageOf(mediaUrl: string): string | undefined {
    return this.knownPages.get(mediaKeyOf(mediaUrl)?.replace(/:audio$/, '') ?? '');
  }

  /**
   * The pages Instagram's own answers name for media (CaptureAgent reads them on the Reels tab
   * and stories, where the page loads the reels and stories around the one showing): what is
   * found of them from now on goes to that page, and what was put under another moves there.
   */
  notePages(media: { postUrl: string; mediaUrl: string }[]): void {
    const named = new Set<string>();
    for (const { postUrl, mediaUrl } of media) {
      const key = mediaKeyOf(mediaUrl);
      if (!key) continue;
      named.add(key);
      this.knownPages.delete(key);
      setCapped(this.knownPages, key, postUrl, MAX_KNOWN_PAGES);
    }
    if (!named.size) return;
    // Only the media this answer named can have moved.
    const misplaced: (readonly [string, string])[] = [];
    for (const [postUrl, urls] of this.collected) {
      for (const url of urls) {
        const key = mediaKeyOf(url)?.replace(/:audio$/, '');
        const page = key && named.has(key) ? this.knownPages.get(key) : undefined;
        if (page && !samePost(page, postUrl)) misplaced.push([postUrl, url]);
      }
    }
    for (const [postUrl, url] of misplaced) {
      this.removeMedia(postUrl, url);
      this.addMedia(postUrl, url, 'Instagram API');
    }
  }

  noteCover(imageUrl: string): void {
    const id = getAssetId(imageUrl);
    if (this.covers.has(id)) return;
    this.covers.add(id);
    if (this.covers.size > MAX_SEEN_URLS) this.covers.delete(this.covers.values().next().value!);
    this.onStatsChange(); // a post listing it beside its video is published again without it
  }

  /**
   * The covers among a post's files that are on its videos' cards and not items of their own: all of
   * them, once the post has a video for each (a cover whose video wasn't found yet is all there is of
   * it, and stays a picture).
   */
  private foldedCovers(urls: Iterable<string>): string[] {
    const files = [...urls];
    const covers = files.filter(url => !isVideo(url) && !isAudio(url) && this.covers.has(getAssetId(url)));
    const coverCount = new Set(covers.map(getAssetId)).size;
    return coverCount && files.filter(isVideo).length >= coverCount ? covers : [];
  }

  /** Every file listed as a picture that is now a video's cover (`foldedCovers`), in any size found: what the detected list takes back. */
  getFoldedCovers(): { postUrl: string; mediaUrl: string }[] {
    const shown = this.getFilteredUrls();
    return [...this.collected].flatMap(([postUrl, urls]) => {
      const folded = new Set(this.foldedCovers(shown.get(postUrl) ?? []).map(getAssetId));
      return [...urls].filter(url => !isVideo(url) && !isAudio(url) && folded.has(getAssetId(url))).map(mediaUrl => ({ postUrl, mediaUrl }));
    });
  }

  removeMedia(postUrl: string, mediaUrl: string): boolean {
    const urls = this.collected.get(postUrl);
    if (!urls) return false;
    
    const removed = urls.delete(mediaUrl);
    if (removed) {
      // Also remove from seenUrls so it can be re-added if found again
      const key = mediaUrl.split('?')[0];
      this.seenUrls.delete(key);
      
      // Clean up empty post entries
      if (urls.size === 0) this.forgetPost(postUrl);
      
      this.onStatsChange();
      this.log(`Removed media item`, 'info');
    }
    return removed;
  }

  /** A post and what is known of it, gone (emptied, or the oldest past MAX_POSTS). */
  private forgetPost(postUrl: string): void {
    this.collected.delete(postUrl);
    this.postUsernames.delete(postUrl);
    this.postDetails.delete(postUrl);
  }

  // ==================== VIDEO CANDIDATES ====================

  addVideoCandidate(url: string): void {
    if (!isValidVideoUrl(url)) return;
    
    const pageKey = canonicalizePageKey(location.href);
    const cleaned = cleanVideoUrl(url);
    const bitrate = extractBitrate(url);
    
    if (!this.videoCandidatesPerPage.has(pageKey)) {
      setCapped(this.videoCandidatesPerPage, pageKey, [], MAX_POSTS);
    }
    
    const candidates = this.videoCandidatesPerPage.get(pageKey)!;
    
    // Only add if we don't already have this exact URL
    if (!candidates.some(c => c.url === cleaned)) {
      candidates.push({ url: cleaned, bitrate, timestamp: Date.now() });
      if (candidates.length > MAX_CANDIDATES_PER_PAGE) candidates.shift();
      this.log(`Video candidate: bitrate=${bitrate} for ${pageKey.substring(0, 12)}...`, 'network');
    }
  }

  getBestVideoUrl(pageKey: string): string | null {
    const candidates = this.videoCandidatesPerPage.get(pageKey);
    if (!candidates || candidates.length === 0) return null;
    
    // Sort by bitrate descending, pick the best
    candidates.sort((a, b) => b.bitrate - a.bitrate);
    const best = candidates[0];
    this.log(`Best video: bitrate=${best.bitrate} (${candidates.length} candidates)`, 'success');
    return best.url;
  }

  collectBestVideos(postUrl: string | null): number {
    if (!postUrl) return 0;

    const pageKey = canonicalizePageKey(postUrl);
    const bestUrl = this.getBestVideoUrl(pageKey);

    if (bestUrl && this.addMedia(postUrl, bestUrl, 'Best Quality')) {
      return 1;
    }
    return 0;
  }

  // ==================== VIDEO-AUDIO MATCHING ====================

  /**
   * Match a video or audio file to its counterpart using the asset ID.
   * Instagram serves a video's picture and sound as separate files of one asset.
   */
  matchVideoToAudio(mediaUrl: string, postUrl: string): void {
    const mediaId = getAssetId(mediaUrl);

    const isVid = isVideo(mediaUrl);
    const isAud = isAudio(mediaUrl);

    if (!isVid && !isAud) {
      // Not a video or audio file, nothing to match
      return;
    }

    const existing = this.videoAudioMap.get(mediaId);
    const existingValue = existing || { videoUrl: '', audioUrl: '' };

    if (isVid) {
      // Check if we already have audio for this media ID
      if (existing?.audioUrl) {
        // Update the video item with audio URL
        this.updateMediaWithAudio(existing.audioUrl, mediaUrl, postUrl);
      } else {
        // Store video pending audio match
        setCapped(this.videoAudioMap, mediaId, { videoUrl: mediaUrl, audioUrl: existingValue.audioUrl }, MAX_SEEN_URLS);
      }
    } else if (isAud) {
      // This is an audio file, find its video
      if (existing?.videoUrl) {
        // Update the video item with this audio URL
        this.updateMediaWithAudio(mediaUrl, existing.videoUrl, postUrl);
      } else {
        // Store audio pending video match
        setCapped(this.videoAudioMap, mediaId, { videoUrl: existingValue.videoUrl, audioUrl: mediaUrl }, MAX_SEEN_URLS);
      }
    }
  }

  /**
   * Update a media item with its matching audio URL.
   * This stores the association so it can be retrieved in getMediaItems().
   */
  private updateMediaWithAudio(audioUrl: string, videoUrl: string, _postUrl: string): void {
    // Store in a special map that tracks audio->video and video->audio relationships
    const audioId = getAssetId(audioUrl);
    const videoId = getAssetId(videoUrl);

    // Ensure consistency - both should have the same media ID
    if (audioId === videoId) {
      setCapped(this.videoAudioMap, audioId, { videoUrl, audioUrl }, MAX_SEEN_URLS);
      this.log(`Matched audio to video: ${audioId.substring(0, 20)}...`, 'success');
    }
  }

  /**
   * Get the audio URL for a given video URL (if matched).
   */
  getAudioForVideo(videoUrl: string): string | undefined {
    const mediaId = getAssetId(videoUrl);
    const match = this.videoAudioMap.get(mediaId);
    return match?.audioUrl || undefined;
  }

  /**
   * Get the video URL for a given audio URL (if matched).
   */
  getVideoForAudio(audioUrl: string): string | undefined {
    const mediaId = getAssetId(audioUrl);
    const match = this.videoAudioMap.get(mediaId);
    return match?.videoUrl || undefined;
  }

  /**
   * Check if a media URL has an associated audio file.
   */
  hasAssociatedAudio(mediaUrl: string): boolean {
    const mediaId = getAssetId(mediaUrl);
    const match = this.videoAudioMap.get(mediaId);
    return match?.audioUrl !== undefined && match.audioUrl !== '';
  }

  // ==================== USERNAME MANAGEMENT ====================

  setPostUsername(postUrl: string, username: string): void {
    if (!this.postUsernames.has(postUrl)) {
      setCapped(this.postUsernames, postUrl, username, MAX_POSTS);
    }
  }

  setPostDetails(postUrl: string, { caption, postedAt, likes }: PostDetails): void {
    const known = this.postDetails.get(postUrl) ?? {};
    // The longer caption: the feed shows one cut short ("... more") until it is opened.
    const longer = (caption?.length ?? 0) > (known.caption?.length ?? 0) ? caption : known.caption;
    // The likes as last seen: they go on counting.
    const details = { caption: longer, postedAt: known.postedAt ?? postedAt, likes: likes ?? known.likes };
    if (details.caption === known.caption && details.postedAt === known.postedAt && details.likes === known.likes) return;
    setCapped(this.postDetails, postUrl, details, MAX_POSTS);
    this.onStatsChange(); // republish the post's media with its new details
  }

  getPostUsername(postUrl: string): string | null {
    return this.postUsernames.get(postUrl) || null;
  }

  // ==================== FILTERING & DEDUPLICATION ====================

  getFilteredUrls(): Map<string, Set<string>> {
    const result = new Map<string, Set<string>>();
    
    this.collected.forEach((urls, postUrl) => {
      const best = new Map<string, { url: string; score: number }>();
      
      urls.forEach(url => {
        if (isExcluded(url)) return;
        // One per asset and kind: the best quality of each video, sound and image.
        const id = (isVideo(url) ? 'v_' : isAudio(url) ? 'a_' : 'i_') + getAssetId(url);
        const score = getQualityScore(url);
        const existing = best.get(id);
        if (!existing || score > existing.score) {
          best.set(id, { url, score });
        }
      });
      
      if (best.size > 0) {
        result.set(postUrl, new Set([...best.values()].map(v => v.url)));
      }
    });
    
    return result;
  }

  // ==================== STATS & DATA ====================

  getStats(): CaptureStats {
    return { posts: this.getFilteredUrls().size, media: this.getMediaItems().length };
  }

  getMediaItems(): MediaItem[] {
    const items: MediaItem[] = [];
    this.getFilteredUrls().forEach((urls, postUrl) => {
      const firstOfPost = items.length;
      // The sound of each asset among this post's files: the best one, as they are filtered.
      const soundOfAsset = new Map([...urls].filter(isAudio).map(url => [getAssetId(url), url]));
      const username = this.postUsernames.get(postUrl) || null;
      const { caption, postedAt, likes } = this.postDetails.get(postUrl) ?? {};
      // A video's cover is on the video's card. Which video a cover is of is only told where the post has one.
      const covers = this.foldedCovers(urls);
      const cover = covers.length === 1 && [...urls].filter(isVideo).length === 1 ? covers[0] : undefined;
      urls.forEach(mediaUrl => {
        if (covers.includes(mediaUrl)) return;
        const vid = isVideo(mediaUrl);
        const aud = isAudio(mediaUrl);

        // Build the media item with audio associations
        const item: MediaItem = {
          postUrl,
          mediaUrl,
          isVideo: vid,
          username,
          ...(vid && cover ? { thumbnailUrl: cover } : {}),
          ...(caption ? { caption } : {}),
          ...(postedAt ? { postedAt } : {}),
          ...(likes !== undefined ? { likes } : {}),
        };

        // For videos, check if we have matching audio
        if (vid) {
          const audioUrl = soundOfAsset.get(getAssetId(mediaUrl)) ?? this.getAudioForVideo(mediaUrl);
          if (audioUrl) {
            item.audioUrl = audioUrl;
          }
        }

        // For audio, check if we have matching video
        if (aud) {
          item.isAudio = true;
          const videoUrl = this.getVideoForAudio(mediaUrl);
          if (videoUrl) {
            item.videoUrl = videoUrl;
          }
        }

        items.push(item);
      });
      // Streams whose IDs didn't pair them are still tied by the post they played in:
      // a post with one video and one sound left over has them belong together.
      const ofPost = items.slice(firstOfPost);
      const videos = ofPost.filter(item => item.isVideo && !item.audioUrl);
      const sounds = ofPost.filter(item => item.isAudio && !item.videoUrl);
      if (videos.length === 1 && sounds.length === 1) {
        videos[0].audioUrl = sounds[0].mediaUrl;
        sounds[0].videoUrl = videos[0].mediaUrl;
      }
      // A video and its sound are one item: the video, carrying the sound as `audioUrl`.
      const heard = new Set(ofPost.flatMap(item => item.isVideo && item.audioUrl ? [item.audioUrl] : []));
      items.splice(firstOfPost, ofPost.length, ...ofPost.filter(item => !(item.isAudio && heard.has(item.mediaUrl))));
    });
    return items;
  }

  getCollectedUrls(postUrl: string): Set<string> | undefined {
    return this.collected.get(postUrl);
  }

  // ==================== CLEANUP ====================

  private performCleanup(): void {
    const now = Date.now();
    if (now - this.lastCleanup < CLEANUP_INTERVAL) return;
    
    this.lastCleanup = now;
    // The page's resource timings are left alone (review.md L6): clearing them changes what the
    // site's own scripts read, and the interceptors watch with PerformanceObservers, not the buffer.

    // Trim excessive seen URLs
    if (this.seenUrls.size > MAX_SEEN_URLS * 1.2) {
      const toKeep = Array.from(this.seenUrls).slice(-MAX_SEEN_URLS);
      this.seenUrls = new Set(toKeep);
      this.log('Cleanup: trimmed URL cache', 'info');
    }
  }

  clear(): void {
    this.collected.clear();
    this.postUsernames.clear();
    this.postDetails.clear();
    this.seenUrls.clear();
    this.guessedKeys.clear();
    this.covers.clear();
    this.videoCandidatesPerPage.clear();
    this.videoAudioMap.clear();
  }
}
