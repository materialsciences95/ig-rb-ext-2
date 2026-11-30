import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const load = async entry => {
  const result = await build({ entryPoints: [entry], bundle: true, write: false, platform: 'node', format: 'esm' });
  return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
};
const { daysOf, latestDay, ofPage, pageGroups, dayGroups, groupedJson } = await load('src/lib/library/urlGroups.ts');
const { importContent, exportContent } = await load('src/lib/library/export.ts');
const { applyAction, emptyLibrary } = await load('src/lib/library/model.ts');

const MIN = 60000;
const T = new Date(2026, 10, 28, 14, 0).getTime();
const saved = (name, page, at) => ({ id: name, mediaUrl: `https://cdn.test/${name}.jpg`, postUrl: page, source: 'gallery', isVideo: false, username: null, ...(at === undefined ? {} : { savedAt: at }) });
const A = 'https://site.test/a', B = 'https://site.test/b';
const DAY = 24 * 60 * MIN;
const items = [
  saved('old', A),
  saved('one', A, T), saved('two', B, T + 10 * MIN), saved('three', A, T + 9 * 60 * MIN),
  saved('four', B, T + DAY - 60 * MIN), saved('five', B, T + DAY - 55 * MIN),
];

test('saves of one calendar day are one group, whatever the gaps; newest day first; untimed items in none', () => {
  const days = daysOf(items);
  assert.deepEqual(days.map(day => day.items.map(item => item.id)), [['four', 'five'], ['one', 'two', 'three']]);
  assert.deepEqual(days.map(day => day.day), ['2026-11-29', '2026-11-28']);
  assert.equal(days[1].start, T);
  assert.equal(days[1].end, T + 9 * 60 * MIN);
});

test('the latest day is today while it is that day', () => {
  assert.equal(latestDay(items, T + DAY).today, true);
  assert.equal(latestDay(items, T + 2 * DAY).today, false);
  assert.equal(latestDay([saved('old', A)]), undefined);
});

test('this page takes the items found on it or linking to it', () => {
  const linked = { ...saved('linked', B, T), linkUrl: `${A}/` };
  assert.deepEqual(ofPage([...items, linked], `${A}#top`).map(item => item.id), ['old', 'one', 'three', 'linked']);
});

test('the JSON has a group per day and page, each item with every field', () => {
  const file = JSON.parse(groupedJson('Every day', { days: dayGroups(items.map(item => ({ ...item, caption: `about ${item.id}` }))) }));
  assert.equal(file.export, 'Every day');
  assert.ok(!Number.isNaN(Date.parse(file.exported)));
  assert.deepEqual(file.days.map(({ day, first, last, count, pages }) => ({ day, first, last, count, pages: pages.map(({ page, count, items }) => [page, count, items.map(item => item.mediaUrl)]) })), [
    { day: '2026-11-29', first: '2026-11-29 13:00', last: '2026-11-29 13:05', count: 2, pages: [[B, 2, ['https://cdn.test/four.jpg', 'https://cdn.test/five.jpg']]] },
    { day: '2026-11-28', first: '2026-11-28 14:00', last: '2026-11-28 23:00', count: 3, pages: [[A, 2, ['https://cdn.test/one.jpg', 'https://cdn.test/three.jpg']], [B, 1, ['https://cdn.test/two.jpg']]] },
    { day: null, first: undefined, last: undefined, count: 1, pages: [[A, 1, ['https://cdn.test/old.jpg']]] },
  ]);
  const [entry] = file.days[0].pages[0].items;
  assert.deepEqual(entry, { mediaUrl: 'https://cdn.test/four.jpg', postUrl: B, source: 'gallery', isVideo: false, username: null, caption: 'about four' }, 'as the JSON export writes it: no id or savedAt');
});

test('imported back, a groups file gives every item once; a URL list and a plain JSON list import as before', () => {
  for (const json of [groupedJson('Every day', { days: dayGroups(items) }), groupedJson('Every page', { pages: pageGroups(items) })]) {
    const back = importContent(json, 'saved-by-day.json');
    assert.deepEqual(back.map(item => item.mediaUrl).sort(), items.map(item => item.mediaUrl).sort());
    assert.ok(back.every(item => item.postUrl === items.find(held => held.mediaUrl === item.mediaUrl).postUrl));
  }
  assert.equal(importContent(groupedJson('x', { pages: pageGroups(items) }), 'pasted').length, items.length, 'known as JSON by its brace too');
  assert.deepEqual(importContent('https://cdn.test/x.jpg https://cdn.test/y.jpg\n', 'list.txt').map(item => item.postUrl), ['https://cdn.test/x.jpg', 'https://cdn.test/y.jpg']);
  assert.equal(importContent(exportContent(items, 'json'), 'saved.json').length, items.length);
});

test('a save stamped with its time keeps it; the JSON export leaves it out', () => {
  const once = applyAction(emptyLibrary(), { type: 'save', items: [saved('one', A)], at: T });
  assert.equal(once.saved[0].savedAt, T);
  const again = applyAction(once, { type: 'save', items: [{ ...saved('one', A), caption: 'x' }], at: T + MIN });
  assert.equal(again.saved[0].savedAt, T, 'saved again, the first time stays');
  assert.ok(!exportContent(again.saved, 'json').includes('savedAt'));
});
