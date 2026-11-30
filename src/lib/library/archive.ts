// The tab's side of what the worker keeps out of the library it sends (background.ts
// archiveReply): the archived saved items and the backups, read only when the user asks.
import type { ArchiveEntry, LibraryItem } from './model';
import type { QueuedLink } from '../linkQueue';

export interface BackupInfo { index: number; version: string; before: string; at: number; count: number; queue: number }

async function askArchive<Reply>(request: object): Promise<Reply> {
  const reply = await chrome.runtime.sendMessage({ channel: 'media-archive', ...request });
  if (!reply || reply.error) throw new Error(reply?.error ?? 'The extension did not answer');
  return reply as Reply;
}

/** A page of the archive, newest first, of the items the search `text` matches (filter.ts), and how many it does. */
export const archivePage = (offset: number, limit: number, text = '') =>
  askArchive<{ items: LibraryItem[]; total: number }>({ op: 'page', offset, limit, text });
/** All of it, oldest first: for exports of the saved list. */
export const archivedItems = async () => (await askArchive<{ items: LibraryItem[] }>({ op: 'all' })).items;
export const backups = async () => (await askArchive<{ backups: BackupInfo[] }>({ op: 'backups' })).backups;
export const backupItems = async (index: number) => (await askArchive<{ items: LibraryItem[] }>({ op: 'backup', index })).items;
/** What the saved lookup finds archived items by (model.ts archivedLookup). */
export const archiveIndex = async () => (await askArchive<{ entries: ArchiveEntry[] }>({ op: 'index' })).entries;
/** The archived items a tab names (ids as the index gives them), for the saved list to show. */
export const archiveItemsOf = async (ids: string[]) => (await askArchive<{ items: LibraryItem[] }>({ op: 'items', ids })).items;
/** A backup's queue of links and the link it was at. */
export const backupQueue = (index: number) => askArchive<{ queue: QueuedLink[]; at: string }>({ op: 'backupQueue', index });
