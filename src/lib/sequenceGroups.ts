// Groups bursts of media whose URLs differ only by a counter that goes up by
// one (frame_001.jpg, frame_002.jpg, ...), so they can be shown as one entry.

const MIN_GROUP_SIZE = 3;
// Tolerate a missing (e.g. filtered or blocked) member without splitting the group.
const MAX_STEP = 2n;
// Numbers checked as the counter, counted from the end of the path.
const MAX_COUNTER_POSITIONS = 3;

interface Counter {
  key: string; // the URL with this number masked out
  value: bigint;
}

/** Each number in the URL path as a possible counter, last one first. Query strings are ignored. */
function counters(mediaUrl: string): Counter[] {
  let url: URL;
  try { url = new URL(mediaUrl); } catch { return []; }
  const runs = [...url.pathname.matchAll(/\d+/g)].reverse().slice(0, MAX_COUNTER_POSITIONS);
  return runs.map((run, position) => ({
    key: `${position}|${url.origin}${url.pathname.slice(0, run.index)}#${url.pathname.slice(run.index! + run[0].length)}`,
    value: BigInt(run[0]),
  }));
}

/**
 * Returns the list with each numbered burst replaced by an array of its members
 * (in counter order). A group takes the position of its first member in `items`,
 * so it stays where it was first detected as members join it.
 */
export function groupSequences<T extends { mediaUrl: string }>(items: T[]): Array<T | T[]> {
  const groups: T[][] = [];
  const groupOf = new Map<T, number>();
  const itemCounters = new Map(items.map(item => [item, counters(item.mediaUrl)]));

  for (let position = 0; position < MAX_COUNTER_POSITIONS; position++) {
    const buckets = new Map<string, Array<{ item: T; value: bigint }>>();
    for (const item of items) {
      const counter = itemCounters.get(item)![position];
      if (groupOf.has(item) || !counter) continue;
      let bucket = buckets.get(counter.key);
      if (!bucket) buckets.set(counter.key, bucket = []);
      bucket.push({ item, value: counter.value });
    }
    for (const members of buckets.values()) {
      members.sort((a, b) => (a.value < b.value ? -1 : a.value > b.value ? 1 : 0));
      let run = [members[0]];
      const flush = () => {
        if (run.length < MIN_GROUP_SIZE) return;
        const id = groups.push(run.map(member => member.item)) - 1;
        run.forEach(member => groupOf.set(member.item, id));
      };
      for (const member of members.slice(1)) {
        if (member.value - run[run.length - 1].value <= MAX_STEP) run.push(member);
        else { flush(); run = [member]; }
      }
      flush();
    }
  }

  const placed = new Set<number>();
  const entries: Array<T | T[]> = [];
  for (const item of items) {
    const id = groupOf.get(item);
    if (id === undefined) entries.push(item);
    else if (!placed.has(id)) {
      placed.add(id);
      entries.push(groups[id]);
    }
  }
  return entries;
}
