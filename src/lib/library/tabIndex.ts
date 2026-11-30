// What a tab without a panel knows of the saved list: an index of hashes, not the items.
//
// Every tab of a site the extension is on runs its agent (detection, the thumbnail overlay, the
// button), and once held the whole library to mark what is saved: every tab grew with the saved
// list. Only a panel shown (the extension's window, or the panel open in the page the user is
// looking at) holds the items now; the other tabs hold this index (LibraryContext.tsx), a few
// dozen bytes an item, and the detected list.

import { assetKeyOf } from '../cdnLookup';
import { pageKey } from '../youtube';
import { archiveIndexOf, fileNumbers, hashKey, indexLookup, linkedToFoundOn, savedId, savedLookup } from './model';
import type { ArchiveEntry, LibraryItem, LibraryState } from './model';

/** How a tab without the items names a saved item: this, then its id's hash (the worker turns it back). */
export const SAVED_ID = 'saved:';

/** The index a tab without a panel is sent in place of the saved and blocked lists. */
export interface TabIndex {
  /** Per saved item, as the archive's index (model.ts archiveIndexOf). */
  saved: ArchiveEntry[];
  /** Instagram items by their post: the post's hash and the item's id hash. */
  posts: [post: string, id: string][];
  /** The blocked media URLs' hashes. */
  blocked: string[];
  /** The video assets (cdnLookup's assetKeyOf) of the saved items from files: what re-dl waits for on Instagram. */
  importedAssets: string[];
  /** The saved previews with no link of their own (`isUnlinkedPreview`): hashes of the id, the site found on and its file's numbers. */
  previews: Preview[];
}

/** A saved preview as `previewsOn` gives it: hashes of its id, of the site it was found on (`siteOf`), of its file's numbers. */
type Preview = [id: string, page: string, numbers: string[]];
const previewsOf = (saved: LibraryItem[]): Preview[] => saved.filter(isUnlinkedPreview).flatMap(item => {
  const numbers = fileNumbers(item.mediaUrl).map(hashKey);
  const site = siteOf(item.postUrl);
  return numbers.length && site ? [[hashKey(item.id!), hashKey(site), numbers] as Preview] : [];
});
/** A saved video of a page's thumbnails with no link of its own: none, or the page it was found on (`linkedToFoundOn`). */
const isUnlinkedPreview = (item: LibraryItem) => item.isVideo && !item.pageVideo && item.source === 'gallery' && (!item.linkUrl || linkedToFoundOn(item));
// The site a page is of: its card may be on any of the site's pages by now (a listing's newest push it to the next page).
const siteOf = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };

export const tabIndexOf = (saved: LibraryItem[], blocked: string[]): TabIndex => ({
  saved: archiveIndexOf(saved),
  posts: saved.filter(item => item.source === 'instagram').map(item => [hashKey(item.postUrl), hashKey(item.id!)]),
  blocked: blocked.map(hashKey),
  importedAssets: importedAssetsOf(saved),
  previews: previewsOf(saved),
});

const importedAssetsOf = (saved: LibraryItem[]) =>
  [...new Set(saved.filter(item => item.imported).map(item => assetKeyOf(item.mediaUrl)).filter((key): key is string => !!key))].sort();

/** What tabs ask of the saved and blocked lists, from the items (a panel) or from the index (any other tab). */
export interface SavedLookups {
  /** The saved item an item is about (`savedLookup`); from the index, a stand-in with its `SAVED_ID` id. */
  savedItem: (item: LibraryItem) => LibraryItem | undefined;
  /** The saved items of an Instagram post (their URLs change, the post stays). */
  savedOfPost: (postUrl: string) => LibraryItem[];
  /** The id of the saved item that links to this page and has no title of the page's own yet. */
  untitledFor: (pageUrl: string) => string | undefined;
  isBlocked: (mediaUrl: string) => boolean;
  importedAssets: string[];
  /** The saved previews of this page's site with no link of their own (`isUnlinkedPreview`): the id to send, the hashes of its file's numbers. */
  previewsOn: (pageUrl: string) => { id: string; numbers: string[] }[];
}

const previewsOnPage = (previews: Preview[], idOf: (hash: string) => string) => (pageUrl: string) => {
  const page = hashKey(siteOf(pageUrl));
  return previews.filter(entry => entry[1] === page).map(([id, , numbers]) => ({ id: idOf(id), numbers }));
};

export function lookupsOfState(state: LibraryState): SavedLookups {
  const blocked = new Set(state.blocked);
  const untitled = new Map(state.saved.filter(item => item.linkUrl && !item.titleFromPage).map(item => [pageKey(item.linkUrl!), item.id!]));
  return {
    savedItem: savedLookup(state.saved),
    savedOfPost: post => state.saved.filter(item => item.source === 'instagram' && item.postUrl === post),
    untitledFor: pageUrl => untitled.get(pageKey(pageUrl)),
    isBlocked: url => blocked.has(url),
    importedAssets: importedAssetsOf(state.saved),
    previewsOn: (() => {
      const ids = new Map(state.saved.map(item => [hashKey(item.id!), item.id!]));
      return previewsOnPage(previewsOf(state.saved), hash => ids.get(hash)!);
    })(),
  };
}

// Flag 4 of an entry: links to a page, whose own title it hasn't taken yet.
export const UNTITLED = 4;

export function lookupsOfIndex(index: TabIndex): SavedLookups {
  const blocked = new Set(index.blocked);
  const posts = new Map<string, string[]>();
  for (const [post, id] of index.posts) posts.set(post, [...posts.get(post) ?? [], id]);
  const untitled = new Set(index.saved.filter(entry => entry[2] & UNTITLED).map(entry => entry[0]));
  return {
    savedItem: indexLookup(index.saved, SAVED_ID, false),
    savedOfPost: post => (posts.get(hashKey(post)) ?? []).map(id => ({ mediaUrl: '', postUrl: post, source: 'instagram' as const, isVideo: false, username: null, id: `${SAVED_ID}${id}` })),
    untitledFor: pageUrl => {
      const id = hashKey(savedId({ mediaUrl: '', postUrl: pageUrl, linkUrl: pageUrl, source: 'gallery', isVideo: false, username: null }));
      return untitled.has(id) ? `${SAVED_ID}${id}` : undefined;
    },
    isBlocked: url => blocked.has(hashKey(url)),
    importedAssets: index.importedAssets,
    previewsOn: previewsOnPage(index.previews ?? [], hash => `${SAVED_ID}${hash}`),
  };
}
