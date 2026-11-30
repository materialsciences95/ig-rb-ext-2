import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { applyChanges, archivedLookup, emptyLibrary, REVISION_KEY, itemKey, snapshotChanges } from '../lib/library/model';
import type { ArchiveEntry } from '../lib/library/model';
import { archiveIndex } from '../lib/library/archive';
import { lookupsOfIndex, lookupsOfState } from '../lib/library/tabIndex';
import type { SavedLookups, TabIndex } from '../lib/library/tabIndex';
import { useUiState } from '../lib/uiState';
import { usePageVisible } from '../lib/pageVisible';
import { useCurrentPage } from '../lib/currentPage';
import type { LibraryAction, LibraryItem, LibraryState, LibrarySync } from '../lib/library/model';

type Dispatch = (action?: LibraryAction) => Promise<boolean>;

interface LibraryContextValue extends Omit<SavedLookups, 'savedItem'> {
  /**
   * The library. In a tab without a panel shown, its saved and blocked lists are empty: the tab
   * holds their index instead (tabIndex.ts), which the lookups here read.
   */
  state: LibraryState;
  ready: boolean;
  error: string | null;
  dispatch: Dispatch;
  /**
   * The saved lookup, built once per change of the saved list (not once per card that asks):
   * the saved item an item is about, else a stand-in for the archived one (`archived`).
   */
  savedItem: (item: LibraryItem) => LibraryItem | undefined;
}
const LibraryContext = createContext<LibraryContextValue | null>(null);
// Stable across library changes, so components that only act on the library
// (like media cards) don't re-render every time it changes.
// `latest`: the library as this tab last had it, read at the moment (an undo keeps what an action takes).
const LibraryActionsContext = createContext<{ ready: boolean; dispatch: Dispatch; latest: () => LibraryState | null } | null>(null);

/**
 * Whether this document shows a panel, and so holds the saved items: the extension's window
 * (`always`), or the panel open in the page while the page is the one shown. Every other tab
 * holds the saved list's index only, so tabs don't each grow with the saved list.
 */
function useShowsPanel(always: boolean) {
  const [home] = useUiState('panelHome');
  const [open] = useUiState('panelOpen');
  const visible = usePageVisible();
  return always || (home === 'page' && open && visible);
}

/** `items`: this document always shows the panel (the extension's window). */
export function LibraryProvider({ children, items: always = false }: { children: React.ReactNode; items?: boolean }) {
  const [state, setState] = useState(emptyLibrary);
  const [index, setIndex] = useState<TabIndex | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The latest state, readable synchronously while replies arrive; null until the first sync.
  const current = useRef<LibraryState | null>(null);
  // Without a panel: the saved list's index, as last sent (it comes only when it changed).
  const currentIndex = useRef<TabIndex | null>(null);
  const full = useShowsPanel(always);
  const fullRef = useRef(full);

  // Send an action (or nothing, to just sync) along with the revision this tab
  // has; the reply carries only the changes since then when the background can.
  const dispatch: Dispatch = useCallback(async (action?: LibraryAction): Promise<boolean> => {
    const lite = !fullRef.current;
    try {
      const reply: LibrarySync & { error?: string } | undefined =
        await chrome.runtime.sendMessage({ channel: 'media-library', action, since: current.current?.revision, lite });
      if (!reply || reply.error) throw new Error(reply?.error || 'Storage did not respond. Reload the extension and refresh this tab.');
      if (lite !== !fullRef.current) {
        // The panel came or went meanwhile: what was asked is done; read the library as this tab now holds it.
        current.current = null;
        await dispatch();
        return true;
      }
      if ('state' in reply) {
        if (!current.current || reply.state.revision >= current.current.revision) current.current = reply.state;
      } else {
        const next = applyChanges(current.current!, reply.changes);
        if (!next) {
          current.current = null; // missed changes the background no longer has: take the full state
          return dispatch();
        }
        // Without a panel the saved and blocked lists stay empty (a replayed save would add to them): the index stands for them.
        current.current = lite ? { ...next, saved: [], blocked: [] } : next;
      }
      currentIndex.current = lite ? reply.index ?? currentIndex.current : null;
      setIndex(currentIndex.current);
      setState(current.current);
      setReady(true);
      setError(null);
      return true;
    } catch (reason) {
      setError(`Could not save/sync media: ${reason instanceof Error ? reason.message : String(reason)}`);
      return false;
    }
  }, []);

  // The panel shown or gone (opened, closed, the tab hidden or shown again): the library read again, as items or as the index.
  useEffect(() => {
    if (fullRef.current === full) return;
    fullRef.current = full;
    current.current = null;
    if (full) setReady(false);
    void dispatch();
  }, [full, dispatch]);

  useEffect(() => {
    // Hidden tabs ignore change pings and catch up once, when they are shown.
    const changed = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      const revision = changes[REVISION_KEY]?.newValue;
      if (area === 'local' && revision !== undefined && !document.hidden && revision > (current.current?.revision ?? -1)) void dispatch();
    };
    const shown = () => { if (!document.hidden) void dispatch(); };
    chrome.storage.onChanged.addListener(changed);
    document.addEventListener('visibilitychange', shown);
    void dispatch();
    return () => {
      chrome.storage.onChanged.removeListener(changed);
      document.removeEventListener('visibilitychange', shown);
    };
  }, [dispatch]);

  const actions = useMemo(() => ({ ready, dispatch, latest: () => current.current }), [ready, dispatch]);
  // The archive's index, read again whenever the archive changes: archived items are saved too.
  const [archiveEntries, setArchiveEntries] = useState<ArchiveEntry[]>([]);
  useEffect(() => {
    if (!ready || !state.archived) return void setArchiveEntries([]);
    let current = true;
    archiveIndex().then(entries => { if (current) setArchiveEntries(entries); }, () => {});
    return () => { current = false; };
  }, [ready, state.archived, state.archiveVersion]);
  const lookups = useMemo(() => index ? lookupsOfIndex(index) : lookupsOfState(state), [index, state.saved, state.blocked]); // eslint-disable-line react-hooks/exhaustive-deps
  const savedItem = useMemo(() => {
    const live = lookups.savedItem;
    const archived = archivedLookup(archiveEntries);
    return (item: LibraryItem) => live(item) ?? archived(item);
  }, [lookups, archiveEntries]);
  return <LibraryContext.Provider value={{ ...lookups, state, ready, error, dispatch, savedItem }}>
    <LibraryActionsContext.Provider value={actions}>{children}</LibraryActionsContext.Provider>
  </LibraryContext.Provider>;
}

/**
 * Calls `onCleared` in every tab whenever the detected list is cleared (from any
 * tab), so each can drop what it holds in memory about detected media.
 */
export function useOnDetectedCleared(onCleared: () => void) {
  const { state, ready } = useLibrary();
  const epoch = useRef<number>();
  const callback = useRef(onCleared);
  callback.current = onCleared;
  useEffect(() => {
    if (!ready) return;
    const current = state.detectedEpoch ?? 0;
    if (epoch.current !== undefined && epoch.current !== current) callback.current();
    epoch.current = current;
  }, [ready, state.detectedEpoch]);
}

/** Just `ready`, `dispatch` and `latest`: doesn't re-render when the library changes. */
export function useLibraryActions() {
  const value = useContext(LibraryActionsContext);
  if (!value) throw new Error('LibraryProvider is required');
  return value;
}

/** Finds the saved item a detected item is about, for marking cards as saved. */
export function useSavedLookup() {
  return useLibrary().savedItem;
}

export function useLibrary() {
  const value = useContext(LibraryContext);
  if (!value) throw new Error('LibraryProvider is required');
  return value;
}

// Only publish changes observed locally. Remote deletion never turns an old
// engine snapshot into a new insertion. Failed writes remain retryable.
// Publishes made while one is being sent collapse into the latest snapshot, so
// a busy page sends one catch-up delta instead of a backlog of stale ones.
// An empty snapshot (after a clear) forgets everything sent before.
// The detected list may drop some of what was sent since (its oldest, past MAX_DETECTED), which
// only a reload brought back before: `resend` (a scan) sends the whole snapshot again, as new, and
// so does the tab when shown again or moved to another page. Each collect names the clear its
// snapshot comes after (`epoch`), so a tab that missed a clear while hidden brings nothing back.
export function useCollectionPublisher() {
  const { dispatch, state, ready } = useLibrary();
  const previous = useRef(new Map<string, LibraryItem>());
  const next = useRef<{ items: LibraryItem[]; reset: boolean; unlinked: string[]; withdrawn: string[] } | null>(null);
  const sending = useRef(false);
  const latest = useRef<LibraryItem[]>([]);
  const latestUnlinked = useRef<string[]>([]);
  const latestWithdrawn = useRef<string[]>([]);
  // The media URLs sent as unlinked (their page link is several images'), and the items sent as withdrawn, sent once each.
  const sentUnlinked = useRef(new Set<string>());
  const sentWithdrawn = useRef(new Set<string>());
  // The clear this tab's snapshot comes after: the library's when first read, then each clear the tab took (an empty snapshot).
  const libraryEpoch = useRef<number>();
  const epoch = useRef<number>();
  if (ready) libraryEpoch.current = state.detectedEpoch ?? 0;
  epoch.current ??= libraryEpoch.current;
  /**
   * Sends what the tab found; `unlinked`: media URLs whose page link the tab took back (the page
   * is several images', GalleryEngine.scanPage), which the library's copies lose (model.ts collect);
   * `withdrawn`: items (`itemKey`) the tab listed and takes back (a video's poster, now on the video's card).
   */
  const publish = useCallback((items: LibraryItem[], resend = false, unlinked: string[] = [], withdrawn: string[] = []) => {
    if (!items.length) epoch.current = libraryEpoch.current;
    latest.current = items;
    latestUnlinked.current = unlinked;
    latestWithdrawn.current = withdrawn;
    next.current = { items, reset: !!next.current?.reset || !items.length || resend, unlinked, withdrawn };
    if (sending.current) return;
    sending.current = true;
    void (async () => {
      while (next.current) {
        const { items, reset, unlinked, withdrawn } = next.current;
        next.current = null;
        if (reset) {
          previous.current = new Map();
          sentUnlinked.current = new Set();
          sentWithdrawn.current = new Set();
        }
        const delta = snapshotChanges(previous.current, items);
        const toUnlink = unlinked.filter(url => !sentUnlinked.current.has(url));
        // Listed again (a cover whose post got a second one before its video), an item can be taken back again.
        const listed = new Set(items.map(itemKey));
        listed.forEach(key => sentWithdrawn.current.delete(key));
        const toWithdraw = withdrawn.filter(key => !listed.has(key) && !sentWithdrawn.current.has(key));
        if ((!delta.added.length && !delta.updated.length && !toUnlink.length && !toWithdraw.length)
          || await dispatch({ type: 'collect', ...delta, ...toUnlink.length ? { unlinked: toUnlink } : {}, ...toWithdraw.length ? { withdrawn: toWithdraw } : {}, epoch: epoch.current })) {
          previous.current = new Map(items.map(item => [itemKey(item), item]));
          toUnlink.forEach(url => sentUnlinked.current.add(url));
          toWithdraw.forEach(key => sentWithdrawn.current.add(key));
        }
      }
      sending.current = false;
    })();
  }, [dispatch]);
  // Shown again, or on another page: what this tab found, sent again.
  const resendLatest = useCallback(() => { if (!document.hidden && latest.current.length) publish(latest.current, true, latestUnlinked.current, latestWithdrawn.current); }, [publish]);
  const page = useCurrentPage();
  const firstPage = useRef(page);
  useEffect(() => { if (page !== firstPage.current) resendLatest(); }, [page, resendLatest]);
  useEffect(() => {
    document.addEventListener('visibilitychange', resendLatest);
    return () => document.removeEventListener('visibilitychange', resendLatest);
  }, [resendLatest]);
  return publish;
}
