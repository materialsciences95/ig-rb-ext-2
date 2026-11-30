// The gallery panel's state: the detected list from the library, narrowed by the
// panel's filters, and what the panel does with it. What has to run in the page
// (scanning, its log, where media was found) is the page agent's (GalleryAgent.tsx).

import React, { createContext, useContext, useState, useCallback, useRef, useMemo, useEffect } from 'react';
import { passesSizeFilter } from '../lib/GalleryEngine';
import { useLibrary, useOnDetectedCleared } from './LibraryContext';
import { downloadItems, exportContent } from '../lib/library/export';
import { pageKey, youTubeId } from '../lib/youtube';
import { isPageVideo } from '../lib/pageVideo';
import { groupSizes } from '../lib/imageSizes';
import type { LibraryItem } from '../lib/library/model';
import { useUiState } from '../lib/uiState';
import { useOpenSavedOnMatch } from '../lib/savedFocus';
import { thisPageLast } from '../lib/currentPage';
import { matchesText, type Chips } from '../lib/library/filter';
import { useOutsideFilter } from '../components/FilterChips';
import { copyText } from '../lib/panelWindow';
import { offerRemoveUndo } from '../components/Undo';
import type { GalleryAgent } from './GalleryAgent';

// Results arriving within this window of each other form one "newest" batch.
const NEWEST_BATCH_WINDOW_MS = 2000;

function useGalleryState(agent: GalleryAgent) {
  const { state, ready, dispatch, savedItem } = useLibrary();
  const items = useMemo(() => state.detected.filter(item => item.source === 'gallery'), [state.detected]);
  const collectedUrls = useMemo(() => items.map(item => item.mediaUrl), [items]);
  const [text] = useUiState('listFilter');
  const [minSize, setMinSize] = useUiState('galleryMinSize');
  const [videosOnly, setVideosOnly] = useUiState('videosOnly');
  const [thisPageOnly] = useUiState('thisPageOnly');
  const [autoScan, setAutoScan] = useUiState('galleryAutoScan');
  const [options, setOptions] = useUiState('galleryOptions');
  const [pythonDetectors, setPythonDetectors] = useUiState('galleryPythonDetectors');
  const [newestUrls, setNewestUrls] = useState<Set<string>>(new Set());
  const seenDetections = useRef<Map<string, number | undefined> | null>(null);
  const lastFreshAt = useRef(0);
  const { page, foundOn, addLog, forget, saveShortcuts, scanned } = agent;

  // On this page: found on it by this tab (where media was last found), or from a post that is this page.
  const onThisPage = useCallback((item: LibraryItem) => foundOn[item.mediaUrl] === page || pageKey(item.postUrl) === page, [foundOn, page]);
  // Without the filter, this page's items come last: the newest, which the list shows first.
  // The video a YouTube page plays comes after them all, the newest of the newest.
  const pageItems = useMemo(() => thisPageLast(thisPageOnly ? items.filter(onThisPage) : thisPageLast(items, onThisPage), item => isPageVideo(item, page)),
    [items, thisPageOnly, onThisPage, page]);
  // Media this page shows that is saved already opens the saved list on it.
  useOpenSavedOnMatch(items, onThisPage);
  // A YouTube video's entry is its thumbnail, standing for the video: it is a video to "videos only", and the
  // page's own is of no size to the size filter.
  const sizedItems = useMemo(() => pageItems.filter(item => isPageVideo(item, page) || passesSizeFilter(item.mediaUrl, minSize, item.width, item.height)), [pageItems, minSize, page]);
  const isVideo = (item: LibraryItem) => item.isVideo || !!youTubeId(item.linkUrl);
  const filteredItems = useMemo(() => sizedItems.filter(item => (!videosOnly || isVideo(item)) && matchesText(item, text)), [sizedItems, text, videosOnly]);
  const filteredUrls = useMemo(() => filteredItems.map(item => item.mediaUrl), [filteredItems]);
  // What an empty list offers: the nearest filters that show some of what was found.
  const outside = useOutsideFilter(items, filteredItems.length, (item, chips: Chips) => (!chips.thisPageOnly || onThisPage(item))
    && (isPageVideo(item, page) || passesSizeFilter(item.mediaUrl, chips.minSize, item.width, item.height)) && (!chips.videosOnly || isVideo(item)) && matchesText(item, text), true);
  const copyAll = async () => {
    try { await copyText(exportContent(filteredItems, 'json')); addLog('Copied detected media as JSON', 'success'); }
    catch { addLog('Could not copy URLs', 'error'); }
  };
  const exportBookmarks = () => downloadItems(filteredItems, 'bookmarks', 'detected-gallery');
  // Clears every tab's detected list (gallery and Instagram); saved and blocked stay.
  const clearData = () => void dispatch({ type: 'clearDetected' });
  useOnDetectedCleared(() => {
    setNewestUrls(new Set());
    addLog('Detected list cleared in all tabs. Saved and blocked items kept.', 'info');
  });
  const itemsNow = useRef(items);
  itemsNow.current = items;
  const removeUrl = useCallback(async (mediaUrl: string) => {
    const item = itemsNow.current.find(other => other.mediaUrl === mediaUrl);
    if (!await dispatch({ type: 'remove', source: 'gallery', mediaUrl })) return;
    forget(mediaUrl);
    if (item) offerRemoveUndo(item, dispatch);
  }, [dispatch, forget]);
  // The latest batch of detections counts as "newest" until the next batch
  // arrives. Tracked over all items so loosening a filter doesn't mark old ones as new.
  useEffect(() => {
    if (!ready) return;
    const detections = new Map(items.map(item => [item.mediaUrl, item.detectedAt]));
    const seen = seenDetections.current;
    seenDetections.current = detections;
    if (!seen || !items.length) return; // first load or cleared: nothing is "newest" yet
    const fresh = items
      .filter(item => !seen.has(item.mediaUrl) || seen.get(item.mediaUrl) !== item.detectedAt)
      .map(item => item.mediaUrl);
    if (!fresh.length) return;
    const sameBatch = Date.now() - lastFreshAt.current < NEWEST_BATCH_WINDOW_MS;
    lastFreshAt.current = Date.now();
    setNewestUrls(previous => new Set(sameBatch ? [...previous, ...fresh] : fresh));
  }, [ready, items]);

  // A press of scan: what it found is the newest batch, seen before or not (with Auto on, the
  // auto scans found it already). What shows of it, and what +new saves, is what passes the filters.
  const scansSeen = useRef(scanned.count);
  useEffect(() => {
    if (scanned.count === scansSeen.current) return;
    scansSeen.current = scanned.count;
    if (!scanned.urls.length) return;
    lastFreshAt.current = Date.now(); // what it publishes just after joins this batch
    setNewestUrls(new Set(scanned.urls));
  }, [scanned]);

  const saveNewest = useCallback(async () => {
    // Saved already, archived too, is not saved again.
    // Each new image once, as its largest size.
    const toSave = groupSizes(filteredItems).filter(sizes => sizes.some(item => newestUrls.has(item.mediaUrl)))
      .map(sizes => sizes[0]).filter(item => !savedItem(item));
    if (!toSave.length) return addLog('No new filtered items to save', 'info');
    if (await dispatch({ type: 'save', items: toSave })) addLog(`Saved ${toSave.length} newest item(s)`, 'success');
  }, [savedItem, filteredItems, newestUrls, dispatch, addLog]);

  // Ctrl+Space on the page saves the newest filtered batch: each press counts one up.
  const saveNewestRef = useRef(saveNewest);
  saveNewestRef.current = saveNewest;
  const pressesSeen = useRef(saveShortcuts);
  useEffect(() => {
    if (saveShortcuts === pressesSeen.current) return;
    pressesSeen.current = saveShortcuts;
    void saveNewestRef.current();
  }, [saveShortcuts]);

  return { page, collectedUrls, filteredUrls, outside, logs: agent.logs, options, minSize, videosOnly, pythonDetectors, newestUrls,
    sizeHiddenCount: pageItems.length - sizedItems.length, autoScan, buildId: __BUILD_ID__, setMinSize, setVideosOnly,
    setPythonDetectors, saveNewest, setAutoScan, setOptions, quickScan: agent.scan, copyAll, exportBookmarks, clearData, removeUrl };
}
const GalleryContext = createContext<ReturnType<typeof useGalleryState> | null>(null);
export function useGalleryContext() {
  const value = useContext(GalleryContext);
  if (!value) throw new Error('GalleryProvider is required');
  return value;
}
/** The gallery panel's state, given its page agent (in the page, or over a port from the extension's window). */
export function GalleryProvider({ agent, children }: { agent: GalleryAgent; children: React.ReactNode }) {
  return <GalleryContext.Provider value={useGalleryState(agent)}>{children}</GalleryContext.Provider>;
}
