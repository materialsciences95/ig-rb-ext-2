import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useUiState } from '../lib/uiState';
import { scaled } from '../lib/panelScale';
import type { SavedTab } from '../lib/uiState';
import { useLibrary } from '../context/LibraryContext';
import { useTheme } from '../context/ThemeContext';
import { datedName, downloadItems, downloadText, expiredUrl, exportContent, importContent, parseKeywords } from '../lib/library/export';
import { dayGroups, groupedJson, latestDay, ofPage, pageGroups } from '../lib/library/urlGroups';
import { ARCHIVE_AT, ARCHIVE_CHOICES, applyAction, archiveAtOf } from '../lib/library/model';
import { archivePage, archivedItems, backupItems, backupQueue, backups as listBackups } from '../lib/library/archive';
import { queuedWith } from '../lib/linkQueue';
import type { BackupInfo } from '../lib/library/archive';
import { archiveItemsOf } from '../lib/library/archive';
import { useMarksUntilClickAway } from '../lib/savedFocus';
import { ARCHIVED_ID } from '../lib/library/model';
import type { LibraryItem, LibraryState } from '../lib/library/model';
import { MediaCard } from './MediaCard';
import { Dropdown } from './Dropdown';
import type { DropdownItem } from './Dropdown';
import { ReplaceList } from './ReplaceList';
import { matchesText } from '../lib/library/filter';
import type { ReplaceRow } from './ReplaceList';
import { Flyout, FlyoutToggle } from './Flyout';
import { TextButton } from './Button';
import { offerUndo } from './Undo';
import { SCROLL_FILL } from './Layout';
import { copyText, usePanelPageUrl } from '../lib/panelWindow';
import { YT_DLP_FIND_LABEL, usePageActions } from '../context/PageActionsContext';

/** Everything saved: the saved list and what is archived of it (archived items are saved as far as pages go). */
const savedTotal = (state: LibraryState) => state.saved.length + (state.archived ?? 0);

/**
 * The chip that opens the saved list, with how many are saved in all; marked when the library
 * can't sync; points to the list while open. Closed, it counts the saved items this page just
 * showed (lib/savedFocus.ts), which the list opens on. Its own color with No background (mountPanel.tsx).
 */
export function SavedToggle() {
  const { state, ready, error } = useLibrary();
  const [open, setOpen] = useUiState('savedOpen');
  const [focus] = useUiState('savedFocus');
  const shown = !open && focus.length ? focus.length : 0;
  return <span data-saved-toggle style={{ display: 'contents' }}>
    <FlyoutToggle open={open} onToggle={() => setOpen(!open)} alert={!!error} pointsToFlyout
      title={error ?? `Saved media, shared across tabs (archived items counted). Use + Save on any detected item.${shown ? ` This page showed ${shown} of them: open to see.` : ''}`}>
      saved {ready ? savedTotal(state) : '…'}{shown ? ` · ${shown} here` : ''}
    </FlyoutToggle>
  </span>;
}

/** The saved list, in a flyout beside the panel while open. */
export function SavedFlyout() {
  const [open] = useUiState('savedOpen');
  return open ? <OpenSavedFlyout /> : null;
}

type ExportRun = (items: LibraryItem[]) => void | Promise<void>;
/** The ways out of the saved list: the menu's for the tab shown, the choice bar's for the checked items. */
const EXPORTS: { label: string; title: string; run: ExportRun }[] = [
  { label: 'Copy (JSON)', title: 'Copy every field, as JSON', run: items => copyText(exportContent(items, 'json')) },
  { label: 'URLs (.txt)', title: 'Download the URLs, one per line', run: items => downloadItems(items, 'text') },
  { label: 'Details (.json)', title: 'Download every field, as JSON', run: items => downloadItems(items, 'json') },
  { label: 'Bookmarks (.html)', title: 'Download as browser bookmarks', run: items => downloadItems(items, 'bookmarks') },
];

/**
 * The menu's **Groups by day and page**: the saved tab's items, with every field, as JSON grouped by the
 * day saved and the page found on; each a row of **save** (.json) and **copy**. Today's rows name the
 * latest day saved on, by its date once it isn't today. Every day and every page take the archived
 * items too, as the tab's exports do.
 */
function groupsMenu(saved: LibraryItem[], pageUrl: string, exporting: (run: ExportRun, items?: LibraryItem[], withArchive?: 'saved') => () => Promise<void>): DropdownItem[] {
  const latest = latestDay(saved);
  const day = latest && (latest.today ? 'Today' : latest.day.day);
  const here = latest ? ofPage(latest.day.items, pageUrl) : [];
  const row = (scope: string, file: string, json: (items: LibraryItem[]) => string, items: LibraryItem[], withArchive?: 'saved'): DropdownItem => ({ choices: [
    { label: `${scope} (.json)`, name: `Save ${scope} (.json)`, onClick: exporting(all => downloadText(json(all), datedName(file, 'json'), 'application/json'), items, withArchive) },
    { label: 'copy', name: `Copy ${scope} (JSON)`, onClick: exporting(all => copyText(json(all)), items, withArchive) },
  ] });
  return [
    { heading: 'Groups by day and page', note: 'Every field, as JSON: save or copy' },
    ...latest ? [
      ...here.length ? [row(`${day}, this page (${here.length})`, 'saved-day-this-page', items => groupedJson(`${day}, this page`, { pages: pageGroups(items) }), here)] : [],
      row(`${day}, all pages (${latest.day.items.length})`, 'saved-day', items => groupedJson(`${day}, all pages`, { pages: pageGroups(items) }), latest.day.items),
      row('Every day', 'saved-by-day', items => groupedJson('Every day', { days: dayGroups(items) }), saved, 'saved'),
    ] : [],
    row('Every page', 'saved-by-page', items => groupedJson('Every page', { pages: pageGroups(items) }), saved, 'saved'),
  ];
}

const TABS: { name: SavedTab; label: string; title: string }[] = [
  { name: 'saved', label: 'saved', title: 'Saved from pages, and items from files found again since (saved from a page, or replaced in re-dl): newest first' },
  { name: 'imported', label: 'imported', title: 'From files, not found again since, and named by a re-dl keyword (the others go to the archive as they are imported): their URLs may have expired' },
  { name: 'redl', label: 're-dl', title: 'Imported URLs that contain one of your keywords: these expire, and can be replaced once their page shows them again' },
  { name: 'archived', label: 'archived', title: 'Items from files, and the oldest saved items once the list grew large, kept apart so pages stay fast: still exported with their tab, and saved as far as pages go; those pages showed lately are pulled up on top; pull one out to bring it back' },
];

/**
 * A saved tab's items as the list shows them: those the search field matches (filter.ts), newest
 * first as saved. The panel's chips (this page, videos) are the main list's alone.
 */
function useListed(items: LibraryItem[], text: string) {
  return useMemo(() => items.filter(item => matchesText(item, text)), [items, text]);
}

/** "n of m shown" over a list the filters narrow. */
function FilteredNote({ shown, of }: { shown: number; of: number }) {
  const { colors } = useTheme();
  return shown < of ? <p style={{ color: colors.textMuted, fontSize: 11, padding: '6px 12px 0', margin: 0, flexShrink: 0 }}
    title="The panel's search field narrows every list">{shown} of {of} shown: filtered</p> : null;
}

/**
 * The saved list with everything done to it, in three tabs: what was saved from
 * pages (and replaced), what was imported from files, and the URLs to replace
 * (re-dl). Its menu exports (the list shown, the items checked in it, or
 * everything), imports, clears, and unblocks the items removed with × that scans skip.
 */
function OpenSavedFlyout() {
  const { state, ready, error, dispatch } = useLibrary();
  const { colors } = useTheme();
  const [, setOpen] = useUiState('savedOpen');
  const [tab, setTab] = useUiState('savedTab');
  const [keywords] = useUiState('replaceKeywords');
  const [, setQueue] = useUiState('linkQueue');
  const [, setQueueAt] = useUiState('linkQueueAt');
  const [notice, setNotice] = useState('');
  const { actions, busy } = usePageActions();
  // Absent in the extension's window on a tab it isn't on for.
  const findMedia = actions.find(action => action.label === YT_DLP_FIND_LABEL);
  const fileInput = useRef<HTMLInputElement>(null);
  // What the last import put in the archive (an Archive X file, say): on top of the archived tab until dismissed.
  const [justImported, setJustImported] = useState<JustImported | null>(null);
  // The list of what × removed, in place of the tabs' lists while open.
  const [blockedOpen, setBlockedOpen] = useState(false);
  // Ids of the items checked for export; null while not choosing.
  const [chosen, setChosen] = useState<Set<string> | null>(null);
  // An item is imported until it is found again (saved from a page, or its URL replaced).
  const lists = useMemo(() => ({
    saved: state.saved.filter(item => !item.imported),
    imported: state.saved.filter(item => item.imported),
  }), [state.saved]);
  // The list the menu exports: re-dl's replaced items are in the saved one.
  const listed = tab === 'imported' ? 'imported' : 'saved';
  const shown = lists[listed];
  const [text] = useUiState('listFilter');
  const visible = useListed(shown, text);
  const selectTab = (next: SavedTab) => {
    setTab(next);
    setChosen(null);
  };
  // In the saved list's order: items from files whose URL contains one of the user's keywords,
  // up for replacement, and items whose URL was replaced since they were last exported.
  const replaceRows = useMemo(() => {
    const words = parseKeywords(keywords);
    return state.saved.flatMap((item): ReplaceRow[] => {
      const url = expiredUrl(item, words);
      return url ? [{ item, url }] : item.replaced ? [{ item }] : [];
    });
  }, [state.saved, keywords]);
  const archived = state.archived ?? 0;
  const [archiveAt, setArchiveAt] = useUiState('archiveAt');
  const replaceShown = useMemo(() => replaceRows.filter(row => matchesText(row.item, text)), [replaceRows, text]);
  const counts = { saved: lists.saved.length, imported: lists.imported.length, redl: replaceRows.filter(row => row.url).length, archived };
  // Copies of the saved list taken before a new version of the extension first wrote it.
  const [backups, setBackups] = useState<BackupInfo[]>([]);
  useEffect(() => { listBackups().then(setBackups, () => setBackups([])); }, []);
  const replaced = useMemo(() => state.saved.filter(item => item.replaced).length, [state.saved]);

  // Every file picked goes into the saved list in one request, which keeps one item
  // for media that several files, or the list itself, already hold. They go to the archive
  // (the worker does it), but those a re-dl keyword names, which re-dl then shows.
  const importFiles = async (files: File[]) => {
    const items: LibraryItem[] = [];
    const failed: string[] = [];
    for (const file of files) {
      try { items.push(...importContent(await file.text(), file.name)); }
      catch { failed.push(file.name); }
    }
    const held = new Set(state.saved.map(item => item.id));
    const added = applyAction(state, { type: 'import', items }).saved.filter(item => !held.has(item.id));
    // Of the new ones, those a re-dl keyword names stay for re-dl; the others go to the archive.
    const forReplacing = added.filter(item => expiredUrl(item, parseKeywords(keywords))).length;
    const imported = items.length && await dispatch({ type: 'import', items });
    if (imported) selectTab(forReplacing ? 'redl' : 'archived');
    // Those that went to the archive are listed on top of it, to be pulled out to the saved list (with their pictures).
    const archivedNow = added.filter(item => !expiredUrl(item, parseKeywords(keywords)));
    setJustImported(imported && archivedNow.length ? { files: files.filter(file => !failed.includes(file.name)).map(file => file.name), ids: archivedNow.map(item => item.id!) } : null);
    setNotice([
      imported ? `Imported ${added.length} new item(s) from ${files.length - failed.length} file(s)${added.length > forReplacing ? `: ${added.length - forReplacing} to the archive` : ''}${forReplacing ? `${added.length > forReplacing ? ',' : ':'} ${forReplacing} in re-dl (a keyword names them)` : ''}.` : items.length ? '' : 'No media found to import.',
      imported && items.length > added.length ? `Already saved or listed more than once: ${items.length - added.length}.` : '',
      failed.length ? `Could not read ${failed.join(', ')}.` : '',
    ].filter(Boolean).join(' '));
  };
  /**
   * An export carries every URL of its items replaced so far, once it went out; without `items`,
   * it is all of them. `withArchive`: the archived items too (first: they are the oldest), those
   * of the tab exported (`saved`: saved from pages; `imported`: from files) or all of them.
   */
  const exporting = (run: ExportRun, items?: LibraryItem[], withArchive?: 'saved' | 'imported' | 'all') => async () => {
    let all = items ?? state.saved;
    try {
      const ofTab = (item: LibraryItem) => withArchive === 'all' || !!item.imported === (withArchive === 'imported');
      if (withArchive && archived) all = [...(await archivedItems()).filter(ofTab), ...all];
    } catch { return setNotice('Could not read the archived items. Try again.'); }
    try { await run(all); }
    catch { return setNotice('Could not copy the saved media. Click the page and try again.'); }
    void dispatch({ type: 'exported', ...(items ? { ids: items.map(item => item.id!) } : {}) });
  };
  const pageUrl = usePanelPageUrl();
  const groups = groupsMenu(lists.saved, pageUrl, exporting);
  // Saved media cannot be brought back, so clearing it asks first.
  const clearSaved = (count: number, what: string, onlyImported: boolean) => () => {
    if (count && window.confirm(`Remove ${count} ${what}? This cannot be undone.`)) {
      void dispatch({ type: 'clearSaved', imported: onlyImported });
    }
  };

  const menu: DropdownItem[] = [
    { heading: `Export ${listed} (${shown.length}${archived ? `, with its archived items` : ''})${replaced ? `, ${replaced} replaced not yet exported` : ''}` },
    ...EXPORTS.map(({ label, run }) => ({ label, onClick: exporting(run, shown, listed) })),
    { label: 'Choose items to export…', onClick: () => { setTab(listed); setChosen(new Set()); } },
    { label: `Everything, saved${archived ? ', archived' : ''} and imported (.json)`, onClick: exporting(items => downloadItems(items, 'json'), undefined, 'all') },
    ...listed === 'saved' ? groups : [],
    { heading: 'Import' },
    { label: 'From files (.json, .html, .txt)…', onClick: () => fileInput.current?.click() },
    { heading: 'Clear' },
    // What was found again (saved from a page, its URL replaced) is no longer imported, and stays.
    { label: `Imported items (${lists.imported.length})`, onClick: clearSaved(lists.imported.length, 'imported item(s)', true) },
    { label: `Everything (${savedTotal(state)})`, onClick: clearSaved(savedTotal(state), 'saved, archived and imported item(s)', false) },
    // Items removed with × are skipped by future scans until unblocked: one by one, or all, in their list.
    ...state.blocked?.length ? [{ label: `Removed with × (${state.blocked.length}): unblock…`, onClick: () => setBlockedOpen(true) }] : [],
    // Taken before each new version of the extension first wrote the saved list: import one to bring it back.
    ...backups.length ? [{ heading: 'Backups (import one to bring it back)' }, ...[...backups].reverse().map(backup => [{
      label: `Before ${backup.before}: ${backup.count} item(s), ${new Date(backup.at).toLocaleDateString()} (.json)`,
      onClick: () => void backupItems(backup.index).then(items => downloadItems(items, 'json', `saved-media-before-${backup.before}`),
        () => setNotice('Could not read that backup.')),
    }, ...backup.queue ? [{
      // Its queue of links, put back: its links first, those queued since after them, each once.
      label: `Before ${backup.before}: its queue, ${backup.queue} link(s) (put back)`,
      onClick: () => void backupQueue(backup.index).then(({ queue, at }) => {
        setQueue(current => queuedWith(queue, current).queue);
        setQueueAt(current => current || at);
        setNotice(`Put back the queue from before ${backup.before}: ${queue.length} link(s).`);
      }, () => setNotice('Could not read that backup.')),
    }] : []]).flat()] : [],
  ];

  // The button's number, and how much of it is archived: the tabs below are its parts.
  return <Flyout title={`Saved (${ready ? `${savedTotal(state)}${archived ? `, ${archived} archived` : ''}` : '…'})`} onClose={() => setOpen(false)} actions={<>
    {findMedia && <TextButton onClick={findMedia.run} disabled={busy}
      title="Run yt-dlp on this page and keep the media URLs it finds on this page's saved item">yt-dlp this page</TextButton>}
    {ready && <Dropdown label={replaced ? 'exp*' : 'exp'} title="Saved media: export, import, clear" items={menu} footer={
      // Past how many saved items the oldest are archived (kept apart, still exported): lowered, at once.
      <label className="menu__field" style={{ display: 'flex', alignItems: 'baseline', gap: 8, borderTop: `1px solid ${colors.headerBorder}`, marginTop: 4, paddingTop: 4 }}
        title="Past this many saved items, the oldest are archived: kept apart so pages stay fast, still in the saved list's exports">
        <span className="script-text" style={{ color: colors.textMuted }}>Archive past</span>
        <select className="control" aria-label="Archive past" value={archiveAtOf(archiveAt)} onChange={event => setArchiveAt(Number(event.target.value))} style={{ flex: 1 }}>
          {ARCHIVE_CHOICES.map(at => <option key={at} value={at}>{at ? `${at.toLocaleString()} items${at === ARCHIVE_AT ? ' (default)' : ''}` : 'never'}</option>)}
        </select>
      </label>} />}
  </>}>
    <input ref={fileInput} type="file" multiple accept=".json,.html,.htm,.txt,application/json,text/html,text/plain" hidden
      // The picked files are copied first: clearing the input (so the same files can be picked again) empties its own list.
      onChange={event => { void importFiles([...event.target.files ?? []]); event.target.value = ''; }} />
    {error && <div role="alert" style={{ color: colors.dangerColor, fontSize: 12, padding: '8px 12px 0' }}>
      {error} <TextButton onClick={() => void dispatch()} title="Sync the saved list again">retry</TextButton>
    </div>}
    {notice && <p style={{ color: colors.textMuted, fontSize: 11, padding: '6px 12px 0' }} onClick={() => setNotice('')}>{notice}</p>}
    <div role="tablist" aria-label="Saved lists" style={{ display: 'flex', gap: 12, padding: '8px 12px 0', flexShrink: 0 }}>
      {/* The archived tab once there is something archived (or while it is open). */}
      {TABS.filter(({ name }) => name !== 'archived' || archived || tab === 'archived').map(({ name, label, title }) => <button key={name} role="tab" aria-selected={tab === name} title={title}
        className={tab === name ? 'control control--on' : 'control'} onClick={() => selectTab(name)}>
        {label} {counts[name]}
      </button>)}
    </div>
    {blockedOpen && state.blocked?.length ? <BlockedList blocked={state.blocked} onDone={() => setBlockedOpen(false)} /> : tab === 'redl' ? <>
      <FilteredNote shown={replaceShown.length} of={replaceRows.length} />
      <ReplaceList rows={replaceShown} />
    </> : tab === 'archived' ? <ArchivedList total={archived} text={text} justImported={justImported} onDismissImported={() => setJustImported(null)} /> : <>
      {chosen && <ExportChoice items={visible} chosen={chosen} onChoose={setChosen} exporting={exporting} onDone={() => setChosen(null)} />}
      <FilteredNote shown={visible.length} of={shown.length} />
      <SavedList items={visible} empty={shown.length ? 'None match the filters' : tab === 'saved' ? 'Nothing saved yet' : 'Nothing imported here'} chosen={chosen} onChoose={setChosen} />
      {tab === 'imported' && <p style={{ color: colors.textMuted, fontSize: 11, padding: '0 12px 8px', margin: 0, flexShrink: 0 }}>
        Imported items go to the archive; those a re-dl keyword names stay here, to be replaced.</p>}
    </>}
  </Flyout>;
}

/** The files an import read and the ids of what it put in the archive. */
interface JustImported { files: string[]; ids: string[] }
// The worker reads at most this many archived items by id (background.ts archiveReply 'items').
const ARCHIVE_ITEMS_ASKED = 200;

// Archived items are listed a page at a time, as text: no media of theirs is loaded.
const ARCHIVE_PAGE = 50;
const fileName = (url: string) => url.split(/[?#]/)[0].split('/').pop() || url;

/**
 * The archived saved items, newest first, a page at a time. On top, those pages showed lately
 * (`archiveSurfaced`): pulled up, still archived, until pulled out to the saved list or
 * dismissed; those just shown are marked until a click elsewhere. No media of theirs is loaded.
 */
function ArchivedList({ total, text, justImported, onDismissImported }: { total: number; text: string; justImported: JustImported | null; onDismissImported: () => void }) {
  const { dispatch } = useLibrary();
  const { colors } = useTheme();
  const [items, setItems] = useState<LibraryItem[]>([]);
  // How many archived items the search field matches (the worker filters: background.ts archiveReply).
  const [matching, setMatching] = useState(total);
  const [failed, setFailed] = useState(false);
  // A read answered after a newer one started (the filter typed on) is dropped.
  const reads = useRef(0);
  const more = (offset: number) => {
    const read = ++reads.current;
    return archivePage(offset, ARCHIVE_PAGE, text).then(page => {
      if (read !== reads.current) return;
      setFailed(false);
      setMatching(page.total);
      setItems(previous => [...previous.slice(0, offset), ...page.items]);
    }, () => { if (read === reads.current) setFailed(true); });
  };
  // Read again when the archive changes (items archived or pulled out), or the search does.
  useEffect(() => { setItems([]); void more(0); }, [total, text]); // eslint-disable-line react-hooks/exhaustive-deps
  // Pulled up: what pages showed of the archive, in the order they showed it.
  const [surfaced, setSurfaced] = useUiState('archiveSurfaced');
  const surfacedKey = surfaced.join(' ');
  const [pulledUp, setPulledUp] = useState<LibraryItem[]>([]);
  useEffect(() => {
    if (!surfacedKey) return void setPulledUp([]);
    const ids = surfacedKey.split(' ');
    // A read the archive answers late (it changed meanwhile) must not bring back what a newer one left out.
    let current = true;
    archiveItemsOf(ids).then(found => {
      if (!current) return;
      const byId = new Map(found.map(item => [item.id, item]));
      const kept = ids.map(id => byId.get(id)).filter((item): item is LibraryItem => !!item);
      setPulledUp(kept);
      // Pulled out, or removed, meanwhile: no longer pulled up.
      if (kept.length < ids.length) setSurfaced(kept.map(item => item.id!));
    }, () => { if (current) setPulledUp([]); });
    return () => { current = false; };
  }, [surfacedKey, total, setSurfaced]);
  // What the last import put here, as the archive holds it now (pulled out or removed meanwhile: gone from it).
  const [imported, setImported] = useState<LibraryItem[]>([]);
  useEffect(() => {
    if (!justImported) return void setImported([]);
    let current = true;
    archiveItemsOf(justImported.ids.slice(0, ARCHIVE_ITEMS_ASKED)).then(found => { if (current) setImported(found); }, () => { if (current) setImported([]); });
    return () => { current = false; };
  }, [justImported, total]);
  const dismiss = (id: string) => setSurfaced(previous => previous.filter(other => other !== id));
  const pullOut = (ids: string[]) => void dispatch({ type: 'restore', ids });
  // Those a page just showed: marked until a click elsewhere, and the list shown from its top.
  const { focus, notePointerDown } = useMarksUntilClickAway(target => !!target.closest('[data-marked]'));
  const focused = new Set(focus.filter(id => id.startsWith(ARCHIVED_ID)));
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focused.size && listRef.current) listRef.current.scrollTop = 0;
  }, [focus.join(' ')]); // eslint-disable-line react-hooks/exhaustive-deps
  const pulledUrls = new Set([...pulledUp, ...(justImported ? imported : [])].map(item => item.mediaUrl));
  const link = { target: '_blank', rel: 'noopener noreferrer' } as const;
  const row = (item: LibraryItem, pulled: boolean) => {
    const marked = pulled && focused.has(item.id!);
    return <div key={item.id} className={marked ? 'card card--new' : 'card'} data-marked={marked || undefined}
      style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 6px' }}>
      <div style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        <a href={item.mediaUrl} {...link} title={item.mediaUrl} style={{ color: colors.textPrimary, textDecoration: 'none' }}>
          {item.title || (item.username ? `@${item.username}` : fileName(item.mediaUrl))}</a>
      </div>
      {item.imported && <span title="From a file: a re-dl keyword naming its URL brings it back to re-dl; pulled out, it is saved" style={{ flexShrink: 0, color: colors.textMuted }}>from a file</span>}
      {item.postUrl !== item.mediaUrl && <a href={item.postUrl} {...link} title={item.postUrl} aria-label="Open the page it came from"
        style={{ flexShrink: 0, color: colors.infoColor, textDecoration: 'none' }}>↗</a>}
      <button className="control" style={{ flexShrink: 0 }} title="Out of the archive, back to the saved list (newest)" aria-label="Pull out to saved"
        onClick={() => pullOut([item.id!])}>pull out</button>
      {pulled && <button className="control" style={{ flexShrink: 0 }} title="No longer pulled up here: it stays archived" aria-label="Dismiss: it stays archived"
        onClick={() => dismiss(item.id!)}>×</button>}
    </div>;
  };
  return <div ref={listRef} onPointerDownCapture={notePointerDown} style={{ ...SCROLL_FILL, padding: '6px 12px 8px', display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11 }}>
    <p style={{ color: colors.textMuted, margin: 0 }}>{total
      ? `${total} item(s) kept apart so pages stay fast: from files (but those a re-dl keyword names), and the oldest saved past exp → Archive past. They count as saved, and their tab's exports include them.`
      : 'Items from files, and the oldest saved items once the list grows large (exp → Archive past), are kept here, apart, so pages stay fast.'}</p>
    {failed && <p role="alert" style={{ color: colors.dangerColor, margin: 0 }}>Could not read the archive. <TextButton onClick={() => void more(items.length)} title="Read the archive again">retry</TextButton></p>}
    {justImported && imported.length > 0 && <>
      <div data-just-imported style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginTop: 4, color: colors.textSecondary }}>
        <span style={{ flex: 1, minWidth: 0 }} title={justImported.files.join(', ')}>Just imported from {justImported.files.join(', ')} ({imported.length})</span>
        <TextButton onClick={() => pullOut(imported.map(item => item.id!))} title="These out of the archive, into the saved list, with their pictures">pull these out to saved</TextButton>
        <TextButton onClick={onDismissImported} title="No longer listed here: they stay archived">dismiss</TextButton>
      </div>
      {imported.filter(item => matchesText(item, text) && !pulledUp.some(other => other.id === item.id)).map(item => row(item, false))}
      <div style={{ marginTop: 6, color: colors.textSecondary }}>All archived, newest first</div>
    </>}
    {pulledUp.length > 0 && <>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginTop: 4, color: colors.textSecondary }}>
        <span title="Archived items pages showed lately: still archived; pull out the ones to keep in the saved list">On pages lately ({pulledUp.length})</span>
        <TextButton onClick={() => pullOut(pulledUp.map(item => item.id!))} title="All of these out of the archive, back to the saved list">pull these out</TextButton>
        <TextButton onClick={() => setSurfaced([])} title="No longer pulled up here: they stay archived">dismiss all</TextButton>
      </div>
      {pulledUp.filter(item => matchesText(item, text)).map(item => row(item, true))}
      <div style={{ marginTop: 6, color: colors.textSecondary }}>All archived, newest first</div>
    </>}
    {matching < total && <p style={{ color: colors.textMuted, margin: 0 }}>{matching} of {total} shown: filtered</p>}
    {items.filter(item => !pulledUrls.has(item.mediaUrl)).map(item => row(item, false))}
    {items.length < matching && !failed && <TextButton onClick={() => void more(items.length)} title={`The next ${ARCHIVE_PAGE}`}>
      more ({matching - items.length})</TextButton>}
    {total > 1 && <TextButton title="Every archived item back to the saved list (a backup imported, say). Past exp → Archive past, the oldest go again"
      onClick={() => void archivedItems().then(all => pullOut(all.map(item => item.id!)), () => setFailed(true))}>
      pull all out ({total})</TextButton>}
  </div>;
}

const BLOCKED_PAGE = 100;

/**
 * What × removed, newest first, that scans skip: each can be unblocked alone, or all of them;
 * either is offered undone for a moment. Only addresses: nothing of theirs is loaded.
 */
function BlockedList({ blocked, onDone }: { blocked: string[]; onDone: () => void }) {
  const { dispatch } = useLibrary();
  const { colors } = useTheme();
  const [shown, setShown] = useState(BLOCKED_PAGE);
  const newest = [...blocked].reverse();
  const unblock = (url: string) => {
    void dispatch({ type: 'unblock', mediaUrls: [url] });
    offerUndo('panel', 'unblock', count => `Unblocked ${count}: scans find ${count > 1 ? 'them' : 'it'} again`, () => dispatch({ type: 'block', mediaUrls: [url] }));
  };
  const unblockAll = () => {
    void dispatch({ type: 'clearBlocked' });
    offerUndo('panel', 'unblockAll', () => `Unblocked all ${blocked.length}`, () => dispatch({ type: 'block', mediaUrls: blocked }));
    onDone();
  };
  return <div aria-label="Removed with ×" style={{ ...SCROLL_FILL, padding: '6px 12px 8px', display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11 }}>
    <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, color: colors.textSecondary }}>
      <span style={{ flex: 1 }}>Removed with × ({blocked.length}): scans skip these until unblocked.</span>
      <TextButton onClick={unblockAll} title="Scans find every one of these again">unblock all</TextButton>
      <TextButton onClick={onDone} title="Back to the saved list">done</TextButton>
    </div>
    {newest.slice(0, shown).map(url => <div key={url} className="card" style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 6px' }}>
      <a href={url} target="_blank" rel="noopener noreferrer" title={url}
        style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: colors.textPrimary, textDecoration: 'none' }}>{fileName(url)}</a>
      <button className="control" style={{ flexShrink: 0 }} title={`Scans find ${url} again`} onClick={() => unblock(url)}>unblock</button>
    </div>)}
    {shown < newest.length && <TextButton onClick={() => setShown(shown + BLOCKED_PAGE)} title={`The next ${BLOCKED_PAGE}`}>more ({newest.length - shown})</TextButton>}
  </div>;
}

/** Over the list while its items are checked for export: select all or none, and the exports of the checked ones. */
function ExportChoice({ items, chosen, onChoose, exporting, onDone }: {
  items: LibraryItem[];
  chosen: Set<string>;
  onChoose: (ids: Set<string>) => void;
  exporting: (run: ExportRun, items: LibraryItem[]) => () => Promise<void>;
  onDone: () => void;
}) {
  const { colors } = useTheme();
  const checked = items.filter(item => chosen.has(item.id!));
  const all = !!checked.length && checked.length === items.length;
  return <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '4px 10px', padding: '8px 12px 0', fontSize: 11, flexShrink: 0 }}>
    <TextButton onClick={() => onChoose(new Set(all ? [] : items.map(item => item.id!)))}
      title={all ? 'Uncheck every item of this tab' : 'Check every item of this tab'}>{all ? 'deselect all' : 'select all'}</TextButton>
    <span style={{ color: colors.textMuted }}>{checked.length} of {items.length} checked</span>
    {EXPORTS.map(({ label, title, run }) => <TextButton key={label} onClick={exporting(run, checked)} disabled={!checked.length}
      title={`${title}: the checked items only`}>{label}</TextButton>)}
    <TextButton onClick={onDone} title="Stop choosing items to export">done</TextButton>
  </div>;
}

const HIGHLIGHT_MS = 4000;
// Scrolled further than this from the top, the saved list offers its way back to the latest.
const LATEST_MARGIN = 120;
/** What a saved item holds, without the dimensions its own card measures and the library's bookkeeping. */
const signature = ({ width, height, replaced, ...held }: LibraryItem) => JSON.stringify(held);

/** Ids of the saved items added or updated by the latest change, for a moment. */
function useChangedItems(saved: LibraryItem[], ready: boolean) {
  const [changed, setChanged] = useState<Set<string>>(new Set());
  const signatures = useRef<Map<string, string>>();
  useEffect(() => {
    if (!ready) return;
    const previous = signatures.current;
    const next = signatures.current = new Map(saved.map(item => [item.id!, signature(item)]));
    const ids = previous ? [...next.keys()].filter(id => previous.get(id) !== next.get(id)) : [];
    if (ids.length) setChanged(new Set(ids));
  }, [saved, ready]);
  useEffect(() => {
    if (!changed.size) return;
    const timer = setTimeout(() => setChanged(new Set()), HIGHLIGHT_MS);
    return () => clearTimeout(timer);
  }, [changed]);
  return changed;
}

/** A tab's items, newest first; each with its checkbox while items are chosen for export. */
function SavedList({ items: tabItems, empty, chosen, onChoose }: {
  items: LibraryItem[];
  empty: string;
  chosen: Set<string> | null;
  onChoose: (ids: Set<string>) => void;
}) {
  const { state, ready } = useLibrary();
  const { colors } = useTheme();
  const changed = useChangedItems(state.saved, ready);
  const listRef = useRef<HTMLDivElement>(null);
  const items = [...tabItems].reverse();
  // Saved items a page just showed again (lib/savedFocus.ts): scrolled to and marked until a click elsewhere.
  const markedAt = (target: Element) => {
    let card: Element | null = target;
    while (card && card.parentElement !== listRef.current) card = card.parentElement;
    const at = card ? [...listRef.current!.children].indexOf(card) : -1;
    return at >= 0 && focused.has(items[at]?.id!);
  };
  const { focus, notePointerDown } = useMarksUntilClickAway(markedAt);
  const focused = new Set(focus);
  const focusKey = focus.join(' ');
  useLayoutEffect(() => {
    const list = listRef.current;
    const at = items.findIndex(item => focused.has(item.id!));
    if (!list || at < 0) return;
    // Cards size themselves once seen: once more after the next frame.
    const show = () => list.children[at]?.scrollIntoView({ block: 'center' });
    show();
    const frame = requestAnimationFrame(show);
    return () => cancelAnimationFrame(frame);
  }, [focusKey, items.length]); // eslint-disable-line react-hooks/exhaustive-deps
  // Scrolled away from the newest (the top), an arrow goes back to it.
  const [away, setAway] = useState(false);

  // Skip to the first changed item, unless it is already in view.
  useLayoutEffect(() => {
    const list = listRef.current;
    const card = list?.children[items.findIndex(item => changed.has(item.id!))];
    if (!list || !card) return;
    const view = list.getBoundingClientRect();
    const bounds = card.getBoundingClientRect();
    if (bounds.top < view.top || bounds.bottom > view.bottom) list.scrollTop += scaled(bounds.top - view.top) - 6;
  }, [changed]);

  return <div style={{ ...SCROLL_FILL, overflowY: 'hidden', position: 'relative', display: 'flex', flexDirection: 'column' }}>
  <div ref={listRef} onPointerDownCapture={notePointerDown} onScroll={event => setAway(event.currentTarget.scrollTop > LATEST_MARGIN)}
    style={{ ...SCROLL_FILL, padding: '6px 12px 8px', display: 'flex', flexDirection: 'column', gap: 6 }}>
    {!items.length && <p className="script-text" style={{ color: colors.textMuted, fontSize: 40, padding: '16px 0' }}>{empty}</p>}
    {items.map(item => {
      const card = <MediaCard key={item.id} item={item} savedId={item.id} savedList highlight={changed.has(item.id!) || focused.has(item.id!)} />;
      if (!chosen) return card;
      const toggle = () => {
        const next = new Set(chosen);
        if (!next.delete(item.id!)) next.add(item.id!);
        onChoose(next);
      };
      return <div key={item.id} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <input type="checkbox" checked={chosen.has(item.id!)} onChange={toggle} aria-label={`Export ${item.title || item.mediaUrl}`}
          style={{ flexShrink: 0, margin: 0, accentColor: colors.hoverBg }} />
        <div style={{ flex: 1, minWidth: 0 }}>{card}</div>
      </div>;
    })}
  </div>
  {away && <button onClick={() => listRef.current?.scrollTo({ top: 0, behavior: 'smooth' })} title="Back to the newest saved item, at the top"
    aria-label="Back to the latest" className="box pixel-text" style={{ position: 'absolute', right: 18, top: 10, padding: '2px 8px', cursor: 'pointer',
      background: colors.panelBg, color: colors.textPrimary, fontSize: 12 }}>↑ latest</button>}
  </div>;
}
