# Codebase review

## ChatGPT's diagrams, 2026-11-29 (4.127.0)

ChatGPT draws a diagram as an `<img>` whose address is the SVG itself (`data:image/svg+xml,…`). The panel now
lists them, and Save chat keeps them; mapped by four readers and a critic, then reviewed by three reviewers with
each finding checked again (eight confirmed, all fixed before merging):

- **No SVG is kept.** A diagram is drawn on a canvas from what the page already shows (`pictureData`, no
  request) and only that raster (`isPictureData`: base64 png/jpeg/gif/webp/avif) is listed, saved, exported or
  imported; the SVG's script and handlers never run (`tests/browser-chatgpt-images.mjs`, `tests/browser-chat.mjs`
  set a marker from both). Only on ChatGPT (`isChatGptHost`), from its diagram boxes, a raster at most 512 KB.
- **No data: address is navigated to or sent to the worker.** Open media opens the raster as a `blob:` file
  of the panel's (`openPictureData`); download saves it from the panel (`savePictureData`): the worker's
  `download` stays web addresses only (`reachableFrom`), so its Safari tab fallback never sees one.
- **Its identity is its source.** Drawn at twice its viewBox, not at its layout: the same diagram is one item
  however wide the chat is. Its saved id is a hash (`file:data:<hash>`), not its data again; search reads its
  title, not its base64.
- **Save styled chat** keeps the page's own `<img src="data:image/svg+xml…">`: the saved file's policy
  (`SAVED_PAGE_POLICY`) allows no script, and an SVG shown as an image runs none.

## TikTok video cards, 2026-11-28 (4.114.0)

A new page-world tap, on tiktok.com (`src/lib/tiktok.ts`, browser-guard `pageResponses`), reviewed by four
reviewers with each finding checked again before fixing:

- **On demand only.** The tap starts when a trusted hover finds a TikTok video without a file, each video
  keeping it on once, and stops 120 s after the last, on `pagehide`, and when the overlay unmounts (the site
  turned off, the tab resting): it once outlived a turn-off by up to 120 s (fixed before merging;
  `tests/browser-tiktok.mjs` checks the page's `fetch` is native at once after). A page can make the browser
  send trusted hovers (scrolling under a resting pointer); what that buys it is the tap, as on Instagram.
- **Fixed (browser-guard, any app): taps stopped out of order.** `tapPageResponses`'s stop put back the
  `fetch` it had wrapped even when another tap had wrapped it since, so two taps of a frame stopped first to
  last left the first's wrapper installed for good. It now restores only its own wrappers and, once stopped,
  hands nothing over (`packages/browser-guard/test/page-responses.test.mjs`).
- **Page input.** The tap's answers, the page's own fetches it reads, the rehydration script and the DOM are
  the page's: ids must be 15–20 digits, handles `[\w.]{1,30}`, every address https on TikTok's hosts
  (`tiktok.com`, `tiktokv.com`, `tiktokcdn(-us|-eu).com`) with no user or port, counts safe integers, dates
  2016 to tomorrow; at most 200,000 values of an answer are walked and records are built field by field. A
  page can still name another of TikTok's files for a video it shows: it would be the page's own video.
- **What TikTok sees.** The card's preview in the page plays the file as a plain `<video>`: TikTok's cookies
  and the page as Referer, as its own player asks. The extension's window asks anonymously, as for any card.
- **Left open.** Live TikTok never tried (TODO.md); the first answers, sent before a hover, are not read.

## Deep review fixes, 2026-11-22 (exports)

- **Fixed (N2): Markdown exports carry Obsidian properties, page text kept inside them.** A title,
  byline or address is the page's to choose, and YAML front matter is read by programs (Obsidian, the
  cs-learning hub's tags): each value is one double-quoted line, `"` and `\` escaped, line breaks and
  characters YAML can't hold made spaces, capped at 500 characters before escaping, so a title holding
  `\n---\nevil: 1` can't end the block or add a key (`frontmatter` in `src/lib/library/export.ts`;
  `tests/exports.test.mjs`). No `tags` key is written.
- **Fixed (N1): file names keep every script; direction marks are taken out.** `fileName`
  (`src/lib/library/export.ts`) replaces only what a file system or an Obsidian link forbids, and
  also the bidirectional controls (U+202A–E, U+2066–9, U+200E/F), which could show a name's end as
  another extension.

## Deep review fixes, 2026-11-22 (security)

From `/mnt/project-files/evaluations/deep-review-4.101.0.md`, section 5 (branch `claude/review-security`):

- **Fixed (S1, medium): the phone capture server's yt-dlp ran on local-network addresses.** `/api/media`,
  `/api/ytdlp` (GET and POST) now hand yt-dlp only an address whose name resolves to public addresses,
  the check every other fetch there makes (`public_web_address` in `mobile/server.py`; before a
  Captures folder is made). Left open: yt-dlp's own redirects and follow-up requests are past the
  check (a loopback proxy applying `is_public` would close it); `mobile/README.md` says so.
  `tests/mobile-server.test.mjs`: loopback, private and `[::1]` refused with 403 and the stand-in yt-dlp
  never run.
- **Fixed (S2, low): trusted state was in `chrome.storage.local`, which content scripts can write.**
  `chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' })` is accepted by Chromium
  here, but it closes the whole area, and the page's panel reads and writes `storage.local` for every setting. So the site list and the Reader's
  extension id are kept in IndexedDB of the extension's origin (browser-guard `trustedStore.ts`, out of
  content scripts' reach), mirrored to `storage.local` for display; the first read takes over the old
  value once. `siteActivation` reads and writes only that store, and its start rewrites the mirror. The
  reader id is taken from `panel.html` alone (`reader-id` message, `fromExtensionPage`); the page's queue
  no longer offers **reader id** (its disabled **reader** says to set it in the extension's window's queue). The queue stays the page's to write: the worker goes only to a web
  address a step leads to (`stepQueued`, `webUrl`). Where the worker has no IndexedDB, `storage.local`
  as before. Tests: `tests/browser-activation.mjs` (a site written into `storage.local` is not turned on
  after a restart), `tests/browser-link-queue.mjs` (an id written there is not asked; a `chrome://`
  link in the stored queue is not gone to). browser-guard RULES.md 1.6.
- **Fixed (S3, low): Archive X's Retry could be decoyed by a post.** `retryButton` skips the error words
  inside `article` or `[data-testid="tweetText"]` and tries every match; a banner still up after every
  Retry ends the run as `ended: 'error'`, said in the status and the file named `x-<name>-partial`
  (`xArchive.ts`, `PageActionsContext.tsx`; `tests/browser-x-archive.mjs`, a decoy post and a banner that
  stays).

## Deep review fixes, 2026-11-22 (undo)

- **The undo row (F2) acts on the user's click alone.** "undo" under the panel and in the queue
  (`src/components/Undo.tsx`) checks `isTrusted`, as go to tab does; the panel's shadow root is closed
  besides. What it puts back is what the tab held when the user removed it (a detected item, a saved item
  at its place, the blocked addresses, the queue's links): nothing a page names. The list of what × removed
  shows addresses only, as links with `noreferrer`: nothing of theirs is loaded. `tests/browser-undo.mjs`
  clicks undo from the page and sees nothing come back.
- **The Instagram engine no longer wraps fetch and XMLHttpRequest in the isolated world (F11).** They never
  saw the page's requests, only the content script's own (Save page's), whose answers they then searched for
  media. Gone; the PerformanceObserver stays (`NetworkInterceptor.ts`; `tests/network-interceptor.test.mjs`).

## Deep review fixes, 2026-11-22 (queue)

- **Fixed (Q4): the page and the worker both wrote the queue.** The page (its field, + this page, ×,
  clear, import) now only asks the worker (`'queue-change'`: add, drop, clear; `background.ts`), which
  makes every change in turn (`changeQueue`); a drop is one write of the queue and where it is at.
- **Fixed (Q5): no length cap on queued addresses or pictures.** The worker keeps no address over
  2048 characters, leaves out a picture's address over that, and cuts titles to 160 (`fitLink`,
  `src/lib/linkQueue.ts`), whatever a page or a file handed it.
- **Fixed (Q2): the window's Queue with no followed tab moved the window itself.** `'queue-next'`
  from `panel.html` without a numeric `tabId` does nothing now (it fell back to the window's own
  tab), and the window's next, prev, reader and links are off then.
- **Fixed (Q3): reader asked the clipper about whatever page the tab ended on.** `loaded` counts only
  a load begun after the link was asked for, and the clipper is asked only while the tab's address is
  the queued link's; otherwise the queue says the Reader wasn't asked. (A redirect is left too.)
- **Fixed (Q6): the reader's note showed beside the button in every tab of every site that is on.**
  Only where the queue is open now.
- **Fixed (Q1, Q8, Q9; not security):** what isn't queued is said; room is made by dropping seen
  links; the queue exports and imports (JSON, Markdown). An imported file's links go through
  `webUrl` and `fitLink` as any other. Tests: `tests/browser-queue-review.mjs`, `tests/link-queue.test.mjs`.

## Deep review of 4.101.0, 2026-11-22 (4.101.1)

The whole review (design, features, the queue, security, memory, and the grid app and cs-learning hub
beside the extension) is `/mnt/project-files/evaluations/deep-review-4.101.0.md`, in the project's
shared files. What it found here, against the owner's standing requirements:

- **Fixed in 4.101.1 (M1, medium): turning a site off left its page action running.** Archive X,
  Save page with lazy loading and Save slides went on scrolling, clicking and seeking a page of a site
  that was off, and Archive X downloaded at the end. They stop with the panel now and save nothing
  (`PageActionsProvider`'s lifetime; `tests/browser-turn-off.mjs`).
- **Open (S1, medium): the phone capture server runs yt-dlp on local-network addresses** that every
  other fetch there refuses (`mobile/server.py`'s yt-dlp route).
- **Open (S2, low): the site list, the queue and `readerExtensionId` are in `chrome.storage.local`,
  which content scripts can write.** A compromised content script could turn sites on or point
  **reader** at another extension.
- **Open (S3, low): Archive X takes a post that says "Something went wrong" for X's error banner**,
  so the real banner is not retried.
- **Memory (section 6), on `claude/review-memory`:** cards draw the smaller copy, not X's 10 MB
  originals (M2, `MediaCard.tsx`); the engine's list and `sourcePages` keep the newest 2,000, never
  what the last scan found, so a scan no longer sends everything the tab ever found (M3, P2 below;
  `GalleryEngine.keepNewest`); the library writes only the lists that changed (M4, P3 below); X's
  in-page video store keeps one file per video, capped, read from its tail (M5); Archive X keeps only
  the last page's posts (M6); Instagram's `MediaCollection` caps its maps, and the page's resource timings
  are no longer cleared (M7, L6). Still open: a scan still sends its capped list whole and compared
  by JSON (the rest of P2), and the detected list mounts every card (M8).
- **Still open from 4.98.1 (fixed since: "Deep review fixes, 2026-11-22 (queue)", above):** the queue's two writers, the window's Queue with no followed tab, the
  reader asked without checking the tab, and no length cap on queued addresses (Q2 to Q5 in the
  review). Past 200 links a new one is dropped without a word (Q1).
- **4.103.0:**
  - **New, to know: Save chat reads the page's selection, and asks before it reads** (`chatStart`, `src/lib/chat/extract.ts`; `PageActionChoices`, `src/components/PageActions.tsx`).
    - When the user chooses Save chat, it reads the page's text selection and the chat's scroll position to find where to start. It only reads the selection (`getSelection()`) and writes nothing into the page.
    - The answers act only on the user's own click (`isTrusted`; in the real build the panel's root is closed). A click made up by the page answers nothing; this is tested on the test build's open root.
    - Escape cancels only when pressed on the answer buttons, and it is stopped there. No listener is added to the page or to the panel's root.
    - When the question shows, **here** takes the focus inside the panel, but only when the tab is focused and nothing on the page holds the focus. The page then sees the focus on the panel's host, as it does for any click in the panel.
    - The start message's first words are read in a `DOMParser` document, which loads nothing (tested).
    - From a message on, the chat is scrolled less than before: not to its top. Older turns load only when the start is the oldest one loaded and the site's own loader fires, and those turns are not saved.

## Archive X, 2026-11-21 (4.99.0)

- **New, to know: Archive X scrolls X's page and presses its Retry** (`archiveX`,
  `src/lib/xArchive.ts`), from the user's click on a page action in the panel (closed to the
  page). Both are made by script, so X can tell they are no person's hand, as with Save page's
  scrolling and Save chat's menus. It sends nothing itself and writes nothing into the page: no
  attribute on a post, no element, nothing in the site's storage; what it read is kept in the
  content script. X loads the rest of the list itself, which is the point of it.
- **The video store is the page's to write.** `tw-interceptor.js` keeps the video files in a
  hidden textarea of the page, so the page decides its lines. The archive takes only lines that
  are `https://video.twimg.com/….mp4` (tested with another host and a `javascript:` line), and
  everything it reads of a post goes into a JSON file, which the import reads field by field
  (`fromJson`, web addresses only).
## The queue of links, review of 4.90.0–4.98.0, 2026-11-21 (4.98.1)

- **Fixed in 4.98.1: the queue's pictures were asked for on every site it showed on.** A queued
  link's picture (named by the page it was added from) loaded beside the on-page button on any
  site that is on, telling the picture's site what was queued and that the user was there.
  `linkPicture` (`src/lib/linkQueue.ts`) now loads a picture in a page only from the page's own
  origin (and YouTube's thumbnails on YouTube), as cards do.
- **Fixed in 4.98.1: a public page could have the extension's window ask the local network.** A
  picture a page named (a router's address) loaded in the window's queue on a tab with no web
  page, where the window's local-network block is off. The window now loads no local picture
  unless the tab shows that same local origin.
- **New, to know: the queue moves the tab, from a content script.** The worker's `'queue-next'`
  (`src/background.ts`) takes a step or an address from any of the extension's senders; it goes
  only to a link already in the queue, and only the sender's own tab moves (the window names its
  tab, and only `panel.html` may). A page can't send it; the queue's buttons are in the closed
  shadow root, so a page can't press them either.
- **New, to know: **reader** asks another extension.** `readQueued` sends
  `{ action: 'enterReader', tabId }` to the extension whose id is `readerExtensionId` (Obsidian Web
  Clipper's by default, `linkQueue.ts`): it tells that extension the tab's id and nothing else.
  Still open: it asks once the tab has loaded or after 30 s, without checking the tab is still on
  the queued link.
- **Still open, low:** ⋯ → Queue in the window while it follows no tab sends no `tabId`, and the
  worker falls back to `sender.tab`; the queue is written by the worker (in turn) and by the page
  (drop, clear, add) directly, so two at once can overwrite each other; queued addresses have no
  length cap (the list is capped at 200).

## go to tab, 2026-11-21 (4.98.0)

- **New, to know: a card's go to tab switches the user's tabs.** The worker's `'go-to-tab'`
  (`src/background.ts`) takes a web address from any of the extension's senders, content scripts
  too, and brings forward an open tab of that page or site. A page can't send it (only the
  extension's scripts can), but it can click the buttons of its in-page panel: `GoToTab`
  (`src/components/MediaCard.tsx`) acts only on an `isTrusted` click, tested in
  `tests/browser-this-page.mjs`. It opens no tab and loads nothing, so no site learns of it;
  the page left sees only that it was hidden, as when the user switches tabs.

## Save chat's times, 2026-11-20 (4.82.0)

- **Fixed: a page's `datetime` could write lines and HTML into the saved Markdown.** A message's
  time went into its heading of the `.md` as the attribute held it: with line breaks or `<…>` in
  it, the page chose lines of the file (a heading, raw HTML a Markdown viewer may render). Now
  every time is one line of at most 40 characters (`stamp`) and the heading is escaped like any
  text of the page (`escapeText`); `tests/browser-chat.mjs` holds a `datetime` made to do it. The
  HTML export always escaped it.
- **New, to know: Save chat presses the page's own menu buttons** on ChatGPT-shaped pages, to read
  each reply's time (`timeInMenu`, `src/lib/chat/extract.ts`): a `pointerdown` on the reply's
  "More actions" button, then an `Escape` keydown. Both are made by script (`isTrusted` false), so
  the site can tell its menus were opened and not by a person's hand, as it already could of the
  folds Save chat opens. It happens only inside a Save chat the user started, sends nothing
  itself, and presses no item of a menu (tested: no click at all on that page). What the menu
  says goes into the file as text, cut and escaped as above.

## The build for Orion on iOS, 2026-11-20 (4.81.0)

`npm run build:orion` (`scripts/orion.mjs`) is for a browser whose extension APIs are partial and
which nobody here has run. What that leaves open, against the owner's standing requirements:

- **Nothing on sites that aren't on: holds.** The build has no `content_scripts`; a site's scripts
  are put into a page only after the worker finds its host in the stored list
  (`tests/orion.test.mjs`: no script into another site's tab, or after turn off).
- **Open: cookies on the popup's pictures.** The rule taking `Cookie` and `Set-Cookie` off the
  extension page's image and media requests (`anonymousMediaRule`) needs
  `declarativeNetRequest`. Where Orion lacks it, or ignores `initiatorDomains` (as Safari did
  before 26), pictures listed in the popup are asked for with the site's cookies, whatever WebKit's
  own cross-site blocking leaves. The worker reports the failed install and the popup lists the
  missing API with that consequence, but the pictures are still shown. To decide once it is
  measured on a phone: load them through the worker (`credentials: 'omit'`, as blobs) there.
  The block on local-network media in the extension's page depends on the same API.
- **Open: who may turn a site on.** The worker takes that request from `panel.html` only
  (`fromExtensionPage`: `sender.url`). If Orion gives a popup's messages no `sender.url`, turn on
  fails (safely) and the popup says "Failed"; it must not be loosened to any sender.
- **Not measured:** every check of `packages/browser-guard/PENTEST.md`, in Orion.

## Page capture on a phone, 2026-11-17 (4.61.0)

`mobile/server.py` is the project's first server that listens on the network and fetches what
it is asked to, so it is reviewed as one (`mobile/README.md`, "What the server does and doesn't").

- **Who may ask:** every `/api/` request carries a token (header `X-Token`, or `token=` on a link
  the phone opens to download), compared in constant time. A phone gets it by typing a pairing code
  the server prints: 8 characters of 32, one device per code, five wrong tries or ten minutes and a
  new one. No cookie: another page can't ride on it. A POST whose `Origin` is not the server's own
  is refused (another site's page can't pair or save in the phone's name).
  **Found and fixed in 4.62.1** (the offline and low-power evaluation): a token file left empty,
  blank or zeroed (a power cut just after it was first written, not synced) made the token `''`,
  which a request with no token matched: the whole API open to the network. Only a well-formed token
  is taken from the file now, a damaged one replaced (written `0600`, synced, renamed into place), and
  an empty token matches nothing (`tests/mobile-server.test.mjs` fails on the old code).
  `packages/browser-guard/RULES.md` 3.6.
- **What it fetches:** http(s) only; never this machine or its network, every address a name
  resolves to checked and the connection made to the address checked (no DNS rebinding between),
  each redirect through the same handler. **Found and fixed while writing it:** `build_opener()`'s
  default handlers read `file:` addresses, so `/api/fetch?url=file:///etc/passwd` answered the
  server's own files to anyone with the token. The opener is now assembled from http(s) handlers
  alone, and `open_url` refuses any other scheme first (`tests/mobile-server.test.mjs` fails on the
  old code). `packages/browser-guard/RULES.md` 4.3b.
- **What sites learn:** a phone Safari's user agent, no cookies (no jar), a Referer only for a
  page's own files. The site sees the computer's IP address. The server logs paths, not queries
  (the addresses captured, and the token on a download link, stay out of its output).
- **What it writes:** only under the Captures folder: `Captures/<site>/<name>`, each part cleaned of
  separators, control characters and leading dots (`../../x`, `.hidden` tested), written beside its
  place first, never over a file that is there. 200 MB per page, its length given first (no chunked bodies); an empty one is refused.
- **On the network:** over plain http the token and pairing code cross the Wi-Fi readable. With the
  hub's certificate (the suite's convention: this computer's name, refused if the certificate is the
  home computer's copied or is for another name) it serves HTTPS only and refuses any other `Host`;
  when the hub's folder is there but unusable it says why and listens on 127.0.0.1 only.
- **Read in the hub** (4.63.0): the copy's policy allows a font from whoever serves it
  (`font-src 'self'`, for the reader's typeface), and nothing else is loosened. Nothing of the page
  runs anywhere: tabs and "show more" become `<details>`, which need none. Videos it links are kept
  beside it in Captures and linked relatively, so the hub plays them from itself; the hub's own
  policy (`CSP_RAW`) is unchanged and was checked word for word against a capture
  (`tests/browser-mobile.mjs`, `inTheHub`).
- **Every part, and Run scripts** (4.66.0): the page's scripts run in headless Chromium on the
  computer. That browser connects nowhere itself: every request goes through `browser_fetch` (the
  same guard, pinned address, no cookie), WebSockets are closed, service workers blocked, and its
  proxy is a closed port with no loopback exception (`packages/browser-guard/RULES.md` 4.3c). Until
  4.66.0, Run scripts let the browser fetch for itself (`route.continue_()`), checking the name
  first: a name that resolved again to a local address in between, or a WebSocket, was not
  stopped. What remains: the page's scripts run (a site's analytics see a visit from the
  computer's IP, as Run scripts always did), and a hostile page meets Chromium itself, so keep
  Playwright's Chromium updated. The presses are only in the page (never a form, never a link
  that leaves it; a navigation is stopped), at most 60 in 45 seconds; 100 MB a file, 500 MB a
  page; a recording is kept 15 minutes, three at most, then deleted.
- **Replay** (4.72.0, with ReplayWeb.page installed): the archived page's scripts run in the phone's
  browser, on port 8766, an origin with nothing of the app's (no token, no saved pages, no `/api`):
  it answers the player, ReplayWeb.page's two files and a WACZ by ticket (random, 12 hours, only a
  `.wacz` inside Captures, symlinks resolved). Its policy keeps requests on it; ReplayWeb.page's own
  policy for replayed pages allowed `ws: wss:` (a replayed script could open a WebSocket anywhere,
  the home network included) and is narrowed as it is served; another version is refused rather
  than served unchecked. Left: a replayed page's script could still use WebRTC (no policy covers
  it) to reach a STUN server, from the phone; anyone who reads a replay link (its ticket) can read
  that one archive for 12 hours, on the network the server is on.
  **Found while building it:** a WACZ written with zip64 records (`force_zip64`) loaded in
  ReplayWeb.page 2.5.4 but found no page in it; written without them (an archive is under 500 MB),
  and the page entry dated as the page's own record, it replays.
- **Limits** (4.61.1, `SUITE.html` section 7 in cs-learning): 32 connections at once, 8 from one
  address; a new pairing code after 5 wrong tries of it, an address with 10 wrong tries in 10 minutes
  refused (429). **Still open:** the suite asks for the pairing code to be used in a key exchange
  bound to it (a PAKE), so that someone who watches the pairing learns nothing; here the code is
  sent and a long-lived bearer token comes back, which is sound only over TLS (the hub's
  certificate). Unpairing is all or nothing (delete the token file).
- **The app:** its own CSP (inline script, no outside script or style; connections anywhere, for a
  proxy); a capture is shown in a frame with no scripts (sandbox, the copy's own CSP inherited).
  A thumbnail is fetched through the server, so the site never sees the phone. **Still open:** the
  app's page and token live in the browser's storage for its origin; anything that can run script
  there has the token. Nothing but the app's own file is served at that origin.

## The page theme, 2026-11-13 (4.57.0)

- **What it reads:** the page's computed background, text and link colors and font-family, only
  on a site turned on and only while the theme is chosen. No request, no element or attribute
  written to the page; the closed root hides the result. The font is the page's own, already loaded.
- **What a page can do with it:** choose the colors. They are parsed as `rgb()` numbers and used
  only as colors, and `pageTheme` moves them until text keeps 4.5:1 and the ink 3:1
  (`theme-contrast.test.mjs`, hostile pages included), so a page can't make the panel unreadable
  that way. The font name is cut to 200 characters and set as a CSS variable's value.
- **Still open:** the surface is glass (0.8): text contrast is measured against the page's
  background color, not against a picture that may lie behind the panel. A page can also make the
  panel look like itself, which is the theme's point: anything that must not be mistaken for the
  site's belongs in the extension's window.

## Saved items' links, 2026-11-12 (4.56.0)

New: a page (on a site turned on, option **Check saved items' links**, on by default) can give a
saved picture that has no link the page its thumbnail links to, with no click (ThumbnailSaver
`useLinkCheck` → model.ts `link`). That is page input acting without the user, which the owner
asked for. Bounds: only an item whose exact address the page shows (a page could already show any
media); only a link one picture of the page leads to; only http(s); never a page another saved
item is (checked in the saved list and the archive, `background.ts` `linkTaken`), so no item is
merged into or replaces another; Instagram's items never. An item that has a link is only
*offered* another (`linkSuggestion`), switched by the user's click on the card, in the extension's
own UI. A hostile page can at worst give an unlinked item a wrong link, which the card's ⇄ offers
to undo the next time the right thumbnail is seen, or the user edits away by switching. Nothing new
goes into the page: the check reads the DOM the overlay already reads, and looks up the tab's index.

## find source everywhere, Reels tab and stories, 2026-11-10 (4.51.0)

The page-world tap (4.32.0) now also runs on the Reels tab and on stories while the Instagram
panel is open there, and while a find source searches a picture. Same limits as before: only an
`instagram.com` host turned on, only the sender's tab and frame, only while the panel is open,
put back after; answers are page input, of which only https Instagram CDN addresses, shortcode
letters, and for a story an account name of `[\w.]{1,30}` and a pk of digits given as a string are
kept (`cdnLookup.ts` `pageOfMedia`). A page forging an answer can at most put a file it showed
under another of its pages, or name a wrong post for a find; it could already show any media.
While tapped the page can tell `fetch` is not native, now for as long as the panel is open on
those pages (P8, still open). The username guess from the page's scripts is gone: it named the
viewer's own account to the list as an item's author.

## find source, 2026-11-06 (4.33.0)

The button adds no new reach: a photo's post is decoded locally; a video's search only puts
its asset key on `sourceSearch`, which widens what 4.32.0's tap takes (still only videos of
those assets, only while the panel is open on an Instagram site turned on). The search is
the user's click (a button in the closed shadow root or the extension's window); a page
can't add assets to it. A forged answer can at most name another post for that video,
which then becomes the saved item's source; its media stays the same.

## Page-world tap on Instagram, 2026-11-06 (4.32.0)

What re-dl's lookup of a reel's post adds, checked against browser-guard's rules:

- **Presence (1.1, 1.1b):** the page's `fetch` and XHR are wrapped only on an Instagram
  site turned on, only while the panel is open and a saved video from a file waits, and
  put back after (`tests/browser-instagram-api.mjs` checks both ends). While wrapped, the
  page can tell (`fetch` is not native), as on X, where it always is (P8, still open).
- **Names (2.5):** the event between the worlds is 20 random letters per tap; nothing fixed
  is added to the page (no element, global or id).
- **Who can ask (2.7, 3.1):** the worker injects only into the sender's own tab and frame,
  only an `instagram.com` host that is on, only under a name of the tap's form.
- **What comes back (3.4, 3.5):** answers are page input: only JSON strings up to 8 MB, only
  https Instagram CDN addresses and shortcode letters, only videos whose asset id a saved
  item already has. A page forging an answer can at most offer another address for that
  saved video, which the user then replaces by a click; it could already show any video.
  A page stopping the tap (firing the name without text) only stops the lookup.
- **Still open:** the Instagram engine's isolated-world `NetworkInterceptor` "Network Body"
  path reads only the content script's own requests (dead on Instagram); answers the page
  got before the tap (the first page's embedded data) are not read.

## Review of 4.16.2–4.25.0, 2026-10-29 (4.26.0)

Five branches (keen-shannon, vibrant-ptolemy, upbeat-darwin, intelligent-mccarthy,
project-thread) merged into `main` in a week; this reviewed what they changed for
security and privacy, correctness, and how well the docs, tests and process held, in
three passes, each finding checked against the code (and measured where it could be).
No high-severity security regression; two data-loss bugs, one regression, and a local-network leak a test that couldn't fail had hidden.
**This section's "Still open" is the one current list**; the older sections' lists are
history, each item either fixed (marked) or carried here.

### Fixed in 4.26.0

| | What was wrong | Found by | Fix (test that fails on the old code) |
|---|---|---|---|
| **Data loss** | re-dl **replace** merged the whole detected copy into the saved item, its link too: when the scan had linked the picture to another saved item's page (an author's), the item took that id and the other saved item was dropped | Reading `refresh` against 4.17.0's links on every scan | `refresh` takes URLs and size, never `linkUrl`, `sizeGroup`, `sizeRank` (`library.test.mjs`) |
| **Data loss** | Pictures sharing a link (an album in one `<a>`, an author's page as every card's most-linked) were each "that page's item": saving three kept one | Same | A page several images link to in one scan is none of theirs (`GalleryEngine.scanPage`; `browser-thumbnail-links.mjs`) |
| **Local network** | A name's final dot (`localhost.`, `nas.local.`) passed `isLocalHost` and every DNR pattern; the browser resolves it alike | Reading the checks | Dot stripped / allowed (`guard.test.mjs`) |
| **Local network** | yt-dlp ran on the sources a page's player named with no `reachableFrom` check: a public page could point it, outside the browser's protection, at the router | Tracing every yt-dlp entry point | Unreachable sources refused and logged (`background.ts` `findDirectUrls`) |
| **Local network** | Save page, refused a local address by the worker, fetched it from the content script instead: the router was still asked for a public page, while the guard log said "refused" | `browser-guard-log.mjs`'s router check, once it could fail | No in-page fallback for what `reachableFrom` refuses (`savePage.ts`) |
| **Regression (4.16.2)** | An IPv6 site (`[::1]`) turned off kept its scripts: ids were split on `:` | Stand-in | `hostOf` keeps bracketed hosts (`guard.test.mjs`) |
| **Referer** | A link Ctrl+clicked through the panel was followed with `window.open`, losing `rel=noreferrer` / `referrerpolicy` off `_blank`, and skipping the page's own handler (a router, a lightbox) | Reading 4.19.0 | `link.click()`: a plain click the browser and page handle as theirs |
| **Mac** | Control+click is the Mac's right click: through the panel it opened the menu and clicked nothing (the owner, on Brave) | The owner | Over the panel, while seen through, the menu is stopped and what is under it gets a plain click (`browser-clicks.mjs`, a Mac reported over CDP) |
| **Listeners** | Turning a site off left `replaceable`'s document listener and the `deactivate` listener behind (RULES 1.5) | Reading | `replaceable` returns its remover; `mountPanel` uses it |
| **Toolbar** | The toolbar button asked `permissions.request` in the worker's click; Chrome refuses one without a gesture *even for access it has* (measured), and a worker click may not count | Measured in the worker | Access granted at install is checked (`contains`), asked for only if withheld (`guard.test.mjs`) |
| **Freeze** | A re-dl keyword `[n][n][n]…` compiled to `\d+\d+\d+…`: 5 s on 60 digits, every render | Measured | A run of `[n]` is one `\d{k,}`; patterns compiled once per list |
| **Grouping** | One URL many images offer (a shared fallback) chained them into one "image" (one card, × blocked all); the chain walk had no path compression | Measured, 3000 images: 206 ms per publish | A URL images with different offers share joins none; paths compressed (`browser-image-sizes.mjs`) |
| **Full size** | `?width=400&format=webp` became `&format=webp` (a broken URL), now every size's "largest" | Reading | Only size parameters go, the rest as written (`image-sizes.test.mjs`) |
| Small | `migrate` threw on a library without `saved`; a malformed `data-src` threw in Save page; the window's **reconnect** did nothing after the port's 30 tries; `guard-log` listener without a sender check | Reading | Each fixed |
| **Tests** | `browser-guard-log.mjs` took its router baseline after the save; `browser-clean-copy.mjs`'s `.catch` returned the expected value: neither could fail. The version test took `4.16.10` for `4.16.1` | Audit | Fixed; the newest changelog entry must be the version |

Checked and sound: `guard-code` (own-extension only, six files, `^\w+$` names; public
code), guard lines rendered as text in the closed root; image sizes and link scans fetch
nothing and keep `http(s)` only; imports validate every URL and take typed fields only;
re-dl links `noopener noreferrer`; the agent port's name and sender checks;
`extensionHost()` equals `runtime.id` on Chrome, so the cookie and local-network rules
still match; no new permission or `content_scripts`. **Measured:** the window's `<video>`
and poster requests send no Referer or cookie (the suspicion that media elements ignore
`referrerPolicy` and leak `chrome-extension://` holds for the attribute, not the result).

### Still open (the one current list)

Security and privacy:
1. **Downloads carry the site's cookies** (`chrome.downloads.download`, since before
   4.16): a CDN learns who downloaded. Measure whether a session DNR rule (resource type
   `other`, initiator the extension, `TAB_ID_NONE`) strips them; else download through
   `fetchForPage` and a blob.
2. **A page can plant a size no browser loads** (a huge `srcset` width, `data-full`): **+**
   saves it and the window shows it first, so the site sees which visitors run the
   extension (by IP; no cookie or Referer).
3. The on-page button's quick actions can be covered (harmless to trigger); the fixed
   `ig-rb-ext:replace` event name lets a turned-on page detect the extension (rule 2.5).
4. The guard log misses what the extension window starts (downloads, yt-dlp from a window
   card log to the window's own tab, which shows no guard log).

Correctness:
5. A detected item keeps a link a later scan withdrew (`collect` never empties a field):
   the per-scan shared-link rule can't take back a link from an earlier scan.
6. **+** on the page and the detected list can save different files of one image (**+**
   skips "prefer full size" and the scan's full-size link).
7. A re-dl keyword can't hold a comma (`w_400,h_300`); `[n]` alone matches any digit.
8. Thousands of saved items: every keystroke in re-dl's keywords writes storage and
   renders every row; "Choose items" remounts every card.

Process (see also TODO "Where things stand"):
9. **No CI**: tests run only when the merging agent runs them, and `main` isn't
   protected. The fix is the owner's call (a GitHub Actions workflow running `npm ci`,
   `npm test`, and `test:browser` after `npx playwright install --with-deps chromium`).
   *Partly fixed (claude/review-ci): `.github/workflows/test.yml` runs `npm ci` and
   `npm test` on pushes to `main` and pull requests; the browser suite is not in CI yet
   and `main` is still not protected.*
10. Merged remote branches linger (keen-shannon, vibrant-ptolemy, upbeat-darwin,
    intelligent-mccarthy, project-thread); agents starting on one start 18–23 commits
    behind. Deleting them is the owner's call.
11. Safari is shelved but its paths remain in the worker and browser-guard, with two
    skipped tests (one hides a failure: the stand-in lacks `tabs.sendMessage`).
12. The production toolbar path (turning a site on from the toolbar button) has no test:
    Chromium here has no hook to click it.
13. browser-guard's pentest tools `pageSees`, `watchFromPage`, `coverPage`, `fakeInput`,
    `toldSomething` are used by no test, so the "not turned on" check covers fewer
    surfaces (elements, fonts, `fetch`) than the owner's requirement names (listeners,
    mutations, requests).
14. **An intermittent failure in `browser-features.mjs`** (line ~273): the saved list's
    menu item "Choose items to export…" kept re-rendering for 30 s, so it couldn't be
    clicked. Seen 2 times in 13 runs while preparing 4.26.0, both right after full
    builds, never on demand afterwards; 0 in 4 runs of 4.25.0, and 0 in 3 with all of
    4.26.0's source on 4.25.0's tests. Something re-renders the in-page saved panel in a
    loop now and then: find what (a uiState write, a sync echo) before calling it a flake.
    Another, seen once (2026-11-09, a full run on 4.47.0 with a second browser running
    beside it): `browser-instagram-auto.mjs` timed out at its line 53, waiting for the auto
    menu's "Auto-detect" after clicking **auto**; 10 of 10 alone afterwards, 6 of them under
    CPU load. Menus closed on any scroll inside the panel until 4.48.0 (`Dropdown.tsx`), but
    that test's list has two cards and doesn't scroll, so it isn't known to be the cause.

## Safari, review of the port, 2026-10-23 (4.17.0)

Safari's support checked API by API against MDN's browser-compat-data (2026-10-22), and
its regex and native-messaging limits against Mozilla's DNR tests and Apple's forums.
Nothing has run in a real Safari: these were found by reading, and each fix has a unit
test with a Safari stand-in. The security side is browser-guard's RULES.md §6.

### Would have broken in Safari, fixed before it ran there

| | What | Fix |
|---|---|---|
| **Network rules** | Every rule named the extension's own requests `initiatorDomains: [runtime.id]`; Safari's requests carry its origin's host, a UUID new at every launch (Firefox's too). The cookie rule, the local-media block and the clean copy's header rule would have matched nothing | `extensionHost()`, worked out at each start (session rules only) |
| **Network rules** | The local-network patterns used `|`, `{1,3}`, `(?:` and `\d`, outside WebKit's content-blocker regex: Safari refuses such rules, leaving no block | 23 patterns in the shared subset; a unit test keeps them there and checks they agree with `isLocalUrl` |
| **Network rules** | The cookie rule removed `Set-Cookie` from answers: Safari has no `responseHeaders`, and would refuse the rule, `Cookie` removal with it | Left out in Safari; the rest of the rule stands (open, below) |
| **Network rules** | The clean copy's header rule used `tabIds`, which Safari doesn't have | Left out in Safari; the initiator narrows it |
| **Network rules** | `initiatorDomains` came in Safari 26: older, the rules meant for the extension would be refused or hit every page | The Safari manifest needs 26 (`strict_min_version`) |
| **Worker** | `windows.onBoundsChanged.addListener` at start: not in Safari, so the whole worker would have stopped | Only where it exists |
| **Downloads** | No downloads API in Safari | The file opens in a tab |
| **yt-dlp, Python** | Native messaging reaches only the extension's own app in Safari, whose Xcode-generated handler only echoes what it's sent (with no request id): every request would have hung until its timeout | Refused at once in Safari ("not installed"), menu items left out, `nativeMessaging` not asked for |
| **Site access** | Safari grants host access per site at the user's word: turning a site on registered scripts that would never run | Asked in the user's click (toolbar, window), the site staying off on a no |

### Checked and sound (by reading)

- Content scripts in an isolated world, closed shadow roots, `isTrusted`, `sender.id`
  checks, ports, `storage.session`, registered scripts in the `MAIN` world (X), the
  worker as a module: all in Safari 16.4 or earlier.
- Safari's per-launch UUID keeps pages from fingerprinting the extension by its URL;
  it has no web-accessible resources to probe in any case.

### Still open

1. **Nothing has run in Safari.** PENTEST.md §8 on a Mac before telling anyone it works.
2. **Cookies set on the window's pictures:** Safari can't strip `Set-Cookie`; whether its
   cross-site cookie blocking covers an extension page with host access is unmeasured.
3. **The library across Safari launches:** IndexedDB in an origin that changes per
   launch; unconfirmed whether it stays.
4. **Private windows** (Safari and Chrome, when the user allows the extension there):
   what they may leave in the library is undecided.
5. **WebKit has no Local Network Access restrictions**: public pages already reach the
   local network blind in Safari; the extension's checks (4.3) are all that stop it
   reading answers.

## browser-guard, review of the package, 2026-10-21 (4.16.2–4.16.3)

The extension's security code moved into `packages/browser-guard` (4.15.0) as copies;
4.16.2 made the extension import it, and this pass gave the package its own tests.

### Broken, and fixed

| | What broke | How it was found | Fix |
|---|---|---|---|
| **Local network** | `isLocalHost` ran its IPv6 range checks on every hostname, and `parseInt('fd00.com', 16)` is `0xfd00`: a page on `fd00.com`, `fe80.net`, `ff00.io` … counted as a *local* page, so `reachableFrom` let the extension fetch `http://192.168.1.1/` for it, and the window's local-media block was lifted while it showed one | Reading the function while adding the spec's ranges | IPv6 checks only for a host with a colon (4.16.3). `guard.test.mjs` fails on the old code |
| **Local network** | Carrier-grade NAT (100.64.0.0/10, Tailscale's devices), benchmarking (198.18.0.0/15) and the IPv6 documentation ranges counted as public; the Local Network Access spec counts them local | Comparing with the spec's table | Added to `isLocalHost` and `LOCAL_URL_PATTERNS` (4.16.3); a test checks the DNR patterns and `isLocalUrl` agree on every case |
| **Replacing a copy** | `replaceable` left a replaced copy's document listener behind, so after an extension reload the event ran that copy's `remove` a second time (the extension guarded against it; other users of the package wouldn't) | The package's browser test | `remove` runs once and takes its listener with it (4.16.3) |
| **Copies** | The extension kept its own copies of the package's code; they had drifted (X's script id) and the browser tests checked the copies, not the package | Comparing the two | The extension imports the package (4.16.2) |

### Checked and sound

- The page host is closed, zero-size, click-through and named afresh; Ctrl sees through
  only for real keys; inert copies request nothing (`test/dom.browser.mjs`, in Chromium).
- The DNR patterns, the new one included, are accepted by Chromium (`browser-window-lan.mjs`
  checks `isRegexSupported`) and still block a router address and a redirect to one: the
  test fails with the block rule taken out.

### Still open

1. **A public name that resolves to a local address** (DNS rebinding, or a name pointed
   at 192.168.x.x) passes every URL check and the DNR rules, which match URLs too. An
   extension can't see the address before connecting. Accepted, in RULES.md 4.3.
2. A public IPv4-mapped IPv6 address (`[::ffff:808:808]`) is blocked by the DNR rule
   though `isLocalHost` calls it public: harmless over-blocking.
3. ~~`installSessionRules` and `siteActivation`'s start-up sync swallow errors~~: fixed
   in 4.16.4. Both reject (the sync after trying every site, naming the ones that
   failed), and the worker reports them, with the window's local-media block, through
   `console.error` (Errors on chrome://extensions). Swallowing had also hidden that the
   worker's unit-test stand-ins lacked `storage.local.get` and `declarativeNetRequest`.

## The extension window, review and pentest, 2026-10-21 (4.12)

The panel moved out of the page into a window of the extension's own (phases 1–6 of
`extension-window-plan.md`), which closes the clickjacking left open in the last pass:
no site can see that window, lay anything over it or close it. What was checked on the
new surfaces, and what broke:

### Broken, and fixed

| | What broke | How it was found | Fix |
|---|---|---|---|
| **Window previews** | A plain `<img>` in the window sent the site's cookies (even SameSite=Lax ones: Chrome treats an extension's requests to sites it has access to as first-party) and accepted cookies set by the answer | A server logging every picture request's headers, and the cookies after | A standing session rule removes `Cookie` from, and `Set-Cookie` off the answers to, the extension's own image and media requests; the window's media go with no Referer. `browser-window.mjs` asserts no cookie, Referer or Origin, and no cookie set |
| **Window previews** | The first fix tried, `crossorigin="anonymous"`, still sent the cookies and added `Origin: chrome-extension://<id>`, naming the extension to every site | Same log | Not used (`lib/panelWindow.ts` says why) |
| **Local network** | A page could name a picture on the local network (a router's address); the browser keeps public pages from reaching it, but not the extension's window, which would have loaded it for the page | Reading the window's cards against `reachableFrom` in the worker | The window loads a local address only for an item found on a local page (`loadsInWindow`). `browser-window-lan.mjs`, with a public host and a bare `router` host mapped to the test server, fails on the old code |
| **Panel window** | A remembered place that is off the screen now (a display unplugged) made the window fail to open at all | The browser test opening it a second time | Opened where the browser puts it instead |
| **Port** | A panel function given straight to a button sent the click event over the port, which can't be sent: scan did nothing from the window | The window test | The bridge leaves event arguments out |

### Checked and sound

- **Who can use the port.** Only the extension's own pages can connect to a content
  script; it answers only a port named `panel` from the extension, and runs only the
  agents' own functions by name (`tests/agent-port.test.mjs`, since 4.16.5
  `packages/browser-guard/test/agentPort.test.mjs`, tries data fields,
  `constructor`, `toString`, other agents and malformed arguments).
- **Who can turn sites on.** The `site` message is taken only from `panel.html`; a
  content script (a page's tab) can't. `panel-window` only opens, focuses or closes the
  window.
- **What a page puts in the window.** Text (titles, logs, status) is rendered as text;
  card links are web addresses (the scanners keep only `http(s)`, imports too), and the
  extension's own content security policy blocks a `javascript:` link besides.
- **The worker's own fetches** (Save page's files, the clean copy) send no `Origin` and,
  with credentials omitted, no cookies: measured.
- **Turning off** still removes everything from the site's pages; the window then shows
  "Not on for …" with the lists only.

### Still open

1. ~~**A page can stop its own scanning**~~ by firing `ig-rb-ext:replace` on its
   document: fixed in 4.12.2. A running copy is replaced through its isolated world's
   global, which the page can't reach; the event is heeded only by a copy an extension
   reload cut off. `browser-security.mjs` fires it and checks scanning goes on.
2. **The on-page button's quick actions** are still in the page and can be covered;
   what they run (save page, article, yt-dlp on that page) is harmless to trigger.
   The panel itself is out of reach.
3. **Copy article from the window** hands its text to the window when the page isn't
   focused; headless Chromium counts every page as focused, so only the page's own copy
   is covered by a test.
4. ~~Fixed host ids~~: the production build names the page's host afresh on each page
   (4.12.2; the test build keeps the fixed id for its selectors). X's two
   `__gallery_tw_*` stores keep fixed ids: the page-world script must find them.
5. **Seeing through what's in the page** (4.16.0): holding Ctrl makes everything the
   extension shows in a page click-through. Only trusted key events count (a page's
   made-up Ctrl, or a quick Ctrl shortcut, does nothing: `browser-clicks.mjs`), and the
   switch is a style inside the closed root, so the page can't tell it happened.
   It doesn't make the page's own covering layers any less possible (item 2). Since
   4.18.0 the thumbnail overlay's + and × stay clickable while Ctrl is held (`STAYS_SOLID`):
   still only the user's real keys and clicks, so nothing a page can trigger
   (`browser-thumbnail-links.mjs`). Since 4.19.0 a link Ctrl+clicked through the
   extension opens in the tab (its new tab stopped, the link followed with `window.open`
   as a plain click would, keeping its `target` and `noreferrer`): only on a real click,
   only over what the extension shows, only http(s) links that don't download.
6. **What the guards do is shown** (4.21.0): the guard log (logs, ⛨) lists the worker's
   requests for a page and what they withheld, the addresses it refused, and the made-up
   input it ignored, each with its facts and code. Writing it found that the worker's
   fetches for a saved page relied on the browser for sending no Referer: they now set
   `referrerPolicy: 'no-referrer'` (as does browser-guard's `fetchForPage`).
   `browser-guard-log.mjs` checks what the server saw. A page can make lines appear (by
   firing made-up events), but each kind at most once in 10 s, and only text it can't
   style; the code shown is read from the worker, which pages can't reach.
7. **The rules and tools from these passes** are in `packages/browser-guard`
   (`RULES.md`, `PENTEST.md`, test tools), for other extensions and apps (4.15.0).
   Since 4.16.2 the extension imports all of its code from there (site on/off, page
   host, sender checks, request rules, inert copies) instead of keeping copies that had
   started to drift, so the browser tests now check the package's code.

## Review and pentest of 4.2 → 4.3, 2026-10-20 (evening)

Asked for: no clicks taken from the page around the panel, and a review and pentest like
the earlier pass. Method as before: a hostile page run against the **production** build
(`dist/`), now before and after turning the site on and after turning it off again,
logging every event, mutation and request it could see. The standing tests got
fixtures that would have caught each break (each new assertion fails on the old code).

### Broken, and fixed

| | What broke | How it was found | Fix |
|---|---|---|---|
| **Activation** | Turning a site off left its script registered: the next page loaded on the site got the panel again. `unregisterContentScripts` is all-or-nothing, and off X it was given the id of the X script, which doesn't exist; the call failed and a `.catch` hid it | The hostile-page probe opened a new tab after turning off | Only registered ids are unregistered. `browser-security.mjs` reloads after turning off and checks nothing stays registered |
| **Save page** | Copying the page with `cloneNode` made every copied `<img>` load again in the live page: tracking pixels and images blocked by tracker blocking were requested once more, with the page as referer. The earlier privacy assertions passed only because the fixture's `replace` swapped one placeholder out of several | The fixture fixed to `replaceAll`; the test server logged `sec-fetch-dest: image` requests during Save page | Page and shadow roots are imported into a document with no window, where nothing loads |
| **Save article** | Same with `cloneNode` of the body, made worse: the copy sets each lazy image's `src` from `data-src`, so it loaded images the page had never loaded | Probe: `/article-lazy.jpg` requested on Save article | Same fix; `browser-features.mjs` asserts it is not requested |
| **Panel** | Clicks in the gaps between flyouts, and around the on-page button (its hover area), went to the extension instead of the page | A 6px-grid `elementFromPoint` sweep in every dock and with every flyout open | The containers let clicks through; only what is drawn takes them. `browser-clicks.mjs` |
| **Saved page** | The saved file could make requests when opened: `ping` on links, media preloads, cross-origin frames loading their sites | Fixture with a pinging link, an ad frame and linked audio; requests logged while the saved file opened | A CSP meta in the saved file (`default-src 'none'`, data: images/fonts/styles, media only when played, no forms), `ping` dropped, `preload="none"`, foreign frames become a link |
| **Worker** | `download` and `yt-dlp-run` took local-network addresses a page named (the guard covered only `fetch-resource`); a malformed `http:` URL could throw inside a handler | Reading the handlers | The same `reachableFrom` check on both; `hostnameOf` uses `URL.canParse` |

### Pentest results (production build)

| Tried | Result |
|---|---|
| Site not turned on: events, mutations, fonts, wrapped `fetch` | Nothing: no element, no font, `fetch` native, no event seen |
| Site on: read the panel, reach `chrome.runtime` | Closed root; no runtime |
| Fingerprint by fonts | Two faces, names random per page, no face names |
| A real click beside the panel | Reaches the page |
| Requests to the page's server while the panel is open | None |
| Turned off: open tab, then a new tab | Panel removed; the new tab gets nothing (after the fix above) |
| Message channels | Each checks `sender.id`; pages can't reach them (no externally connectable, no web-accessible resources). The Python host refuses non-`http(s)` URLs and passes them after `--`, so a URL can't be read as a yt-dlp option |

### Still open

1. Fixed host ids (`gallery-collector-root`, …), now only on sites turned on.
2. ~~Clickjacking of the panel by an element laid over it~~: fixed in 4.12 by the
   extension's own window (the panel's default home; see the 2026-10-21 section).
3. ~~"Open in new window"~~ (4.4.0: the panel in a window of its own, a Document
   Picture-in-Picture window). That window is the page's origin: on a site turned on, the
   page can see that it is open, close it, or lay elements in it; the panel inside is a
   closed shadow root as in the page, so it can't read or press it. Same standing as the
   in-page panel, nothing new exposed to sites not turned on.

## Break-and-pentest pass, 2026-10-20 (later the same day)

Asked for: evaluate, break, pentest, and the extension's standing against tracking,
with the IP question. Method: hostile inputs to each new module (site rules, page
saving, fonts, the background's handlers, the Python host); a hostile page run as
ordinary page script against the **production** build (`dist/`), trying to read,
operate, cover and fingerprint the extension; test fixtures hardened to carry what
broke. Everything found below is fixed, with a test, unless marked open.

### Broken, and fixed

| | What broke | How it was found | Fix |
|---|---|---|---|
| **Scan** | Every gallery scan died with `t.includes is not a function` on any page holding an SVG `<a href>` (icon links are common). `GalleryEngine` read `a.href` on all `a[href]`; on an SVG anchor that is an `SVGAnimatedString`, not a string. Pre-existing, in five places, and in the hover overlay's `pageUrl` (which misfired rather than threw) | An SVG link added to the save-page fixture: saving ran a scan, which crashed, so nothing downloaded | `linkHref()` resolves either kind; the test page keeps the SVG link |
| **Save page** | SVG links came out as `href="[object SVGAnimatedString]"`, and `javascript:` SVG links and `<form action="javascript:…">` survived into the saved file, where submitting a form runs script | Reading `copyElement`; fixtures | Links, areas and form targets go through one path: resolved, kept only for `http(s)`, `mailto`, `tel`; else the attribute is dropped. Test asserts no `javascript:` survives and that links are absolute |
| **Clean copy** | A page in a legacy charset (`windows-1252`, common on older news sites) was decoded as UTF-8: every accent became mojibake in the saved article | Reasoning about `response.text()`; a `windows-1252` fixture confirmed it | Bytes are decoded in the charset the headers name, else the page's own `<meta charset>`, else UTF-8 |
| **Site rules** | Ladder writes `x-forwarded-for: none` to mean "remove the header"; ported as-is, the extension would have *sent* the literal header `none` to Medium and DPG Media | Reading the port against Ladder's semantics | `''`, which the header rule removes |
| **Site rules** | The default headers forged `X-Forwarded-For: 66.249.66.1`, Google's address, as Ladder does | — | Dropped: that header is a proxy's statement, and a lie in ours |
| **Save page** | A sizeless `data:` SVG image was dropped as a "tracking pixel" (its natural width reads 0) | Reasoning | `data:` exempted like `.svg` |
| **Instagram** | The header's media count still counted the sounds folded into their videos | Reading `getStats` | Counts the listed items |
| **Worker** | A clean copy followed redirects anywhere, a local address included | Reasoning | The answer's address is checked like the request's |
| **Panel** | Two clicks on a page action within one frame both ran it (`busy` read from a stale closure) | Reasoning | A ref guards it |
| **Worker** | `fetch-resource` fetched any `http(s)` address a page named, including the local network (`http://192.168.1.1/…`), which the worker can reach where the page may not, and embedded the answer in the saved file | Reasoning (listed as open in the earlier review) | Refused unless the page itself is on a local address. `src/lib/localHost.ts`, unit-tested on 25 hosts |

### Pentest: what a hostile page can and cannot do

Run as page script on `dist/`, with the panel and saved list open (`scratchpad/pentest.mjs`; the
standing `tests/browser-security.mjs` covers the first three in CI):

| Tried | Result |
|---|---|
| Read the panel (`host.shadowRoot`, children) | Closed root, no children visible |
| Reach the extension (`fetch chrome-extension://…/fonts/…`, `chrome.runtime`) | No web-accessible resources, no externally connectable: both fail |
| Forged `Ctrl+Space`, `click()` on the host, forged `mouseover` on a thumbnail | Nothing saved; the library stayed empty |
| Lay a transparent element over the panel (clickjacking) | **Possible**, as over anything on the page: `z-index` ties go to the later element. The page cannot read or press the panel through it, only hide it or catch the user's clicks. Open, inherent to an in-page panel |
| Fingerprint by font names across two loads | Names differ per load, and (after this pass) carry only a number, not the face's name. Before: `f…-dotgothic16`, `f…-ballet` named the extension's faces |
| Fingerprint by the host element | `#gallery-collector-root` exists and is a fixed id. **Open** (below) |
| Detect wrapped globals | `fetch` is native on every site but X; on X the wrapper's `toString` shows source. Open, by design |

### Tracking and IP

- **Previews, downloads, page saving:** requests to the page's own site carry its cookies, as the
  page's would; cross-site requests from the worker carry none (fixed in the earlier pass), and
  tracking pixels and blocked images are never re-fetched.
- **Clean copy:** the site sees the browser's IP address. An extension cannot change that per
  request (`chrome.proxy` is browser-wide). What was added: **via proxy**, a CORS proxy of
  Corsfix's kind, the way Periscope works: the site sees the proxy's address and the proxy sees
  which page was asked for. Default off; the user names the proxy. Browser test: the site hears
  only from the proxy, which is told the rule's headers.
- **yt-dlp** runs on the user's machine with its address; `--proxy` in yt-dlp's own config file
  applies to it, and the README now says so.
- Everything else is the browser's own proxy or VPN to decide.

### Still open

1. **Fixed host ids** (4.1.0 narrowed this to sites the user turned the extension on for) `gallery-collector-root` / `ig-capture-root`, the replace event's name, and
   on X the two `__gallery_tw_*` textareas: stable signs of the extension to any page. Randomize
   per page in production (the browser tests select by the id; a test build can keep it).
2. **Clickjacking of the panel** (above): only moving the panel out of the page (a side panel)
   removes it.
3. ~~**Menus** have no max height~~ (4.2.0: a menu that would run off the window scrolls).
4. The earlier review's list (engine growth P2, React size P7, Instagram unverified L1, the
   Python host's single thread for *detectors*) stands, minus what this and the yt-dlp pass fixed.

## Review of 2026-10-20

Whole codebase, after the clean copy, panel and look changes of the same day: efficiency,
parsing, cleanup, security, and privacy against trackers (the extension is used in Vivaldi
and other browsers that block them). Run afterwards: typecheck, 57 unit tests, the five
browser suites (smoke, features, security, save page, clean copy).

### Fixed in this pass

| | What was wrong | Fix |
|---|---|---|
| Privacy | Saving a page fetched other sites' images, fonts and stylesheets from the background **with the user's cookies**. The extension's access to every site sends cookies that tracker blocking withholds from third parties | Cross-site resources are fetched without cookies; the page's own still get its cookies. Browser test, which fails with the old code |
| Privacy | Saving re-requested every image in the page, including 1×1 tracking pixels and images the browser's blocker had stopped, from a context the blocker may not cover | Pixels and images the page could not load are left out, and not added back in "Media found while saving". Browser test |
| Privacy | The fonts were added to every page under fixed names (`igrb-*`), a stable sign of the extension any page could read from `document.fonts` | Names made up afresh on each page |
| Security | The clean-copy fetch would fetch any web address a content script named | Only the asking page's own site; its header rule matches only the extension's own request and replaces any rule a stopped worker left |
| Performance | The hover overlay re-rendered every animation frame while the pointer moved over the same thumbnail (P1) | Same thumbnail, same place: no update |
| Performance | On X, the page-world script read the body of every `fetch` response (media and endless streams too), rewrote its whole store for each new address, and rescanned all resources every 3 s (P8) | JSON responses only; one store write per burst; the 3 s rescan dropped (the observer already sees every resource) |
| Performance | Both content scripts inlined ~55 KB of fonts | Fonts ship as files, read by the background, only the one in use: `gallery-content.js` 320 → 270 KB |
| Parsing | A stylesheet's text was read by fetching its own `data:` URL again | Decoded directly |
| Cleanup | ~450 lines nothing reached: the Instagram engine's export layer (`ExportManager`, four exporters, `capture/index.ts`, `CaptureEngine` export methods), and the gallery engine's scroll-scan (`scrollAndScan`, `fullScan`, its progress state), `copyAll`, `exportBookmarks` (which also wrote unescaped HTML), `getFileType` | Deleted |
| Tests | The save-page browser test failed on lazy-loaded extra media; the features test depended on a hover race | Fixed; save-page and clean-copy now run in `test:browser` |

`probe-media.mjs`, called "another project's" below, is a tool for this one (it shows why a
saved media address plays in one place and not another). It stays.

### Still open, in order

1. **The engine's list only grows, and every scan republishes all of it (P2).** Cap it at
   what the library keeps and publish only what a scan added. Highest page cost left.
2. **React is parsed on every page (P7):** 236 and 270 KB. Preact with `preact/compat`
   would remove about 100 KB from each without touching components.
3. **The page can tell the extension is there.** The panel's host has a fixed id
   (`gallery-collector-root`, `ig-capture-root`) and the replace event a fixed name; on X,
   `fetch` is wrapped and two hidden `__gallery_tw_*` textareas hold what was found. No
   library data leaks (the panel is closed to page scripts), but these are stable
   fingerprints. Drop the id in production builds (the tests select by it, so they would
   find the host another way), and on X pass findings by a per-page random attribute
   instead of fixed ids. The wrapped `fetch` can't be hidden; it is the price of reading
   video variants the page never plays.
4. **Saving a page can fetch addresses on the local network.** The URLs are the page's
   (its images and stylesheets), so a page saved by the user can make the background
   fetch `http://192.168.x.x/...` and embed the answer in the file. Now without cookies;
   refuse private and loopback addresses unless the page itself is on one.
5. **Whole-library writes and full syncs (P3)**, and the per-component saved lookup (P4).
6. **Instagram is still unverified (L1)**, and nothing tests the X, Reddit and Instagram
   scanners or chat capture against saved markup (T1). Site rules: Ladder's `regexRules`
   are not ported (they edit scripts, which a clean copy never runs).
7. **The Python host serves one request at a time (L4)** and leaves finished downloads as
   zombie processes (L7).
8. **Structure:** `GalleryEngine.ts` is still one ~1,170-line class; "is this a video
   address" is defined three times and `escapeHtml` twice. No linter or CI.

The clean copy claims to be Google's crawler. It sends no cookies, but the site sees the
user's IP address; some sites check crawler claims against Google's address ranges and
block, or serve the crawler something different. That is inherent to Ladder's approach and
is stated in the README.

## Review of 2026-10-06

Written 2026-10-06 against the working tree at build `WY3XA` (the last commit plus the
uncommitted yt-dlp, log and bundling changes). It looks back over the whole codebase and
measures it against what the README says the extension does.

## Fixed since this was written (2026-10-06, build `13FV2O`)

- **S1 is closed.** The panel's root is closed to the page and made-up key presses and
  pointer moves are ignored. `tests/browser-security.mjs` checks it on the real build,
  and fails when either fix is switched off.
- **S2, S3 and M1 are gone.** The background preview fetch and its Referer rule were
  removed, with the `declarativeNetRequestWithHostAccess` permission.
- **One more leak was found and closed.** A site's own service worker is asked for
  everything loaded in its pages, the panel's previews included, so a site could see the
  addresses of items saved from other sites. A card now loads an item's media only on the
  site the item was found on, and shows a placeholder elsewhere. This also narrows S4
  (probing is unchanged) and, with S1, S6.
- **What a page can still do:** see that the extension is installed (its container is in
  the page), and remove or cover the panel. It cannot read it or operate it.

The findings below are left as written.

## Verdict

### Security follow-up: 3.2.1 (2026-10-06)

- Preview isolation now compares full HTTP(S) origins, including scheme and port;
  it no longer groups `www` hosts or different ports together.
- S4's scan-time probing is removed. Dimensions come from page images and visible
  previews. **Remaining behavior:** opening a panel can request preview media the page
  never loaded, with cookies according to browser policy. This is documented in README.
- S5: Python detectors default off and disclose the full-HTML transfer next to the
  option. Missing-host failures suppress automatic retries for the current page session;
  manual scanning can retry after installation. Existing explicit settings are kept.
- S7: removed `activeTab`. Broad site access and the per-site disable option remain
  future work.
- S8: chat export resolves and allowlists link schemes, rejecting mixed-case and
  whitespace-obfuscated executable URLs, and escapes URL delimiters in Markdown.
  Since 4.80.0 an `<img>` may also keep a `data:` address, only as `data:image/(png|jpeg|
  gif|webp|avif);base64,` followed by base64 and nothing else (`isPictureData`; no SVG, no
  other type), and the saved HTML's policy allows `img-src data:` for it. Pictures the
  page holds are read from it on a canvas (`pictureData`): no request, and another
  origin's picture cannot be read that way, so it stays a link.
  Since 4.127.0 an SVG (a ChatGPT diagram) is drawn that way too, at twice its viewBox, on white: kept as
  that raster, never as the SVG.
  Since 4.82.0 a message's time (a `datetime`, or the words of a menu) is one short line,
  escaped in the Markdown heading: before, a `datetime` with line breaks wrote lines of its own.
  Since 4.97.0 the Markdown file holds HTML where the chat had a fold (`fold`, `foldHtml`): the
  same markup the HTML export writes (`html.ts`: its few tags, no attribute but a web link, a
  picture's address and size, a code block's language), text and code escaped, so no more of the
  page reaches the `.md` than reached the `.html`.
- S6: yt-dlp remains a user-invoked tool that can access local HTTP(S) addresses; it is
  not a network sandbox. No native-code rewrite is needed for these browser trust and
  privacy fixes. Live-site detection and the non-security backlog below remain open.
- Validation: typecheck and the unit suite pass. Chromium smoke and feature suites
  pass; production security tests cover a closed panel, synthetic shortcuts, cross-site
  and cross-port preview isolation, and scanning a link without requesting its target.

The original verdict and findings below describe the pre-fix tree.

The shared library is the strong part: one writer, one tested reducer, changes replayed
by revision. It is fast at the sizes measured and its rules are pinned by tests.

Everything around it is weaker in three ways:

1. **The panel lives inside the page, and the page can read and operate it.** This is
   the most serious finding and it was demonstrated, not inferred (S1).
2. **Detection is guesswork that nothing checks against real sites.** The Instagram
   engine has never run on live Instagram and assigns media to posts loosely; the
   site-specific scanners have no tests.
3. **Cost grows with use.** Every page pays for React and a hover lookup, long sessions
   grow lists that are re-compared on every scan, and every change rewrites the whole
   library.

## How this was done

- **Read in full:** everything under `src/lib`, `src/context`, `src/background.ts`,
  `src/mountPanel.tsx`, `src/tw-interceptor.js`, the larger components (`MediaCard`,
  `ThumbnailSaver`, `SavedMediaPanel`, `ReplaceList`, `PanelShell`, `Dropdown`, the
  list components), `python/host.py`, `python/install.py`, the detectors, the tests and
  the build config. `ThemeContext` and the smallest presentational components were
  skimmed.
- **Run:** typecheck, the 47 unit tests, both browser scripts (three passes in a row),
  the Python host against an unreachable local address, a browser probe for S1, and
  micro-benchmarks of the library code (see Profiling).
- **Not done:** nothing here ran on live Instagram, X, Reddit, RedGifs or YouTube.
  yt-dlp has not found or downloaded a real video through the browser. No memory
  profile was taken in a browser. S2 and S3 follow from reading the code and were not
  exploited.

## Findings at a glance

| ID | Severity | Finding |
|---|---|---|
| S1 | High, fixed | A page's own script can read the panel and click its buttons |
| L1 | High | Instagram media is assigned to posts loosely; the engine has never run live |
| S2 | Medium, removed | The preview fallback lets a page obtain images it could not load itself |
| S3 | Medium, removed | The Referer rule can touch requests that are not the extension's |
| S4 | Medium | Size probing requests URLs the page never loaded, with the user's cookies |
| S5 | Medium | Python detectors are on by default and receive whole pages |
| M1 | Medium, removed | Preview images are held in memory as text, up to about 11 MB each |
| P1 | Medium | A hover lookup runs on every page, panel open or not |
| P2 | Medium | Scan and publish cost grows for as long as a page stays open |
| L2 | Medium | "Prefer full-size" lists guessed URLs and drops the real one |
| L4 | Medium | One yt-dlp run blocks the Python host for every tab |
| T1 | Medium | No tests for the site scanners, the Instagram engine, or chat capture |
| P3–P9, M2–M4, L3–L12, S6–S8 | Low | Listed in their sections |

## Against the stated goals

The README's "What it does", one row each.

| Goal | State | Basis |
|---|---|---|
| Detect media on any site | Works on plain pages | Browser tests. The X, Reddit, RedGifs scanners have no tests and were not run |
| Detect Instagram media, reels with audio, carousels | Unverified | Never run live (`TODO.md`); see L1 |
| One library shared by all tabs, surviving restarts | Solid | Unit tests for concurrency, batching, restart, migration; browser test across two tabs and a restart |
| Thumbnail overlay | Works | Browser test. Its cost is P1 |
| Complete saved items later | Works | Unit and browser tests |
| Export and import | JSON is complete | Fixtures for every shape of the JSON; any import order gives the same items. Bookmarks and URL lists lose fields by design |
| Downloads | Partly verified | Browser downloads are tested. The yt-dlp route with a Referer ran only against a stand-in |
| yt-dlp | Partly verified | Results now stay with the page clicked on (unit test). No real video has gone through it |
| Python detectors | Works | Host protocol tests |
| Article capture | Works | Browser test |
| Google Images | Partly tested (4.65.1) | `tests/browser-google-images.mjs`: a made-up results page built like a pasted one (its tiles, the link Google sets on a hover, a preview); the scan also ran on two pasted pages, the second whole with a result open (4.65.1): the page's data on full sizes and the preview are read as that page has them, 100 of its results at full size. Only reads the page: no hover or click is made up to make Google tell more, and Google's `srsltid` is dropped from the links saved |
| Chat capture | Partly tested (4.60.0, 4.79.0, 4.80.0, 4.82.0, 4.97.0) | `tests/browser-chat.mjs`: Google AI Mode, a ChatGPT-shaped page, (4.79.0) a self-hosted chat made like ChatGPT's newer pages, its turns in the page only near the viewport, (4.80.0) a claude.ai project's page, its chat and the thread beside it, and (4.82.0) each message's time: a reply's from its "More actions" menu, on menus made like Radix's (the real menu's markup not seen), AI Mode's day of each turn, and (4.97.0) folds saved shut, a thinking section made like Base UI's folds and a session's steps written from a transcript (no real row with a thinking section seen); all made up from the sites' markup; the exports carry no script, handler or non-web link, and a picture as `data:` only when it is a raster image in base64 (`isPictureData`, unit-tested). A claude.ai session's steps and Gemini still have no test; all depend on the sites' current markup |
| "Nothing is sent to any server of ours" | True | No endpoint exists in the code. The list of what it does do is incomplete: see S2, S4, S5 |

Against `AGENTS.md` (simple, minimal, no duplication): `library/model.ts` meets it.
`GalleryEngine.ts` (1,388 lines, one class) and the Instagram engine (interfaces and
injection for classes that each have one implementation) do not.

## Security

### S1. A page's own script can read the panel and click its buttons (High)

The panel is mounted in the page with an open shadow root (`src/mountPanel.tsx:44`),
and no handler checks whether a click came from the user. A probe in headless Chromium,
running as ordinary page script, did all of this with no user action:

- opened the panel (which opens it in every tab, since that setting is shared);
- pressed Scan, then "Add to Saved" on a card, and the saved count went to 1;
- read the media URLs shown in the panel.

What follows from that, by reading the code rather than by test:

- **Reading:** with the Saved list open, any site can read the saved items shown: media
  URLs, post and link URLs, titles and usernames from other sites.
- **Acting:** a site can save, unsave, remove and block items, trigger exports, start
  downloads through the ⬇ button, and start yt-dlp on a link of its choosing (it
  supplies the thumbnail and link, saves it, then presses the card's yt-dlp button).
- **Not reachable:** "Clear saved" still stops at the browser's confirm dialog, which
  page script cannot answer.

Fix: mount with `mode: 'closed'`, and ignore events whose `isTrusted` is false at the
panel root. A closed root hides the panel from page script; the content script still
has its own reference. The browser tests select through the open root today, so they
would need a test-only build flag. The lasting fix is to move the panel out of the page
(a side panel or an extension page in a frame).

### S2. The preview fallback lets a page obtain images it could not load itself (Medium)

Added 2026-10-05. When a card's image fails twice, the background fetches it
(`src/background.ts:235`) with the extension's access to every site and a Referer taken
from the item, and returns the bytes as a data URL into the page's DOM.

A page controls what its detected items point at, so it can have the extension fetch
any `http(s)` address, including ones on the user's local network, and with S1 open it
can read the result. Only responses typed as images come back, capped at 8 MB. The
request should carry no cookies by default; that was not checked here.

Fix: S1 removes the page's read access. Beyond that, serve the fallback only for saved
items, and refuse private and loopback addresses.

### S3. The Referer rule can touch requests that are not the extension's (Medium)

The rule in `withReferer` (`src/background.ts:192`, condition at line 201) matches any
request to the item's host that comes from no tab. A site's own service worker also
makes such requests, so for the moment a preview is loading, its requests to that host
may get the rewritten Referer. Two previews for one host with different pages can also
get each other's Referer.

Fix: add `initiatorDomains: [chrome.runtime.id]` to the condition. Untested; the
existing browser test for this path would show whether the rule still applies.

### S4. Size probing requests URLs the page never loaded (Medium)

`probeSizes` (`src/lib/GalleryEngine.ts:182`) creates an image for every unmeasured URL
a scan found. Those include link targets, `data-` attributes and the guessed full-size
URLs from L2, none of which the page itself had requested. Each goes out as the page's
own image request would: with the page as Referer, and with the user's cookies where
the browser sends them. Card previews do the same for media, and video
cards without a poster load the video's metadata (`src/components/MediaCard.tsx:175`).

The README says the extension "makes requests to the sites you are on". It does not say
these can be requests the page would not have made.

### S5. Python detectors are on by default and receive whole pages (Medium)

`galleryPythonDetectors` defaults to on (`src/lib/uiState.ts:35`). With the host
installed, every manual scan, and the first auto scan of each address, sends the full
rendered page (`src/context/GalleryContext.tsx:104`) to the local host, logged-in pages
included. Without the host, the page is still serialized and sent to the background
before the failure is known.

Fix: default it off, say what it sends next to the option, and remember that the host
is missing instead of trying on every scan.

### Lower

- **S6.** The Python host will run yt-dlp on any `http(s)` address it is given,
  local ones included. With S1 open, a page can cause that without a click.
- **S7.** `activeTab` is redundant beside `<all_urls>` (`manifest.json:10`). There is
  no way to switch the extension off for a site.
- **S8.** Chat export drops links that start with exactly `javascript:`
  (`src/lib/chat/markdown.ts:24`); other spellings pass through into the Markdown file.

### Checked and sound

- Every message handler in the background checks the sender is this extension.
- The native host manifest names the extension IDs allowed to start it.
- yt-dlp gets its URL after `--`, as a list of arguments, with no shell.
- Imported JSON is reduced to known fields of the right type, web addresses only.
- Bookmark export escapes its text; article export keeps eight attributes and only
  `http(s)` links.
- Nothing loads code from the network.

## Logic and bugs

### L1. Instagram media is assigned to posts loosely (High, known)

`TODO.md` already records this; the code still does it.

- Each scan assigns the page's whole resource history to the open post
  (`src/lib/capture/DomScanner.ts:311`), so other posts' media can land on it.
- With no post in view, media goes to a made-up post, `https://www.instagram.com/feed/`
  (`src/lib/capture/NetworkInterceptor.ts:79`).
- The `fetch` and XHR hooks (`NetworkInterceptor.ts:86`) run in the content script's
  own world, where the page's requests never pass, so they capture nothing.

"+" on an open Instagram post saves everything captured for that post, so wrong
assignment becomes wrong saved items. None of it has been run on the live site.

### L2. "Prefer full-size" lists guessed URLs and drops the real one (Medium)

`getFullSizeUrl` (`src/lib/GalleryEngine.ts:224`) rewrites thumbnail addresses by
pattern (removing `/thumb/`, `_150x150`, `w=` and so on). The option is on by default.
The guess replaces the address the page actually used, and nothing checks that it
exists; a failed probe still leaves it listed.

### L3. An Instagram author can be the wrong account (Medium)

When a post's own link does not name its author, `extractUsername` falls back to the
first `"username"` in any script on the page (`src/lib/capture/PostDetector.ts:53`),
which can be the signed-in user.

### L4. One yt-dlp run blocks the Python host for every tab (Medium)

`host.py` answers one message at a time (`python/host.py:227`). A yt-dlp lookup can
take two minutes with its retry, and four for YouTube. Detector scans from any tab wait
behind it and time out after 30 seconds. Downloads each hold the host for up to five
seconds.

### Lower

- **L5.** A card's Copy button throws on `http://` pages, where the clipboard API does
  not exist (`src/components/MediaCard.tsx:213`). The saved list's copy handles this;
  the card does not.
- **L6.** The Instagram engine clears the page's own resource-timing buffer every
  minute (`src/lib/capture/MediaCollection.ts:363`, `:385`), which the site can see.
- **L7.** A yt-dlp download is never waited for (`python/host.py:170`), so finished
  ones linger as zombie processes on macOS and Linux until the host exits, and its
  error file is not closed (`:169`). Only failures in the first five seconds are
  reported.
- **L8.** The page an item's files belong to is worked out in two places with
  different rules (`MediaCard.tsx:81`, `ReplaceList.tsx:55`).
- **L9.** The stream retry picks the largest visible video. A site that plays adverts
  in a separate, equally large element can still have that one picked. The log shows
  the address tried.
- **L10.** The Instagram engine drops every `.webp` (`src/lib/capture/UrlUtils.ts:14`).
  Whether Instagram serves media only as WebP anywhere was not checked.
- **L11.** The panel does not re-fit when the window is resized, only on its next
  render (`src/components/PanelShell.tsx:93`).
- **L12.** `fullScan` (`src/context/GalleryContext.tsx:159`) has no button.

## Performance and efficiency

### Profiling

Measured with Node 22 on a Ryzen 7 5800H, against a library of 2,000 detected, 5,000
saved and 5,000 blocked items (2.62 MB as JSON). Each figure is the mean of 5 to 20
runs after a warm-up.

| Operation | Time |
|---|---|
| Collect 50 new items | 1.2 ms |
| Collect 1 re-detected item | 0.8 ms |
| Save 1 item | 5.5 ms |
| Unsave 1 item | 0.1 ms |
| Import 1,000 items, half already saved | 9.8 ms |
| Build the saved lookup (per component that uses it) | 6.3 ms |
| Compare one publish of 2,000 unchanged items | 3.3 ms |
| Compare one publish of 10,000 unchanged items | 15.6 ms |
| Copy the whole library once (what each stored write does first) | 12.8 ms |
| Serialize the whole library (one full sync to a tab) | 5.9 ms |
| Group numbered sequences, 2,000 items | 8.2 ms |
| Export 5,000 saved items as JSON | 5.8 ms |

Bundle sizes: `content.js` 235 KB (77 KB gzipped), `gallery-content.js` 252 KB (84 KB),
`background.js` 16 KB, `tw-interceptor.js` 7 KB.

The reducer is not the problem. The costs below are in the page, and were not measured:
scan time on a heavy page, the hover lookup, and memory over a long session. To measure
them, record a Performance profile on a long X timeline with Auto on, take heap
snapshots of the content script at 5 and 30 minutes, and wrap `scanPage` and
`findThumbnail` in `performance.measure`.

### P1. A hover lookup runs on every page (Medium)

`ThumbnailSaver` listens for `mouseover` on the whole document
(`src/components/ThumbnailSaver.tsx:324`) on every page, panel open or closed. Once per
frame while the pointer moves it:

- reads the element stack and measures boxes (`findThumbnail`, line 80);
- walks up to five ancestors, measuring every image under each (`cardOf`, line 234;
  `thumbnailsIn`, line 70), which on a grid is every image in the grid;
- sets state with a new object even when the thumbnail is unchanged (line 320), so the
  component re-renders and filters the saved or detected list again.

Fix: return early when the hovered element is the same as last frame, and remember each
element's card.

### P2. Scan and publish cost grows while a page stays open (Medium; capped on `claude/review-memory`, deep review M3: the engine keeps the newest 2,000)

The gallery engine keeps every URL it has ever found on the page
(`src/lib/GalleryEngine.ts:353`). Each scan republishes all of them, and each publish
compares every item by serializing it (3.3 ms per 2,000, 15.6 ms per 10,000). With Auto
on that happens up to twice a second, plus once per batch of size probes. On an endless
feed the cost rises for as long as the tab is open, although the library keeps only the
newest 2,000.

On X each scan also runs a dozen whole-document queries, some nested per video
(`scanTwitterVideos`, line 1029).

Fix: cap the engine's list to what the library keeps, and publish only what a scan
added or changed.

### Lower

- **P3 (fixed on `claude/review-memory`, deep review M4: each list under its own key, written when it changed).** Every change rewrites the whole library as one stored value
  (`src/lib/library/store.ts:63`), and every tab receives the whole library when it
  loads (`src/context/LibraryContext.tsx:61`): 2.6 MB at the size measured. The
  detected list is a cache and could be stored apart, less often.
- **P4 (fixed in 4.37.0: built once in the provider).** The saved lookup is rebuilt by each component that uses it
  (`LibraryContext.tsx:99`). Each sequence group is one such component
  (`src/components/SequenceGroupCard.tsx:22`), so thirty groups cost thirty rebuilds,
  6.3 ms each, on every change to the saved list. Build it once in the provider.
- **P5.** Sequence grouping runs on every render of the detected list, unmemoized
  (`src/components/GalleryMediaPreview.tsx:26`): 8.2 ms per render at 2,000 items.
- **P6.** Both lists render every card. The saved list has no limit.
- **P7.** React is parsed on every page load: 235 or 252 KB. `TODO.md` suggests Preact.
- **P8.** On X, the page-world script reads the full text of every `fetch` response
  (`src/tw-interceptor.js:114`), rescans the whole resource list every three seconds
  (line 190), and rewrites its whole store for each new URL (line 31).
- **P9.** Size probes have no limit on how many run at once, and each polls on its own
  50 ms timer (`GalleryEngine.ts:182`).

## Memory

The code is TypeScript and Python, both memory-safe, with no native code. There is no
buffer or pointer misuse to find. What exists is growth without limit.

- **M1. Preview images held as text (Medium, added 2026-10-05).** An image fetched by
  the background comes back as a data URL of up to 8 MB (`src/background.ts:215`),
  about 11 MB once encoded, and stays in the card's state while the card is mounted. A
  card's thumbnail and hover preview fetch separately, so the same image can be held
  twice. A list where many previews fail could hold hundreds of megabytes. Fix: shrink
  to thumbnail size in the background before sending, and cap far lower.
- **M2. Per-page collections never shrink.** The gallery engine's URL list and its
  size, poster and post maps; `postersByVideoId`, which even `clear()` leaves
  (`GalleryEngine.ts:125`, `:161`); the X script's two sets; the Instagram
  collection's maps.
- **M3. The change log is capped by count, not size** (`src/background.ts:8`): 500
  actions, where one import can carry thousands of items.
- **M4 (eased in 4.37.0: past 1500 the oldest are archived apart, out of every tab).** **The saved list is unbounded.** The blocked list is capped at 5,000
  (`src/lib/library/model.ts:62`), although the README says it is not.

## Architecture

**What holds up**

- One writer. Tabs send actions; the background applies them in order through a pure
  reducer, stores once per batch, and tabs replay what they missed by revision.
- Saved items have an identity that survives their URLs changing.
- Settings are one storage key each, so tabs cannot overwrite each other's.
- The panel's styles are isolated from the page.

**What does not**

- **The trust boundary is in the wrong place.** The interface that can start downloads
  and a native process sits inside pages it does not trust (S1).
- **Two engines, two styles.** The gallery engine is one 1,388-line class that repeats
  itself (the `name=orig` rewrite is written out nine times). The Instagram
  engine is seven classes behind 160 lines of interfaces that each have one
  implementation.
- **The same idea in several places.** Three definitions of "is this a video URL"
  (`library/export.ts`, `GalleryEngine.ts`, `capture/UrlUtils.ts`), three URL
  unescapers, two `escapeHtml` with different coverage, two "page of an item" (L8).
- **`background.ts` is doing six jobs** in 486 lines: the library, the Python host,
  downloads, the Referer rule, previews and the toolbar button.
- **Every consumer gets the whole library.** `useLibrary()` hands out all state, so any
  change re-renders the gallery provider, the saved controls, the overlay, the replace
  list and the clear menu.

**Dead code**

- `ExportManager`, the four exporters, `capture/index.ts`, and the export and
  `saveFile` methods on `CaptureEngine`: nothing reaches them.
- `GalleryEngine.copyAll`, `exportBookmarks`, `getFileType`, `getTwResolutionLabel`,
  `scrollAndScan` (only through the unreachable `fullScan`), and the `GalleryItem` type.
- The `fetch` and XHR hooks in `NetworkInterceptor` (L1).
- `probe-media.mjs` in the repo root belongs to another project.

## Tests and tooling

- **T1. Coverage is uneven (Medium).** The library has 36 focused tests. The
  gallery engine's site scanners, the whole Instagram engine, chat capture and the
  thumbnail heuristics have none at unit level. Nothing tests a hostile page.
- **Undeclared dependencies.** The unit tests import `esbuild`
  (`tests/library.test.mjs:5`), which is only present because Vite brings it.
  Playwright is not declared either.
- **No linter and no CI.** `tsc` is the only static check; there are at least 14 empty
  `catch` blocks and 7 uses of `any`.
- **History is unusable.** Every commit is named "a", so a bad change cannot be found
  or reverted by reading the log.
- **Browser tests were flaky.** About one run in four or five failed on a script being
  injected twice. Wrapping the bundles (`vite.config.ts:72`) fixed it: three of three passed
  after.
- **The build ID does not track `npm run dev`.** It changes only on a full build.

## Documentation drift

- README: "the saved and blocked lists are not capped" (`README.md:182`). Blocked is
  capped at 5,000.
- README's privacy list omits the background preview fetch and the Referer it sets.
- `TODO.md` says 36 tests (now 47), lists legacy scripts that are already deleted, says
  scans re-read every script (they are cached per element now), and says the toolbar
  button saves nothing on Instagram (the background saves it now, on any page; not run
  live).
- The manifest still names the extension "IG Network Capture".

## Suggested order

1. ~~Close the panel to the page (S1).~~ Done.
2. ~~Tighten what was added on 2026-10-05 (S2, S3, M1).~~ Removed instead.
3. **Default Python detectors off (S5).**
4. **Commit, with real messages**, before anything else changes.
5. **Cut the per-page cost:** the hover lookup (P1), the engine's unbounded list (P2),
   the saved lookup and grouping (P4, P5).
6. **Delete the dead code.** It is roughly 450 lines and nothing depends on it.
7. **Decide on Instagram (L1):** either build the page-world interceptor `TODO.md`
   describes and test it on the live site, or say plainly in the README that Instagram
   capture is unverified.
8. **Add tests where the guessing is:** saved copies of real markup for the X, Reddit
   and Instagram scanners.
