import { useState } from 'react';
import { useLibrary } from '../context/LibraryContext';
import { useTheme } from '../context/ThemeContext';
import { pageKey, youTubeId } from '../lib/youtube';
import { isPageVideo } from '../lib/pageVideo';
import { PinnedList } from './PinnedList';
import { SequenceGroupCard } from './SequenceGroupCard';
import { SizesCard } from './SizesCard';
import { NothingShown, type Outside } from './FilterChips';
import { groupSequences } from '../lib/sequenceGroups';
import { groupSizes } from '../lib/imageSizes';
import { pairUp } from '../lib/library/pairs';
import { useUiState } from '../lib/uiState';
import type { LibraryItem } from '../lib/library/model';

interface Props {
  urls: string[];
  /** The page the tab shows, as `pageKey` has it. */
  page: string;
  /** How many the list holds before the panel's filters: what an empty list is out of. */
  found: number;
  /** The way out of filters that hide everything found (`useOutsideFilter`). */
  outside?: Outside;
  thumbnailSize?: 'normal' | 'expanded';
  onRemove: (url: string) => void;
  newest: Set<string>;
  /** Collapse numbered bursts (frame_001, frame_002, ...) into one entry */
  groupNumbered: boolean;
}
export function GalleryMediaPreview({ urls, page, found, outside, thumbnailSize, onRemove, newest, groupNumbered }: Props) {
  const { state } = useLibrary();
  // In the order given (GalleryContext: this page's last, as the newest).
  // A thumbnail and the full picture on its page are paired over all that was found, shown or not (pairs.ts).
  const detected = new Map(pairUp(state.detected.filter(item => item.source === 'gallery')).map(item => [item.mediaUrl, item]));
  const items = urls.map(url => detected.get(url)).filter((item): item is LibraryItem => !!item);
  const [newestFirst] = useUiState('listNewestFirst');
  // Each image once, as its largest size (the others under it); a numbered burst of images as one entry.
  const images = groupSizes(items);
  const sizesOf = new Map(images.map(sizes => [sizes[0], sizes]));
  const largest = images.map(sizes => sizes[0]);
  const entries = groupNumbered ? groupSequences(largest) : largest;
  const expanded = thumbnailSize === 'expanded';
  // On a video's page the list is about that video: the thumbnails it shows of other pages (YouTube's
  // side list and what plays next, a site's related videos) wait behind one row, until asked for.
  // The page's own pictures, which link nowhere else, stay.
  const { colors } = useTheme();
  const [othersOpen, setOthersOpen] = useState(false);
  const single = (entry: typeof entries[number]) => Array.isArray(entry) ? undefined : entry;
  const pageVideo = entries.find(entry => !!single(entry) && isPageVideo(single(entry)!, page));
  const linksElsewhere = (item?: LibraryItem) => !!item?.linkUrl && pageKey(item.linkUrl) !== page;
  const others = pageVideo ? entries.filter(entry => entry !== pageVideo && linksElsewhere(single(entry))) : [];
  const shown = othersOpen ? entries : entries.filter(entry => !others.includes(entry));
  const onYouTube = !!youTubeId(page);
  const othersRow = others.length > 0 && <button key="other-videos" className="control" onClick={() => setOthersOpen(!othersOpen)} aria-expanded={othersOpen}
    title={onYouTube ? 'The videos YouTube suggests beside this one: its side list, and what plays next'
      : 'Thumbnails on this page that lead to other pages (related videos, other articles); the page\'s own pictures stay in the list'}
    style={{ display: 'block', width: '100%', textAlign: 'left', padding: '6px 10px', color: colors.textMuted, fontSize: 11 }}>
    {othersOpen ? '▾' : '▸'} {others.length} {onYouTube ? `other video${others.length === 1 ? '' : 's'}` : `thumbnail${others.length === 1 ? '' : 's'} of other pages`} on this page · {othersOpen ? 'hide' : 'show'}
  </button>;
  const cards = shown.flatMap(entry => [entry === pageVideo && othersRow, Array.isArray(entry)
    ? <SequenceGroupCard key={entry[0].sizeGroup ?? entry[0].mediaUrl} images={entry.map(item => sizesOf.get(item)!)} expanded={expanded} newest={newest} onRemove={onRemove} />
    // Keyed by its image, not its largest size, which can change once its sizes are measured.
    : <SizesCard key={entry.sizeGroup ?? entry.mediaUrl} sizes={sizesOf.get(entry)!} expanded={expanded} newest={newest} onRemove={onRemove} />]);

  return <PinnedList>
    {!items.length && <NothingShown found={found} outside={outside} nothing="No media found. Scan a page to collect items." />}
    {newestFirst ? cards.reverse() : cards}
  </PinnedList>;
}
