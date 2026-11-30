import React, { useEffect, useId, useRef, useState } from 'react';
import { useTheme } from '../context/ThemeContext';
import { usePageActions, type PageAction } from '../context/PageActionsContext';
import type { PageActionGroup, PageFit } from '../lib/pageFit';
import { Dropdown, type DropdownItem } from './Dropdown';
import { TextButton } from './Button';
import { LinkQueueToggle } from './LinkQueue';
import { useUiState } from '../lib/uiState';
import { PICTURE_CHOICES, VIDEO_CHOICES } from '../lib/saveMedia';

/**
 * What every save keeps of pictures and videos (saveMedia.ts), as two pickers: the html menu's "media in saves",
 * and the Options flyout's "Saving pages". Kept for the user (uiState savePictures, saveVideos), in every tab.
 */
export function MediaChoicePickers({ labelWidth = 52 }: { labelWidth?: number }) {
  const { colors } = useTheme();
  const [pictures, setPictures] = useUiState('savePictures');
  const [videos, setVideos] = useUiState('saveVideos');
  const noteId = useId();
  const picker = <T extends string>(label: string, value: T, choices: [T, string, string][], onChange: (value: T) => void, describedBy?: string) => (
    <label className="menu__field" style={{ display: 'flex', alignItems: 'baseline', gap: 8 }} title={choices.find(([id]) => id === value)?.[2]}>
      <span className="script-text" style={{ color: colors.textMuted, minWidth: labelWidth, flexShrink: 0 }}>{label}</span>
      <select className="control" value={value} onChange={e => onChange(e.target.value as T)} style={{ flex: 1 }} aria-label={`${label} in saves`} aria-describedby={describedBy}>
        {choices.map(([id, name, note]) => <option key={id} value={id} title={note}>{name}</option>)}
      </select>
    </label>
  );
  const note = VIDEO_CHOICES.find(([id]) => id === videos)?.[2];
  return <>
    {picker('Pictures', pictures, PICTURE_CHOICES, setPictures)}
    {picker('Videos', videos, VIDEO_CHOICES, setVideos, noteId)}
    {/* What the choice does and costs, said before it is used (and to screen readers, as the picker's description). */}
    <div id={noteId} style={{ padding: '0 12px 4px', maxWidth: 240, fontSize: '0.85em', color: colors.textMuted }}>{note}</div>
  </>;
}

/** The html menu's foot: "media in saves", folded open on a click, its two pickers under it (the menu stays open). */
function MediaOptions() {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const [pictures] = useUiState('savePictures');
  const [videos] = useUiState('saveVideos');
  const id = useId();
  const named = (choices: [string, string, string][], value: string) => choices.find(([choice]) => choice === value)?.[1] ?? value;
  return (
    <div style={{ borderTop: `1px solid ${colors.headerBorder}`, marginTop: 4, paddingTop: 2 }}>
      <button className="menu__item" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}
        title="What saves keep of pictures and videos: Save page, article, chat and their styled copies">
        <span className="menu__label">{open ? '▾' : '▸'} media in saves</span>
        {!open && <span style={{ opacity: 0.7, marginLeft: 6, fontSize: '0.85em' }}>{named(PICTURE_CHOICES, pictures)} · {named(VIDEO_CHOICES, videos)}</span>}
      </button>
      {open && <div id={id}><MediaChoicePickers /></div>}
    </div>
  );
}

/** The group of actions that applies to the page beyond saving it whole (its chat, its article, its video), if any. */
function applying(fit: PageFit | null): PageActionGroup | null {
  return fit && fit.best !== 'Page' ? fit.best : null;
}

/** Each row's heading, in words: what the row saves or does. */
const GROUP_HEADINGS: Record<PageActionGroup, string> = { Page: 'Page', Article: 'Article', Chat: 'Chat', X: 'X posts: archive', 'yt-dlp': 'Video and sound: yt-dlp' };
/** What is in the menu, by its rows: the button is named "html", but not all of it is. */
const GROUP_TITLES: Record<PageActionGroup, string> = { Page: 'save this page', Article: 'its article', Chat: 'its chat', X: 'archive X\'s posts', 'yt-dlp': 'find its media with yt-dlp' };
const menuTitle = (groups: PageActionGroup[]) => {
  const parts = groups.map(group => GROUP_TITLES[group]);
  const text = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} or ${parts[parts.length - 1]}` : parts[0] ?? '';
  return text.charAt(0).toUpperCase() + text.slice(1);
};

/**
 * The page actions as one header menu of the panel: a row per group, each under a note of what the page
 * holds for it. When something applies to the page (pageFit.ts), the button has a glowing dot and that row is marked.
 */
export function PageActionsMenu() {
  const { actions, busy, fit, checkFit } = usePageActions();
  // None: the extension's window on a tab it isn't on for.
  if (!actions.length) return null;
  const applies = applying(fit);
  const groups = [...new Set(actions.map(action => action.group))];
  const items = groups.flatMap((group): DropdownItem[] => {
    const found = fit?.groups[group];
    const marked = group === applies;
    return [
      { heading: GROUP_HEADINGS[group], note: found?.note, marked },
      { choices: actions.filter(action => action.group === group).map(({ label, menuLabel, run }) => ({ label: menuLabel, name: label, onClick: run })), faint: found?.found === false, marked },
    ];
  });
  return <Dropdown
    label={<><span>{busy ? 'html…' : 'html'}</span>{applies && <span className="glow-dot" aria-hidden="true" />}</>}
    title={`${menuTitle(groups)}${applies ? ` (here: ${fit!.groups[applies]?.note})` : ''}`}
    items={items}
    footer={<MediaOptions />}
    onOpen={checkFit}
  />;
}

/**
 * Above the on-page button while the panel is closed, when something applies to the page (a chat, an
 * article, a video's page): its action (save chat, save article, yt-dlp), with the glowing dot. Hovering
 * the button shows all of them instead.
 */
export function PageActionHint() {
  const { colors } = useTheme();
  const { actions, busy, fit } = usePageActions();
  const applies = applying(fit);
  const action = applies && actions.find(candidate => candidate.onDial && candidate.group === applies);
  if (!action) return null;
  return <div className="box" style={{ padding: '4px 8px', background: colors.panelBg, color: colors.textPrimary, pointerEvents: 'auto' }}>
    <TextButton onClick={action.run} title={`${action.label} (here: ${fit!.groups[applies!]?.note})`} disabled={busy}>
      <span className="glow-dot" aria-hidden="true" /><span>{dialName(action)}</span>
    </TextButton>
  </div>;
}

const dialName = ({ label, dialLabel }: PageAction) => dialLabel ?? label.replace(/ \(.*\)$/, '').toLowerCase();

/** What the running (or last) page action is doing; nothing when idle. */
export function PageActionStatus({ className, style }: { className?: string; style?: React.CSSProperties }) {
  const { colors } = useTheme();
  const { status, stop, pause } = usePageActions();
  if (!status) return null;
  return <div role="status" className={className} style={{ display: 'flex', alignItems: 'baseline', gap: 10, fontSize: 12, color: colors.textSecondary, pointerEvents: 'auto', ...style }}>
    <span style={{ flex: 1 }}>{status}</span>
    {pause && <TextButton onClick={() => pause.setPaused(!pause.paused)}
      title={pause.paused ? 'Resume: scroll on from where the page is now' : 'Pause: stop scrolling, and keep reading what you scroll to by hand'}>
      {pause.paused ? 'resume' : 'pause'}
    </TextButton>}
    <PageActionChoices />
    {stop && <TextButton onClick={stop} title="Stop and save what there is so far">stop &amp; save</TextButton>}
  </div>;
}

/**
 * The answers to what the running action asks (Save chat: from here or the top?), and cancel: buttons only the
 * user's own click answers (a page can make up clicks, isTrusted false). Shown, the first takes the focus unless
 * something of the page has it or the tab isn't focused (the panel in the extension's window), so Enter answers
 * it and Escape, pressed on them, cancels.
 */
function PageActionChoices() {
  const { choice, choose } = usePageActions();
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const button = first.current;
    if (!choice || !button) return;
    const focused = document.activeElement;
    if (document.hasFocus() && (!focused || focused === document.body || focused === (button.getRootNode() as ShadowRoot).host)) button.focus({ preventScroll: true });
  }, [choice]);
  if (!choice) return null;
  const answer = (label: string | null) => (event: React.MouseEvent) => { if (event.isTrusted) choose(label); };
  // As on a menu (Dropdown.tsx): the user's own Escape, which nothing else then hears.
  const onKeyDown = (event: React.KeyboardEvent) => {
    if (!event.isTrusted || event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    choose(null);
  };
  return <span style={{ display: 'contents' }} onKeyDown={onKeyDown}>
    {choice.answers.map(({ label, title }, at) => <button key={label} ref={at ? undefined : first} className="control" title={title} onClick={answer(label)}>{label}</button>)}
    <button className="control" title="Save nothing" onClick={answer(null)}>cancel</button>
  </span>;
}

/** The page actions as a stack of words above the on-page button, shown while it is hovered. */
export function PageActionDial() {
  const { colors } = useTheme();
  const { actions, busy, fit, checkFit } = usePageActions();
  useEffect(checkFit, [checkFit]);
  // The first action here of what applies to the page leads with the dot.
  const applies = applying(fit);
  const marked = applies && actions.find(action => action.onDial && action.group === applies);
  return <div className="box" style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6, padding: '8px 10px', background: colors.panelBg, color: colors.textPrimary, pointerEvents: 'auto' }}>
    {actions.filter(action => action.onDial).map(action => (
      <TextButton key={action.label} onClick={action.run} title={`${action.group}: ${action.label}`} disabled={busy}>
        {action === marked && <span className="glow-dot" aria-hidden="true" />}<span>{dialName(action)}</span>
      </TextButton>
    ))}
    <LinkQueueToggle />
  </div>;
}
