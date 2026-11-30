// "go to tab": bring forward the tab media was found in. With "this page" off the detected
// list holds every tab's media, and the extension's window follows a tab of its own choosing
// (the active one of the window used last): both name a tab the user may not be looking at.
// Switching to an open tab loads nothing and tells no site anything; only a real click asks.

import { pageKey } from './youtube';

/** What a tab tells (chrome.tabs.Tab; `lastAccessed`, when it was last active, is newer than the types). */
interface OpenTab { id?: number; url?: string; lastAccessed?: number }

const siteOf = (url: string) => {
  try { return /^https?:$/.test(new URL(url).protocol) ? new URL(url).origin : null; } catch { return null; }
};

/**
 * The open tab showing `page`, the one used last; else the one used last on the page's site
 * (`exact` false: an Instagram post found from a feed, a page that moved on since).
 */
export function tabShowing<T extends OpenTab>(tabs: T[], page: string): { tab: T; exact: boolean } | null {
  const site = siteOf(page);
  if (!site) return null;
  const newest = (list: T[]) => list.sort((a, b) => (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0))[0];
  const web = tabs.filter(tab => tab.id !== undefined && tab.url && siteOf(tab.url) === site);
  const exact = newest(web.filter(tab => pageKey(tab.url!) === pageKey(page)));
  if (exact) return { tab: exact, exact: true };
  const same = newest(web);
  return same ? { tab: same, exact: false } : null;
}

/** Makes a tab the active one of its window and that window the focused one (a browser without windows: the tab alone). */
export async function showTab(tabId: number): Promise<void> {
  const tab = await chrome.tabs.update(tabId, { active: true });
  if (tab?.windowId !== undefined) await chrome.windows?.update?.(tab.windowId, { focused: true });
}
