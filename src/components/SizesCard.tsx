import { useCallback, useEffect, useRef, useState } from 'react';
import { useTheme } from '../context/ThemeContext';
import { useLibraryActions, useSavedLookup } from '../context/LibraryContext';
import type { LibraryItem } from '../lib/library/model';
import { ANONYMOUS_MEDIA, useInExtensionWindow, usePanelPageUrl } from '../lib/panelWindow';
import { useNearViewport } from '../lib/useNearViewport';
import { MediaCard, foundOnThisSite, loadsInWindow } from './MediaCard';

// The most sizes of one image measured, and the sizes tried in this page (each once).
const MAX_MEASURED = 8;
const tried = new Set<string>();

/**
 * Measures an image's sizes not measured yet, once it nears the screen, so the largest is
 * the one on top (imageSizes.ts: largestFirst): the site often doesn't tell the width of its
 * largest. Each is loaded as a card loads its media: only where the card would show it (the
 * site it was found on; the extension's window, without the Referer, nothing local).
 */
function useMeasureSizes(sizes: LibraryItem[], ref: React.RefObject<HTMLDivElement>) {
  const { dispatch } = useLibraryActions();
  const near = useNearViewport(ref);
  const inWindow = useInExtensionWindow();
  const pageUrl = usePanelPageUrl();
  const unmeasured = sizes.length > 1 ? sizes.filter(item => !item.isVideo && !(item.width && item.height) && !tried.has(item.mediaUrl)
    && (inWindow ? loadsInWindow(item) : foundOnThisSite(item, pageUrl))).slice(0, MAX_MEASURED) : [];
  const toMeasure = unmeasured.map(item => item.mediaUrl).join('\n');
  useEffect(() => {
    if (!near || !toMeasure) return;
    // Not cancelled when the list changes (a size measured): each is tried once, so each must report.
    for (const url of toMeasure.split('\n')) {
      tried.add(url);
      const image = new Image();
      if (inWindow) image.referrerPolicy = ANONYMOUS_MEDIA.referrerPolicy;
      image.onload = () => {
        if (image.naturalWidth && image.naturalHeight) void dispatch({ type: 'dimensions', mediaUrl: url, width: image.naturalWidth, height: image.naturalHeight });
      };
      image.src = url;
    }
  }, [near, toMeasure, inWindow, dispatch]);
}

interface Props {
  /** The sizes the site offers of one image, largest first (one, for most images). */
  sizes: LibraryItem[];
  expanded?: boolean;
  newest: Set<string>;
  onRemove: (url: string) => void;
}

/** An image's card: its largest size, with the other sizes the site offers listed under it when expanded. */
export function SizesCard({ sizes, expanded, newest, onRemove }: Props) {
  const { colors } = useTheme();
  const savedItem = useSavedLookup();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useMeasureSizes(sizes, ref);
  // Stable callbacks, so cards skip re-rendering while nothing of theirs changed.
  const sizesRef = useRef(sizes);
  sizesRef.current = sizes;
  const removeOne = useCallback((item: LibraryItem) => onRemove(item.mediaUrl), [onRemove]);
  const removeAll = useCallback(() => sizesRef.current.forEach(item => onRemove(item.mediaUrl)), [onRemove]);
  const toggle = useCallback(() => setOpen(isOpen => !isOpen), []);
  const [largest, ...others] = sizes;
  const card = (item: LibraryItem) => <MediaCard key={item.mediaUrl} item={item} savedId={savedItem(item)?.id} expanded={expanded}
    highlight={newest.has(item.mediaUrl)} onRemove={removeOne} />;
  if (!others.length) return card(largest);

  return <div ref={ref} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
    <MediaCard item={largest} savedId={savedItem(largest)?.id} expanded={expanded} highlight={sizes.some(item => newest.has(item.mediaUrl))}
      onRemove={removeAll} sizes={sizes.length} otherSizeSaved={!savedItem(largest) && others.some(item => savedItem(item))} sizesOpen={open} onToggleSizes={toggle} />
    {open && <div style={{ display: 'flex', flexDirection: 'column', gap: 6, paddingLeft: 12, borderLeft: `2px solid ${colors.cardBorder}` }}>
      {others.map(card)}
    </div>}
  </div>;
}
