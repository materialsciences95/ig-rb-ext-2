import { useCallback, useEffect, useState } from 'react';
import { DEFAULT_MIN_SIZE } from './GalleryEngine';
import type { GalleryOptions } from './GalleryEngine';
import type { ThemeName } from '../context/ThemeContext';
import { DEFAULT_UI_FONT } from './fonts';
import { ARCHIVE_AT } from './library/model';
import type { UiFontId } from './fonts';
import { READER_ID_DEFAULT } from './linkQueue';
import type { QueuedLink } from './linkQueue';
import type { PictureChoice, VideoChoice } from './saveMedia';

export type PanelDock = 'right' | 'left' | 'bottom' | 'float';
/** Where the panel lives: in the page, or in the extension's own window (panel.html). */
export type PanelHome = 'page' | 'window';
/** The saved list's tabs: what was saved from pages (and replaced), what came from files, and the URLs to replace. */
export type SavedTab = 'saved' | 'imported' | 'redl' | 'archived';

// Every UI setting shared by all tabs (and kept across page loads), with its
// default. Each is its own chrome.storage key so tabs never overwrite each
// other's unrelated changes.
const DEFAULTS = {
  panelOpen: false,
  // The extension's window by default: out of every page's reach (extension-window-plan.md).
  panelHome: 'window' as PanelHome,
  // Window layout, shared by the Instagram and gallery panels.
  panelDock: 'right' as PanelDock,
  panelWidth: 380,
  panelHeight: 420,
  panelPos: { x: 80, y: 80 },
  // The size everything is drawn at (⋯ → Size; lib/panelScale.ts): 1 as designed, under it smaller, over it larger.
  panelScale: 1,
  panelTransparent: false,
  // No background: the panel's surfaces go and its text floats on the theme's accent (mountPanel.tsx).
  panelClear: false,
  panelMinimized: false,
  theme: 'gold' as ThemeName,
  uiFont: DEFAULT_UI_FONT as UiFontId,
  savedOpen: false,
  // Its tab (re-dl: the URLs to replace) is one for every tab, so the list stays at hand on the page just opened.
  savedTab: 'saved' as SavedTab,
  // The keywords naming the URLs that expire, and the ids of the items whose page was opened from re-dl.
  replaceKeywords: '',
  replaceOpened: [] as string[],
  // The pages (`pageKey`) opened from re-dl and not scanned yet: the gallery panel on one scans it once, when it shows.
  replaceToScan: [] as string[],
  // Files (cdnLookup's mediaKeyOf: a video's asset, a picture's name) whose post a card's "find
  // source" searches for: an Instagram tab with the panel open reads its API answers for them (CaptureAgent).
  sourceSearch: [] as string[],
  // Past how many saved items the oldest are archived (library/model.ts ARCHIVE_CHOICES; 0 never). The worker reads it.
  archiveAt: ARCHIVE_AT as number,
  // Ids of the saved items a page just showed again, marked in the saved list until a click elsewhere
  // (lib/savedFocus.ts). Set only for the document it happens in (never stored).
  savedFocus: [] as string[],
  // Archived items pages showed lately (their ids as the archive's index names them), newest first:
  // pulled up at the top of the archived tab, still archived, until pulled out or dismissed.
  archiveSurfaced: [] as string[],
  // One Videos Only for both panels; only its toggle buttons change it.
  videosOnly: false,
  // Both panels list only what was found on the page their tab shows.
  thisPageOnly: false,
  // The text field over both panels: every list shows only what it matches (lib/library/filter.ts).
  listFilter: '',

  galleryAutoScan: false,
  galleryMinSize: DEFAULT_MIN_SIZE as number,
  galleryOptions: { preferFullSize: true, gifsOnly: false } as GalleryOptions,
  galleryLogsExpanded: false,
  galleryOptionsExpanded: false,
  galleryPythonDetectors: false,
  galleryGroupNumbered: true,
  galleryPageTitles: false,
  // A thumbnail showing a saved picture gives its item the page it links to, or offers it (ThumbnailSaver `useLinkCheck`).
  galleryLinkCheck: true,
  // Saving the page (Save Page, Save article): scroll to load everything first, embed
  // videos, and save a clean copy fetched under the site's rule instead of what the tab shows.
  pageLoadLazy: true,
  pageEmbedMedia: false,
  pageCleanCopy: false,
  // What every save keeps of pictures and videos (saveMedia.ts; the html menu's "media in saves", and Options):
  // each picture's largest size or the one shown; each player as its picture and link, playable, or its file.
  savePictures: 'largest' as PictureChoice,
  saveVideos: 'link' as VideoChoice,
  // A CORS proxy a clean copy is fetched through (Corsfix style: the page's address appended,
  // the rule's headers in x-corsfix-headers), so the site sees the proxy's address, not yours. Empty: none.
  cleanCopyProxy: '',

  captureLogsExpanded: false,
  // Instagram's auto menu: auto-detect rescans as the page adds media (the gallery's auto);
  // auto-capture (stepping through posts) is not a setting, it runs until stopped.
  captureAutoDetect: true,
  // The links to open one after another (lib/linkQueue.ts; the worker is its one writer: background.ts changeQueue),
  // and whether the queue's list shows beside the on-page button.
  linkQueue: [] as QueuedLink[],
  // The link the queue is at (the one opened last, by its address; '' none yet; the worker writes it): links stay once opened, next and previous step from it.
  linkQueueAt: '' as string,
  queueOpen: false,
  // The queue beside the on-page button closed with its ×: gone until it is opened again or a link is added.
  queueHidden: false,
  // The queue as a flyout beside the panel (⋯ → Queue), in the page and in the extension's window.
  queueInPanel: false,
  // The id of the extension whose Reader a queued link is opened in (linkQueue.ts readerUrl). The worker reads it.
  readerExtensionId: READER_ID_DEFAULT as string,
  // What the queue says after **reader** (the clipper didn't open its Reader: its shortcut); empty: nothing. The worker writes it.
  readerNote: '',
  // The detected lists: newest at the top (and the list kept there), or at the bottom.
  listNewestFirst: false,
};

type UiState = typeof DEFAULTS;
export type UiKey = keyof UiState;
type Updater<T> = T | ((previous: T) => T);

const values: UiState = { ...DEFAULTS };
const subscribers = new Map<UiKey, Set<() => void>>();
// Keys with local writes in flight: their storage echoes may be older than the
// current value (e.g. fast typing), so they're ignored until the writes land.
const pendingWrites = new Map<UiKey, number>();

const notify = (key: UiKey) => subscribers.get(key)?.forEach(callback => callback());

function applyStored(key: string, stored: unknown): void {
  if (!(key in DEFAULTS) || pendingWrites.get(key as UiKey)) return;
  const next = stored ?? DEFAULTS[key as UiKey];
  if (JSON.stringify(next) === JSON.stringify(values[key as UiKey])) return;
  (values as Record<string, unknown>)[key] = next;
  notify(key as UiKey);
}

/** A setting's value now, for what isn't a component. */
export const uiValue = <K extends UiKey>(key: K): UiState[K] => values[key];

/** Re-read every setting, in case change events were missed while the tab was in the background. */
async function resyncUiState(): Promise<void> {
  const stored = await chrome.storage.local.get(Object.keys(DEFAULTS));
  for (const key of Object.keys(DEFAULTS)) applyStored(key, stored[key]);
}

/** Load all settings once before rendering, so panels open in their saved state. */
export async function loadUiState(): Promise<void> {
  const stored = await chrome.storage.local.get(Object.keys(DEFAULTS));
  Object.assign(values, stored);
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    for (const key of Object.keys(changes)) applyStored(key, changes[key].newValue);
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void resyncUiState(); });
}

function setUiValue<K extends UiKey>(key: K, update: Updater<UiState[K]>, persist: boolean): void {
  const next = typeof update === 'function' ? (update as (previous: UiState[K]) => UiState[K])(values[key]) : update;
  values[key] = next;
  notify(key);
  if (!persist) return;
  pendingWrites.set(key, (pendingWrites.get(key) ?? 0) + 1);
  void chrome.storage.local.set({ [key]: next }).finally(() => pendingWrites.set(key, pendingWrites.get(key)! - 1));
}

/**
 * A synced UI setting. Pass `persist = false` for rapid intermediate updates
 * (like dragging) that only this tab should see; persist the final value.
 */
export function useUiState<K extends UiKey>(key: K) {
  const [value, setValue] = useState(values[key]);

  useEffect(() => {
    const update = () => setValue(values[key]);
    const callbacks = subscribers.get(key) ?? new Set();
    subscribers.set(key, callbacks.add(update));
    update();
    return () => { callbacks.delete(update); };
  }, [key]);

  const set = useCallback((update: Updater<UiState[K]>, persist = true) => setUiValue(key, update, persist), [key]);
  return [value, set] as const;
}
