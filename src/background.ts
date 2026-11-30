import { SAVED_ID, tabIndexOf } from './lib/library/tabIndex';
import type { TabIndex } from './lib/library/tabIndex';
import { applyAction, ARCHIVED_ID, archiveAtOf, archiveIndexOf, emptyLibrary, groupedByPost, hashKey, linkedItem, migrate, REVISION_KEY, savedId, toArchive } from './lib/library/model';
import type { ArchiveEntry } from './lib/library/model';
import type { LibraryAction, LibraryChange, LibraryItem, LibraryState, LibrarySync } from './lib/library/model';
import { loadArchive, loadBackups, loadLibrary, saveArchive, saveBackups, saveLibrary } from './lib/library/store';
import { expiredUrl, parseKeywords } from './lib/library/export';
import { matchesText } from './lib/library/filter';
import type { LibraryBackup } from './lib/library/store';
import { ruleUrl, siteRule } from './lib/siteRules';
import { FONTS } from './lib/fonts';
import { showTab, tabShowing } from './lib/goToTab';
import { addingNote, atAfterDropping, linksIn, QUEUE_AT_KEY, QUEUE_KEY, queuedWith, READER_ID_DEFAULT, READER_REQUEST, readerUrl, stepTo } from './lib/linkQueue';
import type { QueueAdding, QueuedLink } from './lib/linkQueue';
import { isLocalHost, reachableFrom } from './lib/localHost';
import { siteActivation } from '../packages/browser-guard/src/siteActivation';
import type { SiteScript } from '../packages/browser-guard/src/siteActivation';
import { anonymousMediaRule, fetchForPage, installSessionRules, localMediaBlockRules } from '../packages/browser-guard/src/extensionRequests';
import { fromExtensionPage, fromOwnExtension, webUrl } from '../packages/browser-guard/src/senders';
import { trustedGet, trustedSet } from '../packages/browser-guard/src/trustedStore';
import { actionOpensPopup, extensionHost, onSafari, requestSiteAccess } from '../packages/browser-guard/src/browsers';
import { pageKey, youTubeId, youTubePage, youTubeStreams, youTubeThumbnail } from './lib/youtube';
import { sourceOf } from '../packages/browser-guard/src/guardLog';
import { injectPageResponseTap } from '../packages/browser-guard/src/pageResponses';
import { API_MEDIA_NEEDLE, API_MEDIA_MAX_LENGTH } from './lib/cdnLookup';
import { TIKTOK_API_NEEDLE } from './lib/tiktok';
import type { GuardEvent } from '../packages/browser-guard/src/guardLog';
// The code the guard log can show (only the worker carries it, not pages): see 'guard-code'.
import backgroundSource from './background.ts?raw';
import localNetworkSource from '../packages/browser-guard/src/localNetwork.ts?raw';
import pageHostSource from '../packages/browser-guard/src/pageHost.ts?raw';
import extensionRequestsSource from '../packages/browser-guard/src/extensionRequests.ts?raw';
import thumbnailSaverSource from './components/ThumbnailSaver.tsx?raw';
import galleryAgentSource from './context/GalleryAgent.tsx?raw';

// Recent changes kept in memory, so tabs that are a little behind get only what
// they missed. Older tabs (or any tab after a worker restart) get the full state.
const CHANGE_LOG_LIMIT = 500;

let library: LibraryState | null = null;
const changeLog: LibraryChange[] = [];

function syncReply(state: LibraryState, since: unknown, lite = false): LibrarySync {
  const reply = changesSince(state, since);
  if (!lite) return reply;
  // A tab without a panel: the library without the saved and blocked lists, and their index
  // (tabIndex.ts) whenever it may have changed.
  if ('state' in reply) return { state: { ...state, saved: [], blocked: [] }, index: tabIndexNow(state).index };
  return reply.changes.some(change => !LEAVES_INDEX.has(change.action.type)) ? { ...reply, index: tabIndexNow(state).index } : reply;
}

function changesSince(state: LibraryState, since: unknown): LibrarySync {
  if (since === state.revision) return { changes: [] };
  const oldest = changeLog[0]?.revision;
  if (typeof since === 'number' && oldest !== undefined && oldest <= since + 1 && since < state.revision) {
    return { changes: changeLog.filter(change => change.revision > since) };
  }
  return { state };
}

// Actions that change neither which items are saved nor what is blocked (a collect only fills in an Instagram post's details).
const LEAVES_INDEX = new Set<LibraryAction['type']>(['collect', 'dimensions', 'clearDetected', 'archiveTouched']);
// The index tabs without a panel are sent, and the saved items' ids by hash, for the lists it was made of.
let tabIndex: { saved: LibraryItem[]; blocked: string[] | undefined; index: TabIndex; ids: Map<string, string> } | null = null;
function tabIndexNow(state: LibraryState) {
  if (tabIndex?.saved !== state.saved || tabIndex.blocked !== state.blocked) {
    const index = tabIndexOf(state.saved, state.blocked ?? []);
    tabIndex = { saved: state.saved, blocked: state.blocked, index, ids: new Map(index.saved.map((entry, at) => [entry[0], state.saved[at].id!])) };
  }
  return tabIndex;
}
/** An action a tab without the saved items sent: its stand-in id (SAVED_ID and a hash) turned back into the item's own. */
function withOwnId(state: LibraryState, action: LibraryAction): LibraryAction {
  if (!('id' in action) || typeof action.id !== 'string' || !action.id.startsWith(SAVED_ID)) return action;
  return { ...action, id: tabIndexNow(state).ids.get(action.id.slice(SAVED_ID.length)) ?? action.id };
}

interface LibraryRequest {
  /** A tab's action; or the worker's own, worked out from the library as it is when their turn comes. */
  action?: LibraryAction | ((state: LibraryState) => LibraryAction[]);
  since: unknown;
  /** A tab without a panel: it is sent the saved list's index, not its items (syncReply). */
  lite?: boolean;
  respond: (reply: object) => void;
}

// All tabs send operations here, never whole-list writes. Requests that arrive
// while a write is in progress are applied together and saved in one write
// (group commit), so a burst of saves costs one or two writes, not one each.
// Tabs send the revision they have (`since`) and get back only what changed after it.
let pending: LibraryRequest[] = [];
let flushing = false;

// Which version of the extension last wrote the library (chrome.storage), and how many
// backups of it are kept: one is taken before a new version first writes it (`loadOnce`).
const BUILT_WITH_KEY = 'libraryBuiltWith';
const BACKUPS_KEPT = 3;

/**
 * The stored library, read once per worker. A version of the extension that hasn't written it
 * yet (an update, a rebuild of a new version) first keeps a copy of what is saved (with the
 * archive and the blocked list) as it was: a bug in it can't take the saved list with it.
 */
async function loadOnce(): Promise<LibraryState> {
  const stored = await loadLibrary();
  const version = chrome.runtime.getManifest?.().version;
  const builtWith: string | undefined = version && (await chrome.storage.local.get(BUILT_WITH_KEY))[BUILT_WITH_KEY];
  if (version && builtWith !== version) {
    // The queue of links goes into the copy too: a bug in the new version can't take it either.
    const kept = await chrome.storage.local.get([QUEUE_KEY, QUEUE_AT_KEY]);
    const queue = Array.isArray(kept[QUEUE_KEY]) ? kept[QUEUE_KEY] as QueuedLink[] : [];
    if (stored?.saved?.length || stored?.archived || queue.length) {
      const backup: LibraryBackup = { version: builtWith ?? 'earlier', before: version, at: Date.now(),
        saved: stored?.saved ?? [], archive: await loadArchive(), blocked: stored?.blocked ?? [],
        queue, queueAt: typeof kept[QUEUE_AT_KEY] === 'string' ? kept[QUEUE_AT_KEY] as string : '' };
      // No backup, no going on: the new version must not write over the only copy.
      await saveBackups([...(await loadBackups()), backup].slice(-BACKUPS_KEPT));
    }
    await chrome.storage.local.set({ [BUILT_WITH_KEY]: version });
  }
  const state = migrate(stored ?? emptyLibrary());
  // Saved before groups were kept (4.76.0): a post's items may be split between the list and its archive.
  if (stored && stored.version < 4 && stored.archived) {
    const archived = await loadArchive();
    const all = groupedByPost([...state.saved, ...archived]);
    await saveArchive(all.slice(state.saved.length));
    return { ...state, saved: all.slice(0, state.saved.length) };
  }
  return state;
}

// Read once, however many ask at the same time (a backup is taken once).
let loading: Promise<LibraryState> | null = null;
const libraryNow = async () => library ?? (library = await (loading ??= loadOnce().finally(() => { loading = null; })));

// Past how many saved items the oldest are archived: the user's setting (the saved list's
// menu), kept in chrome.storage as every setting is. Lowered, it archives at once.
const ARCHIVE_AT_KEY = 'archiveAt';
let archiveAt: number | null = null;
const archiveAtNow = async () => archiveAt ??= archiveAtOf((await chrome.storage.local.get(ARCHIVE_AT_KEY))[ARCHIVE_AT_KEY]);
// Items from files are archived as they come, but those whose URL contains one of re-dl's
// keywords (the user's setting) stay, for re-dl to list and pages to replace.
const KEYWORDS_KEY = 'replaceKeywords';
let keywords: string[] | null = null;
const keywordsNow = async () => keywords ??= parseKeywords(String((await chrome.storage.local.get(KEYWORDS_KEY))[KEYWORDS_KEY] ?? ''));
const forReplacing = (words: string[]) => (item: LibraryItem) => !!expiredUrl(item, words);
/** What to archive now, as the settings are. */
const archiveIds = async (state: LibraryState) => toArchive(state, await archiveAtNow(), forReplacing(await keywordsNow()));
chrome.storage.onChanged?.addListener((changes, area) => {
  if (area !== 'local' || !(ARCHIVE_AT_KEY in changes || KEYWORDS_KEY in changes)) return;
  if (ARCHIVE_AT_KEY in changes) archiveAt = archiveAtOf(changes[ARCHIVE_AT_KEY].newValue);
  if (KEYWORDS_KEY in changes) keywords = parseKeywords(String(changes[KEYWORDS_KEY].newValue ?? ''));
  void (async () => {
    // New keywords bring back the archived imports they name; the flush archives what no keyword names any more.
    const named = KEYWORDS_KEY in changes ? (await archiveNow()).filter(forReplacing(keywords!)).map(item => item.id!) : [];
    await applyOwn(() => [...named.length ? [{ type: 'restore' as const, ids: named, keepImported: true }] : [], { type: 'archive', ids: [] }]);
  })();
});

// The archived saved items (model.ts ARCHIVE_AT), read when first needed.
let archive: LibraryItem[] | null = null;
// The archive's index for tabs (model.ts archivedLookup), and its ids by hash, for the archive read last.
let archiveIndex: { of: LibraryItem[]; entries: ArchiveEntry[]; ids: Map<string, string> } | null = null;
async function archiveIndexNow() {
  const items = await archiveNow();
  if (archiveIndex?.of !== items) {
    const entries = archiveIndexOf(items);
    archiveIndex = { of: items, entries, ids: new Map(entries.map((entry, at) => [entry[0], items[at].id!])) };
  }
  return archiveIndex;
}
/** An id as a tab names it: an archived item's (ARCHIVED_ID and a hash) is turned back into the item's own. */
const ownId = async (id: string) => id.startsWith(ARCHIVED_ID) ? (await archiveIndexNow()).ids.get(id.slice(ARCHIVED_ID.length)) ?? id : id;
// Whether this worker has looked at what to archive since it started (once, then on changes).
let archiveChecked = false;
const archiveNow = async () => archive ??= await loadArchive();

/** Whether the page a `link` would make its item is another saved item's, in the saved list or the archive. */
async function linkTaken(state: LibraryState, action: Extract<LibraryAction, { type: 'link' }>): Promise<boolean> {
  const id = await ownId(action.id);
  const archived = await archiveNow();
  const held = state.saved.find(item => item.id === id) ?? archived.find(item => item.id === id);
  const isTaken = (other: string) => other !== id && [...state.saved, ...archived].some(item => item.id === other);
  const linked = held && linkedItem(held, action.linkUrl, !!action.chosen, isTaken);
  return !!linked && linked.id !== held!.id && isTaken(linked.id!);
}

async function flush(): Promise<void> {
  flushing = true;
  while (pending.length) {
    const batch = pending;
    pending = [];
    try {
      const before = await libraryNow();
      let state = before;
      const changes: LibraryChange[] = [];
      // What this batch puts in the archive, takes out of it, or whether it empties it.
      const archivedNow: LibraryItem[] = [];
      const restored = new Set<string>();
      // What this batch takes out of the archive for good (Clear: everything, or the imported items).
      let dropped: ((item: LibraryItem) => boolean) | null = null;
      let check = !archiveChecked; // the settings or a new start: whether to archive, though nothing else changed
      // Archived items given new data, by their id as it was.
      const updatedInArchive = new Map<string, LibraryItem>();
      const apply = (action: LibraryAction) => {
        const next = applyAction(state, action);
        if (next === state) return;
        // Tabs replay a collect without the blocked list (those without a panel hold none): logged without what it blocks.
        const blocked = action.type === 'collect' && state.blocked?.length ? new Set(state.blocked) : null;
        // An archive is logged with the count it leaves, which a tab without the saved items can't work out.
        changes.push({ revision: next.revision, action: blocked && action.type === 'collect' ? { ...action, added: action.added.filter(item => !blocked.has(item.mediaUrl)) }
          : action.type === 'archive' ? { ...action, archived: next.archived ?? 0 } : action });
        state = next;
      };
      for (const { action: requested } of batch) {
        for (const named of typeof requested === 'function' ? requested(state) : requested ? [requested] : []) {
          const asked = withOwnId(state, named);
          const action: LibraryAction = asked.type === 'collect' || asked.type === 'save' ? { ...asked, at: Date.now() } : asked;
          if (action.type === 'restore' && 'ids' in action) {
            // A tab names them; every tab is sent them, so each copy of the library stays the same.
            const ids = new Set(await Promise.all(action.ids.map(ownId)));
            const items = (await archiveNow()).filter(item => ids.has(item.id!) && !restored.has(item.id!));
            items.forEach(item => restored.add(item.id!));
            apply({ type: 'restore', items: action.keepImported ? items : items.map(({ imported, ...item }) => item) });
            continue;
          }
          if (action.type === 'unsave' && state.archived && !state.saved.some(item => item.id === action.id)) {
            // Removed from a card the archive's index marked saved: out of the archive.
            const id = await ownId(action.id);
            if ((await archiveNow()).some(item => item.id === id && !restored.has(id))) {
              const earlier: ((item: LibraryItem) => boolean) | null = dropped;
              dropped = (item: LibraryItem): boolean => item.id === id || !!earlier?.(item);
              apply({ type: 'unsave', id, archived: (await archiveNow()).filter(item => !dropped!(item)).length });
              continue;
            }
          }
          // A link (`link`) never makes an item the page another saved item is, archived or not (model.ts checks the saved list).
          if (action.type === 'link' && await linkTaken(state, action)) continue;
          if ((action.type === 'refresh' || action.type === 'update' || action.type === 'link') && action.id.startsWith(ARCHIVED_ID)) {
            // New data for an archived item (yt-dlp from its card, its source found, say): it gets
            // it in the archive, and stays there; pulling it out is the user's (the archived tab).
            // The saved list's own rules make the change, on the item alone. But a new link found
            // for it (`link`) brings it back to the saved list with that link (the owner: "update the
            // archived ones/pull them out").
            const id = await ownId(action.id);
            const held = updatedInArchive.get(id) ?? (await archiveNow()).find(item => item.id === id);
            const scratch = held && { ...state, saved: [held] };
            const next = scratch && applyAction(scratch, { ...action, id });
            if (action.type === 'link' && held && next?.saved[0] && next.saved[0].linkUrl !== held.linkUrl && !restored.has(id)) {
              restored.add(id);
              updatedInArchive.delete(id);
              apply({ type: 'restore', items: [next.saved[0]] });
              continue;
            }
            if (next && next !== scratch && next.saved[0]) {
              updatedInArchive.set(id, next.saved[0]);
              apply({ type: 'archiveTouched' });
            }
            continue;
          }
          if ((action.type === 'save' || action.type === 'import') && state.archived) {
            // Saved again, an archived item comes back first, and the save merges into it: the same page, or
            // the same video's file saved from another link (model.ts `sameVideo`, the new link winning).
            const ids = new Set(action.items.map(item => item.id ?? savedId(item)));
            const videoFiles = new Set(action.items.filter(item => item.isVideo).map(item => item.mediaUrl));
            const items = (await archiveNow()).filter(item => (ids.has(item.id!) || (item.isVideo && videoFiles.has(item.mediaUrl))) && !restored.has(item.id!));
            items.forEach(item => restored.add(item.id!));
            if (items.length) apply({ type: 'restore', items });
          }
          if (action.type === 'clearSaved') {
            dropped = action.imported ? item => !!item.imported : () => true;
            // Every tab is told how many archived items are left.
            const left = action.imported ? (await archiveNow()).filter(item => !item.imported).length : 0;
            apply({ ...action, archived: left });
            continue;
          }
          // What leaves the saved list for the archive goes into it with this batch's write. An
          // empty one only asks to look again (the settings changed).
          if (action.type === 'archive') {
            if (!action.ids.length) { check = true; continue; }
            const leaving = new Set(action.ids);
            archivedNow.push(...state.saved.filter(item => leaving.has(item.id!)));
          }
          apply(action);
        }
      }
      // Items from files, and past its limit the saved list's oldest, go to the archive. Only
      // when the saved list changed (Auto's collects change the detected list alone), the
      // settings did, or once a start.
      const ids = state.saved !== before.saved || check ? await archiveIds(state) : [];
      archiveChecked = true;
      if (ids.length) {
        const leaving = new Set(ids);
        archivedNow.push(...state.saved.filter(item => leaving.has(item.id!)));
        apply({ type: 'archive', ids });
      }
      if (state !== before) {
        const current = await archiveNow();
        // Archived items are written before the library leaves them out, and taken out of the
        // archive (restored, or cleared) only after the library has done it: a failed write loses
        // none. A restored item archived again in the same batch stays; a Clear takes only what
        // was archived before it.
        const added = new Set(archivedNow.map(item => item.id));
        const withUpdates = (items: LibraryItem[]) => updatedInArchive.size ? items.map(item => updatedInArchive.get(item.id!) ?? item) : items;
        if (archivedNow.length || updatedInArchive.size) await saveArchive(withUpdates([...current.filter(item => !added.has(item.id)), ...archivedNow]));
        try {
          await saveLibrary(state); // on failure none of the batch applies and every tab in it sees the error
        } catch (error) {
          archive = null; // read again: what was written of it stands
          throw error;
        }
        archive = withUpdates([...current.filter(item => !added.has(item.id) && !restored.has(item.id!) && !dropped?.(item)), ...archivedNow]);
        if (dropped || restored.size) await saveArchive(archive);
        library = state;
        changeLog.push(...changes);
        changeLog.splice(0, changeLog.length - CHANGE_LOG_LIMIT);
        // Only the revision is broadcast; each tab pulls the changes when it is visible.
        chrome.storage.local.set({ [REVISION_KEY]: state.revision }).catch(() => {});
      }
      for (const request of batch) request.respond(syncReply(state, request.since, request.lite));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      for (const request of batch) request.respond({ error: message });
    }
  }
  flushing = false;
}

/**
 * What no tab is sent with the library, read when the user asks (read only): the archive,
 * newest first a page at a time or all of it (for exports), and the backups.
 */
async function archiveReply(message: { op?: unknown; offset?: unknown; limit?: unknown; index?: unknown; ids?: unknown; text?: unknown }): Promise<object> {
  const live = new Set((await libraryNow()).saved.map(item => item.id));
  // An item restored whose archive write failed is the saved list's.
  const archived = (await archiveNow()).filter(item => !live.has(item.id));
  switch (message.op) {
    case 'page': {
      const offset = Math.max(0, Number(message.offset) || 0);
      const limit = Math.min(200, Math.max(1, Number(message.limit) || 50));
      // What the search field matches (filter.ts); a tab's text, kept short.
      const text = typeof message.text === 'string' ? message.text.slice(0, 500) : '';
      const matching = text.trim() ? archived.filter(item => matchesText(item, text)) : archived;
      return { items: [...matching].reverse().slice(offset, offset + limit), total: matching.length };
    }
    case 'all': return { items: archived };
    // What a tab looks archived items up in, and the items a tab names (a page showed them).
    case 'index': return { entries: (await archiveIndexNow()).entries.filter((_, at) => !live.has(archiveIndex!.of[at].id)) };
    case 'items': {
      const ids = new Set(await Promise.all((Array.isArray(message.ids) ? message.ids : []).slice(0, 200).map(id => ownId(String(id)))));
      return { items: archived.filter(item => ids.has(item.id!)).map(item => ({ ...item, id: `${ARCHIVED_ID}${hashKey(item.id!)}` })) };
    }
    case 'backups': return { backups: (await loadBackups()).map(({ version, before, at, saved, archive, queue }, index) =>
      ({ index, version, before, at, count: saved.length + archive.length, queue: queue?.length ?? 0 })) };
    // A backup's queue of links and the link it was at, to put back (the saved list's menu).
    case 'backupQueue': {
      const backup = (await loadBackups())[Number(message.index)];
      return backup ? { queue: backup.queue ?? [], at: backup.queueAt ?? '' } : { error: 'No such backup' };
    }
    case 'backup': {
      const backup = (await loadBackups())[Number(message.index)];
      return backup ? { items: [...backup.archive, ...backup.saved], blocked: backup.blocked } : { error: 'No such backup' };
    }
    default: return { error: 'Unknown request' };
  }
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (!fromOwnExtension(sender) || message?.channel !== 'media-archive') return;
  archiveReply(message).then(respond, error => respond({ error: String(error) }));
  return true;
});

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (!fromOwnExtension(sender) || message?.channel !== 'media-library') return;
  pending.push({ action: message.action, since: message.since, lite: message.lite === true, respond });
  if (!flushing) void flush();
  return true;
});

/** Has the library take actions of the worker's own, in line with the tabs' requests; resolves to whether they were stored. */
const applyOwn = (actions: (state: LibraryState) => LibraryAction[]) => new Promise<boolean>(resolve => {
  pending.push({ action: actions, since: undefined, respond: reply => resolve(!('error' in reply)) });
  if (!flushing) void flush();
});

// The extension runs on a site only once the user turns it on there, with the toolbar
// button: until then no page gets a script, an element or a listener of it. Turned on,
// a site's pages get the panel (Instagram's own engine on Instagram; on X also the
// page-world script that reads its API for video addresses) until the button turns it
// off again, across restarts. Content scripts registered for the site do it, so every
// tab and every later page of the site has it, and no other site does. The sites are
// kept in storage, and the registered scripts made to match it whenever the worker
// starts (an extension reload or update can drop them): browser-guard's siteActivation.
function siteScripts(host: string): SiteScript[] {
  const matches = [`*://${host}/*`]; // any port
  const scripts: SiteScript[] = [{ matches, runAt: 'document_idle', js: [/(^|\.)instagram\.com$/.test(host) ? 'content.js' : 'gallery-content.js'] }];
  if (/(^|\.)(x|twitter)\.com$/.test(host)) scripts.push({ matches, runAt: 'document_start', world: 'MAIN', js: ['tw-interceptor.js'] });
  return scripts;
}

// Every tab asked for, the site's picked here: a browser with part of the tabs API may not filter by address.
const tabsOf = async (host: string) => (await chrome.tabs.query({})).filter(tab => hostnameOf(tab.url) === host);

// The popup build (scripts/orion.mjs: Orion on a phone) is for a browser whose extension APIs
// are partial and can't be tried here. It has no window of the extension's own (the toolbar
// button opens panel.html as a popup instead), and its scripts aren't registered: the worker
// puts them into each page of a site turned on as the page loads.
const popupBuild = actionOpensPopup();
/** Whether the panel can live in a window of the extension's own. */
const hasPanelWindow = !popupBuild && typeof chrome.windows?.create === 'function';
if (!hasPanelWindow) void chrome.storage.local.set({ panelHome: 'page' });

/** An API call a browser may lack or refuse, where nothing depends on it (the button's badge). */
const quietly = (call: () => unknown) => Promise.resolve().then(call).catch(() => {});

/** Puts a site's scripts into a tab's page now. Late there, the page-world script still catches what loads from now on. */
function putInto(tabId: number, scripts: SiteScript[]): void {
  for (const script of [...scripts].reverse()) {
    void quietly(() => chrome.scripting?.executeScript
      ? chrome.scripting.executeScript({ target: { tabId }, files: script.js!, world: script.world ?? 'ISOLATED' })
      // No chrome.scripting: the older call, which knows the extension's own world only.
      : script.world !== 'MAIN' && Promise.all(script.js!.map(file => chrome.tabs.executeScript(tabId, { file }))));
  }
}

const sites = siteActivation({
  scriptsFor: siteScripts,
  persistent: !popupBuild,
  // Turned on: the panel opens (in the extension's window, where it lives), and the site's open tabs get it now.
  // In the popup build the popup is the panel: the page keeps its button, and its panel stays closed until asked for.
  onOn: async (host, scripts) => {
    if (!popupBuild) await chrome.storage.local.set({ panelOpen: true });
    if (await panelHome() === 'window') await openPanelWindow().catch(() => {});
    for (const tab of await tabsOf(host)) {
      if (!tab.id) continue;
      putInto(tab.id, scripts);
      void showSiteState(tab.id, true);
    }
    await refreshLocalMediaBlock();
  },
  // Turned off: its open pages drop the panel.
  onOff: async host => {
    for (const tab of await tabsOf(host)) {
      if (!tab.id) continue;
      chrome.tabs.sendMessage(tab.id, { channel: 'deactivate' }).catch(() => {});
      void showSiteState(tab.id, false);
    }
    await refreshLocalMediaBlock();
  },
});
const { activate: activateSite, deactivate: deactivateSite, isOn: isSiteOn, synced: sitesSynced } = sites;
sitesSynced.catch(reportFailed('a site turned on may be off, or one turned off on, until it is turned on again'));

/** A protection that didn't take hold is never passed over: it shows under Errors on chrome://extensions. */
function reportFailed(what: string): (error: unknown) => void {
  return error => console.error(`ig-rb-ext: ${what}.`, error);
}

async function showSiteState(tabId: number, on: boolean): Promise<void> {
  await quietly(() => chrome.action.setBadgeText({ tabId, text: on ? 'on' : '' }));
  await quietly(() => chrome.action.setBadgeBackgroundColor({ tabId, color: '#002fa7' }));
  if (!popupBuild) await quietly(() => chrome.action.setTitle({ tabId, title: on ? 'On for this site: click to turn off' : 'Turn on for this site' }));
}

// One tab of a site holds the extension at a time (lib/siteTab.ts): the tab that says it is in use
// (shown, focused, or asked for by the extension's window) has the site's other tabs rest. A
// browser that can't list or reach them leaves every tab as it is, each holding its own.
chrome.runtime.onMessage.addListener((message, sender) => {
  const host = hostnameOf(sender.tab?.url ?? sender.url);
  if (!fromOwnExtension(sender) || message?.channel !== 'site-tab' || sender.tab?.id === undefined || !host) return;
  void quietly(async () => {
    for (const tab of await tabsOf(host)) {
      if (tab.id !== undefined && tab.id !== sender.tab!.id) chrome.tabs.sendMessage(tab.id, { channel: 'site-tab' }).catch(() => {});
    }
  });
});

// (Not in the popup build: the button opens the popup, which turns sites on and off.)
chrome.action?.onClicked?.addListener(tab => {
  const host = hostnameOf(tab.url);
  if (!host) return;
  // Safari grants access to a site's pages at the user's word: asked in this click, before anything is awaited.
  sites.toggle(host, requestSiteAccess(host)).catch(reportFailed(`${host} could not be turned on or off`));
});

// The badge is per tab and a navigation clears it: shown again as pages load.
chrome.tabs?.onUpdated?.addListener((tabId, change, tab) => {
  const host = hostnameOf(tab.url);
  if (change.status === 'loading' && host) void isSiteOn(host).then(on => showSiteState(tabId, on));
  // The popup build registers no scripts: a page of a site turned on gets them here, once loaded.
  if (popupBuild && change.status === 'complete' && host) void isSiteOn(host).then(on => { if (on) putInto(tabId, siteScripts(host)); });
});
chrome.tabs?.onActivated?.addListener?.(() => void refreshLocalMediaBlock());
chrome.tabs?.onUpdated?.addListener?.((_tabId, change) => { if (change.url || change.status === 'complete') void refreshLocalMediaBlock(); });
chrome.windows?.onFocusChanged?.addListener?.(() => void refreshLocalMediaBlock());

// The panel in a window of the extension's own (panel.html; extension-window-plan.md):
// no site can reach it, lay anything over it or close it, and it stays open across
// pages, showing the active tab's. One at a time; its place and size are kept.
// panelHome says where the panel lives; panelOpen, while it lives in the window,
// whether the window is open (Instagram capture runs while it is).
/** What lasts until the browser closes; where a browser has no storage.session, in storage.local (a window's id, cooldowns' ends: stale ones do no harm). */
const sessionStore = chrome.storage.session ?? chrome.storage.local;
const PANEL_WINDOW_KEY = 'panelWindowId'; // sessionStore
const PANEL_BOUNDS_KEY = 'panelWindowBounds'; // chrome.storage.local
const panelPage = () => chrome.runtime.getURL('panel.html');

/** Where the panel lives (uiState's panelHome): the window unless the user put it back in the page. */
async function panelHome(): Promise<'page' | 'window'> {
  if (!hasPanelWindow) return 'page';
  return (await chrome.storage.local.get('panelHome')).panelHome === 'page' ? 'page' : 'window';
}

async function panelWindowId(): Promise<number | undefined> {
  const id: unknown = (await sessionStore.get(PANEL_WINDOW_KEY))[PANEL_WINDOW_KEY];
  return typeof id === 'number' ? id : undefined;
}

async function openPanelWindow(): Promise<void> {
  if (!hasPanelWindow) throw new Error('This browser gives the extension no window of its own: its toolbar button opens the panel');
  await chrome.storage.local.set({ panelHome: 'window', panelOpen: true });
  const id = await panelWindowId();
  // Already open: brought forward, and up again if minimized.
  const shown = (state?: string) => chrome.windows.update(id!, { focused: true, ...state === 'minimized' ? { state: 'normal' as const } : {} });
  if (id !== undefined && await chrome.windows.get(id).then(win => shown(win.state)).then(() => true, () => false)) return;
  const bounds = (await chrome.storage.local.get(PANEL_BOUNDS_KEY))[PANEL_BOUNDS_KEY] as chrome.windows.UpdateInfo | undefined;
  const create = (place?: chrome.windows.UpdateInfo) => chrome.windows.create({ url: panelPage(), type: 'popup', width: 320, height: 680, ...place });
  // Where it was last may be off the screen now (a display unplugged): then where the browser puts it.
  const created = await create(bounds).catch(() => create());
  await sessionStore.set({ [PANEL_WINDOW_KEY]: created.id });
}

async function panelBackIntoPage(): Promise<void> {
  await chrome.storage.local.set({ panelHome: 'page', panelOpen: true });
  const id = await panelWindowId();
  await sessionStore.remove(PANEL_WINDOW_KEY);
  if (id !== undefined) await chrome.windows.remove(id).catch(() => {});
}

chrome.windows?.onRemoved?.addListener(id => void panelWindowId().then(async open => {
  if (id !== open) return;
  await sessionStore.remove(PANEL_WINDOW_KEY);
  if (await panelHome() === 'window') await chrome.storage.local.set({ panelOpen: false });
}));
// Safari has no onBoundsChanged: there the window opens where Safari puts it.
chrome.windows?.onBoundsChanged?.addListener(win => void panelWindowId().then(open => {
  if (win.id === open) void chrome.storage.local.set({ [PANEL_BOUNDS_KEY]: { left: win.left, top: win.top, width: win.width, height: win.height } });
}));

// The keyboard shortcut (Alt+Shift+G unless changed on chrome://extensions/shortcuts).
chrome.commands?.onCommand?.addListener(command => { if (command === 'open-panel-window') void openPanelWindow().catch(() => {}); });

// From the panel (in a page, or the window): into the window, or back into the page.
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (!fromOwnExtension(sender) || message?.channel !== 'panel-window') return;
  (message.open ? openPanelWindow() : panelBackIntoPage()).then(() => respond({ ok: true }), error => respond({ error: String(error) }));
  return true;
});

// From the window only: turn the extension on (or off) for the site of the tab it shows.
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.channel !== 'site' || !fromExtensionPage(sender, 'panel.html')) return;
  if (typeof message.host !== 'string' || !message.host) return void respond({ error: 'No site' });
  (message.on ? activateSite(message.host) : deactivateSite(message.host)).then(() => respond({ ok: true }), error => respond({ error: String(error) }));
  return true;
});

// From a card's "go to tab" (MediaCard.tsx), on a real click: the open tab showing the page an item was
// found on, else the one used last on its site, brought forward. It loads nothing; the reply says which.
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (!fromOwnExtension(sender) || message?.channel !== 'go-to-tab') return;
  const page = webUrl(message.page);
  if (!page) return void respond({ error: 'No page' });
  void chrome.tabs.query({}).then(async tabs => {
    const found = tabShowing(tabs, page);
    if (!found) return respond({ error: 'No open tab shows its page or site' });
    await showTab(found.tab.id!);
    respond({ ok: true, exact: found.exact });
  }).catch(error => respond({ error: String(error) }));
  return true;
});

// For the browser tests, which cannot click the toolbar button. Pages can't reach the worker's scope.
Object.assign(globalThis, { activateSite, deactivateSite, sitesSynced, queueLinks, queueMenuLink, goToQueued, readQueued });

// Python detectors (see python/README.md) run in a native messaging host. One
// long-lived process serves all tabs; requests are matched to replies by id.
const PYTHON_HOST = 'com.ig_rb_ext.detectors';
const PYTHON_TIMEOUT_MS = 30000;
let pythonPort: chrome.runtime.Port | null = null;
interface PythonRequest {
  respond: (reply: object) => void;
  /** Gets each line the host sends about the request while it works on it. */
  onProgress?: (line: string) => void;
}
const pythonRequests = new Map<number, PythonRequest>();
// Downloads go on after their reply: what the host says of them later goes to the same place, until its last word.
const lingering = new Map<number, (line: string) => void>();
let nextPythonId = 0;

function connectPython(): chrome.runtime.Port {
  if (pythonPort) return pythonPort;
  // Safari's native messaging reaches only the extension's own app, which can't start a helper (RULES.md 6.4).
  if (onSafari()) throw new Error('The Python detectors and yt-dlp are not installed in Safari: it runs no helper programs');
  const port = chrome.runtime.connectNative(PYTHON_HOST);
  port.onMessage.addListener(reply => {
    const request = pythonRequests.get(reply.id);
    if (typeof reply.progress === 'string') {
      (request?.onProgress ?? lingering.get(reply.id))?.(reply.progress);
      if (reply.final) lingering.delete(reply.id);
    } else {
      request?.respond(reply);
      pythonRequests.delete(reply.id);
      if (reply.started && request?.onProgress) lingering.set(reply.id, request.onProgress);
    }
  });
  port.onDisconnect.addListener(() => {
    const error = chrome.runtime.lastError?.message ?? 'Python host exited';
    pythonRequests.forEach(request => request.respond({ error }));
    pythonRequests.clear();
    lingering.clear();
    pythonPort = null;
  });
  return (pythonPort = port);
}

/** Send one request to the Python host; resolves with its reply, or `{ error }`. */
function askPython<Reply>(request: object, timeoutMs: number, onProgress?: (line: string) => void): Promise<Reply & { error?: string }> {
  return new Promise(resolve => {
    const id = nextPythonId++;
    const timeout = setTimeout(() => {
      pythonRequests.delete(id);
      resolve({ error: `Python host timed out after ${timeoutMs / 1000}s` } as Reply & { error?: string });
    }, timeoutMs);
    pythonRequests.set(id, { respond: reply => { clearTimeout(timeout); resolve(reply as Reply & { error?: string }); }, onProgress });
    try {
      connectPython().postMessage({ id, ...request });
    } catch (error) {
      pythonRequests.get(id)?.respond({ error: String(error) });
      pythonRequests.delete(id);
    }
  });
}

// A frame's API answers that name media, read in the page's world (browser-guard's pageResponses): Instagram's
// panel's, while a saved video waits for a new address or a card's find source searches; TikTok's, while a
// hovered video's file isn't known (tiktok.ts `wantTikTokFiles`). Only for a frame of a site turned on, and only that frame.
const PAGE_RESPONSE_TAPS: Record<string, { site: RegExp; needle: string }> = {
  'instagram-api-tap': { site: /(^|\.)instagram\.com$/, needle: API_MEDIA_NEEDLE },
  'tiktok-api-tap': { site: /(^|\.)tiktok\.com$/, needle: TIKTOK_API_NEEDLE },
};
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  const tap = fromOwnExtension(sender) && typeof message?.channel === 'string' && Object.prototype.hasOwnProperty.call(PAGE_RESPONSE_TAPS, message.channel)
    ? PAGE_RESPONSE_TAPS[message.channel] : undefined;
  if (!tap) return;
  const host = hostnameOf(sender.url);
  void injectPageResponseTap(sender, message.name, tap.needle, API_MEDIA_MAX_LENGTH,
    async () => !!host && tap.site.test(host) && await isSiteOn(host))
    .then(respond, () => respond(false));
  return true;
});

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (!fromOwnExtension(sender) || message?.channel !== 'python-detectors') return;
  void askPython({ page: message.page }, PYTHON_TIMEOUT_MS).then(respond);
  return true;
});

/**
 * Saves media files to disk. A site often serves its video and audio to its own
 * pages alone, and the browser's downloads cannot name a page: with `referer`
 * (the page the files play on) each goes through yt-dlp, which can, into the
 * Downloads folder. A file yt-dlp does not start, and any without a page, is
 * downloaded by the browser, where its own download settings decide the rest.
 */
async function downloadFiles(urls: string[], referer?: string, tabId?: number): Promise<{ folder?: string }> {
  const started = await Promise.all(urls.map(url => {
    if (!referer) return {} as YtDlpReply;
    logYtDlp(tabId, `Start: download of ${url}, asked for as ${referer} asks`);
    return runYtDlp(url, true, referer, tabId);
  }));
  await Promise.all(urls.filter((_, at) => !started[at].started).map(url => {
    if (referer) logYtDlp(tabId, `Next: the browser downloads it instead, ${url}`);
    guardLog(tabId, { kind: 'network', message: `The browser downloads ${hostnameOf(url)}'s file, as any download: with that site's cookies`,
      details: { address: url, by: chrome.downloads ? 'chrome.downloads (the browser\'s own download)' : 'a tab, to save from (Safari has no downloads API)',
        cookies: 'the site\'s, as for any download' }, code: { file: 'src/background.ts', name: 'downloadFiles' } });
    // Safari has no downloads API: the file opens in a tab, to save from there.
    return chrome.downloads ? chrome.downloads.download({ url }) : chrome.tabs.create({ url });
  }));
  return { folder: started.find(reply => reply.started)?.folder };
}

// A card's download button.
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (!fromOwnExtension(sender) || message?.channel !== 'download') return;
  // The URLs come from page content: only web addresses are downloaded.
  const asked: unknown[] = Array.isArray(message.urls) ? message.urls : [];
  const urls = asked.filter((url): url is string => typeof url === 'string' && reachableFrom(url, sender.url));
  if (urls.length < asked.length) refused(sender.tab?.id, 'download', asked.filter(url => !urls.includes(url as string)).map(String), sender.url);
  const referer = typeof message.referer === 'string' && hostnameOf(message.referer) ? message.referer : undefined;
  downloadFiles(urls, referer, sender.tab?.id).then(respond, error => respond({ error: error instanceof Error ? error.message : String(error) }));
  return true;
});

// Saving a page (savePage.ts) embeds its stylesheets, fonts and media. A content
// script may only fetch from its own page's origin, so the rest is fetched here,
// without cookies: from another origin they are third-party cookies, which tracker
// blocking withholds, and the extension's access to every site would send them anyway.
// Larger files would not fit in a message (64MB, after base64).
const MAX_RESOURCE_BYTES = 40 * 1024 * 1024;

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let at = 0; at < bytes.length; at += 0x8000) binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  return btoa(binary);
}

async function fetchResource(url: string): Promise<{ type?: string; base64?: string; error?: string }> {
  // Do not let a public resource bounce this privileged fetch onto the local
  // network. The page can retry ordinary public redirects in its own context.
  const response = await fetchForPage(url);
  if (!response.ok) return { error: `HTTP ${response.status}` };
  if (Number(response.headers.get('content-length')) > MAX_RESOURCE_BYTES) return { error: 'Too large' };
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length > MAX_RESOURCE_BYTES) return { error: 'Too large' };
  return { type: response.headers.get('content-type') ?? '', base64: toBase64(bytes) };
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (!fromOwnExtension(sender) || message?.channel !== 'fetch-resource') return;
  // The URL comes from page content: only web addresses are fetched, and none on the local network from a page that isn't.
  if (typeof message.url !== 'string' || !reachableFrom(message.url, sender.url)) {
    refused(sender.tab?.id, 'fetch', [String(message.url)], sender.url);
    return void respond({ error: 'Not a web address' });
  }
  logFetched(sender.tab?.id, message.url);
  fetchResource(message.url).then(respond, error => respond({ error: error instanceof Error ? error.message : String(error) }));
  return true;
});

// The panel's fonts (lib/fonts.ts): read from the extension's own files, which pages can't
// reach, and handed to the tab as bytes. Kept once read, for the next tab.
const fontBytes = new Map<string, Promise<string>>();

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (!fromOwnExtension(sender) || message?.channel !== 'font') return;
  const font = typeof message.id === 'string' && Object.prototype.hasOwnProperty.call(FONTS, message.id) ? FONTS[message.id] : null;
  if (!font) return void respond({ error: 'Unknown font' });
  let bytes = fontBytes.get(font.file);
  if (!bytes) {
    bytes = fetch(chrome.runtime.getURL(`fonts/${font.file}`)).then(response => response.arrayBuffer()).then(buffer => toBase64(new Uint8Array(buffer)));
    bytes.catch(() => fontBytes.delete(font.file));
    fontBytes.set(font.file, bytes);
  }
  bytes.then(base64 => respond({ base64 }), error => respond({ error: String(error) }));
  return true;
});

// The extension's window (panel.html) shows media of any site: its pictures and videos
// go without cookies and set none (a page's own previews are the page's business). The
// worker's own fetches already omit credentials. Session rules end with the browser, so
// it is set at every start.
const ANONYMOUS_MEDIA_RULE = 1_000_000;
const BLOCK_LOCAL_MEDIA_RULE = ANONYMOUS_MEDIA_RULE + 1;

/** Whether the window's local-network block is on, as last set: its log says when that changes. */
let localMediaBlocked: boolean | undefined;

// The extension window shows one tab at a time. A public page must not make it
// fetch a local address, but a local page may use local media, so the block
// follows the shown page.
async function refreshLocalMediaBlock(): Promise<void> {
  try {
    const getLastFocused = chrome.windows?.getLastFocused;
    const win = typeof getLastFocused === 'function' ? await getLastFocused({ windowTypes: ['normal'] }).catch(() => null) : null;
    const query = chrome.tabs?.query;
    const [tab] = typeof query === 'function'
      ? (win?.id !== undefined ? await query({ active: true, windowId: win.id }) : await query({ active: true, lastFocusedWindow: true }))
      : [undefined];
    const host = tab?.url ? hostnameOf(tab.url) : null;
    const block = !!host && !isLocalHost(host);
    if (block !== localMediaBlocked && host) guardLog(tab?.id, { kind: 'info', code: { file: 'src/background.ts', name: 'refreshLocalMediaBlock' },
      message: block ? `The extension's window blocks media on the local network while it shows ${host}, a public site`
        : `The extension's window loads media on the local network for ${host}: it is on the local network itself` });
    localMediaBlocked = block;
    const rules = localMediaBlockRules(BLOCK_LOCAL_MEDIA_RULE);
    await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: rules.map(rule => rule.id), addRules: block ? rules : [] });
  } catch (error) {
    reportFailed('the window\'s block on local-network media may not match the page shown')(error);
  }
}

// (Built inside the promise: a browser without declarativeNetRequest fails here, and the worker goes on.)
Promise.resolve().then(() => installSessionRules([anonymousMediaRule(ANONYMOUS_MEDIA_RULE)]))
  .catch(reportFailed('the window\'s pictures and videos may send sites their cookies: the rule removing them is not installed'));
void refreshLocalMediaBlock();

// A clean copy of a page (siteRules.ts) is fetched here, under its site rule: no
// cookies, and the rule's headers, which fetch() may not set itself (User-Agent,
// Referer, Cookie), so a session rule sets them. It matches only this worker's own
// requests (from no tab, started by this extension), and only while the fetch runs.
let nextHeaderRuleId = 1;

async function fetchCleanPage(url: string, proxy = '', tabId?: number): Promise<{ html?: string; url?: string; error?: string }> {
  const rule = siteRule(url);
  const page = ruleUrl(url, rule);
  // Through a proxy (the way Periscope fetches), the site sees the proxy's address, not the
  // user's; the proxy is asked to send the rule's headers on, Corsfix style.
  const target = proxy ? proxy + encodeURIComponent(page) : page;
  const id = nextHeaderRuleId++;
  // Without declarativeNetRequest the rule's headers can't be set: the copy is fetched with the browser's own, still without cookies.
  const requestHeaders = proxy || !chrome.declarativeNetRequest ? [] : Object.entries(rule.headers ?? {}).map(([header, value]) => value
    ? { header, operation: chrome.declarativeNetRequest.HeaderOperation.SET, value }
    : { header, operation: chrome.declarativeNetRequest.HeaderOperation.REMOVE });
  if (requestHeaders.length) {
    // Replacing any rule left under this id by a worker that stopped mid-fetch (ids start over with the worker).
    await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: [id], addRules: [{
      id,
      action: { type: chrome.declarativeNetRequest.RuleActionType.MODIFY_HEADERS, requestHeaders },
      condition: {
        requestDomains: [new URL(target).hostname],
        initiatorDomains: [extensionHost()],
        // Requests from no tab: this worker's own. Safari has no tabIds; the initiator alone narrows it there.
        ...onSafari() ? {} : { tabIds: [chrome.tabs.TAB_ID_NONE] },
        resourceTypes: [chrome.declarativeNetRequest.ResourceType.XMLHTTPREQUEST],
      },
    }] });
  }
  const local = isLocalHost(new URL(page).hostname);
  guardLog(tabId, { kind: 'network', message: `Fetching a clean copy of this page ${proxy ? 'through your proxy' : 'directly'}, without cookies`,
    code: { file: 'src/background.ts', name: 'fetchCleanPage' }, details: {
      address: page,
      through: proxy ? `${new URL(proxy).hostname}: the site sees the proxy's address, not yours` : 'directly: the site sees your address',
      cookies: 'none sent, none kept (credentials: omit)',
      headers: Object.entries(rule.headers ?? {}).map(([header, value]) => `${header}: ${value || '(removed)'}`).join('\n') || 'the browser\'s own',
      redirects: local ? 'followed (a local page, within the local network)' : 'refused: a public page can\'t send this onto the local network',
    } });
  try {
    // A public page must not make this privileged worker touch a local service
    // through a redirect. A local page is allowed to stay within that boundary.
    const response = await fetch(target, {
      credentials: 'omit',
      redirect: isLocalHost(new URL(page).hostname) ? 'follow' : 'error',
      headers: proxy ? { 'x-corsfix-headers': JSON.stringify(rule.headers ?? {}) } : {},
    });
    // Cloudflare marks a challenge it answers with, whatever the status.
    if (response.headers.get('cf-mitigated') === 'challenge') return { error: 'a bot check (Cloudflare)' };
    if (!response.ok) return { error: `HTTP ${response.status}` };
    // A redirect may lead anywhere; not onto the local network from a page that isn't on it.
    if (isLocalHost(new URL(response.url).hostname) && !local) {
      guardLog(tabId, { kind: 'blocked', message: `Refused the clean copy: ${new URL(response.url).hostname} is on the local network`, details: { address: response.url },
        code: { file: 'src/background.ts', name: 'fetchCleanPage' } });
      return { error: 'Redirected to a local address' };
    }
    const type = response.headers.get('content-type') ?? '';
    if (!/html/i.test(type)) return { error: 'Not a web page' };
    const bytes = new Uint8Array(await response.arrayBuffer());
    // Through a proxy the response's address is the proxy's: the page's own stays the base.
    return bytes.length > MAX_RESOURCE_BYTES ? { error: 'Too large' } : { html: decodeHtml(bytes, type), url: proxy ? page : response.url };
  } finally {
    if (requestHeaders.length) await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: [id] });
  }
}

/** A page's bytes as text, in the charset its headers name, else the one its own <meta> names, else UTF-8. */
function decodeHtml(bytes: Uint8Array, contentType: string): string {
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 2048));
  const named = /charset=["']?([\w-]+)/i.exec(contentType)?.[1] ?? /<meta[^>]+charset=["']?([\w-]+)/i.exec(head)?.[1] ?? 'utf-8';
  try { return new TextDecoder(named).decode(bytes); } catch { return new TextDecoder().decode(bytes); }
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (!fromOwnExtension(sender) || message?.channel !== 'fetch-clean-page') return;
  if (typeof message.url !== 'string' || !hostnameOf(message.url)) return void respond({ error: 'Not a web address' });
  // Only the asking page's own site: the clean copy is of the page the user is on.
  if (!sender.url || new URL(message.url).origin !== new URL(sender.url).origin) {
    guardLog(sender.tab?.id, { kind: 'blocked', message: `Refused a clean copy of another site's page: ${new URL(message.url).hostname}`, details: { address: message.url } });
    return void respond({ error: 'Not this page\'s site' });
  }
  // The proxy is the user's setting, not the page's; only a web address counts.
  const proxy = typeof message.proxy === 'string' && hostnameOf(message.proxy) ? message.proxy : '';
  fetchCleanPage(message.url, proxy, sender.tab?.id).then(respond, error => respond({ error: error instanceof Error ? error.message : String(error) }));
  return true;
});

// html → Open clean copy: the copy, made in the tab (savePage.ts), opens in a tab of the
// extension's own (reader.html), where no site can reach it. Kept here only until that
// tab asks for it.
const readerCopies = new Map<string, { html: string; title: string; url: string; filename: string }>();

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (!fromOwnExtension(sender) || message?.channel !== 'open-copy' || !sender.tab?.id) return;
  if (typeof message.html !== 'string' || !sender.tab.url) return void respond({ error: 'Nothing to open' });
  const id = crypto.randomUUID();
  readerCopies.set(id, { html: message.html, title: String(message.title ?? ''), url: sender.tab.url, filename: String(message.filename ?? 'clean-copy.html') });
  chrome.tabs.create({ url: chrome.runtime.getURL(`reader.html#${id}`), index: sender.tab.index + 1, openerTabId: sender.tab.id })
    .then(() => respond({ opened: true }), error => { readerCopies.delete(id); respond({ error: String(error) }); });
  return true;
});

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.channel !== 'reader-copy' || !fromExtensionPage(sender, 'reader.html')) return;
  respond(readerCopies.get(message.id) ?? null);
  readerCopies.delete(message.id);
});

// yt-dlp, through the Python host, finds the media of a page (the html menu) or of a
// saved item's page (its card). A page yt-dlp knows no way into gets a second try, on
// the source its own player names. A site that answers with a rate limit gets a
// cooldown, during which yt-dlp is not asked about it.
// Longer than the host allows itself: a yt-dlp run of 60s tried twice, after asking its version (30s),
// with time to wait for a turn (the host runs three at once; see python/host.py).
const YT_DLP_TIMEOUT_MS = 250000;
// Updating can download yt-dlp anew; longer than the host allows itself (180s).
const YT_DLP_UPDATE_TIMEOUT_MS = 200000;
const RATE_LIMIT_COOLDOWN_MS = 15 * 60 * 1000;
/** chrome.storage.session key: hostname → when its cooldown ends. Survives worker restarts. */
const COOLDOWNS_KEY = 'ytDlpCooldowns';

interface YtDlpReply {
  urls?: string[];
  /** The first of `urls` is one file with picture and sound (see python/host.py). */
  withSound?: boolean;
  /** The video's title, as yt-dlp read it. */
  title?: string;
  rateLimited?: boolean;
  /** For a download: it is running, into this folder. */
  started?: boolean;
  folder?: string;
}

const hostnameOf = (url = '') => /^https?:/.test(url) && URL.canParse(url) ? new URL(url).hostname : null;

// The guard log: what this worker did for a tab (requests, and what they kept from
// sites) and refused, in that tab's log (lib/logs.ts), with the code that decided it.
const GUARD_SOURCES: Record<string, string> = {
  'src/background.ts': backgroundSource,
  'packages/browser-guard/src/localNetwork.ts': localNetworkSource,
  'packages/browser-guard/src/pageHost.ts': pageHostSource,
  'packages/browser-guard/src/extensionRequests.ts': extensionRequestsSource,
  'src/components/ThumbnailSaver.tsx': thumbnailSaverSource,
  'src/context/GalleryAgent.tsx': galleryAgentSource,
};

function guardLog(tabId: number | undefined, event: GuardEvent): void {
  console.log(`[guard] ${event.message}`, event.details ?? '');
  if (tabId !== undefined) chrome.tabs.sendMessage(tabId, { channel: 'guard-log', event }).catch(() => {});
}

/** Addresses a page named that the worker would not fetch, download or hand to yt-dlp. */
function refused(tabId: number | undefined, what: 'fetch' | 'download' | 'yt-dlp', urls: string[], page = ''): void {
  const local = urls.filter(url => hostnameOf(url));
  guardLog(tabId, { kind: 'blocked', code: { file: 'packages/browser-guard/src/localNetwork.ts', name: 'reachableFrom' },
    message: `Refused to ${what === 'yt-dlp' ? 'run yt-dlp on' : what} ${urls.length} address(es) the page named: ${local.length ? 'on the local network, from a public page' : 'not web addresses'}`,
    details: { addresses: urls.slice(0, 5).join('\n') + (urls.length > 5 ? `\n… ${urls.length - 5} more` : ''), page } });
}

// Saving a page fetches its files here, many at once: one log line per tab for each burst.
const RESOURCE_LOG_MS = 1500;
const fetchedBursts = new Map<number, string[]>();

function logFetched(tabId: number | undefined, url: string): void {
  if (tabId === undefined) return;
  const burst = fetchedBursts.get(tabId);
  if (burst) return void burst.push(url);
  fetchedBursts.set(tabId, [url]);
  setTimeout(() => {
    const urls = fetchedBursts.get(tabId) ?? [];
    fetchedBursts.delete(tabId);
    const sites = new Map<string, number>();
    for (const fetched of urls) sites.set(hostnameOf(fetched)!, (sites.get(hostnameOf(fetched)!) ?? 0) + 1);
    guardLog(tabId, { kind: 'network', message: `Fetched ${urls.length} file(s) for this page, without cookies, Referer or redirects`,
      code: { file: 'packages/browser-guard/src/extensionRequests.ts', name: 'fetchForPage' }, details: {
        sites: [...sites].map(([site, count]) => `${site} (${count})`).join(', '),
        cookies: 'none sent, none kept (credentials: omit)',
        referer: 'none (referrerPolicy: no-referrer)',
        redirects: 'refused (redirect: error): a public address can\'t bounce it onto the local network',
      } });
  }, RESOURCE_LOG_MS);
}

// A log line's "code": the declaration's source, from the files above only.
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (!fromOwnExtension(sender) || message?.channel !== 'guard-code') return;
  const source = typeof message.file === 'string' && Object.prototype.hasOwnProperty.call(GUARD_SOURCES, message.file) ? GUARD_SOURCES[message.file] : undefined;
  respond({ code: source && typeof message.name === 'string' && /^\w+$/.test(message.name) ? sourceOf(source, message.name) : undefined });
});

/**
 * Says what yt-dlp is doing, to the tab it was asked from, whose panel shows it
 * under Logs and in the page's console (and in this worker's console): the toolbar
 * badge only has room for the result. Each line starts with what it is: Start,
 * Run (the command), OK, Failed, Next (what is tried now), Done, Skipped or Paused.
 */
function logYtDlp(tabId: number | undefined, text: string): void {
  console.log(`[yt-dlp] ${text}`);
  const type = /^(OK|Done)\b/.test(text) ? 'success' : /^Failed\b/.test(text) ? 'error' : /^(Skipped|Paused|Hint)\b/.test(text) ? 'warn' : 'info';
  if (tabId !== undefined) chrome.tabs.sendMessage(tabId, { channel: 'yt-dlp-log', text, type }).catch(() => {});
}

async function loadCooldowns(): Promise<Record<string, number>> {
  return (await sessionStore.get(COOLDOWNS_KEY))[COOLDOWNS_KEY] ?? {};
}

async function startCooldown(hostname: string): Promise<void> {
  const until = Date.now() + RATE_LIMIT_COOLDOWN_MS;
  const active = Object.entries(await loadCooldowns()).filter(([, end]) => end > Date.now());
  await sessionStore.set({ [COOLDOWNS_KEY]: { ...Object.fromEntries(active), [hostname]: until } });
}

/**
 * `yt-dlp -g` on a page URL (or, with `download`, yt-dlp downloading it), unless
 * its site is cooling down; a rate limit starts a cooldown. What the host says
 * about each run as it makes it goes to the tab's log.
 */
async function runYtDlp(url: string, download = false, referer?: string, tabId?: number): Promise<YtDlpReply & { error?: string }> {
  const hostname = hostnameOf(url);
  if (!hostname) return { error: 'not a web page' };
  const remaining = ((await loadCooldowns())[hostname] ?? 0) - Date.now();
  if (remaining > 0) {
    const error = `${hostname} is rate limited. Try again in ${Math.ceil(remaining / 60000)} min.`;
    logYtDlp(tabId, `Skipped: ${error}`);
    return { rateLimited: true, error };
  }
  guardLog(tabId, { kind: 'network', message: `yt-dlp contacts ${hostname} from this computer, not the browser`, code: { file: 'src/background.ts', name: 'runYtDlp' },
    details: { address: url, 'the site sees': 'your address, and yt-dlp\'s own headers', cookies: 'none of the browser\'s, unless yt-dlp\'s config file asks for them (--cookies-from-browser)', referer: referer ?? 'none' } });
  let reported = false;
  const reply = await askPython<YtDlpReply>({ [download ? 'ytdlpDownload' : 'ytdlp']: { url, referer } }, YT_DLP_TIMEOUT_MS,
    line => { reported = true; logYtDlp(tabId, line); });
  // A request that never got to run yt-dlp (no host, or no answer) has only its error to tell.
  if (!reported && reply.error) logYtDlp(tabId, `Failed: ${reply.error}`);
  if (reply.rateLimited) {
    logYtDlp(tabId, `Paused: ${hostname} is rate limiting, so nothing more is run on it for ${RATE_LIMIT_COOLDOWN_MS / 60000} min`);
    await startCooldown(hostname);
  }
  return reply;
}

/** How many of the sources a page's player names yt-dlp is tried on, when it finds nothing for the page itself. */
const MAX_SOURCE_TRIES = 2;

/** A page or frame as the toolbar button reads it when clicked: by the time yt-dlp answers, the tab may show another. */
interface PageSnapshot {
  url: string;
  title: string;
  /** The picture the page shares itself with (og:image). */
  image: string;
  /** How large its largest visible player is, and the addresses that player names as its own source. */
  playerArea: number;
  playerSources: string[];
}

/** Runs in the page and in each of its frames, so it uses nothing from this file. */
function snapshotPage(): PageSnapshot {
  const area = (video: HTMLVideoElement) => video.getBoundingClientRect().width * video.getBoundingClientRect().height;
  const player = [...document.querySelectorAll('video')].filter(video => area(video) > 0).sort((a, b) => area(b) - area(a))[0];
  // Its <source> tags when it has them: a player that plays an advert in the same element changes only its `src`.
  const named = player ? [...player.querySelectorAll('source')].map(source => source.src) : [];
  const sources = named.length || !player ? named : [player.src];
  return {
    url: location.href,
    title: document.title,
    image: document.querySelector('meta[property="og:image"]')?.getAttribute('content') ?? '',
    playerArea: player ? area(player) : 0,
    playerSources: sources.filter(source => /^https?:/.test(source)),
  };
}

/** The tab's page now, and the page or frame holding its largest player (players often sit in a frame). */
async function readPage(tabId: number): Promise<{ top?: PageSnapshot; player?: PageSnapshot }> {
  const frames = await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, func: snapshotPage }).catch(() => []);
  const snapshots = frames.flatMap(frame => frame.result ? [frame.result] : []);
  return {
    top: frames.find(frame => frame.frameId === 0)?.result,
    player: snapshots.filter(snapshot => snapshot.playerArea > 0).sort((a, b) => b.playerArea - a.playerArea)[0],
  };
}

/**
 * yt-dlp on the page; when it finds nothing there, on the sources the page's own
 * player named when the button was clicked (none when the player plays a stream
 * it assembles itself), asked for as the page or frame holding it asks.
 */
async function findDirectUrls(tabId: number, page: string, player?: PageSnapshot): Promise<YtDlpReply & { error?: string }> {
  logYtDlp(tabId, `Start: direct URLs of ${page}`);
  const reply = await runYtDlp(page, false, undefined, tabId);
  if (reply.urls?.length || reply.rateLimited) return reply;
  // yt-dlp runs on this computer, beyond the browser's local-network protection: a public page's player can't point it at the local network.
  const named = player?.playerSources ?? [];
  const reachable = named.filter(source => reachableFrom(source, player!.url) && reachableFrom(source, page));
  if (reachable.length < named.length) refused(tabId, 'yt-dlp', named.filter(source => !reachable.includes(source)), player!.url);
  const sources = reachable.slice(0, MAX_SOURCE_TRIES);
  if (!sources.length) logYtDlp(tabId, 'Failed: the page\'s player names no source of its own to try instead');
  for (const [at, source] of sources.entries()) {
    logYtDlp(tabId, `Next: the source the page's player names${sources.length > 1 ? ` (${at + 1} of ${sources.length})` : ''}, asked for as ${player!.url} asks`);
    const found = await runYtDlp(source, false, player!.url, tabId);
    if (found.urls?.length || found.rateLimited) return found;
  }
  return reply;
}

/**
 * A page as a saved item of its own, for direct URLs no saved thumbnail leads to.
 * Shown with a YouTube video's thumbnail, else the picture the page shares itself
 * with, else the media itself.
 */
function pageItem(page: string, videoId: string | null, firstMediaUrl: string, snapshot?: PageSnapshot, found?: string): LibraryItem {
  const shared = snapshot?.image ?? '';
  const cover = videoId ? { mediaUrl: youTubeThumbnail(videoId), isVideo: false }
    : /^https?:\/\//.test(shared) ? { mediaUrl: shared, isVideo: false } : { mediaUrl: firstMediaUrl, isVideo: true };
  // The page's own title, else the one yt-dlp read.
  const title = ((snapshot?.title ?? '').replace(/ - YouTube$/, '').trim() || found?.trim()) ?? '';
  return { ...cover, postUrl: page, linkUrl: videoId ? youTubePage(videoId) : page, source: 'gallery', username: null,
    ...(title ? { title, titleFromPage: true } : {}) };
}

/**
 * Keeps the direct URLs yt-dlp found for a page on the saved items that link to
 * it, else on a new saved item for the page, replacing any found before. Done
 * here rather than by the page's panel, which may show another page by now.
 */
function keepDirectUrls(page: string, reply: YtDlpReply, snapshot?: PageSnapshot): Promise<boolean> {
  const urls = reply.urls!;
  const videoId = youTubeId(page);
  const fields = videoId ? youTubeStreams(urls, !!reply.withSound) : { directUrls: urls };
  return applyOwn(state => {
    const linking = state.saved.filter(item => item.linkUrl && pageKey(item.linkUrl) === pageKey(page));
    // An item shown with its own media (the page shares no picture) is shown with the new one.
    const shown = (item: LibraryItem) => item.directUrls?.includes(item.mediaUrl) ? { mediaUrl: urls[0] } : {};
    return linking.length
      ? linking.map(item => ({ type: 'refresh', id: item.id!, fields: { ...fields, ...shown(item) } }))
      : [{ type: 'save', items: [{ ...pageItem(page, videoId, urls[0], snapshot, reply.title), ...fields }] }];
  });
}

// A saved item's yt-dlp buttons (MediaCard) run it on the page the item links to; when that gives
// nothing, on the other site's player the page's video plays in (`player`), asked for as the page asks.
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (!fromOwnExtension(sender) || message?.channel !== 'yt-dlp-run') return;
  const url = String(message.url);
  // The page address comes from page content: none on the local network from a page that isn't.
  if (!reachableFrom(url, sender.url)) {
    refused(sender.tab?.id, 'yt-dlp', [url], sender.url);
    return void respond({ urls: [], error: 'Not a web address' });
  }
  const player = typeof message.player === 'string' && message.player !== url ? message.player : undefined;
  if (player && !(reachableFrom(player, sender.url) && reachableFrom(player, url))) refused(sender.tab?.id, 'yt-dlp', [player], sender.url);
  const fallback = player && reachableFrom(player, sender.url) && reachableFrom(player, url) ? player : undefined;
  const download = !!message.download;
  logYtDlp(sender.tab?.id, `Start: ${download ? 'download of' : 'direct URLs of'} ${url}`);
  void (async () => {
    const reply = await runYtDlp(url, download, undefined, sender.tab?.id);
    const done = download ? reply.started : reply.urls?.length;
    if (done || reply.rateLimited || !fallback) return reply;
    logYtDlp(sender.tab?.id, `Next: the player the page's video plays in, ${fallback}, asked for as ${url} asks`);
    const fromPlayer = await runYtDlp(fallback, download, url, sender.tab?.id);
    return (download ? fromPlayer.started : fromPlayer.urls?.length) ? fromPlayer : reply;
  })().then(respond);
  return true;
});

// Options → update yt-dlp: what it does shows in the asking tab's log.
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (!fromOwnExtension(sender) || message?.channel !== 'yt-dlp-update') return;
  logYtDlp(sender.tab?.id, 'Start: updating yt-dlp');
  void askPython<{ version?: string }>({ ytdlpUpdate: {} }, YT_DLP_UPDATE_TIMEOUT_MS, line => logYtDlp(sender.tab?.id, line))
    .then(reply => {
      logYtDlp(sender.tab?.id, reply.version ? `Done: yt-dlp is now ${reply.version}` : `Failed: ${reply.error ?? 'could not update yt-dlp'}`);
      respond(reply);
    });
  return true;
});

// The html menu's "find media with yt-dlp": yt-dlp on the page, its URLs kept on the
// page's saved item. The answer is this page's, whatever the tab shows by the time it comes.
// On a site that isn't turned on the page is not read (no script goes into it): yt-dlp
// gets only its address, and has no player's own source to try after.
async function findPageMedia(tabId: number, page: string, readTab = true): Promise<{ found: number; saved: boolean; error?: string }> {
  const { top, player } = readTab ? await readPage(tabId) : {};
  const reply = await findDirectUrls(tabId, page, player);
  const urls = reply.urls ?? [];
  const saved = urls.length > 0 && await keepDirectUrls(page, reply, top);
  logYtDlp(tabId, !urls.length ? `Failed: nothing found for ${page}`
    : saved ? `Done: ${urls.length} URL(s) saved for ${page}` : `Failed: found ${urls.length} URL(s) for ${page}, but could not save them`);
  // The page's panel also lists them as detected, if the tab still shows it.
  if (urls.length) chrome.tabs.sendMessage(tabId, { channel: 'yt-dlp', page, urls }).catch(() => {});
  return { found: urls.length, saved, ...(urls.length ? {} : { error: reply.error || 'yt-dlp found nothing' }) };
}

/** yt-dlp downloads the page's video (picture and sound in one file) into its folder. */
async function downloadPage(tabId: number, page: string): Promise<{ started?: boolean; folder?: string; error?: string }> {
  logYtDlp(tabId, `Start: download of ${page}`);
  const reply = await runYtDlp(page, true, undefined, tabId);
  return reply.started ? { started: true, folder: reply.folder } : { error: reply.error || 'yt-dlp could not start the download' };
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (!fromOwnExtension(sender) || message?.channel !== 'yt-dlp-page' || !sender.tab?.id || !sender.tab.url) return;
  const failed = (error: unknown) => respond({ found: 0, saved: false, error: String(error) });
  (message.download ? downloadPage(sender.tab.id, sender.tab.url) : findPageMedia(sender.tab.id, sender.tab.url)).then(respond, failed);
  return true;
});

// The toolbar button turns the extension on and off for a site; its right-click menu
// runs yt-dlp on the tab's page, on any site. Where the extension is on, the panel
// shows what it does (logs, status); elsewhere the button's badge tells how it went.
const YT_DLP_MENU = { 'yt-dlp-find': 'yt-dlp: find this page\'s media', 'yt-dlp-download': 'yt-dlp: download this page\'s video' };
// Also the panel's window, on any site (its lists show without a site turned on).
const MENU = { 'panel-window': 'Open the panel window', 'queue-next': 'Queue: go to the next link', ...YT_DLP_MENU };
// On a link of any page (the browser's own menu: nothing is put into the page): the link waits in the queue.
const QUEUE_ADD_MENU = 'queue-add';
const BADGE_RESULT_MS = 8000;

chrome.runtime.onInstalled.addListener(() => {
  // yt-dlp runs in a helper, which Safari can't start: its items aren't offered there.
  for (const [id, title] of Object.entries(MENU)) {
    if (onSafari() && id in YT_DLP_MENU) continue;
    chrome.contextMenus?.create({ id, title, contexts: ['action'] }, () => void chrome.runtime.lastError);
  }
  chrome.contextMenus?.create({ id: QUEUE_ADD_MENU, title: 'Add link to the queue', contexts: ['link'] }, () => void chrome.runtime.lastError);
});

/** Shows an outcome (a yt-dlp run's, a link the queue refused) on the toolbar button for the tab, then the site's on/off state again. */
async function showBadgeResult(tabId: number, host: string, text: string, title: string): Promise<void> {
  await quietly(() => chrome.action.setBadgeText({ tabId, text }));
  await quietly(() => chrome.action.setTitle({ tabId, title }));
  if (text === '…') return;
  setTimeout(() => void isSiteOn(host).then(on => showSiteState(tabId, on)), BADGE_RESULT_MS);
}

// The queue of links (lib/linkQueue.ts) and the link it is at, changed one step after another: two
// links added at once both wait, two steps at once both count.
let queueTurn: Promise<unknown> = Promise.resolve();
function changeQueue<T>(change: (queue: QueuedLink[], at: string) => { queue?: QueuedLink[]; at?: string; result: T }): Promise<T> {
  const turn = queueTurn.then(async () => {
    const stored = await chrome.storage.local.get([QUEUE_KEY, QUEUE_AT_KEY]);
    const queue = Array.isArray(stored[QUEUE_KEY]) ? stored[QUEUE_KEY] as QueuedLink[] : [];
    const at = typeof stored[QUEUE_AT_KEY] === 'string' ? stored[QUEUE_AT_KEY] as string : '';
    const changed = change(queue, at);
    await chrome.storage.local.set({ ...changed.queue ? { [QUEUE_KEY]: changed.queue } : {}, ...changed.at !== undefined ? { [QUEUE_AT_KEY]: changed.at } : {} });
    return changed.result;
  });
  queueTurn = turn.catch(() => {});
  return turn;
}
/** Adds links to the queue's end (room made by dropping links seen, when full): what was added, and what not. */
function queueLinks(links: QueuedLink[]): Promise<QueueAdding> {
  return changeQueue((queue, at) => {
    const { queue: changed, adding } = queuedWith(queue, links, at);
    return { queue: changed, result: adding };
  });
}
/** Takes a link out of the queue, and moves where it is at with it (atAfterDropping): one write. */
function dropQueued(url: string): Promise<void> {
  return changeQueue((queue, at) => ({ queue: queue.filter(link => link.url !== url), at: atAfterDropping(queue, at, url), result: undefined }));
}
/**
 * A link right-clicked into the queue, with what its page shows of it: asked of the tab's page where
 * the extension is on (LinkQueue.tsx `useQueueLinkDetails`), else the picture clicked on, if it was one.
 * Not added (full, or there already): the toolbar button says so for that tab.
 */
async function queueMenuLink(info: chrome.contextMenus.OnClickData, tab?: chrome.tabs.Tab): Promise<void> {
  const [link] = linksIn(info.linkUrl ?? '');
  if (!link) return;
  const found: QueuedLink | null = tab?.id === undefined ? null : await chrome.tabs.sendMessage(tab.id, { channel: 'queue-link', url: link.url }).catch(() => null);
  const title = typeof found?.title === 'string' ? found.title : undefined;
  const thumbnail = webUrl(found?.thumbnail) ?? (info.mediaType === 'image' ? webUrl(info.srcUrl) : null) ?? undefined;
  const adding = await queueLinks([{ ...link, title, thumbnail }]);
  const host = hostnameOf(tab?.url);
  if (!adding.added && tab?.id !== undefined && host) await showBadgeResult(tab.id, host, adding.full ? 'full' : '✗', `Queue: ${addingNote(adding)}`);
}
/**
 * Steps the queue (`next`, `previous`, or to a link by its address) and returns the link it is at now;
 * the queue keeps every link. Undefined: no such step (the end, the start, an address not queued).
 */
function stepQueued(step: string = 'next'): Promise<string | undefined> {
  return changeQueue((queue, at) => {
    // The queue is in storage a content script can write: only a web address is gone to (RULES.md 1.6).
    const to = stepTo(queue, at, step);
    return to && webUrl(to) ? { at: to, result: to } : { result: undefined };
  });
}
/** Sends a tab to the link a step of the queue leads to (`next` by default); false: there is none. */
async function goToQueued(tabId: number, step?: string): Promise<boolean> {
  const to = await stepQueued(step);
  if (to) await chrome.tabs.update(tabId, { url: to });
  return !!to;
}
/** Resolves once the tab has loaded a page begun after this was called (a "complete" of the page it was on doesn't count), or after `ms`, or when it is closed. */
function loaded(tabId: number, ms = 30000): Promise<void> {
  return new Promise(resolve => {
    let begun = false;
    const done = () => {
      clearTimeout(timer);
      chrome.tabs.onUpdated.removeListener(updated);
      chrome.tabs.onRemoved.removeListener(removed);
      resolve();
    };
    const updated = (id: number, change: chrome.tabs.TabChangeInfo) => {
      if (id !== tabId) return;
      if (change.status === 'loading') begun = true;
      else if (begun && change.status === 'complete') done();
    };
    const removed = (id: number) => { if (id === tabId) done(); };
    const timer = setTimeout(done, ms);
    chrome.tabs.onUpdated.addListener(updated);
    chrome.tabs.onRemoved.addListener(removed);
  });
}
/**
 * Goes to the link a step of the queue leads to (`next`, `previous`, or a link's address) in the tab,
 * as **next** does, the queue then at it; then asks
 * Obsidian Web Clipper to show its Reader over that page (`{ action: 'enterReader', tabId }`, to the
 * extension whose id is set; linkQueue.ts READER_REQUEST): its Reader in the page, which the extension
 * stays on (keepInPage). Only while the tab is on that very link once loaded: one the user went on
 * from meanwhile is left as it is, and so is one that redirected (the browser tells extensions no
 * redirect apart from a page gone on to); the queue then says the Reader wasn't asked. The clipper as
 * published answers no other extension: one that doesn't answer leaves the page as it is, and the
 * queue says how to turn the Reader on (`readerNote`, shown where the queue is open).
 */
async function readQueued(tabId: number, step?: string): Promise<void> {
  const next = await stepQueued(step);
  if (!next) return;
  const stored = await trustedGet(READER_ID_KEY); // set from the extension's window only, below
  const id = (typeof stored === 'string' ? stored : READER_ID_DEFAULT).trim();
  const arrived = loaded(tabId);
  await chrome.tabs.update(tabId, { url: next });
  await arrived;
  const now = (await chrome.tabs.get(tabId).catch(() => null))?.url;
  if (now !== next) return void await chrome.storage.local.set({ readerNote: now ? 'The tab isn\'t on the link (it went on, or the link redirected): the Reader wasn\'t asked; press Alt+Shift+R for it here' : '' });
  const set = !!readerUrl(id, '');
  const answer = set ? await chrome.runtime.sendMessage(id, { ...READER_REQUEST, tabId }).then(reply => reply ?? {}, () => null) : null;
  const note = answer?.success ? ''
    : !set ? 'Obsidian Web Clipper\'s id isn\'t set (reader id): press Alt+Shift+R, its shortcut, if it is installed'
    : answer ? 'Obsidian Web Clipper didn\'t open its Reader here: press Alt+Shift+R, its shortcut'
    : 'No extension with that id answered (not installed, or the published clipper, which answers no other extension): press Alt+Shift+R if it is installed';
  await chrome.storage.local.set({ readerNote: note });
}
// The extension whose Reader is told a tab's id: kept where content scripts can't write it, and taken
// from the window only (LinkQueue.tsx's **reader id**); what was set before is taken over once, at the start.
const READER_ID_KEY = 'readerExtensionId';
void trustedGet(READER_ID_KEY).catch(reportFailed('the Reader\'s extension id could not be read'));
chrome.runtime.onMessage.addListener((message, sender) => {
  if (message?.channel !== 'reader-id' || !fromExtensionPage(sender, 'panel.html') || typeof message.id !== 'string') return;
  void trustedSet(READER_ID_KEY, message.id.trim(), { mirror: false }).catch(reportFailed('the Reader\'s extension id could not be kept'));
});
// From the queue beside the on-page button (LinkQueue.tsx): only its own tab goes anywhere, and only to a link that waits.
// From the extension's window (its queue, on a tab with no web page of ours): the tab it shows, which it names.
chrome.runtime.onMessage.addListener((message, sender) => {
  if (!fromOwnExtension(sender) || message?.channel !== 'queue-next') return;
  // The window following no tab (none open yet) names none: nothing moves, not the window's own tab.
  const fromWindow = fromExtensionPage(sender, 'panel.html');
  if (fromWindow && typeof message.tabId !== 'number') return;
  const tabId = fromWindow ? message.tabId as number : sender.tab?.id;
  if (tabId === undefined) return;
  // A link by its address, or a step: previous, else next.
  const step = typeof message.url === 'string' ? message.url : message.step === 'previous' ? 'previous' : 'next';
  const go = message.reader === true ? readQueued : goToQueued;
  void go(tabId, step).catch(reportFailed('the queue\'s link could not be opened'));
});

// The queue's own changes, from its field, + this page, × and clear (LinkQueue.tsx): made here, in turn
// with every other (changeQueue), so the worker is the queue's one writer. An add answers what it did.
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (!fromOwnExtension(sender) || message?.channel !== 'queue-change') return;
  if (message.op === 'add' && Array.isArray(message.links)) {
    const links = (message.links as unknown[]).flatMap(link => {
      const url = webUrl((link as QueuedLink)?.url);
      return url ? [{ ...link as QueuedLink, url, thumbnail: webUrl((link as QueuedLink).thumbnail) ?? undefined }] : [];
    });
    queueLinks(links).then(respond, error => respond({ error: String(error) }));
    return true;
  }
  const change = message.op === 'drop' && typeof message.url === 'string' ? dropQueued(message.url)
    : message.op === 'clear' ? changeQueue(() => ({ queue: [], at: '', result: undefined })) : null;
  if (!change) return;
  change.then(() => respond({ ok: true }), error => respond({ error: String(error) }));
  return true;
});

chrome.contextMenus?.onClicked?.addListener((info, tab) => {
  if (info.menuItemId === 'panel-window') return void openPanelWindow().catch(() => {});
  if (info.menuItemId === QUEUE_ADD_MENU) return void queueMenuLink(info, tab).catch(reportFailed('the link could not be added to the queue'));
  if (info.menuItemId === 'queue-next') return void (tab?.id !== undefined && goToQueued(tab.id).catch(reportFailed('the queue\'s next link could not be opened')));
  const page = tab?.url;
  const host = hostnameOf(page);
  if (!(info.menuItemId in YT_DLP_MENU) || !tab?.id || !page || !host) return;
  const tabId = tab.id;
  void (async () => {
    const on = await isSiteOn(host);
    await showBadgeResult(tabId, host, '…', `yt-dlp is working on ${page}`);
    if (info.menuItemId === 'yt-dlp-download') {
      const reply = await downloadPage(tabId, page).catch(error => ({ error: String(error) }) as { started?: boolean; folder?: string; error?: string });
      await showBadgeResult(tabId, host, reply.started ? '↓' : '✗', reply.started ? `yt-dlp is downloading into ${reply.folder}` : `yt-dlp: ${reply.error}`);
    } else {
      const reply = await findPageMedia(tabId, page, on).catch(error => ({ found: 0, saved: false, error: String(error) }));
      await showBadgeResult(tabId, host, reply.found ? String(reply.found) : '✗',
        reply.found ? `yt-dlp found ${reply.found} URL(s)${reply.saved ? ', saved on this page\'s item' : ''}` : `yt-dlp: ${reply.error}`);
    }
  })();
});
