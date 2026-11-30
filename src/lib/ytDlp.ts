// yt-dlp on the page a saved item links to, through the background and its Python host.

import { useEffect } from 'react';
import { isYouTubeUrl, youTubeStreams } from './youtube';
import type { LibraryItem } from './library/model';
import type { LogEntry } from '../components/LogPanel';

/**
 * Shows what the background says its yt-dlp runs are doing (the command of each
 * run, how it went, what is tried next): in the panel's log through `addLog`, and
 * in the page's console.
 */
export function useYtDlpLog(addLog: (message: string, type?: LogEntry['type']) => void) {
  useEffect(() => {
    const onLog = (message: { channel?: string; text?: string; type?: LogEntry['type'] }) => {
      if (message?.channel !== 'yt-dlp-log' || !message.text) return;
      console.log(`[yt-dlp] ${message.text}`);
      addLog(`[yt-dlp] ${message.text}`, message.type);
    };
    chrome.runtime.onMessage.addListener(onLog);
    return () => chrome.runtime.onMessage.removeListener(onLog);
  }, [addLog]);
}

export interface DownloadPlan { size?: number; quality?: string; ext?: string }

/** A download as its button says it before it starts: "1080p mp4 · 84 MB", the size unknown when yt-dlp can't tell. */
export function describeDownload({ size, quality, ext }: DownloadPlan): string {
  const megabytes = (size ?? 0) / 1024 / 1024;
  const amount = !size ? 'size unknown' : megabytes >= 1024 ? `${(megabytes / 1024).toFixed(1)} GB` : `${megabytes < 10 ? megabytes.toFixed(1) : Math.round(megabytes)} MB`;
  return [[quality, ext].filter(Boolean).join(' '), amount].filter(Boolean).join(' · ');
}

export interface YtDlpReply {
  urls?: string[];
  /** YouTube only: the video URLs among `urls` have sound. */
  withSound?: boolean;
  /** What a download of the page would save, as yt-dlp chose it: its size in bytes when yt-dlp can tell, its picture ("1080p"), its kind of file. */
  download?: DownloadPlan;
  /** For a download: it is running, into this folder. */
  started?: boolean;
  folder?: string;
  error?: string;
  rateLimited?: boolean;
}

/**
 * Runs `yt-dlp -g` on the item's linked page, or with `download`, yt-dlp downloading it; when the page
 * gives nothing, on the player it plays in (`playerUrl`), asked for as the page asks (background.ts).
 */
export const askYtDlp = (item: LibraryItem, download = false): Promise<YtDlpReply> =>
  chrome.runtime.sendMessage({ channel: 'yt-dlp-run', url: item.linkUrl, player: item.playerUrl, download })
    .then(reply => reply ?? {}, error => ({ error: String(error) }));

/** How the URLs `yt-dlp -g` found are kept on their item; undefined when it found none. */
export function directUrlFields(item: LibraryItem, reply: YtDlpReply): Pick<LibraryItem, 'directUrls' | 'audioUrl'> | undefined {
  if (!reply.urls?.length) return undefined;
  return isYouTubeUrl(item.linkUrl) ? youTubeStreams(reply.urls, !!reply.withSound) : { directUrls: reply.urls };
}
