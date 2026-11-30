// The gallery panel's page agent: everything about it that has to run in the page.
// It scans, keeps the scan's log and where each media was found, runs auto scan,
// the Python detectors and yt-dlp's messages to the tab, and hears Ctrl+Space. The
// panel (GalleryContext) reads the library and settings itself and asks the agent
// for the rest, through `GalleryAgent`: directly when the panel is in the page, over
// a port when it is in the extension's window (see extension-window-plan.md).

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { GalleryEngine, parseTweetUrl, touchesMedia } from '../lib/GalleryEngine';
import type { ExternalMedia } from '../lib/GalleryEngine';
import type { LogEntry } from '../components/LogPanel';
import { useCollectionPublisher, useLibrary, useOnDetectedCleared } from './LibraryContext';
import { pageKey, youTubeId } from '../lib/youtube';
import { useLogs } from '../lib/logs';
import { reportRepeated } from '../../packages/browser-guard/src/guardLog';
import type { AddLog } from '../lib/logs';
import { itemKey } from '../lib/library/model';
import type { LibraryItem } from '../lib/library/model';
import { useUiState } from '../lib/uiState';
import { fromPanel, panelFocus } from '../mountPanel';
import { useCurrentPage } from '../lib/currentPage';
import { touchesPlayer } from '../lib/pageVideo';

// Auto scan reruns at most this often while the page keeps changing, backing
// off (doubling) up to the max while scans keep finding nothing new.
const AUTO_SCAN_MIN_MS = 500;
const AUTO_SCAN_MAX_MS = 2000;
// A page's video is looked at again this long after its player, frame or stream changes, once for a burst of changes.
const PAGE_VIDEO_WAIT_MS = 400;

// Whether this tab has scanned its page: resting (lib/siteTab.ts) takes the agent down with what
// it found, and mounted anew it reads the page again, so the tab comes back as it was.
let scannedBefore = false;

/** What the gallery panel gets from the page: a little state, and what it can ask of it. */
export interface GalleryAgent {
  /** The page the tab shows, as `pageKey` has it. */
  page: string;
  logs: LogEntry[];
  /** Media URL → the page this tab last found it on (`pageKey`), for "this page". */
  foundOn: Record<string, string>;
  /** Scan now (and run the Python detectors when they are on). */
  scan: () => void;
  /** Stop listing media the user removed. */
  forget: (mediaUrl: string) => void;
  addLog: AddLog;
  /** How many times the user pressed Ctrl+Space on the page (to save the newest batch). */
  saveShortcuts: number;
  /**
   * What the user's last press of scan found on the page, new or seen before (Auto may have
   * found it all already): the panel makes it the newest batch. `count` tells presses apart.
   */
  scanned: { count: number; urls: string[] };
}

export function useGalleryAgent(): GalleryAgent {
  const { isBlocked } = useLibrary();
  const publish = useCollectionPublisher();
  const page = useCurrentPage();
  const [autoScan] = useUiState('galleryAutoScan');
  const [options] = useUiState('galleryOptions');
  const [pythonDetectors] = useUiState('galleryPythonDetectors');
  const [logs, addLog] = useLogs();
  const [foundOn, setFoundOn] = useState<Record<string, string>>({});
  const pythonBusy = useRef(false);
  const pythonUnavailable = useRef(false);
  const pythonScannedUrl = useRef('');
  const engineRef = useRef<GalleryEngine | null>(null);
  // The page each media was last found on by this tab, as the address was: its source page, and what "this page" shows.
  const sourcePages = useRef(new Map<string, string>());
  const getEngine = useCallback(() => {
    if (!engineRef.current) engineRef.current = new GalleryEngine(addLog);
    return engineRef.current;
  }, [addLog]);
  const blockedRef = useRef(isBlocked);
  blockedRef.current = isBlocked;

  /**
   * Publishes everything this tab found; `foundNow`, just found, was found on the page the tab shows now.
   * `resend`: all of it again, as new (a scan: the detected list may have dropped some since).
   */
  const publishResults = useCallback((allUrls: string[], foundNow: string[] = [], resend = false) => {
    const engine = getEngine();
    // Blocked media would be dropped by storage anyway; omit it from publication.
    const urls = allUrls.filter(url => !blockedRef.current(url));
    for (const url of urls) {
      if (!sourcePages.current.has(url)) sourcePages.current.set(url, location.href);
    }
    foundNow.forEach(url => sourcePages.current.set(url, location.href)); // latest page it was found on
    // What the engine let go of (its oldest, past what the library keeps) goes from here too.
    if (sourcePages.current.size > allUrls.length) {
      const collected = new Set(allUrls);
      for (const url of sourcePages.current.keys()) if (!collected.has(url)) sourcePages.current.delete(url);
    }
    // The same object while nothing in it changed: the window is sent it only when it does (lib/agentPort.ts).
    setFoundOn(previous => {
      const next = Object.fromEntries([...sourcePages.current].map(([url, found]) => [url, pageKey(found)]));
      const same = Object.keys(next).length === Object.keys(previous).length && Object.entries(next).every(([url, page]) => previous[url] === page);
      return same ? previous : next;
    });
    // The sizes of one image share a group, ranked from its largest (lib/imageSizes.ts: groupSizes).
    const sizes = new Map(engine.groupBySize(urls).filter(image => image.length > 1)
      .flatMap(image => image.map((url, sizeRank) => [url, { sizeGroup: image[0], sizeRank }] as const)));
    // Use dimensions already observed in the page. Visible cards can report their
    // dimensions later; scanning must not fetch every discovered or guessed URL.
    const result: LibraryItem[] = urls.map(mediaUrl => {
      const postUrl = engine.videoPostUrls.get(mediaUrl) || sourcePages.current.get(mediaUrl)!;
      // What the page displayed for it: a video's poster, the smaller picture shown of an image.
      const thumbnailUrl = engine.videoThumbnails.get(mediaUrl) ?? engine.shownAs.get(mediaUrl);
      const shownUrls = engine.shownUrls.get(mediaUrl);
      const offeredWidth = engine.offeredWidth(mediaUrl);
      // Tweets name their author: x.com/username/status/id.
      const tweet = parseTweetUrl(postUrl);
      return {
        mediaUrl, source: 'gallery', postUrl: tweet?.postUrl ?? postUrl,
        isVideo: engine.isVideo(mediaUrl), username: tweet?.username ?? null, ...engine.imageSizes.get(mediaUrl),
        ...(tweet ? engine.postDetails.get(tweet.postUrl) : {}),
        ...(thumbnailUrl ? { thumbnailUrl } : {}),
        ...(shownUrls ? { shownUrls: [...shownUrls] } : {}),
        ...(offeredWidth ? { offeredWidth } : {}),
        ...(engine.titles.has(mediaUrl) ? { title: engine.titles.get(mediaUrl) } : {}),
        ...engine.pageLinks.get(mediaUrl),
        ...(engine.pageImages.has(mediaUrl) ? { pageImage: true } : {}),
        ...sizes.get(mediaUrl),
        // A page's video: its page, title, picture, file or stream, over what the scan read of the address it is listed under.
        ...engine.pageVideoFields.get(mediaUrl),
      };
    });
    publish(result, resend, engine.unlinked, [...engine.withdrawn].map(mediaUrl => itemKey({ source: 'gallery', mediaUrl })));
  }, [getEngine, publish]);

  // Send the rendered page to the Python detectors (python/README.md). Auto scans
  // run them once per URL and stay quiet when the host isn't installed.
  const runPythonDetectors = useCallback(async (manual: boolean) => {
    if (!pythonDetectors || pythonBusy.current || (!manual && (pythonUnavailable.current || pythonScannedUrl.current === location.href))) return;
    pythonBusy.current = true;
    pythonScannedUrl.current = location.href;
    try {
      const page = { url: location.href, title: document.title, html: document.documentElement.outerHTML };
      const reply: { media?: ExternalMedia[]; logs?: string[]; error?: string } =
        await chrome.runtime.sendMessage({ channel: 'python-detectors', page });
      if (reply?.error) {
        pythonUnavailable.current = /not found|not installed|specified native messaging host/i.test(reply.error);
        if (manual) {
          const notInstalled = /not found/i.test(reply.error);
          addLog(notInstalled ? 'Python detectors not installed (see python/README.md)' : `Python detectors: ${reply.error}`, notInstalled ? 'info' : 'error');
        }
        return;
      }
      pythonUnavailable.current = false;
      reply.logs?.forEach(line => addLog(`🐍 ${line}`, /error|failed/i.test(line) ? 'error' : 'info'));
      const engine = getEngine();
      if (reply.media?.length) {
        engine.addExternal(reply.media);
        publishResults(engine.getCollectedUrls(), reply.media.map(item => item.url));
      }
    } catch (error) {
      if (manual) addLog(`Python detectors: ${String(error)}`, 'error');
    } finally {
      pythonBusy.current = false;
    }
  }, [pythonDetectors, getEngine, publishResults, addLog]);

  // yt-dlp's URLs for a page (html → Find this page's media) are kept on that page's
  // saved item (see background.ts). They are also listed as detected here, when they
  // are this page's: the answer can come after the tab moved on.
  useEffect(() => {
    const onResult = (message: { channel?: string; page?: string; urls?: string[] }) => {
      if (message?.channel !== 'yt-dlp' || !message.urls?.length || !message.page) return;
      // A YouTube video's streams stay off the detected list: its picture and sound are separate files.
      if (pageKey(message.page) !== pageKey(location.href) || youTubeId(location.href)) return;
      const engine = getEngine();
      engine.addExternal(message.urls.map(url => ({ url, video: true })));
      publishResults(engine.getCollectedUrls(), message.urls);
    };
    chrome.runtime.onMessage.addListener(onResult);
    return () => chrome.runtime.onMessage.removeListener(onResult);
  }, [getEngine, publishResults]);

  // The page's own video is listed as soon as the tab shows it, without a scan, and again as more
  // of it arrives: on YouTube its title (YouTube moves between videos without loading); elsewhere a
  // player, a frame, a declaration, a stream the player loads (GalleryEngine.notePageVideo). Only
  // those are looked at, not the rest of the page.
  useEffect(() => {
    const engine = getEngine();
    let pending: number | undefined;
    const note = () => {
      pending = undefined;
      const video = engine.notePageVideo();
      if (video) publishResults(engine.getCollectedUrls(), [video]);
    };
    const soon = () => { pending ??= window.setTimeout(note, PAGE_VIDEO_WAIT_MS); };
    note();
    if (/(^|\.)youtube\.com$/.test(location.hostname)) {
      const title = document.querySelector('title');
      if (!youTubeId(location.href) || !title) return;
      const observer = new MutationObserver(note);
      observer.observe(title, { childList: true, characterData: true, subtree: true });
      return () => observer.disconnect();
    }
    const observer = new MutationObserver(mutations => { if (mutations.some(touchesPlayer)) soon(); });
    observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'poster'] });
    const stopStreams = engine.watchStreams(soon);
    window.addEventListener('load', soon);
    return () => {
      observer.disconnect();
      stopStreams();
      window.removeEventListener('load', soon);
      clearTimeout(pending);
    };
  }, [page, getEngine, publishResults]);

  /** Scan and publish (`manual`: the user's scan, which sends all of it again); returns how many new media URLs were found. */
  const scanAndPublish = useCallback((manual: boolean) => {
    const engine = getEngine();
    // Counted from what this scan found, not the collection's length, which stops growing at its cap.
    const before = new Set(engine.getCollectedUrls());
    scannedBefore = true;
    const collected = engine.quickScan(options, !manual);
    publishResults(collected, engine.lastScanUrls, manual);
    return engine.lastScanUrls.filter(url => !before.has(url)).length;
  }, [getEngine, options, publishResults]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as the agent mounts
  useEffect(() => { if (scannedBefore) scanAndPublish(false); }, []);
  const [scanned, setScanned] = useState<GalleryAgent['scanned']>({ count: 0, urls: [] });
  const scan = useCallback(() => {
    scanAndPublish(true);
    const urls = getEngine().lastScanUrls;
    setScanned(previous => ({ count: previous.count + 1, urls }));
    void runPythonDetectors(true);
  }, [scanAndPublish, runPythonDetectors, getEngine]);
  const autoScanOnce = useCallback(() => {
    const found = scanAndPublish(false);
    void runPythonDetectors(false);
    return found;
  }, [scanAndPublish, runPythonDetectors]);

  // A page opened from the saved list's re-dl tab (ReplaceList: the user's click there) is scanned once,
  // when it has loaded and shows, so the URLs to replace are found without a press of scan on each page.
  const [toScan, setToScan] = useUiState('replaceToScan');
  const scanAsked = toScan.includes(page);
  const scanRef = useRef(scan);
  scanRef.current = scan;
  useEffect(() => {
    if (!scanAsked) return;
    const run = () => {
      if (document.hidden || document.readyState !== 'complete') return;
      stop();
      setToScan(previous => previous.filter(other => other !== page));
      scanRef.current();
    };
    const stop = () => {
      document.removeEventListener('visibilitychange', run);
      window.removeEventListener('load', run);
    };
    document.addEventListener('visibilitychange', run);
    window.addEventListener('load', run);
    run();
    return stop;
  }, [scanAsked, page, setToScan]);

  const forget = useCallback((mediaUrl: string) => {
    getEngine().removeUrl(mediaUrl);
    publishResults(getEngine().getCollectedUrls());
  }, [getEngine, publishResults]);

  useOnDetectedCleared(() => {
    getEngine().clear();
    publish([]); // forget what was already sent, so media found again is re-added
    sourcePages.current.clear();
    setFoundOn({});
    pythonScannedUrl.current = '';
  });

  // Ctrl+Space saves the newest filtered batch, unless the user is typing: the panel saves it, when it sees the count go up.
  const [saveShortcuts, setSaveShortcuts] = useState(0);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // Only the user's own key press saves: a page can make up key events.
      if (!event.ctrlKey || event.shiftKey || event.altKey || event.metaKey || event.code !== 'Space') return;
      if (!event.isTrusted) return void reportRepeated('save-shortcut:made-up', { kind: 'ignored', code: { file: 'src/context/GalleryAgent.tsx', name: 'onKey' },
        message: 'The page made up Ctrl+Space: ignored, nothing saved' });
      // A key pressed in the panel shows here only as coming from the panel, so its focused element is asked.
      const target = (fromPanel(event) ? panelFocus() : event.composedPath()[0]) as HTMLElement | null;
      if (target?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target?.tagName ?? '')) return;
      event.preventDefault();
      setSaveShortcuts(count => count + 1);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  // Rescan whenever the page adds or swaps media (infinite scroll, lazy
  // loading, SPA navigation), ignoring unrelated DOM churn. Only the visible
  // tab scans; a background tab catches up when it is shown.
  const autoScanRef = useRef(autoScanOnce);
  autoScanRef.current = autoScanOnce;
  useEffect(() => {
    if (!autoScan) return;
    let pending: number | undefined;
    let delay = AUTO_SCAN_MIN_MS;
    const schedule = (wait: number) => {
      if (pending !== undefined) return;
      pending = window.setTimeout(() => {
        pending = undefined;
        if (document.hidden) return;
        delay = autoScanRef.current() ? AUTO_SCAN_MIN_MS : Math.min(delay * 2, AUTO_SCAN_MAX_MS);
      }, wait);
    };
    const observer = new MutationObserver(mutations => { if (mutations.some(touchesMedia)) schedule(delay); });
    // A link's href only counts where it comes to name a picture's full size (touchesMedia).
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'srcset', 'style', 'href'] });
    const shown = () => { if (!document.hidden) schedule(0); };
    document.addEventListener('visibilitychange', shown);
    schedule(0);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', shown);
      clearTimeout(pending);
    };
  }, [autoScan]);

  return useMemo(() => ({ page, logs, foundOn, saveShortcuts, scanned, scan, forget, addLog }),
    [page, logs, foundOn, saveShortcuts, scanned, scan, forget, addLog]);
}
