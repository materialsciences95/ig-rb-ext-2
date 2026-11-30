# TODO

Written from a full review on 2026-10-04, after a run of features added in quick
succession (thumbnail overlay, link and title backfill, yt-dlp, downloads, article
capture, Instagram and X/Twitter details). Ordered by what to do next.

## Where things stand

4.131.0 (2026-11-29), on `main`: a card's picture and its preview video are one card, whichever + saves it; 4.130.0: the two 4.129.0s merged: saves keep each picture at its largest, and videos as a picture and link, a player or their file ("media in saves"); + on a card's title link saves its page with the picture or its preview video. Every branch agents worked on is merged into `main`; what each version brought is in `CHANGELOG.md` (this line used to list it all, 11 KB that every merge rewrote).
`main` is where to start. Safari is shelved (4.22.0): its code paths stay, untested.

- `npm test` typechecks, then runs the unit tests (245 pass, 3 skipped, at 4.116.0 with `CHROME_EXECUTABLE` naming a Chromium, so "every part" runs; the 2 Safari tests are
  skipped, and the worker one fails if un-skipped: the stand-in lacks
  `chrome.tabs.sendMessage`, which the guard log calls). `npm run test:browser` runs
  browser-guard's page test and 60 browser suites, all passing at 4.116.0 (4.115.0's merge added `browser-tiktok.mjs`, 4.116.0 `browser-queue-update.mjs`) (that run had no Playwright for Python: the third skipped unit test is its; with ReplayWeb.page installed, `npm run replay:install`, browser-mobile replays too).
  `npm run test:changed` runs only the suites a branch's changes need (AGENTS.md, "Picking tests").
  `browser-video-size.mjs` failed once in the 4.78.0 run ("videos only, HD+" still listed
  `small.webm`) and passed three times alone: a timing flake, not looked into.
  `browser-window.mjs` failed once in the 4.83.0 run ("the media list stays at the top after the
  user scrolls there", 16 instead of 0) and passed when run again: the same, not looked into.
- Playwright is pinned at 1.56 and wants its own Chromium build (1194); where another is
  installed, `scripts/test-browser.mjs` (`test:changed`, `test:browser`) sets `CHROME_EXECUTABLE`
  to the newest one under `/opt/pw-browsers` itself; run alone, a suite needs it set
  (`tests/browser-mobile.mjs` launches without it).
- CI runs `npm test` on pushes to `main` and pull requests; only the agent who merges runs
  the browser suites. See `review.md` (2026-10-29)
  for the review of 4.16.2–4.25.0, what it fixed and the one list of what is still open.

Never run against the real thing:

- Google Images beyond two pasted results pages (4.65.1: the page's data and the open
  preview were read from a whole page, scanned in a test browser, not in the extension on live
  Google): whether the data still comes with results loaded by scrolling, and Google's image
  packs on an "All" search.
- One tab of a site (4.85.0) in a real browser: a tab loaded in the background mounting nothing
  until shown (headless Chromium never hides a tab: tested with the browser stood in for,
  `tests/site-tab.test.mjs`), a window regaining the focus from another program, and the
  extension's window connecting to a resting tab. Next for memory, if wanted: the registered
  script as a small loader that has the worker put the bundle in once the tab is used, so a tab
  never looked at holds none of the 1 MB of code.
- Anything on live Instagram (overlay, Reels tab, audio pairing, post details, stories'
  layout (4.34.0), the API answers re-dl reads for a reel's post: their shape is assumed, 4.32.0).
- X/Twitter details, YouTube item handling, card downloads. The video and its picture as one item (4.113.0): + over an X player, a not-mounted video's picture or a GIF, and an Instagram reel's cover, tested on stand-in pages built like the sites' (`tests/browser-video-poster.mjs`), not on x.com or instagram.com.
- TikTok (4.114.0): everything; the stand-in follows a pasted /following page. Unknown: the real stacking
  of the overlay, video and cover under the pointer; the answers' field names (`playAddr` with
  `mime_type=video_mp4`, `avatarThumb` as a string or a list); whether the file plays in the panel's
  `<video>` with only the page's cookies; the DOM of profile grids and video pages, and the rehydration
  shape; whether ids carry the time in their top 32 bits; how long covers and files last.
- A page's own video (4.72.0) on live sites: tested on stand-in pages (a file, a blob player
  with its playlist fetched, a declared Vimeo frame, a JW Player setup). Real players' setups
  vary; the yt-dlp fallback to the player (`yt-dlp-run`'s `player`) never ran (no host in tests).
- The toolbar button turning a site on in a real Chrome or Brave (tests turn sites on
  through the worker; Chrome has no test hook for the toolbar). 4.26.0 makes it ask
  for nothing where access was granted at install.
- The Mac's Control+click (4.26.0): tested with a Mac's platform reported to Linux
  Chromium and the right click made by hand.
- yt-dlp through the browser. The host was only driven directly, on an error path and
  on one YouTube URL.

## 1. Housekeeping first

- [x] **Commit the work.** (Done: commits name their version and change since 4.x.) 30+ files are uncommitted and every past commit is named "a".
      Commit in pieces (overlay, yt-dlp, Instagram, article, tests, docs) so a bad change
      can be found and reverted.
- [x] **Delete the legacy console scripts** (gone) `content.js` and `gallery-image-collector.js`
      in the repo root (1100 lines). The build never reads them; `dist/content.js` comes
      from `src/content.tsx`.
- [x] **Delete `chat-capture-handoff.md`** (gone): it describes porting the chat feature, which
      is done.
- [x] `claude.md` and `AGENTS.md` are the same text; keep one. (`CLAUDE.md` imports
      `AGENTS.md` and adds only the merge into `main`, 4.22.1.)
- [x] Add `.gitattributes` (there) (`* text=auto eol=lf`). Files currently flip between LF and
      CRLF, which is what the git warnings are about.
- [ ] Rename the extension: the manifest still says "IG Network Capture" 3.2.0. Add icons
      (there is no `icons/` folder, so the toolbar shows a letter).

## 2. Decide: one item model

The proposal: `mediaUrl` → `thumbnailUrl`, `postUrl` → `sourcePage`, `linkUrl` →
`mediaPage`, `directUrls` → `directMedia`.

The direction is right, and it is the main thing holding the features together, but it
is a model change, not a rename:

- `mediaUrl` is the thumbnail only for items saved with **+**. For detected images,
  Instagram media and tweets it is the file itself. `thumbnailUrl` also already exists
  (a video's poster).
- `postUrl` is the source page for gallery items, but for Instagram and tweets it is the
  post, which is the media's own page.
- `mediaUrl` is the identity of an item everywhere: the saved map, the blocked list,
  `unsave`, `dimensions`, the detected key. YouTube thumbnails are already rewritten to
  one canonical URL to work around this.

Proposed shape:

| New field | Holds | Comes from |
|---|---|---|
| `id` | Stable identity | `mediaPage` for thumbnail items; the file URL otherwise |
| `thumbnailUrl` | Image shown for the item | `mediaUrl` of **+** items; old `thumbnailUrl` |
| `directMedia` | Direct file URLs, possibly empty | `directUrls`; `[mediaUrl]` for detected files |
| `mediaPage` | The media's own page | `linkUrl`; `postUrl` for Instagram and tweets |
| `sourcePage` | Page it was found on | `postUrl` for gallery items |

- [x] **Identity moved from the media URL to `id`** (2026-10-05). A saved item's `id` is
      the page it links to, a file of its Instagram post (post + file name), else its
      media URL (`savedId` in `model.ts`). `LibraryState.version` is 2; `migrate` gives
      stored items their ids. Old exports import unchanged: an import works the ids out.
- [ ] **The field renames were not done.** They are not needed for the bundling and
      touch every file; decide whether they are still wanted. `mediaUrl` still means
      "the file, or the thumbnail of a linked item".
- [ ] Items saved apart before ids existed, but now one thing (two thumbnails of one
      page), were kept apart by the migration (the later ones get `#2`, `#3` on their
      id) rather than merged silently. Offer a "merge duplicates" action, or leave it.
- [ ] Instagram ids rest on the file name staying the same when Instagram re-signs a
      URL. True for images in the URLs seen so far; not checked for video streams, and
      nothing here has run on live Instagram.

## 3. Correctness

- [ ] **Instagram detection needs a page-context interceptor.** `NetworkInterceptor`
      replaced `fetch` and `XMLHttpRequest` from the content script's isolated world,
      where the page never sees them, so those hooks captured nothing (removed in the deep
      review's F11, undo: `tests/network-interceptor.test.mjs`). Only the
      PerformanceObserver and the DOM scan work. A script in the page's world (like
      `tw-interceptor.js`) reading Instagram's API replies would give, per post: the
      shortcode, caption, author and date, and its video URLs (to be checked: these
      are expected to include a single file with sound). That would replace the audio
      pairing, the post-attribution guesses and most of `postDetails.ts`.
- [ ] **Reels tab and feeds attribute streams loosely.** Preloaded streams of the next
      reel are assigned to the reel in the address bar, and each scan assigns the page's
      whole resource history to the open post (`DomScanner.scanPerformanceEntries`).
      Fixed by the interceptor above. 4.51.0: on the Reels tab and stories the page's answers
      now move what they name to its own reel or story (`MediaCollection.notePages`); files no
      answer names (the first page's embedded data, feeds) still go to the page showing.
- [ ] **A carousel's slide order** (4.71.0, export ▾): a post's group is in the order its slides
      were found, the carousel's own when clicked through forwards. A slide's place is in the page
      (its `<li>`'s `translateX`) and in Instagram's answers (`carousel_media`); keeping it on each
      item would let the group (and its export) sort by it, and say when slides are missing.
- [ ] **A carousel slide's `ig_cache_key`** (4.51.0, unverified): it may be the slide's own id, so
      the post worked out from it would not open. find source prefers a detected copy; check one
      carousel live, and if so take the post from a detected copy or an answer only.
- [ ] **A story or DM picture without `efg`** gets a `/p/` link from its `ig_cache_key`
      (`postUrlFromCdn`), which opens nothing. Check live which addresses carry it.
- [ ] **Toolbar yt-dlp on Instagram saves nothing.** Only the gallery panel handles the
      result. Handling it in the Instagram panel would also give reels with sound.
- [ ] **Saved items' links match by exact address only** (4.56.0 `useLinkCheck`): an older item whose
      signed CDN address has changed since isn't found. A match by file name on the item's own page
      (as re-dl's `freshMatches`) would reach them; and an item whose link was taken by mistake is only
      offered the right one when that thumbnail is seen. Never tried on real sites.
- [x] **The backfill could attach a wrong link or title and never corrected it.** Fixed
      2026-10-05: nothing looks up a link for a saved item any more. The option is now
      "Take titles from linked pages", off by default, and does one thing: on the page an
      item links to, the item takes that page's own title (`titleFromPage`), replacing
      one read from a card. **+** uses a card's link only when the card links to one page.
- [x] **Saving let the detected copy override the request.** Merging is field by field
      and an empty value never replaces one. Updates to a saved item no longer go
      through `save`: `update` and `refresh` address it by id and do nothing when it was
      removed meanwhile.
- [x] **Stray merging removed saved items silently.** `mergeStrays` is deleted. Nothing
      is folded after the fact; a save lands on the item with its id.
- [ ] **A thumbnail whose link redirects is not recognised on the page it redirects
      to**, so the toolbar's yt-dlp result there becomes a second item (one per page,
      updated by later runs). The item's own yt-dlp button works. Recognising the
      redirect needs the `webNavigation` permission, or yt-dlp reporting the final
      address (`--print webpage_url`) so the item can remember it.
- [x] **Double injection of a content script throws** (fixed: the bundles are `iife`) `Identifier '…' has already been
      declared`: the bundles are not wrapped, and the install-time injection
      (`background.ts`, `onInstalled`) can land on a tab where the declared script
      already ran. Harmless (the first copy keeps running) but it failed
      `browser-smoke.mjs` once in four runs. Fix: `output.format: 'iife'` in
      `vite.config.ts`.
- [ ] **Unexplained:** in two early runs of a throwaway browser probe, **+** on a
      thumbnail did not turn into **✓** (no error shown). Not reproduced in 20 further
      runs of the same steps, nor in the project's tests. Replying to a tab that has
      navigated away was checked and does not throw.
- [ ] Replacing an expired URL matches the detected file by name on the item's page.
      A site that puts the token in the path (not the query) never matches; such an
      item can only be saved again.
- [ ] **yt-dlp discrepancy between the toolbar and an item's button** on some sites is
      unexplained. Both pass the same URL. Next test: load the page, then use the item's
      button from another tab.
- [x] **The gallery scan dropped relative `srcset` URLs** (found 4.17.0): fixed in 4.18.0,
      which detects every size a site offers and lists them as one entry, largest first
      (`src/lib/imageSizes.ts`).
- [ ] **Extensionless image addresses are not detected at all**: `isImageUrl` wants a file
      extension (or `format=`), so `/_next/image?url=…&w=640`, `…/photo?w=400` and the like
      are skipped, their sizes too. Accepting any `<img>`/`srcset` address would fix it but
      lists more of a page (avatars, UI images the size filter then has to hide).
- [ ] A detected picture keeps the link an earlier scan gave it when a later scan finds it
      shared by cards linking to different pages (a placeholder seen in one card first):
      `collect` never empties a field. Saved from the list, it gets that card's link.
- [x] `fullScan` (gone) (scroll the whole page and scan) exists in `GalleryContext` and the
      engine but no button calls it. Expose it or delete it.
- [ ] Bookmark export titles ignore the new `title` field.
- [ ] The yt-dlp download reports only failures in its first 5 seconds, always writes to
      `~/Downloads`, and its child process may be killed when the browser closes the host.

## 4. Efficiency

- [x] **Every page load transfers the whole library to the tab.** Done in 4.44.0: a tab
      without a panel is sent the saved list's index (`tabIndex.ts`), not its saved and
      blocked items. It still gets the detected list (up to 2000 items, from every tab):
      sending it only this tab's finds would be next.
- [ ] **Every write stores the whole library** as one IndexedDB value. Fine now; split
      detected, saved and blocked into separate keys when it grows.
- [x] **React is injected into every page** (about 225 KB per content script). Done in 4.43.0:
      `react` is aliased to `preact/compat`, about 120 KB less per bundle.
- [ ] **The saved list renders every item.** Paginate or virtualize; with the panel and
      list left open (both are remembered) this mounts on every page. Since 4.43.0 a card
      holds its picture or video only while near the screen (`useNearViewport`), so scrolling
      no longer piles up media (the 500 MB tabs); the cards themselves are still all mounted.
- [ ] **Gallery scans re-read every script on every scan** (X/Twitter, Reddit, RedGifs,
      KVS), up to twice a second with Auto on. Remember scanned script elements.
- [x] The backfill kept scanning for saved items that can never be completed. Gone with
      the backfill: the title lookup reads no page content, only the page's own title.
- [x] `blocked` is capped at the last 5000 (`MAX_BLOCKED`); it is still rebuilt into a Set on every render of the
      gallery provider.
- [x] `thumbnailsIn` measured every image under a container on hover. `cardOf`
      (`src/lib/thumbnailLink.ts`) now stops at the first other thumbnail (4.17.0), which
      the scan needed too (it asks it of every unlinked picture); no cache was needed.

## 5. Security and privacy

Reviewed and fine: every message handler checks the sender is this extension, the
native host only accepts the registered extension ID, yt-dlp gets its URL after `--`
with no shell, and nothing is loaded from remote.

- [x] Python detectors default off and disclose full HTML, including logged-in content,
      next to the option. A per-site allowlist remains a possible future improvement.
- [x] ~~`<all_urls>` with a button on every page is broad. Consider an on/off list per site.~~
      Done in 4.1.0: nothing runs on a site until it is turned on (toolbar button),
      kept across restarts since 4.9.0. `<all_urls>` stays as the host permission that
      turning a site on uses.
- [x] Clicking the page under what the extension shows: hold Ctrl to see through it
      (4.16.0, `seeThroughWhileHeld` in browser-guard); the thumbnail + and × stay
      clickable through it (4.18.0); a link clicked through it with Ctrl held opens in the
      tab, as a plain click (4.19.0).
- [x] Show the user what the guards do: the guard log in the logs (⛨), each line with its
      facts and code (4.21.0).
- [ ] The guard log doesn't cover the panel's own previews in a page (they are the page's
      requests, with its Referer) or what the Python detectors fetch; it could.
- [x] Removed redundant `activeTab` permission in 3.2.1.
- [x] **Clickjacking of the panel: move it into an extension window, as the default.**
      Done in 4.12 (`extension-window-plan.md`, `review.md` 2026-10-21).
      On a site turned on, the page can lay its own layer over the panel: hide it, catch
      the clicks meant for it, or show fake controls over it with gaps that pass clicks
      through (to "remove all", a download). The 4.4.0 window (⋯ → Open in new window) does
      not fix it: a Document Picture-in-Picture window is the page's own, and a test page
      laid a layer over it 300ms after it opened and caught the click. The fix is a
      `chrome.windows.create({ type: 'popup' })` window on an extension page, which no
      site can reach. Split the panel: a small agent in the page (scan, page actions,
      Instagram/X capture, only where turned on) and the UI in the extension window,
      talking by messages (detected items, logs, scan and page-action commands, status).
      Library, export, yt-dlp and settings already live outside the page. Keep the
      in-page panel as an option until the window's tests pass, then make the window
      the default. It also survives navigation, which the 4.4.0 window can't.
      **Plan and progress: `extension-window-plan.md`** (phase 1 done in 4.7.2).
- [ ] Article export leaves `srcset` URLs relative, so some images break when the file is
      opened locally.

## 6. Dead code to remove

- [x] (gone) `ExportManager`, `capture/exporters/*`, `capture/index.ts` and the export methods
      on `CaptureEngine`: nothing calls them since exports moved to `library/export.ts`.
- [ ] `GalleryEngine.copyAll`, `exportBookmarks`, `getFileType`, `getTwResolutionLabel`.
- [ ] The fetch and XHR hooks in `NetworkInterceptor` (see section 3).
- [ ] `GalleryEngine.ts` is 1370 lines; split the per-site scanners (Reddit, RedGifs,
      X/Twitter, KVS) into their own files when touching it.

## 7. Tests to add

- [x] (`tests/python-yt-dlp.test.mjs`) Host tests for the `ytdlp` and `ytdlpDownload` requests with a fake `yt-dlp` on
      `PATH`.
- [ ] Unit tests for `postDetails.ts`, `postUrl.ts` and the audio pairing in
      `MediaCollection`, from saved copies of real Instagram markup and URLs.
- [x] A browser test for the Instagram bundle: `tests/browser-instagram.mjs`, on a
      made-up instagram.com (not a saved real page yet).
- [x] Add Playwright as a dev dependency so `npm run test:browser` works out of the box
  (4.16.3; once per machine: `npx playwright install chromium`).

## 8. Later

- **Media in saves (4.129.0), left open.** (1) Try "player" on a real YouTube embed opened from disk: YouTube
  may refuse a player whose page sends no Referer (its error 153); the link under it stays. (2) "video file"
  for a page's own player that plays a stream (a `blob:` video: Reddit, X): the detected list knows its file
  (the site scanners), but nothing ties it to its element, so the save keeps the poster only. (3) Vimeo and the
  other players have no picture (no request to their APIs is made): a link only. (4) Save article stays linked
  (no file of its own): its largest pictures load from the site when it is opened, as before. (5) The phone's
  Save page (`mobile/index.html`) still takes the size shown.

- **TikTok (4.114.0), left open.** (1) Try it on tiktok.com (above). (2) The first videos of a feed,
  whose answers came before any hover, save without their file: reading them would mean tapping from
  the page's start, against browser-guard RULES.md 1.1b; yt-dlp's buttons find the file meanwhile. (3) The
  detected list: a scan lists no TikTok video as one card (`GalleryEngine` could list it through
  `tikTokVideoAt`). (4) Photo posts (`/photo/<id>`, `imagePost.images`) as one group. (5) A renamed
  handle makes a second card (the id alone could be the key). (6) The cover and file expire: a refresh
  like re-dl's.

- **Archive X (4.99.0), left open.** (1) Try it on x.com: the selectors are the owner's scripts' and
  the gallery scan's, the test page is made up (`tests/browser-x-archive.mjs`). (2) Resume across a
  reload or from an earlier file: now only within the tab's stay on the page (`archives`,
  `src/lib/xArchive.ts`). (3) Straight into the saved list instead of a file (a post without media
  has no picture for a card). (4) How many videos get their file on the real site: it depends on
  X's list data naming `video.twimg.com` files, which `tw-interceptor.js` reads. Since 4.112.0 each
  post's media comes from those answers (`extended_entities`, the post store): check on x.com that a
  video post (the owner's NASA one) saves its file and poster.

- ~~**No background** keeps the panel's area taking clicks~~ Done in 4.28.0: the empty parts are the page's; a handle moves and a grip resizes. Check the handle and grip by eye in a real browser.

- [x] The extension's security and privacy model is reusable in `packages/browser-guard`
  (4.15.0), and the extension runs on it rather than on copies (4.16.2).
- [x] browser-guard: tests for `pageHost`, `extensionRequests`, `inertCopy`; the app's
  browser tests launched through `testing/`; `agentPort` (React) out of `index.ts` (4.16.3).
- [x] browser-guard: the port without React, its name a parameter, its tests in the
  package; optional peers declared (4.16.5).
- [ ] browser-guard, for use beyond these projects: a JavaScript build with type
  declarations, its own changelog, a second project using it, Firefox.
- [ ] ~~Safari~~ Dropped (4.22.0): the owner decommissioned Safari as not extension-friendly;
  its code stays, unbuilt and untested. What was open, should it ever come back:
  Safari (4.17.0 builds for it; nothing has run in a real Safari yet): on a Mac, run
  browser-guard's PENTEST.md §8. Then decide from what it shows:
  - whether the window's pictures get a cookie planted (Safari can't strip `Set-Cookie`):
    if so, load them through the worker without cookies (blob: URLs) in Safari;
  - whether the library (IndexedDB) survives a Safari restart: if not, keep it in
    `chrome.storage.local` there (`unlimitedStorage`);
  - what a private window may save (Chrome's incognito too, when allowed);
  - whether Save page still gets a page's CDN files with access granted site by site.
- [x] browser-guard: report, rather than swallow, a failed `installSessionRules` or
  start-up registration in `siteActivation` (4.16.4).

- [ ] Instagram grouping (4.51.0) trusts each file's `postUrl`: a network video found on
  the feed takes the post in view (`getPostUrlOrFallback`), so it can join a neighbour's
  group. Never checked on live Instagram.

- Pass the browser's cookies to yt-dlp (needs the `cookies` permission), for Instagram
  and for sites that block yt-dlp's own requests.
- Archive media on save, since direct URLs expire.

- [ ] The queue of links (4.91.0), what is left: it shows with the on-page button only (not in the
  extension's window, nor while the panel is open in the page); no reordering; a pasted link has a
  picture only if it is YouTube's; not tried with the browser's real right-click menu (the tests
  call the worker's `queueMenuLink`), nor on live YouTube.
- [ ] **reader** on a queued link (4.94.0): the owner's clipper fork needs the lines in
  `clipper-reader-request.md` (not made: their repository); not tried with the real clipper (a
  stand-in extension in the tests); the default id is the store's from memory.
- [ ] The arrow to the page's top (4.90.0) is not shown while the panel is open in the page.
- [x] (Fixed from the deep review of 4.101.0, Q2 to Q5; queue.) The queue, from the review of 4.90.0–4.98.0 (`review.md`, 4.98.1), low: **reader** asks the
  clipper without checking the tab is still on the link; ⋯ → Queue in a window that follows no tab
  sends no `tabId`; the page and the worker both write the queue; no length cap on its addresses.
- [x] The queue's pictures asked for on other sites, and the window's from the local network (4.98.1).

## 9. From the UX review of 4.47.0 (2026-11-09)

The review drove the test build (the panel in the page, the extension's window at 1000, 460
and 380 px, Instagram's panel on a stand-in post) and checked each recommendation against
what the changelog says the owner asked for.

- [x] A group's cover is blank in the window; an emptied list says "scan a page" with media
      found; the saved button leaves archived items out; the header's count sits under the
      panel's name; muted and status text under 4.5:1 in the light themes; menus ignore
      Escape and close when a list scrolls (all 4.48.0).
- [x] An emptied list only said the filters hide everything: it now offers "n detected outside
      filter", which loosens the chips as little as it must (4.51.0, the owner's ask).

Left, each on the owner's word (they change how the panel works, not what it gets wrong):

- [x] **Undo** for a card's × (which also blocks the item), remove, and Clear: one slip
      loses items, and "Unblock removed items" is the only way back, for all of them at once.
      Done for ×, remove and unblocking, with a list to unblock one at a time (section 13, F2; undo); Clear still asks first.
- [ ] **Clear out of the export menus.** `exp` holds Export, Import, Clear and Backups: the
      destructive items sit a row from the harmless ones. One Options with sections would hold
      the settings now spread over ⋯, options and both `exp` menus.
- [x] **The hover preview** (`MediaCard.tsx`) opens as the pointer enters any part of a card and
      loads the full media: crossing a list fetches each card's file. After a short delay, or
      from the thumbnail only. (design: from the thumbnail only, after 300 ms or on its focus; D4.)
- [ ] **The search text is kept across restarts** (`listFilter` in `uiState.ts`, 4.46.0).
      4.48.0 says when it empties a list; whether it should be forgotten when the browser
      closes is the owner's call.
- [ ] **Tabs without a panel still get the whole detected list** (up to 2000 items); only the
      saved list is an index there (4.44.0). They need their own page's items at most.
- [ ] With 889 cards in the detected list (nothing filtered) the window held 19,570 DOM nodes
      and 20 MB of JS heap, 13 pictures loaded: fine today; the saved list's windowing
      (4.43.0) is what to copy if it grows.

Withdrawn after checking the changelog, so no one proposes them again without asking: stopping
the saved list from opening on a match (the owner asked for it, 4.39.0); "restore" for "pull
out" (4.41.0); a second search box for the saved list (one field for every list, 4.46.0);
menu headings inside their menus (the spill is the style); "no icons" is the size filter's own
option, not a mislabel.

## 10. From the review of the replace flow and exports at 4.48.1 (2026-11-10)

Built in 4.50.0: its steps 1 to 6 (replace all ready, the shown address, rows that say where
they stand, staying on re-dl, order and labels, a scan of the page opened) and the export shape
(`thumbnailUrl` as the shown address, `sizes`). Left:

- [ ] **Undo, and the old URL kept until export** (step 8). A replacement still discards the old
      address at once. Its thumbnail and sizes are refreshed with it (done); the audio stream of a
      video is not, unless the copy found carries one.
- [ ] **Expiry read from the URL** (step 9): `oe` (cdnLookup.ts), `expire` (youtube.ts),
      `expires`, `X-Amz-Date` + `X-Amz-Expires`. One function, then re-dl lists what has expired
      without keywords, and items saved in the extension too (`expiredUrl` still wants `imported`).
- [ ] **Likely matches** (step 10): a renamed thumbnail with the same link, the only media of its
      page, the same measures; offered apart, with both pictures, never in **replace n ready**.
- [ ] **Open next, one reused tab** (step 11).
- [ ] **Cards drawn from thumbnails** (step 12). `thumbnailUrl` is there now; a card would have
      to stop measuring the item from the picture it draws (`MediaCard.tsx` `dimensions`).
- [ ] **A thumbnail of a page in the URL list and bookmarks.** Not built: an image with a
      `linkUrl` may be a video's thumbnail or a picture linking to its own page, and nothing
      tells them apart before yt-dlp ran; a page address in a .txt would import as media.
- [ ] **Instagram videos carry no thumbnail** (the capture engine keeps none).
- [ ] **Pairs by the page's picture, saved in the other order** (4.55.0). A full picture saved
      before its thumbnail pairs with it later by its file name (`sameImage`) only: paired by the
      page's share image or only large picture (`pageImage`, detected-only), the thumbnail saved
      after it is a second item. Pairing by an id in the address (`?id=123`) isn't done either.
- [ ] **A detected card after a replacement.** When the item took a shown address and the card
      is the full-size one worked out from it, the card doesn't show it saved (another file).
- [ ] The keywords box always on top; no picture in a row; an **export the replaced** button there.

## 11. Page capture on a phone (`mobile/`, 4.61.0)

- [x] A phone web app (`mobile/index.html`) and its server (`mobile/server.py`): SingleFile-style
      capture, the page's media, yt-dlp, pairing by code, `~/Captures/<site>/`, HTTPS with the
      cs-learning hub's certificate (4.61.0).
- [ ] Seen on a real iPhone: add to home screen, pairing, share sheet (files and Save to Photos),
      a download from the server, the Shortcut with `?url=`. Only Chromium at an iPhone's size so far.
- [x] **Run scripts** (Playwright for Python) run and tested; its requests now go through the server's
      guard (4.66.0).
- [x] **Every part** (4.66.0): the server's browser opens every tab, disclosure and "more", scrolls to the
      end and starts the media, records everything as a WACZ beside the copy, and the copy is made from
      the recording (`mobile/archive.py`). Validated with py-wacz (`wacz validate`) and warcio by hand.
- [x] Replay of a kept WACZ with its scripts (4.72.0): ReplayWeb.page 2.5.4, installed beside the server
      (the owner chose an optional install over bundling AGPL code or writing a replayer), served on its
      own origin (8766) by ticket, its replayed pages' policy narrowed (`mobile/replay.py`).
- [x] Each output's size shown before it is saved; a PDF and a full-page picture beside the archive
      (4.72.0, asked: "show file size of wacz before downloading etc, also can they be viewed in other format").
- [x] `npm run build` keeps an installed replay at the version pinned in `mobile/replay/package.json`;
      `npm run replay:install` installs it (4.77.0, asked: "make sure any changes to the replay stuff,
      updates are bundled into the npm run build"). Moving the pin: check the new version's service worker
      policy against `replay.REPLAYED_POLICY` first, or the server refuses to serve it.
- [x] `npm run capture` starts the server with this computer's Python (`scripts/capture.mjs`), and the
      cs-learning hub's `npm run start:network` starts it from `../ig-rb-ext` beside it (4.77.0, asked:
      "do I need to keep running the python3 mobile/server.py ... make it an auto part of the npm run
      start:network in cs-learning hub, OR make it a npm command in ig-rb-ext, both").
- [ ] Replay from the hub: the hub's Capture page (the other half of the plan) asks the capture server
      for a ticket and opens it; the PDF and picture already show in the hub as files.
- [ ] Not seen on the iPhone: Safari's service worker on the replay port, the share sheet for a PDF or
      picture, a long page's picture (Chromium pictures up to its limit; taller pages are cut).
- [ ] WebRTC from a replayed page is not stopped (no policy covers it).
- [ ] Behaviors are generic (tabs, `aria-expanded`, "more" by its words). Site-specific ones
      (Webrecorder's for Instagram, X, YouTube comments) are not written; a site that opens panels
      on hover, or by an element with neither role nor words, stays shut.
- [ ] A WACZ's POST answers are indexed with `method` but not keyed by their body, so a replayer
      may not match a POST made twice with different bodies.
- [ ] A redirect from a public page to a local address: refused by the same check, untested.
- [ ] Same-origin frames are links, not copied in (the extension copies them); `<noscript>` content
      is dropped, as the extension does, though a page fetched without scripts would show it.
- [ ] Instagram and other signed-in sites: only through yt-dlp's cookies (its config file) and
      only for their videos; the page itself comes as a logged-out visitor sees it.
- [x] Limits per address on connections and pairing tries, as cs-learning's `SUITE.html` asks (4.61.1).
- [x] An empty or damaged token file (a power cut) opened the API to everyone; replaced at start now,
      written synced, and an empty token matches nothing (4.62.1).
- [ ] Pairing as `SUITE.html` asks: the code used in a key exchange (a PAKE) rather than traded for
      a token; a token per phone, so one can be forgotten without the others.
- [ ] The hub's "+ → Capture a page" (cs-learning pull request #59), and `~/Captures` served there by
      hand (`npm run add-folder`).
- [x] Captures read in the hub as a page (4.63.0): the reader's typeface allowed (`font-src 'self'`),
      linked videos and sounds kept beside the page and linked there, tabs and "show more" as `<details>`.
      Checked against the hub's policy in a stand-in, not in the hub itself.
- [ ] Still static in the hub (and anywhere without scripts): carousels, "load more", lazy lists a
      script fills, video players built by script (`<video>` alone plays). Streams (`.m3u8`, `.mpd`)
      stay linked: yt-dlp's Keep in Captures is the way to have them.
- [ ] The extension's chat and article HTML exports link their pictures remotely (`CHAT_POLICY`'s
      `img-src http: https:`), so in the hub, which loads nothing from other sites, they show no
      pictures; Save page with "Embed videos" off links videos the same way. Since 4.80.0 a chat's
      export keeps the pictures the page itself holds (its own site's, `data:` ones) in the file;
      another site's are still linked, and the article export is unchanged.
- [x] Save article: a video's transcript as paragraphs linked to their times (4.83.0,
  `src/lib/transcript.ts`, `tests/browser-transcript.mjs`).
- [x] Save slides: the transcript's paragraphs beside the video's frames (4.84.0, `src/lib/slides.ts`).
- [x] Save slides: smaller pictures (4.88.0): 960px wide, WebP at 0.7 (JPEG where no WebP is written), a
  third or less of the file it was.
- [x] Save slides: a picture that stays up is written once, the paragraphs said over it under it, only
  one after another (4.89.0; `lookOf`, `sameLook`, `grouped` in `src/lib/slides.ts`).
- [ ] Save slides (4.89.0), what is left: how alike two frames must be (`CELL_DIFFERS`,
  `CELLS_MAY_DIFFER`) is a guess, **not tried on a real lecture**. (Printed, a slide with more paragraphs
  than fit its page was cut off: fixed in 4.89.1, it goes on over the next pages.)
- [ ] Save slides (4.84.0), what is left: **never run on live YouTube** (tested on a stand-in player: a
  MediaSource video in a frame of the page's own site). Unknown there: whether YouTube's player
  loads a moment it is moved to while paused, within `SEEK_MS` (10s); whether it stays paused and
  silent (the `<video>` is set directly, the player's own state isn't told); an advert is known
  only by `.ad-showing`. A video never played has no picture: the user is told to play it first,
  the player isn't started for them. The Markdown version (4.85.0) was not opened in the cs-learning
  hub: whether its renderer shows a picture named by reference (`![…][frame-1]`, `[frame-1]: data:…`)
  is assumed from Save chat's files, written the same way.
- [ ] Transcripts (4.83.0), what is left: only Obsidian's reader and its clipped notes are read
  (`.transcript .transcript-segment`), from one pasted page; YouTube's own transcript panel is
  not, nor a transcript on a video that isn't YouTube's (its times stay text, unlinked). The
  description's chapter list links to the video since 4.86.0.
- [ ] Save chat's folds (4.97.0): written without a real Claude Code row that has a thinking section
      (`claudeEntry` finds a fold's content by `aria-controls`, else beside its button), and the
      Markdown fold was not opened in Obsidian here. If the owner still sees one open: ask for that
      page's HTML, and which app shows the `.md`. Obsidian's own foldable callout
      (`> [!note]- Thinking`) would keep Markdown inside a fold, for Obsidian only.
- [ ] Save chat's times (4.82.0), what is left: the "More actions" menu's own markup on the owner's
      ChatGPT-shaped site was never seen (only its closed button), so `timeInMenu` reads a
      `<time>` or a row with an hour in it and is tested on a stand-in: check one saved chat
      there, and ask for the open menu's HTML if replies come out without a time. A prompt has a
      time only where the page shows one above its turn. AI Mode tells the day, not the hour;
      Gemini's messages have no time (no markup of it seen).
- [ ] Save chat on a claude.ai project saves the thread that is open beside the chat; the other
      threads are only marked where they start (4.80.0). Opening each in turn (a click on its line,
      a wait for its pane, then putting back what was open) would save them all in one go.
- [ ] One copier for the extension and the phone: `mobile/index.html` is a port of `savePage.ts`
      (and its own `SAVED_PAGE_POLICY`, lazy attributes, srcset picking), so a fix to Save page is
      made twice. Built from `src/` and `packages/browser-guard/src`, it would be the same code.

## 12. Orion on iOS (4.81.0)

- [x] A build for Orion on an iPhone (`npm run build:orion`, `scripts/orion.mjs`): the panel as the
      toolbar button's popup, scripts put in as pages load, the worker starting without the APIs
      it can do without (4.81.0). README "Orion on iOS".
- [ ] **Not run in Orion.** From the owner's first try, note: which file installs (`.zip` or
      `.xpi`); whether the popup opens and what "This browser lacks…" lists; whether **turn on**
      puts the button into the page and the popup lists the page's media; whether a later page of
      the site gets it without "reconnect" (`tabs.onUpdated`); whether a save reaches Files.
- [ ] Cookies on the popup's pictures where `declarativeNetRequest` is missing (`review.md`,
      2026-11-20): measure, then load them through the worker there.
- [ ] Whether the saved list (IndexedDB) outlives an Orion restart and an update of the extension.
- [ ] The popup at a phone's width: the header's row of buttons was laid out for a 320 px window
      and a mouse; not looked at on a touch screen.

## 13. From the deep review of 4.101.0 (2026-11-22)

The review is `/mnt/project-files/evaluations/deep-review-4.101.0.md` (the project's shared files);
its summary's top ten, as they stand:

- [x] Turning a site off stops a running Archive X, Save page or Save slides (M1; 4.101.1).
- [x] The phone capture server's yt-dlp refuses local-network addresses, as its other fetches do (S1; security). Its own redirects stay unchecked (a checking proxy would close that).
- [x] The site list and the Reader's extension id kept where content scripts can't write (`trustedStore.ts`), the reader id set from the window only, the queue's step only to a web address (S2; security).
- [x] Archive X: a post saying "Something went wrong" no longer hides X's banner from Retry; a banner every Retry leaves up ends the run as `error`, its file `-partial` (S3; security).
- [ ] Try the "Never run against the real thing" list on live sites, keeping real pages as fixtures (F1).
- [x] One undo for card ×, remove, unblock-all and the queue's clear (F2, D8; undo): "undo" for a few
      seconds under the panel (`components/Undo.tsx`: `offerUndo`, `UndoRow`) and in the queue; what × removed
      has its own list in the saved list's exp, each unblocked alone or all. The queue's clear has its own undo, under the links, away from
      "reader id", and the footer × is "hide" (design). Clear (everything, imported) still asks first and has no undo.
- [x] Archive X's output findable (F3, contained; undo): its message says where to import it, and an import lists what
      it put in the archive on top of the archived tab, with "pull these out to saved". Merging the tabs is left (owner's call).
- [x] The html menu's rows say what they are (F4, contained; undo): the button's title names every row there, the
      rows read "X posts: archive" and "Video and sound: yt-dlp". Renaming html and exp, one Options flyout: left (owner's call, section 9).
- [x] Dead code (F11; undo): the Instagram engine's fetch and XMLHttpRequest wrappers in the isolated world (which
      caught nothing the page asked for) are gone, and App.tsx is the one page shell (GalleryApp.tsx removed). Left:
      Safari (moving it to a branch or tag is the owner's) and the Python detectors (an option users have: fold or drop on the owner's word).
- [x] The worker the queue's one writer; "queue full" and "already queued" said; room made by dropping seen links (Q1, Q4; queue).
- [x] The window's Queue and the reader check the tab they act on (Q2, Q3; queue). A link that
  redirects is left without the Reader too (the browser tells no redirect apart from a page gone on
  to without `webNavigation`); the queue says so.
- [x] Queued addresses and pictures capped at 2048 characters, titles at 160, in the worker (Q5; queue).
- [x] The reader's note shown only where the queue is open (Q6; queue); worded by case (no id, no answer, answered without the Reader).
- [x] The queue exported and imported as JSON and as a Markdown list `- [title](url)`, in its ⋯ (Q8; queue).
- [x] The comments that said opened links leave the queue (Q9; queue).
- [ ] "Seen" by position (Q7): `openedAt` per link, then "clear seen". Left: it changes the documented
  dimming and what room-making drops, and the export's shape; for the owner to choose.
- [x] Cards draw the smaller copy, not X's `name=orig` (about 10 MB a card, M2; `claude/review-memory`).
      The copy drawn is never taken for the original's size (`MediaCard.tsx`, `tests/browser-card-media.mjs`).
- [x] CI (F8; claude/review-ci): `.github/workflows/test.yml` runs `npm ci` and `npm test` on pushes to `main` and pull requests.
- [ ] Version numbers not reused across branches (F8): unchanged; merging `origin/main` before bumping (AGENTS.md §21) and CLAUDE.md's merge step keep most apart, but CLAUDE.md still lets two branches keep the same number. Changing that rule is the owner's call.
- [ ] The browser suite in CI too (F8): needs Playwright's Chromium installed in the job (the workflow's comment says how), and a runner that runs every suite and prints a table.
- [x] Obsidian properties on Markdown exports, file names that keep non-ASCII letters (N1, N2) (exports).
- [x] Quick actions on keyboard focus, a header count that fits, 3:1 ink in every theme (D1 to D3) (design).
- [x] The card preview from the thumbnail only, after a rest, never over its card (D4) (design).
- [ ] Narrow window and Orion popup: flyouts as tabs over the panel body (D5). Not done (design):
      no contained fix; it changes how the window lays out every flyout, an owner's call on the tabs.
- [x] Menus to screen readers and the keyboard (D6) (design): `aria-expanded`, no `aria-pressed` on a
      menu's button, switches `aria-pressed` (`checked` on `DropdownItem`, the ✓ drawn in a column),
      the focus on the first action, arrows, Home, End; every × named for what it does. Left: the
      `menu`/`menuitem` roles, which would rename every menu action that the browser suites find as a button.
- [x] The panel's name off an open flyout's exp and × (D7) (design).
- [x] Escape closes the flyout opened last and folds the queue, the focus back on its toggle (D9)
      (design); the panel itself stays open on Escape.

Its memory section (6), beyond the top ten, on `claude/review-memory`:

- [x] The engine's list and the agent's `sourcePages` keep the newest 2,000 (`MAX_DETECTED`), never
      what the last scan found, so an auto scan sends at most that (M3, review.md P2; `keepNewest` in
      `GalleryEngine.ts`, `tests/browser-engine-cap.mjs`).
- [ ] Still open from M3: a scan sends its whole (capped) list and the publisher compares every item
      by JSON (`snapshotChanges`); sending only `lastScanUrls` and what changed, an incremental
      `foundOn`, and pausing auto scan while a page action runs. The engine's per-URL maps
      (`videoThumbnails`, `shownAs`, `imageSizes`, …) are not trimmed with the list.
- [x] The library writes only the lists that changed: `detected`, `saved`, `blocked` under keys of
      their own (M4, review.md P3; `store.ts`, `tests/browser-library-store.mjs`).
- [x] X's in-page video store: one file per video, the largest, capped, read from the appended tail
      (M5; `tw-interceptor.js`, `xArchive.ts`, `tests/browser-tw-store.mjs`).
- [x] Archive X keeps only the last page's posts, not every page's for the tab's life (M6; `xArchive.ts`, `tests/browser-x-archive.mjs`).
- [x] Instagram's `MediaCollection` caps its maps with `seenUrls`; `clearResourceTimings` no longer
      called (M7, review.md L6; `tests/av-bundle.test.mjs`).
- [ ] The detected list mounts every card (M8; see section 9).

From 4.102.0:

- [ ] Archive X's pause and resume (this version) has never been run against x.com itself, only on the stand-in list in tests/browser-x-archive.mjs. Check four things there:
  - Scrolling by hand while paused, far up and back down: are the posts X drops and re-adds read again?
  - Pressing X's own Retry by hand while paused.
  - Resuming from a place far from where it paused.
  - Pausing from the extension's window while the X tab is in another window (rAF runs only while the tab is shown).
- [ ] Maybe: pause for Save page's "load lazy content" scrolling and for Save slides. PauseControl (src/lib/pauseControl.ts, `pausable()` in PageActionsContext.tsx) would take them the same way. Not asked for; left until the owner wants it.

From 4.103.0:

Never run against the real thing:
- Save chat from here on live claude.ai, ChatGPT, Gemini and Google's AI Mode. It was tested only on stand-ins that redraw their rows and load older turns at their top. Open questions:
  - whether a real list keeps the start message findable by its key while the question waits;
  - whether a sticky header hides the message counted as "the first whose top shows" (`view` takes the scroller's whole box);
  - whether Gemini and AI Mode rows (content keys, no number) leave out exactly the rows before the start.

- Save styled chat (4.124.0) on live claude.ai, ChatGPT and Gemini: tested on stand-ins only. Each message's row is put straight into the list it was in, so a wrapper between the two (a turn's box holding a prompt and its reply) is left out with its styles; check a saved chat looks right, and keep the row's wrappers if it doesn't.

Maybe later:
- "here" in a claude.ai project's main chat saves the chat alone. It could also save the open thread after it, whole.
- A start in a sub-thread pane can only be chosen by selecting text. The scrolled-to message is taken from the main chat only.
- "here" from the oldest loaded turn scrolls the chat near its top, which can set off the site's loader once. The turns it loads are left out, but the load could be avoided by not scrolling that far.

Flakes seen (not this change):
- `tests/browser-link-queue.mjs`, once, in the full run: the first queued link had no title or thumbnail yet.
- `tests/mobile-server.test.mjs` "addresses on this machine … are refused", once: fetch failed right after the 8-connections test.

Both passed when run again.

## Bundling review (2026-10-05)

The review that led to the rework, as written, then what was done about it.

> **Verdict: it is half-working, and the failing half writes wrong data into saved items
> that nothing later corrects, so yes, it is making a mess.** It can work, but not as
> retroactive matching. The parts that hold up are the ones keyed by something stable at
> save time; the parts that guess afterwards by comparing URL strings are the ones that
> fail.
>
> I ran the unit and browser suites plus my own probes of the reducer and of the built
> extension in headless Chromium. No project files were changed.
>
> | Part | Where | State |
> |---|---|---|
> | **+** on a thumbnail (image, link, title as one item) | `ThumbnailSaver.tsx:379` | Works; the project's browser test passes. The title pick can be wrong (below). |
> | YouTube: one item per video, streams attach to it | `youtube.ts`, `GalleryContext.tsx:139` | Sound by design, keyed by video ID. Not run here (live site). |
> | Numbered-sequence grouping | `sequenceGroups.ts` | Works, tests pass, display only. |
> | Instagram details filled in later | `model.ts:111` | Works, test passes, keyed by post URL. |
> | yt-dlp result attaches to the item that links to the page | `GalleryContext.tsx:156` | Fails on any address difference, and over-attaches. |
> | Folding separately saved items together | `model.ts:86` | Only on an identical URL string; its own test fails. |
> | Link/title backfill scan | `ThumbnailSaver.tsx:266` | Happy path passes; attaches wrong links and titles permanently. |
> | Instagram post as a bundle | `ThumbnailSaver.tsx:377` | Cannot hold: identity is the media URL, which rotates. Never run on the live site. |
>
> What the probes showed:
>
> - **Wrong link, then wrong title.** A saved photo with no link, opened on its own page
>   where the photo links to the next photo, took the next photo's page as its link.
>   Visiting that page then gave it the next photo's title. A link is only set when
>   missing (`ThumbnailSaver.tsx:295`), so this never corrects.
> - **Wrong title is final.** A card with a channel line above the video name was saved
>   as "Some Channel". Visiting the video's own page did not fix it. The `titleFromPage`
>   field meant for this exists in the model, but nothing sets or reads it.
> - **Attach misses on a redirect.** A thumbnail whose link redirected to the video's
>   final address did not get the yt-dlp result; it was saved as a second item.
> - **Attach overwrites unrelated items.** Two saved videos found on one page both
>   received that page's yt-dlp URL. Copy, export and download prefer direct URLs
>   (`export.ts:17`), so both now give the same other file instead of their own.
> - **Folding rarely fires.** The same video under two tokens stays as two items. When a
>   fold does fire, the folded item's size, author, caption and audio are dropped.
> - **Instagram duplicates.** The same post saved twice under rotated URLs becomes two
>   saved items.
> - **Updates go through `save`.** A late backfill or yt-dlp reply re-adds an item you
>   removed, and an update can change the "found on" page.
>
> The suite is also not green at HEAD, although `TODO.md` says it is: `npm test` is
> 30/31 (the fold test still expects folding by shared thumbnail, which was removed),
> and `npm run typecheck` fails at `LibraryContext.tsx:35`.
>
> **Recommendation:** stop the guessing and keep the deterministic parts.
>
> 1. Turn "Find links for saved media" off by default and cut it down to one job: taking
>    the title from the linked page itself.
> 2. Delete the "videos detected on this page" clause in the yt-dlp attach
>    (`GalleryContext.tsx:158`).
> 3. Do real bundling at save time with a stable key, as section 2 of `TODO.md`
>    proposes: the media's page for thumbnail items, the post URL for Instagram.
>    Attaching and re-saving then land on the same item and `mergeStrays` can be deleted.
>
> Steps 1 and 2 are small and stop new damage; step 3 is the model change.

What was done, each checked by a unit test or in the browser:

| Finding | Outcome |
|---|---|
| Wrong link, then wrong title | Fixed. No link is ever looked up for a saved item. |
| Wrong title is final | Fixed, with "Take titles from linked pages" on: the page's own title replaces it. |
| Attach misses on a redirect | Not fixed (see section 3). The result is now one item for the page, updated by later runs, instead of a loose item per URL. |
| Attach overwrites unrelated items | Fixed. Only the item that links to the page takes the URLs. |
| Folding rarely fires | Removed. A save lands on the item with its id; no folding. |
| Instagram duplicates | Fixed in the reducer (post + file name). Not run on live Instagram. |
| Updates go through `save` | Fixed: `update` and `refresh` by id. |
| Suite not green | Fixed: the fold test is replaced by tests of the new rules; the half-added `{ revision }` sync reply and `withoutLists`, which nothing produced or used, are removed. |

Also done in the same pass:

- The detected list of both panels is one `PinnedList`: it follows its bottom through any
  change in height, and **↓** returns to it.
- **Importing several files only read the first one** (clearing the file input emptied
  the list being read) and reported "from 0 file(s)". Fixed; imports are their own
  action, where what is saved already wins over a file.
- **Replace (n)**: keywords for URLs that expire, the imported items they pick out, their
  page one click away, **⟳** to take the URL the page shows now, and a green border on
  Export until the replacements are exported. See the README.
