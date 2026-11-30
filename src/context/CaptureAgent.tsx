// The Instagram panel's page agent: everything about it that has to run in the page.
// It runs the capture engine while the panel is open (wherever the panel is), keeps its
// log, the page each media was first found on, and auto-navigation. The panel
// (CaptureContext) reads the library itself and asks the agent for the rest, through
// `CaptureAgent`: directly when in the page, over a port from the extension's window
// (see extension-window-plan.md).

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CaptureEngine } from '../lib/CaptureEngine';
import type { LogEntry } from '../components/LogPanel';
import { useCollectionPublisher, useLibrary, useOnDetectedCleared } from './LibraryContext';
import { listenForPageResponses } from '../../packages/browser-guard/src/pageResponses';
import { apiMedia, mediaKeyOf } from '../lib/cdnLookup';
import { itemKey } from '../lib/library/model';
import { useLogs } from '../lib/logs';
import type { AddLog } from '../lib/logs';
import { useCurrentPage } from '../lib/currentPage';
import { useUiState } from '../lib/uiState';
import { pageKey } from '../lib/youtube';
import { useKeptAwake } from '../lib/siteTab';

/** What the Instagram panel gets from the page: a little state, and what it can ask of it. */
export interface CaptureAgent {
  /** The page the tab shows, as `pageKey` has it. */
  page: string;
  logs: LogEntry[];
  /** Media URL → the page this tab first found it on (`pageKey`), for "this page". */
  foundOn: Record<string, string>;
  isAutoNav: boolean;
  /** Posts visited by auto-navigation so far. */
  postCounter: number;
  scan: () => void;
  startAutoNav: () => void;
  stopAutoNav: () => void;
  /** Stop listing media the user removed. */
  forget: (postUrl: string, mediaUrl: string) => void;
  addLog: AddLog;
}

export function useCaptureAgent(): CaptureAgent {
  const publish = useCollectionPublisher();
  const page = useCurrentPage();
  const [panelOpen] = useUiState('panelOpen');
  const [autoDetect] = useUiState('captureAutoDetect');
  const [foundOn, setFoundOn] = useState<Record<string, string>>({});
  const [isAutoNav, setIsAutoNav] = useState(false);
  const [postCounter, setPostCounter] = useState(0);
  useKeptAwake(isAutoNav); // this tab doesn't rest (lib/siteTab.ts) while auto-capture goes through posts
  const [logs, addLog] = useLogs();
  const engineRef = useRef<CaptureEngine | null>(null);
  const updateQueued = useRef(false);

  // A scan sends everything found again, as new: the detected list may have dropped some since.
  const resend = useRef(false);
  const updateStats = useCallback(() => {
    if (updateQueued.current) return;
    updateQueued.current = true;
    // Finish video/audio matching and batch synchronous discoveries first.
    queueMicrotask(() => {
      updateQueued.current = false;
      if (!engineRef.current) return;
      const items = engineRef.current.getMediaItems();
      setFoundOn(previous => {
        const fresh = items.filter(({ mediaUrl }) => !(mediaUrl in previous));
        return fresh.length ? { ...previous, ...Object.fromEntries(fresh.map(({ mediaUrl }) => [mediaUrl, pageKey(location.href)])) } : previous;
      });
      // A video's cover listed as a picture before the video was found is taken back: it is on the video's card.
      const withdrawn = engineRef.current.getFoldedCovers().map(({ mediaUrl }) => itemKey({ source: 'instagram', mediaUrl }));
      publish(items.map(item => ({ ...item, source: 'instagram' })), resend.current, [], withdrawn);
      resend.current = false;
    });
  }, [publish]);

  // Instagram capture runs while the panel is open, in this tab or another (the setting is every tab's).
  useEffect(() => {
    if (!panelOpen) {
      engineRef.current?.stop();
      setIsAutoNav(false);
      return;
    }
    engineRef.current ??= new CaptureEngine({ onLog: addLog, onStatsChange: updateStats, onPostCounterChange: setPostCounter });
    // Auto-detect (the auto menu): rescan as the page adds media, or only on a scan.
    engineRef.current.setAutoDetect(autoDetect);
    engineRef.current.start();
  }, [panelOpen, autoDetect, addLog, updateStats]);
  useEffect(() => () => engineRef.current?.stop(), []);

  // Saved videos from a file that wait for a new address: the page's API answers name
  // their posts (a video's address names none). Read only while the panel is open and one
  // waits; only those videos are taken. Their **replace** in re-dl is still the user's.
  // Also the media a card's "find source" searches for (`mediaKeyOf`: a video's asset, a picture's file name).
  // And on the Reels tab and stories, whose pages load the reels and stories around the one
  // showing: the answers name each one's page, so what is found goes to its own (`notePages`).
  const { importedAssets } = useLibrary();
  const [sourceSearch] = useUiState('sourceSearch');
  const wanted = useMemo(() => [...new Set([...importedAssets, ...sourceSearch])].sort().join(' '), [importedAssets, sourceSearch]);
  const manyOnPage = /^https:\/\/www\.instagram\.com\/(reels|stories)\//.test(page);
  // The files wanted, read as each answer comes: one more wanted doesn't tap the page again (an answer could slip by meanwhile).
  const wantedKeys = useRef(new Set<string>());
  wantedKeys.current = new Set(wanted.split(' ').filter(Boolean));
  const tapped = panelOpen && (!!wanted || manyOnPage);
  useEffect(() => {
    if (!tapped) return;
    addLog('Reading Instagram\'s answers in this tab: the pages of files to replace or find the post of, and of each reel or story', 'info');
    return listenForPageResponses('instagram-api-tap', text => {
      let found = 0;
      const media = apiMedia(text);
      engineRef.current?.notePages(media);
      for (const { postUrl, mediaUrl } of media) {
        if (wantedKeys.current.has(mediaKeyOf(mediaUrl) ?? '') && engineRef.current?.addMedia(postUrl, mediaUrl, 'Instagram API')) found++;
      }
      if (found) updateStats();
    });
  }, [tapped, addLog, updateStats]);

  const scan = useCallback(() => { resend.current = true; engineRef.current?.scanCurrentPage(); updateStats(); }, [updateStats]);
  const startAutoNav = useCallback(() => {
    if (engineRef.current?.startAutoNav(() => setIsAutoNav(false))) { setIsAutoNav(true); setPostCounter(0); }
  }, []);
  const stopAutoNav = useCallback(() => { engineRef.current?.stopAutoNav(); setIsAutoNav(false); }, []);
  const forget = useCallback((postUrl: string, mediaUrl: string) => {
    engineRef.current?.removeMedia(postUrl, mediaUrl);
    updateStats();
  }, [updateStats]);

  useOnDetectedCleared(() => {
    engineRef.current?.clear();
    setFoundOn({});
    publish([]); // forget what was already sent, so media found again is re-added
    setPostCounter(0);
  });

  return useMemo(() => ({ page, logs, foundOn, isAutoNav, postCounter, scan, startAutoNav, stopAutoNav, forget, addLog }),
    [page, logs, foundOn, isAutoNav, postCounter, scan, startAutoNav, stopAutoNav, forget, addLog]);
}
