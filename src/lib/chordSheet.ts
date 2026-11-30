// Chord sheet capture - a song's lyrics with its chords above them and a fingering
// diagram for each chord, from the data Ultimate Guitar ships in the page for its own
// renderer (the sheet and the diagrams it shows on hover).

import { escapeHtml } from './library/export';

interface Voicing {
  /** The fret played on each string, highest string first: -1 is muted, 0 is open. */
  frets: number[];
  /** The finger on each string, 0 for none. */
  fingers: number[];
  /** The first fret the diagram shows, 0 when it starts at the nut. */
  fret: number;
  /** Barres: one finger across several strings. */
  listCapos: { fret: number; startString: number; lastString: number }[];
}

interface TabPage {
  tab?: { song_name?: string; artist_name?: string };
  tab_view?: {
    /** The sheet as text: chords in [ch]…[/ch], chord-over-lyric line pairs in [tab]…[/tab]. */
    wiki_tab?: { content?: string };
    /** The voicings of each chord, by chord name, in the order the song uses them. */
    applicature?: Record<string, Voicing[]>;
  };
}

export interface ChordSheet {
  title: string;
  byline?: string;
  html: string;
  words: number;
}

// Diagram geometry: the distance between strings (and frets), and the grid's corner.
const GAP = 12;
const LEFT = 10;
const TOP = 20;
const MIN_FRETS_SHOWN = 4;

/** The chord sheet on this page, or null when the page has none. */
export function captureChordSheet(): ChordSheet | null {
  const content = document.querySelector('.js-store')?.getAttribute('data-content');
  if (!content) return null;
  try { return chordSheet(JSON.parse(content)?.store?.page?.data); } catch { return null; }
}

/** The chord sheet in a page's data, or null when it holds none. */
export function chordSheet(page: TabPage | undefined): ChordSheet | null {
  const content = page?.tab_view?.wiki_tab?.content;
  if (!content) return null;
  // The sheet is monospaced text, so the spaces already in it are what puts each chord over its word.
  const text = content.replace(/\[\/?tab\]/g, '').replace(/\r\n/g, '\n').trim();
  const sheet = escapeHtml(text).replace(/\[ch\](.*?)\[\/ch\]/g, '<b>$1</b>');
  const diagrams = Object.entries(page.tab_view?.applicature ?? {})
    .filter(([, voicings]) => isVoicing(voicings?.[0]))
    .map(([name, voicings]) => `<figure>${diagram(voicings[0])}<figcaption>${escapeHtml(name)}</figcaption></figure>`);
  return {
    title: page.tab?.song_name || document.title,
    byline: page.tab?.artist_name || undefined,
    html: `<pre class="sheet">${sheet}</pre>${diagrams.length ? `\n<div class="chords">${diagrams.join('')}</div>` : ''}`,
    words: text.replace(/\[\/?ch\]/g, '').split(/\s+/).length,
  };
}

const isNumbers = (values: unknown) => Array.isArray(values) && values.every(value => typeof value === 'number');

// The numbers go into the diagram's markup as they are, so anything else is refused.
const isVoicing = (voicing: Voicing | undefined) => !!voicing && isNumbers(voicing.frets) && isNumbers(voicing.fingers)
  && typeof voicing.fret === 'number' && Array.isArray(voicing.listCapos)
  && voicing.listCapos.every(capo => isNumbers([capo.fret, capo.startString, capo.lastString]));

/** A chord's fingering as an SVG: lowest string on the left, nut (or first fret shown) at the top. */
function diagram({ frets, fingers, fret, listCapos }: Voicing): string {
  const first = fret || 1;
  const shown = Math.max(MIN_FRETS_SHOWN, Math.max(...frets) - first + 1);
  const x = (string: number) => LEFT + (frets.length - 1 - string) * GAP;
  const y = (position: number) => TOP + (position - first + 0.5) * GAP;
  const right = x(0);
  const grid = [
    ...frets.map((_, string) => `M${x(string)} ${TOP}v${shown * GAP}`),
    ...Array.from({ length: shown + 1 }, (_, line) => `M${LEFT} ${TOP + line * GAP}H${right}`),
  ].join('');
  const marks = frets.map((position, string) =>
    position <= 0 ? `<text x="${x(string)}" y="${TOP - 5}">${position ? '×' : '○'}</text>`
    : `<circle cx="${x(string)}" cy="${y(position)}" r="4.5"/>`
      + (fingers[string] ? `<text x="${x(string)}" y="${y(position) + 3}" fill="#fff">${fingers[string]}</text>` : ''));
  const barres = listCapos.map(capo =>
    `<path stroke-width="9" stroke-linecap="round" d="M${x(capo.lastString)} ${y(capo.fret)}H${x(capo.startString)}"/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${right + LEFT + 14}" height="${TOP + shown * GAP + 4}" font-size="8" text-anchor="middle" fill="currentColor" stroke="currentColor">`
    + `<path fill="none" d="${grid}"/>`
    + (first === 1 ? `<path stroke-width="3" d="M${LEFT} ${TOP}H${right}"/>` : `<text stroke="none" x="${right + 13}" y="${y(first) + 3}">${first}fr</text>`)
    + barres.join('')
    + `<g stroke="none">${marks.join('')}</g></svg>`;
}
