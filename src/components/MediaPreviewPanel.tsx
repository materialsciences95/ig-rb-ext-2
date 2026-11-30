import { useCallback, useRef } from 'react';
import type { LibraryItem } from '../lib/library/model';
import { PinnedList } from './PinnedList';
import { NothingShown, type Outside } from './FilterChips';
import { SequenceGroupCard } from './SequenceGroupCard';
import { SizesCard } from './SizesCard';
import { groupInstagram, renditionKey } from '../lib/igGroups';
import { useUiState } from '../lib/uiState';

// The Instagram list marks nothing as new.
const NONE_NEW = new Set<string>();

interface Props {
  items: LibraryItem[];
  /** How many the list holds before the panel's filters: what an empty list is out of. */
  found: number;
  /** The way out of filters that hide everything found (`useOutsideFilter`). */
  outside?: Outside;
  onRemove: (item: LibraryItem) => void;
  videosOnly?: boolean;
}
/**
 * The Instagram list: each file once, its best rendition on top and the others under it
 * (SizesCard); a post's media together, expandable (SequenceGroupCard), see lib/igGroups.ts.
 */
export function MediaPreviewPanel({ items, found, outside, onRemove, videosOnly }: Props) {
  const [newestFirst] = useUiState('listNewestFirst');
  const shown = items.filter(item => !videosOnly || item.isVideo);
  const entries = groupInstagram(shown);
  const visible = newestFirst ? entries.reverse() : entries;
  // The cards remove by address; a stable callback, so they skip re-rendering while nothing of theirs changed.
  const byUrl = useRef(new Map<string, LibraryItem>());
  byUrl.current = new Map(shown.map(item => [item.mediaUrl, item]));
  const removeUrl = useCallback((url: string) => {
    const item = byUrl.current.get(url);
    if (item) onRemove(item);
  }, [onRemove]);

  return <PinnedList>
    {!visible.length && <NothingShown found={found} outside={outside} nothing="No media collected yet." />}
    {visible.map(entry => Array.isArray(entry)
      ? <SizesCard key={renditionKey(entry[0])} sizes={entry} newest={NONE_NEW} onRemove={removeUrl} />
      : <SequenceGroupCard key={entry.postUrl} images={entry.media} postUrl={entry.postUrl} newest={NONE_NEW} onRemove={removeUrl} />)}
  </PinnedList>;
}
