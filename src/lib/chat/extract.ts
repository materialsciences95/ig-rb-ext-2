import { inertCopy } from '../../../packages/browser-guard/src/inertCopy';
import { escapeHtml, frontmatter, propertyDate } from '../library/export';
import { toHtml } from './html';
import { codeLanguage, escapeText, fold, pictureData, pictureUrl, shownText, toMarkdown } from './markdown';
import { withPlayers } from '../saveMedia';

export type ChatRole = 'user' | 'assistant';

/** The prompt or reply itself. */
export interface TextPart {
  type: 'text';
  markdown: string;
  /** The same text as clean HTML (html.ts), for the .html export. */
  html: string;
}

/** A thinking or tool step shown collapsed between reply text. */
export interface StepPart {
  type: 'thinking' | 'tool';
  label: string;
  meta?: string;
  /** Raw tool input/output text, as shown in the step's Request/Response blocks. */
  request?: Code;
  response?: Code;
  /** Any other step content, e.g. thinking text. */
  markdown?: string;
  html?: string;
}

export interface Code {
  text: string;
  language?: string;
}

export type ChatPart = TextPart | StepPart;

export interface ChatMessage {
  key: string;
  index?: number;
  /** Unknown on sites the extension doesn't recognise. */
  role?: ChatRole;
  /** In page order, so steps stay between the text blocks they appeared between. */
  parts: ChatPart[];
  timestamp?: string;
}

/** A chat nested in the page's main one and shown beside it: a sub-thread in a pane of its own. */
export interface ChatThread {
  /** What the page calls it. */
  title: string;
  messages: ChatMessage[];
}

/** Where a chat saved from one of its messages starts (Save chat → here): the messages before it are left out. */
export interface ChatFrom {
  /** The message's number where the site gives one (from 0, as `ChatMessage.index`). */
  index?: number;
  /** Its first words, to know it by. */
  words: string;
  /** The sub-thread it is in, when not the page's main chat: that sub-thread alone is saved. */
  thread?: string;
}

export interface ChatTranscript {
  site: string;
  /** What the site calls who answers ("Claude"); "Assistant" where unknown. */
  assistant: string;
  title: string;
  url: string;
  capturedAt: string;
  /** Saved from a message on, not from the chat's start. */
  from?: ChatFrom;
  messages: ChatMessage[];
  /** The sub-threads the page showed beside the chat, after it: never mixed into its messages. */
  threads?: ChatThread[];
}

/** One chat of a page that shows several. */
export interface ChatPane {
  root: ParentNode;
  /** A nested chat's name. */
  title?: string;
}

interface ChatSite {
  name: string;
  assistantName: string;
  matches: (host: string, url: URL) => boolean;
  /** What only this site's chat has on its page: how a copy of it served from an address of its own is known. */
  marks?: string;
  /** The message rows of the page, or of one of its chats. */
  rows: (within: ParentNode) => Element[];
  /** Where a page can show a chat nested in another beside it: its chats, the main one first. */
  panes?: () => ChatPane[];
  /** Collapsed toggles whose content is only rendered once opened. */
  toggles?: string;
  /** Where the page says a row's time only in a menu: the button that opens it. */
  timeMenu?: (row: Element) => HTMLElement | null;
  read: (row: Element) => Omit<ChatMessage, 'key'> | null;
}

const textParts = (...elements: (Element | null)[]): TextPart[] => elements.flatMap((element): TextPart[] => {
  const markdown = element ? toMarkdown(element) : '';
  return markdown ? [{ type: 'text', markdown, html: toHtml(element!) }] : [];
});
const select = (selector: string) => (within: ParentNode) => [...within.querySelectorAll(selector)];

/**
 * A copy of a row to take apart: in a document with no window, so nothing in it loads (inertCopy). Such a
 * document has no address either, so its links and pictures are given the full ones the page's have.
 */
function rowCopy<T extends Element>(row: T): T {
  const copy = inertCopy(row);
  const live = row.querySelectorAll<HTMLAnchorElement | HTMLImageElement>('a[href], img[src]');
  copy.querySelectorAll('a[href], img[src]').forEach((element, at) => {
    const address = live[at];
    if (address instanceof HTMLAnchorElement) element.setAttribute('href', address.href);
    else element.setAttribute('src', address.src);
  });
  return copy;
}
/** A time as the page gives it, in an attribute or in words: on one line and short, for it goes in a heading. */
const stamp = (value?: string | null) => value?.replace(/\s+/g, ' ').trim().slice(0, 40) || undefined;
const time = (row: Element) => stamp(row.querySelector('time[datetime]')?.getAttribute('datetime'));

// claude.ai marks each thinking/tool step with data-step-key ("thinking-0", "cblk_…"); its body lives in a row panel.
function readClaudeStep(step: Element): StepPart {
  const panel = [...step.children].find(child => child.hasAttribute('data-cds-row-panel')) ?? null;
  const labelled = (name: string): Code | undefined => {
    const label = [...(panel?.querySelectorAll('div') ?? [])].find(div => !div.children.length && div.textContent?.trim() === name);
    const content = label?.nextElementSibling;
    if (!content) return undefined;
    const code = content.querySelector('code') ?? content;
    return { text: code.textContent ?? '', language: codeLanguage(code) || undefined };
  };
  const request = labelled('Request');
  const response = labelled('Response');
  return {
    type: step.getAttribute('data-step-key')!.startsWith('thinking') ? 'thinking' : 'tool',
    label: step.querySelector('[id$="-label"]')?.textContent?.trim() ?? '',
    meta: step.querySelector('[id$="-meta"]')?.textContent?.trim() || undefined,
    request,
    response,
    ...(!request && !response && panel ? { markdown: toMarkdown(panel) || undefined, html: toHtml(panel) || undefined } : {}),
  };
}

// ChatGPT's newer transcript (and a self-hosted page made like it): a unit per message, its key ending in who
// wrote it ("turn-0:1:assistant"), inside a turn that shows its time once, above the first.
const GPT_UNIT = '[data-chatgpt-search-unit-key]';
const GPT_ROWS = `[data-message-author-role], ${GPT_UNIT}`;
const gptRole = (row: Element) => row.getAttribute('data-message-author-role') ?? row.getAttribute('data-chatgpt-search-unit-key')?.split(':').pop();

const CLAUDE_ROW = '[data-testid="transcript-row"]';
const CLAUDE_CHAT = '[data-testid="epitaxy-virtual-transcript"]';
// What folds part of a message away (thinking, a step's output): a step's row, or anything that says it is
// expanded or not and opens no menu or dialog.
const CLAUDE_FOLD = ':is(button[data-cds-row-toggle], :not([aria-haspopup]))';

/** A claude.ai project shows its chat and, in a pane beside it, a thread started from it: each a list of its own, the pane named after the thread. */
function claudePanes(): ChatPane[] {
  const chats = [...document.querySelectorAll(CLAUDE_CHAT)];
  const main = chats.find(chat => chat.closest('[data-chat-column="project"]')) ?? chats[0];
  return chats.length ? [{ root: main }, ...chats.filter(chat => chat !== main).map(root =>
    ({ root, title: root.closest('[data-pane-root]')?.getAttribute('aria-label')?.trim() || 'Thread' }))] : [];
}

/** What an icon stands for, said only to screen readers (a thread's "Resolved", a step's "done"): kept as words. */
const saidStatus = (element: Element | null) => element?.querySelector('.sr-only')?.textContent?.replace(/^[\s—–-]+/, '').trim() ?? '';

/**
 * A row of a claude.ai project's chat or thread as plain markup, on a copy: what it holds besides prose is drawn
 * with widgets no export would read. Pictures are the page's own pixels; a thread started here, a checklist's
 * steps and a reply's outputs become a line, a task list and a list of links.
 */
function claudeEntry(row: Element): Element {
  // Read from the page (a copy has no pixels): a picture's own, else those of the canvas the page drew it on, else its address.
  const shown = [...row.querySelectorAll('img')].map(image => {
    const address = pictureUrl(image);
    const canvas = image.parentElement?.querySelector('canvas');
    return address?.startsWith('data:') || !canvas ? address : pictureData(canvas) ?? address;
  });
  const copy = rowCopy(row);
  const make = (tag: string, ...children: (Node | string)[]) => {
    const element = copy.ownerDocument.createElement(tag);
    element.append(...children);
    return element;
  };
  copy.querySelectorAll('img').forEach((image, at) => shown[at] ? image.setAttribute('src', shown[at]!) : image.removeAttribute('src'));
  const named = (picture: Element | null, name: string) => {
    picture?.setAttribute('alt', name);
    return make('p', ...(picture ? [picture, make('br')] : []), make('em', name));
  };
  for (const card of copy.querySelectorAll('[data-cds="MessageAttachments"] [data-cds="Card"]')) {
    const name = card.querySelector('.sr-only')?.textContent?.trim();
    if (name) card.replaceWith(named(card.querySelector('img'), name));
  }
  for (const name of copy.querySelectorAll('[data-testid="root-output-own-cards"] button bdi')) {
    const card = name.closest('button')!;
    card.replaceWith(named(card.querySelector('img'), name.textContent?.trim() ?? ''));
  }
  for (const outputs of copy.querySelectorAll('[data-testid="message-outputs"]')) {
    const links = [...outputs.querySelectorAll('a[data-testid="root-output-attachment"]')].map(link => {
      const title = [...link.querySelectorAll('.sr-only')].find(words => !words.hasAttribute('hidden'))?.textContent?.trim();
      const site = link.querySelector('bdi')?.textContent?.trim();
      const icon = link.querySelector('img');
      link.replaceChildren(...(icon ? [icon, ' '] : []), title || site || link.getAttribute('href') || '');
      return make('li', link, title && site ? ` (${site})` : '');
    });
    if (links.length) outputs.prepend(make('p', make('strong', 'Outputs')), make('ul', ...links));
  }
  for (const line of copy.querySelectorAll('[data-testid="project-thread-line"]')) {
    const name = line.querySelector('[role="button"]');
    const status = saidStatus(name);
    name?.querySelector('.sr-only')?.remove();
    const beside = document.querySelector(`[data-tile-host="thread:${CSS.escape(line.getAttribute('data-thread-root') ?? '')}"] ${CLAUDE_CHAT}`);
    line.replaceWith(make('p', '↳ Thread: ', make('strong', name?.textContent?.trim() ?? ''), status ? ` (${status})` : '', beside ? ', saved below' : ''));
  }
  for (const chip of copy.querySelectorAll('[data-testid="session-chip"]')) {
    const status = saidStatus(chip);
    chip.querySelector('.sr-only')?.remove();
    chip.replaceWith('↳ ', make('strong', chip.textContent?.trim() ?? ''), status ? ` (${status})` : '');
  }
  for (const mark of copy.querySelectorAll('li [data-home-status-mark]')) {
    const step = mark.closest('li')!;
    const words = step.querySelector('.epitaxy-markdown p') ?? step.querySelector('.epitaxy-markdown');
    if (!words) continue;
    const status = saidStatus(step);
    const done = /^(done|completed?)$/i.test(status);
    const box = make('input');
    box.setAttribute('type', 'checkbox');
    if (done) box.setAttribute('checked', '');
    step.replaceChildren(box, ...words.childNodes, done || !status ? '' : ` (${status})`);
  }
  // The day between messages, each one's time (its heading has it) and its row of buttons.
  copy.querySelectorAll('[role="separator"], [role="toolbar"], [data-testid="row-hover-time"]').forEach(element => element.remove());
  // A fold, opened to be read, is saved shut under what its button says: a <details> where its content stood.
  // The content is what the button names (aria-controls), else what follows it, or follows the line it is on.
  for (const toggle of copy.querySelectorAll(`${CLAUDE_FOLD}[aria-expanded="true"]`)) {
    const named = toggle.getAttribute('aria-controls')?.split(' ')[0];
    const content = (named ? copy.querySelector(`[id="${CSS.escape(named)}"]`) : null) ?? toggle.nextElementSibling ?? toggle.parentElement?.nextElementSibling;
    if (!content?.textContent?.trim() || content.contains(toggle)) continue;
    const said = toggle.cloneNode(true) as Element;
    said.querySelectorAll('.sr-only, [aria-hidden="true"]').forEach(element => element.remove());
    const title = shownText(said.textContent ?? '').replace(/\s+/g, ' ').trim() || toggle.getAttribute('aria-label')?.trim() || 'Details';
    const folded = make('details', make('summary', title));
    content.replaceWith(folded);
    folded.append(content);
    toggle.remove();
  }
  return copy;
}

const SITES: ChatSite[] = [
  {
    name: 'claude',
    assistantName: 'Claude',
    matches: host => host === 'claude.ai' || host.endsWith('.claude.ai'),
    rows: select(CLAUDE_ROW),
    panes: claudePanes,
    toggles: `${CLAUDE_ROW} ${CLAUDE_FOLD}[aria-expanded="false"]`,
    read: row => {
      const index = Number(row.getAttribute('data-index'));
      const typed = row.querySelector('[data-testid="user-message"]');
      const steps = typed ? [] : [...row.querySelectorAll('[data-testid="assistant-message"] :is([data-step-key], .standard-markdown)')];
      // A session's reply is its steps and the prose between them; a project's row (its chat's, a thread's) is read whole.
      const parts: ChatPart[] = typed ? textParts(typed) : !steps.length ? textParts(claudeEntry(row))
        : steps.flatMap((element): ChatPart[] => element.hasAttribute('data-step-key') ? [readClaudeStep(element)]
          // Reply prose rendered inside a step's panel belongs to that step.
          : element.closest('[data-step-key]') ? [] : textParts(element));
      if (!parts.length) return null;
      const user = typed ?? row.querySelector('[data-cds="UserMessage"]');
      return { index: Number.isFinite(index) ? index : undefined, role: user ? 'user' : 'assistant', parts, timestamp: time(row) };
    },
  },
  {
    name: 'chatgpt',
    assistantName: 'ChatGPT',
    matches: host => host === 'chatgpt.com' || host === 'chat.openai.com',
    marks: GPT_UNIT,
    rows: select(GPT_ROWS),
    // A reply's time is only said in its "More actions" menu (⋯): the last menu button of its turn, under the messages.
    timeMenu: row => gptRole(row) !== 'assistant' ? null
      : [...(row.closest('[data-turn-key], article')?.querySelectorAll<HTMLElement>('button[aria-haspopup="menu"][aria-expanded="false"]') ?? [])]
        .filter(button => !button.closest(GPT_ROWS)).pop() ?? null,
    read: row => {
      const role = gptRole(row);
      if (role !== 'user' && role !== 'assistant') return null;
      // A reply is its rendered Markdown, each block of it; a prompt the text as typed.
      const replies = row.querySelectorAll('.markdown, [data-markdown-text-style="assistant-message"]');
      const parts = textParts(...(replies.length ? replies : [row.querySelector('.whitespace-pre-wrap') ?? row]));
      const turn = row.closest('[data-turn-key]');
      return parts.length ? { role, parts, timestamp: turn?.querySelector(GPT_UNIT) === row ? time(turn) : undefined } : null;
    },
  },
  {
    name: 'gemini',
    assistantName: 'Gemini',
    matches: host => host === 'gemini.google.com',
    rows: select('user-query, model-response'),
    read: row => {
      const role: ChatRole = row.tagName.toLowerCase() === 'user-query' ? 'user' : 'assistant';
      const parts = textParts(row.querySelector(role === 'user' ? '.query-text' : 'message-content') ?? row);
      return parts.length ? { role, parts } : null;
    },
  },
  {
    // AI Mode in Google Search: each turn is a heading for the prompt and a subtree for the reply.
    name: 'google-ai-mode',
    assistantName: 'AI Mode',
    matches: (host, url) => /^(www\.)?google\.[a-z.]+$/.test(host)
      && (url.pathname === '/ai' || (url.pathname === '/search' && url.searchParams.get('udm') === '50')),
    rows: select('[data-scope-id="turn"] :is(h2, [data-subtree="aimc"])'),
    read: row => {
      const parts = row.tagName === 'H2' ? googlePrompt(row) : textParts(googleReply(row));
      return parts.length ? { role: row.tagName === 'H2' ? 'user' : 'assistant', parts, timestamp: googleDay(row) } : null;
    },
  },
];

/**
 * The day of a turn, its prompt's and its reply's: the page says it beside the prompt, in its own words and
 * without an hour. The last short words there with a year in them, the prompt itself aside.
 */
function googleDay(row: Element) {
  const heading = row.closest('[data-scope-id="turn"]')?.querySelector('h2');
  const said = heading?.textContent?.trim() ?? '';
  const days = [...(heading?.nextElementSibling?.querySelectorAll('*') ?? [])].map(element => element.children.length || element.closest('button')
    ? '' : element.textContent!.trim()).filter(words => words.length <= 40 && /\b(19|20)\d\d\b/.test(words) && !said.endsWith(words));
  return stamp(days.pop());
}

/** The prompt as typed: its heading reads "You said: …" (in the page's language), the text beside it only the prompt. */
function googlePrompt(heading: Element): TextPart[] {
  const said = heading.textContent?.trim() ?? '';
  const typed = [...(heading.nextElementSibling?.querySelectorAll('span') ?? [])]
    .filter(span => !span.children.length && !span.closest('button') && span.textContent!.trim() && said.endsWith(span.textContent!.trim()))
    .sort((a, b) => b.textContent!.length - a.textContent!.length)[0];
  return textParts(typed ?? heading);
}

// What Google's own Copy leaves out (data-ignore-copy: the heading, the buttons' row, the sources column), hidden
// popups and tooltips, and the feedback form. An entity's name is a span[role="button"]: that stays.
const GOOGLE_NOISE = '[data-ignore-copy], [aria-hidden="true"], [style*="display:none"], [style*="display: none"], '
  + '[role="alert"], [role="status"], [role="dialog"], [role="region"], [role="list"], div[role="button"]';

/** The reply without the page's furniture, its sources (the column beside it) listed at the end. */
function googleReply(reply: Element): Element {
  const sources = new Map<string, string>();
  for (const link of reply.querySelectorAll<HTMLAnchorElement>('[data-src-id] a[aria-label][href]')) {
    if (/^https?:/.test(link.href) && !sources.has(link.href)) sources.set(link.href, link.getAttribute('aria-label')!);
  }
  const copy = rowCopy(reply);
  copy.querySelectorAll(GOOGLE_NOISE).forEach(element => element.remove());
  if (sources.size) {
    const list = copy.ownerDocument.createElement('ul');
    for (const [href, title] of sources) {
      const link = copy.ownerDocument.createElement('a');
      link.href = href;
      link.textContent = title;
      list.appendChild(copy.ownerDocument.createElement('li')).appendChild(link);
    }
    const heading = copy.ownerDocument.createElement('p');
    heading.appendChild(copy.ownerDocument.createElement('strong')).textContent = 'Sources';
    copy.append(heading, list);
  }
  return copy;
}

/** The chat site at an address; of the page being read when none is given, which is also known by what it holds. */
export function findChatSite(url?: URL): ChatSite | null {
  const address = url ?? new URL(location.href);
  return SITES.find(site => site.matches(address.hostname, address))
    ?? (url ? undefined : SITES.find(site => site.marks && document.querySelector(site.marks))) ?? null;
}

const SKIPPED_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'svg']);
const signature = (element: Element) => `${element.tagName}.${element.classList[0] ?? ''}`;

/** The largest run of same-shaped siblings on the page, measured by the text they hold; ties go to the deeper run. */
function findRepeatedRows(): { parent: Element; signature: string } | null {
  let best: { parent: Element; signature: string } | null = null;
  let bestLength = 0;
  for (const parent of document.body.querySelectorAll('*')) {
    const lengths = new Map<string, { count: number; length: number }>();
    for (const child of parent.children) {
      if (SKIPPED_TAGS.has(child.tagName)) continue;
      const length = child.textContent?.trim().length ?? 0;
      if (!length) continue;
      const group = lengths.get(signature(child)) ?? { count: 0, length: 0 };
      lengths.set(signature(child), { count: group.count + 1, length: group.length + length });
    }
    for (const [key, group] of lengths) {
      if (group.count >= 3 && group.length >= bestLength) {
        best = { parent, signature: key };
        bestLength = group.length;
      }
    }
  }
  return best;
}

/** Fallback for sites without an entry in SITES: treats the page's main repeated list as the messages, roles unknown. */
export function guessChatSite(): ChatSite | null {
  const list = findRepeatedRows();
  if (!list) return null;
  return {
    name: 'generic',
    assistantName: 'Assistant',
    matches: () => true,
    rows: () => [...list.parent.children].filter(child => signature(child) === list.signature),
    read: row => {
      const parts = textParts(row);
      return parts.length ? { parts, timestamp: time(row) } : null;
    },
  };
}

function messageKey(row: Element, message: Omit<ChatMessage, 'key'>) {
  if (message.index !== undefined) return `i:${message.index}`;
  // ChatGPT's newer rows list the ids of all a reply is made of: the first names it.
  const id = row.getAttribute('data-message-id') ?? row.getAttribute('data-chatgpt-search-message-ids')?.split(' ')[0];
  return id ? `id:${id}` : `${message.role ?? ''}:${JSON.stringify(message.parts)}`;
}

/** These rows' messages, each with its row: the rows that hold one. */
function readRows(site: ChatSite, rows: Element[]) {
  return rows.flatMap(row => {
    const message = site.read(row);
    return message ? [{ row, message: { key: messageKey(row, message), ...message } }] : [];
  });
}

/** The messages currently rendered in the DOM, each with its row: the page's, or one of its chats'. */
const readVisibleRows = (site: ChatSite, within: ParentNode) => readRows(site, site.rows(within));

export function orderMessages(messages: Iterable<ChatMessage>) {
  const list = [...messages];
  // Virtualized lists (claude.ai) keep tail rows mounted while scrolled to the top, so sort by index when known.
  return list.every(message => message.index !== undefined) ? list.sort((a, b) => a.index! - b.index!) : list;
}

function scrollParent(element: Element | null): HTMLElement {
  for (let node = element?.parentElement; node; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node);
    if ((overflowY === 'auto' || overflowY === 'scroll') && node.scrollHeight > node.clientHeight) return node;
  }
  return document.scrollingElement as HTMLElement;
}

const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/** Waits for the page to get there: a menu is drawn a moment after the press that opens it. */
async function seen<T>(look: () => T | null | false, ms = 400): Promise<T | null> {
  for (const end = Date.now() + ms; ; await pause(20)) {
    const found = look();
    if (found || Date.now() > end) return found || null;
  }
}

/** Where in the window a scroller shows what it holds. */
function view(scroller: Element) {
  const frame = scroller === document.scrollingElement ? null : scroller.getBoundingClientRect();
  return { top: Math.max(0, frame?.top ?? 0), bottom: Math.min(innerHeight, frame?.bottom ?? innerHeight) };
}

/** Whether all of an element shows in its scroller: the focus a closed menu gives back to its button then moves nothing. */
function shows(element: Element, scroller: Element) {
  const box = element.getBoundingClientRect();
  const { top, bottom } = view(scroller);
  return box.height > 0 && box.top >= top && box.bottom <= bottom;
}

const expanded = (button: Element) => button.getAttribute('aria-expanded') === 'true';
const words = (element: Element) => element.textContent?.replace(/\s+/g, ' ').trim() ?? '';

/**
 * The time a row's menu tells. The menu is opened the way Radix's are (ChatGPT's: as the pointer goes down on
 * the button, not on a click), read where it is drawn (at the end of the page, named by the button or naming
 * it) and closed again with Escape. None of its items is pressed.
 */
async function timeInMenu(button: HTMLElement): Promise<string | undefined> {
  button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, pointerType: 'mouse' }));
  if (!await seen(() => expanded(button))) return undefined;
  const menu = await seen(() => document.getElementById(button.getAttribute('aria-controls') ?? '')
    ?? (button.id ? document.querySelector(`[role="menu"][aria-labelledby="${CSS.escape(button.id)}"]`) : null));
  // In a <time>; else the words of the one row that tells an hour: the widest element that does and holds no item of the menu.
  const row = [...(menu?.querySelectorAll('*') ?? [])].find(element => /\d{1,2}:\d\d/.test(words(element)) && words(element).length <= 40
    && !element.querySelector('[role^="menuitem"]'));
  const told = menu?.querySelector('time[datetime]')?.getAttribute('datetime') ?? (row && words(row));
  (menu ?? button).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
  await seen(() => !expanded(button));
  return stamp(told);
}

/** Opens collapsed steps in view (a step list can reveal nested toggles, hence the rounds) and records what it opened. */
async function expandSteps(site: ChatSite, within: ParentNode, opened: HTMLElement[]) {
  if (!site.toggles) return;
  for (let round = 0; round < 3; round++) {
    const toggles = [...within.querySelectorAll<HTMLElement>(site.toggles)];
    if (!toggles.length) return;
    for (const toggle of toggles) toggle.click();
    opened.push(...toggles);
    await pause(150);
  }
}

/** Text on one line, cut after a word to about `length` characters, an ellipsis saying it goes on. */
export function shortened(text: string, length = 40) {
  const line = text.replace(/\s+/g, ' ').trim();
  if (line.length <= length) return line;
  const cut = line.slice(0, length);
  const space = cut.lastIndexOf(' ');
  return `${(space > length / 2 ? cut.slice(0, space) : cut).replace(/[\s,.;:!?—–-]+$/, '')}…`;
}

/** A message known by its first words: those of its text as the HTML file has it, a space after each block; else its first step's name. */
function firstWords(message: Omit<ChatMessage, 'key'>) {
  const text = message.parts.find((part): part is TextPart => part.type === 'text');
  if (!text) return shortened((message.parts[0] as StepPart).label);
  // Parsed in a document of its own, which loads nothing.
  const body = new DOMParser().parseFromString(text.html, 'text/html').body;
  body.querySelectorAll('p, div, li, br, pre, blockquote, details, summary, tr, td, th, h1, h2, h3, h4, h5, h6').forEach(block => block.after(' '));
  return shortened(body.textContent ?? '');
}

/** The message a chat is saved from, as the question and the files name it: `message 14, “How do I…”`. */
export function startName({ index, words, thread }: ChatFrom) {
  const name = [index !== undefined && `message ${index + 1}`, words && `“${words}”`].filter(Boolean).join(', ') || 'a message';
  return thread ? `${name} in the sub-thread “${thread}”` : name;
}

/** A message to save a chat from (Save chat → here), as it was when chosen. */
export interface ChatStart {
  pane: ChatPane;
  row: Element;
  key: string;
  /** Where its chat was scrolled to: a list that takes the row out of the page meanwhile draws it again there. */
  scrollTop: number;
  from: ChatFrom;
}

/**
 * Where Save chat could start other than at the top: the message holding the start of the page's text selection,
 * when that is in the chat (a sub-thread's included); else the main chat's first message whose top shows in its
 * view, the one scrolled to. None where that is the chat's first message: nothing selected, the chat at its top.
 */
export function chatStart(site: ChatSite): ChatStart | null {
  const panes = site.panes?.() ?? [];
  const [main, ...nested] = panes.length ? panes : [{ root: document }];
  const scrollerOf = (pane: ChatPane) => scrollParent(site.rows(pane.root)[0] ?? null);
  const started = (pane: ChatPane, { row, message }: ReturnType<typeof readRows>[number]): ChatStart | null =>
    pane === main && message.index === 0 ? null : {
      pane, row, key: message.key, scrollTop: scrollerOf(pane).scrollTop,
      from: { ...(message.index !== undefined ? { index: message.index } : {}), words: firstWords(message), ...(pane.title ? { thread: pane.title } : {}) },
    };

  const selection = getSelection();
  const selected = selection?.rangeCount && !selection.isCollapsed ? selection.getRangeAt(0).startContainer : null;
  for (const pane of selected ? [main, ...nested] : []) {
    // The innermost row holding it, where rows hold rows.
    const held = readRows(site, site.rows(pane.root).filter(row => row.contains(selected))).pop();
    if (held) return started(pane, held);
  }
  const scroller = scrollerOf(main);
  if (scroller.scrollTop < 1) return null;
  const { top, bottom } = view(scroller);
  const shown = readRows(site, site.rows(main.root).filter(row => {
    const box = row.getBoundingClientRect();
    return box.height > 0 && box.bottom > top && box.top < bottom;
  })).map(entry => ({ entry, top: entry.row.getBoundingClientRect().top }));
  // The first whose top shows; where none does (one message fills the view), that one.
  const first = shown.filter(row => row.top >= top - 1).sort((a, b) => a.top - b.top)[0] ?? shown[0];
  return first ? started(main, first.entry) : null;
}

/**
 * Chat UIs lazy-load older turns and unmount off-screen ones, so a single DOM read misses most of a long chat.
 * Scroll to the top until nothing more loads, then walk down collecting every rendered row. From a message
 * (`start`), nothing older is loaded: it is scrolled to the top of the view and the walk goes down from there.
 */
async function capturePane(site: ChatSite, within: ParentNode, onProgress: (count: number) => void, start?: ChatStart, onRow?: RowReader): Promise<ChatMessage[]> {
  const collected = new Map<string, ChatMessage>();
  const opened: HTMLElement[] = [];
  const scroller = scrollParent(site.rows(within)[0] ?? null);
  const original = scroller.scrollTop;
  // The messages before the start are left out: by their number where the site gives one, else those before its
  // row in the page while that row is there (older turns the site loads meanwhile included), else as the page
  // had them above it when it was first read there (`above`).
  let startRow: Element | undefined;
  let above = new Set<string>();
  const before = (row: Element, message: ChatMessage) => startRow?.isConnected
    ? !!(startRow.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_PRECEDING)
    : above.has(message.key) && message.key !== start?.key;
  const leftOut = (row: Element, message: ChatMessage) => !!start && (start.from.index !== undefined && message.index !== undefined
    ? message.index < start.from.index : before(row, message));
  // A time said only in a row's menu is asked for once a message, when its button shows; after three menus in a
  // row that tell none (or never open), the page's menus are left alone.
  const menuTimes = new Map<string, string | undefined>();
  let untold = 0;
  const menuTime = async (row: Element, key: string) => {
    const button = menuTimes.has(key) || untold >= 3 ? null : site.timeMenu?.(row);
    if (button && shows(button, scroller)) {
      const time = await timeInMenu(button);
      untold = time ? 0 : untold + 1;
      menuTimes.set(key, time);
    }
    return menuTimes.get(key);
  };
  const collect = async () => {
    await expandSteps(site, within, opened);
    for (const { row, message } of readVisibleRows(site, within)) {
      if (leftOut(row, message)) continue;
      onRow?.(message.key, row);
      collected.set(message.key, { ...message, timestamp: message.timestamp ?? await menuTime(row, message.key) });
    }
    onProgress(collected.size);
  };

  if (start) {
    // The row chosen, else (a list that draws its rows anew) the one with its key; one taken out of the page is
    // drawn again where the chat was when it was chosen.
    const findStart = () => start.row.isConnected ? start.row : readVisibleRows(site, within).find(({ message }) => message.key === start.key)?.row;
    if (!findStart()) {
      scroller.scrollTop = start.scrollTop;
      await pause(600);
    }
    const row = findStart();
    if (!row) {
      scroller.scrollTop = original;
      throw new Error('the message to start from is no longer in the page');
    }
    scroller.scrollTop += row.getBoundingClientRect().top - view(scroller).top;
    await pause(250);
    startRow = findStart();
    const rows = readVisibleRows(site, within);
    above = new Set(rows.slice(0, Math.max(0, rows.findIndex(entry => entry.row === startRow))).map(({ message }) => message.key));
  }
  for (let previousHeight = -1; !start && scroller.scrollHeight !== previousHeight;) {
    previousHeight = scroller.scrollHeight;
    scroller.scrollTop = 0;
    await pause(600);
  }
  await collect();
  while (scroller.scrollTop + scroller.clientHeight < scroller.scrollHeight - 2) {
    scroller.scrollTop += scroller.clientHeight * 0.8;
    await pause(250);
    await collect();
  }
  // Put back what we opened, innermost first; rows that were unmounted meanwhile are already gone.
  for (const toggle of opened.reverse()) {
    if (toggle.isConnected && toggle.getAttribute('aria-expanded') === 'true') toggle.click();
  }
  scroller.scrollTop = original;
  return orderMessages(collected.values());
}

/** Given each message's row of the page as the chat is read, while it is in the page (Save styled chat copies it then). */
export type RowReader = (key: string, row: Element) => void;

/**
 * The page's chat, and after it each sub-thread the page shows beside it: one at a time, each scrolled through on
 * its own. From a message on (`start`, chatStart): the chat or sub-thread holding it alone, from there.
 */
export async function captureChat(site: ChatSite, onProgress: (count: number) => void = () => {}, start?: ChatStart, onRow?: RowReader): Promise<ChatTranscript> {
  const [main, ...nested] = start ? [start.pane] : site.panes?.() ?? [];
  const messages = await capturePane(site, main?.root ?? document, onProgress, start, onRow);
  const threads: ChatThread[] = [];
  let before = messages.length;
  for (const pane of nested) {
    const thread = { title: pane.title ?? '', messages: await capturePane(site, pane.root, count => onProgress(before + count), undefined, onRow) };
    before += thread.messages.length;
    if (thread.messages.length) threads.push(thread);
  }
  return {
    site: site.name,
    assistant: site.assistantName,
    title: document.title,
    url: location.href,
    capturedAt: new Date().toISOString(),
    ...(start ? { from: start.from } : {}),
    messages,
    ...(threads.length ? { threads } : {}),
  };
}

function heading(transcript: ChatTranscript, message: ChatMessage) {
  const author = message.role && (message.role === 'user' ? 'You' : transcript.assistant);
  return [author, message.timestamp].filter(Boolean).join(' · ');
}

const stepTitle = (step: StepPart) => `${step.type === 'thinking' ? '💭' : '🔧'} ${step.label}${step.meta ? ` — ${step.meta}` : ''}`;

/** What a step holds, as HTML: both exports fold it away under its title (in the Markdown file too, see `fold`). */
function stepBody(step: StepPart) {
  const code = (name: string, value?: Code) => value
    ? `<p><strong>${name}</strong></p>\n<pre><code${value.language ? ` class="language-${escapeHtml(value.language)}"` : ''}>${escapeHtml(value.text)}</code></pre>` : '';
  return [code('Request', step.request), code('Response', step.response), step.html].filter(Boolean).join('\n');
}

// How an export says a chat is nested in the one above it: under a heading of its own, its messages a level deeper.
const threadTitle = (thread: ChatThread) => `↳ Thread: ${thread.title}`;
const THREAD_NOTE = 'A sub-thread of the chat above.';
/** The line under a file's title for a chat saved from one of its messages on (Save chat → here). */
const savedFrom = (from: ChatFrom) =>
  `Saved from ${startName(from)}: the messages before it${from.thread ? ' and the chat it is a sub-thread of' : ''} are left out.`;

/**
 * Pictures kept in the file are long: each goes to the end, named where it stood, so the text stays readable. Code is
 * left as it is. A picture still to be fetched into the file (a marker of saveResources.ts, Save chat's largest) goes too.
 */
function picturesLast(markdown: string) {
  const pictures: string[] = [];
  let fenced = '';
  const lines = markdown.split('\n').map(line => {
    const fence = /^\s*(`{3,})/.exec(line)?.[1] ?? '';
    if (fenced ? fence.length >= fenced.length && !line.replace(/[\s`]/g, '') : fence) fenced = fenced ? '' : fence;
    return fenced || fence ? line : line.replace(/(!\[(?:[^\]\\]|\\.)*\])\((data:image\/[^)\s]+|sfres[0-9a-z]+_\d+_)\)/g,
      (_picture, label: string, data: string) => `${label}[picture-${pictures.includes(data) ? pictures.indexOf(data) + 1 : pictures.push(data)}]`);
  });
  return [...lines, ...(pictures.length ? ['', ...pictures.map((data, at) => `[picture-${at + 1}]: ${data}`)] : [])].join('\n');
}

export function transcriptToMarkdown(transcript: ChatTranscript) {
  const properties = frontmatter({
    title: transcript.title, source: transcript.url, site: transcript.site, created: propertyDate(transcript.capturedAt), type: 'chat',
  });
  const header = `${properties}# ${transcript.title}\n\n<${transcript.url}>\n\nCaptured ${transcript.capturedAt}${transcript.from ? `\n\n${escapeText(savedFrom(transcript.from))}` : ''}`;
  const sections = (messages: ChatMessage[], level: string) => messages.map(message => {
    const title = heading(transcript, message);
    const parts = message.parts.map(part => part.type === 'text' ? part.markdown : fold(stepTitle(part), stepBody(part), part.type));
    return [...(title ? [`${level} ${escapeText(title)}`] : []), ...parts].join('\n\n');
  });
  const threads = (transcript.threads ?? []).flatMap(thread =>
    [`## ${escapeText(threadTitle(thread))}\n\n${THREAD_NOTE}`, ...sections(thread.messages, '###')]);
  return picturesLast([header, ...sections(transcript.messages, '##'), ...threads].join('\n\n---\n\n')) + '\n';
}

const stepToHtml = (step: StepPart) => `<details class="${step.type}">\n<summary>${escapeHtml(stepTitle(step))}</summary>\n${stepBody(step)}\n</details>`;

// Opened as a local file: no script runs in it, and it asks the network for nothing but the pictures the chat
// showed from other sites (its own are in the file, as data:), a video when played, and the players kept playable.
const CHAT_POLICY = "default-src 'none'; img-src data: http: https:; media-src data: http: https:; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'";
const CHAT_STYLE = `:root{color-scheme:light dark;--line:#8884;--soft:#8882}
body{max-width:46rem;margin:2rem auto;padding:0 1rem;font:16px/1.6 system-ui,sans-serif;overflow-wrap:break-word}
header{border-bottom:1px solid var(--line);margin-bottom:1.5rem}header p{font-size:.85em;opacity:.7}
section{margin:1.25rem 0;padding:.25rem 1rem;border-radius:.75rem}section.user{background:var(--soft)}
h2,.thread>section>h3:first-child{font-size:.8rem;letter-spacing:.04em;text-transform:uppercase;opacity:.65;margin:.75rem 0 .25rem}
section.thread{margin-top:2.5rem;padding:0 0 0 1rem;border-left:3px solid var(--line);border-radius:0}section.thread>p{font-size:.85em;opacity:.7}
div{margin:1em 0}.typed{white-space:pre-wrap}img{max-width:100%;height:auto}
pre{background:var(--soft);padding:.75rem;border-radius:.5rem;overflow-x:auto}code{font:.9em ui-monospace,Menlo,Consolas,monospace}
table{border-collapse:collapse;display:block;overflow-x:auto}th,td{border:1px solid var(--line);padding:.3rem .6rem;text-align:left}
blockquote{margin:0;padding-left:1rem;border-left:3px solid var(--line)}
details{margin:.5rem 0;padding:.4rem .75rem;border:1px solid var(--line);border-radius:.5rem;font-size:.9em}summary{cursor:pointer}`;

/** The chat as one readable HTML file: no script, nothing of the site's own markup or styles. `players`: the origins of those it keeps playable. */
export function transcriptToHtml(transcript: ChatTranscript, players: Iterable<string> = []) {
  const sections = (list: ChatMessage[], who: 'h2' | 'h3') => list.map(message => {
    const title = heading(transcript, message);
    const parts = message.parts.map(part => part.type === 'text' ? part.html : stepToHtml(part));
    return `<section class="${message.role ?? 'message'}">\n${title ? `<${who}>${escapeHtml(title)}</${who}>\n` : ''}${parts.join('\n')}\n</section>`;
  });
  // A sub-thread after the chat it belongs to, set in from it: its messages inside its own section, a heading deeper.
  const threads = (transcript.threads ?? []).map(thread => `<section class="thread">\n<h2>${escapeHtml(threadTitle(thread))}</h2>\n<p>${THREAD_NOTE}</p>\n${
    sections(thread.messages, 'h3').join('\n')}\n</section>`);
  const messages = [...sections(transcript.messages, 'h2'), ...threads];
  return `<!DOCTYPE html>
<html lang="${escapeHtml(document.documentElement.lang || 'en')}">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${withPlayers(CHAT_POLICY, players)}">
<meta name="referrer" content="no-referrer">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(transcript.title)}</title>
<style>${CHAT_STYLE}</style>
</head>
<body>
<header>
<h1>${escapeHtml(transcript.title)}</h1>
<p><a href="${escapeHtml(transcript.url)}">${escapeHtml(transcript.url)}</a> · captured ${escapeHtml(transcript.capturedAt)}</p>
${transcript.from ? `<p>${escapeHtml(savedFrom(transcript.from))}</p>\n` : ''}</header>
${messages.join('\n')}
</body>
</html>
`;
}
