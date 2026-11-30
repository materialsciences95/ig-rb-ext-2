import React, { useRef } from 'react';
import { useUiState } from '../lib/uiState';
import { TextButton } from './Button';
import { nearestShowing, type Chips } from '../lib/library/filter';
import { SIZE_FILTERS } from '../lib/GalleryEngine';

/** What the filters hide of an empty list: how many the nearest chips that show some would show, and the click that sets them. */
export interface Outside { count: number; title: string; open: () => void }

/**
 * For a list the filters empty while `items` holds some: the nearest chips that show some
 * (`nearestShowing`), as a way out. `bySize`: the list has the size filter (the gallery's).
 */
export function useOutsideFilter<T>(items: T[], shown: number, shows: (item: T, chips: Chips) => boolean, bySize = false): Outside | undefined {
  const [minSize, setMinSize] = useUiState('galleryMinSize');
  const [videosOnly, setVideosOnly] = useUiState('videosOnly');
  const [thisPageOnly, setThisPageOnly] = useUiState('thisPageOnly');
  if (shown || !items.length) return undefined;
  const nearest = nearestShowing(items, { minSize, videosOnly, thisPageOnly }, shows, bySize ? SIZE_FILTERS.map(size => size.minSize) : undefined);
  if (!nearest) return undefined;
  const { chips, count } = nearest;
  const changes = [
    chips.minSize !== minSize && `size ${SIZE_FILTERS.find(size => size.minSize === chips.minSize)?.label}`,
    chips.videosOnly !== videosOnly && 'videos off',
    chips.thisPageOnly !== thisPageOnly && 'this page off',
  ].filter(Boolean);
  return {
    count,
    title: `Show them: ${changes.join(', ')}`,
    open: () => {
      if (chips.minSize !== minSize) setMinSize(chips.minSize);
      if (chips.videosOnly !== videosOnly) setVideosOnly(chips.videosOnly);
      if (chips.thisPageOnly !== thisPageOnly) setThisPageOnly(chips.thisPageOnly);
    },
  };
}

/**
 * What an empty detected list says: `nothing` while nothing was found, else that the filters
 * hide all `found`, naming the search (a stored setting: it comes back in every tab and after
 * a restart, so a list it empties must say so) with a way out of it. When the chips hide them
 * (`outside`), it says how many the nearest chips that show some would show, and a click sets those.
 */
export function NothingShown({ found, nothing, outside }: { found: number; nothing: string; outside?: Outside }) {
  const [text, setText] = useUiState('listFilter');
  const search = text.trim();
  return <p style={{ padding: 12, fontSize: 12 }}>
    {!found ? nothing : outside ? <>None of the {found} found pass the filters. <TextButton onClick={outside.open} title={outside.title}>{outside.count} detected outside filter</TextButton></>
      : search ? <>None of the {found} found match “{search}”. <TextButton onClick={() => setText('')} title="Empty the filter field">clear filter</TextButton></>
      : `None of the ${found} found are shown: the filters above hide them.`}
  </p>;
}

/** Toggle for the Videos Only filter shared by both panels. */
export const VideosOnlyChip: React.FC = () => {
  const [videosOnly, setVideosOnly] = useUiState('videosOnly');
  return <TextButton onClick={() => setVideosOnly(!videosOnly)} title="Show only videos" pressed={videosOnly}>videos</TextButton>;
};

/** Toggle for showing only what was found on the page this tab shows, shared by both panels and every tab. */
export const ThisPageChip: React.FC = () => {
  const [thisPageOnly, setThisPageOnly] = useUiState('thisPageOnly');
  return <TextButton onClick={() => setThisPageOnly(!thisPageOnly)} pressed={thisPageOnly}
    title="Show only media found on the page this tab shows (the detected list holds every tab's)">this page</TextButton>;
};

/**
 * The text filter of both panels and every list (detected, saved, imported, re-dl, archived):
 * one setting for every tab. × (or Escape) empties it, and empty it filters nothing.
 */
export const TextFilter: React.FC = () => {
  const [text, setText] = useUiState('listFilter');
  const input = useRef<HTMLInputElement>(null);
  const clear = () => {
    setText('');
    input.current?.focus();
  };
  return <span style={{ flex: '1 1 60px', minWidth: 50, display: 'flex', alignItems: 'center' }}>
    <input ref={input} className="field" type="text" value={text} onChange={event => setText(event.target.value)}
      onKeyDown={event => { if (event.key === 'Escape' && text) { event.preventDefault(); clear(); } }}
      placeholder="filter" aria-label="Filter every list" title="Every list, saved ones too, shows only what its address, link or title contains"
      style={{ flex: 1, minWidth: 0, fontSize: '12px' }} />
    {text && <button className="control" onClick={clear} title="Clear the filter" aria-label="Clear the filter" style={{ flexShrink: 0 }}>×</button>}
  </span>;
};
