// The panel's search field, as every list applies it: both detected lists, and the saved list's
// tabs (saved, imported, re-dl, and the archive, which the worker filters: background.ts
// archiveReply). One predicate, so the lists can't disagree. The chips ("this page", "videos")
// narrow the detected lists alone. And which pages a saved item is of (re-dl's "this page" marks).

import { postUrlFromCdn } from '../cdnLookup';
import { samePage } from '../youtube';
import type { LibraryItem } from './model';

/**
 * The pages that show an item's media: the one it was found on (a bare URL has none), the one
 * it links to, and the one its address names (a photo's CDN address carries its post's id).
 */
export const pagesOf = (item: LibraryItem) => [item.postUrl !== item.mediaUrl ? item.postUrl : undefined, item.linkUrl, postUrlFromCdn(item.mediaUrl)]
  .filter((page): page is string => !!page);

/** Whether a saved item is of the page `page` (`samePage`: an Instagram post however it is written). */
export const isOfPage = (item: LibraryItem, page: string) => pagesOf(item).some(other => samePage(other, page));

/** Whether the item's media URL, the page it links to or its title contains `text` (blank: every item does). */
export function matchesText(item: LibraryItem, text: string): boolean {
  const wanted = text.trim().toLowerCase();
  // A picture that is its own address (data:) is searched by its title, not by the letters of its data.
  const media = item.mediaUrl.startsWith('data:') ? undefined : item.mediaUrl;
  return !wanted || [media, item.linkUrl, item.title].some(field => !!field && field.toLowerCase().includes(wanted));
}

/** The chips a detected list is narrowed by. The text filter is the user's own words: it is never loosened for them. */
export interface Chips { minSize: number; videosOnly: boolean; thisPageOnly: boolean }

/**
 * For a list the filters empty: the nearest chips that show something of `items`, and how many they
 * show. Nearest first: the size filter lowered a step at a time (to each of `sizes` under it; without
 * `sizes` it stays), then the same with videos off, with this page off, with both off. Null when none
 * shows anything (the text filter hides them all, or nothing is there).
 */
export function nearestShowing<T>(items: T[], chips: Chips, shows: (item: T, chips: Chips) => boolean, sizes?: number[]): { chips: Chips; count: number } | null {
  const lower = sizes ? sizes.filter(size => size <= chips.minSize).sort((a, b) => b - a) : [chips.minSize];
  const toggles = [[chips.videosOnly, chips.thisPageOnly], [false, chips.thisPageOnly], [chips.videosOnly, false], [false, false]];
  const seen = new Set<string>();
  for (const [videosOnly, thisPageOnly] of toggles) {
    if (seen.has(`${videosOnly}${thisPageOnly}`)) continue;
    seen.add(`${videosOnly}${thisPageOnly}`);
    for (const minSize of lower) {
      const next = { minSize, videosOnly, thisPageOnly };
      const count = items.filter(item => shows(item, next)).length;
      if (count) return { chips: next, count };
    }
  }
  return null;
}
