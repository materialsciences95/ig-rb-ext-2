import React, { useContext, useEffect, useRef, useState } from 'react';
import { usePanelPageUrl, WindowTabContext } from '../lib/panelWindow';
import { useTheme } from '../context/ThemeContext';
import { useUiState } from '../lib/uiState';
import { addingNote, linkLabel, linkOnPage, linkPicture, linksIn, queueAsJson, queueAsMarkdown, queueFromFile, queuePosition, readerUrl, thisPage } from '../lib/linkQueue';
import type { QueueAdding, QueuedLink } from '../lib/linkQueue';
import { downloadText } from '../lib/library/export';
import { fromOwnExtension } from '../../packages/browser-guard/src/senders';
import { TextButton } from './Button';
import { Dropdown } from './Dropdown';

const PICTURE: React.CSSProperties = { width: 64, height: 36, flexShrink: 0 };
// How long **undo** stays after **clear**.
const UNDO_MS = 10_000;

/**
 * Answers the worker about a link of this page right-clicked into the queue (background.ts
 * `queue-link`): its title and picture as the page shows them. In every tab the extension is mounted in.
 */
export function useQueueLinkDetails(): void {
  useEffect(() => {
    const asked = (message: { channel?: string; url?: unknown }, sender: chrome.runtime.MessageSender, respond: (link: QueuedLink) => void) => {
      if (fromOwnExtension(sender) && message?.channel === 'queue-link' && typeof message.url === 'string') respond(linkOnPage(message.url));
    };
    chrome.runtime.onMessage.addListener(asked);
    return () => chrome.runtime.onMessage.removeListener(asked);
  }, []);
}

/**
 * The queue of links, beside the on-page button: **‹ prev**, where it is ("3 / 10" and that link) and
 * **next ▸**, which send this tab to the link before or after the one it is at; links stay in the queue
 * once opened. Opened, the links, each with its picture and title where known (its title is the link:
 * click to go to it, which the queue is then at; **reader** to go to it and have Obsidian Web Clipper show its Reader there;
 * × to drop it), the one it is at marked and those before it dimmed, and a field to add more (paste, or
 * type and Enter; what isn't added, full or there already, is said beside it). **⋯** exports the queue
 * (JSON, or a Markdown list) and imports such a file. Shown while links wait or it was opened (the
 * hovered button's **queue**). Links also come from the browser's right-click menu on a link
 * (background.ts). The worker is the queue's one writer: this only asks it (`queue-change`, `queue-next`).
 * `embedded`: in a flyout beside the panel (⋯ → Queue) or in the extension's window (on a tab with no
 * web page of ours, as a new tab): always open, no frame of its own. In the window the tab it shows
 * is named to the worker, and there is no **+ this page** (the window can't read the tab); following
 * no tab (none open yet), nothing can be gone to.
 */
export function LinkQueue({ embedded = false }: { embedded?: boolean } = {}) {
  const windowTab = useContext(WindowTabContext);
  const tabId = windowTab?.id ?? undefined;
  const inWindow = !!windowTab;
  const noTab = inWindow && tabId === undefined;
  const pageUrl = usePanelPageUrl();
  const { colors } = useTheme();
  const [queue] = useUiState('linkQueue');
  // The link the queue is at (opened last): links stay once opened; ‹ prev and next ▸ step from it.
  const [at] = useUiState('linkQueueAt');
  const [shown, setOpen] = useUiState('queueOpen');
  const open = shown || embedded;
  // Closed with ×: gone from the page until opened again (the hovered button's queue, ⋯ → Queue) or a link is added.
  const [hidden, setHidden] = useUiState('queueHidden');
  const count = useRef(queue.length);
  useEffect(() => {
    if (queue.length > count.current && hidden) setHidden(false);
    count.current = queue.length;
  }, [queue.length, hidden, setHidden]);
  const [text, setText] = useState('');
  // What the field's last links came to, when not all were added (full, there already).
  const [addNote, setAddNote] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  // As the panel: faded while the pointer is elsewhere and nothing is typed in its field (⋯ → Transparent when idle).
  const [fades] = useUiState('panelTransparent');
  const [inUse, setInUse] = useState({ hovered: false, typing: false });
  // After **reader**: the clipper didn't open its Reader over the page (background.ts readQueued); shown
  // where the queue is open (not beside every tab's button), until dismissed.
  const [readerNote, setReaderNote] = useUiState('readerNote');
  // The extension whose Reader **reader** opens a link in: Obsidian Web Clipper's, by its id.
  const [readerId, setReaderId] = useUiState('readerExtensionId');
  const [settingReader, setSettingReader] = useState(false);
  // **clear** keeps what it took out for a while, for **undo**: one press near other words loses no queue.
  const [cleared, setCleared] = useState<{ queue: QueuedLink[]; at: string } | null>(null);
  useEffect(() => {
    if (!cleared) return;
    const forget = window.setTimeout(() => setCleared(null), UNDO_MS);
    return () => clearTimeout(forget);
  }, [cleared]);
  useEffect(() => { if (queue.length) setCleared(null); }, [queue.length]);
  if (!embedded && (hidden || (!queue.length && !open))) return null;

  // The worker steps the queue (to a link, the next, or the previous) and sends this tab there: written before the page goes.
  const go = (url?: string) => void chrome.runtime.sendMessage({ channel: 'queue-next', url, tabId }).catch(() => {});
  const back = () => void chrome.runtime.sendMessage({ channel: 'queue-next', step: 'previous', tabId }).catch(() => {});
  const position = queuePosition(queue, at);
  const next = queue[position + 1];
  const previous = position > 0 ? queue[position - 1] : undefined;
  const change = (message: { op: 'add'; links: QueuedLink[] } | { op: 'drop'; url: string } | { op: 'clear' }): Promise<unknown> =>
    chrome.runtime.sendMessage({ channel: 'queue-change', ...message }).catch(() => null);
  const drop = (url: string) => void change({ op: 'drop', url });
  // Goes to the link (the queue then at it), then asks Obsidian Web Clipper for its Reader over it (background.ts readQueued).
  const read = (url: string) => void chrome.runtime.sendMessage({ channel: 'queue-next', url, reader: true, tabId }).catch(() => {});
  const hasReader = !!readerUrl(readerId, '');
  /** Asks the worker to add links; true once one is added. What wasn't, and why, is said beside the field. */
  const add = async (links: QueuedLink[]) => {
    if (!links.length) return false;
    const adding = await change({ op: 'add', links }) as QueueAdding | null;
    setAddNote(adding && 'added' in adding ? addingNote(adding) : 'the queue could not be reached');
    return !!adding?.added;
  };
  const goTitle = (title: string) => noTab ? 'No tab to open it in' : title;
  const download = (format: 'json' | 'md') => downloadText(format === 'json' ? queueAsJson(queue) : queueAsMarkdown(queue),
    `link-queue-${new Date().toISOString().slice(0, 10)}.${format}`, format === 'json' ? 'application/json' : 'text/markdown');
  const importFile = async (file?: File) => { if (file) await add(queueFromFile(await file.text())); };
  const row: React.CSSProperties = { display: 'flex', alignItems: 'baseline', gap: 10 };
  // The worker writes the queue (Q4): undo adds the links back, in their order.
  const clear = () => { setCleared({ queue, at }); void change({ op: 'clear' }); };
  const undo = () => { if (cleared) void change({ op: 'add', links: cleared.queue }); setCleared(null); };

  return <div
    className={embedded ? undefined : 'box'}
    data-link-queue
    onMouseEnter={() => setInUse(use => ({ ...use, hovered: true }))}
    onMouseLeave={() => setInUse(use => ({ ...use, hovered: false }))}
    // Escape (the user's own) folds the opened queue to its count (deep review 4.101.0, D9); beside the panel, its flyout closes instead.
    onKeyDown={event => { if (!embedded && open && event.key === 'Escape' && event.nativeEvent.isTrusted) {
      event.stopPropagation();
      event.currentTarget.querySelector<HTMLElement>('button[title^="Fold the queue"]')?.focus(); // the toggle it folds to
      setOpen(false);
    } }}
    style={embedded ? { display: 'flex', flexDirection: 'column', gap: 6, padding: '8px 12px', minHeight: 0, color: colors.textPrimary }
      : { display: 'flex', flexDirection: 'column', gap: 6, width: open ? 380 : undefined, marginBottom: 10, padding: '6px 10px', background: colors.panelBg, color: colors.textPrimary, pointerEvents: 'auto',
        opacity: fades && !inUse.hovered && !inUse.typing ? 0.4 : 1, transition: 'opacity 0.2s' }}
  >
    {open && <>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 300, overflowY: 'auto' }}>
        {queue.map((link, index) => {
          const picture = linkPicture(link, pageUrl, inWindow);
          // The link the queue is at is marked; those before it were seen.
          const current = index === position;
          return <div key={link.url} aria-current={current || undefined} data-queue-current={current || undefined}
            style={{ ...row, alignItems: 'center', opacity: index < position ? 0.55 : 1, boxShadow: current ? `inset 3px 0 0 ${colors.hoverBg}` : undefined, paddingLeft: 6 }}>
            {/* Without a Referer: the picture's site isn't told which page the user is on. */}
            {picture
              ? <img src={picture} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" style={{ ...PICTURE, objectFit: 'cover' }} />
              : <span style={{ ...PICTURE, background: colors.sectionBg }} />}
            {/* The title is the link: a plain click goes there out of turn (the queue then at it); opened in a new tab or copied, as any link, the queue stays where it was. The site isn't told where from. */}
            <a className="control" href={link.url} rel="noreferrer noopener" title={goTitle(`Go to ${link.url}`)} aria-disabled={noTab || undefined} style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}
              onClick={event => { if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return; event.preventDefault(); if (!noTab) go(link.url); }}
            >{`${index + 1}. ${linkLabel(link)}`}</a>
            <TextButton onClick={() => read(link.url)} disabled={!hasReader || noTab} title={goTitle(hasReader ? `Go to it in Obsidian Web Clipper's Reader: ${link.url}` : `Set the Reader's extension id first (reader id, ${inWindow ? 'below' : 'in the extension\'s window\'s queue'})`)}>reader</TextButton>
            <TextButton onClick={() => drop(link.url)} title={`Take ${link.url} out of the queue`} label={`Take link ${index + 1} out of the queue`}>×</TextButton>
          </div>;
        })}
      </div>
      {/* Under the links, away from the settings: every link out at once, with a while to take it back. */}
      {(queue.length > 1 || cleared) && <div role="status" style={{ ...row, justifyContent: 'flex-end', fontSize: 12, color: colors.textSecondary }}>
        {cleared
          ? <>{`${cleared.queue.length} links taken out`}<TextButton onClick={undo} title="Put the links back in the queue">undo</TextButton></>
          : <TextButton onClick={clear} title="Take every link out of the queue (undo stays a few seconds)">{`clear ${queue.length}`}</TextButton>}
      </div>}
      <div style={row}>
        <input
          className="field"
          style={{ flex: 1, minWidth: 0 }}
          value={text}
          placeholder="paste a link"
          aria-label="A link to add to the queue"
          onFocus={() => setInUse(use => ({ ...use, typing: true }))}
          onBlur={() => setInUse(use => ({ ...use, typing: false }))}
          onChange={event => { setText(event.target.value); setAddNote(''); }}
          // A paste with links in it is sent as it is; the field keeps it when none was added.
          onPaste={event => {
            const pasted = event.clipboardData.getData('text');
            const links = linksIn(pasted);
            if (!links.length) return;
            event.preventDefault();
            setText('');
            void add(links).then(added => { if (!added) setText(pasted); });
          }}
          // The page's own shortcuts (a player's keys) don't hear what is typed here.
          onKeyDown={event => { event.stopPropagation(); if (event.key === 'Enter') void add(linksIn(text)).then(added => { if (added) setText(''); }); }}
          onKeyUp={event => event.stopPropagation()}
          onKeyPress={event => event.stopPropagation()}
        />
        {!inWindow && <TextButton onClick={() => add([thisPage()])} title="Add the page you are on to the queue">+ this page</TextButton>}
      </div>
      {addNote && <div role="status" data-queue-adding style={{ ...row, fontSize: 12, color: colors.textSecondary }}>
        <span style={{ flex: 1 }}>{addNote}</span>
        <TextButton onClick={() => setAddNote('')} title="Dismiss">×</TextButton>
      </div>}
    </>}
    {open && readerNote && <div role="alert" style={{ ...row, fontSize: 12, color: colors.textSecondary }}>
      <span style={{ flex: 1 }}>{readerNote}</span>
      <TextButton onClick={() => setReaderNote('')} title="Dismiss" label="Dismiss this note">×</TextButton>
    </div>}
    {open && settingReader && <input
      className="field"
      value={readerId}
      spellCheck={false}
      placeholder="the Reader's extension id"
      aria-label="The id of the extension whose Reader opens queued links"
      title="Obsidian Web Clipper's id, from chrome://extensions (32 letters). The Chrome Web Store's is set by default; a build you loaded yourself has its own."
      style={{ borderColor: hasReader ? undefined : colors.textSecondary }}
      // Shown as typed (the window writes what pages show); the worker keeps the one it uses, from the window only (background.ts READER_ID_KEY).
      onChange={event => {
        const id = event.target.value.trim();
        setReaderId(id);
        void chrome.runtime.sendMessage({ channel: 'reader-id', id }).catch(() => {});
      }}
      onFocus={() => setInUse(use => ({ ...use, typing: true }))}
      onBlur={() => setInUse(use => ({ ...use, typing: false }))}
      onKeyDown={event => event.stopPropagation()}
      onKeyUp={event => event.stopPropagation()}
      onKeyPress={event => event.stopPropagation()}
    />}
    <div style={{ ...row, justifyContent: 'flex-end' }}>
      {open && inWindow && <TextButton onClick={() => setSettingReader(!settingReader)} pressed={settingReader} title="Which extension's Reader the links' reader opens them in">reader id</TextButton>}
      {open && <Dropdown label="⋯" title="The queue: export it, import links" items={[
        { heading: 'Export', note: queue.length ? undefined : 'no link waits' },
        { label: 'Links (.json)', onClick: () => { if (queue.length) download('json'); }, title: 'Every link with its title and picture, to import again' },
        { label: 'Markdown list (.md)', onClick: () => { if (queue.length) download('md'); }, title: '- [title](address) per link: pastes into Obsidian, and imports again' },
        { heading: 'Import' },
        { label: 'From a file (.json, .md, .txt)…', onClick: () => fileInput.current?.click(), title: 'Add the links of an exported queue, a Markdown list or any text' },
      ]} />}
      {open && <input ref={fileInput} type="file" accept=".json,.md,.markdown,.txt,application/json,text/markdown,text/plain" hidden
        aria-label="A file of links to add to the queue" onChange={event => { void importFile(event.target.files?.[0]); event.target.value = ''; }} />}
      <span style={{ flex: 1 }} />
      {embedded ? <span className="pixel-text">{`queue ${queue.length}`}</span>
        : <TextButton onClick={() => setOpen(!open)} pressed={open} title={open ? 'Fold the queue to its count' : 'Show the links in the queue, and add to it'}>{`queue ${queue.length}`}</TextButton>}
      <TextButton onClick={back} disabled={!previous || noTab} title={noTab ? 'No tab to open it in' : previous ? `Back to the previous link: ${previous.url}` : 'No link before this one'}>‹ prev</TextButton>
      {position >= 0 && <span className="pixel-text" title={`The queue is at ${queue[position].url}`} style={{ maxWidth: 140, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {`${position + 1} / ${queue.length}`}{open ? '' : ` ${linkLabel(queue[position])}`}</span>}
      <TextButton onClick={() => go()} disabled={!next || noTab} title={noTab ? 'No tab to open it in' : next ? `Go to the next link: ${next.url}` : queue.length ? 'The queue is at its last link' : 'No link waits'}>next ▸</TextButton>
      {!embedded && <TextButton onClick={() => { setOpen(false); setHidden(true); }} title="Hide the queue (it comes back when a link is added, or from the button's queue)">hide</TextButton>}
    </div>
  </div>;
}

/** **queue** among the hovered on-page button's actions: opens the queue where no link waits yet. */
export function LinkQueueToggle() {
  const [open, setOpen] = useUiState('queueOpen');
  const [hidden, setHidden] = useUiState('queueHidden');
  const shown = open && !hidden;
  return <TextButton onClick={() => { setHidden(false); setOpen(!shown); }} pressed={shown} title="A queue of links to open one after another: paste them, or right-click a link">queue</TextButton>;
}
