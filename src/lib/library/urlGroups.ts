import type { LibraryItem } from './model';
import { bundled, jsonEntries } from './export';
import { isOfPage } from './filter';
import { pageKey } from '../youtube';

/**
 * Saved items exported in groups, as JSON with every field (the saved list's **exp → Groups by day and
 * page**): by the day each was saved
 * (`savedAt`, stamped by the worker on each save; the browser's calendar day), by the page each
 * was found on, or both.
 */
export interface Day {
  /** `2026-11-28`, in the browser's time zone. */
  day: string;
  start: number;
  end: number;
  /** Oldest first. */
  items: LibraryItem[];
}

const pad = (value: number) => String(value).padStart(2, '0');
/** A time as the file writes it, in the browser's time zone: `2026-11-28 14:02`. */
export const timeText = (at: number) => {
  const date = new Date(at);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
};
const dayOf = (at: number) => timeText(at).slice(0, 10);

/** The days the items with a save time were saved on, newest first. */
export function daysOf(items: LibraryItem[]): Day[] {
  const timed = items.filter(item => item.savedAt).sort((a, b) => a.savedAt! - b.savedAt!);
  const days: Day[] = [];
  for (const item of timed) {
    const last = days[days.length - 1];
    const day = dayOf(item.savedAt!);
    if (last?.day === day) {
      last.items.push(item);
      last.end = item.savedAt!;
    } else days.push({ day, start: item.savedAt!, end: item.savedAt!, items: [item] });
  }
  return days.reverse();
}

/** The latest day with saves, and whether it is today. */
export function latestDay(items: LibraryItem[], now = Date.now()): { day: Day; today: boolean } | undefined {
  const [day] = daysOf(items);
  return day && { day, today: day.day === dayOf(now) };
}

/** The items by the page each was found on (`postUrl`), in the order the pages first come. */
function byPage(items: LibraryItem[]): [page: string, items: LibraryItem[]][] {
  const pages = new Map<string, LibraryItem[]>();
  for (const item of items) {
    const page = pageKey(item.postUrl || item.mediaUrl);
    pages.set(page, [...pages.get(page) ?? [], item]);
  }
  return [...pages];
}

export const ofPage = (items: LibraryItem[], page: string) => items.filter(item => isOfPage(item, pageKey(page)));

/** `2026-11-28, 14:02 to 18:10 (12)`: the day, when its first and last saves were, and how many it saved. */
export function dayTitle({ day, start, end, items }: Day): string {
  const [from, to] = [timeText(start).slice(11), timeText(end).slice(11)];
  return `${day}, ${from}${to === from ? '' : ` to ${to}`} (${items.length})`;
}

/** A group per page of `items`, each item as the JSON export writes it (`jsonEntries`). */
export const pageGroups = (items: LibraryItem[]) =>
  byPage(items).map(([page, held]) => ({ page, count: held.length, items: jsonEntries(bundled(held)) }));

/**
 * A group per day (newest first; `first` and `last` the times of its first and last saves), each with
 * a group per page; then, `day: null`, what was saved before save times were kept, or imported.
 */
export function dayGroups(items: LibraryItem[]) {
  const untimed = items.filter(item => !item.savedAt);
  return [
    ...daysOf(items).map(day => ({ day: day.day, first: timeText(day.start), last: timeText(day.end), count: day.items.length, pages: pageGroups(day.items) })),
    ...untimed.length ? [{ day: null, count: untimed.length, pages: pageGroups(untimed) }] : [],
  ];
}

/** The file (or copy): what it holds (`export`), when, and its groups (`{ days }` or `{ pages }`). importContent reads it back. */
export const groupedJson = (scope: string, groups: { days: ReturnType<typeof dayGroups> } | { pages: ReturnType<typeof pageGroups> }) =>
  JSON.stringify({ export: scope, exported: new Date().toISOString(), ...groups }, null, 2);
