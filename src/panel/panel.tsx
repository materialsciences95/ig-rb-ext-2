// The panel in a window of the extension's own (extension-window-plan.md): no site can
// reach it, lay anything over it or close it, and it stays open across pages. It shows
// the active tab of the browser window used last, talking to that tab's page agents
// over a port (lib/agentPort.ts). On a tab whose site is off it still shows the library.

import { useEffect, useMemo, useState } from 'react';
import { mountWindowPanel } from '../mountPanel';
import { useRemoteAgents } from '../lib/agentPort';
import { actionOpensPopup, missingApis, requestSiteAccess } from '../../packages/browser-guard/src/browsers';
import { WindowTabContext } from '../lib/panelWindow';
import { pageKey } from '../lib/youtube';
import { useTheme } from '../context/ThemeContext';
import { GalleryProvider } from '../context/GalleryContext';
import type { GalleryAgent } from '../context/GalleryAgent';
import { CaptureProvider } from '../context/CaptureContext';
import type { CaptureAgent } from '../context/CaptureAgent';
import { PageActionsFromAgent } from '../context/PageActionsContext';
import type { PageActionsAgent } from '../context/PageActionsContext';
import { GalleryPanel } from '../components/GalleryPanel';
import { CapturePanel } from '../components/CapturePanel';
import { TextButton } from '../components/Button';
import { LinkQueue } from '../components/LinkQueue';
import { useUiState } from '../lib/uiState';
import { showTab } from '../lib/goToTab';

interface Tab {
  id: number | null;
  url: string;
  /** The page's title, which the window's "from" line names. */
  title?: string;
}
const NO_TAB: Tab = { id: null, url: '' };

const hostOf = (url: string) => /^https?:/.test(url) ? new URL(url).hostname : null;

/**
 * The active tab of the normal browser window focused last (this one is a popup), as
 * it changes; and how many pages it has loaded, so the port connects again to each.
 * Opened by the toolbar button (the popup build), or where the browser tells extensions
 * nothing of its windows: the active tab of the window this page is in.
 */
function useFollowedTab(): [Tab, number] {
  const [tab, setTab] = useState<Tab>(NO_TAB);
  const [loads, setLoads] = useState(0);
  useEffect(() => {
    let windowId: number | undefined;
    let tabId: number | undefined;
    const windows = !actionOpensPopup() && typeof chrome.windows?.getLastFocused === 'function';
    const show = async () => {
      if (windows && windowId === undefined) return;
      const [active] = await chrome.tabs.query(windows ? { active: true, windowId } : { active: true, currentWindow: true });
      tabId = active?.id;
      setTab(active?.id !== undefined ? { id: active.id, url: active.url ?? '', title: active.title } : NO_TAB);
    };
    const follow = async (id: number) => {
      if (id === chrome.windows.WINDOW_ID_NONE) return;
      const win = await chrome.windows.get(id).catch(() => null);
      if (win?.type !== 'normal') return;
      windowId = id;
      await show();
    };
    const activated = (info: chrome.tabs.TabActiveInfo) => { if (!windows || info.windowId === windowId) void show(); };
    const updated = (id: number, change: chrome.tabs.TabChangeInfo, updatedTab: chrome.tabs.Tab) => {
      if (id !== tabId || !(change.url || change.status === 'complete' || change.title)) return;
      setTab({ id, url: updatedTab.url ?? '', title: updatedTab.title });
      if (change.status === 'complete') setLoads(count => count + 1);
    };
    const moved = () => void show();
    const focused = (id: number) => void follow(id);
    if (windows) void chrome.windows.getLastFocused({ windowTypes: ['normal'] }).then(win => { if (win.id !== undefined) void follow(win.id); }, () => {});
    else void show().catch(() => {});
    // Each event a browser may lack: the tab is then the one shown when this opened.
    if (windows) chrome.windows.onFocusChanged?.addListener(focused);
    chrome.tabs.onActivated?.addListener(activated);
    chrome.tabs.onUpdated?.addListener(updated);
    chrome.tabs.onRemoved?.addListener(moved);
    chrome.tabs.onAttached?.addListener(moved);
    return () => {
      if (windows) chrome.windows.onFocusChanged?.removeListener(focused);
      chrome.tabs.onActivated?.removeListener(activated);
      chrome.tabs.onUpdated?.removeListener(updated);
      chrome.tabs.onRemoved?.removeListener(moved);
      chrome.tabs.onAttached?.removeListener(moved);
    };
  }, []);
  return [tab, loads];
}

/** The hosts the extension is turned on for (background.ts keeps them). */
function useActiveSites(): string[] {
  const [sites, setSites] = useState<string[]>([]);
  useEffect(() => {
    const read = () => void chrome.storage.local.get('activeSites').then(({ activeSites }) => setSites(Array.isArray(activeSites) ? activeSites : []));
    const changed = (changes: Record<string, chrome.storage.StorageChange>, area: string) => { if (area === 'local' && 'activeSites' in changes) read(); };
    read();
    chrome.storage.onChanged.addListener(changed);
    return () => chrome.storage.onChanged.removeListener(changed);
  }, []);
  return sites;
}

// How long the page may take to answer before the window offers to connect again.
const STUCK_MS = 3000;

/**
 * Whether the tab's page hasn't answered for a while though its site is on: a page
 * whose content script an extension reload cut off, or one loaded before it was on.
 */
function useStuck(waiting: boolean, tab: Tab): boolean {
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    setStuck(false);
    if (!waiting) return;
    const timer = window.setTimeout(() => setStuck(true), STUCK_MS);
    return () => clearTimeout(timer);
  }, [waiting, tab.id, tab.url]);
  return stuck;
}

// Without a page to scan (its site off, or not answering yet): the library still shows.
const detachedGallery = (page: string): GalleryAgent => ({ page, logs: [], foundOn: {}, saveShortcuts: 0, scanned: { count: 0, urls: [] }, scan: () => {}, forget: () => {}, addLog: () => {} });
const NO_PAGE_ACTIONS: PageActionsAgent = { actions: [], status: '', busy: false, canStop: false, paused: null, handOff: null, fit: null, run: () => {}, stop: () => {}, setPaused: () => {}, checkFit: () => {} };

function WindowPanel() {
  const [tab, loads] = useFollowedTab();
  const sites = useActiveSites();
  const { colors } = useTheme();
  const host = hostOf(tab.url);
  const on = !!host && sites.includes(host);
  // Turning on or reconnecting connects again (after the port's tries ran out), as a page load does.
  const [reconnects, setReconnects] = useState(0);
  const agents = useRemoteAgents(on ? tab.id : null, loads + reconnects);
  const page = tab.url ? pageKey(tab.url) : '';
  const detached = useMemo(() => detachedGallery(page), [page]);
  useEffect(() => { document.body.style.background = colors.panelBg; }, [colors.panelBg]);
  useEffect(() => { document.title = host ? `Gallery Collector · ${host}` : 'Gallery Collector'; }, [host]);

  const capture = agents?.capture as CaptureAgent | undefined;
  const gallery = agents?.gallery as GalleryAgent | undefined;
  const pageActions = agents?.pageActions as PageActionsAgent | undefined;
  const stuck = useStuck(on && !agents, tab);
  // Turning on (again) puts the extension into the site's open tabs: a new copy replaces one that stopped answering.
  // Safari grants access to the site's pages at the user's word: asked in this click first.
  // A failure is said: in the popup build the browser's extension APIs are partial, and its console is out of reach on a phone.
  const [failure, setFailure] = useState('');
  const setSite = async (turnedOn: boolean) => {
    const reply = await chrome.runtime.sendMessage({ channel: 'site', host, on: turnedOn });
    if (reply?.error) throw new Error(reply.error);
    if (turnedOn) setReconnects(count => count + 1);
  };
  const failed = (error: unknown) => setFailure(error instanceof Error ? error.message : String(error));
  const turnOn = () => {
    if (!host) return;
    setFailure('');
    // A browser without the permissions API grants access at install (host_permissions).
    void (chrome.permissions ? requestSiteAccess(host) : Promise.resolve(true)).then(granted => granted ? setSite(true) : failed(`No access to ${host}`)).catch(failed);
  };
  // The popup is where a site is turned off too: its build's toolbar button opens it, and no click reaches the worker.
  const popup = useMemo(actionOpensPopup, []);
  const turnOff = () => void setSite(false).catch(failed);
  const lacking = useMemo(() => popup ? missingApis() : [], [popup]);
  // Open beside the panel (⋯ → Queue), the queue is there: not here a second time.
  const [queueInPanel] = useUiState('queueInPanel');
  const notice = !host ? 'This tab shows no web page.'
    : !on ? <>Not on for {host}. <TextButton onClick={turnOn} title={`Turn the extension on for ${host}`}>turn on</TextButton></>
    : stuck ? <>The page isn't answering. <TextButton onClick={turnOn} title="Put the extension into the page again">reconnect</TextButton></>
    : !agents ? `Connecting to ${host}…`
    : popup ? <>On for {host}. <TextButton onClick={turnOff} title={`Turn the extension off for ${host}`}>turn off</TextButton></> : null;
  const goToTab = () => { if (tab.id !== null) void showTab(tab.id).catch(failed); };
  const status = { padding: '6px 12px', fontSize: 12, color: colors.textSecondary, borderBottom: `1px solid ${colors.headerBorder}` };

  return <WindowTabContext.Provider value={tab}>
    <div style={{ position: 'fixed', inset: 0, display: 'flex', flexDirection: 'column', pointerEvents: 'auto' }}>
      {/* Which tab the window shows and scans (the active one of the window used last), and a way to it. */}
      {host && tab.id !== null && <div className="pixel-text" style={{ ...status, display: 'flex', alignItems: 'center', gap: 6 }}>
        <span title={tab.url} style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>From: {tab.title || host}</span>
        <TextButton onClick={goToTab} title={`Switch to the tab this window shows: ${tab.url}`}>go to tab</TextButton>
      </div>}
      {notice && <div role="status" className="pixel-text" style={status}>{notice}</div>}
      {failure && <div role="alert" className="pixel-text" style={status}>Failed: {failure}</div>}
      {/* Where the page's queue can't be (no web page of ours: a new tab, another extension's page), it is here. */}
      {!host && tab.id !== null && !queueInPanel && <div style={{ borderBottom: `1px solid ${colors.headerBorder}` }}><LinkQueue embedded /></div>}
      {lacking.length > 0 && <details className="pixel-text" style={status}>
        <summary>This browser lacks {lacking.length} of the extension's APIs</summary>
        {lacking.map(api => <div key={api}>{api}</div>)}
      </details>}
      <div style={{ position: 'relative', flex: 1, minHeight: 0 }}>
        <PageActionsFromAgent agent={pageActions ?? NO_PAGE_ACTIONS}>
          {capture
            ? <CaptureProvider agent={capture}><CapturePanel onClose={() => window.close()} /></CaptureProvider>
            : <GalleryProvider agent={gallery ?? detached}><GalleryPanel onClose={() => window.close()} /></GalleryProvider>}
        </PageActionsFromAgent>
      </div>
    </div>
  </WindowTabContext.Provider>;
}

// A popup takes its size from its page, and this one's content is laid over it (position: fixed): given here.
if (actionOpensPopup()) document.documentElement.style.cssText = 'width: 380px; height: 600px; max-width: 100vw; max-height: 100vh';
mountWindowPanel(<WindowPanel />);
