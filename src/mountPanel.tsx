import React from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { ThemeProvider } from './context/ThemeContext';
import { LibraryProvider } from './context/LibraryContext';
import { loadUiState, useUiState } from './lib/uiState';
import { panelScale, scaled } from './lib/panelScale';
import { createPageHost, keepInPage, replaceable, seeThroughWhileHeld } from '../packages/browser-guard/src/pageHost';
import { fromOwnExtension } from '../packages/browser-guard/src/senders';
import { siteTab } from './lib/siteTab';

// A newly injected copy of this script makes the previous one unmount, stopping its
// observers and listeners (browser-guard's replaceable: through this world's global,
// which the page can't reach, and an event only a copy cut off by an extension reload heeds).
const EXTENSION_NAME = 'ig-rb-ext';

// The look of everything in the panel, in BEM blocks: thin rules with pixel-stepped
// corners and a flat grey echo (box, card), three faces mixed (pixel-text for
// controls and counts, script-text and flourish for titles, plain sans for what is
// read), and controls that are only text until hovered, when the text sits on the
// theme's hot ink. Colors come from ThemeProvider's variables.
const STEPPED = (color: string) => `0 -2px 0 ${color}, 0 2px 0 ${color}, -2px 0 0 ${color}, 2px 0 0 ${color}`;
const SHADOW_STYLES = `
  * {
    box-sizing: border-box;
    margin: 0;
    padding: 0;
  }

  #app {
    font-family: system-ui, -apple-system, 'Segoe UI', sans-serif;
    font-size: 13px;
    line-height: 1.4;
  }

  /* A surface: rules with stepped (pixel) corners, and its echo offset behind it. */
  .box { border: none !important; border-radius: 0 !important; box-shadow: ${STEPPED('var(--line)')}, 7px 7px 0 var(--echo) !important; }

  .card { border: none !important; border-radius: 0 !important; box-shadow: ${STEPPED('var(--line-soft)')} !important; }
  /* Just found (or, in the re-dl list, of the page the panel is on): the card's echo, in ink. */
  .card--new { box-shadow: ${STEPPED('var(--line-soft)')}, 4px 4px 0 var(--ink) !important; }

  /* A control: text, nothing around it, set on the ink while hovered; underlined while on. */
  .control { all: unset; cursor: pointer; white-space: nowrap; line-height: 1.15; }
  .control:hover:not(:disabled), .control:focus-visible { background: var(--ink) !important; color: var(--on-ink) !important; }
  .control--on { text-decoration: underline 2px; text-underline-offset: 3px; }
  .control:disabled { opacity: 0.4; cursor: default; }
  select.control { appearance: none; }
  select.control option { font-family: system-ui, sans-serif; color: var(--fg); background: var(--bg); }

  /* A menu: the whole item is the target, the ink only behind its label. */
  .menu__item { all: unset; display: block; padding: 4px 12px; cursor: pointer; white-space: nowrap; }
  .menu__item:hover > .menu__label, .menu__item:focus-visible > .menu__label { background: var(--ink); color: var(--on-ink); }
  .menu__field { padding: 4px 12px; }
  /* A group's short actions side by side, under its heading and its note (what suits this page). */
  .menu__choices { display: flex; flex-wrap: wrap; padding: 0 8px 2px; }
  .menu__choices .menu__item { display: inline-block; padding: 4px 6px 4px 4px; }
  .menu__note { position: relative; z-index: 2; padding: 10px 12px 0; font-size: 0.85em; opacity: 0.75; white-space: nowrap; }
  .menu__choices--marked { box-shadow: inset 3px 0 0 var(--ink); background: color-mix(in srgb, var(--ink) 12%, transparent); }
  /* Something on the page applies: a dot that glows (on the html button, in its menu, on the on-page button). */
  .glow-dot { display: inline-block; width: 6px; height: 6px; margin: 0 5px 1px; border-radius: 50%; vertical-align: middle;
    background: var(--ink); animation: glow-dot 1.8s ease-in-out infinite; }
  @keyframes glow-dot { 0%, 100% { box-shadow: 0 0 2px 1px var(--ink); } 50% { box-shadow: 0 0 7px 3px var(--ink); } }
  @media (prefers-reduced-motion: reduce) { .glow-dot { animation: none; box-shadow: 0 0 4px 2px var(--ink); } }
  /* Headings spill past the menu's left edge and over the items under them. */
  .menu__heading { position: relative; z-index: 1; pointer-events: none; white-space: nowrap;
    font-size: 26px; margin: 8px 0 -8px -14px; color: var(--ink); }
  .menu__heading:first-child { margin-top: 4px; }

  /* The on-page button: a thick, bumpy pixel line in International Klein Blue, cadmium yellow
     when hovered, with a white halo so it reads on any page; the same in every theme. */
  .trigger { all: unset; display: block; padding: 8px 4px; cursor: pointer; color: #002fa7;
    filter: drop-shadow(0 2px 0 #fff) drop-shadow(0 -2px 0 #fff) drop-shadow(2px 0 0 #fff) drop-shadow(-2px 0 0 #fff) drop-shadow(3px 3px 0 var(--echo)); }
  .trigger:hover, .trigger:focus-visible { color: #fff600; }
  .trigger__line { display: block; }
  .trigger--top { padding: 6px 8px; }

  .field { all: unset; box-sizing: border-box; border-bottom: 2px solid var(--line); padding: 1px 2px; cursor: text; }
  .field::placeholder { color: var(--muted); }
  .field:focus { border-color: var(--ink); }
  .field--area { border: none; box-shadow: ${STEPPED('var(--line-soft)')}; padding: 3px 6px; }

  input[type="checkbox"] { appearance: none; width: 11px !important; height: 11px !important; flex-shrink: 0;
    box-shadow: ${STEPPED('var(--line)')}; background: transparent; cursor: pointer; }
  input[type="checkbox"]:checked { background: var(--ink); }

  /* The faces (the UI face is picked in the ⋯ menu; see lib/fonts.ts). After the resets above
     (all: unset), so they stick; each UI face has its own size, as faces differ in how large they set. */
  .pixel-text, .control, .menu__item, .menu__note, .field { font-family: var(--ui-font), ui-monospace, monospace;
    font-size: max(calc(var(--ui-scale) * 1em), var(--ui-min)); line-height: 1.15; }
  .script-text, .menu__heading, .flourish { font-family: var(--script-font), cursive; font-weight: 400; line-height: 1; }
  .script-text { font-size: 1.6em; }

  /* A title too big for its box: it spills out over the page and its neighbours, in
     front of them (or, as a watermark, behind the content), and never takes a click. */
  .flourish { position: absolute; z-index: 3; pointer-events: none; user-select: none; white-space: nowrap; color: var(--ink); }
  .flourish--behind { z-index: -1; color: var(--fg); opacity: 0.09; }
  /* Only the oversized watermark is clipped to the panel. Other titles may still spill out. */
  .watermark-clip { position: absolute; inset: 0; overflow: hidden; pointer-events: none; }

  /* The flyouts' column in the extension's window: gone while none is open. */
  .flyouts:empty { display: none !important; }

  /* No background (⋯ → No background): what holds other elements (the panel, flyouts, menus,
     cards) has no surface, frame or shadow, so the page shows between them. What holds only
     text (words, buttons, counts, captions, fields) floats on the theme's accent, tight
     around it, so it can't be taken for the site's own; text among other elements glows in
     it. Elements with a color of their own (badges) keep it; a hovered control inverts. */
  [data-theme-root][data-clear] { text-shadow: 0 0 1px var(--ink), 0 0 2px var(--ink), 0 0 3px var(--ink); }
  [data-theme-root][data-clear] :has(*) { background-color: transparent !important; background-image: none !important;
    border-color: transparent !important; box-shadow: none !important; }
  [data-theme-root][data-clear] :where(:not(:has(*)):not(:empty), input, select, textarea):where(:not([style*="background"]), [style*="background: transparent"], [style*="background: none"]):not(:where(img, video, canvas, svg, svg *, input[type="checkbox"], .flourish, .menu__heading)) {
    background-color: var(--ink) !important; color: var(--on-ink) !important;
    -webkit-box-decoration-break: clone; box-decoration-break: clone; }
  /* A line of text in a block is as wide as its words, not a strip (a width it sets stays). */
  [data-theme-root][data-clear] :where(:not(:has(*)):not(:empty)):not(:where(input, select, textarea, img, video, canvas, svg, svg *, .flourish, .menu__heading)) {
    width: fit-content; max-width: 100%; }
  [data-theme-root][data-clear] :is(.control:hover:not(:disabled), .control:focus-visible, .menu__item:hover > .menu__label, .menu__item:focus-visible > .menu__label) {
    background-color: var(--on-ink) !important; color: var(--ink) !important; }
  /* The saved toggle in its own color: the theme's text, with the accent for its words. */
  [data-theme-root][data-clear] [data-saved-toggle] > .control:not(:hover):not(:focus-visible),
  [data-theme-root][data-clear] [data-saved-toggle] > .control:not(:hover):not(:focus-visible) [data-flyout-arrow] {
    background-color: var(--fg) !important; color: var(--ink) !important; text-shadow: none; }
  [data-theme-root][data-clear] .field::placeholder { color: var(--on-ink); opacity: 0.6; }
  /* The page has every empty part: only what is drawn takes a click (words, controls, fields,
     pictures, the resize grip, the drag handle). Without specificity, so Ctrl's see-through
     (pageHost.ts) still lets clicks through what is drawn too. */
  :where([data-theme-root][data-clear]) * { pointer-events: none !important; }
  :where([data-theme-root][data-clear]) :where(:not(:has(*)):not(:empty), input, select, textarea, img, video, canvas, svg, svg *, [style*="resize"], [data-drag-handle]):not(:where([style*="pointer-events: none"], .flourish, .menu__heading)) {
    pointer-events: auto !important; }
  [data-theme-root][data-clear] :is([data-drag-handle], [data-resize-grip]) { background-color: var(--ink) !important; box-shadow: 0 0 0 1px var(--on-ink) !important; }
  /* An open menu lies over the panel's own words: a white outline on each of its elements
     (and on its text) tells them apart from what is behind. */
  [data-theme-root][data-clear] .menu * { text-shadow: 0 0 1px #fff, 0 0 1px #fff, 0 0 2px #fff; }
  [data-theme-root][data-clear] .menu :where(:not(:has(*)):not(:empty), input, select, textarea):not(:where(.menu__heading, .flourish)) {
    box-shadow: 0 0 0 1px #fff !important; }
  /* Just found keeps its mark; the watermark behind the panel goes with the panel's surface. */
  [data-theme-root][data-clear] .card--new { box-shadow: 4px 4px 0 var(--ink) !important; }
  [data-theme-root][data-clear] .watermark-clip { display: none; }

  /* The page theme (ThemeContext.tsx pageTheme): the panel as part of the page. Its surfaces
     are the page's background as glass (the page behind, blurred, shows through), rounded
     and softly lifted where the other themes are ruled and stepped; what is read is set in
     the page's own font. The line around the panel is the rim's (PanelRim.tsx). */
  [data-theme-root][data-glass] { font-family: var(--page-font), system-ui, sans-serif; }
  [data-theme-root][data-glass] .box { border-radius: 10px !important;
    -webkit-backdrop-filter: blur(18px) saturate(1.6); backdrop-filter: blur(18px) saturate(1.6);
    box-shadow: 0 0 0 1px var(--echo), 0 10px 36px rgba(0, 0, 0, 0.22) !important; }
  [data-theme-root][data-glass] .card { border-radius: 6px !important; box-shadow: 0 0 0 1px var(--line-soft) !important; }
  [data-theme-root][data-glass] .card--new { box-shadow: 0 0 0 1px var(--line-soft), inset 3px 0 0 var(--ink) !important; }
  [data-theme-root][data-glass] .watermark-clip { border-radius: 10px; }

  ::-webkit-scrollbar { width: 8px; height: 8px; }
  ::-webkit-scrollbar-track { background: transparent; }
  ::-webkit-scrollbar-thumb { background: var(--line-soft); }
  ::-webkit-scrollbar-thumb:hover { background: var(--ink); }
`;

// The element in the page that holds the panel, and the panel's root inside it.
let host: HTMLElement | null = null;
let panelRoot: ShadowRoot | null = null;

/**
 * Whether an event started inside the panel. Listeners outside it (the page's,
 * and ours on `document` and `window`) see such an event as coming from the
 * panel's host, with nothing of what is inside.
 */
export const fromPanel = (event: Event) => !!event.target && event.target === host;
/** Whether an element is the panel's host (left out of saved pages). */
export const isPanelHost = (element: Element) => element === host;
/** The element of the panel that has the keyboard focus, if one has. */
export const panelFocus = () => panelRoot?.activeElement ?? null;

/**
 * The page host (browser-guard's createPageHost: fixed, zero-size, takes no click, closed
 * to the page; only a test build leaves it open, for the browser tests' selectors), with
 * the panel's styles and an element to render into.
 */
function createHost(doc: Document, id?: string): { container: HTMLElement; shadow: ShadowRoot; mountPoint: HTMLElement } {
  const { container, shadow } = createPageHost(doc, SHADOW_STYLES, { id, open: __OPEN_PANEL__ });
  const mountPoint = doc.createElement('div');
  mountPoint.id = 'app';
  shadow.prepend(mountPoint);
  return { container, shadow, mountPoint };
}

/** The innermost list of the panel's under a point that can still scroll that way (none at its end: the page scrolls then). */
function scrollListAt(root: ShadowRoot, x: number, y: number, deltaY: number): HTMLElement | undefined {
  const area = (element: HTMLElement) => element.clientWidth * element.clientHeight;
  return [...root.querySelectorAll<HTMLElement>('[style*="overflow"]')].filter(list => {
    const box = list.getBoundingClientRect();
    const room = deltaY > 0 ? list.scrollHeight - list.clientHeight - list.scrollTop > 1 : list.scrollTop > 0;
    return room && /auto|scroll/.test(getComputedStyle(list).overflowY) && x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
  }).sort((a, b) => area(a) - area(b))[0];
}

/**
 * Mount a panel app in an isolated shadow-DOM overlay, replacing any previous copy. It is
 * mounted while this tab is its site's tab in use, and taken down whole while another is
 * (lib/siteTab.ts). `app` makes the panel's element.
 */
export function mountPanel(containerId: string, app: () => React.ReactNode): void {
  // Takes down what is mounted, while something is.
  let takeDown: (() => void) | null = null;
  const mount = () => {
    // A name of its own on each page: no fixed id marks the extension to a page. (A test build keeps the fixed one, for the tests' selectors.)
    const { container, shadow, mountPoint } = createHost(document, __OPEN_PANEL__ ? containerId : undefined);
    host = container;
    panelRoot = shadow;
    const listeners = new AbortController();
    seeThroughWhileHeld(shadow, listeners.signal);
    // A reader view that empties the page's body (Obsidian Web Clipper's) takes the host with it.
    keepInPage(container, listeners.signal);
    // No background leaves a list's gaps to the page (for clicks); a wheel over them still scrolls the list.
    window.addEventListener('wheel', event => {
      if (!event.isTrusted || event.ctrlKey || event.target === container || Math.abs(event.deltaX) > Math.abs(event.deltaY)
        || !shadow.querySelector('[data-clear]')) return;
      const list = scrollListAt(shadow, event.clientX, event.clientY, event.deltaY);
      if (!list) return;
      event.preventDefault();
      event.stopPropagation();
      list.scrollBy({ top: event.deltaMode === 1 ? event.deltaY * 16 : event.deltaMode === 2 ? event.deltaY * list.clientHeight : scaled(event.deltaY) });
    }, { capture: true, passive: false, signal: listeners.signal });

    const root = createRoot(mountPoint);
    takeDown = () => {
      takeDown = null;
      listeners.abort();
      root.unmount();
      container.remove();
      host = null;
      panelRoot = null;
    };
    const mounted = takeDown;
    // A new element each time: a rendered one keeps the tree it was given, taken down or not.
    void renderPanel(root, app(), () => takeDown !== mounted);
  };

  let replaced = false;
  const remove = () => {
    if (replaced) return;
    replaced = true;
    chrome.runtime.onMessage.removeListener(onDeactivate);
    stopSiteTab();
    takeDown?.();
  };
  // Removing through replaceable also drops its own listener: turned off, nothing of the extension stays.
  const removeAll = replaceable(EXTENSION_NAME, remove);
  document.getElementById(containerId)?.remove(); // left by builds without the replace listener

  // Turned off for this site (the toolbar button): the panel goes, with every listener it had.
  const onDeactivate = (message: { channel?: string }, sender: chrome.runtime.MessageSender) => {
    if (fromOwnExtension(sender) && message?.channel === 'deactivate') removeAll();
  };
  chrome.runtime.onMessage.addListener(onDeactivate);
  const stopSiteTab = siteTab(mount, () => takeDown?.());
}

/** The panel as the extension's window shows it (panel.html): the same host, in the window's own document. */
export function mountWindowPanel(app: React.ReactNode): void {
  const { container, mountPoint } = createHost(document, 'panel-window-root');
  host = container;
  void renderPanel(createRoot(mountPoint), app, undefined, true);
}

/** Everything of the app at the size chosen (lib/panelScale.ts): the panel, its flyouts and menus, the on-page button, + and ×. */
function Scaled({ children }: { children: React.ReactNode }) {
  useUiState('panelScale'); // drawn again when it changes
  return <div data-scale style={{ display: 'contents', zoom: panelScale() }}>{children}</div>;
}

// Render only after saved settings load, so panels open in their saved state. `window`: the
// extension's window, which always shows the panel and holds the saved items (LibraryContext.tsx).
async function renderPanel(root: Root, app: React.ReactNode, gone = () => false, window = false): Promise<void> {
  await loadUiState();
  if (gone()) return;
  root.render(
    <React.StrictMode>
      <ThemeProvider>
        <LibraryProvider items={window}><Scaled>{app}</Scaled></LibraryProvider>
      </ThemeProvider>
    </React.StrictMode>
  );
}
