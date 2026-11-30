// A video's transcript inside an article, as Obsidian Web Clipper writes it (its reader view on a
// YouTube page, and the notes it clips): one line per caption group with its time beside it, under
// the video's chapters. Save article regroups the lines into paragraphs, each starting with a link
// to the video at that moment.

import { youTubeId, youTubePage } from './youtube';

const TRANSCRIPT = '.transcript';
const SEGMENT = '.transcript-segment';
// The reader keeps a line's words in an element of their own; a clipped note has them after the time.
const SEGMENT_TEXT = '.transcript-segment-text';
const HEADING = 'h1, h2, h3, h4, h5, h6';
// A paragraph ends with the line that takes it to this many words (or at a chapter, or another speaker).
const PARAGRAPH_WORDS = 100;

interface Segment {
  /** Seconds into the video; NaN when the line says no time. */
  seconds: number;
  /** The reader's class for who speaks (speaker-0, speaker-1), when it tells them apart. */
  speaker?: string;
  text: string;
}

/** Whether the element holds a transcript to regroup. */
export const hasTranscript = (root: ParentNode | null) => !!root?.querySelector(`${TRANSCRIPT} ${SEGMENT}`);

/** "1:02:03" or "2:03" as seconds; NaN for anything else. */
function clockSeconds(clock: string): number {
  if (!/^(\d+:)?\d+:\d\d$/.test(clock)) return NaN;
  return clock.split(':').reduce((seconds, part) => seconds * 60 + Number(part), 0);
}

export function clock(seconds: number): string {
  const whole = Math.floor(seconds);
  const pad = (value: number) => String(value).padStart(2, '0');
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor(whole / 60) % 60;
  return hours ? `${hours}:${pad(minutes)}:${pad(whole % 60)}` : `${minutes}:${pad(whole % 60)}`;
}

function readSegment(line: Element): Segment {
  const time = line.querySelector('[data-timestamp]');
  const label = (time ?? line.querySelector('strong'))?.textContent?.trim() ?? '';
  const stated = time?.getAttribute('data-timestamp');
  const seconds = stated && Number.isFinite(Number(stated)) ? Number(stated) : clockSeconds(label);
  const text = line.querySelector(SEGMENT_TEXT) ? '' : (line.textContent ?? '').trim().slice(label.length).replace(/^\s*(·\s*)?/, '');
  return { seconds, speaker: line.className.match(/\bspeaker-\w+/)?.[0], text };
}

/** The transcript's chapters (its headings, kept) and lines, in the page's order. */
function readTranscript(transcript: Element): (Element | Segment)[] {
  const parts: (Element | Segment)[] = [];
  for (const element of transcript.querySelectorAll(`${HEADING}, ${SEGMENT}, ${SEGMENT_TEXT}`)) {
    const last = parts[parts.length - 1];
    if (element.matches(SEGMENT)) parts.push(readSegment(element));
    // The words follow their line's time: inside the line, or after it in a copy the HTML parser read
    // (a <div> can't stay in a <p>).
    else if (!element.matches(SEGMENT_TEXT)) parts.push(element);
    else if (last && !(last instanceof Element)) last.text = `${last.text} ${element.textContent?.trim() ?? ''}`.trim();
  }
  return parts;
}

const wordCount = (text: string) => text.split(/\s+/).length;

/** Where a time of a YouTube video plays from. */
export const videoAt = (video: string, seconds: number) => `${youTubePage(video)}&t=${Math.floor(seconds)}s`;

/** The YouTube video a transcript in `root` is of: the page's own, else the one in the article's player. */
export function transcriptVideo(root: Element, pageUrl: string): string | null {
  const player = root.querySelector('iframe[src*="/embed/"]')?.getAttribute('src') ?? '';
  return youTubeId(pageUrl) ?? youTubeId(player);
}

export interface TranscriptParagraph {
  /** The chapter it is in: the transcript's last heading before it, below the "Transcript" one. */
  chapter?: string;
  /** Where its first line starts, in seconds; NaN when the line says no time. */
  seconds: number;
  text: string;
}

/** The paragraphs of every transcript in `root`, as Save article writes them, each with its chapter. */
export function transcriptParagraphs(root: ParentNode): TranscriptParagraph[] {
  const found: TranscriptParagraph[] = [];
  for (const transcript of root.querySelectorAll(TRANSCRIPT)) {
    let chapter: string | undefined;
    for (const part of paragraphs(readTranscript(transcript))) {
      if (part instanceof Element) { if (!part.matches('h1, h2')) chapter = part.textContent?.trim() || undefined; }
      else found.push({ chapter, seconds: part[0].seconds, text: part.map(segment => segment.text).join(' ') });
    }
  }
  return found;
}

/** Lines that read as one paragraph: up to a chapter's heading, another speaker, or enough words. */
function paragraphs(parts: (Element | Segment)[]): (Element | Segment[])[] {
  const grouped: (Element | Segment[])[] = [];
  let words = 0;
  for (const part of parts) {
    if (part instanceof Element) { grouped.push(part); continue; }
    if (!part.text) continue;
    const open = grouped[grouped.length - 1];
    if (Array.isArray(open) && words < PARAGRAPH_WORDS && open[0].speaker === part.speaker) {
      open.push(part);
      words += wordCount(part.text);
    } else {
      grouped.push([part]);
      words = wordCount(part.text);
    }
  }
  return grouped;
}

/**
 * Regroups each transcript in `root` (a copy of the article) into paragraphs. A paragraph starts with
 * the time of its first line: a link to the video there when `pageUrl` or the article's player says
 * which YouTube video it is, else the time alone. What else the transcript held (the reader's scrub
 * bar) goes. Around a transcript, the times the article writes out (the chapters in a video's
 * description: "00:47 The problem") become such links too. With `omit` the transcripts are left out
 * instead: what remains is what the article says of the video (its description), for Save slides.
 */
export function reflowTranscripts(root: Element, pageUrl: string, omit = false) {
  const transcripts = [...root.querySelectorAll(TRANSCRIPT)].filter(transcript => transcript.querySelector(SEGMENT));
  if (!transcripts.length) return;
  const video = transcriptVideo(root, pageUrl);
  const document = root.ownerDocument;
  // The reader's switches under its player (Pin player, Auto-scroll): words of its own, not the article's.
  root.querySelectorAll('.player-toggles').forEach(toggles => toggles.remove());
  if (video) linkTimes(root, video);
  for (const transcript of transcripts) {
    if (omit) { transcript.remove(); continue; }
    transcript.replaceChildren(...paragraphs(readTranscript(transcript)).map(part => {
      if (part instanceof Element) return part;
      const paragraph = document.createElement('p');
      const { seconds } = part[0];
      if (!Number.isNaN(seconds)) {
        const time = document.createElement(video ? 'a' : 'strong');
        if (video) time.setAttribute('href', videoAt(video, seconds));
        time.textContent = clock(seconds);
        paragraph.append(time, ' ');
      }
      paragraph.append(part.map(segment => segment.text).join(' '));
      return paragraph;
    }));
  }
}

// A time written out in the article's words: "0:47", "12:14", "1:02:03", not part of a longer number.
const WRITTEN_TIME = /(?<![\d:.])(?:\d{1,2}:)?\d{1,2}:\d\d(?![\d:])/g;

/** Makes each time written in `root`'s text, outside its transcripts and links, a link to the video there. */
function linkTimes(root: Element, video: string) {
  const document = root.ownerDocument;
  const walker = document.createTreeWalker(root, 4 /* NodeFilter.SHOW_TEXT */);
  const texts: Text[] = [];
  while (walker.nextNode()) texts.push(walker.currentNode as Text);
  for (const text of texts) {
    if (text.parentElement?.closest(`a, ${TRANSCRIPT}`)) continue;
    const words = text.data;
    const parts: (string | Element)[] = [];
    let from = 0;
    for (const match of words.matchAll(WRITTEN_TIME)) {
      const link = document.createElement('a');
      link.setAttribute('href', videoAt(video, clockSeconds(match[0])));
      link.textContent = match[0];
      parts.push(words.slice(from, match.index), link);
      from = match.index + match[0].length;
    }
    if (parts.length) text.replaceWith(...parts, words.slice(from));
  }
}

export interface ReaderDetails {
  title?: string;
  byline?: string;
  publishedAt?: string;
}

/**
 * What Obsidian's reader says above the article it shows: its title, author (a video's channel) and
 * date. Read before the page's own <meta> and structured data, which YouTube leaves describing the
 * video the tab first opened on.
 */
export function readerDetails(doc: Document): ReaderDetails {
  const reader = doc.querySelector('.obsidian-reader-content');
  if (!reader) return {};
  const text = (element: Element | null | undefined) => element?.textContent?.trim() || undefined;
  const date = [...reader.querySelectorAll('.metadata-details > span')]
    .find(detail => !detail.className && !detail.querySelector('a') && !Number.isNaN(Date.parse(detail.textContent ?? '')));
  return { title: text(reader.querySelector('h1')), byline: text(reader.querySelector('.metadata-author')), publishedAt: text(date) };
}
