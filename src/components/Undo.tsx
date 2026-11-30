import { useEffect, useState } from 'react';
import { useTheme } from '../context/ThemeContext';
import { TextButton } from './Button';
import type { LibraryAction, LibraryItem } from '../lib/library/model';

/** How long an undo is offered. */
export const UNDO_MS = 8000;

/**
 * Where an offer shows: the panel's row (`<UndoRow place="panel" />` in PanelShell) or another
 * place's own (the queue's, which shows beside the on-page button with the panel closed).
 */
export type UndoPlace = 'panel' | 'queue';

interface Offer {
  /** Offers of one kind made while it shows are one: "Removed 3", undone together. */
  kind: string;
  label: (count: number) => string;
  undos: (() => unknown)[];
  until: number;
}
const offers = new Map<UndoPlace, Offer>();
const listeners = new Set<() => void>();
const changed = () => listeners.forEach(listener => listener());

/**
 * Offers to undo what was just done, for a few seconds, in the row at `place`. `undo` puts back
 * exactly what the action took (the caller keeps it). Another offer of the same `kind` while this
 * one shows joins it (a card's sizes removed one by one); one of another kind takes its place.
 */
export function offerUndo(place: UndoPlace, kind: string, label: (count: number) => string, undo: () => unknown): void {
  const held = offers.get(place);
  const undos = held && held.kind === kind && held.until > Date.now() ? [...held.undos, undo] : [undo];
  offers.set(place, { kind, label, undos, until: Date.now() + UNDO_MS });
  changed();
}

/** × on a detected card: undone, the item is unblocked and back in the list where it was. */
export function offerRemoveUndo(item: LibraryItem, dispatch: (action: LibraryAction) => unknown): void {
  offerUndo('panel', 'remove', count => `Removed ${count}: scans skip ${count > 1 ? 'them' : 'it'}`,
    () => dispatch({ type: 'unblock', mediaUrls: [item.mediaUrl], items: [item] }));
}

/** The row that shows the latest offer at `place` until it is undone, dismissed or runs out. */
export function UndoRow({ place }: { place: UndoPlace }) {
  const { colors } = useTheme();
  const [, render] = useState(0);
  useEffect(() => {
    const listener = () => render(count => count + 1);
    listeners.add(listener);
    return () => void listeners.delete(listener);
  }, []);
  const offer = offers.get(place);
  useEffect(() => {
    if (!offer) return;
    const timer = setTimeout(() => {
      if (offers.get(place) === offer) offers.delete(place);
      changed();
    }, offer.until - Date.now());
    return () => clearTimeout(timer);
  }, [offer, place]);
  if (!offer || offer.until <= Date.now()) return null;
  const close = () => {
    if (offers.get(place) === offer) offers.delete(place);
    changed();
  };
  return <div role="status" data-undo style={{ display: 'flex', alignItems: 'baseline', gap: 10, padding: '4px 12px', fontSize: 12, color: colors.textSecondary }}>
    <span style={{ flex: 1, minWidth: 0 }}>{offer.label(offer.undos.length)}</span>
    {/* Only the user's own click undoes: a page can click the panel's buttons, but not as the user (isTrusted). */}
    <button className="control" title="Put back what was just taken out" onClick={event => {
      if (!event.isTrusted) return;
      close();
      // Latest first: each puts back the list as it was before that one.
      [...offer.undos].reverse().forEach(undo => void undo());
    }}>undo</button>
    <TextButton onClick={close} title="Dismiss">×</TextButton>
  </div>;
}
