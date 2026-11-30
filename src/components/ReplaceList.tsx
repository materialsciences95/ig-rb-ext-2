import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLibrary } from '../context/LibraryContext';
import { useTheme } from '../context/ThemeContext';
import { freshMatches } from '../lib/library/model';
import type { FreshMatch, LibraryItem } from '../lib/library/model';
import { exportUrls } from '../lib/library/export';
import { useUiState } from '../lib/uiState';
import { usePanelPageUrl } from '../lib/panelWindow';
import { pageKey, samePage } from '../lib/youtube';
import { askYtDlp, directUrlFields } from '../lib/ytDlp';
import { cdnVideoHint, postUrlFromCdn } from '../lib/cdnLookup';
import { isOfPage } from '../lib/library/filter';
import { SCROLL_FILL } from './Layout';

/**
 * A saved item up for replacement, with the URL of it that contains a keyword; or,
 * without `url`, one whose URL was replaced since it was last exported.
 */
export interface ReplaceRow {
  item: LibraryItem;
  url?: string;
}

/** The page the item's own address names, when it does: the last resort for the page to open, when the item has no other. */
const pageInUrl = (item: LibraryItem) => postUrlFromCdn(item.mediaUrl);

const ellipsis: React.CSSProperties = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };

// The pages opened from the list that are kept to be scanned once (`replaceToScan`).
const TO_SCAN_KEPT = 50;

/** Direct URLs come from yt-dlp on the page the item links to; anything else from the page it was found on. */
const isViaYtDlp = (item: LibraryItem) => !!item.linkUrl && !!item.directUrls?.length;

/**
 * An address with its file name always in view, without its scheme: the query gives way first,
 * then the host and folders (cut at their end). The name is what tells the rows of one site apart.
 */
function CutUrl({ url, color }: { url: string; color: string }) {
  const [path, ...rest] = url.split(/(?=[?#])/);
  const at = path.lastIndexOf('/') + 1;
  return <div style={{ display: 'flex', color, minWidth: 0 }}>
    <span style={{ ...ellipsis, flex: '0 1 auto', minWidth: '4ch' }}>{path.slice(0, at).replace(/^https?:\/\//i, '')}</span>
    <span style={{ ...ellipsis, flex: '0 0 auto', maxWidth: '70%' }}>{path.slice(at)}</span>
    <span style={{ ...ellipsis, flex: '0 1000 auto' }}>{rest.join('')}</span>
  </div>;
}

/**
 * Saved URLs that expire, and the way to replace them: the saved list's re-dl tab,
 * which is one for every tab, so it is at hand on the page just opened. The keywords
 * the user writes here name them (a CDN's host, a signature parameter): every item
 * that came from a file and has a URL containing one is listed. Clicking an item opens
 * the page it came from, which is scanned once when it shows, so its media is detected
 * again; the items of the page the panel is on come first, under a heading, then those
 * ready on other pages. **replace**, or **replace n ready** for all that are, replaces the
 * URL: the item goes to the saved tab, and stays listed here, last, with its new URL to
 * open, until it is exported. Each row says where it stands (ready, scan this page, not on
 * this page, n candidates, open its page, no page known).
 */
export function ReplaceList({ rows }: { rows: ReplaceRow[] }) {
  const { state, dispatch } = useLibrary();
  const { colors } = useTheme();
  const [keywords, setKeywords] = useUiState('replaceKeywords');
  const [opened, setOpened] = useUiState('replaceOpened');
  const [, setToScan] = useUiState('replaceToScan');
  const matchOf = useMemo(() => freshMatches(state.detected), [state.detected]);
  const here = pageKey(usePanelPageUrl());
  // Something was detected on the page the panel is on: it was scanned.
  const scannedHere = useMemo(() => state.detected.some(found => samePage(found.postUrl, here)), [state.detected, here]);
  const onThisPage = (item: LibraryItem) => isOfPage(item, here);
  const isReady = ({ item, url }: ReplaceRow) => !!url && (isViaYtDlp(item) || !!matchOf(item).copy);
  // This page's first; in each part those ready, then those still to find, then those replaced.
  const rank = (row: ReplaceRow) => (onThisPage(row.item) ? 0 : 3) + (!row.url ? 2 : isReady(row) ? 0 : 1);
  const shown = [...rows].sort((a, b) => rank(a) - rank(b));
  const toReplace = rows.filter(row => row.url);
  // What one click can replace: a copy a page showed. yt-dlp's are asked for one at a time.
  const ready = toReplace.filter(row => !isViaYtDlp(row.item) && matchOf(row.item).copy);
  const openedIds = new Set(opened);
  const openedCount = toReplace.filter(row => openedIds.has(row.item.id!)).length;
  const replaced = rows.length - toReplace.length;
  // Kept only for items still listed, so the list of ids doesn't grow. Its page is scanned once when it shows (GalleryAgent).
  const markOpened = (id: string, page: string) => {
    setOpened(previous => [...previous.filter(other => other !== id && rows.some(row => row.item.id === other)), id]);
    setToScan(previous => [...previous.filter(other => other !== pageKey(page)), pageKey(page)].slice(-TO_SCAN_KEPT));
  };
  const [all, setAll] = useState<{ running?: boolean; failed?: number }>({});
  const replaceAll = async () => {
    setAll({ running: true });
    let failed = 0;
    for (const { item } of ready) if (!await dispatch({ type: 'refresh', id: item.id! })) failed++;
    setAll({ failed });
  };
  // On a page of its items (opened from here), the list shows them, at its top.
  const listRef = useRef<HTMLDivElement>(null);
  const hereCount = shown.filter(row => onThisPage(row.item)).length;
  useLayoutEffect(() => {
    if (hereCount && listRef.current) listRef.current.scrollTop = 0;
  }, [here, hereCount > 0]);
  const heading = (text: string) => <div style={{ color: colors.textMuted, padding: '2px 2px 0' }}>{text}</div>;

  return <div style={{ flex: '1 1 0', minHeight: 0, display: 'flex', flexDirection: 'column', fontSize: 11 }}>
    <div style={{ padding: '8px 12px 0', display: 'flex', flexDirection: 'column', gap: 6, flexShrink: 0 }}>
      <textarea className="field field--area" value={keywords} onChange={event => setKeywords(event.target.value)} rows={2} aria-label="Keywords of URLs that expire"
        placeholder="Keywords of URLs that expire, one per line or separated by commas (e.g. cdninstagram, expires=); [n] stands for any number (pic-s[n])"
        style={{ width: '100%', fontSize: 11, resize: 'vertical' }} />
      {rows.length ? <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', color: colors.textMuted }}>
        <span>{toReplace.length} to replace · <span style={ready.length ? { color: colors.successColor } : undefined}>{ready.length} ready</span> · {openedCount} opened</span>
        {!!ready.length && <button className="control" onClick={() => void replaceAll()} disabled={all.running}
          title="Replace every URL that a page showed again, each with the one found for it" style={{ color: colors.successColor }}>
          {all.running ? '…' : `replace ${ready.length} ready`}
        </button>}
        {!!all.failed && <span role="alert" style={{ color: colors.dangerColor }}>{all.failed} could not be replaced</span>}
        {!!replaced && <span style={{ color: colors.successColor }}>✓ {replaced} replaced: export the saved list to get them</span>}
      </div> : <div style={{ color: colors.textMuted }}>
        {keywords.trim() ? 'No imported URL contains one of these keywords.' : 'Imported URLs that contain a keyword are listed here.'}
      </div>}
    </div>
    <div ref={listRef} style={{ ...SCROLL_FILL, padding: '6px 12px 8px', display: 'flex', flexDirection: 'column', gap: 4 }}>
      {shown.map((row, at) => <React.Fragment key={row.item.id}>
        {!!hereCount && at === 0 && heading(`this page · ${hereCount}`)}
        {!!hereCount && at === hereCount && heading('other pages')}
        <ReplaceItem item={row.item} url={row.url} match={matchOf(row.item)} here={onThisPage(row.item)} scannedHere={scannedHere}
          opened={openedIds.has(row.item.id!)} onOpen={page => markOpened(row.item.id!, page)} />
      </React.Fragment>)}
    </div>
  </div>;
}

interface ItemProps extends ReplaceRow {
  /** What a page showed again of it. */
  match: FreshMatch;
  /** Of the page the panel is on, and whether that page was scanned. */
  here: boolean;
  scannedHere: boolean;
  /** One of its pages was opened from the list (`onOpen`, with the page). */
  opened: boolean;
  onOpen: (page: string) => void;
}

/**
 * One URL to replace: its page to open, where it stands, and **replace** to take the URL
 * the page shows now. Replaced (no `url`), its new URLs, to open.
 */
function ReplaceItem({ item, url, match, here, scannedHere, opened, onOpen }: ItemProps) {
  const { dispatch } = useLibrary();
  const { colors } = useTheme();
  const [running, setRunning] = useState(false);
  const [failure, setFailure] = useState('');
  const fresh = match.copy;
  const viaYtDlp = isViaYtDlp(item);
  const foundOn = item.postUrl !== item.mediaUrl ? item.postUrl : undefined;
  const page = viaYtDlp ? item.linkUrl : foundOn ?? item.linkUrl ?? pageInUrl(item);
  // The other page that can show the media again, when the item has two.
  const otherPage = [foundOn, item.linkUrl, pageInUrl(item)].find(other => other && other !== page);
  const ready = viaYtDlp || !!fresh;

  const replace = async () => {
    setRunning(true);
    const reply = viaYtDlp ? await askYtDlp(item) : {};
    const fields = viaYtDlp ? directUrlFields(item, reply) : fresh;
    const replaced = !!fields && await dispatch({ type: 'refresh', id: item.id!, ...(viaYtDlp ? { fields } : {}) });
    // Replaced, the row shows the new URLs.
    setRunning(false);
    setFailure(replaced ? '' : reply.error || 'Could not replace the URL');
  };

  // Where the row stands, in a word or two, and in full for the pointer.
  const guessed = !!fresh?.shownUrls?.length && !fresh.shownUrls.includes(fresh.mediaUrl);
  const [stand, hint] = viaYtDlp ? ['yt-dlp', 'Run yt-dlp on its page again and keep the URLs it finds now']
    : fresh ? ['ready', `${guessed ? 'Replace with the full-size address worked out from what its page shows now (the page shows several, none clearly this one)'
      : 'Replace with the URL its page shows now'}:\n${fresh.mediaUrl}`]
    : match.candidates > 1 ? [`${match.candidates} candidates`, `Its page shows ${match.candidates} files of this name: taking one could swap in another picture`]
    : here && scannedHere ? ['not on this page', 'This page was scanned and shows no file of this name: the site may have renamed it, or it shows after scrolling (scan again)']
    : here ? ['scan this page', 'Not detected again yet: scan this page']
    : page ? [opened ? 'opened' : 'open its page', 'Not detected again yet: open its page (↗), which is scanned when it shows']
    : ['no page known', `No page is known for it, and it was not detected again${cdnVideoHint(item.mediaUrl) ? `\n${cdnVideoHint(item.mediaUrl)}` : ''}`];

  const newUrls = url ? [] : exportUrls(item);
  const shownUrl = url ?? newUrls[0];
  const title = <div data-title style={{ ...ellipsis, color: colors.textPrimary }}>{item.title || shownUrl.split(/[?#]/)[0].split('/').pop() || shownUrl}</div>;
  // A page opened from here, also with the middle button, marks the item opened.
  const opening = (href: string) => ({ onClick: () => onOpen(href), onAuxClick: () => onOpen(href) });
  const toPage = (children: React.ReactNode) => page
    ? <a href={page} target="_blank" rel="noopener noreferrer" title={`Open the page it came from:\n${page}`} {...opening(page)}
      style={{ display: 'block', textDecoration: 'none' }}>{children}</a>
    : children;
  const pageLink = (href: string) => {
    const links = href === item.linkUrl;
    const label = links ? 'Open the page it links to' : 'Open the page it came from';
    return <a key={href} href={href} target="_blank" rel="noopener noreferrer" title={`${label}:\n${href}`} aria-label={label} {...opening(href)}
      style={{ flexShrink: 0, color: colors.textPrimary, textDecoration: 'none' }}>{links ? 'link' : 'page'} ↗</a>;
  };
  // Marked, its echo needs room on the right, inside the list's scroll box.
  return <div className={here ? 'card card--new' : 'card'} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 6px', margin: here ? '2px 6px 2px 2px' : '2px' }}>
    <div style={{ flex: 1, minWidth: 0 }}>
      {url
        ? toPage(<>{title}<div title={url}><CutUrl url={url} color={colors.textMuted} /></div></>)
        : <>{toPage(title)}{newUrls.map(newUrl => <a key={newUrl} href={newUrl} target="_blank" rel="noopener noreferrer"
          title={`Open the new URL in a new tab:\n${newUrl}`} aria-label={`✓ ${newUrl}`}
          style={{ display: 'flex', gap: 4, color: colors.successColor, textDecoration: 'none' }}>✓<CutUrl url={newUrl} color={colors.successColor} /></a>)}</>}
      {failure && <div role="alert" style={{ color: colors.dangerColor, overflowWrap: 'anywhere' }}>{failure}</div>}
    </div>
    {url && <span data-stand title={hint} style={{ flexShrink: 0, color: ready && !failure ? colors.successColor : colors.textMuted }}>{stand}</span>}
    {page && pageLink(page)}
    {otherPage && pageLink(otherPage)}
    {url
      ? <button className="control" onClick={() => void replace()} disabled={running || !ready} title={failure || hint} aria-label="Replace URL"
        style={{ flexShrink: 0, color: failure ? colors.dangerColor : ready ? colors.successColor : undefined }}>
        {running ? '…' : 'replace'}
      </button>
      : <span title="Replaced: the next export of the saved list carries the new URL" style={{ flexShrink: 0, color: colors.successColor }}>replaced</span>}
  </div>;
}
