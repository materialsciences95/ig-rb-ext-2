// Capture Engine Types

export type LogType = 'info' | 'success' | 'error' | 'warn' | 'network';

export type LogFn = (message: string, type: LogType) => void;

export interface CaptureEngineOptions {
  onLog: LogFn;
  onStatsChange: () => void;
  onPostCounterChange: (count: number) => void;
}

export interface VideoCandidate {
  url: string;
  bitrate: number;
  timestamp: number;
}

/** What the page shows about a post, beyond its media. */
export interface PostDetails {
  username?: string;
  caption?: string;
  /** When it was posted (ISO date). */
  postedAt?: string;
  /** Its likes, when the page spells them out ("Liked by … and 8,606 others"). */
  likes?: number;
}

export interface MediaItem {
  postUrl: string;
  mediaUrl: string;
  isVideo: boolean;
  username: string | null;
  /** A video's cover: the picture the page drew in its place until it played. */
  thumbnailUrl?: string;
  caption?: string;
  postedAt?: string;
  likes?: number;
  isAudio?: boolean;  // NEW: distinguish audio files
  audioUrl?: string;  // NEW: for videos, the matching audio URL
  videoUrl?: string;  // NEW: for audio, the matching video URL
}

export interface CaptureStats {
  posts: number;
  media: number;
}

export type ContentType = 'image' | 'video' | 'carousel' | 'unknown';
