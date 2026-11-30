import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useUiState } from '../lib/uiState';
import { savePage, StyledChat } from '../lib/savePage';
import { articleDocument, articleMarkdown, captureArticle, EXCERPT_WORDS } from '../lib/article';
import { captureSlides, slidesDocument, slidesMarkdown } from '../lib/slides';
import { pageFit, type PageActionGroup, type PageFit } from '../lib/pageFit';
import { useCurrentPage } from '../lib/currentPage';
import { captureChat, chatStart, findChatSite, guessChatSite, startName, transcriptToHtml, transcriptToMarkdown, type ChatTranscript, type RowReader } from '../lib/chat/extract';
import { cleanOrLiveDocument, refusedNote } from '../lib/cleanCopy';
import { Resources } from '../lib/saveResources';
import { withMedia } from '../lib/chat/markdown';
import type { MediaChoices } from '../lib/saveMedia';
import { datedName, downloadBlob, downloadItems, downloadText } from '../lib/library/export';
import { archiveX } from '../lib/xArchive';
import { PauseControl } from '../lib/pauseControl';
import { copyText } from '../lib/panelWindow';
import { useKeptAwake } from '../lib/siteTab';

// A finished action's message stays this long.
const STATUS_MS = 8000;

/** The yt-dlp action that finds the page's media (also a button of the saved list). */
export const YT_DLP_FIND_LABEL = 'Find this page\'s media';

export interface PageAction {
  /** What the action saves, for the menu's headings. */
  group: PageActionGroup;
  label: string;
  /** Its word in the menu's row for its group ("md"); the label names it in full (to screen readers, on hover). */
  menuLabel: string;
  run: () => void;
  /** Also offered on the on-page button, not only in the panel's menu. */
  onDial?: boolean;
  /** What the on-page button says for it, when not the label. */
  dialLabel?: string;
}

/** A question the running action asks in the status line before it goes on (Save chat: from here or the top?). */
export interface PageActionChoice {
  /** A button each; cancel (and Escape) is offered too. */
  answers: { label: string; title: string }[];
}

interface PageActionsValue {
  actions: PageAction[];
  status: string;
  busy: boolean;
  /** Ends a Save Page that is still scrolling, Save slides between two pictures, or an X archive; what there is so far is saved. */
  stop: (() => void) | null;
  /** Pauses and resumes the running action, where it can be (Archive X): whether it is paused now, and how to set it. */
  pause: { paused: boolean; setPaused: (paused: boolean) => void } | null;
  /** The question the running action waits on, `status` saying what it asks; null when none. */
  choice: PageActionChoice | null;
  /** Answers it with one of its answers' labels, or null: cancel, the action ends and saves nothing. */
  choose: (answer: string | null) => void;
  /**
   * Text to copy that the page could not put on the clipboard (it wasn't focused: the
   * action came from the extension's window), for the window to copy. New each time.
   */
  handOff: { serial: number; text: string } | null;
  /** Which actions suit this page, as last checked; null until then. */
  fit: PageFit | null;
  /** Checks again (the page may have changed): when a menu of the actions opens. */
  checkFit: () => void;
}

const PageActionsContext = createContext<PageActionsValue | null>(null);

const megabytes = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;
const message = (error: unknown) => error instanceof Error ? error.message : String(error);

/** What can be done with the whole page: save it, its article or its chat. One at a time. */
export function PageActionsProvider({ children }: { children: React.ReactNode }) {
  const [options] = useUiState('galleryOptions');
  const [loadLazy] = useUiState('pageLoadLazy');
  const [embedMedia] = useUiState('pageEmbedMedia');
  const [clean] = useUiState('pageCleanCopy');
  const [proxy] = useUiState('cleanCopyProxy');
  const [pictures] = useUiState('savePictures');
  const [videos] = useUiState('saveVideos');
  const media: MediaChoices = { pictures, videos };
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const underway = useRef(false); // the same as `busy`, but current within one frame: two quick clicks start one action
  useKeptAwake(busy); // this tab doesn't rest (lib/siteTab.ts) in the middle of an action
  const [stop, setStop] = useState<(() => void) | null>(null);
  const [pause, setPause] = useState<PageActionsValue['pause']>(null);
  /** A pause for the running action, on the status line beside its stop until the action ends. */
  const pausable = () => {
    const control = new PauseControl();
    const show = () => setPause({ paused: control.paused, setPaused: paused => control.setPaused(paused) });
    control.addEventListener('change', show);
    show();
    return control;
  };
  const [choice, setChoice] = useState<PageActionChoice | null>(null);
  const answer = useRef<(label: string | null) => void>(() => {});
  const choose = useCallback((label: string | null) => answer.current(label), []);
  const [handOff, setHandOff] = useState<PageActionsValue['handOff']>(null);
  /** Copies from the page, or (not focused: asked from the extension's window) hands the text to the window. */
  const copyOut = async (text: string): Promise<boolean> => {
    try {
      await copyText(text);
      return true;
    } catch {
      setHandOff(previous => ({ serial: (previous?.serial ?? 0) + 1, text }));
      return false;
    }
  };
  const [fit, setFit] = useState<PageFit | null>(null);
  const checkFit = useCallback(() => setFit(pageFit()), []);
  const page = useCurrentPage();
  // Once the page has settled, so the html button can say what suits it before any menu opens; again where
  // the site moves to another address without loading (a chat opened from a list of them).
  useEffect(() => {
    const timer = setTimeout(checkFit, 1500);
    return () => clearTimeout(timer);
  }, [checkFit, page]);

  useEffect(() => {
    if (busy || !status) return;
    const timer = setTimeout(() => setStatus(''), STATUS_MS);
    return () => clearTimeout(timer);
  }, [busy, status]);

  // The panel's lifetime: taken down (the site turned off with the toolbar button, or the extension replaced),
  // it stops what it started, which would otherwise go on scrolling and clicking a page of a site that is off
  // (AGENTS.md: nothing on a site that isn't on), and saves nothing.
  const lifetime = useRef<AbortController | null>(null);
  useEffect(() => {
    const panel = new AbortController();
    lifetime.current = panel;
    return () => panel.abort();
  }, []);
  /** The panel was taken down while the action ran: nothing is saved, opened or copied. */
  const offHere = () => lifetime.current?.signal.aborted === true;

  // `abort` ends the action: its stop button (`setStop`) or the panel taken down.
  const running = (task: (abort: AbortController) => Promise<string>) => async () => {
    if (underway.current) return;
    underway.current = true;
    setBusy(true);
    const abort = new AbortController();
    const done = new AbortController();
    lifetime.current?.signal.addEventListener('abort', () => abort.abort(), { once: true, signal: done.signal });
    try { setStatus(await task(abort)); }
    catch (error) { setStatus(`Failed: ${message(error)}`); }
    finally { done.abort(); underway.current = false; setBusy(false); setStop(null); setPause(null); checkFit(); }
  };

  /** Asks in the status line and waits for one of `answers` (its label), or null: cancelled, or the panel taken down. */
  const ask = (abort: AbortController, answers: PageActionChoice['answers']) => new Promise<string | null>(resolve => {
    const done = (label: string | null) => {
      if (label !== null && !answers.some(offered => offered.label === label)) return;
      answer.current = () => {};
      setChoice(null);
      resolve(label);
    };
    if (abort.signal.aborted) return done(null);
    answer.current = done;
    abort.signal.addEventListener('abort', () => done(null), { once: true });
    setChoice({ answers });
  });

  const savePageAction = running(async abort => {
    if (loadLazy && !clean) setStop(() => () => abort.abort());
    const page = await savePage({ loadLazy, embedMedia, media, clean, proxy, detection: options, signal: abort.signal, onProgress: setStatus });
    if (offHere()) return '';
    downloadBlob(page.blob, page.filename);
    return `Saved ${megabytes(page.blob.size)}: ${page.embedded} files embedded`
      + (page.failed ? `, ${page.failed} could not be fetched (left linked)` : '')
      + (page.added ? `, ${page.added} detected media added at the end` : '') + refusedNote(page.refused);
  });

  // The article alone, kept as the site shows it (its styles, fonts, pictures and drawings), unlike Save article's plain copy.
  const styledArticleAction = running(async abort => {
    if (loadLazy && !clean) setStop(() => () => abort.abort());
    const page = await savePage({ loadLazy, embedMedia, media, clean, proxy, detection: options, articleOnly: true, signal: abort.signal, onProgress: setStatus });
    if (offHere()) return '';
    downloadBlob(page.blob, page.filename.replace(/\.html$/, '-article.html'));
    return `Styled article saved: ${megabytes(page.blob.size)}, ${page.embedded} files embedded`
      + (page.failed ? `, ${page.failed} could not be fetched (left linked)` : '') + refusedNote(page.refused);
  });

  // The page fetched again under its site rule (as Ladder and Periscope do), shown in a new tab instead of saved.
  const openCleanAction = running(async abort => {
    const page = await savePage({ loadLazy: false, embedMedia, media, clean: true, proxy, detection: options, signal: abort.signal, onProgress: setStatus });
    if (offHere()) return '';
    const reply: { opened?: boolean; error?: string } | undefined = await chrome.runtime.sendMessage({
      channel: 'open-copy', html: await page.blob.text(), title: document.title, filename: page.filename,
    }).catch(error => ({ error: String(error) }));
    if (!reply?.opened) throw new Error(reply?.error ?? 'The extension did not answer');
    return `${page.refused ? 'Opened' : 'Clean copy opened'}: ${page.embedded} files embedded` + (page.failed ? `, ${page.failed} could not be fetched (left linked)` : '') + refusedNote(page.refused);
  });

  // With the clean copy on, a site that refuses it (bot protection's 403) gets the page as shown.
  const readArticle = async () => {
    if (clean) setStatus('Fetching a clean copy');
    const { doc, refused } = clean ? await cleanOrLiveDocument(location.href, proxy) : { doc: document, refused: undefined };
    const article = captureArticle(doc, location.href, false, media);
    if (!article) throw new Error('no article found on this page');
    return { ...article, refused };
  };
  const articleNote = ({ words, refused }: { words: number; refused?: string }) => (words < EXCERPT_WORDS
    ? `Only ${words} words: the site sent an excerpt, not the full article.${clean ? '' : ' Try a clean copy (options).'}`
    : `${words} words`) + refusedNote(refused);

  const articleAction = running(async () => {
    const article = await readArticle();
    if (offHere()) return '';
    downloadText(articleDocument(article), datedName(article.title, 'html'), 'text/html');
    return `Article saved: ${articleNote(article)}`;
  });
  const articleMarkdownAction = running(async () => {
    const article = await readArticle();
    if (offHere()) return '';
    downloadText(articleMarkdown(article), datedName(article.title, 'md'), 'text/markdown');
    return `Article saved as Markdown: ${articleNote(article)}`;
  });
  const copyArticleAction = running(async () => {
    const article = await readArticle();
    if (offHere()) return '';
    const here = await copyOut(articleDocument(article));
    return `Article copied${here ? '' : ' in the extension\'s window'}: ${articleNote(article)}`;
  });

  // A video's transcript as slides, the video's picture beside each paragraph: the player is moved through them.
  const slidesFile = {
    html: { type: 'text/html', write: slidesDocument },
    md: { type: 'text/markdown', write: slidesMarkdown },
  };
  const slidesAction = (format: keyof typeof slidesFile) => running(async abort => {
    setStop(() => () => abort.abort());
    const deck = await captureSlides(abort.signal, setStatus);
    if (offHere()) return '';
    downloadText(slidesFile[format].write(deck), datedName(deck.article.title, format).replace(/\.\w+$/, '-slides$&'), slidesFile[format].type);
    return `Slides saved: ${deck.slides.length}, ${deck.pictures} with the video's picture${deck.repeats ? `, ${deck.repeats} more under the picture before` : ''}`;
  });

  const chatFile = {
    md: { type: 'text/markdown', write: transcriptToMarkdown },
    html: { type: 'text/html', write: transcriptToHtml },
    json: { type: 'application/json', write: (transcript: ChatTranscript) => JSON.stringify(transcript, null, 2) },
  };
  /** The page's chat, read from where the user says (asked when "here" isn't the top); null when they cancel. */
  const readChat = async (abort: AbortController, onRow?: RowReader) => {
    // Looked for again at capture time: a site can open its chat without loading a page (Google's AI Mode),
    // and off a known site the list is a guess that needs the chat rendered.
    const site = findChatSite() ?? guessChatSite();
    if (!site) throw new Error('no message list found on this page');
    // From the message selected in, or scrolled to (chosen now, so the page moving meanwhile doesn't change it),
    // or from the top: asked where the two differ (chatStart).
    let start = chatStart(site);
    if (start) {
      setStatus(`Save chat from here (${startName(start.from)}) or the top?`);
      const answer = await ask(abort, [
        { label: 'here', title: `Save the chat from ${startName(start.from)} to its end, without loading what is before it` },
        { label: 'the top', title: 'Save the whole chat, from its first message' },
      ]);
      if (!answer) return null;
      if (answer !== 'here') start = null;
    }
    const here = start ? ' from here' : '';
    // The question answered, said so at once: the first count can be a while off (the scroll to the top).
    setStatus(`Reading chat${here}…`);
    const transcript = await captureChat(site, count => setStatus(`Reading chat${here}: ${count} messages`), start ?? undefined, onRow);
    const nested = transcript.threads ?? [];
    const said = `${here}: ${transcript.messages.length} messages`
      + (nested.length ? `, and ${nested.reduce((count, thread) => count + thread.messages.length, 0)} in ${nested.length === 1 ? 'its sub-thread' : `${nested.length} sub-threads`}` : '');
    return { transcript, said };
  };
  const chatAction = (format: keyof typeof chatFile) => running(async abort => {
    // Its pictures (their largest), videos and players go into the file as markers, fetched as it is put together
    // (saveMedia.ts). The JSON holds the chat's text as read, its pictures as the page showed them.
    const resources = new Resources(setStatus);
    const chat = format === 'json' ? await readChat(abort) : await withMedia({ resources, choices: media }, () => readChat(abort));
    if (!chat || offHere()) return '';
    const text = format === 'html' ? transcriptToHtml(chat.transcript, resources.frames) : chatFile[format].write(chat.transcript);
    const blob = await resources.assemble(text, `${chatFile[format].type};charset=utf-8`);
    if (offHere()) return '';
    downloadBlob(blob, datedName(chat.transcript.title, format));
    return `Chat saved${chat.said}` + (resources.embedded ? `, ${resources.embedded} files embedded` : '')
      + (resources.failed ? `, ${resources.failed} could not be fetched (as the page showed them)` : '');
  });
  // The chat in the site's own markup and styles, its messages copied as they show while it is read (StyledChat).
  const styledChatAction = running(async abort => {
    const styled = new StyledChat(embedMedia, setStatus, media);
    const chat = await readChat(abort, (key, row) => styled.add(key, row));
    if (!chat || offHere()) return '';
    const { transcript } = chat;
    setStatus('Copying the page');
    const page = await styled.save([{ keys: transcript.messages.map(message => message.key) },
      ...(transcript.threads ?? []).map(thread => ({ title: thread.title, keys: thread.messages.map(message => message.key) }))]);
    if (offHere()) return '';
    downloadBlob(page.blob, datedName(transcript.title, 'html').replace(/\.html$/, '-styled.html'));
    return `Styled chat saved${chat.said}, ${megabytes(page.blob.size)}, ${page.embedded} files embedded`
      + (page.failed ? `, ${page.failed} could not be fetched (left linked)` : '');
  });

  // yt-dlp on this page, its URLs kept on the page's saved item (background.ts); each step shows under logs.
  // (Also on the toolbar button's right-click menu, on any site.)
  const ytDlpAction = running(async () => {
    setStatus('yt-dlp is looking…');
    const reply: { found?: number; saved?: boolean; error?: string } | undefined =
      await chrome.runtime.sendMessage({ channel: 'yt-dlp-page' }).catch(error => ({ error: String(error) }));
    if (!reply?.found) throw new Error(reply?.error ?? 'yt-dlp found nothing');
    return `yt-dlp found ${reply.found} URL(s)${reply.saved ? ', saved on this page\'s item' : ', but could not save them'}`;
  });
  const ytDlpDownloadAction = running(async () => {
    setStatus('yt-dlp is starting the download…');
    const reply: { started?: boolean; folder?: string; error?: string } | undefined =
      await chrome.runtime.sendMessage({ channel: 'yt-dlp-page', download: true }).catch(error => ({ error: String(error) }));
    if (!reply?.started) throw new Error(reply?.error ?? 'yt-dlp could not start the download');
    return `yt-dlp is downloading into ${reply.folder} (progress under logs)`;
  });

  // X's list of posts (bookmarks, likes) scrolled to its end, every post kept as saved-items JSON. Paused,
  // the user scrolls by hand; stop & save ends it, paused or not.
  const xArchiveAction = running(async abort => {
    setStop(() => () => abort.abort());
    const archive = await archiveX(abort.signal, setStatus, undefined, pausable());
    if (offHere()) return '';
    if (!archive.items.length) throw new Error('no posts found on this page');
    const cut = archive.ended === 'error';
    downloadItems(archive.items, 'json', `x-${archive.name}${cut ? '-partial' : ''}`);
    const why = { end: 'to the end of the list', error: 'cut off: X\'s error banner stayed after every Retry', stopped: 'stopped', left: 'the page changed' }[archive.ended];
    // Where they go from here: the file is read back into the saved list, which shows them on top of its archived tab.
    return `Archived ${archive.posts} posts (${archive.withMedia} with media), ${why}: ${archive.items.length} entries. To keep them: saved → exp → From files`;
  });

  const actions: PageAction[] = [
    { group: 'Page', label: 'Save page (.html)', menuLabel: 'save html', run: savePageAction, onDial: true },
    { group: 'Page', label: 'Open clean copy', menuLabel: 'open clean copy', run: openCleanAction, onDial: true },
    { group: 'Article', label: 'Save article (.html)', menuLabel: 'html', run: articleAction, onDial: true },
    { group: 'Article', label: 'Save article (.md)', menuLabel: 'md', run: articleMarkdownAction },
    { group: 'Article', label: 'Save styled article (.html)', menuLabel: 'styled html', run: styledArticleAction },
    { group: 'Article', label: 'Copy article (.html)', menuLabel: 'copy', run: copyArticleAction },
    // Only where the page holds a video's transcript.
    ...(fit?.groups.Article?.transcript ? [
      { group: 'Article' as const, label: 'Save slides (.html)', menuLabel: 'slides', run: slidesAction('html') },
      { group: 'Article' as const, label: 'Save slides (.md)', menuLabel: 'slides md', run: slidesAction('md') },
    ] : []),
    // Where the page isn't known to be a chat (pageFit), its chat is a guess: offered in the menu only.
    { group: 'Chat', label: 'Save chat (.md)', menuLabel: 'md', run: chatAction('md'), onDial: fit?.best === 'Chat' },
    { group: 'Chat', label: 'Save chat (.html)', menuLabel: 'html', run: chatAction('html') },
    { group: 'Chat', label: 'Save chat (.json)', menuLabel: 'json', run: chatAction('json') },
    { group: 'Chat', label: 'Save styled chat (.html)', menuLabel: 'styled html', run: styledChatAction },
    ...(fit?.groups.X ? [{ group: 'X' as const, label: 'Archive these posts (.json)', menuLabel: 'archive json', run: xArchiveAction, onDial: fit.best === 'X', dialLabel: 'archive x' }] : []),
    { group: 'yt-dlp', label: YT_DLP_FIND_LABEL, menuLabel: 'find media', run: ytDlpAction, onDial: true, dialLabel: 'yt-dlp' },
    { group: 'yt-dlp', label: 'Download this page\'s video', menuLabel: 'download video', run: ytDlpDownloadAction },
  ];

  return <PageActionsContext.Provider value={{ actions, status, busy, stop, pause, choice, choose, handOff, fit, checkFit }}>{children}</PageActionsContext.Provider>;
}

export function usePageActions(): PageActionsValue {
  const value = useContext(PageActionsContext);
  if (!value) throw new Error('usePageActions needs a PageActionsProvider');
  return value;
}

/**
 * The page actions as a page agent, for the panel in the extension's window
 * (lib/agentPort.ts): plain data, and what to run by label.
 */
export interface PageActionsAgent {
  actions: Omit<PageAction, 'run'>[];
  status: string;
  busy: boolean;
  canStop: boolean;
  /** Whether the running action is paused; null when it can't be. */
  paused: boolean | null;
  /** Absent from a window with no page to act on. */
  choice?: PageActionChoice | null;
  handOff: PageActionsValue['handOff'];
  fit: PageFit | null;
  run: (label: string) => void;
  stop: () => void;
  setPaused: (paused: boolean) => void;
  choose?: (answer: string | null) => void;
  checkFit: () => void;
}

/** In the page: this page's actions as an agent. */
export function usePageActionsAgent(): PageActionsAgent {
  const { actions, status, busy, stop, pause, choice, choose, handOff, fit, checkFit } = usePageActions();
  const current = useRef({ actions, stop, pause });
  current.current = { actions, stop, pause };
  const run = useCallback((label: string) => current.current.actions.find(action => action.label === label)?.run(), []);
  const stopNow = useCallback(() => current.current.stop?.(), []);
  const setPaused = useCallback((paused: boolean) => current.current.pause?.setPaused(paused === true), []);
  const described = actions.map(({ run: _run, ...action }) => action);
  const key = JSON.stringify(described);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the actions change only when what describes them does
  const stable = useMemo(() => described, [key]);
  const paused = pause?.paused ?? null;
  return useMemo(() => ({ actions: stable, status, busy, canStop: !!stop, paused, choice, handOff, fit, run, stop: stopNow, setPaused, choose, checkFit }),
    [stable, status, busy, stop, paused, choice, handOff, fit, run, stopNow, setPaused, choose, checkFit]);
}

/** In the extension's window: the page actions of the tab, from its agent. */
export function PageActionsFromAgent({ agent, children }: { agent: PageActionsAgent; children: React.ReactNode }) {
  const value = useMemo<PageActionsValue>(() => ({
    actions: agent.actions.map(action => ({ ...action, run: () => agent.run(action.label) })),
    status: agent.status,
    busy: agent.busy,
    stop: agent.canStop ? agent.stop : null,
    pause: agent.paused === null ? null : { paused: agent.paused, setPaused: agent.setPaused },
    choice: agent.choice ?? null,
    choose: agent.choose ?? (() => {}),
    handOff: null,
    fit: agent.fit,
    checkFit: agent.checkFit,
  }), [agent]);
  // What the page could not copy (it isn't focused while the window is), the window copies.
  const copied = useRef(agent.handOff?.serial);
  useEffect(() => {
    if (!agent.handOff || agent.handOff.serial === copied.current) return;
    copied.current = agent.handOff.serial;
    void copyText(agent.handOff.text).catch(() => {});
  }, [agent.handOff]);
  return <PageActionsContext.Provider value={value}>{children}</PageActionsContext.Provider>;
}
