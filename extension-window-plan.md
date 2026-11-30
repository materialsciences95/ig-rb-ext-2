# Plan: the panel in an extension window

Status: **Done** (4.12.1, 2026-10-21): all seven phases. Tracked from `TODO.md` §5; the pentest is in `review.md`.

## Why

On a site the extension is turned on for, the panel is part of that site's page (an
in-page shadow root, or since 4.4.0 a Document Picture-in-Picture window, which is the
page's too). The site can lay its own layers over it: hide it, see where you click on
it, or show fake controls over it with gaps that pass your clicks through to "remove
all" or a download (clickjacking). A test page did exactly that to the 4.4.0 window
(`review.md`, 4.2 → 4.3 pass).

A window of the extension's own (`chrome.windows.create({ type: 'popup' })` on an
extension page) is out of every site's reach: no site can see it, lay anything over
it or close it. It also stays open while the tab moves between pages, which the 4.4.0
window can't.

## Shape

```
 tab (only on sites turned on)                     extension window (panel.html)
 ┌─────────────────────────────────┐                ┌──────────────────────────────┐
 │ page agent (content script)     │   chrome port  │ panel UI (same React panels)  │
 │  scanner + logs + "found on"    │ ◀────────────▶ │  library, settings, filters,  │
 │  page actions (save page, …)    │   view state ▶ │  exports, save/remove         │
 │  Instagram capture              │ ◀ commands     │                               │
 │  on-page button, hover overlay  │                └──────────────────────────────┘
 └─────────────────────────────────┘                library + settings: background
                                                    worker and chrome.storage, as now
```

- **The page agent** is what must touch the page: the scanners (GalleryEngine,
  CaptureEngine), their logs, the page each item was found on (for **this page**),
  auto scan, Python detectors, yt-dlp's messages to the tab, page actions (Save page,
  article, chat, Open clean copy, Find this page's media), the on-page button and the
  thumbnail overlay, and the Ctrl+Space key.
- **The panel** is everything else: it reads the library (background worker) and the
  settings (chrome.storage), and asks the agent for the rest. It is the same React
  code in both homes.
- **Between them**, an interface per agent (`GalleryAgent`, then `PageActionsAgent`,
  `CaptureAgent`): a little view state (logs, page, found-on, action status) and a
  few commands (scan, forget, run action, stop, log). In the page the panel gets the
  agent directly; in the window, through a `chrome.tabs.connect` port to the tab,
  with the same interface. A content script only hears its own extension, so no site
  can speak on that port.

## Phases

1. **Split the gallery panel from its page agent, in the page.** *Done (4.7.2).*
   `src/context/GalleryAgent.tsx`: `useGalleryAgent()` scans, logs, keeps where each
   media was found (`foundOn`, by page), runs auto scan, the Python detectors and
   yt-dlp's tab messages, and hears Ctrl+Space (`onSaveShortcut`). `GalleryProvider
   agent={…}` is the panel: library, filters (this page reads the agent's `page` and
   `foundOn`), newest, exports, save, remove (then `agent.forget`). No change in
   behaviour; every browser test passes as before.
2. **Split page actions and Instagram capture** the same way. *Done (4.9.1).*
   `src/context/CaptureAgent.tsx`: `useCaptureAgent()` runs the capture engine while
   the panel is open (it follows the shared `panelOpen`, so wherever the panel is),
   with its log, `foundOn`, auto-navigation, scan and forget; `CaptureProvider
   agent={…}` is the panel. `tests/browser-instagram.mjs` (a routed instagram.com post)
   guards it. Page actions needed no split: `PageActionsContext`'s value (actions with labels, status, busy, stop) is
   already all page-side; a remote provider only needs actions by label and `run` /
   `stop` as commands. Instagram (`CaptureContext`) splits like the gallery:
   `CaptureAgent` with logs, post counter, auto-navigation, scan, forget, `foundOn`.
   Instagram has no browser test (it can't be loaded here): add one on a routed
   instagram.com page before splitting it.
3. **The port.** *Done (4.9.2).* `src/lib/agentPort.ts`: `serveAgents` / `remoteAgents`
   (an agent's data is sent on every change, its functions called by name, only its
   own), `useAgentServer` in each content script (gallery or capture, and page actions
   as `PageActionsAgent`), `useRemoteAgents(tabId)` for the window; Ctrl+Space became
   a press counter so it crosses the port as data. `tests/agent-port.test.mjs` (since 4.16.5
   the port is browser-guard's `agentPort`, tested in `packages/browser-guard/test/agentPort.test.mjs`).
   Planned as: An agent server in the content script (`chrome.runtime.onConnect`,
   name `panel`, sender checked to be the extension) and a client hook giving the
   same agent interfaces from view-state messages and command calls. Unit-test the
   round trip with a fake port.
4. **panel.html**, an extension page mounting the panels with remote agents. *Done
   (4.10.0).* `src/panel/panel.tsx` follows the active tab of the normal window used
   last (its page loads reconnect the port), shows the gallery or Instagram panel
   through the tab's agents, a detached panel (library only) with **turn on** where
   the site is off; `panelHome` (`page` | `window`) says where the panel lives, the
   page keeping its button to bring the window forward; the background opens, focuses
   and closes it (`panel-window`), keeps its bounds (not in Safari, which has no
   `windows.onBoundsChanged`: 4.17.0), and turns sites on for it (`site`, from panel.html
   only, after the window asked for the site's access in the click: Safari). The PiP window (4.4.0) is gone. Cards ask `usePanelPageUrl()`
   for the page. Planned as:
   - opened by the toolbar button's menu and **⋯ → Open in extension window**
     (`chrome.windows.create({ type: 'popup' })`, size and place remembered);
   - follows the active tab of the browser window it was opened from; on a tab whose
     site is off it shows the library only, with "turn on for this site";
   - the panel's page-bound bits made page-aware: `foundOnThisSite` and previews get
     the tab's page from the agent; the clipboard and confirm() are its own window's.
5. **Previews from the window.** *Done (4.11.0).* Measured: from the window a plain
   `<img>` sent the site's cookies (even SameSite=Lax ones) and took new ones;
   `crossorigin="anonymous"` still sent them and added `Origin: chrome-extension://<id>`,
   naming the extension. So: a standing session rule takes Cookie off, and Set-Cookie
   off the answers, for the extension's own image and media requests, and the window's
   media go with no Referer. Every card shows its media in the window (no site's service
   worker sees an extension page's requests). The worker's own fetches were checked
   too: no Origin, no cookies (credentials omitted). Planned as: Thumbnails then load from the extension's origin,
   not the page's: check cookies and Referer (no first-party cookies to trackers;
   hotlink-protected CDNs such as Instagram's may refuse), and fall back to the
   background's cookie-free `fetch-resource` as blob URLs where they do.
6. **Home setting.** *Done (4.10.0–4.12.0).* `panelHome` defaults to `window`; turning
   a site on opens the window; the toolbar's right-click menu has **Open the panel
   window**; Copy article hands its text to the window when the page isn't focused
   (not reproducible headless, where every page counts as focused); the PiP window went
   in 4.10.0. Planned as: **Home setting** `panelHome: 'page' | 'window'`, default `page` until the window's
   tests pass, then `window`. The in-page panel stays as the option; the 4.4.0
   Picture-in-Picture window is removed (the extension window replaces it).
7. **Tests and pentest.** *Done (4.12.1).* `browser-window.mjs` (scan, previews without
   cookies, page actions, Ctrl+Space, following tabs and loads, turn on, back into the
   page, close and reopen, the default), `browser-window-lan.mjs`, Instagram in the
   window; the pentest's findings and fixes are in `review.md` (2026-10-21). Planned as:
   **Tests and pentest.** `browser-extension-window.mjs`: open, follow tabs, scan,
   this page, save, remove, page actions, Instagram, closing. The hostile-page probe
   rerun: the page cannot reach or cover the window. README, CHANGELOG, review.md.

## The tab it shows, named (4.98.0)

The window's top line names the tab it follows ("From: <title>"), and **go to tab** makes it
the active tab of its window and focuses that window (`showTab`, `src/lib/goToTab.ts`), so with
**this page** off it is clear whose page is scanned. Cards found on another page have their own
**go to tab**, through the worker (`'go-to-tab'`).

## Where there is no window (4.81.0)

Orion on iOS, and any browser without `chrome.windows.create`: the same `panel.html` is the
toolbar button's popup (`npm run build:orion`, `actionOpensPopup()`). It follows the active tab
of the window it is in, turns the site on and off itself, and closes when the user leaves it, so
it holds nothing a page needs. `panelHome` is fixed at `'page'` there: the page's button opens
the panel in the page, and the menu offers no window.

## Risks and open questions

- **Previews' cookies and Referer** from an extension page (phase 5) decide whether
  cards look the same as in the page. Measured before choosing the fallback.
- **One window or one per tab.** Planned: one window following the active tab, which
  is what "stays open while you move between pages" asks for. Per-tab windows can come
  later if wanted.
- **Ctrl+Space** happens in the page: the agent forwards it to whichever panel is
  connected (or handles it with no panel open, as now).
- **Service worker restarts** don't matter: the port is tab ↔ extension page, not
  through the worker.
- **Memory (4.44.0):** only the window (or the in-page panel of the tab shown) holds the saved
  items; every other tab's agent holds their index (`src/lib/library/tabIndex.ts`).
- **One tab of a site (4.85.0):** only the tab of a site used last has agents to connect to
  (`src/lib/siteTab.ts`); its other tabs rest, with nothing mounted. The window follows the tab
  in front, which is in use; should it connect to a resting one all the same (a window never
  focused, covered by this one), that tab closes the port, mounts, and the window's next try
  (`connectToTab`, a second later) finds its agents.
- **Size:** panel.html bundles the UI again (Preact since 4.43.0, ~126 KB); it loads only when opened.
