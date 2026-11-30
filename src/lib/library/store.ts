import { STORAGE_KEY } from './model';
import type { LibraryItem, LibraryState } from './model';
import type { QueuedLink } from '../linkQueue';

// The library is persisted in the background's IndexedDB rather than
// chrome.storage: every chrome.storage write is broadcast in full to every
// tab, which made each change cost O(library size × open tabs).
const DB_NAME = 'media-library';
const STORE = 'library';
const KEY = 'state';
// The library's three lists, each under a key of its own beside the rest of its state (KEY), so a
// write puts only the lists that changed: a collect, the detected list alone, not the saved and
// blocked lists with it (deep review of 4.101.0, M4). A state stored whole under KEY (before
// 4.101) is read as it is, and split at its first write.
const LISTS = ['detected', 'saved', 'blocked'] as const;
type ListName = typeof LISTS[number];
// The archived saved items (model.ts ARCHIVE_AT), apart: no tab is sent them with the library.
const ARCHIVE_KEY = 'archive';
// Copies of the saved list taken before a new version of the extension first wrote it.
const BACKUPS_KEY = 'backups';

let db: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  return db ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => {
      const connection = request.result;
      // Clearing site data force-closes the connection; forget it so the next
      // call reopens (and recreates) the database instead of reusing a dead one.
      connection.onclose = () => { db = null; };
      connection.onversionchange = () => { connection.close(); db = null; };
      resolve(connection);
    };
    request.onerror = () => { db = null; reject(request.error); };
  });
}

function transaction<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>, retry = true): Promise<T> {
  return openDb().then(database => {
    let tx: IDBTransaction;
    try {
      tx = database.transaction(STORE, mode);
    } catch (error) {
      // The connection can be closing before its close event has fired.
      if (retry && error instanceof DOMException && error.name === 'InvalidStateError') {
        db = null;
        return transaction(mode, run, false);
      }
      throw error;
    }
    return new Promise<T>((resolve, reject) => {
      const request = run(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = tx.onabort = () => reject(tx.error ?? request.error);
    });
  });
}

// The state as last written, by whose lists' identity a write knows what changed (the library's
// reducer never changes a list in place). Null: write every list.
let written: LibraryState | null = null;

/** The stored library, migrating one kept in chrome.storage by older builds. */
export async function loadLibrary(): Promise<LibraryState | undefined> {
  const stored = await transaction<LibraryState | undefined>('readonly', store => store.get(KEY));
  if (stored) {
    if (Array.isArray(stored.saved)) return stored; // stored whole, before the lists had keys of their own
    const lists = await Promise.all(LISTS.map(name => transaction<LibraryItem[] | string[] | undefined>('readonly', store => store.get(name))));
    const state = { ...stored, ...Object.fromEntries(LISTS.map((name, i) => [name, lists[i] ?? []])) } as LibraryState;
    written = state;
    return state;
  }
  const legacy: LibraryState | undefined = (await chrome.storage.local.get(STORAGE_KEY))[STORAGE_KEY];
  if (legacy) {
    await saveLibrary(legacy);
    await chrome.storage.local.remove(STORAGE_KEY);
  }
  return legacy;
}

/** Writes the library: the rest of its state, and those of its lists that changed since the last write, in one transaction. */
export async function saveLibrary(state: LibraryState): Promise<void> {
  const changed = LISTS.filter(name => !written || state[name] !== written[name]);
  const rest: Partial<LibraryState> = { ...state };
  for (const name of LISTS) delete rest[name];
  written = null; // until this write is known to have landed
  await transaction('readwrite', store => {
    for (const name of changed) store.put(state[name] ?? [], name satisfies ListName);
    return store.put(rest, KEY);
  });
  written = state;
}

/** The archived saved items, oldest first. */
export async function loadArchive(): Promise<LibraryItem[]> {
  return (await transaction<LibraryItem[] | undefined>('readonly', store => store.get(ARCHIVE_KEY))) ?? [];
}

export async function saveArchive(items: LibraryItem[]): Promise<void> {
  await transaction('readwrite', store => store.put(items, ARCHIVE_KEY));
}

/** The saved list (and its archive and blocked list) as it was before `version` first wrote it. */
export interface LibraryBackup {
  /** The version that wrote it last, or 'earlier' for one from before backups were kept. */
  version: string;
  /** The version it was taken for, when it first started. */
  before: string;
  at: number;
  saved: LibraryItem[];
  archive: LibraryItem[];
  blocked: string[];
  /** The queue of links and the link it was at (lib/linkQueue.ts), kept with it since 4.97.0. */
  queue?: QueuedLink[];
  queueAt?: string;
}

export async function loadBackups(): Promise<LibraryBackup[]> {
  return (await transaction<LibraryBackup[] | undefined>('readonly', store => store.get(BACKUPS_KEY))) ?? [];
}

export async function saveBackups(backups: LibraryBackup[]): Promise<void> {
  await transaction('readwrite', store => store.put(backups, BACKUPS_KEY));
}
