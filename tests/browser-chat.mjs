// Chat capture (src/lib/chat) in a real browser, on made-up pages shaped like the sites':
// Google's AI Mode (its turns, the prompt without "You said:", none of the page's buttons or
// feedback form, the sources listed) and a ChatGPT-shaped chat for what the Markdown and HTML
// exports must get right (a prompt's line breaks, literal * and <, formulas, code in a list), and
// a self-hosted chat made like ChatGPT's newer pages: known by its markup, its turns in the page
// only while they are near the viewport; and a claude.ai project's page: its chat, then the thread
// open beside it as a chat nested in it, with their pictures, folds, links, outputs and icons; and a chat
// that loads its older turns at its top, saved from one of its messages on (Save chat → here).
// First the library alone, bundled into the page (no build needed); then Save chat in the extension (after
// `npm run build:test`): where it starts, asked in the status line.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';
import { activate } from './activate.mjs';
import { chromium, launchWithExtension } from '../packages/browser-guard/testing/extensionBrowser.mjs';

// The library, and what Save chat reads it with to keep its media (saveMedia.ts): withMedia and the files it fetches.
const bundle = (await build({ stdin: { contents: "export * from './src/lib/chat/extract.ts'; export { withMedia } from './src/lib/chat/markdown.ts'; export { Resources } from './src/lib/saveResources.ts';", resolveDir: '.', loader: 'ts' },
  bundle: true, write: false, format: 'iife', globalName: 'chat' })).outputFiles[0].text;

const tooltip = label => `<div aria-hidden="false"><div aria-hidden="true"><div>${label}</div></div></div>`;
const chip = (name, href) => `<span aria-hidden="true"></span><a aria-label="${name}" href="${href}"></a><button aria-label="${name} (+2) - Related results"><img src="https://example.org/favicon.ico"><span>${name}</span><span>+2</span></button>`;
const source = (title, href) => `<li><div data-src-id="0.1"><a aria-label="${title}" href="${href}"></a><div aria-hidden="true"><img src="https://example.org/favicon.ico"></div><span>Example</span><span>${title}</span></div></li>`;
const turn = (prompt, reply, sources, day) => `<div data-scope-id="turn"><div style="display: contents"><div style="display: contents">
  <h2>You said: ${prompt}</h2>
  <div><button aria-label="Copy ${prompt}"><span>icon</span></button>${tooltip('Copied')}${tooltip('Copy')}${tooltip('Edit')}
    <span>${prompt}</span><div role="button" aria-label="Query Preview" style="display: none;">preview</div><div><div>${day}</div></div></div>
  </div>
  <div data-subtree="aimc"><h3 data-ignore-copy="">AI Mode reply for ${prompt}</h3>
    <div data-container-id="main-col">${reply}
      <div data-ignore-copy=""><div role="status"><span>Copied to clipboard</span></div><button aria-label="Copy text">Copy</button></div>
      <button aria-label="Good response">up</button>${tooltip('Good response')}
      <div role="button" aria-label="More options for response">${tooltip('More')}</div>
      <div role="list"><div role="listitem"><button><span>About this response</span></button></div></div>
      <div style="display: none;"><div role="region" aria-label="Feedback"><h1></h1><textarea>Share some details...</textarea><div>A copy of this chat will be included.</div></div></div>
    </div>
    <div data-ignore-copy="" data-container-id="rhs-col"><ul>${sources}</ul><div role="button">Show all</div>
      <div role="dialog" style="display:none;"><ul>${sources}</ul></div></div>
  </div></div></div>`;
const GOOGLE = `<!DOCTYPE html><meta charset="utf-8"><title>first question - Google Search</title><body>
${turn('first question: with a colon', `
  <div><u><span role="button"><span data-key="aimhl" style="display:none;">hidden</span><span data-subtree="aimfl">An Artist</span></span></u>'s song is
    <strong><mark>a <strong>direct sample</strong></mark></strong> of another, says <a href="https://example.org/who">WhoSampled</a> (<a href="/search?q=more">more</a>).<span aria-hidden="true"></span><button aria-label="Related results">chip</button></div>
  <ul><li></li><li><span><strong>The sample:</strong> the opening and the chorus.${chip('DJBooth', 'https://example.org/djbooth')}</span></li></ul>`,
  source('The song | A Wiki', 'https://example.org/wiki') + source('The song & its sample', 'https://example.org/sample'), 'November 14, 2026')}
${turn('and the other two', `
  <div>Neither is sampled.</div><div role="heading" aria-level="4">"The First"</div><ul><li><span>Original.</span></li></ul>`,
  source('The song | A Wiki', 'https://example.org/wiki'), 'November 15, 2026')}
</body>`;

// A diagram as ChatGPT draws one: an SVG written into its address (only a viewBox, so no size of its own), in a box
// with its caption. Its script and handler never run: it is only ever shown as an <img> (and saved as a raster).
const DIAGRAM_SVG = '<svg viewBox="0 0 340 295" width="100%" xmlns="http://www.w3.org/2000/svg" onload="top.svgRan = 1" fill="currentColor">'
  + '<script>top.svgRan = 2</script><rect x="77" y="5" width="186" height="58" rx="7" fill="#718cae"/><text x="170" y="23">M1 Pro</text></svg>';
const DIAGRAM = `<div data-d-component="box" data-d-direction="col"><img alt="" data-d-component="svg" decoding="async"
  src="data:image/svg+xml;charset=utf-8,${encodeURIComponent(DIAGRAM_SVG)}" style="aspect-ratio: auto 340 / 295; width: 100%;">
  <span data-d-component="caption">Conceptual architecture.</span></div>`;
const CHATGPT = `<!DOCTYPE html><meta charset="utf-8"><title>A chat</title><body>
<div data-message-author-role="user"><div class="whitespace-pre-wrap" style="white-space: pre-wrap">first line
second line with *stars* and a_b

after a blank line</div></div>
<div data-message-author-role="assistant"><div class="markdown">
  <p>It is 2 * 3 * 4, in snake_case, _not_ italics, inside a &lt;div&gt; and a \`tick.</p>
  <p>Inline <span class="katex"><span class="katex-mathml"><math><semantics><mrow><mi>x</mi></mrow><annotation encoding="application/x-tex">x^2</annotation></semantics></math></span><span class="katex-html" aria-hidden="true">x2</span></span> and alone:</p>
  <span class="katex-display"><span class="katex"><span class="katex-mathml"><math><semantics><mrow></mrow><annotation encoding="application/x-tex">\\int_0^1 x\\,dx</annotation></semantics></math></span><span class="katex-html" aria-hidden="true">∫x dx</span></span></span>
  <ol><li><p>Run this:</p><pre><code class="language-sh">npm test
npm run build</code></pre></li><li>Then <code>a\`b</code>.</li></ol>
  <ul><li><input type="checkbox" checked disabled> done</li><li><input type="checkbox" disabled> to do</li></ul>
  <p><a href="javascript:alert(1)">a trap</a> and <a href="/docs">the docs</a> <img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" onerror="window.pwned = 1" alt="pic"> <img src="data:image/svg+xml;base64,PHN2Zy8+" alt="drawn"> <img src="data:text/html;base64,PGI+" alt="not one"></p>
  ${DIAGRAM}
  <details><summary>Thought for 12s \ue03c</summary><p>Folded <b>reasoning</b>.</p></details>
  <p><span role="img" aria-label="Verified">\ue03c</span>checked <svg role="img" aria-label="Pinned"><path d="M0 0"></path></svg>here <span role="img" aria-label="smile">🙂</span></p>
</div></div>
</body>`;

// A chat at an address of its own, made like ChatGPT's newer pages (the owner's site, 4.79.0): a time above each
// turn, who speaks in a heading for screen readers and at the end of each message's key, the prompt as typed, the
// reply as rendered Markdown with its text in <span>s, and the page's buttons under each. The last of a reply's
// buttons ("More actions", ⋯) opens a menu, and only there does the page say when the reply was written.
const button = label => `<button type="button" aria-label="${label}"><svg><path d="M0 0"></path></svg></button>`;
const menuButton = (label, id) => `<button type="button" aria-label="${label}" id="radix-${id}" aria-haspopup="menu" aria-expanded="false" data-state="closed"><span><svg aria-hidden="true"><path d="M0 0"></path></svg></span></button>`;
const ownTurn = ({ id, at, prompt, reply }, index) => `<div data-turn-key="${id}"><div data-content-search-turn-key="turn-${index}">
  <div role="separator" aria-label="${at}" data-markdown-copy="exclude"><time datetime="${at}"><span>${at.slice(0, 10)}</span></time></div>
  <div><div data-talvt-turn-state="complete">
    <div><h4 class="sr-only" data-conversation-role="user"><span>You said:</span><span aria-hidden="true">You</span></h4>
      <div data-chatgpt-search-unit-key="turn-${index}:0:user" data-chatgpt-search-message-ids="${id}"><div data-content-search-unit-key="turn-${index}:0:user">
        <div data-user-message-bubble="true"><div class="whitespace-pre-wrap" dir="auto" style="white-space: pre-wrap">${prompt}</div></div>
        <div>${button('Copy message')}${button('Edit message')}</div></div></div></div>
    <div><span hidden data-chatgpt-agent-turn-start=""></span>
      <div data-content-search-unit-key="turn-${index}:1:assistant" data-chatgpt-search-unit-key="turn-${index}:1:assistant" data-chatgpt-search-message-ids="reply-${id} more-${id}">
        <h4 class="sr-only" data-conversation-role="assistant" tabindex="-1"><span>ChatGPT said:</span><span aria-hidden="true">ChatGPT</span></h4>
        <div data-response-body="reply-${id}"><div data-chatgpt-selection-message-id="reply-${id}"><div dir="auto" data-markdown-text-style="assistant-message">${reply}</div></div></div></div></div>
    <div>${button('Copy')}${button('Read aloud')}${menuButton('Switch model', `model-${id}`)}${menuButton('More actions', id)}</div>
  </div></div></div></div>`;
const more = '<p dir="auto"><span>More of it.</span></p>';
const OWN_TURNS = [
  { id: 'a', at: '2025-06-03T20:50:19.931Z', prompt: 'Tomatoes, 2 * 3 rows\nBeans along the fence\n\nWhat goes where?', reply:
    '<p dir="auto"><span>Here is a plan for the bed.</span></p><hr><h3 dir="auto"><span>🌱 </span><strong><span>Main ideas</span></strong></h3>'
    + '<h4 dir="auto"><strong><span>1. Light &amp; water</span></strong></h4><ul dir="auto"><li><strong><span>South side</span></strong><span>:</span>'
    + '<ul dir="auto"><li><span>Six hours of sun.</span></li><li><strong><span>Mulch</span></strong><span> keeps it damp.</span></li></ul></li></ul>'
    + `<p dir="auto"><span>Want </span><strong><span>more</span></strong><span>?</span></p><div>${menuButton('Table options', 'table')}</div>` },
  // The same prompt typed twice, answered the same: two turns all the same.
  { id: 'b', at: '2025-06-03T20:52:00.000Z', prompt: 'continue', reply: more },
  { id: 'c', at: '2025-06-03T20:53:00.000Z', prompt: 'continue', reply: more },
  { id: 'd', at: '2025-06-04T09:00:00.000Z', prompt: 'and in winter?', reply: '<p dir="auto"><span>Cover it.</span></p>' },
  // A time is the page's text: whatever it holds, it stays on its heading's line and is no markup there.
  { id: 'e', at: '2025-06-04T09:05Z\n\n## <a href=//x.example>click</a>', prompt: 'thanks', reply: '<p dir="auto"><span>Any time.</span></p>' },
];
// What each reply's menu says of its time: in a <time>, in words, in an item of the menu, not at all.
const OWN_MENUS = {
  'radix-a': '<div><time datetime="2025-06-03T20:50:41.000Z">Jun 3, 2025 at 4:50 PM</time></div>',
  'radix-b': '<div><span>Jun 3, 2025</span>\n at 4:52 PM</div>',
  'radix-c': '<div role="menuitem" aria-disabled="true"><span>Sent</span> <span>4:53 PM</span></div>',
  'radix-e': '<div>Jun 4, 2025 at 5:06 AM</div>',
};
// The page's menus, made like Radix's: opened as the pointer goes down on the button (a click does nothing), drawn
// at the end of the page a moment later, closed by Escape, the focus then back on the button. Without `told`,
// menus that never open.
function menus(told) {
  const log = window.menus = { asked: [], pressed: [], scrolled: new Set() };
  document.querySelector('main').addEventListener('scroll', event => log.scrolled.add(event.target.scrollTop));
  const close = () => {
    const menu = document.querySelector('[role="menu"]');
    const button = menu && document.getElementById(menu.getAttribute('aria-labelledby'));
    menu?.parentElement.remove();
    button?.setAttribute('aria-expanded', 'false');
    button?.removeAttribute('aria-controls');
    button?.focus();
  };
  document.addEventListener('pointerdown', event => {
    const button = event.button === 0 && event.target.closest('button[aria-haspopup="menu"]');
    if (!button) return;
    log.asked.push(button.id);
    if (!told) return;
    close();
    button.setAttribute('aria-expanded', 'true');
    button.setAttribute('aria-controls', `menu-${button.id}`);
    setTimeout(() => document.body.insertAdjacentHTML('beforeend', `<div data-radix-popper-content-wrapper="" style="position: fixed; top: 0; left: 0">`
      + `<div role="menu" id="menu-${button.id}" aria-labelledby="${button.id}" tabindex="-1"><div role="group">${told[button.id] ?? ''}`
      + '<div role="menuitem">Branch</div><div role="menuitem">Delete</div></div></div></div>'), 40);
  });
  document.addEventListener('keydown', event => { if (event.key === 'Escape') close(); }, true);
  document.addEventListener('click', event => { if (event.target.closest('button[aria-haspopup="menu"], [role="menuitem"]')) log.pressed.push(event.target.textContent); });
}
// Only the turns near the viewport are in the page, pushed down by a margin for those above them.
function virtualize(turns, height) {
  const list = document.getElementById('turns');
  const scroller = list.closest('main');
  list.style.height = `${turns.length * height}px`;
  const show = () => {
    const first = Math.floor(scroller.scrollTop / height);
    const last = Math.floor((scroller.scrollTop + scroller.clientHeight) / height);
    list.innerHTML = `<div style="margin-top: ${first * height}px">${turns.slice(first, last + 1).map(turn =>
      `<div data-virtualized-turn="" style="contain: size; overflow-y: clip; height: ${height}px">${turn}</div>`).join('')}</div>`;
  };
  scroller.addEventListener('scroll', show);
  show();
}
const own = told => `<!DOCTYPE html><meta charset="utf-8"><title>The garden</title><body style="margin: 0"><main style="height: 100vh; overflow-y: auto">
<div data-thread-user-message-navigation-content="true"><div data-chatgpt-conversation-selection-target="c1" data-rail-chat-transcript="true" data-thread-find-target="conversation">
  <span hidden></span><div><div id="turns" style="position: relative; display: flow-root"></div></div><div aria-hidden="true" style="height: 0"></div></div></div></main>
<script>(${virtualize})(${JSON.stringify(OWN_TURNS.map(ownTurn))}, 700); (${menus})(${JSON.stringify(told)})</script></body>`;

// A claude.ai project's page (the owner's saved page, 4.80.0): its chat in one pane and, in a pane beside it, a
// thread started from it, each a list of rows numbered from 0. A row holds prose and the page's widgets: a line
// for a thread started there, chips, a checklist, a notice, outputs, attached pictures; icons are an icon
// font's glyphs, a status is said only to screen readers, and each row has its buttons and its time.
// A larger picture than the page shows (its srcset's 1600w), and YouTube's picture of a video: each its own PNG.
const LARGE_PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAEElEQVR4nGM4wcUFRwzEcQBxow3B/UQ9SwAAAABJRU5ErkJggg==';
const SMALL_PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEElEQVR4nGPg4joBRAwQCgAVJgNxc2QHNAAAAABJRU5ErkJggg==';
const MEDIA = `<!DOCTYPE html><meta charset="utf-8"><title>Media chat</title><body>
<div data-message-author-role="user"><div class="whitespace-pre-wrap">show me</div></div>
<div data-message-author-role="assistant"><div class="markdown"><p>Here.</p>
  <p><img src="/small.png" srcset="/small.png 400w, /large.png 1600w" sizes="400px" width="40" alt="a bed"></p>
  <iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ" width="560" height="315" title="Clip"></iframe>
  <video src="https://chatgpt.com/clip.mp4" poster="/small.png" width="320" height="180"></video>
</div></div>
</body>`;
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const glyph = '\ue03c';
const icon = label => label ? `<span data-cds="Icon" role="img" aria-label="${label}">${glyph}</span>` : `<span data-cds="Icon" aria-hidden="true">${glyph}</span>`;
const hoverTime = at => `<div data-find-omitted=""><span data-testid="row-hover-time"><time datetime="${at}">4:12 AM</time><span class="sr-only" data-find-omitted="">Tuesday, November 10, 2026</span></span></div>`;
const rowActions = `<div data-cds="MessageActions" role="toolbar" aria-label="Message actions"><button type="button" aria-label="Add reaction" aria-haspopup="dialog" aria-expanded="false" onclick="window.popups = (window.popups || 0) + 1">${icon()}</button><button type="button" aria-label="Copy">${icon()}</button><span role="status" class="sr-only"></span></div>`;
const claudeRow = (index, kind, id, inner) => `<div data-rs-index="${index}" data-index="${index}" data-testid="transcript-row" data-perf-row="${kind}"><div role="article" aria-label="Message ${index + 1}"><div data-epitaxy-entry="${id}" data-entry-key="${id}">${inner}</div></div></div>`;
const prose = html => `<div data-cds="Prose" data-prose-font="sans" class="prose"><div data-alluvium="true">${html}</div></div>`;
const human = (index, id, at, words, { day = '', attached = '' } = {}) => claudeRow(index, 'human', id, `${day && `<div role="separator" data-find-omitted="" aria-label="${day}"><span aria-hidden="true"></span>${day}<span aria-hidden="true"></span></div>`}
  <div data-row-chrome=""><h3 data-find-omitted="" class="sr-only">You said: ${words}</h3><div data-cds="UserMessage">${attached}${prose(`<p dir="ltr">${words}</p>`)}</div>
  <button type="button" class="sr-only" aria-label="Show message actions for You said: ${words}"></button>${hoverTime(at)}</div>`);
const reply = (index, id, at, body, after = '') => claudeRow(index, 'assistant', id, `<div data-row-chrome=""><div data-reply-scope=""><div data-cds="AssistantMessage" data-testid="assistant-message" data-turn-key="${id}">
  <h3 data-find-omitted="" class="sr-only">Claude responded: something</h3><div><div data-transcript-engine-root="" data-item-key="${id}:t1">${body}</div></div>${after}${rowActions}${at ? hoverTime(at) : ''}</div></div></div>`);
const marker = index => `<div data-index="${index}" data-testid="transcript-row" data-last-message="true" data-perf-row="marker"><div data-find-omitted=""><div data-testid="working-row-room"></div></div></div>`;
const threadLine = (root, title, status) => `<div data-find-omitted=""><div data-testid="project-thread-line" data-thread-root="${root}"><svg aria-hidden="true" viewBox="0 0 12 12"><path d="M0 0"></path></svg>
  <span data-cds="TextLink" role="button" tabindex="0">${title}<span class="sr-only">${status}</span></span><span aria-hidden="true"><span data-testid="task-line-check">${icon()}</span></span><span data-find-omitted="" class="sr-only">Thread details and actions available</span></div></div>`;
const sessionChip = (title, status) => `<span data-not-prose=""><span data-cds="TextLink" role="button" tabindex="0" data-testid="session-chip"><span class="epitaxy-link-chip-words"><span data-find-omitted=""><span aria-hidden="true" data-chip-kind-icon="CheckCircle">${icon()}</span></span><span data-find-omitted=""><span>${title}</span><span class="sr-only"> \u2014 ${status}</span></span></span></span></span>`;
const refChip = (href, label, state) => `<span data-not-prose=""><a href="${href}" target="_blank" rel="noreferrer" data-testid="ref-chip-link" data-cds="TextLink"><span class="epitaxy-link-chip-words"><span data-find-omitted=""><span>${icon(state)}</span></span><span class="epitaxy-link-chip-label">${label}</span></span></a></span>`;
const step = (words, status) => `<li><span data-find-omitted="" class="epitaxy-markdown-first-line"><span aria-hidden="true" data-home-status-mark="icon">${icon()}</span><span data-find-omitted="" class="sr-only">${status}</span></span><div><div class="epitaxy-markdown"><div data-alluvium="true"><p dir="ltr">${words}</p></div></div></div></li>`;
// A fold whose words are in the page only once it is opened.
const fold = `<div><button type="button" aria-expanded="false" onclick="const open = this.getAttribute('aria-expanded') !== 'true'; this.setAttribute('aria-expanded', open); this.nextElementSibling.textContent = open ? 'Folded words.' : ''">More</button><p></p></div>`;
// A thinking section, made like the design system's folds: its button on a line of its own, naming what it opens
// (aria-controls) while that is open; the content in the page only then, with code that has a blank line and a
// fence of its own, and a fold inside it.
const thinking = `<div data-cds="Collapsible"><div><button type="button" aria-expanded="false" onclick="think(this)">${icon()}<span>Thought for 4s</span><span class="sr-only">Expand</span></button></div><span class="sr-only">Thinking finished</span><div id="think-1"></div></div>`;
const THOUGHT = `<template id="thought"><p>Check the <strong>hinge</strong> first.</p><pre><code>a\n\n\`\`\`sh\nls\n\`\`\`</code></pre>${fold}</template>`;
function think(button) {
  const open = button.getAttribute('aria-expanded') !== 'true';
  button.setAttribute('aria-expanded', open);
  if (open) button.setAttribute('aria-controls', 'think-1'); else button.removeAttribute('aria-controls');
  document.getElementById('think-1').innerHTML = open ? document.getElementById('thought').innerHTML : '';
}
const outputCard = name => `<div data-testid="root-output-own-cards" data-find-omitted=""><div><button type="button"><div><span>png</span></div><div aria-hidden="true"><img alt="" decoding="async" src="data:image/png;base64,${PNG}"><p><bdi>${name}</bdi></p></div></button><button type="button" aria-label="Download ${name}">${icon()}</button></div></div>`;
const outputLink = (href, title) => `<div data-find-omitted=""><div data-testid="message-outputs" data-find-omitted="" role="group" aria-label="1 output added by Claude"><span data-testid="root-output-inline"><a data-cds="TextLink" data-testid="root-output-attachment" title="${href}" href="${href}" target="_blank" rel="noopener noreferrer">
  <span aria-hidden="true"><img loading="lazy" width="12" height="12" alt="" src="https://www.google.com/s2/favicons?domain=github.com&amp;sz=32"></span><span class="sr-only">${title}</span><span dir="rtl"><bdi dir="ltr">github.com</bdi></span><span hidden="" class="sr-only">(opens in new tab)</span></a></span></div></div>`;
// The attached picture is the site's own, behind its sign-in: drawn on a canvas over the <img> it came from.
const attachedPicture = name => `<div data-cds="MessageAttachments" data-find-omitted=""><div data-cds="MessageAttachmentsImage"><div data-cds="Card"><span aria-hidden="true"></span><div data-cds-card-body=""><div data-cds="CardMedia">
  <span data-cds="CardLink" role="button" tabindex="0"><canvas aria-hidden="true" width="4" height="2" data-cds-tile-picture=""></canvas><img alt="" src="/api/org/files/f1/preview"><span class="sr-only">${name}</span></span></div></div></div></div></div>`;
const PROJECT_ROWS = [
  human(0, 'm1', '2026-11-10T09:12:59.316Z', 'Plan the beds, 2 * 3 rows', { day: 'Tuesday, Nov 10' }),
  reply(1, 'm2', '2026-11-10T09:13:05.746Z', prose('<p dir="ltr">On it.</p>'), threadLine('m1', 'Plan the beds', 'Resolved')),
  human(3, 'm3', '2026-11-13T22:57:09.736Z', 'The gate latch sticks'),
  reply(4, 'm4', '2026-11-13T22:57:20.198Z', prose(`<p dir="ltr">Heads up: ${sessionChip('Plan the beds', 'Resolved')} found that <code>main</code> has it. See ${
    refChip('https://github.com/o/r/pull/21', 'PR #21', 'Merged')}.</p>${fold}`), threadLine('m3', 'Fix the gate latch', 'All 2 steps done')),
  reply(5, 'm5', '', prose('<p dir="ltr">Fixed, see the picture.</p>'), outputCard('before.png')),
  marker(6),
].join('');
const THREAD_ROWS = [
  human(0, 'm3', '2026-11-13T22:57:09.736Z', 'The gate latch sticks', { day: 'Friday, Nov 13', attached: attachedPicture('image.png') }),
  reply(1, 't1', '2026-11-13T22:57:20.198Z', thinking + prose('<p dir="ltr">I\u2019ll look at the latch.</p>')),
  reply(2, 't2', '2026-11-13T22:57:30.442Z', `<div data-find-omitted=""><span aria-hidden="true"></span><span><span>Added <code>o/garden</code> to this thread</span></span><span class="sr-only" role="status" aria-live="polite">Added o/garden to this thread</span></div>`),
  reply(3, 't3', '', `<div data-find-omitted=""><ul role="list">${step('Find the latch', 'done')}${step('Oil it with <code>3-in-1</code>', 'in progress')}</ul></div>`),
  reply(4, 't4', '2026-11-13T23:04:15.838Z', prose(`<p dir="ltr">${refChip('https://github.com/o/r/pull/20', 'PR #20', 'Merged')} is merged.</p><ul dir="ltr"><li><strong>Latch:</strong> oiled.</li></ul>`),
    `<span data-find-omitted="">(edited)</span>${outputLink('https://github.com/o/r/pull/20', 'PR #20: Oil the latch')}`),
  marker(5),
].join('');
const chatList = (label, rows) => `<div data-autoscroll-container="true" data-testid="epitaxy-virtual-transcript"><div role="feed" aria-label="${label}"><p class="sr-only">Use the up and down arrow keys to move between messages.</p>
  <button type="button" class="sr-only">Load earlier messages</button><div data-testid="transcript-rows">${rows}<div aria-hidden="true" data-testid="transcript-spacer" style="height: 1500px"></div></div></div></div>`;
const PROJECT = `<!DOCTYPE html><meta charset="utf-8"><title>garden - Claude Code</title><body style="margin: 0"><main style="display: flex; height: 100vh">
<div data-tile-host="coordinator" style="flex: 3; overflow-y: auto"><div data-chat-column="project">${chatList('Chat messages', PROJECT_ROWS)}</div></div>
<div data-tile-host="thread:m3" style="flex: 2; overflow-y: auto"><div role="region" aria-label="Fix the gate latch" data-pane-root=""><div role="toolbar" aria-label="Fix the gate latch controls">
  <button type="button" aria-label="Toggle side panel" aria-expanded="true">x</button><span role="heading" aria-level="2">Fix the gate latch</span></div>${chatList('Thread messages', THREAD_ROWS)}</div></div>
</main>${THOUGHT}<script>${think}</script></body>`;

// A chat that loads its older turns as it is scrolled to its top, six at a time (as ChatGPT's and claude.ai's do),
// counting how often (`window.loads`): it opens on its last twelve turns, scrolled to its end. Each load takes
// 100 ms, or `window.loadDelay`.
const lazyTurn = n => `<div data-turn-key="t${n}" style="height: 300px">`
  + `<div data-chatgpt-search-unit-key="turn-${n}:0:user" data-chatgpt-search-message-ids="q${n}"><div class="whitespace-pre-wrap" style="white-space: pre-wrap">Question ${n}</div></div>`
  + `<div data-chatgpt-search-unit-key="turn-${n}:1:assistant" data-chatgpt-search-message-ids="a${n}"><div data-markdown-text-style="assistant-message"><p>Answer ${n}: the words of it.</p></div></div></div>`;
function lazyLoad(turns) {
  const main = document.querySelector('main');
  const list = document.getElementById('turns');
  let first = turns.length - 12;
  let loading = false;
  window.loads = 0;
  list.innerHTML = turns.slice(first).join('');
  main.scrollTop = main.scrollHeight;
  main.addEventListener('scroll', () => {
    if (main.scrollTop > 50 || !first || loading) return;
    loading = true;
    setTimeout(() => {
      const height = main.scrollHeight;
      const from = Math.max(0, first - 6);
      list.insertAdjacentHTML('afterbegin', turns.slice(from, first).join(''));
      first = from;
      window.loads++;
      main.scrollTop += main.scrollHeight - height;
      loading = false;
    }, window.loadDelay ?? 100);
  });
}
const LAZY = `<!DOCTYPE html><meta charset="utf-8"><title>A long chat</title><style>[data-markdown-text-style] p { color: rgb(1, 2, 3) }</style><body style="margin: 0"><nav>Other chats</nav><main style="height: 100vh; overflow-y: auto"><div id="turns"></div></main>
<script>(${lazyLoad})(${JSON.stringify(Array.from({ length: 24 }, (_, n) => lazyTurn(n)))})</script></body>`;
const lazyLines = (from, to) => Array.from({ length: to - from }, (_, at) => [`Question ${from + at}`, `Answer ${from + at}: the words of it.`]).flat();

/** Selects the first text of the page holding `words`, as a user dragging over them would. */
function selectWords(words) {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node; (node = walker.nextNode());) {
    const at = node.data.indexOf(words);
    if (at < 0) continue;
    const range = document.createRange();
    range.setStart(node, at);
    range.setEnd(node, at + words.length);
    getSelection().removeAllRanges();
    getSelection().addRange(range);
    return;
  }
  throw new Error(`no "${words}" in the page`);
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_EXECUTABLE });
const page = await browser.newPage();
const pages = { 'https://www.google.com/search?udm=50&q=first': GOOGLE, 'https://chatgpt.com/c/1': CHATGPT, 'https://chatgpt.com/c/media': MEDIA, 'https://chat.example.org/c/1': own(OWN_MENUS), 'https://chat.example.org/c/2': own(null),
  'https://claude.ai/code/project': PROJECT, 'https://chat.example.org/lazy': LAZY, 'https://example.org/': '<!DOCTYPE html><title>Not a chat</title><p>Some text.</p>' };
const asked = [];
const routed = asked; // the same, where a block names its own `asked`
await page.route('**/*', route => {
  const url = route.request().url();
  asked.push(url);
  // YouTube's picture as its site sends it to anyone (here, without the extension's worker, the page fetches it): its largest is missing.
  if (url === 'https://chatgpt.com/small.png' || url === 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg') return route.fulfill({ contentType: 'image/png', body: Buffer.from(SMALL_PNG, 'base64'), headers: { 'Access-Control-Allow-Origin': '*' } });
  if (url === 'https://i.ytimg.com/vi/dQw4w9WgXcQ/maxresdefault.jpg') return route.fulfill({ status: 404, headers: { 'Access-Control-Allow-Origin': '*' } });
  if (url === 'https://chatgpt.com/large.png') return route.fulfill({ contentType: 'image/png', body: Buffer.from(LARGE_PNG, 'base64') });
  if (url === 'https://claude.ai/api/org/files/f1/preview') return route.fulfill({ contentType: 'image/png', body: Buffer.from(PNG, 'base64') });
  return pages[url] ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: pages[url] }) : route.abort();
});
const open = async url => {
  await page.goto(url);
  await page.addScriptTag({ content: bundle });
};
const read = () => page.evaluate(async () => {
  const transcript = await chat.captureChat(chat.findChatSite());
  return { transcript, markdown: chat.transcriptToMarkdown(transcript), html: chat.transcriptToHtml(transcript) };
});
const capture = async url => {
  await open(url);
  return read();
};

try {
  // Which pages are chats: AI Mode, not every Google search.
  await page.goto('https://chatgpt.com/c/1');
  await page.addScriptTag({ content: bundle });
  const sites = await page.evaluate(() => ['https://www.google.com/search?udm=50&q=x', 'https://www.google.co.uk/ai', 'https://www.google.com/search?q=x',
    'https://notgoogle.com/search?udm=50', 'https://claude.ai/chat/1'].map(url => chat.findChatSite(new URL(url))?.name ?? null));
  assert.deepEqual(sites, ['google-ai-mode', 'google-ai-mode', null, null, 'claude']);

  const google = await capture('https://www.google.com/search?udm=50&q=first');
  assert.deepEqual(google.transcript.messages.map(message => message.role), ['user', 'assistant', 'user', 'assistant']);
  assert.equal(google.transcript.assistant, 'AI Mode');
  const [prompt, reply, , second] = google.transcript.messages.map(message => message.parts[0].markdown);
  assert.equal(prompt, 'first question: with a colon', 'the prompt as typed, without "You said:"');
  assert.equal(reply, [
    'An Artist\'s song is **a direct sample** of another, says [WhoSampled](https://example.org/who) ([more](https://www.google.com/search?q=more)).',
    '- **The sample:** the opening and the chorus. [DJBooth](https://example.org/djbooth)',
    '**Sources**',
    '- [The song | A Wiki](https://example.org/wiki)\n- [The song & its sample](https://example.org/sample)',
  ].join('\n\n'), 'the reply: no buttons, tooltips, hidden text or feedback form; the source chip a link; a link of the site\'s own with its full address; each source once');
  assert.equal(second, 'Neither is sampled.\n\n#### "The First"\n\n- Original.\n\n**Sources**\n\n- [The song | A Wiki](https://example.org/wiki)');
  assert.match(google.markdown, /^---\ntitle: "first question - Google Search"\nsource: "https:\/\/www\.google\.com\/search\?udm=50&q=first"\nsite: "[^"]+"\ncreated: "\d{4}-\d{2}-\d{2}"\ntype: "chat"\n---\n\n# first question - Google Search\n\n<https:\/\/www\.google\.com\/search\?udm=50&q=first>/);
  assert.deepEqual(google.transcript.messages.map(message => message.timestamp), ['November 14, 2026', 'November 14, 2026', 'November 15, 2026', 'November 15, 2026'],
    'each turn\'s day, as the page says it beside the prompt: its prompt\'s and its reply\'s');
  assert.match(google.markdown, /## You · November 14, 2026\n\nfirst question: with a colon\n\n---\n\n## AI Mode · November 14, 2026\n\nAn Artist/);
  assert.equal(google.markdown.split('November').length, 5, 'the day is in each message\'s heading and nowhere in its text');
  for (const noise of ['Copied', 'Good response', 'About this response', 'A copy of this chat', 'Show all', 'hidden']) {
    assert.ok(!google.markdown.includes(noise), `"${noise}" is the page's, not the chat's`);
    assert.ok(!google.html.includes(noise), `"${noise}" is the page's, not the chat's (html)`);
  }
  assert.match(google.html, /<section class="user">\n<h2>You · November 14, 2026<\/h2>\n<p>first question: with a colon<\/p>\n<\/section>/);
  assert.match(google.html, /<h4>&quot;The First&quot;<\/h4><ul><li>Original\.<\/li><\/ul>/);
  assert.match(google.html, /<li><a href="https:\/\/example\.org\/sample">The song &amp; its sample<\/a><\/li>/);

  // Save chat's media (saveMedia.ts): each picture at the largest size offered, fetched into the file (not the
  // 400w the page shows); YouTube's player its picture and link, or the player itself; a video file a player of it.
  await open('https://chatgpt.com/c/media');
  await page.waitForFunction(() => [...document.images].every(img => img.complete));
  const saveWith = choices => page.evaluate(async choices => {
    const resources = new chat.Resources();
    const transcript = await chat.withMedia({ resources, choices }, () => chat.captureChat(chat.findChatSite()));
    const assembled = async text => (await resources.assemble(text)).text();
    return { markdown: await assembled(chat.transcriptToMarkdown(transcript)), html: await assembled(chat.transcriptToHtml(transcript, resources.frames)) };
  }, choices);
  const linked = await saveWith({ pictures: 'largest', videos: 'link' });
  assert.ok(routed.includes('https://chatgpt.com/large.png'), 'the largest size is fetched');
  assert.ok(linked.html.includes(`<img src="data:image/png;base64,${LARGE_PNG}" alt="a bed" width="40">`), 'and is in the file, at the size shown');
  assert.match(linked.markdown, /!\[a bed\]\[picture-1\]/);
  assert.ok(linked.markdown.includes(`[picture-1]: data:image/png;base64,${LARGE_PNG}`), 'the Markdown keeps it at the end, as its other pictures');
  assert.ok(linked.html.includes(`<a href="https://www.youtube.com/watch?v=dQw4w9WgXcQ"><img src="data:image/png;base64,${SMALL_PNG}" alt="▶ Clip (YouTube)"`)
    && !linked.html.includes('<iframe'), 'the player is its picture (YouTube\'s largest that exists), linked to the video\'s page');
  assert.ok(linked.markdown.includes(`[![▶ Clip (YouTube)](data:image/png;base64,${SMALL_PNG})](https://www.youtube.com/watch?v=dQw4w9WgXcQ)`));
  assert.match(linked.html, /<video controls="" preload="none" src="https:\/\/chatgpt\.com\/clip\.mp4" poster="data:image\/png;base64,[^"]+"/, 'a video file is a player of it, loaded when played');
  assert.match(linked.html, /content="default-src 'none'; img-src data: http: https:; media-src data: http: https:; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'"/, 'no player may load');
  const postersAsked = routed.filter(url => url.includes('i.ytimg.com')).length;
  const playable = await saveWith({ pictures: 'shown', videos: 'player' });
  assert.match(playable.html, /<iframe src="https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ"/, 'the player itself, from YouTube without cookies');
  assert.match(playable.html, /; frame-src https:\/\/www\.youtube-nocookie\.com">/, 'which the policy lets load');
  assert.ok(playable.markdown.includes('![Clip](https://www.youtube.com/watch?v=dQw4w9WgXcQ)'), 'in Markdown, as Obsidian embeds a YouTube video');
  assert.ok(!playable.html.includes(LARGE_PNG) && playable.html.includes('data:image/webp;base64,'), 'as shown: the page\'s own pixels');
  assert.equal(routed.filter(url => url.includes('i.ytimg.com')).length, postersAsked, 'a kept player\'s picture is not fetched for nothing');

  // A chat at an address of its own is known by its markup; a page without it, there, is not a chat.
  await open('https://example.org/');
  assert.equal(await page.evaluate(() => chat.findChatSite()), null);
  await open('https://chat.example.org/c/1');
  assert.equal(await page.evaluate(() => chat.findChatSite()?.name), 'chatgpt');
  // Read from the middle of the chat, its first turns not in the page: all of it is saved, in order, and the page left where it was.
  await page.evaluate(() => { document.querySelector('main').scrollTop = 1500; });
  await page.waitForFunction(() => !document.querySelector('[data-turn-key="a"]') && document.querySelector('[data-turn-key="c"]'));
  const own = await read();
  assert.equal(await page.evaluate(() => document.querySelector('main').scrollTop), 1500);
  assert.deepEqual(own.transcript.messages.map(message => `${message.role} ${message.parts[0].markdown.split('\n')[0]}`), [
    'user Tomatoes, 2 * 3 rows', 'assistant Here is a plan for the bed.', 'user continue', 'assistant More of it.', 'user continue', 'assistant More of it.',
    'user and in winter?', 'assistant Cover it.', 'user thanks', 'assistant Any time.',
  ], 'every turn once, the same prompt typed twice kept twice');
  // A prompt's time stands above its turn; a reply's is only said in its "More actions" menu, opened and closed again to read it.
  assert.deepEqual(own.transcript.messages.map(message => message.timestamp), [
    '2025-06-03T20:50:19.931Z', '2025-06-03T20:50:41.000Z', '2025-06-03T20:52:00.000Z', 'Jun 3, 2025 at 4:52 PM', '2025-06-03T20:53:00.000Z', 'Sent 4:53 PM',
    '2025-06-04T09:00:00.000Z', undefined, '2025-06-04T09:05Z ## <a href=//x.example', 'Jun 4, 2025 at 5:06 AM',
  ], 'each message\'s time: a <time>\'s, else the menu\'s words for it (not its items\'), and none where the menu tells none');
  assert.deepEqual(await page.evaluate(() => [window.menus.asked, window.menus.pressed, document.querySelectorAll('[role="menu"], [aria-expanded="true"]').length]),
    [['radix-a', 'radix-b', 'radix-c', 'radix-d', 'radix-e'], [], 0],
    'each reply\'s last menu is opened once, as its button shows, and closed; no other menu, no click, no item of a menu pressed');
  assert.deepEqual(await page.evaluate(() => [...window.menus.scrolled].sort((a, b) => a - b)), [0, 576, 1152, 1500, 1728, 2304, 2780],
    'the page moves only as the reading walks it: the focus a closed menu gives back to its button scrolls nothing');
  const [asked, planned] = own.transcript.messages.map(message => message.parts[0]);
  assert.equal(asked.markdown, 'Tomatoes, 2 * 3 rows\nBeans along the fence\n\nWhat goes where?', 'the prompt as typed');
  assert.equal(planned.markdown, [
    'Here is a plan for the bed.',
    '---',
    '### 🌱 **Main ideas**',
    '#### **1. Light & water**',
    '- **South side**:\n   - Six hours of sun.\n   - **Mulch** keeps it damp.',
    'Want **more**?',
  ].join('\n\n'), 'the reply alone: no "ChatGPT said:", no buttons');
  assert.match(own.markdown, /## You · 2025-06-03T20:50:19\.931Z\n\nTomatoes, 2 \* 3 rows\nBeans along the fence\n\nWhat goes where\?\n\n---\n\n## ChatGPT · 2025-06-03T20:50:41\.000Z\n\nHere is a plan/);
  assert.ok(own.markdown.includes('\n\n## You · 2025-06-04T09:05Z ## \\<a href=//x.example\n\nthanks\n\n'), 'a time is one line of its heading, and no markup');
  assert.ok(own.html.includes('<h2>You · 2025-06-04T09:05Z ## &lt;a href=//x.example</h2>'));
  assert.ok(own.html.includes('<h4><strong>1. Light &amp; water</strong></h4><ul><li><strong>South side</strong>:<ul><li>Six hours of sun.</li>'));
  assert.match(own.html, /<section class="user">\n<h2>You · 2025-06-03T20:50:19\.931Z<\/h2>\n<div class="typed">Tomatoes, 2 \* 3 rows\nBeans/);
  for (const noise of ['You said', 'ChatGPT said', 'Copy', 'Read aloud', 'Branch', 'Delete']) {
    assert.ok(!own.markdown.includes(noise) && !own.html.includes(noise), `"${noise}" is the page's, not the chat's`);
  }
  // Menus that never open: after three, the rest are left alone, and the chat is saved all the same.
  const deaf = await capture('https://chat.example.org/c/2');
  assert.deepEqual(await page.evaluate(() => window.menus.asked), ['radix-a', 'radix-b', 'radix-c']);
  assert.deepEqual(deaf.transcript.messages.map(message => message.timestamp?.slice(0, 16)),
    ['2025-06-03T20:50', undefined, '2025-06-03T20:52', undefined, '2025-06-03T20:53', undefined, '2025-06-04T09:00', undefined, '2025-06-04T09:05', undefined]);

  // A claude.ai project: its chat, then the thread open beside it, each read on its own though both number their rows from 0.
  await open('https://claude.ai/code/project');
  await page.waitForFunction(() => document.querySelector('img[src^="/api/"]').naturalWidth > 0);
  await page.evaluate(() => { document.querySelector('[data-tile-host="coordinator"]').scrollTop = 300; });
  const requests = asked.length;
  const project = await read();
  assert.equal(asked.length, requests, 'reading a chat asks the network for nothing, its pictures included');
  assert.equal(await page.evaluate(() => document.querySelector('[data-tile-host="coordinator"]').scrollTop), 300);
  assert.deepEqual(await page.evaluate(() => [window.popups, ...[...document.querySelectorAll('button[aria-expanded]:not([aria-haspopup]):not([aria-label])')].map(button => button.getAttribute('aria-expanded')),
    document.getElementById('think-1').innerHTML]), [undefined, 'false', 'false', ''], 'a fold is opened to read it and closed again, the fold inside it too; a button that opens a dialog is not pressed');
  const said = list => list.map(message => [message.role, message.timestamp ?? null, message.parts.map(part => part.markdown).join('|')]);
  const picture = /!\[image\.png\]\((data:image\/webp;base64,[A-Za-z0-9+/=]+)\)/.exec(project.transcript.threads[0].messages[0].parts[0].markdown)?.[1];
  assert.ok(picture, 'the site\'s own picture is in the file, read from the page');
  assert.deepEqual(said(project.transcript.messages), [
    ['user', '2026-11-10T09:12:59.316Z', 'Plan the beds, 2 \\* 3 rows'],
    ['assistant', '2026-11-10T09:13:05.746Z', 'On it.\n\n↳ Thread: **Plan the beds** (Resolved)'],
    ['user', '2026-11-13T22:57:09.736Z', 'The gate latch sticks'],
    ['assistant', '2026-11-13T22:57:20.198Z', 'Heads up: ↳ **Plan the beds** (Resolved) found that `main` has it. See [Merged PR #21](https://github.com/o/r/pull/21).\n\n<details>\n<summary>More</summary>\n<p>Folded words.</p>\n</details>\n\n'
      + '↳ Thread: **Fix the gate latch** (All 2 steps done), saved below'],
    ['assistant', null, `Fixed, see the picture.\n\n![before.png](data:image/png;base64,${PNG})\n*before.png*`],
  ], 'the chat: each thread marked where it starts, the one saved below said so; no buttons, times, days or headings for screen readers');
  assert.deepEqual(project.transcript.threads.map(thread => thread.title), ['Fix the gate latch']);
  assert.deepEqual(said(project.transcript.threads[0].messages), [
    ['user', '2026-11-13T22:57:09.736Z', `![image.png](${picture})\n*image.png*\n\nThe gate latch sticks`],
    // A fold is saved shut under what its button says, its content as HTML with no line of it blank: a blank line
    // would end it, and its text would show under an empty fold. In code, a blank line and a fence are written out.
    ['assistant', '2026-11-13T22:57:20.198Z', '<details>\n<summary>Thought for 4s</summary>\n<p>Check the <strong>hinge</strong> first.</p><pre><code>a&#10;\n&#96;``sh\nls\n'
      + '&#96;``</code></pre><details><summary>More</summary><p>Folded words.</p></details>\n</details>\n\nI\u2019ll look at the latch.'],
    ['assistant', '2026-11-13T22:57:30.442Z', 'Added `o/garden` to this thread'],
    ['assistant', null, '- [x] Find the latch\n- [ ] Oil it with `3-in-1` (in progress)'],
    ['assistant', '2026-11-13T23:04:15.838Z', '[Merged PR #20](https://github.com/o/r/pull/20) is merged.\n\n- **Latch:** oiled.\n\n(edited)\n\n**Outputs**\n\n'
      + '- [![](https://www.google.com/s2/favicons?domain=github.com&sz=32) PR #20: Oil the latch](https://github.com/o/r/pull/20) (github.com)'],
  ], 'the thread beside it: its attached picture, a notice, a checklist as a task list, a reply\'s outputs as links');
  // One after the other: the chat, then the thread under a heading of its own, its messages a level deeper.
  assert.match(project.markdown, /\n\n---\n\n## Claude\n\nFixed, see the picture\.\n\n!\[before\.png\]\[picture-1\]\n\*before\.png\*\n\n---\n\n## ↳ Thread: Fix the gate latch\n\nA sub-thread of the chat above\.\n\n---\n\n### You · 2026-11-13T22:57:09\.736Z\n\n!\[image\.png\]\[picture-2\]\n/);
  assert.match(project.markdown, /\n\n\[picture-1\]: data:image\/png;base64,[A-Za-z0-9+/=]+\n\[picture-2\]: data:image\/webp;base64,[A-Za-z0-9+/=]+\n$/);
  assert.ok(!/^## (You|Claude)/m.test(project.markdown.split('## ↳ Thread:')[1]), 'no message of the thread stands at the chat\'s level');
  assert.match(project.html, /<\/section>\n<section class="thread">\n<h2>↳ Thread: Fix the gate latch<\/h2>\n<p>A sub-thread of the chat above\.<\/p>\n<section class="user">\n<h3>You · 2026-11-13T22:57:09\.736Z<\/h3>\n<p><img src="data:image\/webp;base64,[^"]+" alt="image\.png"><br><em>image\.png<\/em><\/p>/);
  assert.ok(project.html.includes('<ul><li>☑ Find the latch</li><li>☐ Oil it with <code>3-in-1</code> (in progress)</li></ul>'));
  assert.ok(project.html.includes('<li><a href="https://github.com/o/r/pull/20"><img src="https://www.google.com/s2/favicons?domain=github.com&amp;sz=32" alt="" width="12" height="12"> PR #20: Oil the latch</a> (github.com)</li>'), 'a source\'s icon at its size');
  assert.ok(project.html.endsWith('</section>\n</section>\n</body>\n</html>\n'), 'the thread\'s messages are inside its section');
  for (const noise of ['You said', 'Claude responded', 'Add reaction', 'Copy', '4:12 AM', 'Tuesday', 'Friday', 'opens in new tab', 'Thread details', 'Load earlier', 'arrow keys', 'Download', 'Toggle side', glyph]) {
    assert.ok(!project.markdown.includes(noise) && !project.html.includes(noise), `"${noise}" is the page's, not the chat's`);
  }

  const gpt = await capture('https://chatgpt.com/c/1');
  const [typed, answer] = gpt.transcript.messages.map(message => message.parts[0]);
  assert.equal(typed.markdown, 'first line\nsecond line with *stars* and a_b\n\nafter a blank line', 'a prompt keeps its lines, as typed');
  assert.match(typed.html, /^<div class="typed">first line\nsecond line/);
  // The diagram is kept as its raster (webp, on white), never as the SVG it was.
  const diagram = answer.markdown.match(/!\[\]\((data:image\/webp;base64,[A-Za-z0-9+/=]+)\)/)?.[1];
  assert.ok(diagram && !answer.markdown.includes('svg+xml') && !answer.html.includes('svg+xml'), 'the diagram as a raster, not as its SVG');
  assert.ok(answer.html.includes(`<img src="${diagram}"`) && answer.html.includes('Conceptual architecture.'), 'with its caption');
  assert.equal(await page.evaluate(() => window.svgRan), undefined, 'nothing in the diagram ran');
  assert.equal(answer.markdown.replace(diagram, 'DIAGRAM'), [
    'It is 2 \\* 3 \\* 4, in snake_case, \\_not\\_ italics, inside a \\<div> and a \\`tick.',
    'Inline $x^2$ and alone:',
    '$$\n\\int_0^1 x\\,dx\n$$',
    '1. Run this:\n\n   ```sh\n   npm test\n   npm run build\n   ```\n2. Then ``a`b``.',
    '- [x] done\n- [ ] to do',
    'a trap and [the docs](https://chatgpt.com/docs) ![pic](data:image/gif;base64,R0lGODlhAQABAAAAACw=) drawn not one',
    '![](DIAGRAM) Conceptual architecture.',
    '<details>\n<summary>Thought for 12s</summary>\n<p>Folded <b>reasoning</b>.</p>\n</details>',
    'Verified checked Pinned here 🙂',
  ].join('\n\n'), 'a raster picture kept as data:, no other; a fold kept one; an icon by its name, an icon font\'s glyph left out');
  assert.match(gpt.markdown, /!\[pic\]\[picture-1\] drawn not one[^]*\n\n\[picture-1\]: data:image\/gif;base64,R0lGODlhAQABAAAAACw=\n\[picture-2\]: data:image\/webp;base64,[A-Za-z0-9+/=]+\n$/, 'in the file a kept picture is named where it stood, its data at the end');
  assert.ok(answer.html.includes('<code class="math">$x^2$</code>') && !answer.html.includes('x2'), 'a formula is its source, once');
  assert.ok(answer.html.includes('<pre><code class="language-sh">npm test\nnpm run build</code></pre>'));
  assert.ok(answer.html.includes('a trap and <a href="https://chatgpt.com/docs">the docs</a> <img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" alt="pic"> drawn not one</p>'), 'only web links and pictures are kept');
  assert.ok(answer.html.includes('<details><summary>Thought for 12s </summary><p>Folded <b>reasoning</b>.</p></details>'));
  assert.ok(answer.html.includes('<p>Verified checked Pinned here 🙂</p>'));

  // A session's thinking and tool steps are folds too, their code as HTML: no line between <details> and </details> is blank.
  const steps = await page.evaluate(() => chat.transcriptToMarkdown({ site: 'claude', assistant: 'Claude', title: 'Steps', url: 'https://claude.ai/chat/1', capturedAt: 'now', messages: [{ key: 'a', role: 'assistant', parts: [
    { type: 'thinking', label: 'Thinking', meta: '4s', markdown: 'One.\n\nTwo.', html: '<p>One.</p><p>Two.</p>' },
    { type: 'tool', label: 'Bash', request: { text: 'ls\n\ncat a<b', language: 'sh' }, response: { text: '```md\n# a\n```\n' } },
    { type: 'thinking', label: 'Thinking' },
    { type: 'text', markdown: 'Done.', html: '<p>Done.</p>' }] }] }));
  assert.equal(steps.split('\n\n---\n\n')[1], [
    '## Claude',
    '<details data-part="thinking">\n<summary>💭 Thinking — 4s</summary>\n<p>One.</p><p>Two.</p>\n</details>',
    '<details data-part="tool">\n<summary>🔧 Bash</summary>\n<p><strong>Request</strong></p>\n<pre><code class="language-sh">ls&#10;\ncat a&lt;b</code></pre>\n'
      + '<p><strong>Response</strong></p>\n<pre><code>```md\n# a\n&#96;``\n</code></pre>\n</details>',
    '<details data-part="thinking">\n<summary>💭 Thinking</summary>\n</details>',
    'Done.\n',
  ].join('\n\n'));
  const folds = [steps, gpt.markdown, project.markdown].flatMap(markdown => markdown.match(/^<details[^]*?^<\/details>$/gm) ?? []);
  assert.equal(folds.length, 6, 'three steps, a <details> of the page, a fold of the chat and one of its thread (the fold inside that one on a line of it)');
  for (const fold of folds) assert.ok(!/\n[ \t]*\n/.test(fold) && !/^[ \t]*```/m.test(fold), `no blank line and no fence inside a fold: ${fold}`);
  assert.ok(project.html.includes('<details><summary>Thought for 4s</summary><p>Check the <strong>hinge</strong> first.</p><pre><code>a\n\n```sh\nls\n```</code></pre>'
    + '<details><summary>More</summary><p>Folded words.</p></details></details>'), 'in the HTML file a fold is a <details> too, its code as it was');

  // The saved file, opened: nothing of the page's runs in it, and it reads as a chat.
  for (const { html } of [google, gpt, own, project]) assert.ok(!/<script|<button|<textarea|javascript:|onerror|\sstyle=/i.test(html), 'no script, control or handler in the export');
  assert.equal(await page.evaluate(() => window.pwned), 1, 'the made-up page\'s own handler ran: the export below must not carry it');
  const saved = await browser.newPage();
  await saved.setContent(gpt.html);
  assert.equal(await saved.evaluate(() => window.pwned), undefined);
  assert.deepEqual(await saved.locator('section h2').allTextContents(), ['You', 'ChatGPT']);
  assert.equal(await saved.locator('section.user .typed').evaluate(element => getComputedStyle(element).whiteSpace), 'pre-wrap');
  // Saved from a message on (Save chat → here): the message holding the start of the selection, else the first
  // whose top shows in the chat's view; none where that is the chat's first (nothing selected, the chat at its top).
  const startAt = () => page.evaluate(() => chat.chatStart(chat.findChatSite())?.from ?? null);
  const readFrom = () => page.evaluate(async () => {
    const site = chat.findChatSite();
    const transcript = await chat.captureChat(site, undefined, chat.chatStart(site));
    return { transcript, markdown: chat.transcriptToMarkdown(transcript), html: chat.transcriptToHtml(transcript) };
  });
  const firstLines = transcript => transcript.messages.map(message => message.parts[0].markdown.split('\n')[0]);
  const loads = () => page.evaluate(() => window.loads);
  const chatTop = () => page.evaluate(() => document.querySelector('main').scrollTop);

  // A chat that loads its older turns at its top: from a message, none is loaded; the messages above it in the page are left out.
  await open('https://chat.example.org/lazy');
  await page.waitForFunction(() => document.querySelector('main').scrollTop > 2000);
  assert.deepEqual(await startAt(), { words: 'Question 22' }, 'at its end: the first message whose top shows');
  await page.evaluate(selectWords, 'Answer 18');
  assert.deepEqual(await startAt(), { words: 'Answer 18: the words of it.' }, 'the message the selection starts in');
  const end = await chatTop();
  const fromSelected = await readFrom();
  assert.deepEqual(firstLines(fromSelected.transcript), lazyLines(18, 24).slice(1), 'that message and the ones after it, in order: none before it, not even its prompt the page holds above it');
  assert.equal(await loads(), 0, 'no older turn loaded');
  assert.equal(await chatTop(), end, 'the chat put back where it was');
  assert.deepEqual(fromSelected.transcript.from, { words: 'Answer 18: the words of it.' });
  assert.match(fromSelected.markdown, /\nCaptured [^\n]+\n\nSaved from “Answer 18: the words of it\.”: the messages before it are left out\.\n\n---\n\n## ChatGPT\n\nAnswer 18/);
  assert.ok(fromSelected.html.includes('<p>Saved from “Answer 18: the words of it.”: the messages before it are left out.</p>\n</header>\n<section class="assistant">'));
  await page.evaluate(() => {
    getSelection().removeAllRanges();
    document.querySelector('[data-turn-key="t15"]').scrollIntoView();
  });
  assert.deepEqual(await startAt(), { words: 'Question 15' }, 'scrolled to a message: that one');
  assert.deepEqual(firstLines((await readFrom()).transcript), lazyLines(15, 24));
  assert.equal(await loads(), 0);
  const whole = await read();
  assert.deepEqual(firstLines(whole.transcript), lazyLines(0, 24), 'from the top: all of it');
  assert.equal(await loads(), 2, 'from the top, the older turns are loaded');
  assert.ok(!whole.markdown.includes('Saved from') && !('from' in whole.transcript));
  await page.evaluate(() => { document.querySelector('main').scrollTop = 0; });
  assert.equal(await startAt(), null, 'at its top with nothing selected: the top');
  // From the oldest turn loaded, on a site slow to load: scrolled to the top of the view, the chat may load older
  // turns while it is read; those, before the start in the page, are left out (no number to tell them by).
  await open('https://chat.example.org/lazy');
  await page.waitForFunction(() => document.querySelector('main').scrollTop > 2000);
  await page.evaluate(() => { window.loadDelay = 600; });
  await page.evaluate(selectWords, 'Question 12');
  assert.deepEqual(firstLines((await readFrom()).transcript), lazyLines(12, 24), 'from the oldest turn loaded: it and the ones after it, none loaded meanwhile');

  // A chat that keeps only the turns near the view in the page, the same prompt in two of them: from the one
  // scrolled to, no menu of a turn before it is opened; from a reply, its prompt above it is left out.
  await open('https://chat.example.org/c/1');
  await page.evaluate(() => { document.querySelector('main').scrollTop = 1400; });
  await page.waitForFunction(() => document.querySelector('[data-turn-key="c"]') && !document.querySelector('[data-turn-key="b"]'));
  assert.deepEqual(await startAt(), { words: 'continue' });
  const fromTurn = await readFrom();
  assert.deepEqual(fromTurn.transcript.messages.map(message => `${message.role} ${message.parts[0].markdown.split('\n')[0]}`),
    ['user continue', 'assistant More of it.', 'user and in winter?', 'assistant Cover it.', 'user thanks', 'assistant Any time.'], 'the third turn on: the second, the same, left out');
  assert.deepEqual(await page.evaluate(() => window.menus.asked), ['radix-c', 'radix-d', 'radix-e']);
  assert.equal(await chatTop(), 1400);
  await page.evaluate(selectWords, 'More of it.');
  const fromReply = await readFrom();
  assert.deepEqual(firstLines(fromReply.transcript), ['More of it.', 'and in winter?', 'Cover it.', 'thanks', 'Any time.']);

  // Where the site numbers its messages (claude.ai), by their number; a sub-thread's message saves that sub-thread alone.
  await open('https://claude.ai/code/project');
  await page.waitForFunction(() => document.querySelector('img[src^="/api/"]').naturalWidth > 0);
  const requested = asked.length;
  assert.equal(await startAt(), null, 'at its top with nothing selected');
  await page.evaluate(selectWords, 'Plan the beds, 2');
  assert.equal(await startAt(), null, 'its first message selected');
  await page.evaluate(selectWords, 'The gate latch sticks');
  const fromNumbered = await readFrom();
  assert.deepEqual(fromNumbered.transcript.from, { index: 3, words: 'The gate latch sticks' });
  assert.deepEqual(fromNumbered.transcript.messages.map(message => message.index), [3, 4, 5]);
  assert.ok(!fromNumbered.transcript.threads, 'the sub-thread beside it left out');
  assert.ok(fromNumbered.markdown.includes('\n\nSaved from message 4, “The gate latch sticks”: the messages before it are left out.\n\n---\n\n## You · 2026-11-13T22:57:09.736Z\n\nThe gate latch sticks'));
  await page.evaluate(selectWords, 'to this thread');
  const fromThread = await readFrom();
  assert.deepEqual(fromThread.transcript.from, { index: 2, words: 'Added o/garden to this thread', thread: 'Fix the gate latch' });
  assert.deepEqual(fromThread.transcript.messages.map(message => message.index), [2, 3, 4]);
  assert.ok(fromThread.markdown.includes('Saved from message 3, “Added o/garden to this thread” in the sub-thread “Fix the gate latch”: the messages before it and the chat it is a sub-thread of are left out.'));
  await page.evaluate(selectWords, 'is merged');
  assert.deepEqual(await startAt(), { index: 4, words: 'Merged PR #20 is merged. Latch: oiled…', thread: 'Fix the gate latch' }, 'a message known by its words, its icons\' pictures not loaded');
  assert.equal(asked.length, requested, 'working out where to start asks the network for nothing');

} finally {
  await browser.close();
}

// Save chat in the extension, on the chat that loads its older turns at its top: it asks in the status line whether
// to save from the message chosen (selected in, or scrolled to) or from the top, and only the user's own click answers.
const context = await launchWithExtension('dist-test', { viewport: { width: 1280, height: 800 } });
await context.route(/^https:\/\/chat\.example\.org\//, route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: route.request().url().endsWith('/c/2') ? own(null) : LAZY }));
try {
  const worker = await activate(context, 'chat.example.org');
  const tab = await context.newPage();
  const saved = [];
  tab.on('download', download => saved.push(download));
  const root = tab.locator('#gallery-collector-root');
  const question = root.getByText(/^Save chat from here \(/);
  const answer = name => root.getByRole('button', { name, exact: true });
  const saveChat = async format => {
    await answer('html').click();
    await root.getByRole('button', { name: `Save chat (.${format})`, exact: true }).click();
  };
  const downloaded = async click => {
    const event = tab.waitForEvent('download');
    await click();
    return readFile(await (await event).path(), 'utf8');
  };
  const said = markdown => [...markdown.matchAll(/^## .+\n\n(.+)$/gm)].map(match => match[1]);
  const pageState = () => tab.evaluate(() => ({ loads: window.loads, top: document.querySelector('main').scrollTop }));

  await tab.goto('https://chat.example.org/lazy');
  await tab.getByTitle('Open Gallery Collector').click();
  await tab.waitForFunction(() => document.querySelector('main').scrollTop > 2000);
  await tab.evaluate(selectWords, 'Answer 18');
  await saveChat('md');
  await question.waitFor();
  assert.equal(await tab.evaluate(() => getSelection().toString()), 'Answer 18', 'pressing the panel\'s buttons leaves the page\'s selection as it was');
  assert.equal(await question.textContent(), 'Save chat from here (“Answer 18: the words of it.”) or the top?');
  assert.ok(await answer('html…').isVisible(), 'while it asks, the action is under way: no other starts');
  // A click the page makes up answers nothing (in the test build the panel's root is open, so the page reaches its buttons).
  await answer('here').evaluate(button => button.click());
  await tab.waitForTimeout(400);
  assert.ok(await question.isVisible() && !saved.length, 'a made-up click answers nothing');
  // The panel closed, the question shows above the on-page button; opened again, it is still there.
  await root.locator('[data-panel]').getByTitle('Close', { exact: true }).last().click();
  await root.locator('[data-panel]').first().waitFor({ state: 'detached' });
  await question.waitFor();
  await tab.getByTitle('Open Gallery Collector').click();
  await root.locator('[data-panel]').first().waitFor();
  await question.waitFor();
  const before = await pageState();
  const fromHere = await downloaded(() => answer('here').click());
  assert.deepEqual(said(fromHere), lazyLines(18, 24).slice(1), 'that message and the ones after it, in order, nothing before it');
  assert.ok(fromHere.includes('\n\nSaved from “Answer 18: the words of it.”: the messages before it are left out.\n\n'));
  await root.getByText('Chat saved from here: 11 messages').waitFor();
  assert.deepEqual(await pageState(), { loads: 0, top: before.top }, 'no older turn loaded, the chat put back where it was');

  // Nothing selected: from the message scrolled to the top.
  await tab.evaluate(() => {
    getSelection().removeAllRanges();
    document.querySelector('[data-turn-key="t15"]').scrollIntoView();
  });
  await saveChat('json');
  assert.equal(await question.textContent(), 'Save chat from here (“Question 15”) or the top?');
  const json = JSON.parse(await downloaded(() => answer('here').click()));
  assert.deepEqual(json.from, { words: 'Question 15' });
  assert.deepEqual(json.messages.map(message => message.parts[0].markdown), lazyLines(15, 24));

  // From the top: the whole chat, as before, its older turns loaded.
  await saveChat('md');
  await question.waitFor();
  const fromTop = await downloaded(async () => {
    await answer('the top').click();
    // Answered, the question gives way at once, before the first count (which waits on the scroll to the top).
    await root.getByText('Reading chat…', { exact: true }).waitFor();
    assert.equal(await question.count(), 0);
  });
  assert.deepEqual(said(fromTop), lazyLines(0, 24));
  assert.ok(!fromTop.includes('Saved from'));
  await root.getByText('Chat saved: 48 messages').waitFor();
  assert.equal((await pageState()).loads, 2);

  // At the top with nothing selected, "here" is the top: saved without asking.
  await tab.evaluate(() => { document.querySelector('main').scrollTop = 0; });
  const unasked = await downloaded(() => saveChat('html'));
  assert.ok(unasked.includes('<div class="typed">Question 0</div>') && !unasked.includes('Saved from'));
  assert.equal(await question.count(), 0, 'not asked');

  // Save styled chat: every message in the site's own markup and styles, and nothing else of the page.
  const styledChat = async (on = tab) => {
    const panel = on.locator('#gallery-collector-root');
    await panel.getByRole('button', { name: 'html', exact: true }).click();
    await panel.getByRole('button', { name: 'Save styled chat (.html)', exact: true }).click();
  };
  const opened = async html => {
    const view = await context.newPage();
    await view.setContent(html);
    return view;
  };
  const units = view => view.evaluate(() => [...document.querySelectorAll('[data-chatgpt-search-unit-key]')].map(unit => unit.textContent.trim()));
  const styled = await downloaded(() => styledChat());
  assert.equal(saved.at(-1).suggestedFilename().match(/-styled\.html$/)?.[0], '-styled.html');
  assert.ok(styled.includes('Content-Security-Policy') && !/<script/i.test(styled) && !styled.includes('Other chats'), 'no script, nothing of the page outside the chat');
  let view = await opened(styled);
  assert.deepEqual(await units(view), lazyLines(0, 24), 'every message once, in order');
  assert.equal(await view.evaluate(() => getComputedStyle(document.querySelector('[data-markdown-text-style] p')).color), 'rgb(1, 2, 3)', 'in the page\'s own styles');
  await view.close();
  await root.getByText(/^Styled chat saved: 48 messages, /).waitFor();

  // A list that holds only the messages near its view, drawn anew as it scrolls: those read are all saved, from the top.
  const other = await context.newPage();
  other.on('download', download => saved.push(download));
  await other.goto('https://chat.example.org/c/2');
  // The panel is open on this site already: it comes to the tab opened.
  await other.locator('#gallery-collector-root').getByRole('button', { name: 'html', exact: true }).waitFor();
  await other.evaluate(() => { document.querySelector('main').scrollTop = 1500; });
  await other.waitForFunction(() => !document.querySelector('[data-turn-key="a"]'));
  await styledChat(other);
  const event = other.waitForEvent('download');
  await other.locator('#gallery-collector-root').getByRole('button', { name: 'the top', exact: true }).click();
  view = await opened(await readFile(await (await event).path(), 'utf8'));
  const turnsSaid = await view.evaluate(() => [...document.querySelectorAll('[data-chatgpt-search-unit-key]')].map(unit =>
    (unit.querySelector('.whitespace-pre-wrap') ?? unit.querySelector('[data-markdown-text-style] > :first-child')).textContent.split('\n')[0]));
  assert.deepEqual(turnsSaid, ['Tomatoes, 2 * 3 rows', 'Here is a plan for the bed.', 'continue', 'More of it.', 'continue', 'More of it.',
    'and in winter?', 'Cover it.', 'thanks', 'Any time.'], 'the turns dropped from the page kept, in order');
  assert.equal(await view.evaluate(() => document.getElementById('turns').getBoundingClientRect().height < 3500), true, 'without the space the list kept for them');
  await view.close();
  await other.close();
  // The panel went to the tab opened last: this one, loaded again, has it back (open, as it was left).
  await tab.bringToFront();
  await tab.reload();
  await root.locator('[data-panel]').first().waitFor();
  await tab.waitForFunction(() => document.querySelector('[data-turn-key="t20"]'));

  // Cancel, and Escape, save nothing. Asked from the quick action above the on-page button too.
  await tab.evaluate(() => document.querySelector('[data-turn-key="t20"]').scrollIntoView());
  const files = saved.length;
  await root.locator('[data-panel]').getByTitle('Close', { exact: true }).last().click();
  await tab.mouse.move(5, 5);
  await root.getByRole('button', { name: 'save chat', exact: true }).click();
  assert.equal(await question.textContent(), 'Save chat from here (“Question 20”) or the top?');
  await answer('cancel').click();
  await question.waitFor({ state: 'detached' });
  await tab.getByTitle('Open Gallery Collector').click();
  await saveChat('md');
  // Asked, "here" takes the focus, so the keyboard answers: Escape cancels.
  await tab.waitForFunction(() => document.getElementById('gallery-collector-root').shadowRoot.activeElement?.textContent === 'here');
  await tab.keyboard.press('Escape');
  await question.waitFor({ state: 'detached' });
  await tab.waitForTimeout(500);
  assert.equal(saved.length, files, 'cancelled: nothing saved');
  assert.ok(await answer('html').isVisible(), 'and nothing under way');

  // From the extension's window: asked there too (the tab's agent carries the question), and answered there.
  await tab.getByRole('button', { name: '⋯' }).click();
  await tab.getByRole('button', { name: /Open in new window/ }).click();
  let win;
  for (let tries = 0; !win && tries < 100; tries++) {
    win = context.pages().find(page => page.url().endsWith('/panel.html'));
    if (!win) await tab.waitForTimeout(100);
  }
  const askedThere = win.getByText(/^Save chat from here \(/);
  const saveChatThere = async () => {
    await win.getByRole('button', { name: 'html', exact: true }).click();
    await win.getByRole('button', { name: 'Save chat (.md)', exact: true }).click();
    await askedThere.waitFor();
  };
  await saveChatThere();
  await question.waitFor();
  const fromWindow = await downloaded(() => win.getByRole('button', { name: 'here', exact: true }).click());
  assert.deepEqual(said(fromWindow), lazyLines(20, 24));
  await askedThere.waitFor({ state: 'detached' });

  // The site turned off while it asks: the question goes with the page's panel, and nothing is saved.
  await saveChatThere();
  const asked = await pageState();
  const savedBefore = saved.length;
  await worker.evaluate(() => globalThis.deactivateSite('chat.example.org'));
  await root.waitFor({ state: 'detached' });
  await tab.waitForTimeout(1500);
  assert.equal(saved.length, savedBefore, 'turned off: nothing saved');
  assert.deepEqual(await pageState(), asked, 'and the chat not scrolled');
  console.log('browser-chat: ok');
} finally {
  await context.close();
}
