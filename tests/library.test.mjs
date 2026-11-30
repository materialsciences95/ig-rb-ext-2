import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'esbuild';

// The worker's IndexedDB store is swapped for `libraryStore`, which each test worker provides.
const fakeStore = { name: 'fake-store', setup(build) {
  build.onResolve({ filter: /\/store$/ }, () => ({ path: 'store', namespace: 'fake-store' }));
  build.onLoad({ filter: /.*/, namespace: 'fake-store' }, () => ({
    contents: 'export const loadLibrary = () => libraryStore.load(); export const saveLibrary = state => libraryStore.save(state);'
      + ' export const loadArchive = async () => libraryStore.loadArchive ? libraryStore.loadArchive() : [];'
      + ' export const saveArchive = items => libraryStore.saveArchive(items);'
      + ' export const loadBackups = async () => libraryStore.loadBackups ? libraryStore.loadBackups() : [];'
      + ' export const saveBackups = backups => libraryStore.saveBackups(backups);',
  }));
} };

// Vite's `?raw` imports (the worker's own source, for its guard log), as text.
const rawText = { name: 'raw-text', setup(build) {
  build.onResolve({ filter: /\?raw$/ }, args => ({ path: join(args.resolveDir, args.path.replace(/\?raw$/, '')), namespace: 'raw-text' }));
  build.onLoad({ filter: /.*/, namespace: 'raw-text' }, args => ({ contents: readFileSync(args.path, 'utf8'), loader: 'text' }));
} };

async function bundle(entry, format = 'esm') {
  const result = await build({ entryPoints: [entry], bundle: true, write: false, platform: 'node', format, plugins: [fakeStore, rawText] });
  return result.outputFiles[0].text;
}

// What every worker started here reported as a protection that didn't take hold (console.error): checked last.
const reported = [];

/**
 * Runs the worker against a test's stand-in of the chrome APIs. What it does at every start
 * and the tests don't look at is filled in where the stand-in leaves it out: its request
 * rules, and the registered scripts made to match the sites turned on (none).
 */
function runWorker(chrome, globals) {
  chrome.runtime.getURL ??= path => new URL(path, `chrome-extension://${chrome.runtime.id}/`).href;
  chrome.declarativeNetRequest ??= { RuleActionType: {}, HeaderOperation: {}, ResourceType: {}, updateSessionRules: async () => {} };
  chrome.scripting = { getRegisteredContentScripts: async () => [], ...chrome.scripting };
  chrome.storage.local = { get: async () => ({ activeSites: [] }), set: async () => {}, ...chrome.storage.local };
  const console = { log() {}, ...globals.console, error: (...args) => reported.push(args.map(String).join(' ')) };
  vm.runInNewContext(worker, { URL, ...globals, chrome, console }); // URL: every worker has it
}
const model = await import(`data:text/javascript;base64,${Buffer.from(await bundle('src/lib/library/model.ts')).toString('base64')}`);
const exports = await import(`data:text/javascript;base64,${Buffer.from(await bundle('src/lib/library/export.ts')).toString('base64')}`);
const listFilter = await import(`data:text/javascript;base64,${Buffer.from(await bundle('src/lib/library/filter.ts')).toString('base64')}`);
const worker = await bundle('src/background.ts', 'iife');
const tabIndex = await import(`data:text/javascript;base64,${Buffer.from(await bundle('src/lib/library/tabIndex.ts')).toString('base64')}`);
const item = (name, source = 'gallery') => ({ mediaUrl: `https://cdn.test/${name}.jpg`, postUrl: 'https://example.test/post', source, isVideo: false, username: null });
const collect = (...items) => ({ type: 'collect', added: items, updated: [] });

function startWorker(disk) {
  const listeners = [];
  const storageListeners = [];
  const unused = { addListener() {} }; // events of the toolbar button, which these tests don't use
  const chrome = {
    runtime: { id: 'extension', onMessage: { addListener: callback => { listeners.push(callback); } }, onInstalled: unused },
    action: { onClicked: unused },
    contextMenus: { onClicked: unused, create() {} },
    windows: { onRemoved: unused, onBoundsChanged: unused },
    commands: { onCommand: unused },
    tabs: { onUpdated: unused, onActivated: unused },
    storage: { local: {
      set: async entries => {
        if (model.REVISION_KEY in entries) disk.revision = entries[model.REVISION_KEY];
        if ('libraryBuiltWith' in entries) disk.builtWith = entries.libraryBuiltWith;
      },
      get: async () => ({ activeSites: [], libraryBuiltWith: disk.builtWith, archiveAt: disk.archiveAt, replaceKeywords: disk.keywords, linkQueue: disk.linkQueue, linkQueueAt: disk.linkQueueAt }),
    }, onChanged: { addListener: callback => { storageListeners.push(callback); } } },
  };
  // The version this worker is (a test that looks at backups gives one).
  if (disk.version) chrome.runtime.getManifest = () => ({ version: disk.version });
  const libraryStore = {
    load: async () => { await new Promise(resolve => setTimeout(resolve, 2)); return disk.state && structuredClone(disk.state); },
    save: async state => {
      await new Promise(resolve => setTimeout(resolve, 2));
      if (disk.fail) { disk.fail = false; throw new Error('QUOTA_BYTES quota exceeded'); }
      disk.state = structuredClone(state);
      disk.writes = (disk.writes ?? 0) + 1;
    },
    loadArchive: async () => structuredClone(disk.archive ?? []),
    saveArchive: async items => { disk.archive = structuredClone(items); },
    loadBackups: async () => structuredClone(disk.backups ?? []),
    saveBackups: async backups => {
      if (disk.failBackup) throw new Error('backup refused');
      disk.backups = structuredClone(backups);
    },
  };
  runWorker(chrome, { console, libraryStore });
  const ask = (message, channel) => new Promise(resolve => {
    const handled = listeners.map(listener => listener({ channel, ...message }, { id: 'extension' }, resolve));
    assert.deepEqual(handled.filter(Boolean), [true]);
  });
  const send = (action, since) => ask({ action, since }, 'media-library');
  /** A tab without a panel: sent the saved list's index, not its items. */
  send.lite = (action, since) => ask({ action, since, lite: true }, 'media-library');
  /** The archive and backups channel (read only). */
  send.archive = request => ask(request, 'media-archive');
  /** The user picks how many saved items to keep before archiving (stored as every setting is). */
  send.setArchiveAt = value => {
    disk.archiveAt = value;
    storageListeners.forEach(listener => listener({ archiveAt: { newValue: value } }, 'local'));
  };
  /** The user writes re-dl's keywords. */
  send.setKeywords = value => {
    disk.keywords = value;
    storageListeners.forEach(listener => listener({ replaceKeywords: { newValue: value } }, 'local'));
  };
  return send;
}

test('simultaneous tab writes merge, saves deduplicate, and a restarted worker restores everything', async () => {
  const disk = {};
  const send = startWorker(disk);
  await Promise.all([send(collect(item('a'))), send(collect(item('b', 'instagram')))]);
  await Promise.all([send({ type: 'save', items: [item('a')] }), send({ type: 'save', items: [item('b', 'instagram')] }), send({ type: 'save', items: [item('a')] })]);
  const result = await startWorker(disk)();
  assert.equal(result.state.detected.length, 2);
  assert.equal(result.state.saved.length, 2);
  assert.equal(result.state.revision, 5);
});

test('past its limit the saved list archives its oldest; exports read them, saving or restoring brings one back, and none is lost', async () => {
  const disk = {};
  const send = startWorker(disk);
  const many = Array.from({ length: model.ARCHIVE_AT }, (_, at) => item(`s${at}`));
  await send({ type: 'save', items: many });
  let state = (await send()).state;
  assert.equal(state.saved.length, model.ARCHIVE_AT);
  // One more passes the limit: the oldest go, down to what is kept.
  state = (await send({ type: 'save', items: [item('newest')] })).state;
  assert.equal(state.saved.length, model.ARCHIVE_KEEP);
  assert.equal(state.archived, model.ARCHIVE_AT + 1 - model.ARCHIVE_KEEP);
  assert.ok(state.saved.at(-1).mediaUrl.endsWith('/newest.jpg'));
  assert.equal(disk.archive.length, state.archived);
  assert.equal(disk.archive[0].mediaUrl, many[0].mediaUrl, 'the oldest first');
  // Read when asked, newest first a page at a time, or all of it for exports.
  const page = await send.archive({ op: 'page', offset: 0, limit: 10 });
  assert.equal(page.total, state.archived);
  assert.equal(page.items[0].mediaUrl, disk.archive.at(-1).mediaUrl);
  assert.equal((await send.archive({ op: 'all' })).items.length, state.archived);
  // Saved again, an archived item comes back (merged, not twice), newest.
  state = (await send({ type: 'save', items: [{ ...many[0], title: 'Again' }] })).state;
  assert.equal(state.saved.filter(saved => saved.mediaUrl === many[0].mediaUrl).length, 1);
  assert.equal(state.saved.at(-1).title, 'Again');
  assert.equal(state.archived, disk.archive.length);
  assert.ok(!disk.archive.some(archived => archived.mediaUrl === many[0].mediaUrl));
  // Restored by id, as the archived tab asks: every tab is sent the item itself.
  const id = disk.archive[0].id;
  const tab = (await send()).state.revision;
  const reply = await send({ type: 'restore', ids: [id] }, tab);
  assert.equal(reply.changes.at(-1).action.items[0].id, id);
  // A failed write loses nothing: the archive holds what the library would have left out.
  disk.fail = true;
  const failed = await send({ type: 'save', items: Array.from({ length: model.ARCHIVE_AT }, (_, at) => item(`more${at}`)) });
  assert.ok(failed.error);
  const ids = new Set([...disk.state.saved, ...disk.archive].map(kept => kept.id));
  assert.ok(ids.has(id) && ids.has(many[1].id ?? model.savedId(many[1])));
  // Clearing everything takes the archive too.
  state = (await send({ type: 'clearSaved' })).state;
  assert.deepEqual([state.saved.length, state.archived, disk.archive.length], [0, 0, 0]);
});

test('items from files go to the archive as they come, but those a re-dl keyword names; keywords decide which, and clearing imports clears the archived ones', async () => {
  const disk = { keywords: 'token=' };
  const send = startWorker(disk);
  const expired = { ...item('a'), mediaUrl: 'https://cdn.test/a.jpg?token=OLD' };
  let state = (await send({ type: 'import', items: [expired, item('b'), item('c')] })).state;
  // Only the one re-dl names is in every tab, to be replaced from what pages show.
  assert.deepEqual([...state.saved.map(saved => saved.mediaUrl)], [expired.mediaUrl]);
  assert.equal(state.archived, 2);
  assert.ok(disk.archive.every(archived => archived.imported));
  state = (await send({ type: 'save', items: [item('d')] })).state;
  assert.equal(state.saved.length, 2);
  // New keywords: the archived imports they name come back, those they don't any more go.
  const until = async check => { for (let tries = 0; tries < 50 && !check(); tries++) await new Promise(done => setTimeout(done, 10)); };
  send.setKeywords('b.jpg');
  await until(() => disk.state.saved.some(saved => saved.mediaUrl.endsWith('/b.jpg')) && !disk.state.saved.some(saved => saved.mediaUrl === expired.mediaUrl));
  assert.deepEqual([...disk.state.saved.map(saved => saved.mediaUrl.split('/').pop())].sort(), ['b.jpg', 'd.jpg']);
  assert.deepEqual(disk.archive.map(archived => archived.mediaUrl.split('/').pop()).sort(), ['a.jpg?token=OLD', 'c.jpg']);
  assert.equal(disk.state.archived, 2);
  // An archived import imported again comes back, merges, and goes back to the archive: it stays one.
  state = (await send({ type: 'import', items: [{ ...item('c'), title: 'Again' }] })).state;
  assert.equal(disk.archive.filter(archived => archived.mediaUrl.endsWith('/c.jpg')).length, 1);
  assert.equal(disk.archive.find(archived => archived.mediaUrl.endsWith('/c.jpg')).title, 'Again');
  // Clear → Imported items: the live ones and the archived ones; what was saved from pages stays.
  state = (await send({ type: 'clearSaved', imported: true })).state;
  assert.deepEqual([[...state.saved.map(saved => saved.mediaUrl.split('/').pop())], state.archived, disk.archive.length], [['d.jpg'], 0, 0]);
  // Restored by the user, an item from a file is saved: it stays, no longer imported.
  state = (await send({ type: 'import', items: [item('e')] })).state;
  assert.equal(state.archived, 1);
  state = (await send({ type: 'restore', ids: [disk.archive[0].id] })).state;
  const restored = state.saved.find(saved => saved.mediaUrl.endsWith('/e.jpg'));
  assert.ok(restored && !restored.imported, 'restored as saved');
  assert.deepEqual([state.archived, disk.archive.length], [0, 0]);
});

test('the archive\'s index finds archived items as the saved lookup does, without the items', () => {
  const page = { ...item('linked'), linkUrl: 'https://example.test/watch/1' };
  const bare = { ...item('bare'), postUrl: item('bare').mediaUrl, directUrls: ['https://cdn.test/direct.mp4'] };
  const archived = [page, bare, { ...item('from-file'), imported: true }].map(saved => ({ ...saved, id: model.savedId(saved) }));
  const entries = model.archiveIndexOf(archived);
  // A few short hashes an item, no URL.
  assert.ok(entries.every(entry => entry.every(part => typeof part === 'number' || /^[0-9a-z]{1,11}$/.test(part))));
  const lookup = model.archivedLookup(entries);
  const found = lookup(item('linked'));
  assert.equal(found.id, `${model.ARCHIVED_ID}${model.hashKey(archived[0].id)}`);
  assert.equal(found.archived, true);
  // The same file linking to another page is another item (two videos can share a poster).
  assert.equal(lookup({ ...item('linked'), linkUrl: 'https://example.test/watch/2' }), undefined);
  // A bare URL that is a direct URL of an archived item.
  assert.ok(lookup({ ...item('x'), mediaUrl: 'https://cdn.test/direct.mp4', postUrl: 'https://cdn.test/direct.mp4' }));
  assert.equal(lookup(item('from-file')).imported, true);
  assert.equal(lookup(item('other')), undefined);
  assert.equal(model.archivedLookup([])(item('linked')), undefined);
});

test('a tab names an archived item by its index id: removing it takes it out of the archive, new URLs update it there', async () => {
  const disk = { archiveAt: 500 };
  const send = startWorker(disk);
  await send({ type: 'save', items: Array.from({ length: 501 }, (_, at) => item(`z${at}`)) });
  let state = (await send()).state;
  assert.ok(state.archived > 0 && state.archiveVersion > 0);
  const { entries } = await send.archive({ op: 'index' });
  assert.equal(entries.length, state.archived);
  const [first, second] = disk.archive;
  const lookup = model.archivedLookup(entries);
  const named = lookup({ ...first, id: undefined });
  // The items a tab names, as it names them.
  const shown = (await send.archive({ op: 'items', ids: [named.id] })).items;
  assert.deepEqual([shown.length, shown[0].mediaUrl, shown[0].id], [1, first.mediaUrl, named.id]);
  // Removed from a card the index marked saved: out of the archive, the count with it.
  const before = state.archived;
  state = (await send({ type: 'unsave', id: named.id })).state;
  assert.equal(state.archived, before - 1);
  assert.ok(!disk.archive.some(archived => archived.id === first.id));
  // New URLs for an archived item (yt-dlp from its card): it gets them in the archive, and stays there.
  const other = lookup({ ...second, id: undefined });
  const archivedBefore = state.archived;
  state = (await send({ type: 'refresh', id: other.id, fields: { directUrls: ['https://cdn.test/new.mp4'] } })).state;
  assert.ok(!state.saved.some(saved => saved.id === second.id), 'still archived');
  assert.equal(state.archived, archivedBefore);
  assert.deepEqual([...disk.archive.find(archived => archived.id === second.id).directUrls], ['https://cdn.test/new.mp4']);
  // Tabs read the index again: it finds the item by its new URL.
  assert.ok(state.archiveVersion > 0);
  const again = model.archivedLookup((await send.archive({ op: 'index' })).entries);
  assert.ok(again({ ...item('x'), mediaUrl: 'https://cdn.test/new.mp4', postUrl: 'https://cdn.test/new.mp4' }));
  // Pulled out by the user: in the saved list, with them.
  state = (await send({ type: 'restore', ids: [other.id] })).state;
  assert.deepEqual([...state.saved.find(saved => saved.id === second.id).directUrls], ['https://cdn.test/new.mp4']);
});

test('how many saved items to keep is the user\'s: lowered it archives at once, never stops it, anything else is the default', async () => {
  const disk = {};
  const send = startWorker(disk);
  await send({ type: 'save', items: Array.from({ length: 600 }, (_, at) => item(`k${at}`)) });
  assert.equal((await send()).state.archived, undefined, 'under the default: nothing archived');
  send.setArchiveAt(500);
  const until = async check => { for (let tries = 0; tries < 50 && !check(); tries++) await new Promise(done => setTimeout(done, 10)); };
  await until(() => disk.state.saved.length < 600);
  const { keep } = model.archiveLimits(500);
  assert.deepEqual([disk.state.saved.length, disk.state.archived, disk.archive.length], [keep, 600 - keep, 600 - keep]);
  // Never: however many are saved, none is archived.
  send.setArchiveAt(0);
  await send({ type: 'save', items: Array.from({ length: 2000 }, (_, at) => item(`n${at}`)) });
  assert.equal(disk.state.saved.length, keep + 2000);
  // A value that is no choice (a page could write one) is the default.
  assert.equal(model.archiveAtOf(1), model.ARCHIVE_AT);
  assert.equal(model.archiveAtOf('500'), model.ARCHIVE_AT);
  assert.equal(model.archiveAtOf(200), 200, '200 is a choice');
  send.setArchiveAt(1);
  await until(() => disk.state.saved.length < keep + 2000);
  assert.equal(disk.state.saved.length, model.ARCHIVE_KEEP);
});

test('a new version keeps a copy of the saved list before it first writes it, three at most', async () => {
  const disk = { version: '4.36.0', builtWith: '4.35.0' };
  let send = startWorker(disk);
  await send({ type: 'save', items: [item('a')] }); // nothing saved yet: nothing to keep
  assert.equal(disk.backups, undefined);
  assert.equal(disk.builtWith, '4.36.0');
  await send({ type: 'save', items: [item('b')] });
  send = startWorker(disk); // the same version again: no copy
  await send({ type: 'save', items: [item('c')] });
  assert.equal(disk.backups, undefined);
  for (const version of ['4.37.0', '4.38.0', '4.39.0', '4.40.0']) {
    disk.version = version;
    send = startWorker(disk);
    await send({ type: 'save', items: [item(version)] });
  }
  assert.deepEqual(disk.backups.map(backup => backup.before), ['4.38.0', '4.39.0', '4.40.0']);
  const listed = (await send.archive({ op: 'backups' })).backups;
  assert.deepEqual(listed.map(backup => [backup.version, backup.count]), [['4.37.0', 4], ['4.38.0', 5], ['4.39.0', 6]]);
  assert.equal((await send.archive({ op: 'backup', index: 0 })).items.length, 4);
  // The queue of links goes into the copy, with the link it was at; a queue alone is reason enough for one.
  disk.linkQueue = [{ url: 'https://a.example/1', title: 'One' }, { url: 'https://a.example/2' }];
  disk.linkQueueAt = 'https://a.example/1';
  disk.version = '4.40.1';
  send = startWorker(disk);
  await send({ type: 'save', items: [item('queued')] });
  const withQueue = (await send.archive({ op: 'backups' })).backups.at(-1);
  assert.deepEqual([withQueue.before, withQueue.queue], ['4.40.1', 2]);
  const kept = await send.archive({ op: 'backupQueue', index: withQueue.index });
  assert.deepEqual([kept.queue.map(link => link.url), kept.at], [['https://a.example/1', 'https://a.example/2'], 'https://a.example/1']);
  const queueOnly = { version: '4.0.0', builtWith: '3.9.0', linkQueue: [{ url: 'https://b.example/' }] };
  await startWorker(queueOnly)();
  assert.deepEqual(queueOnly.backups?.map(backup => backup.queue.length), [1], 'nothing saved, a queue: copied');
  // No copy, no write: a new version must not write over the only one.
  disk.version = '4.41.1';
  disk.failBackup = true;
  const before = disk.writes;
  assert.ok((await startWorker(disk)({ type: 'save', items: [item('x')] })).error);
  assert.equal(disk.writes, before);
});

test('clearing detected affects only that collector and preserves the independent saved list', async () => {
  const send = startWorker({});
  await send(collect(item('a'), item('b', 'instagram')));
  await send({ type: 'save', items: [item('a')] });
  const result = await send({ type: 'clearDetected', source: 'gallery' });
  assert.equal(result.state.detected.length, 1);
  assert.equal(result.state.detected[0].source, 'instagram');
  assert.equal(result.state.saved.length, 1);
  const unsaved = await send({ type: 'unsave', id: result.state.saved[0].id });
  assert.equal(unsaved.state.saved.length, 0);
  assert.equal(unsaved.state.detected.length, 1);
});

test('unchanged snapshots and stale metadata cannot resurrect a removal', () => {
  const original = item('a');
  const previous = new Map([[model.itemKey(original), original]]);
  assert.deepEqual(model.snapshotChanges(previous, [original]), { added: [], updated: [] });
  let state = model.applyAction(model.emptyLibrary(), collect(original));
  state = model.applyAction(state, { type: 'remove', source: 'gallery', mediaUrl: original.mediaUrl });
  const delta = model.snapshotChanges(previous, [{ ...original, username: 'changed' }]);
  state = model.applyAction(state, { type: 'collect', ...delta });
  assert.equal(state.detected.length, 0);
});

test('dimensions reach detected and saved records without reinserting removed media', () => {
  let state = model.applyAction(model.emptyLibrary(), collect(item('a')));
  state = model.applyAction(state, { type: 'save', items: [item('a')] });
  state = model.applyAction(state, { type: 'dimensions', mediaUrl: item('a').mediaUrl, width: 1920, height: 1080 });
  assert.equal(state.detected[0].width, 1920);
  assert.equal(state.saved[0].height, 1080);
  assert.equal(model.applyAction(state, { type: 'dimensions', mediaUrl: item('a').mediaUrl, width: NaN, height: 4 }), state);
});

test('storage errors do not report a successful save or break subsequent requests', async () => {
  const disk = { fail: true };
  const send = startWorker(disk);
  const failure = await send(collect(item('a')));
  assert.match(failure.error, /quota/);
  assert.equal(disk.state, undefined);
  const success = await send(collect(item('b')));
  assert.equal(success.state.detected.length, 1);
  assert.equal(success.state.detected[0].mediaUrl, item('b').mediaUrl);
});

test('exports include only supplied saved items, preserve metadata/audio, and escape bookmark markup', () => {
  const saved = { ...item('a'), username: '<script>"&', mediaUrl: 'https://example.test/a?x=1&y="2"', audioUrl: 'https://example.test/audio.m4a', width: 640, height: 480 };
  assert.equal(exports.exportContent([saved], 'text'), `${saved.mediaUrl}\n${saved.audioUrl}`);
  assert.deepEqual(JSON.parse(exports.exportContent([saved], 'json')), [saved]);
  const html = exports.exportContent([saved], 'bookmarks');
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('&lt;script&gt;&quot;&amp;'));
  assert.ok(html.includes('&amp;y=&quot;2&quot;'));
  assert.ok(html.includes(saved.audioUrl));
});

test('removing blocks the media from future collection until unblocked', () => {
  let state = model.applyAction(model.emptyLibrary(), collect(item('a'), item('b')));
  state = model.applyAction(state, { type: 'remove', source: 'gallery', mediaUrl: item('a').mediaUrl });
  state = model.applyAction(state, collect(item('a')));
  assert.deepEqual(state.detected.map(value => value.mediaUrl), [item('b').mediaUrl]);
  assert.deepEqual(state.blocked, [item('a').mediaUrl]);
  state = model.applyAction(state, { type: 'clearBlocked' });
  state = model.applyAction(state, collect(item('a')));
  assert.equal(state.detected.length, 2);
});

test('undoing ×: the item back in its place and unblocked; undoing unblock all: blocked again', () => {
  let state = model.applyAction(model.emptyLibrary(), { ...collect(item('a')), at: 1 });
  state = model.applyAction(state, { ...collect(item('b')), at: 2 });
  state = model.applyAction(state, { ...collect(item('c')), at: 3 });
  const removed = state.detected[1];
  state = model.applyAction(state, { type: 'remove', source: 'gallery', mediaUrl: removed.mediaUrl });
  state = model.applyAction(state, { type: 'unblock', mediaUrls: [removed.mediaUrl], items: [removed] });
  assert.deepEqual(state.detected.map(value => value.mediaUrl), ['a', 'b', 'c'].map(name => item(name).mediaUrl));
  assert.deepEqual(state.blocked, []);
  // Unblocking one keeps the others blocked.
  state = model.applyAction(state, { type: 'remove', source: 'gallery', mediaUrl: item('a').mediaUrl });
  state = model.applyAction(state, { type: 'remove', source: 'gallery', mediaUrl: item('c').mediaUrl });
  state = model.applyAction(state, { type: 'unblock', mediaUrls: [item('a').mediaUrl] });
  assert.deepEqual(state.blocked, [item('c').mediaUrl]);
  assert.equal(state.detected.length, 1, 'unblocked alone, nothing comes back to the list');
  const before = state.blocked;
  state = model.applyAction(state, { type: 'clearBlocked' });
  state = model.applyAction(state, { type: 'block', mediaUrls: before });
  assert.deepEqual(state.blocked, before);
  assert.equal(model.applyAction(state, { type: 'block', mediaUrls: before }), state, 'blocked already: no change');
});

test('undoing remove puts the saved item back where it was, once', () => {
  let state = model.applyAction(model.emptyLibrary(), { type: 'save', items: [item('a'), item('b'), item('c')] });
  const [, held] = state.saved;
  state = model.applyAction(state, { type: 'unsave', id: held.id });
  state = model.applyAction(state, { type: 'resave', item: held, at: 1 });
  assert.deepEqual(state.saved.map(value => value.mediaUrl), ['a', 'b', 'c'].map(name => item(name).mediaUrl));
  assert.equal(model.applyAction(state, { type: 'resave', item: held, at: 1 }), state, 'saved again meanwhile: no second copy');
});

test('libraries stored before blocking existed still accept removals', () => {
  const legacy = { version: 1, revision: 3, detected: [item('a')], saved: [] };
  const state = model.applyAction(legacy, { type: 'remove', source: 'gallery', mediaUrl: item('a').mediaUrl });
  assert.deepEqual(state.blocked, [item('a').mediaUrl]);
});

test('re-detected media keeps its place and first detection time, gaining what is new', () => {
  let state = model.applyAction(model.emptyLibrary(), { ...collect(item('a'), item('b'), item('c')), at: 1000 });
  // Found again (a reload, another page, another tab), with a size this time; and something new.
  state = model.applyAction(state, { ...collect({ ...item('a'), width: 640, height: 480 }, item('d')), at: 2000 });
  assert.deepEqual(state.detected.map(value => value.mediaUrl), ['a', 'b', 'c', 'd'].map(name => item(name).mediaUrl));
  assert.equal(state.detected[0].width, 640);
  assert.equal(state.detected[0].detectedAt, 1000);
  assert.equal(state.detected[3].detectedAt, 2000);
  // Metadata-only updates keep the position too.
  state = model.applyAction(state, { type: 'collect', added: [], updated: [{ ...item('b'), username: 'x' }] });
  assert.equal(state.detected[1].username, 'x');
});

test('clearing without a source empties every detected item but keeps saved and blocked', () => {
  let state = model.applyAction(model.emptyLibrary(), collect(item('a'), item('b', 'instagram'), item('c')));
  state = model.applyAction(state, { type: 'save', items: [item('a')] });
  state = model.applyAction(state, { type: 'remove', source: 'gallery', mediaUrl: item('c').mediaUrl });
  state = model.applyAction(state, { type: 'clearDetected' });
  assert.deepEqual(state.detected, []);
  assert.equal(state.saved.length, 1);
  assert.deepEqual(state.blocked, [item('c').mediaUrl]);
  assert.equal(state.detectedEpoch, 1);
});

test('JSON and bookmark exports carry the original post URL alongside the direct media URL', () => {
  const media = { ...item('a'), postUrl: 'https://site.test/post/1?x=1&y=2', username: 'user' };
  const [exported] = JSON.parse(exports.exportContent([media], 'json'));
  assert.deepEqual(Object.keys(exported).slice(0, 2), ['mediaUrl', 'postUrl']);
  assert.equal(exported.postUrl, media.postUrl);
  const html = exports.exportContent([media], 'bookmarks');
  assert.ok(html.includes(`<A HREF="${media.mediaUrl}">user · https://site.test/post/1?x=1&amp;y=2</A>`));
  // No duplicate when the post URL is the media itself.
  const self = exports.exportContent([{ ...item('b'), postUrl: item('b').mediaUrl }], 'bookmarks');
  assert.ok(self.includes('>Media 1</A>'));
});

test('tabs that pass their revision get only the missed changes, and replaying them matches the library', async () => {
  const disk = {};
  const send = startWorker(disk);
  const { state: start } = await send();
  await send(collect(item('a')));
  await send({ type: 'save', items: [item('a')] });
  // Worker replies come from its vm realm; copy them out for strict comparison.
  const reply = structuredClone(await send(collect(item('b')), start.revision));
  assert.equal(reply.state, undefined);
  assert.deepEqual(reply.changes.map(change => change.revision), [1, 2, 3]);
  assert.deepEqual(model.applyChanges(structuredClone(start), reply.changes), disk.state);
  assert.equal(disk.revision, 3);
  assert.equal((await send(undefined, 3)).changes.length, 0);
  // A restarted worker has no change log, so it sends the full state instead.
  assert.equal((await startWorker(disk)(undefined, 1)).state.revision, 3);
});

test('replaying changes with a gap asks for the full state', () => {
  const change = revision => ({ revision, action: collect(item(String(revision))) });
  assert.equal(model.applyChanges(model.emptyLibrary(), [change(2)]), null);
  assert.equal(model.applyChanges(model.emptyLibrary(), [change(1)]).detected.length, 1);
});

test('the detected list keeps only the newest MAX_DETECTED items', () => {
  const items = Array.from({ length: model.MAX_DETECTED + 5 }, (_, i) => item(String(i)));
  const state = model.applyAction(model.emptyLibrary(), collect(...items));
  assert.equal(state.detected.length, model.MAX_DETECTED);
  assert.equal(state.detected[0].mediaUrl, item('5').mediaUrl);
});

test('media a page sends again is never what the full detected list drops', () => {
  // A page visited first, then many others: its media is the oldest in the list.
  const page = [item('page-1'), item('page-2')];
  const others = Array.from({ length: model.MAX_DETECTED - 2 }, (_, i) => item(String(i)));
  let state = model.applyAction(model.applyAction(model.emptyLibrary(), collect(...page)), collect(...others));
  assert.equal(state.detected.length, model.MAX_DETECTED);
  // The page shown again sends its media along with something new: the list drops another's oldest instead.
  state = model.applyAction(state, collect(...page, item('new')));
  const urls = state.detected.map(found => found.mediaUrl);
  assert.equal(urls.length, model.MAX_DETECTED);
  assert.ok(urls.includes(item('page-1').mediaUrl) && urls.includes(item('page-2').mediaUrl) && urls.includes(item('new').mediaUrl));
  assert.ok(!urls.includes(item('0').mediaUrl), 'the oldest of the rest went');
  assert.deepEqual(urls.slice(0, 2), [item('page-1').mediaUrl, item('page-2').mediaUrl], 'and the page\'s media keeps its place');
});

test('a tab that missed a clear brings nothing back, but its new details still count', () => {
  let state = model.applyAction(model.emptyLibrary(), collect(item('kept')));
  state = model.applyAction(state, { type: 'clearDetected' });
  state = model.applyAction(state, collect(item('kept')));
  // A tab hidden through the clear (epoch 0) sends what it found when shown again.
  const stale = model.applyAction(state, { ...collect({ ...item('kept'), width: 300, height: 200 }, item('old')), epoch: 0 });
  assert.deepEqual(stale.detected.map(found => [found.mediaUrl, found.width]), [[item('kept').mediaUrl, 300]]);
  // One that took the clear adds as before; one that names no clear (not read the library yet) too.
  assert.equal(model.applyAction(state, { ...collect(item('old')), epoch: 1 }).detected.length, 2);
  assert.equal(model.applyAction(state, collect(item('old'))).detected.length, 2);
});

test('a collect of what the library holds as it is changes nothing', () => {
  const state = model.applyAction(model.emptyLibrary(), collect(item('a'), item('b')));
  assert.equal(model.applyAction(state, collect(item('a'), item('b'))), state, 'sent again (a scan, a tab shown again): no new revision');
  assert.notEqual(model.applyAction(state, collect({ ...item('a'), width: 300, height: 200 })), state, 'a new detail is a change');
});

test('a burst of requests is saved in a few batched writes, and every tab gets its reply', async () => {
  const disk = { writes: 0 };
  const send = startWorker(disk);
  const replies = await Promise.all(Array.from({ length: 20 }, (_, i) => send({ type: 'save', items: [item(String(i))] })));
  assert.ok(replies.every(reply => reply.state));
  assert.equal(replies.at(-1).state.saved.length, 20);
  assert.ok(disk.writes <= 2, `expected batched writes, got ${disk.writes}`);
});

test('an item with direct URLs exports those, not the media it was first collected with', () => {
  const found = { ...item('thumb'), linkUrl: 'https://site.test/video/1', directUrls: ['https://cdn.test/real.mp4'], audioUrl: 'https://cdn.test/sound.m4a' };
  assert.equal(exports.exportContent([found, item('plain')], 'text'), `https://cdn.test/real.mp4\nhttps://cdn.test/sound.m4a\n${item('plain').mediaUrl}`);
  const html = exports.exportContent([found], 'bookmarks');
  assert.ok(html.includes('HREF="https://cdn.test/real.mp4"'));
  assert.ok(!html.includes(found.mediaUrl));
  // A later yt-dlp run replaces the URLs found before.
  let state = model.applyAction(model.emptyLibrary(), { type: 'save', items: [found] });
  state = model.applyAction(state, { type: 'save', items: [{ ...found, directUrls: ['https://cdn.test/newer.mp4'] }] });
  assert.deepEqual(state.saved[0].directUrls, ['https://cdn.test/newer.mp4']);
});

test('every export format imports back into saved items', () => {
  const saved = [
    { ...item('a'), username: 'alice', postUrl: 'https://example.test/p/1', audioUrl: 'https://cdn.test/a.m4a', width: 640, height: 480 },
    { ...item('b', 'instagram'), mediaUrl: 'https://cdn.test/b.mp4', isVideo: true },
  ];
  const fromJson = exports.importContent(exports.exportContent(saved, 'json'), 'saved.json');
  assert.deepEqual(fromJson, saved);
  const fromBookmarks = exports.importContent(exports.exportContent(saved, 'bookmarks'), 'saved.html');
  assert.deepEqual(fromBookmarks.map(({ mediaUrl, postUrl, username, audioUrl, isVideo }) => ({ mediaUrl, postUrl, username, audioUrl, isVideo })), [
    { mediaUrl: saved[0].mediaUrl, postUrl: saved[0].postUrl, username: 'alice', audioUrl: saved[0].audioUrl, isVideo: false },
    { mediaUrl: saved[1].mediaUrl, postUrl: saved[1].postUrl, username: null, audioUrl: undefined, isVideo: true },
  ]);
  const fromText = exports.importContent('https://cdn.test/x.jpg\nnot a url\njavascript:alert(1)\nhttps://cdn.test/y.mp4', 'urls.txt');
  assert.deepEqual(fromText.map(value => [value.mediaUrl, value.isVideo]), [['https://cdn.test/x.jpg', false], ['https://cdn.test/y.mp4', true]]);
  assert.throws(() => exports.importContent('{"not": "a list"}', 'bad.json'));
});

test('a saved thumbnail is the page it leads to: other thumbnails of it and its direct URLs land on the same item', () => {
  const thumbnail = { ...item('thumb'), linkUrl: 'https://site.test/video/1', title: 'Working out' };
  let state = model.applyAction(model.emptyLibrary(), { type: 'save', items: [thumbnail, item('other')] });
  // The same page from another thumbnail (a larger copy, a link with a #fragment): still one item, in its place.
  state = model.applyAction(state, { type: 'save', items: [{ ...item('thumb-large'), linkUrl: 'https://site.test/video/1#comments' }] });
  assert.deepEqual(state.saved.map(saved => saved.mediaUrl), [item('thumb-large').mediaUrl, item('other').mediaUrl]);
  assert.equal(state.saved[0].title, 'Working out');
  // The page's direct URLs are kept on it; a later run replaces them, whatever their tokens.
  const id = state.saved[0].id;
  state = model.applyAction(state, { type: 'refresh', id, fields: { directUrls: ['https://cdn.test/v.mp4?token=A'] } });
  state = model.applyAction(state, { type: 'refresh', id, fields: { directUrls: ['https://cdn.test/v.mp4?token=B'] } });
  assert.equal(state.saved.length, 2);
  assert.deepEqual(state.saved[0].directUrls, ['https://cdn.test/v.mp4?token=B']);
  // A plain file saved first becomes the page's item once its thumbnail is saved with the link.
  state = model.applyAction(model.emptyLibrary(), { type: 'save', items: [item('thumb')] });
  state = model.applyAction(state, { type: 'save', items: [thumbnail] });
  assert.deepEqual(state.saved.map(saved => [saved.id, saved.linkUrl]), [['page:https://site.test/video/1', thumbnail.linkUrl]]);
  // Two pages that share a poster (a site's logo) stay two items.
  state = model.applyAction(state, { type: 'save', items: [{ ...item('thumb'), linkUrl: 'https://site.test/video/2' }] });
  assert.equal(state.saved.length, 2);
});

test('a picture of a page shows saved in the size saved only, and another size saved takes its place', () => {
  const link = 'https://site.test/pic/1';
  const size = (name, width) => ({ ...item(name), linkUrl: link, width, height: width, sizeGroup: 'g', sizeRank: 0 });
  let state = model.applyAction(model.emptyLibrary(), { type: 'save', items: [size('thumb', 300), item('other')] });
  let lookup = model.savedLookup(state.saved);
  // The thumbnail is saved; the page's other sizes, and the full size on the page itself, are not.
  assert.equal(lookup(size('thumb')).id, `page:${link}`);
  assert.equal(lookup(size('medium')), undefined);
  assert.equal(lookup({ ...item('full'), postUrl: link, linkUrl: link }), undefined);
  // Another listing's thumbnail of the page, not one of the picture's sizes, is the page's item still.
  assert.ok(lookup({ ...item('thumb-elsewhere'), postUrl: 'https://site.test/search', linkUrl: link }));
  // The tab's index answers the same.
  const indexed = model.indexLookup(model.archiveIndexOf(state.saved), 'saved:', false);
  assert.ok(indexed(size('thumb')));
  assert.equal(indexed(size('medium')), undefined);
  // Saved, the full size takes the thumbnail's place (one item for the page), with its own measures.
  state = model.applyAction(state, { type: 'save', items: [{ ...size('full'), width: undefined, height: undefined }] });
  assert.deepEqual(state.saved.map(saved => [saved.id, saved.mediaUrl, saved.width]),
    [[`page:${link}`, item('full').mediaUrl, undefined], [model.savedId(item('other')), item('other').mediaUrl, undefined]]);
  lookup = model.savedLookup(state.saved);
  assert.ok(lookup(size('full')));
  assert.equal(lookup(size('thumb')), undefined);
  // A video's thumbnails, or one resolved to the page's video, stand for the page whatever the file.
  const resolved = model.applyAction(state, { type: 'refresh', id: `page:${link}`, fields: { directUrls: ['https://cdn.test/v.mp4'] } });
  assert.ok(model.savedLookup(resolved.saved)(size('thumb')));
});

test('archived, a picture of a page still shows saved in its own size only; another size saved brings it back in that size', async () => {
  const disk = {};
  const send = startWorker(disk);
  const link = 'https://site.test/pic/2';
  const size = name => ({ ...item(name), linkUrl: link, sizeGroup: 'g', sizeRank: 0 });
  await send({ type: 'save', items: [size('thumb'), { ...item('clip'), isVideo: true, title: 'A clip' }] });
  let state = (await send({ type: 'archive', ids: [`page:${link}`] })).state;
  assert.deepEqual([state.saved.length, state.archived], [1, 1]);
  const archived = model.archivedLookup((await send.archive({ op: 'index' })).entries);
  assert.ok(archived(size('thumb'))?.archived, 'the size saved shows saved from the archive');
  assert.equal(archived(size('medium')), undefined, 'another size does not');
  // The archive's pages are what the search field matches (filter.ts), as every list's are.
  const page = async text => (await send.archive({ op: 'page', offset: 0, limit: 10, text })).total;
  assert.deepEqual([await page(' THUMB '), await page('clip'), await page('   '), await page()], [1, 0, 1, 1]);
  // Saved in another size, it comes back from the archive in that size: one item for the page.
  state = (await send({ type: 'save', items: [size('medium')] })).state;
  assert.deepEqual([state.archived, disk.archive.length], [0, 0]);
  assert.deepEqual(Array.from(state.saved.filter(saved => saved.linkUrl === link), saved => saved.mediaUrl), [item('medium').mediaUrl]);
});

test('the search field: text in the address, link or title, ignoring case; blank or spaces for none', () => {
  const held = { ...item('cat'), linkUrl: 'https://site.test/pets/1', title: 'Sleepy Tabby' };
  const on = text => listFilter.matchesText(held, text);
  assert.deepEqual([on(''), on('   '), on('CAT'), on('pets/1'), on('tabby'), on('dog')], [true, true, true, true, true, false]);
});

test('a ChatGPT diagram\'s raster (a picture that is its own address): searched by its title, named by its hash, back from a JSON file; an SVG never', () => {
  const raster = `data:image/webp;base64,${'UklGRcatQUJQ'.repeat(400)}`;
  const diagram = { mediaUrl: raster, postUrl: 'https://chatgpt.com/c/1', source: 'gallery', isVideo: false, title: 'Org chart' };
  assert.deepEqual([listFilter.matchesText(diagram, 'cat'), listFilter.matchesText(diagram, 'chart')], [false, true], 'not by the letters of its data');
  const id = model.savedId(diagram);
  assert.match(id, /^file:data:[0-9a-z]+$/, 'its id is short, not its data again');
  assert.notEqual(id, model.savedId({ ...diagram, mediaUrl: raster.replace('UklG', 'UklH') }));
  const svg = { ...diagram, mediaUrl: 'data:image/svg+xml;charset=utf-8,%3Csvg%20onload%3D%22alert(1)%22%3E' };
  const back = exports.importContent(exports.exportContent([diagram, svg], 'json'), 'saved.json');
  assert.deepEqual(back.map(item => [item.mediaUrl, item.title]), [[raster, 'Org chart']], 'the raster comes back; the SVG does not');
});

test('a tab takes back what it listed (a video\'s poster, once the video is known): gone from the detected list, a saved copy kept', () => {
  const poster = item('poster');
  const clip = { ...item('clip'), mediaUrl: 'https://cdn.test/clip.mp4', isVideo: true, thumbnailUrl: poster.mediaUrl };
  let state = model.applyAction(model.emptyLibrary(), collect(poster, item('other', 'instagram')));
  state = model.applyAction(state, { type: 'save', items: [poster] });
  state = model.applyAction(state, { type: 'collect', added: [clip], updated: [], withdrawn: [model.itemKey(poster)] });
  assert.deepEqual(state.detected.map(held => held.mediaUrl), [item('other').mediaUrl, clip.mediaUrl]);
  assert.deepEqual(state.saved.map(held => held.mediaUrl), [poster.mediaUrl], 'what was saved stays saved');
  assert.equal(model.applyAction(state, { type: 'collect', added: [], updated: [], withdrawn: [model.itemKey(poster)] }), state, 'nothing left to take back');
  // Another source's item of the same address is another item.
  assert.equal(model.applyAction(state, { type: 'collect', added: [], updated: [], withdrawn: [model.itemKey(item('other'))] }), state);
});

test('a page link several pictures share leaves their detected copies, and each picture saves on its own', () => {
  const album = 'https://site.test/album';
  const picture = n => ({ ...item(`dress-${n}`), postUrl: 'https://site.test/viewer', linkUrl: album });
  let state = model.applyAction(model.emptyLibrary(), collect(picture(102)));
  state = model.applyAction(state, { type: 'save', items: [picture(102)] });
  state = model.applyAction(state, collect(picture(103)));
  // The tab finds the album is both pictures' link: none of theirs.
  state = model.applyAction(state, { type: 'collect', added: [], updated: [], unlinked: [picture(102).mediaUrl, picture(103).mediaUrl] });
  assert.deepEqual(state.detected.map(held => held.linkUrl), [undefined, undefined]);
  assert.equal(model.applyAction(state, { type: 'collect', added: [], updated: [], unlinked: [picture(103).mediaUrl] }), state, 'nothing left to unlink');
  const lookup = model.savedLookup(state.saved);
  const [shown102, shown103] = state.detected;
  assert.ok(lookup(shown102), 'the one saved under the album still shows saved');
  assert.equal(lookup(shown103), undefined, 'the other does not');
  state = model.applyAction(state, { type: 'save', items: [shown103] });
  assert.deepEqual(Array.from(state.saved, held => held.mediaUrl), [picture(102).mediaUrl, picture(103).mediaUrl], 'saved alongside, not in its place');
});

test('an Instagram post saved again under new URLs stays the same items', () => {
  const post = 'https://www.instagram.com/p/ABC/';
  const media = (host, token) => ({ ...item('x', 'instagram'), postUrl: post, mediaUrl: `https://${host}.cdninstagram.com/v/t51/123_456_n.jpg?oe=${token}` });
  const slide = { ...media('scontent-a', 'AAAA'), mediaUrl: 'https://scontent-a.cdninstagram.com/v/t51/999_n.jpg' };
  let state = model.applyAction(model.emptyLibrary(), { type: 'save', items: [media('scontent-a', 'AAAA'), slide] });
  state = model.applyAction(state, { type: 'save', items: [media('scontent-b', 'BBBB')] });
  assert.deepEqual(state.saved.map(saved => saved.mediaUrl), [media('scontent-b', 'BBBB').mediaUrl, slide.mediaUrl]);
});

test('removing and updating address one saved item by its id, and a late update never brings a removed one back', () => {
  let state = model.applyAction(model.emptyLibrary(), { type: 'save', items: [item('a'), item('b')] });
  const [a, b] = state.saved;
  state = model.applyAction(state, { type: 'update', id: a.id, fields: { title: 'From the page', titleFromPage: true } });
  assert.deepEqual([state.saved[0].title, state.saved[1].title], ['From the page', undefined]);
  // The same update again changes nothing, so nothing is stored or sent for it.
  assert.equal(model.applyAction(state, { type: 'update', id: a.id, fields: { title: 'From the page', titleFromPage: true } }), state);
  state = model.applyAction(state, { type: 'unsave', id: a.id });
  assert.deepEqual(state.saved.map(saved => saved.id), [b.id]);
  assert.equal(model.applyAction(state, { type: 'update', id: a.id, fields: { title: 'Late' } }), state);
  assert.equal(model.applyAction(state, { type: 'refresh', id: a.id, fields: { directUrls: ['https://cdn.test/late.mp4'] } }), state);
});

test('importing several files keeps one item per media, and what is saved already wins over a file', () => {
  const fresh = { ...item('a'), title: 'Kept', width: 640, height: 480 };
  let state = model.applyAction(model.emptyLibrary(), { type: 'save', items: [fresh] });
  const first = exports.importContent(`${item('a').mediaUrl}\n${item('b').mediaUrl}`, 'one.txt');
  const second = exports.importContent(JSON.stringify([{ ...item('b'), title: 'B' }, { ...item('c'), title: 'C' }, { ...item('a'), title: 'Older' }]), 'two.json');
  state = model.applyAction(state, { type: 'import', items: [...first, ...second] });
  assert.deepEqual(state.saved.map(saved => [saved.mediaUrl, saved.title]), [[item('a').mediaUrl, 'Kept'], [item('b').mediaUrl, 'B'], [item('c').mediaUrl, 'C']]);
  assert.equal(state.saved[0].width, 640);
  // An item that shows a file's URL is as old as the file; one saved from a page with a newer URL is not.
  assert.deepEqual(state.saved.map(saved => !!saved.imported), [true, true, true]);
  const post = 'https://www.instagram.com/p/ABC/';
  const current = { ...item('x', 'instagram'), postUrl: post, mediaUrl: 'https://scontent.cdninstagram.com/v/1_n.jpg?oe=NEW' };
  state = model.applyAction(model.emptyLibrary(), { type: 'save', items: [current] });
  state = model.applyAction(state, { type: 'import', items: [{ ...current, mediaUrl: 'https://scontent.cdninstagram.com/v/1_n.jpg?oe=OLD', caption: 'From the file' }] });
  assert.deepEqual(state.saved.map(({ id, ...saved }) => saved), [{ ...current, caption: 'From the file' }]);
});

test('every field of a saved item survives a JSON export and import into an empty library', () => {
  const full = {
    mediaUrl: 'https://cdn.test/thumb.jpg', postUrl: 'https://site.test/list', linkUrl: 'https://site.test/video/1', title: 'A title', titleFromPage: true,
    directUrls: ['https://cdn.test/v.mp4', 'https://cdn.test/v2.mp4'], source: 'gallery', isVideo: true, isAudio: true, username: 'alice', caption: 'A caption',
    postedAt: '2026-09-26T00:01:08.000Z', avatarUrl: 'https://cdn.test/avatar.jpg', likes: 0, reposts: 3, thumbnailUrl: 'https://cdn.test/small.jpg',
    audioUrl: 'https://cdn.test/a.m4a', videoUrl: 'https://cdn.test/v.mp4', width: 640, height: 480,
  };
  const saved = model.applyAction(model.emptyLibrary(), { type: 'save', items: [full, item('b', 'instagram')] }).saved;
  const items = exports.importContent(exports.exportContent(saved, 'json'), 'saved.json');
  const restored = model.applyAction(model.emptyLibrary(), { type: 'import', items }).saved;
  assert.deepEqual(restored.map(({ imported, ...held }) => held), saved);
  // Importing the export into the library it came from adds nothing.
  assert.equal(model.applyAction({ ...model.emptyLibrary(), saved }, { type: 'import', items }).saved.length, saved.length);
});

test('Instagram media from a bookmark or URL export lands on the saved Instagram item', () => {
  const held = { ...item('x', 'instagram'), postUrl: 'https://www.instagram.com/p/ABC/', mediaUrl: 'https://scontent.cdninstagram.com/v/1_n.jpg?oe=A', username: 'alice' };
  const state = model.applyAction(model.emptyLibrary(), { type: 'save', items: [held, item('plain')] });
  for (const [format, name] of [['bookmarks', 'saved.html'], ['text', 'saved.txt']]) {
    const items = exports.importContent(exports.exportContent(state.saved, format), name);
    assert.deepEqual(items.map(value => value.source), ['instagram', 'gallery']);
    assert.equal(model.applyAction(state, { type: 'import', items }).saved.length, 2);
  }
  // A file that names the source is taken at its word.
  assert.equal(exports.importContent(JSON.stringify([{ ...held, source: 'gallery' }]), 'saved.json')[0].source, 'gallery');
});

test('a saved item is found again on the page it links to, and keeps the page it was found on', () => {
  const old = { ...item('x'), postUrl: 'https://site.test/list', linkUrl: 'https://site.test/video/1', mediaUrl: 'https://cdn.site.test/1/poster.jpg?token=OLD' };
  let state = model.applyAction(model.emptyLibrary(), { type: 'import', items: [old] });
  const shown = { ...item('x'), postUrl: old.linkUrl, linkUrl: old.linkUrl, mediaUrl: 'https://cdn.site.test/1/poster.jpg?token=NEW' };
  state = model.applyAction(state, collect(shown));
  state = model.applyAction(state, { type: 'refresh', id: state.saved[0].id });
  assert.deepEqual([state.saved[0].mediaUrl, state.saved[0].postUrl, state.saved[0].imported], [shown.mediaUrl, old.postUrl, undefined]);
});

test('a URL list imported back lands on the items its direct and audio URLs belong to, which keep their pages', () => {
  const page = { ...item('thumb', 'instagram'), linkUrl: 'https://site.test/video/1', directUrls: ['https://cdn.test/v.mp4?expires=1'], audioUrl: 'https://cdn.test/a.m4a?expires=1' };
  let state = model.applyAction(model.emptyLibrary(), { type: 'save', items: [page, item('plain')] });
  const items = exports.importContent(exports.exportContent(state.saved, 'text'), 'saved.txt');
  state = model.applyAction(state, { type: 'import', items });
  assert.deepEqual(state.saved.map(saved => [saved.mediaUrl, saved.linkUrl, !!saved.imported]), [[page.mediaUrl, page.linkUrl, true], [item('plain').mediaUrl, undefined, true]]);
  assert.equal(exports.expiredUrl(state.saved[0], ['expires=']), page.directUrls[0]);
});

test('finding a page\'s media keeps yt-dlp URLs on the page it was asked on, though the tab shows another by then', async () => {
  const page = 'https://site.test/watch/1';
  const next = 'https://site.test/watch/2';
  const frame = 'https://player.test/embed/1';
  const source = 'https://cdn.test/v.mp4';
  const disk = {};
  const asked = [];
  const toTab = [];
  const listeners = [];
  let shown = page;
  let moves = true;
  const unused = { addListener() {} };
  const chrome = {
    runtime: {
      id: 'extension', onMessage: { addListener: callback => { listeners.push(callback); } }, onInstalled: unused,
      // The Python host says what it runs. yt-dlp knows no way into the page, and gets the player's source when asked as its frame asks.
      connectNative: () => {
        let reply;
        return {
          onMessage: { addListener: callback => { reply = callback; } }, onDisconnect: unused,
          postMessage: ({ id, ytdlp }) => {
            asked.push(ytdlp);
            const found = ytdlp.url === source && ytdlp.referer === frame;
            setTimeout(() => {
              reply({ id, progress: `Run: yt-dlp -g -- ${ytdlp.url}` });
              reply({ id, progress: found ? 'OK: 1 URL(s)' : 'Failed: ERROR: Unsupported URL' });
              // The tab goes on to the next video while yt-dlp is still at the first.
              if (moves) shown = next;
              reply(found ? { id, urls: [ytdlp.url] } : { id, urls: [], error: 'Unsupported URL' });
            });
          },
        };
      },
    },
    action: { onClicked: unused },
    contextMenus: { onClicked: unused, create() {} },
    windows: { onRemoved: unused, onBoundsChanged: unused },
    commands: { onCommand: unused },
    tabs: { onUpdated: unused, onActivated: unused, sendMessage: async (_tab, message) => { toTab.push(message); }, get: async id => ({ id, url: shown }) },
    alarms: { onAlarm: unused },
    storage: { session: { get: async () => ({}), set: async () => {} }, local: { set: async () => {} } },
    // Read when clicked: the page, and the frame holding its player. A smaller video beside it (a preview, an advert) is not the player.
    scripting: { executeScript: async () => [
      { frameId: 0, result: { url: page, title: 'First video', image: 'https://site.test/cover-1.jpg', playerArea: 100, playerSources: ['https://ads.test/preview.mp4'] } },
      { frameId: 7, result: { url: frame, title: '', image: '', playerArea: 900, playerSources: [source] } },
    ] },
  };
  const libraryStore = { load: async () => disk.state, save: async state => { disk.state = structuredClone(state); } };
  runWorker(chrome, { console: { log() {} }, setTimeout, clearTimeout, URL, libraryStore });
  // The panel's html menu asks, from the page's tab.
  const find = () => new Promise(respond => {
    for (const listener of listeners) listener({ channel: 'yt-dlp-page' }, { id: 'extension', tab: { id: 1, url: page } }, respond);
  });
  assert.deepEqual(JSON.parse(JSON.stringify(await find())), { found: 1, saved: true });
  assert.deepEqual(JSON.parse(JSON.stringify(asked)), [{ url: page }, { url: source, referer: frame }]);
  // Saved as the first video, with what its page showed when clicked.
  assert.equal(typeof disk.state.saved[0].savedAt, 'number', 'the worker stamps its own saves too');
  assert.deepEqual(disk.state.saved.map(({ id, savedAt, ...held }) => held), [{ mediaUrl: 'https://site.test/cover-1.jpg', isVideo: false, postUrl: page, linkUrl: page,
    source: 'gallery', username: null, title: 'First video', titleFromPage: true, directUrls: [source] }]);
  // The panel is told whose URLs they are.
  assert.deepEqual(JSON.parse(JSON.stringify(toTab.filter(message => message.channel === 'yt-dlp'))), [{ channel: 'yt-dlp', page, urls: [source] }]);
  // Each step reaches the tab's log, labelled.
  const log = toTab.filter(message => message.channel === 'yt-dlp-log');
  assert.deepEqual(log.map(line => line.text.split(':')[0]), ['Start', 'Run', 'Failed', 'Next', 'Run', 'OK', 'Done']);
  assert.deepEqual(log.map(line => line.type), ['info', 'info', 'error', 'info', 'info', 'success', 'success']);
  // A later run on the same page replaces its URLs on the same item.
  shown = page;
  moves = false;
  assert.deepEqual(JSON.parse(JSON.stringify(await find())), { found: 1, saved: true });
  assert.equal(disk.state.saved.length, 1);
});

test('a download with a page goes through yt-dlp as that page asks, and through the browser when yt-dlp does not start it', async () => {
  const page = 'https://site.test/watch/1';
  const asked = [];
  const browser = [];
  const listeners = [];
  const unused = { addListener() {} };
  const chrome = {
    runtime: {
      id: 'extension', onMessage: { addListener: callback => { listeners.push(callback); } }, onInstalled: unused,
      // The Python host: yt-dlp starts the video, and fails on the other file.
      connectNative: () => {
        let reply;
        return {
          onMessage: { addListener: callback => { reply = callback; } }, onDisconnect: unused,
          postMessage: ({ id, ytdlpDownload }) => {
            asked.push(ytdlpDownload);
            setTimeout(() => reply(ytdlpDownload.url.endsWith('.mp4') ? { id, started: true, folder: 'Downloads' } : { id, error: 'Unsupported URL' }));
          },
        };
      },
    },
    action: { onClicked: unused },
    contextMenus: { onClicked: unused, create() {} },
    windows: { onRemoved: unused, onBoundsChanged: unused },
    commands: { onCommand: unused },
    tabs: { onUpdated: unused, onActivated: unused },
    alarms: { onAlarm: unused },
    storage: { session: { get: async () => ({}), set: async () => {} } },
    downloads: { download: async ({ url }) => { browser.push(url); } },
  };
  runWorker(chrome, { console, setTimeout, clearTimeout, URL, libraryStore: {} });
  const send = message => new Promise(resolve => listeners.forEach(listener => listener({ channel: 'download', ...message }, { id: 'extension' }, resolve)));
  const urls = ['https://cdn.test/v.mp4', 'https://cdn.test/sound.bin'];
  assert.equal((await send({ urls, referer: page })).folder, 'Downloads');
  assert.deepEqual(JSON.parse(JSON.stringify(asked)), urls.map(url => ({ url, referer: page })));
  assert.deepEqual(browser, ['https://cdn.test/sound.bin']);
  // Without a page, the browser downloads everything, as before.
  await send({ urls });
  assert.equal(asked.length, 2);
  assert.deepEqual(browser, ['https://cdn.test/sound.bin', ...urls]);
});

test('the toolbar button\'s right-click menu runs yt-dlp on the tab\'s page; on a site that is off, without touching the page', async () => {
  const page = 'https://elsewhere.test/clip/9';
  const asked = [];
  const read = [];
  const badges = [];
  const disk = {};
  let clicked;
  let installed;
  const menu = [];
  const unused = { addListener() {} };
  const chrome = {
    runtime: {
      id: 'extension', onMessage: unused, onInstalled: { addListener: callback => { installed = callback; } }, lastError: undefined,
      connectNative: () => {
        let reply;
        return {
          onMessage: { addListener: callback => { reply = callback; } }, onDisconnect: unused,
          postMessage: ({ id, ytdlp, ytdlpDownload }) => {
            asked.push(ytdlp ? { find: ytdlp } : { download: ytdlpDownload });
            setTimeout(() => reply(ytdlp ? { id, urls: ['https://cdn.test/clip.mp4'], title: 'Clip' } : { id, started: true, folder: 'Downloads' }));
          },
        };
      },
    },
    action: { onClicked: unused, setBadgeText: async ({ text }) => { badges.push(text); }, setTitle: async () => {}, setBadgeBackgroundColor: async () => {} },
    contextMenus: { onClicked: { addListener: callback => { clicked = callback; } }, create: ({ id, contexts }) => { menu.push([id, contexts]); } },
    windows: { onRemoved: unused, onBoundsChanged: unused },
    commands: { onCommand: unused },
    tabs: { onUpdated: unused, onActivated: unused, sendMessage: async () => {} },
    storage: { session: { get: async () => ({}), set: async () => {} }, local: { get: async () => ({ activeSites: [] }), set: async () => {} } },
    // The site is not turned on: no script of the extension's is registered for it.
    scripting: { getRegisteredContentScripts: async () => [], executeScript: async target => { read.push(target); return []; } },
  };
  const libraryStore = { load: async () => disk.state, save: async state => { disk.state = structuredClone(state); } };
  runWorker(chrome, { console: { log() {} }, setTimeout, clearTimeout, URL, libraryStore });
  installed();
  assert.deepEqual(JSON.parse(JSON.stringify(menu)), [['panel-window', ['action']], ['queue-next', ['action']], ['yt-dlp-find', ['action']], ['yt-dlp-download', ['action']], ['queue-add', ['link']]]);
  const settled = () => new Promise(resolve => setTimeout(resolve, 20));

  clicked({ menuItemId: 'yt-dlp-find' }, { id: 4, url: page });
  await settled();
  assert.deepEqual(JSON.parse(JSON.stringify(asked)), [{ find: { url: page } }]);
  assert.deepEqual(read, [], 'the page of a site that is off is not read');
  assert.deepEqual(disk.state.saved.map(({ linkUrl, directUrls, title }) => ({ linkUrl, directUrls, title })),
    [{ linkUrl: page, directUrls: ['https://cdn.test/clip.mp4'], title: 'Clip' }]);
  assert.deepEqual(badges, ['…', '1'], 'the button says it is working, then how many it found');

  clicked({ menuItemId: 'yt-dlp-download' }, { id: 4, url: page });
  await settled();
  assert.deepEqual(JSON.parse(JSON.stringify(asked[1])), { download: { url: page } });
  assert.deepEqual(badges.slice(2), ['…', '↓']);
});

// Safari is soft-decommissioned (4.22.0, the owner: not extension-friendly): its code stays, untested.
test.skip('in Safari the worker starts without the APIs Safari lacks, names its requests by its origin, and runs no helper', async () => {
  const uuid = '5f3c2b9e-8a41-4d7c-9e0f-1b2a3c4d5e6f'; // Safari's host for the extension, new at every launch
  const listeners = [];
  const rules = [];
  const opened = [];
  const menu = [];
  let installed;
  let helperStarted = false;
  const unused = { addListener() {} };
  // As Safari has them: no downloads, no windows.onBoundsChanged, no response headers in rules, native messaging only to the extension's own app.
  const chrome = {
    runtime: {
      id: 'com.example.IGCapture.Extension (ABCDE12345)', getURL: path => new URL(path, `safari-web-extension://${uuid}/`).href,
      onMessage: { addListener: callback => { listeners.push(callback); } }, onInstalled: { addListener: callback => { installed = callback; } },
      connectNative: () => { helperStarted = true; throw new Error('Safari reached the app'); },
    },
    action: { onClicked: unused, setBadgeText: async () => {}, setTitle: async () => {}, setBadgeBackgroundColor: async () => {} },
    contextMenus: { onClicked: unused, create: ({ id }) => { menu.push(id); } },
    windows: { onRemoved: unused },
    commands: { onCommand: unused },
    tabs: { onUpdated: unused, onActivated: unused, create: async ({ url }) => { opened.push(url); return {}; } },
    storage: { session: { get: async () => ({}), set: async () => {} }, local: { get: async () => ({ activeSites: [] }), set: async () => {} } },
    declarativeNetRequest: {
      RuleActionType: { MODIFY_HEADERS: 'modifyHeaders', BLOCK: 'block' }, HeaderOperation: { REMOVE: 'remove' }, ResourceType: { IMAGE: 'image', MEDIA: 'media' },
      updateSessionRules: async ({ addRules = [] }) => { rules.push(...addRules); },
    },
  };
  runWorker(chrome, { console: { log() {} }, setTimeout, clearTimeout, URL, libraryStore: {} });
  installed();
  assert.deepEqual(menu, ['panel-window'], 'no yt-dlp items: Safari can\'t start it');
  const settled = () => new Promise(resolve => setTimeout(resolve, 20));
  await settled();
  const media = rules.find(rule => rule.action.type === 'modifyHeaders');
  assert.deepEqual([...media.condition.initiatorDomains], [uuid], 'the extension\'s requests carry its origin\'s host, not runtime.id');
  assert.equal(media.action.responseHeaders, undefined, 'no rule Safari would refuse');

  const ask = message => new Promise(resolve => listeners.forEach(listener => listener(message, { id: chrome.runtime.id, url: 'https://site.test/page', tab: { id: 3 } }, resolve)));
  const python = await ask({ channel: 'python-detectors', page: { url: 'https://site.test/page' } });
  assert.match(python.error, /not installed in Safari/, 'the panel shows it as not installed, and stops asking');
  assert.equal(helperStarted, false);
  await ask({ channel: 'download', urls: ['https://cdn.test/a.jpg'] });
  assert.deepEqual(opened, ['https://cdn.test/a.jpg'], 'no downloads API: the file opens in a tab, to save from there');
});

// One file per shape the JSON has had (see tests/fixtures): the first capture export, the saved
// list before links, the saved list with links and direct URLs, and a list exported again after
// it went through a URL list, which left each item only its own URL.
const fixtureNames = ['1-capture-export', '2-saved-early', '3-saved-links', '4-saved-bare'];
const fixture = name => exports.importContent(readFileSync(`tests/fixtures/${name}.json`, 'utf8'), `${name}.json`);
const importAll = names => model.applyAction(model.emptyLibrary(), { type: 'import', items: names.flatMap(fixture) }).saved;
const noPage = saved => saved.filter(held => held.postUrl === held.mediaUrl && !held.linkUrl).map(held => held.mediaUrl);

test('every shape the JSON has had imports whole, and exports back to the same items', () => {
  assert.deepEqual(fixtureNames.map(name => fixture(name).length), [3, 4, 4, 5]);
  // The first export named no source: Instagram's is told by its addresses.
  assert.deepEqual(fixture('1-capture-export').map(held => held.source), ['instagram', 'instagram', 'instagram']);
  for (const name of fixtureNames) {
    const saved = importAll([name]);
    assert.equal(saved.length, fixture(name).length, name);
    const again = model.applyAction(model.emptyLibrary(), { type: 'import', items: exports.importContent(exports.exportContent(saved, 'json'), 'again.json') }).saved;
    assert.deepEqual(again, saved, name);
  }
});

test('the files of every shape imported together keep one item per media, with the most each file knows of it', () => {
  const saved = importAll(fixtureNames);
  const byMedia = name => saved.find(held => held.mediaUrl.includes(name));
  assert.equal(saved.length, 10);
  // The same Instagram file under an older and a newer URL is one item; the file read first keeps its URL.
  assert.deepEqual([byMedia('111_n').mediaUrl, byMedia('111_n').width], ['https://scontent-a.cdninstagram.com/v/t51/111_n.jpg?oe=OLD1', 1080]);
  // A video saved before links existed takes its link and title from the later file.
  assert.deepEqual([byMedia('42.mp4').id, byMedia('42.mp4').title], ['page:https://clips.example.test/watch/42', 'Clip forty-two']);
  // A bare URL lands on the item it is the media, a direct URL or the audio of; that item keeps its page.
  assert.deepEqual(noPage(saved), ['https://tube.example.test/video/77']);
  assert.equal(byMedia('albums/7').postUrl, 'https://photos.example.test/gallery/7');
  assert.equal(byMedia('222_n').source, 'instagram');
  // Everything a file brought is as old as the file.
  assert.ok(saved.every(held => held.imported));
  // The export of it all reads back as the same library.
  const again = model.applyAction(model.emptyLibrary(), { type: 'import', items: exports.importContent(exports.exportContent(saved, 'json'), 'again.json') }).saved;
  assert.deepEqual(again, saved);
});

test('files imported in any order, together or one by one, give the same items', () => {
  const items = saved => saved.map(({ id, mediaUrl, postUrl, linkUrl, source }) => ({ id, mediaUrl, postUrl, linkUrl, source })).sort((a, b) => a.id.localeCompare(b.id));
  // The newer Instagram URL is read before the older here, so the two orders differ in which of them is kept.
  const sameFile = ({ mediaUrl, ...held }) => ({ ...held, mediaUrl: mediaUrl.replace(/scontent-\w|\?oe=.*/g, '') });
  const expected = items(importAll(fixtureNames)).map(sameFile);
  const orders = [[...fixtureNames].reverse(), ['4-saved-bare', '3-saved-links', '1-capture-export', '2-saved-early'], ['3-saved-links', '4-saved-bare', '2-saved-early', '1-capture-export']];
  for (const order of orders) {
    assert.deepEqual(items(importAll(order)).map(sameFile), expected, order.join());
    // One import per file, as when the files are picked one after the other.
    const oneByOne = order.reduce((state, name) => model.applyAction(state, { type: 'import', items: fixture(name) }), model.emptyLibrary()).saved;
    assert.deepEqual(items(oneByOne).map(sameFile), expected, order.join());
    assert.deepEqual(noPage(oneByOne), ['https://tube.example.test/video/77']);
  }
  // Saving an item from its page takes in the bare URL of it saved before, too.
  let state = model.applyAction(model.emptyLibrary(), { type: 'import', items: fixture('4-saved-bare') });
  state = model.applyAction(state, { type: 'save', items: fixture('3-saved-links') });
  assert.equal(state.saved.length, 7);
});

test('clearing saved removes everything, or only what came from files and was not found again', () => {
  let state = model.applyAction(model.emptyLibrary(), { type: 'save', items: [item('kept')] });
  state = model.applyAction(state, { type: 'import', items: [item('from-file'), item('found-again')] });
  state = model.applyAction(state, { type: 'save', items: [item('found-again')] });
  const onlyImported = model.applyAction(state, { type: 'clearSaved', imported: true });
  assert.deepEqual(onlyImported.saved.map(held => held.mediaUrl), [item('kept').mediaUrl, item('found-again').mediaUrl]);
  assert.equal(model.applyAction(onlyImported, { type: 'clearSaved', imported: true }), onlyImported);
  assert.deepEqual(model.applyAction(state, { type: 'clearSaved' }).saved, []);
});

test('old direct URLs a file adds to a newer saved item mark it as old as the file', () => {
  const page = { ...item('new-thumb'), linkUrl: 'https://site.test/video/1' };
  let state = model.applyAction(model.emptyLibrary(), { type: 'save', items: [page] });
  state = model.applyAction(state, { type: 'import', items: [{ ...page, mediaUrl: item('old-thumb').mediaUrl, directUrls: ['https://cdn.test/v.mp4?token=OLD'] }] });
  assert.deepEqual([state.saved[0].mediaUrl, state.saved[0].imported], [page.mediaUrl, true]);
  assert.equal(exports.expiredUrl(state.saved[0], ['token=']), 'https://cdn.test/v.mp4?token=OLD');
});

test('[n] in a keyword stands for a number of one or more digits, and the rest is literal', () => {
  const urls = ['https://cdn.test/pic-s3.jpg', 'https://cdn.test/pic-s250.jpg', 'https://cdn.test/pic-s.jpg', 'https://cdn.test/picxs7.jpg'];
  const state = model.applyAction(model.emptyLibrary(), { type: 'import', items: urls.map(url => ({ ...item('x'), mediaUrl: url })) });
  const keywords = exports.parseKeywords('Pic-S[N]');
  assert.deepEqual(state.saved.map(saved => exports.expiredUrl(saved, keywords)), [urls[0], urls[1], undefined, undefined]);
  // Characters a regular expression would read stay themselves.
  assert.equal(exports.expiredUrl(state.saved[0], ['s3.jpg']), urls[0]);
  assert.equal(exports.expiredUrl(state.saved[3], ['pic.s[n]']), undefined);
  // A run of [n] is one count of digits, quick on a long run of digits (it backtracked for seconds as \d+\d+…).
  const digits = { ...state.saved[0], mediaUrl: `https://cdn.test/${'1'.repeat(60)}` };
  const started = Date.now();
  assert.equal(exports.expiredUrl(digits, ['[n][n][n][n][n][n]x']), undefined);
  assert.ok(Date.now() - started < 100, 'no catastrophic backtracking');
  assert.equal(exports.expiredUrl({ ...digits, mediaUrl: 'https://cdn.test/12ab' }, ['[n][n]ab']), 'https://cdn.test/12ab');
  assert.equal(exports.expiredUrl({ ...digits, mediaUrl: 'https://cdn.test/1ab' }, ['[n][n]ab']), undefined);
});

test('a refresh keeps the item what it was: another saved item the scan linked its copy to stays', () => {
  const page = 'https://site.test/gallery/7';
  const author = 'https://site.test/user/alice';
  const other = { ...item('alice'), linkUrl: author };
  let state = model.applyAction(model.emptyLibrary(), { type: 'save', items: [other] });
  const old = { ...item('x'), postUrl: page, mediaUrl: 'https://cdn-1.site.test/photos/7/a.jpg?token=OLD' };
  state = model.applyAction(state, { type: 'import', items: [old] });
  // Found again on its page, where the scan linked the picture to its author's page (as it does a card's most-linked page).
  const shown = { ...old, mediaUrl: 'https://cdn-2.site.test/photos/7/a.jpg?token=NEW', linkUrl: author, sizeGroup: 'g', sizeRank: 0 };
  state = model.applyAction(state, collect(shown));
  const held = state.saved.find(saved => saved.imported);
  state = model.applyAction(state, { type: 'refresh', id: held.id });
  assert.deepEqual(state.saved.map(saved => saved.mediaUrl).sort(), [other.mediaUrl, shown.mediaUrl].sort(), 'both items stay');
  const refreshed = state.saved.find(saved => saved.mediaUrl === shown.mediaUrl);
  assert.deepEqual([refreshed.linkUrl, refreshed.sizeGroup, refreshed.sizeRank], [undefined, undefined, undefined], 'nothing of the scan\'s but URLs and size');
});

test('keywords pick out imported URLs, and a refresh replaces one with the copy its page showed since', () => {
  const page = 'https://site.test/gallery/7';
  const old = { ...item('x'), postUrl: page, mediaUrl: 'https://cdn-1.site.test/photos/7/original.jpg?token=OLD' };
  let state = model.applyAction(model.emptyLibrary(), { type: 'import', items: [old, item('plain')] });
  const keywords = exports.parseKeywords('Token=,\n  other.cdn ');
  assert.deepEqual(keywords, ['token=', 'other.cdn']);
  assert.deepEqual(state.saved.map(saved => exports.expiredUrl(saved, keywords)), [old.mediaUrl, undefined]);
  const [held] = state.saved;
  // Nothing detected again yet: there is nothing to replace it with.
  assert.equal(model.freshLookup(state.detected)(held), undefined);
  assert.equal(model.applyAction(state, { type: 'refresh', id: held.id }), state);
  // Its page shows the file under a new host and token, next to another photo of the same name.
  const shown = { ...item('x'), postUrl: `${page}#top`, mediaUrl: 'https://cdn-2.site.test/photos/7/original.jpg?token=NEW', width: 800, height: 600 };
  const neighbour = { ...item('x'), postUrl: page, mediaUrl: 'https://cdn-2.site.test/photos/8/original.jpg?token=NEW' };
  const elsewhere = { ...item('x'), postUrl: 'https://site.test/gallery/9', mediaUrl: 'https://cdn-2.site.test/photos/7/original.jpg?token=ELSE' };
  state = model.applyAction(state, collect(shown, neighbour, elsewhere));
  assert.equal(model.freshLookup(state.detected)(held).mediaUrl, shown.mediaUrl);
  state = model.applyAction(state, { type: 'refresh', id: held.id });
  // Found again, it leaves the imports for the top of the saved list.
  const refreshed = state.saved.at(-1);
  assert.deepEqual([refreshed.mediaUrl, refreshed.width, refreshed.imported, refreshed.id], [shown.mediaUrl, 800, undefined, `file:${shown.mediaUrl}`]);
  assert.equal(exports.expiredUrl(refreshed, keywords), undefined);
  assert.equal(exports.exportContent(state.saved, 'text'), `${item('plain').mediaUrl}\n${shown.mediaUrl}`);
  // One replacement is waiting to be exported, until the saved list is.
  assert.deepEqual(state.saved.map(saved => !!saved.replaced), [false, true]);
  state = model.applyAction(state, { type: 'exported' });
  assert.deepEqual(state.saved.map(saved => !!saved.replaced), [false, false]);
  assert.equal(model.applyAction(state, { type: 'exported' }), state);
  // Two copies that fit: neither is taken.
  state = model.applyAction(state, { type: 'import', items: [{ ...old, mediaUrl: 'https://cdn-1.site.test/photos/8/original.jpg?token=OLD' }] });
  state = model.applyAction(state, collect({ ...neighbour, mediaUrl: `${neighbour.mediaUrl}&size=2` }));
  assert.equal(model.freshLookup(state.detected)(state.saved.at(-1)), undefined);
});

test('a video from a file with no page is replaced by a rendition of the same asset, wherever its post showed it', () => {
  const efg = info => encodeURIComponent(Buffer.from(JSON.stringify(info)).toString('base64'));
  const video = (name, info) => ({ mediaUrl: `https://scontent.cdninstagram.com/o1/v/t2/f2/m86/${name}.mp4?efg=${efg(info)}&oh=x`, source: 'instagram', isVideo: true, username: null });
  const old = video('OLD', { xpv_asset_id: 77, vencode_tag: 'clips' });
  let state = model.applyAction(model.emptyLibrary(), { type: 'import', items: [{ ...old, postUrl: old.mediaUrl }] });
  const [held] = state.saved;
  const post = 'https://www.instagram.com/reel/CODE77/';
  const small = { ...video('small', { xpv_asset_id: 77, bitrate: 1e6 }), postUrl: post };
  const large = { ...video('large', { xpv_asset_id: 77, bitrate: 5e6 }), postUrl: post };
  const sound = { ...video('sound', { xpv_asset_id: 77, vencode_tag: 'dash_audio' }), postUrl: post };
  state = model.applyAction(state, collect(small, sound, large));
  // The best rendition, not the sound, and the item gets the post's page.
  assert.equal(model.freshLookup(state.detected)(held).mediaUrl, large.mediaUrl);
  state = model.applyAction(state, { type: 'refresh', id: held.id });
  assert.deepEqual([state.saved.at(-1).mediaUrl, state.saved.at(-1).postUrl], [large.mediaUrl, post]);
  // The same asset shown for two posts: none is taken.
  const again = model.applyAction(model.emptyLibrary(), { type: 'import', items: [{ ...old, postUrl: old.mediaUrl }] });
  const twice = model.applyAction(again, collect(small, { ...large, postUrl: 'https://www.instagram.com/reel/OTHER/' }));
  assert.equal(model.freshLookup(twice.detected)(twice.saved[0]), undefined);
});

test('an export of some items takes only their replaced URLs off what waits to be exported, and leaves bookkeeping out', () => {
  const page = 'https://site.test/gallery/7';
  const old = name => ({ ...item(name), postUrl: page, mediaUrl: `https://cdn-1.site.test/photos/${name}.jpg?token=OLD` });
  let state = model.applyAction(model.emptyLibrary(), { type: 'import', items: [old('a'), old('b')] });
  state = model.applyAction(state, collect(...['a', 'b'].map(name => ({ ...old(name), mediaUrl: `https://cdn-2.site.test/photos/${name}.jpg?token=NEW` }))));
  for (const { id } of [...state.saved]) state = model.applyAction(state, { type: 'refresh', id });
  assert.deepEqual(state.saved.map(saved => !!saved.replaced), [true, true]);
  state = model.applyAction(state, { type: 'exported', ids: [state.saved[0].id] });
  assert.deepEqual(state.saved.map(saved => !!saved.replaced), [false, true]);
  // Neither flag goes into a file.
  state = model.applyAction(state, { type: 'import', items: [item('c')] });
  const fields = JSON.parse(exports.exportContent(state.saved, 'json')).flatMap(Object.keys);
  assert.ok(!fields.includes('replaced') && !fields.includes('imported'));
});

test('an item found again leaves the imports for the top of the saved list, and clearing the imports keeps it', () => {
  const names = state => state.saved.map(saved => saved.mediaUrl.match(/test\/([\w-]+)/)[1]).reverse(); // as the list shows them, newest first
  const page = 'https://site.test/gallery/7';
  const old = name => ({ ...item(name), postUrl: page, mediaUrl: `https://cdn-1.site.test/${name}.jpg?token=OLD` });
  let state = model.applyAction(model.emptyLibrary(), { type: 'save', items: [item('saved-before')] });
  state = model.applyAction(state, { type: 'import', items: [old('a'), old('b'), old('c')] });
  state = model.applyAction(state, { type: 'save', items: [item('saved-after')] });
  assert.deepEqual(names(state), ['saved-after', 'c', 'b', 'a', 'saved-before']);
  // Its URL replaced, an imported item is the newest of the saved list.
  state = model.applyAction(state, collect({ ...old('b'), mediaUrl: 'https://cdn-2.site.test/b.jpg?token=NEW' }));
  state = model.applyAction(state, { type: 'refresh', id: state.saved.find(held => held.mediaUrl === old('b').mediaUrl).id });
  assert.deepEqual(names(state), ['b', 'saved-after', 'c', 'a', 'saved-before']);
  assert.deepEqual([state.saved.at(-1).imported, state.saved.at(-1).replaced], [undefined, true]);
  // Saved from a page, too (its URL still works).
  state = model.applyAction(state, { type: 'save', items: [old('a')] });
  assert.equal(state.saved.length, 5);
  assert.deepEqual(names(state), ['a', 'b', 'saved-after', 'c', 'saved-before']);
  // New URLs for an item saved from a page (yt-dlp's) leave it where it is.
  state = model.applyAction(state, { type: 'refresh', id: state.saved[0].id, fields: { directUrls: ['https://cdn.test/v.mp4'] } });
  assert.deepEqual(names(state), ['a', 'b', 'saved-after', 'c', 'saved-before']);
  // Clearing the imports takes only what is still imported.
  state = model.applyAction(state, { type: 'clearSaved', imported: true });
  assert.deepEqual(names(state), ['a', 'b', 'saved-after', 'saved-before']);
});

test('a library stored by 4.23.0 or before gets its replaced items at the top of the saved list, once', () => {
  const stored = { version: 2, revision: 3, detected: [], blocked: [], replaced: 2, saved: [
    { ...item('saved'), id: 'file:saved', savedAt: 1 },
    { ...item('replaced'), id: 'file:replaced', replaced: true },
    { ...item('imported'), id: 'file:imported', imported: true },
    { ...item('newest'), id: 'file:newest', savedAt: 2 },
  ] };
  const state = model.migrate(structuredClone(stored));
  assert.deepEqual(state.saved.map(held => held.id), ['file:saved', 'file:imported', 'file:newest', 'file:replaced']);
  assert.ok(state.saved.every(held => !('savedAt' in held)) && !('replaced' in state));
  assert.equal(state.version, 4);
  assert.equal(model.migrate(state), state);
  // A library stored without a saved list (version 2) migrates to an empty one: a throw would fail every write.
  assert.deepEqual(model.migrate({ version: 2, detected: [] }).saved, []);
});

test('a library stored before ids existed gets them, and items that were saved apart stay apart', async () => {
  const twice = name => ({ ...item(name), linkUrl: 'https://site.test/video/1' });
  const disk = { state: { version: 1, revision: 7, detected: [], saved: [twice('a'), item('b'), twice('c')], blocked: [] } };
  const send = startWorker(disk);
  const { state } = structuredClone(await send());
  assert.deepEqual(state.saved.map(saved => saved.id), ['page:https://site.test/video/1', `file:${item('b').mediaUrl}`, 'page:https://site.test/video/1#2']);
  assert.equal(state.version, 4);
  // A new save of that page lands on the first; removing one leaves the other.
  const saved = structuredClone(await send({ type: 'save', items: [{ ...twice('d'), title: 'New' }] })).state.saved;
  assert.deepEqual(saved.map(held => held.mediaUrl), [item('d').mediaUrl, item('b').mediaUrl, item('c').mediaUrl]);
  const left = structuredClone(await send({ type: 'unsave', id: saved[2].id })).state.saved;
  assert.deepEqual(left.map(held => held.mediaUrl), [item('d').mediaUrl, item('b').mediaUrl]);
});

test('post details seen later reach saved Instagram media of the same post, without replacing what it has', () => {
  const post = 'https://www.instagram.com/reel/ABC/';
  const saved = { ...item('old-url', 'instagram'), postUrl: post, username: 'owntv' };
  const other = { ...item('other', 'instagram'), postUrl: 'https://www.instagram.com/p/XYZ/' };
  let state = model.applyAction(model.emptyLibrary(), { type: 'save', items: [saved, other, { ...item('page'), postUrl: post }] });
  // The same post detected again, under a new media URL, now with its caption and date.
  const seen = { ...item('new-url', 'instagram'), postUrl: post, username: 'someone-else', caption: 'A caption', postedAt: '2026-09-26T00:01:08.000Z' };
  state = model.applyAction(state, collect(seen));
  // The updated item keeps its place in the list.
  assert.deepEqual(state.saved.map(({ id, ...held }) => held), [{ ...saved, caption: 'A caption', postedAt: '2026-09-26T00:01:08.000Z' }, other, { ...item('page'), postUrl: post }]);
});

test('importing JSON keeps known fields of the right type and drops everything else', () => {
  const [imported] = exports.importContent(JSON.stringify([{
    mediaUrl: 'https://cdn.test/a.jpg', postUrl: 'https://site.test/list', title: 'A title', width: 640, height: 480,
    linkUrl: 'javascript:alert(1)', audioUrl: 'https://cdn.test/a.m4a', thumbnailUrl: 'data:text/html,x',
    directUrls: ['https://cdn.test/real.mp4', 'javascript:alert(2)', 7], likes: '12', caption: { nested: true }, unknown: 'dropped',
  }, { mediaUrl: 'javascript:alert(3)' }]), 'saved.json');
  assert.deepEqual(imported, {
    mediaUrl: 'https://cdn.test/a.jpg', postUrl: 'https://site.test/list', source: 'gallery', isVideo: false, username: null,
    title: 'A title', width: 640, height: 480, audioUrl: 'https://cdn.test/a.m4a', directUrls: ['https://cdn.test/real.mp4'],
  });
  assert.equal(exports.importContent(JSON.stringify([{ mediaUrl: 'javascript:alert(3)' }]), 'saved.json').length, 0);
});

test('a tab without a panel holds the saved list\'s index, not its items, and acts on them through it', async () => {
  const disk = {};
  const send = startWorker(disk);
  const page = 'https://site.test/watch/1';
  const linked = { ...item('thumb'), linkUrl: page, title: 'From a card' };
  const post = 'https://www.instagram.com/p/ABC/';
  const reel = { ...item('reel', 'instagram'), postUrl: post, isVideo: true };
  await send(collect(linked, item('gone')));
  await send({ type: 'save', items: [linked, reel] });
  await send({ type: 'remove', source: 'gallery', mediaUrl: item('gone').mediaUrl });

  const first = await send.lite();
  assert.deepEqual([first.state.saved.length, first.state.blocked.length], [0, 0], 'no saved or blocked items in the tab');
  assert.equal(first.state.detected.length, 1, 'the detected list as before');
  assert.doesNotMatch(JSON.stringify(first.index), /https?:/, 'the index names no URL');
  let lookups = tabIndex.lookupsOfIndex(first.index);
  const full = (await send()).state;
  const ofState = tabIndex.lookupsOfState(full);
  // The same answers as the items give, the stand-ins named by hash.
  assert.match(lookups.savedItem(linked).id, /^saved:/);
  assert.equal(lookups.savedItem(item('other')), undefined);
  assert.equal(lookups.savedOfPost(post).length, 1);
  assert.equal(ofState.savedOfPost(post).length, 1);
  assert.equal(lookups.isBlocked(item('gone').mediaUrl), true);
  assert.equal(lookups.isBlocked(linked.mediaUrl), false);
  assert.deepEqual([...lookups.importedAssets], [...ofState.importedAssets]);
  assert.equal(ofState.untitledFor(page), full.saved.find(saved => saved.linkUrl === page).id);

  // The page's own title, through the stand-in id: the worker turns it back into the item's.
  const untitled = lookups.untitledFor(page);
  assert.match(untitled, /^saved:/);
  const titled = await send.lite({ type: 'update', id: untitled, fields: { title: 'The page', titleFromPage: true } }, first.state.revision);
  assert.ok(titled.changes.length && titled.index, 'a change to the saved list comes with the index');
  assert.equal((await send()).state.saved.find(saved => saved.linkUrl === page).title, 'The page');
  lookups = tabIndex.lookupsOfIndex(titled.index);
  assert.equal(lookups.untitledFor(page), undefined, 'titled: no longer looked for');

  // Detected media alone sends no index; what is blocked is left out of the change tabs replay.
  const collected = await send.lite(collect(item('new'), item('gone')), first.state.revision + 1);
  assert.equal(collected.index, undefined);
  assert.deepEqual([...collected.changes.at(-1).action.added.map(found => found.mediaUrl)], [item('new').mediaUrl]);

  // Removed with ✓ on an Instagram post's thumbnail: its stand-in, back to the item.
  await send.lite({ type: 'unsave', id: lookups.savedOfPost(post)[0].id });
  assert.deepEqual([...(await send()).state.saved.map(saved => saved.source)], ['gallery']);
});

test('a tab without the saved items counts what is archived from the changes it replays', async () => {
  const disk = {};
  const send = startWorker(disk);
  await send({ type: 'save', items: Array.from({ length: 250 }, (_, at) => item(`z${at}`)) });
  const first = await send.lite();
  // Lowered: the oldest are archived, a change of its own, which the tab replays without the items.
  send.setArchiveAt(200);
  for (let tries = 0; tries < 50 && !disk.state?.archived; tries++) await new Promise(done => setTimeout(done, 10));
  const reply = await send.lite(undefined, first.state.revision);
  assert.ok('changes' in reply, 'the changes, not the library');
  const replayed = model.applyChanges(first.state, reply.changes);
  assert.equal(replayed.archived, disk.state.archived);
  assert.ok(replayed.archived > 0);
});

test('a saved image keeps the address the page showed and every size the site offered, and exports them', () => {
  const page = 'https://site.test/album/7';
  const size = (name, sizeRank, more = {}) => ({ ...item('x'), source: 'gallery', postUrl: page, mediaUrl: `https://cdn.test/a-${name}.jpg`,
    sizeGroup: 'https://cdn.test/a-1600.jpg', sizeRank, thumbnailUrl: 'https://cdn.test/a-400.jpg', ...more });
  const large = size('1600', 0, { offeredWidth: 1600 });
  const medium = size('800', 1, { offeredWidth: 800 });
  const { thumbnailUrl, ...small } = size('400', 2, { width: 400, height: 300, offeredWidth: 400 });
  let state = model.applyAction(model.emptyLibrary(), collect(large, medium, small));
  state = model.applyAction(state, { type: 'save', items: [large] });
  const [saved] = state.saved;
  assert.equal(saved.thumbnailUrl, 'https://cdn.test/a-400.jpg', 'the picture the page displayed');
  assert.deepEqual(saved.sizes, [{ url: large.mediaUrl, width: 1600 }, { url: medium.mediaUrl, width: 800 }, { url: small.mediaUrl, width: 400, height: 300 }]);
  assert.deepEqual([saved.sizeGroup, saved.sizeRank, saved.offeredWidth, saved.shownUrls], [undefined, undefined, undefined, undefined], 'the detected list\'s own stay there');
  // The file carries both, and nothing of the detected list's bookkeeping; read back, they are the same.
  const [entry] = JSON.parse(exports.exportContent(state.detected.filter(found => found.mediaUrl === large.mediaUrl).concat(state.saved), 'json'));
  assert.deepEqual(Object.keys(entry).filter(key => ['detectedAt', 'sizeGroup', 'sizeRank', 'offeredWidth', 'shownUrls', 'id'].includes(key)), []);
  const [again] = exports.importContent(exports.exportContent(state.saved, 'json'), 'saved.json');
  assert.deepEqual([again.thumbnailUrl, again.sizes], [saved.thumbnailUrl, saved.sizes]);
  // A file is outside input: only web addresses and real measures are taken as sizes.
  const [checked] = exports.importContent(JSON.stringify([{ ...saved, sizes: [{ url: 'javascript:alert(1)' }, { url: 'https://cdn.test/ok.jpg', width: '9', height: -1 }, 'x', null] }]), 'odd.json');
  assert.deepEqual(checked.sizes, [{ url: 'https://cdn.test/ok.jpg' }]);
  assert.equal(exports.importContent(JSON.stringify([{ ...saved, sizes: 'none' }]), 'odd.json')[0].sizes, undefined);
});

test('a replacement takes the address the page showed, not the full-size one worked out from it, with its thumbnail and sizes', () => {
  const page = 'https://site.test/album/7';
  const old = { ...item('x'), source: 'gallery', postUrl: page, mediaUrl: 'https://cdn.test/img/two.jpg?w=800&expires=OLD',
    thumbnailUrl: 'https://cdn.test/img/two.jpg?w=400&expires=OLD', sizes: [{ url: 'https://cdn.test/img/two.jpg?w=800&expires=OLD' }] };
  let state = model.applyAction(model.emptyLibrary(), { type: 'import', items: [old] });
  const [held] = state.saved;
  // The page shows two sizes; with full size preferred the scan lists one address, made from them, which the site never gave.
  const shownUrls = ['https://cdn.test/img/two.jpg?w=400&expires=NEW', 'https://cdn.test/img/two.jpg?w=800&expires=NEW'];
  const guess = { ...item('x'), source: 'gallery', postUrl: page, mediaUrl: 'https://cdn.test/img/two.jpg?expires=NEW', shownUrls, thumbnailUrl: shownUrls[0] };
  state = model.applyAction(state, collect(guess));
  assert.deepEqual(model.freshMatches(state.detected)(held), { candidates: 1, copy: { ...state.detected[0], mediaUrl: shownUrls[1] } }, 'the shown address of its own size');
  state = model.applyAction(state, { type: 'refresh', id: held.id });
  const [refreshed] = state.saved;
  assert.equal(refreshed.mediaUrl, shownUrls[1]);
  assert.equal(refreshed.thumbnailUrl, shownUrls[0], 'the thumbnail that loads now');
  assert.deepEqual(refreshed.sizes, shownUrls.map(url => ({ url })), 'the sizes that load now');
  assert.deepEqual([refreshed.shownUrls, refreshed.replaced], [undefined, true]);

  // One shown address: it is the one, whatever its size. And a copy that brings no thumbnail leaves none that expired.
  let single = model.applyAction(model.emptyLibrary(), { type: 'import', items: [old] });
  single = model.applyAction(single, collect({ ...guess, shownUrls: [shownUrls[0]], thumbnailUrl: shownUrls[0] }));
  single = model.applyAction(single, { type: 'refresh', id: single.saved[0].id });
  assert.deepEqual([single.saved[0].mediaUrl, single.saved[0].thumbnailUrl, single.saved[0].sizes], [shownUrls[0], undefined, undefined]);

  // Shown addresses none of which is clearly the item's: the worked-out address stays, as before.
  const plain = { ...old, mediaUrl: 'https://cdn.test/img/two.jpg?expires=OLD' };
  let unclear = model.applyAction(model.emptyLibrary(), { type: 'import', items: [plain] });
  unclear = model.applyAction(unclear, collect(guess));
  assert.equal(model.freshMatches(unclear.detected)(unclear.saved[0]).copy.mediaUrl, guess.mediaUrl);
});

test('several files of an item\'s name on its page are counted, not taken', () => {
  const page = 'https://site.test/album/7';
  const old = { ...item('x'), source: 'gallery', postUrl: page, mediaUrl: 'https://cdn.test/a/pic.jpg?expires=OLD' };
  let state = model.applyAction(model.emptyLibrary(), { type: 'import', items: [old] });
  assert.deepEqual(model.freshMatches(state.detected)(state.saved[0]), { candidates: 0 });
  const shown = token => ({ ...item('x'), source: 'gallery', postUrl: page, mediaUrl: `https://cdn.test/a/pic.jpg?expires=${token}` });
  state = model.applyAction(state, collect(shown('NEW'), shown('OTHER')));
  assert.deepEqual(model.freshMatches(state.detected)(state.saved[0]), { candidates: 2 });
  assert.equal(model.freshLookup(state.detected)(state.saved[0]), undefined);
});

test('no worker started above reported a protection that didn\'t take hold', async () => {
  await new Promise(resolve => setTimeout(resolve, 20)); // the last worker's start-up
  assert.deepEqual(reported, []);
});

test('a JSON export lists what was saved as a group as one entry, and what was saved on its own as itself (4.76.0)', () => {
  const post = 'https://www.instagram.com/p/CAROUSEL1/';
  const slide = name => ({ ...item(name, 'instagram'), postUrl: post, username: 'someone' });
  // One slide saved from its card, then another post's two slides with **save all**, then one more on its own.
  let state = model.applyAction(model.emptyLibrary(), { type: 'save', items: [slide('alone')] });
  state = model.applyAction(state, { type: 'save', items: [slide('s1'), slide('s2')].map(saved => ({ ...saved, group: post })) });
  state = model.applyAction(state, { type: 'save', items: [item('single')] });
  const entries = JSON.parse(exports.exportContent(state.saved, 'json'));
  const names = entry => entry.items ? { group: entry.group, items: entry.items.map(names) } : entry.mediaUrl.match(/test\/(\w+)/)[1];
  assert.deepEqual(entries.map(names), ['alone', { group: post, items: ['s1', 's2'] }, 'single']);
  assert.ok(entries[1].items.every(member => !('group' in member) && member.postUrl === post && member.username === 'someone'), 'each member with its own details');
  // One member exported alone is no group.
  assert.deepEqual(JSON.parse(exports.exportContent(state.saved.slice(1, 2), 'json')).map(names), ['s1']);
  // Imported again, the group is kept, and exports the same.
  const again = model.applyAction(model.emptyLibrary(), { type: 'import', items: exports.importContent(exports.exportContent(state.saved, 'json'), 'saved.json') }).saved;
  assert.deepEqual(again.map(saved => saved.group ?? null), [null, post, post, null]);
  assert.deepEqual(JSON.parse(exports.exportContent(again, 'json')).map(names), entries.map(names));
  // A group's address must be a web address; its items are checked as any.
  const odd = exports.importContent(JSON.stringify([{ group: 'javascript:alert(1)', items: [item('x')] }, { group: post, items: [item('y'), { mediaUrl: 'javascript:alert(2)' }, null] }]), 'odd.json');
  assert.deepEqual(odd.map(found => [found.mediaUrl.match(/test\/(\w+)/)[1], found.group ?? null]), [['y', post]]);
});

test('a library saved before groups were kept: two or more Instagram items of one post become its group, once (4.77.0)', () => {
  const post = code => `https://www.instagram.com/p/${code}/`;
  const slide = (name, code) => ({ ...item(name, 'instagram'), postUrl: post(code), id: `file:${name}` });
  const stored = { version: 3, revision: 4, detected: [], blocked: [], saved: [
    slide('a1', 'POSTa'), slide('b1', 'POSTb'), slide('a2', 'POSTa'), { ...item('g1'), id: 'file:g1' }, { ...item('g2'), id: 'file:g2' },
    { ...slide('c1', 'POSTc'), group: post('POSTc') }, { ...slide('c2', 'POSTc'), postUrl: 'https://www.instagram.com/someone/p/POSTc/' },
  ] };
  const state = model.migrate(structuredClone(stored));
  assert.equal(state.version, 4);
  // POSTa's two are its group; POSTb's one stays single; another site's items share no post; a group kept stays.
  assert.deepEqual(state.saved.map(held => held.group ?? null), [post('POSTa'), null, post('POSTa'), null, null, post('POSTc'), null]);
  assert.equal(model.migrate(state), state);
  // Exported, POSTa is one entry where its first was.
  const entries = JSON.parse(exports.exportContent(state.saved, 'json'));
  assert.deepEqual(entries.map(entry => entry.group ?? entry.mediaUrl.match(/test\/(\w+)/)[1]), [post('POSTa'), 'b1', 'g1', 'g2', 'c1', 'c2']);
  // The archive is grouped with the list (the worker passes both): one of a post in each is a group.
  const both = model.groupedByPost([slide('d1', 'POSTd'), slide('d2', 'POSTd')]);
  assert.deepEqual(both.map(held => held.group), [post('POSTd'), post('POSTd')]);
});

test('the worker groups a post\'s items split between the saved list and its archive, from a library saved before groups (4.77.0)', async () => {
  const post = 'https://www.instagram.com/p/SPLITpost/';
  const slide = name => ({ ...item(name, 'instagram'), postUrl: post, id: `file:${name}` });
  const disk = { state: { version: 3, revision: 2, detected: [], blocked: [], archived: 1, saved: [slide('kept')] }, archive: [slide('archived')] };
  const send = startWorker(disk);
  const { state } = structuredClone(await send());
  assert.deepEqual(state.saved.map(held => held.group), [post]);
  assert.deepEqual(disk.archive.map(held => held.group), [post]);
});

test('the worker stamps each save with when it was first saved, which a save again keeps', async () => {
  const send = startWorker({});
  const before = Date.now();
  const first = (await send({ type: 'save', items: [item('a')] })).state.saved[0].savedAt;
  assert.ok(first >= before && first <= Date.now(), 'stamped by the worker');
  await new Promise(resolve => setTimeout(resolve, 5));
  const again = (await send({ type: 'save', items: [{ ...item('a'), caption: 'new' }] })).state.saved;
  assert.equal(again.length, 1);
  assert.equal(again[0].savedAt, first, 'saved again, it keeps its first save time');
});
