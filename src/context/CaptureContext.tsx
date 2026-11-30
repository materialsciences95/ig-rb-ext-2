// The Instagram panel's state: the detected list from the library, narrowed by "this
// page", and what the panel does with it. What has to run in the page (the capture
// engine, its log, where media was found) is the page agent's (CaptureAgent.tsx).

import React, { createContext, useContext, useCallback, useMemo } from 'react';
import type { LogEntry } from '../components/LogPanel';
import { useLibrary, useOnDetectedCleared } from './LibraryContext';
import { downloadItems, exportContent } from '../lib/library/export';
import type { LibraryItem as MediaItem } from '../lib/library/model';
import { copyText } from '../lib/panelWindow';
import { offerRemoveUndo } from '../components/Undo';
import { useUiState } from '../lib/uiState';
import { samePage } from '../lib/youtube';
import { useOpenSavedOnMatch } from '../lib/savedFocus';
import { thisPageLast } from '../lib/currentPage';
import { matchesText, type Chips } from '../lib/library/filter';
import { useOutsideFilter } from '../components/FilterChips';
import type { CaptureAgent } from './CaptureAgent';
export type { LogEntry, MediaItem };

function useCaptureState(agent: CaptureAgent) {
  const { state, dispatch } = useLibrary();
  const [thisPageOnly] = useUiState('thisPageOnly');
  const { page, foundOn, addLog, forget } = agent;
  const allItems = useMemo(() => state.detected.filter(item => item.source === 'instagram'), [state.detected]);
  // On this page: found on it by this tab, or from the post that is this page.
  const onThisPage = useCallback((item: MediaItem) => foundOn[item.mediaUrl] === page || samePage(item.postUrl, page), [foundOn, page]);
  // Without the filter, this page's items come last: the newest, which the list shows first.
  const [text] = useUiState('listFilter');
  const mediaItems = useMemo(() => (thisPageOnly ? allItems.filter(onThisPage) : thisPageLast(allItems, onThisPage)).filter(item => matchesText(item, text)),
    [allItems, thisPageOnly, onThisPage, text]);
  // What an empty list offers: the nearest filters that show some of what was found (the panel narrows by videos).
  const [videosOnly] = useUiState('videosOnly');
  const outside = useOutsideFilter(allItems, mediaItems.filter(item => !videosOnly || item.isVideo).length,
    (item, chips: Chips) => (!chips.thisPageOnly || onThisPage(item)) && (!chips.videosOnly || item.isVideo) && matchesText(item, text));
  // Media this page shows that is saved already opens the saved list on it.
  useOpenSavedOnMatch(allItems, onThisPage);
  const stats = useMemo(() => ({ posts: new Set(mediaItems.map(item => item.postUrl)).size, media: mediaItems.length }), [mediaItems]);
  const copyToClipboard = async () => {
    try { await copyText(exportContent(mediaItems, 'json')); addLog('Copied detected media as JSON', 'success'); }
    catch { addLog('Could not copy URLs', 'error'); }
  };
  const downloadText = () => downloadItems(mediaItems, 'text', 'detected-instagram');
  const downloadBookmarks = () => downloadItems(mediaItems, 'bookmarks', 'detected-instagram');
  // Clears every tab's detected list (Instagram and gallery); saved and blocked stay.
  const clearData = () => void dispatch({ type: 'clearDetected' });
  useOnDetectedCleared(() => addLog('Detected list cleared in all tabs. Saved and blocked items kept.', 'info'));
  const removeMediaItem = useCallback(async (item: MediaItem) => {
    if (!await dispatch({ type: 'remove', source: 'instagram', mediaUrl: item.mediaUrl })) return;
    forget(item.postUrl, item.mediaUrl);
    offerRemoveUndo(item, dispatch);
  }, [dispatch, forget]);
  return { isAutoNav: agent.isAutoNav, postCounter: agent.postCounter, stats, logs: agent.logs, mediaItems, found: allItems.length, outside, buildId: __BUILD_ID__,
    scan: agent.scan, startAutoNav: agent.startAutoNav, stopAutoNav: agent.stopAutoNav, copyToClipboard, downloadText, downloadBookmarks,
    clearData, removeMediaItem };
}
const CaptureContext = createContext<ReturnType<typeof useCaptureState> | null>(null);
export function useCaptureContext() {
  const value = useContext(CaptureContext);
  if (!value) throw new Error('CaptureProvider is required');
  return value;
}
/** The Instagram panel's state, given its page agent (in the page, or over a port from the extension's window). */
export function CaptureProvider({ agent, children }: { agent: CaptureAgent; children: React.ReactNode }) {
  return <CaptureContext.Provider value={useCaptureState(agent)}>{children}</CaptureContext.Provider>;
}
