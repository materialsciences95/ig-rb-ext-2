// When a page shows media that is saved already, the saved list is set on it: its tab, the
// item scrolled to and marked until the user clicks elsewhere (SavedMediaPanel.tsx SavedList).
// Nothing opens the list but the user: closed, its toggle says how many the page showed.

import React, { useEffect, useRef } from 'react';
import { useLibrary } from '../context/LibraryContext';
import type { LibraryItem } from './library/model';
import { useUiState } from './uiState';

// How many archived items shown on pages are kept pulled up (the archive reads at most 200 at once).
const SURFACED_KEPT = 100;

/**
 * Watches what this page's panel detects (`items`, those `onThisPage` counting): media newly
 * found on the page that is a saved item (the saved lookup: its address, or the same file
 * under a new signature; archived items too) sets the saved list on it, in its tab unless
 * re-dl is the tab chosen, and marks it. It never opens the list: open, the list shows it at
 * once; closed, the saved toggle counts the marks, and opening it lands on them. What was
 * there when the panel opened, or saving from the detected list, marks nothing: only what the
 * page detects from then on.
 */
export function useOpenSavedOnMatch(items: LibraryItem[], onThisPage: (item: LibraryItem) => boolean) {
  const { ready, savedItem } = useLibrary();
  const [, setTab] = useUiState('savedTab');
  const [, setFocus] = useUiState('savedFocus');
  const [, setSurfaced] = useUiState('archiveSurfaced');
  // Media URLs on this page at the last look; null until the first.
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!ready) return;
    const here = items.filter(onThisPage);
    const previous = seen.current;
    seen.current = new Set(here.map(item => item.mediaUrl));
    if (!previous) return;
    const matched = [...new Set(here.filter(item => !previous.has(item.mediaUrl)).map(savedItem).filter((item): item is LibraryItem => !!item?.id))];
    if (!matched.length) return;
    // Not away from re-dl: there the user is opening pages to replace URLs, and each of them shows saved items.
    setTab(tab => tab === 'redl' ? tab : matched[0].archived ? 'archived' : matched[0].imported ? 'imported' : 'saved');
    // This document's only: the panel here scrolls to it; other tabs' saved lists stay where they are.
    setFocus(matched.map(item => item.id!), false);
    // Archived ones are pulled up in the archived tab, for every tab, while they stay archived.
    const archived = matched.filter(item => item.archived).map(item => item.id!);
    if (archived.length) setSurfaced(previous => [...archived, ...previous.filter(id => !archived.includes(id))].slice(0, SURFACED_KEPT));
  }, [ready, items, onThisPage, savedItem, setTab, setFocus, setSurfaced]);
}

/**
 * The saved items marked for the user (`savedFocus`), until a click elsewhere: a click the user
 * makes (`isTrusted`) anywhere, the page too, takes the marks away, but one on what `isMarked`
 * says is marked keeps them. Hand `notePointerDown` to the list (as a capture handler, which runs
 * before the window hears the click). Listens only while something is marked.
 */
export function useMarksUntilClickAway(isMarked: (target: Element) => boolean) {
  const [focus, setFocus] = useUiState('savedFocus');
  const onMarked = useRef(false);
  const key = focus.join(' ');
  useEffect(() => {
    if (!key) return;
    const away = (event: PointerEvent) => {
      if (!event.isTrusted) return;
      if (onMarked.current) onMarked.current = false;
      else setFocus([], false);
    };
    window.addEventListener('pointerdown', away);
    return () => window.removeEventListener('pointerdown', away);
  }, [key, setFocus]);
  const notePointerDown = (event: React.PointerEvent) => { onMarked.current = isMarked(event.target as Element); };
  return { focus, notePointerDown };
}
