# Changelog

Every change that ships bumps the version with `npm version patch|minor|major`
(it updates `package.json` and `manifest.json` together) and adds an entry here.
Patch: fixes. Minor: new features, options and changes in how it works. Major: only
when the owner decides a release is one.

## 4.131.0 — 2026-11-29

**A card's picture and its preview video are one card, whichever + saves it.** The owner: "I'm having a hard time believing they cant be combined more easily - sometimes pressing + on the webm auto adds the link title, but it doesnt necesaarily mean theyre both there - maybe make the link title UI look different so they dont get confused, evaluate this more deeply". Where they split, on their site's card (a picture in `<a href="/video/…/">`; hovered, a layer of the site's own over it plays `…-preview.webm` in a link to the same page): + on the preview saved the webm with no picture (the video has no `poster`); + on the picture saved the picture alone; and the two saved one after the other are one item (one page), the second replacing the first's media.

- **+ on the preview** (`src/components/ThumbnailSaver.tsx` `withCardPreview`, from `findThumbnail`; not Google, X, TikTok, Instagram or YouTube): a video with no poster takes its card's picture (`cardWithPicture`: the nearest of 5 ancestors holding a picture, and only one) as `thumbnailUrl`, when the picture links to the video's page, or, neither linking, is drawn in its place (`samePlace`).
- **+ on the picture**: where its card's preview is known (`cardPreview`: playing over the picture or with it hidden; else the one detected video of this site whose file name carries a number the card names), it saves that video with the picture as its poster, titled **Save video and its link**. With none known it is the picture, as before.
- **Saved one after the other** (`src/lib/library/model.ts` `save`, `cardOfBoth`): a gallery picture and a gallery video under the same page (neither `pageVideo`) are one video card, the video's file, the picture its poster (the video's own poster first), the measures dropped where they were the picture's.
- **The title's + looks different** (4.129.0's): a wider dashed tile, **+ link**, titled **Save this title with its thumbnail** or **…with its video**.
- **Reviewed** (one reviewer, each finding checked by another): a video took any one picture within 5 levels as its poster (an article's photo beside its video, a hidden logo; now only the picture linking to its page or drawn in its place); the card was the largest single-picture ancestor, which dropped the title's + on cards in a long block and widened the number match (now the nearest, as 4.129.0 had); the number match ran with no detected videos (now not). Two findings refuted (cost per hover; `cardOfBoth` merging more than one page already did).
- **Tests.** `tests/browser-thumbnail-links.mjs`: a card hovered plays its preview in a layer over the picture: + saves the webm with the jpg as poster; a card whose preview was detected: + on the picture saves the webm; a story's own video beside a photo takes no poster from it; the title's + by its new labels. `tests/pairs.test.mjs`: the picture then the video, and the video then the picture, saved under one page, are one video card. npm test: 266 pass, 3 skipped; test:changed: 15 of 15 suites pass.
- **Docs.** `README.md` (the thumbnail overlay), `TODO.md`.

## 4.130.0 — 2026-11-29

**Merge of `claude/project-thread-cgrm2e` into `main`: the two 4.129.0s together.** `claude/project-thread-cgrm2e`'s 4.129.0 (media in saves) and `claude/project-thread-13nm4n`'s 4.129.0 (+ on a card's title link), both numbered from 4.128.1. The merge needed only the docs: this entry, the two 4.129.0 headings naming their branches, `TODO.md`'s Where things stand. No code conflicted. On the merged tree: npm test: 265 pass, 3 skipped; test:changed: 14 of 14 suites pass.

## 4.129.0 — 2026-11-29 (claude/project-thread-13nm4n)

**+ on a card's title link saves the title's page with the card's picture, or its preview video.** The owner: "I think a better solution might be to add a + for the title link on the card, and get it from there, look for the webm as a secondary url" (their site's preview exists only while the card is hovered, and the pictures's link may not be the title's).

- **`titleLinkThumbnail(stack)`** (`src/components/ThumbnailSaver.tsx`, from `findThumbnail` when no thumbnail is under the pointer; not on Instagram, X or TikTok): a text link (no picture in it) to a page, whose card (the first of 5 ancestors holding a picture) holds one picture that links to a page, says at most 400 characters (`MAX_CARD_TEXT`: not an article's or a post's body), and whose page no link outside the card leads to (an author's). A picture hidden counts only while the card holds a video (its preview playing). The item (`build`, again at save time, `fresh`): `linkUrl` the title's, `title` its text, the picture as `mediaUrl`; or, as the video, the card's playing preview, else the one detected video of this site (`detectedVideos`) whose file name carries a number the card names (`numbersOf` over the card: pictures' paths, id, data-*), the picture its `thumbnailUrl`. `linkDeclined` the picture's link when it is another page, so the link check (4.128.1, the link found wins) doesn't switch the title's away.
- **The + over the link's start**, inside it (the pointer going to it stays on the link), and no ×. Labelled **Save this video** or **Save thumbnail and its link** (`saveLabel` for an `item` now by `isVideo`).
- **`save`** (`src/lib/library/model.ts`): the link a request names (and its `linkDeclined`) wins over the detected copy's: what the pointer was on. The detected copy still wins every other field.
- **Reviewed** (one reviewer, each finding checked by another): + was placed beside the link, so a hand moving to it left the link and + went away (now inside it); an article's inline links, a forum post's beside an avatar, a header's beside a logo got + (now the picture must link to a page and the card say little); the detected list is every tab's, so another site's video could be named (now this site's only). A claimed YouTube duplicate and a performance concern were refuted.
- **Tests.** `tests/browser-thumbnail-links.mjs`: on a card's title, + (reached in small steps) saves the picture under the title's page and text; on a card whose preview was detected and is gone, the webm by its number, the picture its poster; no + on an author's link shared by cards, nor on an article's inline link. npm test: 260 pass, 3 skipped; test:changed: 15 of 62 suites pass.
- **Docs.** `README.md` (the thumbnail overlay), `TODO.md`.

## 4.129.0 — 2026-11-29 (claude/project-thread-cgrm2e)

**Saves keep each picture at its largest, and videos as a picture and link, a player or their file ("media in saves").** The owner: "On save chat and save article etc, does the imgs/media it saves, is it full res? It should be as high res as possible, using the detection engine … like an embedded youtube or video, can it keep the embed playable in the saved page, or maybe the real embed with the youtube page link and pick up the direct media if it can? options, maybe a small flyout to select options, persist settings for user". Before: Save chat redrew each picture from the size the browser had picked for the screen (WebP, at most 2000 px) and dropped videos and players; Save article kept the page's src/srcset (a screen-sized copy) and dropped every `<iframe>`, its `<video>` without controls; Save page and the styled saves embedded the size on screen, another site's player a bare "Embedded page" link.

- **`src/lib/saveMedia.ts`** (new): what every save keeps, the way the detection engine finds it. `pictureSources(img)`: a picture's addresses largest first, from `imageSizes.ts` `offeredSizes` (srcset, `<picture>` sources, a lazy loader's), a link around it to its file (as `GalleryEngine.scanPage` takes it; not for Save article, `{ linked: false }`), each preceded by `originalOf` (Twitter's `name=orig`), the shown one last. `playerOf(frame)`: another site's player by `pageVideo.ts` `isPlayerFrame` (YouTube, `youtube-nocookie` included, its watch page and `maxresdefault`/`hqdefault` pictures; Vimeo with `dnt=1`; others by their address); none on the local network from a public page (`reachableFrom`). `playerElement`, `videoElement`, `playerMarkdown` (YouTube as Obsidian's `![title](watch link)`; other players a sandboxed https `<iframe>`), `videoMarkdown`, `withPlayers(policy, origins)` (adds `frame-src` for https origins only), `playerFile` (yt-dlp's file with picture and sound, background `yt-dlp-run`), `isMediaData`.
- **`src/lib/saveResources.ts`** (new, moved out of `savePage.ts`): `Resources` with `embed(urls[], fallback?, accept?)` (the first that fetches and is accepted, else the fallback), `embedNow` (the marker, or null when none fetched), `later(piece)` (text worked out only if its marker is in the assembled file: a player asked of yt-dlp, a poster, a chat's video file), `frames` (the players kept playable), `assemble(text, type)`.
- **Settings** (`uiState.ts`): `savePictures` (`largest` default, `shown`) and `saveVideos` (`link` default: picture + link, nothing loads when opened; `player`: playable, loads from its site; `file`: the video in the file, up to 40 MB, else picture + link). **UI** (`PageActions.tsx`): the html menu's foot **media in saves** (a disclosure, `aria-expanded`; its summary when folded), `MediaChoicePickers` (two selects, the Videos one described by its cost note, `aria-describedby`), also in Options under Saving pages (`GalleryPanel.tsx`), where "Embed videos" is now **Embed the page's own video files**, checked and fixed while Videos is video file.
- **Save page / styled article / styled chat / Open clean copy** (`savePage.ts` `PageCopier`): `copyImage` embeds the largest size (a clean copy's too, not a column's) (a larger one only if the answer is a picture), else the one shown; `copyFrame` turns a player into its embedded picture and link, a playable frame (the policy's `frame-src` named once all is copied: a `later` marker), or its file; video files are embedded with `file` too. `savePage({ media })`, `StyledChat(embedMedia, onProgress, media)`.
- **Save chat (.md, .html)** (`chat/markdown.ts` `withMedia`, `pictureUrl`, `IFRAME`/`VIDEO` cases; `chat/html.ts`): read inside `withMedia`, each picture's larger size where the site offers one is fetched into the file (raster pictures only, `isPictureData`), else the page's pixels, now at their own size up to 8192 px (no second request when the page shows the largest: `tests/browser-features.mjs`'s rule); players and video files as chosen; `picturesLast` (`chat/extract.ts`) also moves a picture still to be fetched; `CHAT_POLICY` allows `media-src` (a video when played) and `transcriptToHtml(transcript, players)` its kept players. The JSON stays as read. The status says how many files were embedded.
- **Save article (.html, .md)** (`article.ts` `keptMedia`, `keepMedia`; `captureArticle(…, media)`): each picture's largest address (its other sizes and `<source>`s dropped), a player its link (no picture: that would be asked of YouTube each time the file opens) or playable, a video a player of its file (`controls`, `preload="none"`, poster) or its poster. Save slides passes `null`: as before.
- **Review** (an independent pass over the diff; all fixed before commit): youtube-nocookie players weren't YouTube's; a .md save fetched video files only its HTML would hold, and posters of players kept playable; Markdown frames had no sandbox and could be http; a public page's frame on the local network could reach `frame-src`; Save article's link mode left a live YouTube picture; a link "to its file" answering HTML replaced the picture; "Embed videos" contradicted Videos: video file; the cost note wasn't told to screen readers; the label column was too narrow.
- **Tests.** `tests/save-media.test.mjs` (new: `originalOf`, `withPlayers` refusing anything but https origins, `playerMarkdown`/`videoMarkdown` escaping, `isMediaData`); `tests/browser-save-page.mjs` (the srcset's 1200w embedded, not the 400w shown; a YouTube player its link; media in saves → as shown + player: kept, a sandboxed youtube-nocookie frame and the policy's `frame-src`, the 400w); `tests/browser-features.mjs` (Save article: the 1600w, a player's link, no YouTube picture; the .md likewise); `tests/browser-chat.mjs` (the library with `withMedia`: the 1600w fetched into .html and .md, YouTube's largest picture that exists, a video file linked, the policy; player mode: the frame, its `frame-src`, Obsidian's embed, no poster fetched). `tests/browser-clean-copy.mjs`: a clean copy's photo is now its srcset's 3200w (was a column's 1600w). On the tree with `main`'s 4.128.1 merged in: npm test: 265 pass, 3 skipped; test:changed: 14 of 14 suites pass.
- **Docs.** `README.md` (media in saves, the Layout tree), `TODO.md` (§8: what is left open), `packages/browser-guard/RULES.md` (4.7: a player the user keeps playable).

## 4.128.1 — 2026-11-29

**A link just found wins over a saved or archived item's, and pulls an archived item out.** The owner: "It seems like its better at this for new urls rather than ones already saved - could the save be blocking it, bc I want to prioritize new detections always, to override the new/archived ones", and "update the archived ones/pull them out". It was: an item with a link (other than the page it was found on, 4.119.0) was only offered the one found (`linkSuggestion`, ⇄), an archived item stayed archived, and a video saved again by + from another link became a second item (`savedIndex.find` matches a file only when one of the two has no link).

- **`linkedItem`** (`src/lib/library/model.ts`): the link found replaces the one held, the old one offered to switch back; the offered or declined one seen again changes nothing (no flip-flop between two pages showing one picture); the page another saved item is stays offered (`taken`). Not for items that keep their post's link (`keepsItsLink`: not `source: 'gallery'`, `pageVideo`, or linked to x.com, twitter.com, tiktok.com, instagram.com): offered, as before.
- **Archived** (`src/background.ts`, the `link` of an archived id): a new link brings the item back to the saved list with it (`restore`), instead of updating it in the archive.
- **Saved again** (`save`): a video whose file a saved video shows lands on it whatever page each links to (`savedIndex.sameVideo`; not a poster, which two videos can share), the new link winning and the old offered (`linkSuggestion`). An archived video of that file comes back first (`background.ts`).
- **Tests.** `tests/pairs.test.mjs`: the new link wins, the old page seen again changes nothing, X's keeps its post's; a video saved again from another link. `tests/browser-link-check.mjs`: the item with another link takes the found one, ⇄ offers the old, "use this" switches back; the archived item comes back to the saved list. npm test: 260 pass, 3 skipped; test:changed: 13 of 62 suites pass.
- **Docs.** `README.md` (Saved items' links), `TODO.md`.

## 4.128.0 — 2026-11-29

**Groups by day and page are JSON with every field, to save or copy.** The owner on 4.121.0: "save by session / page / copy by session or page etc should be json not txt, full export to copy".

- **exp → Groups by day and page** (`SavedMediaPanel.tsx` `groupsMenu`, was `urlGroupsMenu` and "URL groups (.txt)"): a row per scope, each **<scope> (.json)** (saves `saved-day-this-page`, `saved-day`, `saved-by-day`, `saved-by-page`) and **copy** (the same JSON to the clipboard): Today, this page; Today, all pages; Every day; Every page. Each counts as an export (`exported`), as the menu's others do.
- **`src/lib/library/urlGroups.ts`**: `pageGroups` gives `{ page, count, items }`, each item as the JSON export writes it (`jsonEntries`, now exported from `export.ts`, after `bundled`); `dayGroups` gives `{ day, first, last, count, pages }` (local times; `day: null` for items with no save time); `groupedJson(scope, { days } | { pages })` writes `{ export, exported, days | pages }`. `groupedText` and the .txt are gone.
- **Import** (`fromJson`, `export.ts`): a groups file (an object with `days` or `pages`) gives the items of every page of every day; a file starting with `{` is read as JSON. A .txt from 4.120.0/4.121.0 still imports (its `Page: <url>` headings).
- **Tests.** `tests/url-groups.test.mjs` (the JSON's days, pages and full items; a groups file imports back; plain lists as before); `tests/browser-features.mjs` (save today's file with every field, copy gives the same JSON, this page's row on `/list` only, every day). npm test: 258 pass, 3 skipped; test:changed: 12 of 62 suites pass (before a last fix to `fromJson`, that an object with neither `days` nor `pages` is still refused, which `tests/library.test.mjs` covers).
- **Docs.** `README.md` (the exp menu, Layout tree), `TODO.md` (Where things stand).

## 4.127.1 — 2026-11-29

**Saved previews with no link, or found on another page of the site, take their card's link by number too.** The owner, on 4.123.1: "still didnt get it? not off hover not after hover". 4.123.0's previews (`tabIndex.ts` `previewsOf`) were only those linked to the page they were found on, matched only on that page: a webm saved with no link (from the detected list, or by + while 4.122.1 and before left it unlinked as an "album's"), or whose card has since moved to another page of the listing, was never looked for. Now `isUnlinkedPreview`: a gallery video, not `pageVideo`, with no link or linked to the page it was found on, looked for on every page of the site it was found on (`siteOf`: the host without `www.`). `previewsOn(pageUrl)` takes the page's site. Tests: `tests/browser-link-check.mjs` a webm saved with no link on `/list?page=1` takes the link of its card on `/numbered`, whose picture is filed under its number (fails on 4.127.0). npm test: 258 pass, 3 skipped; test:changed: 4 of 62 suites pass.

## 4.127.0 — 2026-11-29

**ChatGPT's diagrams: listed in the panel, kept by Save chat.** The owner: "can it get this" (a diagram ChatGPT drew: `<img src="data:image/svg+xml;charset=utf-8,%3Csvg viewBox…">` in a `data-d-component="box"` with a caption), "and can the styled html and md chat save feature pick up all these too". The scan took no `data:` address, and Save chat dropped any SVG (`isPictureData` allows rasters only, as SVG can carry script).

- **A diagram is its raster** (`pictureData`, `src/lib/chat/markdown.ts`): an SVG `<img>` is drawn at twice its viewBox (`viewBoxSize`, read from its address), else at the larger of its natural and shown size, on white (`currentColor` is black in an `<img>`), into a WebP. Chrome gives a viewBox-only SVG a made-up natural size (173 × 150), so the size is no longer taken from that. The raster is kept per element while it shows the same address (`pixels`, was per element only). Save chat (`.md`, `.html`) so keeps a diagram as a picture with its caption; Save styled chat keeps the page's `<img>` as it is (no script under the file's policy).
- **The scan** (`diagrams()`, `src/lib/chatgptImages.ts`; `GalleryEngine.scanChatGpt`): each diagram box's SVG picture as its raster (at most 512 KB), titled by its caption (else its alt, else "ChatGPT diagram"), linked to nothing. `scanPage`'s results take an `isPictureData` address on ChatGPT only. `passesSizeFilter` names only addresses as icons: a `data:` path is the picture itself, whose base64 can spell "logo".
- **The library** with a picture that is its own address: `isPictureData` moved to `src/lib/library/export.ts` (re-exported by `markdown.ts`). `savePictureData` saves such pictures from the panel (MediaCard's download, SequenceGroupCard's download all), so the worker's `download` stays web-only; `openPictureData` opens one as a `blob:` file (MediaCard's Open media: a browser opens no `data:` link). `savedId` names one `file:data:<hash>` (not its data twice); `matchesText` searches its title, not its base64; a JSON import takes it back (an SVG or other `data:` still not).
- **Review**: mapped by four readers and a critic, then three reviewers with each finding verified (8 confirmed, all fixed): the made-up natural size, the cache by element only, Open media opening a blank tab, the archive budget (hashed id), search over base64, the diagram's identity following its layout, JSON round trip. `review.md` (ChatGPT's diagrams, S8).
- **Tests**: `tests/browser-chatgpt-images.mjs` (a diagram whose SVG has a script and an onload: detected once as a 680 × 590 WebP on white, titled by its caption, opened as `blob:`, downloaded as `.webp`, kept by Save chat `.md` and Save styled chat, nothing ran; fails on the old code), `tests/browser-chat.mjs` (the ChatGPT fixture's diagram in the Markdown and HTML), `tests/library.test.mjs` (search, id, JSON round trip, SVG refused). npm test: 258 pass, 3 skipped; test:changed: 28 of 62 suites pass.

## 4.126.0 — 2026-11-29

**ChatGPT's pictures detected, its image viewer's linked to its source page and titled.** The owner opened a picture in ChatGPT's image viewer (a `role="dialog"` portal, the picture from images.openai.com at `?purpose=fullsize`, a link to the shop page under it) and the panel said "1 found · 0 shown": the one found was the link's favicon. ChatGPT's picture addresses have no file extension, so `isImageUrl` turned every one down; and the link under the picture is ten levels up from it, past `cardOf`'s five.

- **New** `src/lib/chatgptImages.ts`: `isChatGptHost` (chatgpt.com, chat.openai.com), `isChatGptImage` (anything images.openai.com serves), `viewerImages()` (in each dialog, the largest of ChatGPT's pictures not inside a link, with the dialog's one link to another site as its page and its alt as its title), `sourcePage` (drops `utm_source=chatgpt.com`).
- **The scan** (`GalleryEngine.scanChatGpt`, step 6 of `scanPage`): every loaded images.openai.com picture is added (with its card's link as any other), the viewer's with its page (`addShown`'s `linkUrl`) and title (`titles`). The favicon stays hidden by **no icons** (`ICON_URL`).
- **Test**: `tests/browser-chatgpt-images.mjs` (new, in `tests/browser-map.mjs`): a made-up chatgpt.com with a picture in the chat and the viewer built as ChatGPT's; fails on the old code (nothing detected).

npm test: 257 pass, 3 skipped; test:changed: 9 of 62 suites pass.

## 4.125.0 — 2026-11-29

**Merge of `claude/project-thread-zu4ot6` into `main`**: Save styled chat (4.124.0) joins `main`'s 4.123.1 (a card's picture names its item's number in its folder too). Conflicts only in the version files (`package.json`, `package-lock.json`, `manifest.json`, set past both) and this file (both entries kept). No code fixes needed. On the merged tree: npm test: 257 pass, 3 skipped; test:changed: 10 of 61 suites pass.

## 4.124.0 — 2026-11-29

**Save styled chat: the chat saved as it looks on the site.** The owner: "Can save chat export html also - full styled HTML". Save chat's .html is a clean file of its own, with none of the site's styles; this saves the chat in the site's own markup and stylesheets, the way Save styled article does for an article.

- **The action** (`styledChatAction`, `src/context/PageActionsContext.tsx`): **Save styled chat (.html)**, `styled html` in the menu's Chat group. Save chat's question and reading moved into `readChat(abort, onRow?)`, which both use (`chatAction` unchanged in what it does). The file is `<title>-<date>-styled.html`; the status says "Styled chat saved: n messages, size, n files embedded".
- **The rows** (`captureChat`/`capturePane`, `src/lib/chat/extract.ts`): an optional `onRow(key, row)` (type `RowReader`) is given each message's row while it is in the page, as the chat is read (folds opened by then).
- **The copy** (`StyledChat`, `src/lib/savePage.ts`): `add` copies a row the first time it comes (`PageCopier.copyPart`, new: the row and its pictures, embedded as Save page embeds), so a list that keeps only the rows near its view loses none. `save` copies the page with only the innermost element every row was in (found from each row's ancestors, the first still in the page: a list can draw its rows in a box it makes anew as it scrolls), its contents replaced by the rows in the transcript's order, sub-threads after the chat under `↳ Thread: name`. `PageCopier` takes an optional `leftOut`, here what the list holds now, so its rows aren't copied twice. The list's kept space (`height`) is dropped, and a row placed `absolute` goes back in the flow. No script, `SAVED_PAGE_POLICY` as Save page.
- **Tests.** `tests/browser-chat.mjs` (the stand-in chat now has a stylesheet and a `<nav>` outside it): Save styled chat from the top saves all 48 messages once in order, in the page's color, without the nav or a script; on the stand-in that keeps only the turns near its view, read from its middle and saved from the top, all 10 messages in order, the list without the space it kept. New behavior: on 4.123.0 there is no such action, so the suite fails there. npm test: 257 pass, 3 skipped; test:changed: 10 of 61 suites pass.
- **Docs.** `README.md` (Save chat: Save styled chat; Layout), `TODO.md` (to check on live sites: a row's wrappers between it and its list are left out).

## 4.123.1 — 2026-11-29

**A card's picture names its item's number in its folder too.** The owner, on 4.123.0: the thumbnail is filed like `…/1/24/142/54356778/8_240.jpg` and the preview named `…/1/124/142/54356778/54356778-preview.webm`, so the number is in the picture's folder, not its file name, and 4.123.0 (file names only) found no card. `pathNumbers(url)` (new, `src/lib/library/model.ts`): the long numbers of the whole path, not the query, dates and times still left out (`isItemNumber`), read for each picture by `numbersOf` (`ThumbnailSaver.tsx`). The preview's own side stays its file name (`fileNumbers`). Tests: `tests/browser-link-check.mjs`'s numbered card now files its picture under the number (fails on 4.123.0); `tests/pairs.test.mjs` `pathNumbers`. npm test: 257 pass, 3 skipped; test:changed: 15 of 61 suites pass.

## 4.123.0 — 2026-11-29

**A saved preview takes its card's link without a hover: by the number in its file's name.** The owner: "is there a way for it to summise that since it has the exact html, and the webm filename, without me hovering over it", with an address shaped like `cdn…/thumbs/static4/1/54/545/463364364334-preview.webm`, and "if you can do it without me doing that then try it". The site draws the preview only on hover, but its card names the item's number (its picture's file, its `data-id`/`data-vp`/`id`).

- **`fileNumbers(url)`, `isItemNumber`** (`src/lib/library/model.ts`): the runs of 6+ digits in a file's name (not its folders), not a date (`20241128`) nor a time in seconds or milliseconds. `linkedToFoundOn` exported.
- **The tab index** (`src/lib/library/tabIndex.ts` `TabIndex.previews`, `SavedLookups.previewsOn(page)`): for each saved preview linked to the page it was found on, hashes of its id, that page and its file's numbers (only hashes reach tabs, as for the rest of the index). From the items too when the panel is open (`lookupsOfState`).
- **`previewCards`** (`src/components/ThumbnailSaver.tsx`, in `useLinkCheck`, behind **Check saved items' links**): on a page with such previews, once the page is still (not on the 200 ms check after a preview is shown), each element's `id` and `data-*` values up to 100 characters (not a page's JSON) and pictures' file names (`fileNumbers`) are read for numbers whose hash is wanted; an element naming it leads where its link or its card's picture links lead (`pictureLinkUrl`, new in `thumbnailLink.ts`). One page for all the elements naming a number: that page is sent as the preview's link (`link`, so `linkedItem` switches it as in 4.119.0, or offers it when the page is another saved item's); several: none. Previews told are not read for again in the tab (`toldPreviews`).
- **Reviewed** (one reviewer, each finding checked by another): reading the page on every preview shown, and for previews told already, was costly (now on the settled check only, untold only); a folder's date or a query's time matched other cards (now the file name only, and no dates or times).
- **Tests.** `tests/browser-link-check.mjs`: saved previews never hovered, one whose number a card's picture names takes its link, one whose number two cards name (`data-id`, `data-vp`) keeps its own. `tests/pairs.test.mjs`: `fileNumbers`. npm test: 257 pass, 3 skipped; test:changed: 15 of 61 suites pass.
- **Docs.** `README.md` (Saved items' links), `TODO.md`.

## 4.122.2 — 2026-11-29

**A card's preview video and its picture are one page's, not an album's; a preview shown a moment is still checked.** The owner pasted their site's preview while it plays: a layer of the site's own inside the card's media box, `<a href="/video-…/"><video src="…-preview.webm"></a>`, shown on hover and taken away as the pointer leaves. So the video is in a link to the card's page, as its picture is, and:

- **The cause of "even a new save" missing the link** (`src/lib/GalleryEngine.ts` `scanPage`, `several`): a page two media link to is "several images'" (`sharedLinkPages`, an album or an author's page), and the picture and its preview were two. The page became none of theirs, so + saved the webm without its link (`ThumbnailSaver.tsx`, `sharedLinkPages` at save) and the scan sent both unlinked. Videos are now counted apart from pictures: a page is shared when two different pictures, or two videos, link to it.
- **Check saved items' links** (`useLinkCheck`): the same counting (`videosOf` beside `picturesOf`). And a video shown (added, or its layer's `display: none` taken off, read from `style` with `attributeOldValue`) is looked at 200 ms later (`PREVIEW_CHECK_MS`) whatever changes after; the check otherwise waits for the page to be still for a second, which the preview, taken away as the pointer leaves, put off past its own life. `style` changes that show or hide nothing don't start or put off a check.
- **Tests.** `tests/browser-thumbnail-links.mjs`: the scan links a picture and the preview video in a link to the same page (both unlinked on 4.122.1). `tests/browser-link-check.mjs`: a saved webm whose preview layer is shown half a second, then taken away, takes its link (missed on 4.122.1). npm test: 256 pass, 3 skipped; test:changed: 14 of 61 suites pass.

## 4.122.1 — 2026-11-29

**The tests' hover-preview cards no longer copy the site's markup.** At the owner's request, the cards in `tests/browser-thumbnail-links.mjs` and `tests/browser-link-check.mjs`, and the 4.118.0 entry here, use generic class names and addresses instead of those of the card the owner pasted; the structure tested is the same. Tests: those two suites pass.

## 4.122.0 — 2026-11-29

**Merge of `claude/project-thread-13nm4n` (4.119.1, a hover preview takes the link of the picture the pointer found in its place) into `main` (4.121.0, URL groups by day).** Conflicts only in the version files (`package.json`, `package-lock.json`, `manifest.json`: `main`'s, then this version), `CHANGELOG.md` (both entries kept) and `TODO.md` (Where things stand). No code fix was needed. Tests on the merged tree: npm test: 256 pass, 3 skipped; test:changed: 10 of 61 suites pass.

## 4.121.0 — 2026-11-29

**URL groups go by day, not by 30-minute session.** The owner on 4.120.0: "Can sessions be counted as per-day, something more like that".

- **`src/lib/library/urlGroups.ts`**: `daysOf` (the browser's calendar day of each `savedAt`, newest first) and `latestDay` (and whether it is today) take the place of `sessionsOf`, `latestSession` and `SESSION_GAP`; `dayTitle` (`2026-11-28, 14:02 to 18:10 (12)`) of `sessionTitle`; `dayGroups` of `sessionGroups`.
- **exp → URL groups (.txt)** (`SavedMediaPanel.tsx` `urlGroupsMenu`): **Today, this page (n)**, **Today, all pages (n)**, **Every day**, **Every page**. With nothing saved today, the first two name the latest day saved on by its date (`2026-11-28, all pages`). File headings read `## Day: …`; file names `saved-urls-day…`, `saved-urls-by-day`.
- **Tests.** `tests/url-groups.test.mjs` (saves nine hours apart are one day, one an hour before midnight another; today or not; the day headings); `tests/browser-features.mjs` (the entries' new names). npm test: 256 pass, 3 skipped (two server tests, `local-host` and `mobile-server`, failed once under load and pass alone and on the next run; untouched here); test:changed: browser-features passes (the only suite whose assertions changed; the other 16 ran on 4.120.0 and this changes only names in the menu and file).
- **Docs.** `README.md` (the exp menu, Layout tree), `TODO.md` (Where things stand).

## 4.120.0 — 2026-11-29

**The saved list exports URL groups: by session, by page, or both.** The owner: "Offer to export url groups - this session, this page, this session, all pages, session by time automatically grouped, etc". Saved items kept no save time since 4.24.0 dropped 4.23.0's `savedAt`, so nothing could tell a session apart.

- **`savedAt` again** (`src/lib/library/model.ts`): the `save` action carries `at`, which the worker stamps (`background.ts` `flush`, as it does `collect`'s), so every tab replays the same time. A new saved item, or an imported one found again, takes it; saved again, an item keeps its first. JSON exports leave it out (`jsonFields`, `export.ts`), as they do `id` and `imported`. Items saved before 4.120.0 have none.
- **`src/lib/library/urlGroups.ts`** (new): `sessionsOf` (runs of saves no more than `SESSION_GAP`, 30 minutes, apart; newest first), `latestSession` (and whether it is still going on), `ofPage` (found on the page or linking to it, `isOfPage`), `pageGroups`, `sessionGroups` (a group per session, a group per page in each; then the untimed items) and `groupedText` (Markdown headings over each group's URLs, the URLs as **URLs (.txt)** writes them).
- **exp → URL groups (.txt)** (`SavedMediaPanel.tsx` `urlGroupsMenu`, on the saved tab): **This session, this page (n)** (only when it has items), **This session, all pages (n)**, **Every session**, **Every page**. "This session" is the latest session; once it is over the entries read **Last session, 2026-11-28 14:02 to 15:10**. Every session and every page take the archived saved items too, as the tab's export does; each export counts as one (`exported`).
- **Importing a URL-groups file** (`fromText`, `export.ts`): a heading line `Page: <url>` names the page of the URLs under it until the next heading; other `#` lines are skipped. A plain URL list imports as before.
- **Tests.** `tests/url-groups.test.mjs` (new: sessions by the gap, the current session, this page, the file's headings, the import back, the stamp kept and left out of JSON); `tests/library.test.mjs` (the worker stamps saves, a save again keeps the time; the yt-dlp save test ignores the stamp); `tests/browser-features.mjs` (this session's file has a group per page, no **this page** entry on a page with nothing saved, the entry on `/list` downloads only its item, **Every session** has a session heading). npm test: 256 pass, 3 skipped; test:changed: 17 of 61 suites pass.
- **Docs.** `README.md` (the saved list's exp menu, the Layout tree), `TODO.md` (Where things stand).

## 4.119.1 — 2026-11-28

**A hover preview takes the link of the picture the pointer found in its place, wherever the site puts its player.** The owner, on 4.119.0: "its not catching all of them still, it does occasionally, but even on unsave and resave while on the page its from it doesnt catch it, or even a new save". 4.118.0/4.119.0 read the link from the video's card (`previewLinkUrl`): a site that plays its preview in a layer of its own (outside the card), or a preview 480px or wider over a hidden picture, gave none.

- **`handedOverLinkUrl`** (new, `src/lib/thumbnailLink.ts`), `previewLinkUrl`'s fallback: the linked picture the pointer last found (`noteLinkedPicture`, with where it was drawn on the page) is the link of a video now drawn in its place (`samePlace` of the two boxes: a page's own player, far larger, isn't), while the picture, still in the page, is hidden or under the video, on the same page address and within 10 s of the note (`HANDOVER_MS`): a review found that a picture taken away (a page moving on in place, a virtualized grid) or noted long before would hand its link to any video later drawn at that spot. So + and **Check saved items' links** (re-linking a saved preview) both take it.
- **Noted** (`src/components/ThumbnailSaver.tsx`): when + finds a linked picture, and on the pointer's `mouseover` of a linked thumbnail-sized `<img>` (before the frame that looks: a site may hide the picture on `mouseenter` and play the preview at once, so + never found the picture).
- Not seen on the owner's site yet: they were asked for the card's HTML while its preview plays.
- **Tests.** `tests/browser-thumbnail-links.mjs`: a card whose hover hides its picture at once and plays a 260×180 webm in a layer at the end of the page: + saves it linked to `/video/layered-one/` (no + on 4.119.0). npm test: 249 pass, 3 skipped; test:changed: 10 of 61 suites pass, and after the review's fix thumbnail-links, link-check and features again.

## 4.119.0 — 2026-11-28

**A hover preview saved with the wrong link takes its card's link when it plays again.** The owner: "Can it do it retroactively, automatically when it detects the webm again … if its a saved card already", "when it recognizes a source page, it can get the video link associated with the webm it detected". Webm previews saved with **+** before 4.118.0 are linked to the page they were found on (`linkUrl` = `postUrl`).

- **`linkedItem`** (`src/lib/library/model.ts`), behind **Check saved items' links** (on by default): a saved video of the page's thumbnails (`source: 'gallery'`, not `pageVideo`) whose link is the page it was found on (`linkedToFoundOn`) takes the link its thumbnail is seen with, as an item with no link does, the old link kept as `linkSuggestion` (**⇄** on its card offers it back). Declined or switched back by the user, it stays (`linkDeclined`/`linkSuggestion` are checked first). Pictures, and items with any other link, are only offered the link, as before. The worker's `linkTaken` (`background.ts`) uses the same function, so archived items too.
- **`useLinkCheck`** (`src/components/ThumbnailSaver.tsx`): a hover preview (no link of its own, `previewLinkUrl`) isn't counted as another picture linking to its page; it was, so the page had two pictures (the hidden thumbnail and the webm) and was skipped as an album's.
- **Unless that page is another saved item's** (the card's picture, saved too): then it is offered, as before (`linkedItem`'s `taken`, given by the model's `link` and the worker's `linkTaken`). Switched, the action would have been dropped, and the item left with neither.
- **`previewLinkUrl`** (`src/lib/thumbnailLink.ts`, 4.118.0) is narrower: the linked picture is drawn under the video (`overlap`), or hidden beside a video narrower than a page's own player (480px). A large player's hidden pictures are its end screen's next videos, which 4.118.0 would have taken for its link (and this version's switch would have moved such an item there).
- Both found by a review of the diff (two reviewers, each finding checked by another).
- Nothing is fetched or opened; the link is read from the card when the preview is drawn.
- **Tests.** `tests/browser-thumbnail-links.mjs`: the page's own player with a hidden end screen keeps the page; the preview there is now 320×200. `tests/browser-link-check.mjs`: a preview saved linked to `/previews` takes `/video/p8008/` once hovered on that page, the old link offered (fails on 4.118.0). `tests/pairs.test.mjs`: the switch, switching back sticks, the page another saved item is only offered, a picture or a `pageVideo` only offered. npm test: 249 pass, 3 skipped; test:changed: 18 of 61 suites pass.
- **Docs.** `README.md` (Saved items' links), `TODO.md`.

## 4.118.0 — 2026-11-28

**A hover preview video is saved with the link of its card's picture.** A video site's card (a picture link `<a href="/video/…/"><img></a>`, a title link to another address, an uploader link): hovered, the site plays a webm in the picture's place, in no link. **+** over that webm saved it, but linked to the page being browsed: the video is wider than 480px, so `isMainPlayer` took it for the page's own player (`location.href`); a narrower one fell to `cardLinkUrl`, where three links to three pages tied and the title (its class not named "title") couldn't break it, so no link.

- **`previewLinkUrl(element)`** (new, `src/lib/thumbnailLink.ts`): a `<video>` that is no link, whose card (`cardOf`) has links drawn as pictures (`wrapsPicture`: holding a thumbnail-sized image or video, or one not drawn at all, as a site hides its picture while the preview plays; a drawn avatar or icon doesn't count) to exactly one page, is that page's. Read before `isMainPlayer` in `ThumbnailSaver.tsx` `findLinkUrl` (+) and in `thumbnailLinkUrl` (the scan), so a large preview is no longer the page's player. The page's own player beside a share link (no picture in it) is unchanged.
- **`cardLinkUrl`**: when no page has most of a card's links, the one its picture links to decides, before the title.
- Nothing is fetched or opened: the link is read from the card at save time.
- **Tests.** `tests/browser-thumbnail-links.mjs`: a card shaped like the owner's, whose hover hides the picture and plays a 640×400 webm in its place; + saves `preview.webm` linked to `/video/preview-one/` (on 4.117.0 it saved the page, `/`). npm test: 248 pass, 3 skipped; test:changed: 10 of 61 suites pass.
- **Docs.** `README.md` (thumbnail links), `TODO.md` (Where things stand).

## 4.117.0 — 2026-11-28

**Each change runs only the tests it needs.** The owner: "reduce the amount of time running tests per feature, per thread … I only want to run the necessary tests, even on ultracode multi-agent independent review mode". Measured on 4.113.0: `npm test` takes about 15 s but printed 57 KB of TAP (some 15,000 tokens) into every agent's context each run; `npm run test:browser` takes about 8 minutes (58 suites, 460 s, plus two builds), and `CLAUDE.md` had every merge into `main` run it whole, `AGENTS.md` every change in behavior, with review agents running it again. No command picked tests by change (the one the owner remembered is the project instruction to run only relevant tests, which had nothing in the repo to act on).

- **`npm run test:changed`** (`scripts/test-browser.mjs`): the browser suites that cover the files changed since `origin/main` (commits, staged, unstaged, untracked; a version-only bump of `package.json`, `package-lock.json` or `manifest.json` counts as nothing), building only what those suites load (`dist`, `dist-test`, `dist-orion-test`, read from each suite's file). One line per suite; a passing suite's output dropped, a failing one's last 40 lines kept; every suite runs, where the old `&&` chain stopped at the first failure. `--dry` lists the suites and why, `--base <ref>` diffs against another ref, `-- <files>` picks for those files. It sets `CHROME_EXECUTABLE` to the newest Chromium under `/opt/pw-browsers` when Playwright's pinned build (1194) is missing, as in the cloud sessions, where every suite failed at launch until an agent found that out. A change to `src/lib/linkQueue.ts` runs 6 suites (about a minute); the last four feature commits would have run 34, 11, 6 and 12 of 58.
- **`tests/browser-map.mjs`**: which suite covers which files (`covers`, path prefixes). Also `ALWAYS` (smoke and security, for any shipped file: the owner's standing requirements), `HUBS` and `FALLBACK` (a shared file such as a context, `MediaCard.tsx` or `background.ts`, or a shipped file no suite covers, runs features, clicks, panel-clarity and window too) and `EVERYTHING` (`packages/browser-guard/testing/`, `vite.config.ts`, `package-lock.json`: every suite). A suite is picked too when its own file changed, or it names a changed file (a fixture or helper by file name). Docs-only changes run no browser suite.
- **`npm run test:browser`** is `scripts/test-browser.mjs --all`: the same 61 suites in the same order, quieter.
- **`npm test`** prints a dot per test, the failures in full, and one count line (`tests/count-reporter.mjs`: "npm test: 236 pass, 3 skipped, 0 fail"), about 250 bytes when all pass.
- **New test** `tests/suite-map.test.mjs`: every browser suite is in the map once, every prefix it names exists, the scripts run the runner, and what a few changes pick (docs, `linkQueue.ts`, a fixture, a context, the test tools).
- **Docs.** `AGENTS.md` §21 "Picking tests": `npm test` once after the last edit, `test:changed` for the browser, one suite alone while fixing, the full suite only when the owner asks; in reviews, ultracode and multi-agent runs the agent that made the change runs its tests once and reviewers don't run them again; read the big docs (`CHANGELOG.md` 320 KB) in parts. `CLAUDE.md`'s merge runs `npm test` and `test:changed` on the merged tree instead of the whole browser suite. `TODO.md` "Where things stand" is now the version and a line (it was an 11 KB list of every feature, rewritten by every merge; the list is this file), and its test notes say how the runner finds Chromium and that CI exists. `README.md`: the commands and the Layout.

Merged with `main` at 4.116.0 (4.114.0–4.116.0 from other branches): the map takes their three new suites, `browser-tiktok.mjs`, `browser-panel-size.mjs` and `browser-queue-update.mjs`, in `test:browser`'s order (61 suites). Tests: npm test: 248 pass, 3 skipped; `npm run test:browser` (the runner, `--all`) passed all 58 suites before the merge, 7.7 minutes plus 14 s of builds; after it, the three new suites and Orion's through the runner.

## 4.116.0 — 2026-11-28

**The queue of links is kept in the copy taken before an update, and can be put back** (the owner:
"Make sure queues persist extension updates").

- **What already held.** The queue and the link it is at (`linkQueue`, `linkQueueAt`) are in
  `chrome.storage.local`, the extension's own, which a reload or a new version keeps; nothing clears
  them (the only removal there is the old library key's one-off migration). `tests/browser-queue-update.mjs`
  shows it with a real update: the build loaded from a folder of its own, the browser closed, the
  manifest's version raised, started again on the same profile: the queue, its position "2 / 3" and
  **next** as before.
- **What was missing**: the copy a new version keeps before it first writes (4.37.0) had the saved list,
  the archive and the blocked list, not the queue. `background.ts` `loadOnce` now keeps the queue and
  the link it was at in it (`LibraryBackup.queue`, `queueAt`, `store.ts`), and takes a copy for a queue
  alone (nothing saved). `archiveReply`: `backups` counts each copy's queue, `backupQueue` gives it
  (`archive.ts` `backupQueue`). **exp → Backups** (`SavedMediaPanel.tsx`): "its queue, n link(s) (put
  back)": its links first, those queued since after them, each once (`queuedWith`); the queue at the
  copy's link if it is at none.
- Tests: `tests/library.test.mjs` (a copy holds the queue and its link; a queue alone is reason for a
  copy). `tests/browser-queue-update.mjs` (new, in `test:browser` after `browser-link-queue.mjs`): an
  update keeps the queue and its position, and the new version's copy holds them (fails on 4.115.0:
  no copy of a queue).
- Docs: `README.md` (Updating the extension keeps the saved list and the queue of links).

## 4.115.0 — 2026-11-28

**`claude/project-thread-bwzmnt` merged into `main`**: on TikTok's web app, + over a video saves it as one
video card (its 4.114.0, below under its branch's name), beside `main`'s 4.114.0 (`claude/project-thread-iuxtt1`:
⋯ → Size draws the on-page UI smaller or larger). Both numbered 4.114.0 from 4.113.0; the branch was pushed a
minute after `main`'s and left unmerged.

- Conflicts: `CHANGELOG.md` (every entry kept, the branch's named), `TODO.md` (Where things stand: both),
  `package.json` (`test:browser`: `main`'s chain with the branch's `browser-tiktok.mjs` after
  `browser-page-video.mjs`), the version. `src/components/ThumbnailSaver.tsx`, which both changed, merged
  without a conflict. No code fix was needed.
- The version: 4.115.0, past both.

## 4.114.0 — 2026-11-28

**⋯ → Size draws the extension's on-page UI smaller or larger.** The owner: "allow making the panel on page UI smaller, for instances when the resolution is high and the page elements are big, it doesnt fit to also have the panel be huge and obstructive - so make a smaller mode", and "a bigger mode for when zoomed out but still want the panel to be a viewable size".

- **The setting** (`src/lib/uiState.ts`): `panelScale`, 1 by default, shared by every site and the extension's window like the theme and font. `uiValue(key)` reads a setting outside a component.
- **How it is drawn** (`src/mountPanel.tsx` `Scaled`): one `display: contents` element around the whole app with CSS `zoom`, so everything scales together and nothing is laid out again by hand: the panel, flyouts, menus, hover previews, the on-page button with its dial, status and queue, and + and × over thumbnails.
- **Coordinates** (new `src/lib/panelScale.ts`). Inside a zoomed element a CSS length is `zoom` times as long on screen, while `innerWidth`, `getBoundingClientRect()`, `clientX` and `100vh` stay in screen pixels (checked in Chromium 158: standardized zoom). So what places or sizes something from those goes through `viewWidth()`, `viewHeight()`, `boxOf(element)` and `scaled(length)`: `PanelShell.tsx` (clamping to the window, moving, resizing, the flyouts' side and width, the window's side-by-side threshold), `Dropdown.tsx` (`menuPosition`; the too-tall menu's `maxHeight`, which was `100vh`), `MediaCard.tsx` (the hover preview, the link choice box), `ThumbnailSaver.tsx` (`findThumbnail`'s `place`), `SavedMediaPanel.tsx` (scrolling to a changed card) and the wheel over a clear list (`mountPanel.tsx`). **New code that positions from the window or a box must use these too.** `PANEL_SCALES` are the sizes offered; `panelScale()` gives 1 for any stored value not among them (storage is the extension's own, but a bad value would make the panel unusable).
- **The control** (`PanelShell.tsx`): a **Size** picker between Theme and Font at the foot of ⋯, 60% to 200%.
- **Not checked:** Orion (WebKit) and Firefox, whose `zoom` may report boxes differently; at 100% nothing changes there. After a size is picked the open menu stays where it opened rather than moving to its button's new place.
- **Tests.** New `tests/browser-panel-size.mjs` (in `test:browser`): at 60% and 150% the panel is that share of 380×420 and stays in its corner, the value is stored, ⋯ opens at its button inside the window, + sits on its thumbnail's corner; at 150% the panel dragged by its header and resized by its edge follows the pointer; at 200% it stops at the window's sides; the on-page button scales; a value not offered draws at 100%.
- **Docs.** `README.md` (The panel, Layout), `TODO.md` (Where things stand).

## 4.114.0 — 2026-11-28 (claude/project-thread-bwzmnt)

**TikTok's web app: + over a video saves it as one video card.** The owner pasted a video card of tiktok.com/following (`data-key-interaction="video_card"`): its item names no link to the video's own page and plays it from a `blob:`, so + found nothing to save (a blob video without a poster gives no media), or, over the cover, saved a picture linked to the feed or the author, every video of the feed one item.

- New `src/lib/tiktok.ts`. `tikTokVideoAt(element)` reads where the hovered element's video is: a feed item (`article[data-e2e="recommend-list-item-container"]`, its `section[data-e2e="feed-video"]`), a grid tile (`a[href="/@handle/video/<id>"]`), or a video page's player (the largest container around it playing that page's id and no other, its cover beside it). The id comes from the player's `xgwrapper-<n>-<id>` or the more menu's `data-more-menu-item-id`, the handle from the avatar or profile link, plus the cover (`picture img`), caption (`[data-e2e="video-desc"]`) and avatar. The item saved: `linkUrl` = `postUrl` = `https://www.tiktok.com/@handle/video/<id>` (`tikTokVideoPage`), its identity whatever the signed cover and file become; `isVideo`, `pageVideo`; the cover as `mediaUrl` and `thumbnailUrl`; the file in `directUrls`; `username`, `caption`, `avatarUrl`; `postedAt` from the answer or the id's top 32 bits (`postedAtOf`); `likes`/`reposts` from TikTok's answers only (the page's "10.8K" is rounded); no `title`, so the card leads with @handle. A LIVE card (in a `/live` link), a placeholder, or an item naming no id or handle gets no + (`isTikTokPlayer`); other pictures on TikTok (a photo post's tile) are as anywhere.
- The file: `tikTokRecords(text)` reads every object shaped like TikTok's item (`id` of 15–20 digits, a `video` object) from an answer: `video.playAddr` (else `downloadAddr`), `cover` (else `originCover`), `author.uniqueId` and `avatarThumb`, `desc`, `createTime`, `stats.diggCount`/`shareCount`, each checked (https on TikTok's hosts only, no user or port; counts safe integers; a date from 2016 to tomorrow; at most 200,000 values looked at); `rememberTikTok` keeps the newest 500 videos, a newer word over an older. They come from the page's `__UNIVERSAL_DATA_FOR_REHYDRATION__` (read again only when it changed: a page loaded at a video's address holds that video) and from TikTok's answers to its page, through browser-guard's page-response tap (`wantTikTokFiles(id)`), started only once a hovered video lacks its file, kept on 120 s after the last such video (each video keeps it on once), and stopped with the overlay (`stopTikTokFiles` on unmount: the site turned off, the tab resting) or `pagehide`. Answers TikTok sent before the tap aren't seen: such a video is saved without its file, and yt-dlp's buttons on its card (it is a page's video) find it.
- `src/background.ts`: the page-response taps as one table, `PAGE_RESPONSE_TAPS` (`instagram-api-tap` as before; `tiktok-api-tap`, needle `"playAddr"`, only for a frame of tiktok.com turned on).
- `src/lib/pageVideo.ts`: `isVideoFile` also takes a file named by its type, `…?…&mime_type=video_mp4` (TikTok's), so the card's hover preview plays it (`MediaCard`'s `playable`) and it counts as a direct file.
- `src/components/ThumbnailSaver.tsx`: main's `PostVideo` (X's video item) also carries `hides` (× hides the whole feed item or player, not just the picture) and `fresh` (the entry read again when saving: its file may have come since the hover); same-thumbnail check by the item's link too, so a player showing another video is seen; × pauses the videos it hides, the card itself among them (any site); the link check (`useLinkCheck`) skips TikTok, where a cover would be offered the author's page.
- `packages/browser-guard/src/pageResponses.ts` (fix, any app): a tap stopped puts back `fetch` and `open` only while they are still its own, and once stopped hands nothing over. Two taps of one frame (the site turned off and on within a tap's life) stopped first to last left the first's wrapper installed for good.
- **Tests.** `tests/tiktok.test.mjs`: pages built and read, dates from ids, item lists and rehydration data read, hostile values dropped (other hosts, `http:`, ports, ids not of digits, a time past any date), a deep and a huge answer, the 500 kept. `tests/browser-tiktok.mjs` (in `test:browser` after `browser-page-video.mjs`), a stand-in of www.tiktok.com: the page's own `fetch` until a video is hovered; no buttons over a LIVE card carrying a menu id, or a placeholder; + saves one card with TikTok's answer's file, cover and counts, a made-up answer naming another site not taken; ✓ after the cover is signed anew and on a grid tile; the card's preview plays the file with the cover as poster; × hides the item and pauses it; a photo tile saves as a picture; turned off, the page's fetch is its own at once; on a video's page + takes the rehydration data, tapping nothing, and × hides player and cover. Fails on 4.113.0 ("no + over the feed's video"). `packages/browser-guard/test/page-responses.test.mjs`: two taps stopped in either order; fails on 4.113.0's `pageResponses.ts`.
- **Docs.** `README.md` (Thumbnail overlay, Privacy and permissions, Layout), `review.md`, `TODO.md`, `packages/browser-guard/README.md`.

## 4.113.0 — 2026-11-28

**A video and the picture drawn for it are one item, the video, on X and Instagram.** The owner: "On x and ig, particularly on X, when the + and x overlay buttons pop up over a video, which always also has an image to be detected as a thumbnail on the same element, prefer the video, and or combine them into one card to save, a video card", and "hover on a combined card plays the video though in the flyout preview". On X a player's `src` is a `blob:`, so **+** saved its poster as a picture (filed under the page, `x.com/home`, so every video saved from a timeline was one item), and the scan listed the poster X draws as an image beside the video it already listed with that poster. On Instagram a reel's cover is an `<img>` of its own in the player's place, captured as a picture of the post beside the video.

- **X, +** (`src/components/ThumbnailSaver.tsx`, `src/lib/xArchive.ts`). New `xVideoItem(element)`: a `<video>`, or an `<img>` at a `pbs.twimg.com/…_video_thumb/` address (a player not mounted, a media grid's tile), is one entry, as Archive X lists it (`videoMedia`): the file X's answers named (`videoFiles()`, tw-interceptor.js's store; a GIF's fixed address) with the poster at `name=orig` as `thumbnailUrl`; no file known, the poster standing for the post's video (`pageVideo`, `linkUrl` the post). Its post is the tweet it is drawn in (`tweetOf`, split out of `readPost`: the tweet's own date link, so a quoted post's video is the quoting post's, as the scan has it); outside any article (a media grid's tile, the open video) the status link it is in, else the page's own; in an article that is no post (an ad, no date link) none, so + there is the plain thumbnail's, not the page's post's video. With the tweet's text and counts where it is drawn in one. `findThumbnail` returns it as a third kind, `PostVideo { item }`; its + is titled **Save this video**. The entry is the same as the scan's (`source: 'gallery'`, the same file), so either shows the other saved. A poster saved standing for the video before its file was known (looked up as that same picture linked to the post) is unsaved once the file is saved, so the video stays one saved item.
- **X, the scan** (`src/lib/GalleryEngine.ts`). `absorbTwitterPosters(urls)`, after the other steps of `scanPage`: an image whose address carries the id (`extractTwVideoId`) of a video listed (this scan or before) isn't listed. One collected by an earlier scan, before X's answer named the video, leaves the collection and goes into `withdrawn`. A video whose file isn't known keeps its poster listed.
- **Taking back a detected item** (`src/lib/library/model.ts`, `src/context/LibraryContext.tsx`). `collect` takes `withdrawn?: string[]` (`itemKey`s): those detected items go (saved copies stay). `useCollectionPublisher`'s `publish(items, resend, unlinked, withdrawn)` sends each key once (again after a resend, or after the tab lists the item again: a cover listed again when its post's second cover shows before the second video is taken back again), and never one the same snapshot lists. `itemKey` takes any `{ source, mediaUrl }`. `GalleryAgent.tsx` sends the engine's `withdrawn`, `CaptureAgent.tsx` the capture's `getFoldedCovers()`.
- **Instagram, the capture** (`src/lib/capture/`). `DomScanner.noteCovers()` (each `scanCurrentPage`): an `<img>` of the CDN with a `<video>` drawn in its place is a cover (`MediaCollection.noteCover`, by `getAssetId`). `getMediaItems` leaves a post's covers out once the post has a video for each (`foldedCovers`: fewer videos than covers, a video isn't found yet and its cover is all there is of it, so all stay); a post with one video and one cover gives the video the cover as `thumbnailUrl` (`MediaItem.thumbnailUrl`). `getFoldedCovers()` (through `CaptureEngine`) names the covers listed before, in every size found, for the detected list to take back.
- **Instagram, +** (`ThumbnailSaver.tsx` `postMedia`). With nothing captured for the post, the element under the pointer and the other one of the pair are the video with the cover as its poster, once the video has a file; the cover alone while it is a stream, as before.
- **One place** (`src/lib/thumbnailLink.ts`). `samePlace(a, b)`: each covers over half of the other (`coveredShare`, which `overlap` now reads too, unchanged: over half of the smaller). `videoDrawnWith(image)`: the video in the picture's place, looked for up to 3 levels around the picture (Instagram nests the player 8 levels under the cover's sibling). Only on Instagram and X: elsewhere a hover preview video over a thumbnail is not the thumbnail's page.
- **The card** needed no change: a video with a `thumbnailUrl` shows the poster and plays its file in the hover preview (`MediaCard.tsx`); the test now holds it to that.
- **Tests.** New `tests/browser-video-poster.mjs` (in `test:browser`): on a made-up x.com, + over a player with its poster drawn under it, a GIF and a not-mounted video's picture saves the video with its poster under its post, and shows it saved; a post's picture saves as before; the scan lists the video without its poster, lists the poster of a video not known yet, and takes it back once the store names the file; the card shows the poster and its preview plays the file. On a made-up instagram.com feed (reels drawn as the owner's pasted reel is, the player 8 levels down): + over a reel's player saves the video with its cover; captured, a reel without its video is its cover, and once the video is found is one card, the cover taken back; + over the cover saves that one card. Also: a poster saved for a video whose file wasn't known is replaced by the file when saved again (one saved item); an ad's video on a post's page is not the post's; + over a reel's cover drawn over its player saves the video; a post of two videos whose second cover shows before its video lists both covers, then neither once the video plays, without a scan (fails without the publisher's re-arming). On 4.112.0's src it fails at the first + ("no \"Save this video\""). An independent review (four reviewers, each finding checked by another) found the ad, the stand-in and the re-listed cover; all three fixed here. `tests/av-bundle.test.mjs`: covers fold only once each has a video. `tests/library.test.mjs`: `withdrawn` takes a detected item, not a saved one, nor another source's.
- **Docs.** `README.md` (Thumbnail overlay), `TODO.md` (Where things stand; never run on x.com or instagram.com themselves).

## 4.112.0 — 2026-11-24

**Archive X takes each post's media from X's own answers, so a video or picture the page never drew is saved.** The owner: "Save X ... its great its getting captions and metadata, its missing media", with a NASA post (a 0:35 video) saved as a card with its text and no media (its `mediaUrl` the post itself, which Grid Express shows as "A post without media"), and another such post whose media the capture panel found when the post was opened. Archive X read media only from what the page drew: a video whose player X hadn't mounted yet, or a post scrolled past within a frame, had none.

- `src/tw-interceptor.js`: `scanPosts` reads every API answer (JSON) naming `"extended_entities"`: each object with an `id_str` and `extended_entities.media` (the tweet's `legacy` in X's GraphQL) writes one line to a new store, `__gallery_tw_posts` (`GalleryEngine.TW_POST_STORE_ID`): `<post id>\t[{type, url, video?}]`, `url` the photo or poster, `video` the largest MP4 of a video or GIF (`largestMp4`, by bitrate; the HLS playlist left out). A quoted post is its own object, under its own id. Capped like the other stores; `remember(store, url, key)` takes the key.
- `src/lib/xArchive.ts`: `storeReader(id, take)` reads a store's new lines once (the video store now through it too). `apiPosts` keeps a line only when its id is digits and every address is `https://pbs.twimg.com/…` or, for a file, a `video.twimg.com` MP4 (the page can write into the store). `apiMediaOf(postUrl)`: photos at `name=orig` with `name=small` as `thumbnailUrl`; videos and GIFs through `videoMedia` with their file. `mediaOf` puts these first, then what the page shows besides (a link card's picture); `summary()` adds what an answer named after the post was last drawn.
- `videoMedia`: a video known only by its poster now has the poster as `thumbnailUrl` too, so its card in the saved list shows it (it showed 🎞️, `MediaCard`'s `noPicture`).
- **Tests.** `tests/browser-x-archive.mjs`: post 19 (player not mounted) and post 24 (no pictures drawn) get the video and two photos the post store names; lines with other hosts or no JSON are left out; posters stand as `thumbnailUrl`; counts 34 with media, 49 entries. Fails on 4.111.0's `xArchive.ts` ("all but the 6 posts of text alone"). `tests/browser-tw-store.mjs`: a GraphQL-shaped answer writes the post's photo and GIF, the quoted post's video (largest MP4) under its id, nothing for a post without media; fails on 4.111.0's interceptor.
- **Docs.** `README.md` (Archiving X), `TODO.md` (8. Later, Archive X).

## 4.111.0 — 2026-11-24

**Save styled article starts with the page's title when the article has none.** The owner: "styled html at least often doesn't get the header part of the article page. So I need the export to have the file name prepended in a header style". The styled article copies only `articleContainer` (the `<article>` holding the body), and many sites keep the title and authors in a header outside it (Taylor & Francis: the `<h1>` is ~1,400 lines above `<article class="article">`).

- `withTitle(article, title)` (`src/lib/savePage.ts`): when the copied article has no `<h1>`, prepends one with the page's title (the copy's `<title>`, else the tab's: what `fileName` names the file from), with inline styles that only make it read as a heading; the site's styles for an article's h1 still apply. `PageCopier.articleCopy` records the article's element in the copy (`copyElement`).
- **Tests.** `tests/browser-features.mjs`: `/headerless` (the h1 in a `<header>` outside the `<article>`) saves with "Full article: Outside header" as the article's first element; `/article`, whose article has its h1, gets none added. Fails on 4.110.0's src ("the title heads the article").
- **Docs.** `README.md` (Save styled article).

## 4.110.0 — 2026-11-24

**No clean copy from a bot check or a shorter page either: the page as shown is saved.** The owner, after 4.109.1: "make it generalized solution also ... so that these types of cases get covered".

- New `src/lib/cleanCopy.ts`: `cleanOrLiveDocument` and `refusedNote` moved here from `siteRules.ts` (which the worker bundles). Besides a failed fetch, the tab's page is now also used when its article (`articleFit` words) is over 1.2 times, and 50 words more than, the clean copy's: a site that sends the crawler a teaser. The note now reads "(no clean copy: <why>; saved the page as shown)".
- `botCheck(title, html, textLength)` (`src/lib/siteRules.ts`): names the bot protection whose block page was sent instead of the page, by what only block pages hold (Cloudflare's "Just a moment..." / `_cf_chl_opt` / `cf-error-details`, Akamai's Access Denied with `errors.edgesuite.net`, DataDome's `captcha-delivery.com`, HUMAN's `px-captcha`, Imperva's incident ID or "Pardon Our Interruption", AWS WAF's `AwsWafIntegration`, a captcha in the title), and only on a page with under 2000 characters of text, since real pages load Cloudflare's `challenge-platform` and Imperva's scripts too (the owner's page did). `fetchCleanDocument` throws "a bot check (<service>)" for one, so a challenge sent with 200 is caught.
- `fetchCleanPage` (`src/background.ts`): a `cf-mitigated: challenge` header is a bot check whatever the status.
- **Tests.** `tests/site-rules.test.mjs`: block pages named, the owner's real Cloudflare page (its scripts) and a long page not. `tests/browser-clean-copy.mjs`: `/guarded` (403 with `cf-mitigated`) now says "a bot check (Cloudflare)"; `/challenged` (a 200 challenge page) and `/teaser` (a crawler's teaser) save the tab's text. On 4.109.1's src the run fails (times out on the new note).
- **Docs.** `README.md` (Clean copy, Layout).

## 4.109.1 — 2026-11-24

**A site that refuses the clean copy (403) saves the page as shown.** The owner: their site "keeps giving me 403 errors when using save article or save page". With **Clean copy (site rules)** on, Save page, Save styled article, Save article (html, Markdown, copy) and Open clean copy fetched the page again from the worker as Googlebot with no cookies (`fetchCleanPage`, `src/background.ts`). Sites behind bot protection (the pasted page: Taylor & Francis on Cloudflare) answer that with a 403 challenge, and the action failed with "HTTP 403" and saved nothing.

- `cleanOrLiveDocument(url, proxy)` (`src/lib/siteRules.ts`): the clean copy, or this tab's own `document` with `refused` (the error) when the fetch fails. `refusedNote(refused)` is what the status line adds: "(the site refused a clean copy, HTTP 403: saved the page as shown)".
- `savePage` (`src/lib/savePage.ts`) uses it; when it fell back, the page is scrolled for lazy content or scanned as without the option, and `SavedPage.refused` carries the reason. `PageActionsContext.tsx`: `readArticle` uses it too, `articleNote` takes the article and adds the note; Save page, Save styled article and Open clean copy add it to their status.
- **Tests.** `tests/browser-clean-copy.mjs`: a `/guarded` page that answers a cookieless request with Cloudflare's 403 (`cf-mitigated: challenge`); Save article and Save page save the visitor's text and say the clean copy was refused. With the src change stashed and rebuilt it times out waiting for the download.
- **Docs.** `README.md` (Clean copy).

## 4.109.0 — 2026-11-22

**Merge of `claude/trusting-wozniak-zddhea` into `main`**: Archive X's pause and resume and Save chat's
"from here or the top" beside `main`'s 4.102.0 to 4.108.0 (the deep review of 4.101.0 fixed by other
sessions). The branch's two entries keep their numbers, 4.102.0 and 4.103.0, which `main` also used for
other changes (their headings name the branch). Conflicts and what they needed:

- `src/lib/chat/extract.ts`: `transcriptToMarkdown`'s header has `main`'s Obsidian properties and then the
  branch's "Saved from message n" line.
- `tests/browser-x-archive.mjs`: the pause checks and `main`'s banner that every Retry leaves up (ended
  `'error'`) both kept, in that order.
- `README.md` (Archiving X): the pause sentences and `main`'s "a run on another page forgets it".
- `TODO.md` "Where things stand", this file, the version files: 4.109.0.

## 4.108.0 — 2026-11-22

**The queue: the worker its one writer, says what it didn't add, checks its tab, exports and imports** (merge of `claude/review-queue`, from the deep review of 4.101.0, `/mnt/project-files/evaluations/deep-review-4.101.0.md`; the owner: "continue w fixing the rest of review items").

- **The queue of links: the worker is its only writer, it says what it didn't add, and it checks the tab it acts on.** From the deep review of 4.101.0, Q1–Q6, Q8 and Q9 (`/mnt/project-files/evaluations/deep-review-4.101.0.md`).
  - **Q4, one writer.** The page no longer writes `linkQueue` or `linkQueueAt`. Its field, **+ this page**, ×, **clear** and import send `'queue-change'` messages (`op` add/drop/clear) to the worker (`src/background.ts`). The worker applies each in turn through `changeQueue`.
  - **Q4, one write per drop.** × is now a single write of the queue and where it is at (`dropQueued`, using `atAfterDropping`).
  - **Q1, full queue.** `queuedWith(queue, links, at)` (`src/lib/linkQueue.ts`) now returns `{ queue, adding: { added, queued, full, tooLong } }`. When the queue is at 200 links, it drops links already seen (those before `at`), oldest first. A new link is refused only when none have been seen.
  - **Q1, saying so.** `addingNote` gives the text shown beside the field ('queue full (200, none seen to make room)', 'already queued'). A refused paste or typed link stays in the field. A refused right-clicked link shows **full** (or ✗) on that tab's toolbar badge (`queueMenuLink`; `showYtDlpResult` renamed `showBadgeResult`).
  - **Q5, length caps.** `fitLink` keeps no address over 2048 characters (`ADDRESS_MOST`), leaves out a picture address over that, and cuts titles to 160.
  - **Q2, window with no tab.** `'queue-next'` from `panel.html` without a numeric `tabId` now does nothing; it used to move the window's own tab. In that state `LinkQueue.tsx` disables next, prev, reader and the links ('No tab to open it in').
  - **Q3, reader checks the tab.** `loaded()` ignores a 'complete' from the page the tab was already on. `readQueued` asks the clipper only when the tab's URL equals the queued link after loading; otherwise its note says the Reader wasn't asked. A link that redirects is also left alone: without `webNavigation` the browser gives no way to tell a redirect from the user moving on.
  - **Q6, the reader's note.** `readerNote` shows only where the queue is open, no longer beside every tab's button. It is worded by case: no id set, no extension answered, or it answered without the Reader.
  - **Q8, export and import.** The queue's new **⋯** menu exports **Links (.json)** or a **Markdown list (.md)** (`- [title](url)`) and imports such a file or any text (`queueAsJson`, `queueAsMarkdown`, `queueFromFile`). Imports take web addresses only and go through the worker's add.
  - **Q9.** Fixed the stale comments in `LinkQueue.tsx` and `tests/browser-link-queue.mjs`.
  - **Tests.** `tests/browser-queue-review.mjs` is new and added to `npm run test:browser`. `tests/link-queue.test.mjs` has 4 new or rewritten tests: room-making, refusals, caps, export/import round trip.
  - **Fails on 4.101.1.** With the src changes stashed and the extension rebuilt, each section of the new browser test was run on its own and all seven failed:
    - Q1: no 'queue full' note.
    - Q5: the million-character address was stored.
    - Q4: 'dropped in one write' (two writes).
    - Q6: 'folded: no note'.
    - Q8: no ⋯ menu.
    - Q3: 'gone on elsewhere: no Reader over that page'.
    - Q2: 'the window is still the panel'.
  - **Docs.** `README.md` (A queue of links), `review.md` ('Deep review fixes, 2026-11-22 (queue)'), `TODO.md` §13 and §8's queue line. Q7 (per-link openedAt) is left open for the owner.
- The merge: the queue's clear and its undo (from `claude/review-design`) go through the worker as this branch's writes do: clear is `{ op: "clear" }`, undo adds the links back in their order (the place in the queue starts over). **reader id** stays in the extension's window only (`claude/review-security`), the footer button stays **hide**, and the reader's note shows only where the queue is open.
- The merge: `tests/browser-queue-review.mjs` sets the Reader's id in the worker's trusted store, where `claude/review-security` keeps it (S2), not in storage.local; the reader button's title keeps saying where reader id is set.

## 4.107.0 — 2026-11-22

**One undo for ×, remove and unblock; Archive X's output findable; the html rows named; dead code out** (merge of `claude/review-undo`, from the deep review of 4.101.0, `/mnt/project-files/evaluations/deep-review-4.101.0.md`; the owner: "continue w fixing the rest of review items").

- **One undo for what takes things out (deep review F2, D8 in part).** For 8 seconds after × on a detected card, **remove** on a saved card, **unblock**, **unblock all** or the queue's **clear**, a row says what went (`Removed 2: scans skip them`, `Removed 1 from saved`, `Unblocked all 5`, `Queue cleared (3)`) and offers **undo**, which puts back exactly that. Several × in a row (a card's sizes, a group) count as one undo. The undo button acts only on a trusted click. New `src/components/Undo.tsx`: `offerUndo(place, kind, label, undo)`, `offerRemoveUndo`, and `<UndoRow place>`, mounted in `PanelShell.tsx` ('panel') and `LinkQueue.tsx` ('queue'). Other code can call it. New library actions in `src/lib/library/model.ts`:
  - `unblock` (addresses, plus the detected items put back by `detectedAt`);
  - `block` (to undo unblock all);
  - `resave` (the item back at its index, unless saved again meanwhile).
  
  `LibraryContext`'s actions gained `latest()`, so a card can keep what it removes without re-rendering on every change. Wired in at `GalleryContext.removeUrl`, `CaptureContext.removeMediaItem`, `MediaCard.toggleSaved` and `LinkQueue` clear (restored with `queuedWith`, so links added since are kept). The saved list's exp entry **Removed with × (n): unblock…** opens `BlockedList` in `SavedMediaPanel.tsx`: what × removed, newest first, as addresses only, each with **unblock**, plus **unblock all**. It replaces the one-shot "Unblock removed items". **Clear** still asks first and has no undo.
- **Archive X's output can be found (F3, contained).** An import now lists what it put in the archive at the top of the archived tab: **Just imported from <file> (n)**, with **pull these out to saved** and **dismiss** (`JustImported` and `ArchivedList` in `SavedMediaPanel.tsx`). Archive X's done message ends "To keep them: saved → exp → From files" (`PageActionsContext.xArchiveAction`).
- **The html menu says what it holds (F4, contained).** The button's title names every row ("Save this page, its article, its chat, archive X's posts or find its media with yt-dlp"). The headings read **X posts: archive** and **Video and sound: yt-dlp** (`GROUP_HEADINGS`, `GROUP_TITLES` and `menuTitle` in `PageActions.tsx`). Action names are unchanged.
- **Dead code out (F11).** The Instagram engine's `NetworkInterceptor` no longer wraps `fetch` and `XMLHttpRequest`. It ran in the content script's isolated world, where the page's requests never pass, so it only ever searched Save page's own fetches. The PerformanceObserver stays. `App.tsx` is the one page shell for both entries (`App Panel={…} title={…}`), and `src/GalleryApp.tsx` is deleted. Safari and the Python detectors are left for the owner.
- **Tests.**
  - New `tests/browser-undo.mjs` (added to `test:browser`) covers: undo after ×, with a page's own click undoing nothing; undo after remove, back in its place; unblocking one item, then undo; unblock all, then undo; an import listed on top of the archived tab and pulled out; the html menu's title and headings; the queue's clear and undo.
  - New `tests/network-interceptor.test.mjs`: after `start()`, `fetch` and `XMLHttpRequest` are untouched and resources are observed.
  - `tests/library.test.mjs` has two new tests, for unblock/block and for resave.
  - Fails on 4.101.1: browser-undo times out waiting for the undo row; with only `PageActions.tsx` reverted, it fails on the title regex. network-interceptor fails (fetch replaced), and the new library tests fail on the old reducer.
- Docs: README (saved list: Removed with ×, Undo; Archiving X; yt-dlp path; Layout tree with `App.tsx`), review.md ("Deep review fixes, 2026-11-22 (undo)"), and TODO.md (section 13, the older Undo item, and section 3's interceptor note).
- The merge: the queue keeps design's clear (under the links, its own undo) in place of this branch's `offerUndo` one, so `LinkQueue.tsx` no longer draws an `UndoRow`; `tests/browser-undo.mjs` presses that clear (`clear 3`, "3 links taken out"). Archive X's message keeps both the security branch's `-partial` file and this branch's pointer to the import.
- The merge: `tests/browser-undo.mjs` reads the library's lists under the keys `claude/review-memory` gave them (M4), falling back to the state's.

## 4.106.0 — 2026-11-22

**Design and accessibility: quick actions by keyboard, the header count whole, 3:1 ink, the preview off its card, menus for screen readers, Escape closes flyouts** (merge of `claude/review-design`, from the deep review of 4.101.0, `/mnt/project-files/evaluations/deep-review-4.101.0.md`; the owner: "continue w fixing the rest of review items").

- **Quick actions by keyboard (D1, deep review 4.101.0).** The quick actions above the on-page button now show when the button or one of them has keyboard focus. They hide when focus leaves (unless the pointer is still over them), and a real Escape hides them and puts focus back on the button. `src/components/TriggerButton.tsx` (`focus`, `blur`, `key`, `pointerIn`). Test: `tests/browser-link-queue.mjs` (focus shows them, Shift+Tab reaches them, Escape hides them, focus on the page hides them). Fails on 4.101.1: the toggle wait times out.
- **The header count is no longer cut short (D2).** When the header's first row has no room for the whole count, the count moves to a line of its own under it instead of showing "10 f…" / "1…". The layout measures the count's natural width against the row's free space, and coming back up needs 3px more so the count can't flicker between rows. `src/components/PanelShell.tsx` (`statsBelow`, `statsBox`/`statsText`/`headerRoom`, `HEADER_GAP`). Test: `tests/browser-panel-clarity.mjs` `clearOfName` now requires the whole text, at 380px in the page and in the window. Fails on 4.101.1: "25px of the count show", "-7px of the count show".
- **Ink at 3:1 or more in every theme (D3).** The rose ink is now `#00995c` (was `#00d47e`, 1.83:1) and the periwinkle ink `#e04a00` (was `#ff5f1f`, 2.73:1). Both keep black text on the ink. `src/context/ThemeContext.tsx`. Test: `tests/theme-contrast.test.mjs`, "every theme's ink keeps 3:1 on its panel". Fails on 4.101.1: periwinkle 2.73:1.
- **The card preview opens from the thumbnail only (D4).** It opens after the pointer rests on the thumbnail for 300 ms, or when the thumbnail gets focus. It sits beside the card, else above or below it, else it is not shown, so it never covers the card. `src/components/MediaCard.tsx` (`restOn`, `hidePreview`, `PREVIEW_DELAY_MS`, `showPreview` placement). Test: `tests/browser-smoke.mjs` (focus on a card's button opens no preview; the pointer passing over opens none; focus on the thumbnail opens one; at 420px the preview doesn't overlap its card). Fails on 4.101.1: "a card's button focused opens no preview".
- **Menus for the keyboard and screen readers (D6).** `TextButton` gets `label` (aria-label) and `expanded` (aria-expanded; a control with `expanded` gets no aria-pressed). A Dropdown's trigger uses `expanded`. `DropdownItem` gets `checked`, which sets aria-pressed and draws the ✓ in a column; the old ✓ and em-space prefixes are gone from the labels in `PanelShell.tsx`, `CapturePanel.tsx` and `GalleryPanel.tsx`. Opening a menu focuses its first action, and ArrowUp/ArrowDown/Home/End move between actions. Every × is named: "Close the panel", "Close this flyout", "Remove and block", "Take link N out of the queue", "Dismiss this note", "Dismiss: it stays archived". Files: `src/components/Button.tsx`, `Dropdown.tsx`, `Flyout.tsx`, `MediaCard.tsx`, `SavedMediaPanel.tsx`, `LinkQueue.tsx`. Tests: `tests/browser-panel-clarity.mjs` "a menu to the keyboard and screen readers" (fails on 4.101.1); `tests/browser-instagram-auto.mjs` now checks the `control--on` class, aria-expanded and aria-pressed on the switches; `tests/browser-instagram.mjs` finds the remove button by its new name. The menu/menuitem roles are not done.
- **The panel's name is off an open flyout (D7).** With the flyouts on the panel's left, the name starts at the panel's edge. `src/components/PanelShell.tsx` (`flyoutsLeft`). Test: `tests/browser-panel-clarity.mjs` "the panel's name off an open flyout". Fails on 4.101.1: "the panel's name lies over a flyout's ×".
- **The queue's clear can be undone and is away from reader id; its × is now "hide" (D8, UI part).** **clear n** sits under the links, and **undo** stays for 10 s (`cleared`, `UNDO_MS`). The queue's own × is now a **hide** button. `src/components/LinkQueue.tsx`. Test: `tests/browser-link-queue.mjs` (clear is not beside reader id; no control is named only ×; undo puts every link back). Fails on 4.101.1: "clear is not beside reader id". The shared undo toast of F2 is not done.
- **Escape closes the flyout opened last and folds the queue (D9).** It reacts only to a real Escape heard in the panel's root, and puts focus back on what opened the flyout. It does nothing while a menu is open or when focus is in a text field. The queue folds to its count with focus on its toggle. `src/components/Flyout.tsx` (the module-level `open` stack), `src/components/LinkQueue.tsx` (`onKeyDown`). Tests: `tests/browser-panel-clarity.mjs` "Escape closes a flyout" and `tests/browser-link-queue.mjs`. Both fail on 4.101.1 with only that fix reverted.
- Not done: D5 (flyouts as tabs in a narrow window / the Orion popup) is an owner's call on the layout. Docs: `README.md` (quick actions, header count, menus, Escape, queue clear/undo/hide, card preview) and `TODO.md` §13 (D1–D4, D6, D7, D9 ticked; D5 and the rest of F2/D8 left open; §9's hover-preview item ticked).
- The merge: `tests/browser-card-media.mjs` (from `claude/review-memory`) hovered the card for its preview, which now opens from the thumbnail only (D4): it hovers the thumbnail.

## 4.105.0 — 2026-11-22

**Memory: cards draw the smaller copy, a tab keeps its newest 2,000, the library writes what changed, X's and Instagram's stores capped** (merge of `claude/review-memory`, from the deep review of 4.101.0, `/mnt/project-files/evaluations/deep-review-4.101.0.md`; the owner: "continue w fixing the rest of review items").

- **Memory (deep review of 4.101.0, section 6), branch `claude/review-memory`:**
- **M2:** cards draw the smaller copy the page showed (`thumbnailUrl`: X's `name=small`, Google's thumbnail), not the original, which takes about 10 MB decoded at 4096 px. The original's size is measured once with an `Image` that is never drawn, and the hover preview, saving and downloading still take the original. The copy's size is never taken for the item's: the card's `onLoad` once raced the original's measure and saved Google previews at the thumbnail's size (`src/components/MediaCard.tsx`). Tests: `tests/browser-card-media.mjs` (the cards draw the copies; no card says the copy's size) and `tests/browser-google-images.mjs`. Both fail on 4.101.1 ("the cards draw the smaller copies"; "the smaller copy's size is not the item's").
- **M3 (review.md P2):** the engine's list keeps the newest `MAX_DETECTED` (2,000), never dropping what was just found, so an auto scan on an endless feed no longer rebuilds and sends everything the tab ever found (`GalleryEngine.keepNewest`, called from `quickScan`, `addExternal` and `notePageVideo`). The agent's `sourcePages`/`foundOn` drops what the engine let go of, and auto scan's back-off counts new media from `lastScanUrls` (`src/context/GalleryAgent.tsx`). Test: `tests/browser-engine-cap.mjs` (new, in `test:browser`), which fails on 4.101.1 (3,000 then 5,500 kept). Still open: delta publishing and the per-URL maps.
- **M4 (review.md P3):** the library stores `detected`, `saved` and `blocked` under keys of their own and writes only the lists that changed. A library stored whole is split on its first write (`src/lib/library/store.ts`). Test: `tests/browser-library-store.mjs` (new), which fails on 4.101.1 ("the first write splits a library stored whole"). Browser suites that read the store directly were updated.
- **M5:** X's in-page video store (`src/tw-interceptor.js`) keeps one file per video (the largest), capped, appended rather than rewritten. `xArchive.ts` parses only the appended tail. Test: `tests/browser-tw-store.mjs` (new), which fails on 4.101.1 ("only the largest file of each video").
- **M6:** Archive X keeps only the last page's posts, not every page's for the tab's life (`src/lib/xArchive.ts`). Test: `tests/browser-x-archive.mjs`, which fails on 4.101.1 ("the bookmarks read before are forgotten").
- **M7 (and review.md L6):** Instagram's `MediaCollection` caps `collected` and its per-post maps at the newest 2,000 posts and the video-sound pairs at 10,000, looks only at the media named in each `notePages` call, drops the unused `mediaIdToPostUrl`, and no longer calls `performance.clearResourceTimings()` (`src/lib/capture/MediaCollection.ts`). Test: `tests/av-bundle.test.mjs`, which fails on 4.101.1.
- Docs: README (cards and the copy; a tab remembers its newest 2,000), review.md (deep review memory line; P2 capped, P3 fixed), TODO.md section 13 (M2 to M7 ticked, the rest of M3 and M8 open).

## 4.104.0 — 2026-11-22

**Security: yt-dlp address check on the phone server, trusted state out of content scripts' reach, Archive X's Retry not decoyed** (merge of `claude/review-security`, from the deep review of 4.101.0, `/mnt/project-files/evaluations/deep-review-4.101.0.md`; the owner: "continue w fixing the rest of review items").

- **Phone capture server: yt-dlp no longer runs on local-network addresses (deep review S1, medium).** `/api/media` and `/api/ytdlp` (GET and POST) now give yt-dlp only an address whose name resolves to public addresses, with the same check as every other fetch there (`public_web_address` in `mobile/server.py`; it runs before yt-dlp starts and before a Captures folder is made; `--allow-local` lifts it). Still open: yt-dlp's own redirects and follow-up requests (`mobile/README.md`, browser-guard `RULES.md` 4.3b). Test: `tests/mobile-server.test.mjs` checks that loopback, private, `localhost` and `[::1]` addresses get 403 on all three routes and that the stand-in yt-dlp never runs (it now logs each run). The yt-dlp happy-path tests moved to the `--allow-local` server because `videos.test` resolves nowhere. Fails on 4.101.1: `/api/media` for `http://127.0.0.1:…/watch` is not 403.
- **Trusted state is out of content scripts' reach (deep review S2, low).** Content scripts can write `chrome.storage.local`, which held the site list and the Reader's extension id. Both now live in IndexedDB of the extension's origin (new `packages/browser-guard/src/trustedStore.ts`: `trustedGet`, `trustedSet`, exported from browser-guard), with a copy mirrored to `storage.local` for display. The first read takes over the old value once; with no IndexedDB, `storage.local` is used as before. `chrome.storage.local.setAccessLevel` is accepted by Chromium, but it would close the whole area, and the page's panel needs it for every setting. `siteActivation` reads and writes only the trusted store, and each worker start rewrites the mirror. `readerExtensionId` is set only from `panel.html` (new `reader-id` message in `background.ts`, `READER_ID_KEY`). The page's queue no longer shows **reader id**; the window's queue does (`LinkQueue.tsx`). `stepQueued` goes only to a web address (`webUrl`). New rule: browser-guard `RULES.md` 1.6; `README.md` updated too. Tests: `tests/browser-activation.mjs` (a site written into `storage.local` is not on after a restart, and the mirror is put right) and `tests/browser-link-queue.mjs` (the reader id is set through the window; an id written into `storage.local` is not used; a `chrome://` link in the stored queue is not gone to). Fails on 4.101.1: 'a site written into storage.local is not turned on', 'no reader id on the page', 'only a web address is gone to'. With only the worker's read reverted, the link-queue test times out because the planted id's Reader opens.
- **Archive X: a post can no longer decoy the Retry finder (deep review S3, low).** `retryButton` (`src/lib/xArchive.ts`) skips error text inside `article` or `[data-testid="tweetText"]` and tries every match. If the banner is still up after every Retry, the run ends with `ended: 'error'` instead of `'end'`: the status says it was cut off, and the file is named `x-<name>-partial` (`PageActionsContext.tsx` `xArchiveAction`). Test: `tests/browser-x-archive.mjs` has a decoy post nested as X nests its text, and a banner that never clears. Fails on 4.101.1: 20 posts instead of 40, and `ended: 'end'` instead of `'error'`.

## 4.103.0 — 2026-11-22

**Obsidian properties on every Markdown export, and file names in any script** (merge of `claude/review-exports`, from the deep review of 4.101.0, `/mnt/project-files/evaluations/deep-review-4.101.0.md`; the owner: "continue w fixing the rest of review items").

- **Obsidian properties on every Markdown export (N2, deep review of 4.101.0).** Save article (.md), Save slides (.md) and Save chat (.md) now open with YAML front matter: `title`, `source`, `author` (slides: `channel`; chat: `site`), `published`, `created`, `type` (`article`, `video`, `chat`). `frontmatter(fields)` in `src/lib/library/export.ts` writes one double-quoted line per value, `"` and `\` escaped, line breaks (`\n`, `\r`, U+0085, U+2028/9), C0/C1 controls, BOM and lone surrogates made spaces, capped at 500 characters before escaping, empty values left out; the keys are the extension's own, so a title holding `\n---\nevil: 1` can't end the block or add a key. Dates through `propertyDate` (`YYYY-MM-DD`; unreadable kept as written). No `tags` key: the cs-learning hub hides front matter and files by `tags` only (checked: `read_front` in its `server-cpp/src/hub.cpp`, `withoutFront` in `hub/app.js`; its title still comes from the `# Heading` kept under the block). Called from `articleMarkdown` (`src/lib/article.ts`, new `type` parameter, `slidesMarkdown` passes `'video'`) and `transcriptToMarkdown` (`src/lib/chat/extract.ts`).
- **File names keep every script (N1).** `fileName(title, fallback, max)` and `datedName(title, ext)` in `src/lib/library/export.ts` replace the old `[^\w-]+` → `-` (which made "日本語のチャット" `--2026-11-22.md`, so same-day saves collided): letters, digits and spaces of any script stay; only `<>:"/\|?*#^[]`, control characters and the bidi marks U+200E/F, U+202A–E, U+2066–9 (which could show a name's end as another extension) become `-`; leading/trailing dots, spaces and dashes dropped; cut at 60 code points, never inside a surrogate pair. Used by `PageActionsContext` (the old `dated()` removed: article, slides, chat), `savePage.ts` (80 chars) and `downloadItems` (X archive's `x-<list>` name).
- Docs: `README.md` (Save article's Markdown paragraph: properties and file names), `review.md` ("Deep review fixes, 2026-11-22 (exports)"), `TODO.md` §13 ticked, `packages/browser-guard/RULES.md` new rule 2.9 (page text written into a file's own syntax stays text).
- Tests: new `tests/exports.test.mjs` (names in Latin, Japanese, Cyrillic/Arabic, forbidden characters, newline, dots, RLO, 100 emoji cut to 60 whole ones, two same-day non-Latin titles differ; front matter with a title holding `\n---\nevil: 1`, `"` and `\` escaped, U+2028/CRLF/U+0085, cap before escaping; dates in two time zones). `tests/browser-features.mjs`, `tests/browser-chat.mjs`, `tests/browser-transcript.mjs` assert the exact property block on real downloads/exports. **Fails on 4.101.1**: with `src/` stashed, `exports.test.mjs` 0/5 pass, and features, chat and transcript browser suites fail on the front-matter assertion; with only `fileName`'s body put back to the old regex, 3 of 5 unit tests fail.

## 4.102.0 — 2026-11-22

**CI runs npm test on main and pull requests** (merge of `claude/review-ci`, from the deep review of 4.101.0, `/mnt/project-files/evaluations/deep-review-4.101.0.md`; the owner: "continue w fixing the rest of review items").

- **CI (F8).** `.github/workflows/test.yml` runs `npm test` (the typecheck and the unit tests, with Python for the host's and page capture's tests) on every push to `main` and every pull request, on Node 22. The browser suite is not run there: it needs the pinned Chromium; the workflow's comment says how to add it. `tests/ci.test.mjs` checks the workflow runs `npm ci` and `npm test`.
- Docs: `AGENTS.md` section 21 (what CI runs and what it does not; the browser suite is still the merging agent's to run), `README.md` (dev commands), `review.md`, `TODO.md` section 13. Version numbers repeated across branches stay the owner's call (`CLAUDE.md`).

## 4.103.0 — 2026-11-22 (claude/trusting-wozniak-zddhea)

**Save chat asks where to start: from the message you chose ("here") or from the top** (the owner: "want to be able to start a chat capture from a certain section", then "Maybe save chat asks start here or go to top before starting"). Save chat used to scroll the chat to its top until nothing older loaded, then walk down collecting every message. On a long chat that is slow, and you couldn't save only the part from a given message on.

- **The question** (`chatAction`, `src/context/PageActionsContext.tsx`).
  - Every Save chat first asks in the status line, wherever it shows: in the panel, above the on-page button, and in the extension's window.
  - That covers md, html, json and **save chat** above the on-page button. The menu stays md html json.
  - It reads "Save chat from here (message 14, “How do I…”) or the top?", with **here**, **the top** and **cancel**.
  - The buttons are `PageActionChoices` in `PageActionStatus` (`src/components/PageActions.tsx`). Only the user's own click answers (`isTrusted`).
  - **here** takes the focus when the tab has it and nothing on the page does, so Enter answers it. Escape pressed on the buttons cancels and goes no further.
  - The question is a slot beside `stop`: `choice` (`PageActionChoice`) and `choose`, and `ask` waits on it. The agent carries both to the extension's window (`PageActionsAgent.choice` and `.choose`, optional).
  - While it asks, the action counts as running: busy shows and nothing else starts. Closing and reopening the panel keeps the question.
  - Turning the site off answers null through the action's abort (4.101.1's lifetime), and nothing is saved.
  - Once answered, the status says "Reading chat…" at once, without waiting for the first count.
  - Nothing is asked where "here" is the chat's first message: nothing selected and the chat at its top.
- **Where "here" is** (`chatStart`, `src/lib/chat/extract.ts`).
  - It is the message holding the start of the page's text selection, in the chat or in a sub-thread beside it.
  - Otherwise it is the main chat's first message whose top shows in its scroller's view.
  - It is worked out when the action is chosen and kept (`ChatStart`: its row, its key and the scroller's position), so a scroll meanwhile doesn't move it.
  - Pressing the panel's buttons leaves the page's selection as it was (tested).
- **Reading from there** (`capturePane`, and `captureChat`'s new `start`).
  - No scrolling to the top.
  - The start is found again by its key where the list drew its rows anew. Where it left the page, the chat is scrolled back to where it was chosen.
  - The start is scrolled to the top of the view, and the walk goes down to the end as before.
  - Messages before it are left out:
    - by `index` where the site numbers them (claude.ai);
    - else every row before the start's row in the page, while that row is there (`before`). Older turns that the scroll makes the site load meanwhile are left out with them;
    - else, once the row is gone, the rows the page held above it at the first read.
  - Folds it opened are closed again, and the scroll position is put back, as before.
  - On a page with sub-threads (a claude.ai project), only the chat or sub-thread holding the start is saved.
- **The files.** The transcript gains `from` (`ChatFrom`: `index`, `words`, `thread`), which the JSON carries.
  - The Markdown and HTML files say it in one line under the title: "Saved from message 14, “How do I…”: the messages before it are left out." The helpers are `savedFrom`, `startName` and `shortened`.
  - The words come from the message's clean HTML, read in a `DOMParser` document, which loads nothing.
  - The status says "Reading chat from here: n messages" and then "Chat saved from here: n messages". A cancel clears it.
- `view` (where a scroller shows its content) is shared with `shows`. `readRows` reads given rows, and `readVisibleRows` uses it.
- Tests:
  - `tests/browser-chat.mjs` has a new stand-in chat that loads its older turns at its top and counts each load (`window.loads`; the delay is `window.loadDelay`, 100 ms by default).
  - The library part:
    - The start comes from a selection or from the scroll. There is none at the top or on the first message.
    - Reading from the start loads nothing older and leaves out what the page holds above it, including the prompt of a selected reply. It puts the chat back where it was.
    - From the oldest loaded turn, with a 600 ms loader, the turns loaded meanwhile are left out.
    - On the virtualized ChatGPT-shaped page, no menu of an earlier turn is opened.
    - On claude.ai it filters by number, a sub-thread's message saves that sub-thread alone, and nothing is requested.
  - The extension part (needs `npm run build:test`):
    - The question shows, and the selection is kept through the panel's clicks.
    - A made-up click answers nothing, and busy shows while it asks.
    - The panel closed and reopened keeps the question.
    - **here**.
    - **the top** (48 messages, older turns loaded; the question gives way to "Reading chat…" at once).
    - No question at the top.
    - **cancel** from the quick action, and Escape.
    - Asked and answered in the extension's window.
    - The site turned off while it asks saves nothing and scrolls nothing.
  - `tests/chat-start.test.mjs` (new) covers `shortened`, `startName` and the Markdown line.
- Docs: `README.md` (Save chat: From here or from the top; Layout).

## 4.102.0 — 2026-11-22 (claude/trusting-wozniak-zddhea)

**Archive X can be paused and resumed** (the owner: "Need a pause with archive x running also"). While it runs, the status line offers **pause** beside **stop & save**; paused, **resume**. Before this, a long archive could only go on or end. The user could not stop the scrolling to look at a post, or scroll part of the list by hand, without ending the run.

- **Paused** (`archiveX`, `src/lib/xArchive.ts`): the page is not scrolled, X's **Retry** is not pressed, and the 20 s idle end (`IDLE_END_MS`) does not count. Resumed, it goes on from where the page is then. The idle end and Retry's wait start again from zero, because each paused frame sets `lastGrowth` and `lastRetry`. The observer keeps running, so posts the user scrolls to by hand are read. The status says so at once: "Paused at 312 posts (to Mar 1, 2025): scroll by hand or resume". **stop & save** while paused saves what there is. Turning the site off while paused saves nothing (4.101.1's lifetime). Leaving the page ends the run (`'left'`) as before.
- **`PauseControl`** (`src/lib/pauseControl.ts`, new) is a paused flag with a `'change'` event. `PageActionsProvider` (`src/context/PageActionsContext.tsx`) makes one for the action with `pausable()`, as it makes the action's `AbortController`. It is handed to `archiveX` as its 4th argument, after `idleEndMs`, so existing calls stay as they are. It is offered as the context's `pause` slot beside `stop` until the action ends, when `running`'s finally clears it. Only Archive X takes one for now; another long action could take it the same way.
- **The button** (`PageActionStatus`, `src/components/PageActions.tsx`) is wherever stop & save is: in the panel, on the line above the on-page button while the panel is closed, and in the extension's window. The window reaches it through the page agent's new `paused` and `setPaused` (`usePageActionsAgent`, `PageActionsFromAgent`; `NO_PAGE_ACTIONS` in `src/panel/panel.tsx`). Its label says what a click does (pause / resume), and its title says more. Like stop & save, it is in the panel's closed shadow root, out of the page's reach.
- Tests: `tests/browser-x-archive.mjs`.
  - The library part:
    - Paused the moment X's error banner shows, then held for 2.5 s, longer than Retry's wait and the idle end (1.5 s each in the test). The page is not scrolled, Retry is not pressed, and the run does not end.
    - Retry is then pressed and the list scrolled by hand. Those posts are counted ("Paused at 30 posts"), and the page stays where it was put.
    - Resumed, it scrolls on.
    - Paused at the list's end, it does not end. Resumed, it ends more than 1.4 s later with all 40 posts.
  - The extension part (`dist-test`, x.com routed to the same stand-in list):
    - Pause in the panel: the button turns to resume, and the page stays where the user scrolled it.
    - Resume and pause again from the line above the on-page button.
    - Stop & save while paused downloads `x-bookmarks-<date>.json` with every post. The ended line keeps no pause, resume or stop & save.
    - Paused from the extension's window, the page's own line says so too. Stop & save there downloads, and the window's ended line keeps no buttons.
    - Turned off while paused, nothing downloads.
  - On 4.101.1 the library part fails: "paused: the page is not scrolled, Retry is not pressed, the run does not end" (scrolled to 11280, Retry pressed once). The extension part finds no pause button. Without `setPause(null)` in `running`'s finally, both "no buttons left" checks fail.
- Docs: `README.md` (Archiving X; Layout: `pauseControl.ts`).

## 4.101.1 — 2026-11-22

**Turning a site off stops a page action still running there** (from the deep review of 4.101.0,
`/mnt/project-files/evaluations/deep-review-4.101.0.md`, M1; the owner: "Continue"). The toolbar
button took the panel down, but what the panel had started went on: Archive X kept scrolling X and
pressing Retry, and downloaded its JSON at the end; Save page and Save styled article with "load lazy
content" kept scrolling for up to 10 minutes; Save slides kept moving the video. That broke "nothing on
a site that isn't on".

- `PageActionsProvider` (`src/context/PageActionsContext.tsx`) has a lifetime `AbortController`,
  aborted when it unmounts (turned off, or the extension replaced; a tab never rests mid-action,
  `useKeptAwake`). `running` now gives each action one `AbortController`, ended by its stop button
  or by that lifetime; Save page, Save styled article, Open clean copy, Save slides and Archive X pass
  its signal on (`savePage`, `captureSlides`, `archiveX`, which already stopped on it). After its
  capture, an action whose panel is gone (`offHere`) saves, opens or copies nothing: articles and Save
  chat too, though their capture is short and takes no signal.
- Tests: `tests/browser-turn-off.mjs` (new, in `npm run test:browser`): Save page on a page that never
  ends, the site turned off mid-scroll: the page is scrolled no further and nothing downloads. Fails on
  4.101.0 ("turned off, the page is scrolled no further").
- Docs: `review.md` (the deep review's extension items, M1 fixed), `TODO.md`.

## 4.101.0 — 2026-11-21

**Archive X at X's new addresses, and on an account's timelines** (the owner: "likes is under
https://x.com/i/history/likes now, bookmarks under just history"; "should work on user page timelines
also", "eg https://x.com/NASA/reposts, /media etc"). X moved bookmarks and likes under History, so
**archive x** never showed above the on-page button and the html menu's X row said "a list of posts".

- `xListKind` (`src/lib/xArchive.ts`) takes `/i/history` (and `/i/history/bookmarks`) as the
  bookmarks and `/i/history/likes` as the likes, a trailing slash or not; the older `/i/bookmarks`
  and `/<name>/likes` still count.
- **An account's timeline** is a list of its own, `'profile'`: `/<name>` and its tabs
  `/with_replies`, `/reposts`, `/media`, `/highlights`, `/articles` (`xProfileName`; X's own pages
  that look like one, `/home`, `/explore`, `/i/…` and the like, are not, `X_ROUTES`). The dot lights
  there too (`pageFit`, "@NASA's posts"), the status says "Archiving @NASA's posts", and the file is
  `x-NASA-<date>.json` (`XArchive.name`).
- Tests: `tests/browser-x-archive.mjs` (the addresses, the account's name in the status and file
  name) and `tests/browser-page-fit.mjs` (the dot on History and on a timeline), which fail on 4.100.0.
- Docs: `README.md` (Archiving X), `TODO.md`.

## 4.100.0 — 2026-11-21

**Merge of `claude/project-thread-wfcbhk` into `main`**: 4.99.0's Archive X (html → X → archive
json: your bookmarks or likes scrolled to the end, every post saved as saved-items JSON) beside
`main`'s 4.98.1 (the queue's pictures load only on their own site's pages). The two touched no
code in common: the conflicts were the version (`package.json`, `package-lock.json`,
`manifest.json`), this file and `review.md` (both entries kept, newest first) and `TODO.md`'s
"Where things stand" (one line saying both). `npm test` and `npm run test:browser` (50 browser
suites with `tests/browser-x-archive.mjs`) were run on the merged tree.

## 4.99.0 — 2026-11-21

**Archive X: a list of posts (your bookmarks, your likes) scrolled to its end and saved as saved-items
JSON** (the owner, with two console scripts of theirs: "add these scripts together as one X feature for
archiving likes and bookmarks - output to the same json shape, detect dir url for thumbnails, collect
whats detected and what makes sense"). One page action, **html → X → archive json** (and **archive x**
above the on-page button on the bookmarks and likes pages, which light the dot), on X only.

- **What it does** (`archiveX`, `src/lib/xArchive.ts`; the action is `xArchiveAction` in
  `src/context/PageActionsContext.tsx`). From the fast script: the page is scrolled each frame, at
  most 0.95 of a screen and only into what X has already laid out, so it never outruns X's loading;
  posts are read as they are added, as they change and once more as X removes them (X keeps only
  the posts near the screen in the page); 20 s with nothing new and nowhere to scroll is the end.
  From the bookmark script: each post's thumbnail, the innermost "Something went wrong" banner's
  **Retry** pressed (5 times in a row at most), and a post read again fills in what it lacked. The
  status line counts posts and says the date of the one read last; **stop & save** saves what
  there is. A tab that is hidden gets no frames, so it waits there; leaving the page ends it.
- **The file** is `x-bookmarks-<date>.json` (`x-likes`, `x-posts`), written by the saved list's own
  export (`downloadItems`, `src/lib/library/export.ts`), so the saved list imports it. One entry a
  media: `mediaUrl`, `postUrl` (`https://x.com/<author>/status/<id>`), `username`, `caption`,
  `postedAt`, `avatarUrl`, `likes`, `reposts`, `source: "gallery"`, `isVideo`; a post with several is
  one `{ group: <the post>, items }` entry; a post with no media is one entry whose `mediaUrl` is
  the post's own address. A post it quotes gives it nothing (`isQuoted`).
- **Direct URLs** (`fullSizeTwimg`, `videoMedia`): a picture is its full size (`name=orig`,
  the older `/media/ID.jpg:large` too) with the size the page showed as `thumbnailUrl`; a GIF is
  its file (`video.twimg.com/tweet_video/<id>.mp4`); a video is the largest file X's API named
  to the player (`tw-interceptor.js`'s store, `https://video.twimg.com/….mp4` lines only, since the
  store is in the page) with its poster as `thumbnailUrl`; one X named no file for is its poster
  at full size with `linkUrl` the post and `pageVideo: true`, as a YouTube thumbnail stands for
  its video. A link preview's picture is the largest of its `srcset`.
- **Left out of the scripts**: their own panel, the Netscape bookmark file and the `.txt` (the
  JSON is what was asked for; the saved list exports those), usernames of following lists and
  list-member dialogs (not likes or bookmarks), autosaves every 500 or 5000, and **freeing the media
  of posts above the screen** (X removes those posts itself, and blanking its pictures writes into
  X's page). **Resume from a file** became: what was read stays in the tab for that page
  (`archives`), so archiving again there goes on with it and saves it all; not across a reload.
- **What it tells X**: nothing of its own. No request, no attribute or element written into the
  page (the scripts marked every post with `data-xfc`; here read posts are simply read again),
  nothing kept in the page. X sees its page scrolled and Retry clicked by script, and loads the
  rest of the list itself, as it would for the user's own scrolling.
- `GalleryEngine.readTweetDetails` (now public, shared) no longer takes a quoted post's text, date
  or avatar for the tweet's own when the tweet has none: the gallery scan's X cards gain that too.
  `GalleryEngine.TW_STORE_ID` is public. `pageFit` (`src/lib/pageFit.ts`) has a group `X`
  (`xListKind`): best on `/i/bookmarks` and `/<name>/likes`, offered on every X page.
- Tests: `tests/browser-x-archive.mjs` (new, in `npm run test:browser`): a made-up bookmarks page
  that keeps 8 or so of 40 posts in the page, loads ten at a time and fails once: all 40 read, to the
  end, Retry pressed once, nothing written on the posts; each kind's entry (picture, late picture,
  two pictures grouped beside a quoted post, video with and without a file, lines of the store that
  are no file of X's, GIF, text alone); the file imports whole; a second run keeps the first's;
  leaving the page ends it. It fails without `isQuoted` (56 entries, not 48).
  `tests/browser-page-fit.mjs`: the X group. **Not tried on x.com itself** (no account here): the
  selectors are the scripts' and the gallery scan's.
- Docs: `README.md` (Archiving X, What an item holds, Layout), `review.md`, `TODO.md`.
## 4.98.1 — 2026-11-21

**The queue's pictures tell no other site anything** (from a review of 4.90.0–4.98.0; the owner:
"Fix the medium priority"). Two findings, both in how the queue of links loads a link's picture:

- **Another site's picture was asked for on every page the queue showed on.** Each queued link
  drew its picture (its card's, the page's og:image, the one right-clicked on, a YouTube video's)
  beside the on-page button on any site that is on: a request to the picture's site, with its
  cookies, telling it something is queued and that the user is on a page of the extension's. Cards
  show only what was found on the site they are on (`foundOnThisSite`, `MediaCard.tsx`); now the
  queue does the same: `linkPicture(link, page, inWindow)` (`src/lib/linkQueue.ts`) returns a
  picture only from the page's own origin, or YouTube's thumbnails (`i.ytimg.com`) on YouTube's own
  pages. Elsewhere the row has its blank square. `LinkQueue.tsx` passes `usePanelPageUrl()`.
- **A public page could make the extension's window ask the local network for a picture.** The
  picture is the page's to name (only checked to be http(s)), and the window shows its queue on a
  tab with no web page, where its local-network block is off (`refreshLocalMediaBlock`,
  `background.ts`, blocks only while a public page is shown). In the window `linkPicture` now
  returns any public picture (asked for anonymously, as cards are), but one on the local network
  only when the tab shows that same local origin.
- Tests: `tests/link-queue.test.mjs` (the rule: a page's own picture, YouTube's on YouTube, none
  from another site in a page; in the window any public one, no local one from a public page or a
  blank tab); `tests/browser-link-queue.mjs` (back on 127.0.0.1, the link queued with a picture
  from localhost is not asked for: fails on 4.98.0).
- Docs: `review.md` (the queue, the Reader request), `README.md` (A queue of links), `TODO.md`.

## 4.98.0 — 2026-11-21

**go to tab: switch to the tab media is being captured from** (the owner: "Need a button to go to
the tab that media is being captured from - sometimes with this page filter off I'm not sure
exactly which tab its pulling from"). Two places name a tab the user may not be looking at:

- **The extension's window** says which tab it shows and scans (the active one of the browser
  window used last): a line "From: <the page's title>" above its notices, with **go to tab**, which
  makes that tab the active one of its window and focuses the window (`showTab`,
  `src/lib/goToTab.ts`; `src/panel/panel.tsx`, whose followed tab now carries its title and follows
  title changes).
- **A card found on another page** than the one shown (with **this page** off the detected list
  holds every tab's; the saved list too) has **go to tab** beside **Source post ↗** (`GoToTab`,
  `src/components/MediaCard.tsx`). The worker's new `'go-to-tab'` message (`src/background.ts`,
  any of the extension's own senders, a web address only) brings forward the open tab showing that
  page, the one used last, else the one used last on its site (`tabShowing`, `goToTab.ts`: an
  Instagram post found from a feed, a page that moved on); the button says which in its title, or
  **not open** when no tab of the site is.
- **What it tells sites: nothing.** It switches to a tab already open: nothing loads, no request is
  made, no tab is opened (**Source post ↗** still opens the page in a new tab, as before). It acts
  on a real click only: a page can click its in-page panel's buttons, so `GoToTab` ignores a click
  with `isTrusted` false, which would let a page switch the user's tabs. The window's button is in an
  extension page no site can reach.
- Tests: `tests/go-to-tab.test.mjs` (the tab chosen: the page's newest, else its site's, none
  elsewhere or for what is no web page); `tests/browser-this-page.mjs` (a card from another tab
  switches to it, none on this page's own cards, a click the page makes switches nothing: fails
  without the `isTrusted` check); `tests/browser-window.mjs` (the "From:" line, and what **go to
  tab** asks the browser: the tab and its window).
- Docs: `README.md` (The panel, Cards, Layout), `review.md`, `extension-window-plan.md`, `TODO.md`.

## 4.97.0 — 2026-11-21

**Save chat saves thinking sections folded, in the Markdown file too** (the owner: "when saving
Claude code chat, it gets the thinking sections which is great but it needs to collapse those
sections when exporting markdown"). Two things kept them open, and no page of a Claude Code chat
with a thinking section was at hand to tell which the owner met, so both are fixed:

- **A fold of a Claude Code row was saved as plain text.** Since 4.80.0 the folds of a row of the
  newer pages (read whole, `claudeEntry` in `src/lib/chat/extract.ts`) are opened to be read; their
  words then stood in the reply like any other, and the button's own ("Thought for 4s") were
  dropped. Now each open fold of the row's copy (`CLAUDE_FOLD`: a step's row toggle, or anything
  with `aria-expanded` that opens no menu or dialog) becomes a `<details>` where its content
  stood, its `<summary>` what the button says (without what is only for screen readers or hidden
  from them; else its `aria-label`). The content is what the button names (`aria-controls`, as
  Base UI's folds do while open), else the element after the button, else the one after the line
  the button is on; a fold inside a fold is one inside the other. Both exports get it: the HTML
  file's `<details>` was already how a session's steps were written.
- **A fold in the Markdown file held nothing where blocks are drawn one by one.** A fold was
  `<details>`, a blank line, the content as Markdown, a blank line, `</details>`: GitHub's way.
  A blank line ends an HTML block, so an app that draws each block of a file on its own (Obsidian,
  whose Web Clipper the owner uses) shows an empty fold and the text under it, open. `fold()`
  (`src/lib/chat/markdown.ts`) now writes every fold as one HTML block: `<details>`, `<summary>`,
  the content **as HTML** (`foldHtml`, `src/lib/chat/html.ts`: the same clean markup as the HTML
  export) and `</details>`, with no line of it blank. Where code has a blank line its line
  break is `&#10;`; a line of code that starts with a fence of its own has its first backtick as
  `&#96;`, or `picturesLast` would take the rest of the file for code. It is used for a
  `<details>` of the page (`details()`), for the folds above, and for a session's thinking and
  tool steps (`stepBody`, shared with the HTML export; `stepToMarkdown` is gone), whose
  Request and Response are `<pre><code>` there instead of fenced code. The cost: inside a fold
  the file reads as HTML, not Markdown. `StepPart.markdown` is still in the JSON.
- `markdown.ts` and `html.ts` now import each other (`foldHtml` one way, the helpers the other):
  neither calls the other while loading, and both bundles (the extension's, the unit test's of
  `markdown.ts` alone) load.
- Tests (`tests/browser-chat.mjs`): the claude.ai project page has a thinking section made like
  Base UI's (its button on a line of its own, `aria-controls` only while open, a line for screen
  readers between it and its content, code with a blank line and a fence, a fold inside it):
  saved as one fold under "Thought for 4s", closed again on the page; the older fold as one under
  "More"; a session's steps written from a transcript; a `<details>` of a ChatGPT-shaped page;
  and no fold of any of these holds a blank line or a line starting with a fence. They fail on
  4.96.0 ("Folded words." as plain text) and without the blank-line rule.
  **Not seen: a real Claude Code row with a thinking section.** If a saved chat still shows one
  open, its page's HTML is what is needed.
- Docs: `README.md` (Save chat), `review.md` (S8, the chat row), `TODO.md`.

## 4.96.0 — 2026-11-21

**`claude/confident-clarke-i0r3ji` merged into `main`**: the queue keeps its links and steps through
them, **‹ prev**, "3 / 10", **next ▸** (its 4.95.0, below under its branch's name), beside `main`'s 4.95.0
(the queue's **reader** goes to the link and asks Obsidian Web Clipper for its Reader over the page).
Both numbered 4.95.0 from 4.94.0.

- **What the merge chose.** `main`'s **reader** stands (no `reader.html` tab; the branch's 4.94.0
  Reader-tab notice stays gone, as `main`'s 4.95.0 decided); it now steps the queue to the link
  instead of taking it out: `readQueued(tabId, step)` calls `stepQueued(step)` (`background.ts`), so
  the queue is at the link read and keeps it. `queue-next` passes the branch's step (`previous`, a
  link's address, else next) to `goToQueued` and `readQueued` alike. `LinkQueue.tsx`: the branch's
  ‹ prev, position, marked and dimmed rows and `drop`, with `main`'s `read` (no reply to wait for)
  and `readerNote`.
- Conflicts: `src/background.ts`, `src/components/LinkQueue.tsx`, `tests/browser-link-queue.mjs`
  (`main`'s **reader** part with the branch's keep-and-step: after **reader** the links stay and the
  queue is at it, "2 / 3", in the window too), `CHANGELOG.md` (every entry kept), `README.md`,
  `TODO.md`. The version: 4.96.0, past both.

## 4.95.0 — 2026-11-21

**`claude/project-thread-1rsx4f` merged into `main`**: the queue's **reader** goes to the link and asks
Obsidian Web Clipper for its Reader over the page (its 4.94.0, below under its branch's name), beside
`main`'s 4.94.0 (`claude/confident-clarke-i0r3ji`: the Reader's tab named in the window, ⋯ → Queue,
× on the queue, a smaller arrow). Both answered the owner's same message ("the queue and the extension
UI doenst show on the reader page anymore ... I want it to show right up so I can save the slides").

- **What the merge chose.** `main`'s 4.94.0 kept **reader** opening the clipper's own `reader.html`
  (where no extension runs) and named that tab in the window with **open the page**. The branch's
  takes the Reader to the page itself, where the button and **save slides** are at once, which is
  what was asked. So `readQueued` is the branch's (it opens no `reader.html` tab), and what only
  served those tabs went with it: `readerTabs`, `setReaderTab`, the `reader-tab` and `reader-page`
  messages (`background.ts`), `useReaderOf` and the "Reader of …" notice with **open the page**
  (`panel/panel.tsx`), `LinkQueue`'s `page` prop. Kept from `main`: the window's queue on a tab with
  no web page (now: a new tab, another extension's page; no **+ this page** there), `queue-next`
  taking the window's `tabId`, ⋯ → Queue, × on the queue (`queueHidden`), the arrow; the hooks fix
  (both sides made it). `LinkQueue` shows the branch's `readerNote` even while its × hid it.
- Conflicts: `src/background.ts`, `src/components/LinkQueue.tsx`, `tests/browser-link-queue.mjs`
  (`main`'s test with the branch's **reader** part; the window's queue checked on a blank tab instead
  of the Reader's), `CHANGELOG.md` (every entry kept), `README.md`, `TODO.md`, the version.
- `npm test`: 211 pass, 3 skipped. `npm run test:browser`: 49 suites pass, all run on the merged tree.

## 4.94.0 — 2026-11-21 (claude/project-thread-1rsx4f)

**The queue's "reader" keeps the extension on the page: it goes to the link and asks Obsidian Web
Clipper for its Reader there** (the owner: "wait the queue and the extension UI doenst show on the reader
page anymore? It could before it just took toggling, I still want it to show, I want it to show right
up so I can save the slides?").

- **Why it was gone.** 4.93.0's **reader** opened the clipper's own Reader page
  (`chrome-extension://…/reader.html?url=`). No extension runs in another extension's page, so the
  on-page button, the queue and **save slides** were not there. The Reader the owner used before is
  the other one: turned on over the site's page (Alt+Shift+R, or the clipper's button), which
  empties `<body>`; since 4.90.0 the extension is put back there at once (`keepInPage`).
- **`src/background.ts` `readQueued(tabId, url?)`**: takes the link out of the queue, sends the tab
  there as **next** does (`chrome.tabs.update`), waits for it to load (`loaded`: `tabs.onUpdated`
  complete, 30 s at most), then asks the extension whose id is set for its Reader over the tab:
  `chrome.runtime.sendMessage(id, { action: 'enterReader', tabId })` (`READER_REQUEST`,
  `linkQueue.ts`). No answer (the clipper as published answers no other extension): the setting
  `readerNote` (new, `uiState.ts`) says "press Alt+Shift+R, its shortcut", shown at the top of the
  queue until dismissed (×), on the page arrived at. The 4.93.0 way is gone: no new tab, the old
  one closed no more, Back works; the check by `reader.css` dropped.
- **The clipper's side**: `clipper-reader-request.md` (new, at the root): the lines the owner's fork
  needs in its `src/background.ts` (`onMessageExternal`, `enterReader`, only ever turning the Reader
  on, as its `toggle_reader` command does). Not made in the fork: that repository is the owner's to
  change.
- **`src/components/LinkQueue.tsx`**: every hook before the early return. In 4.93.0 the reader id's
  two were after it, so a queue going from empty to one link rendered more hooks than before (a
  rule of hooks broken, which Preact let pass here; nothing seen to fail). **reader**'s title:
  "Go to it in Obsidian Web Clipper's Reader".
- Tests: `tests/fixtures/reader-extension/` now stands in for the fork with those lines: asked, it
  empties the tab's `<body>` and builds a view, as the Reader does. `tests/browser-link-queue.mjs`:
  an id that answers nothing leaves the tab on the link and the note in the queue, dismissed by ×;
  the stand-in's id, the tab on the link with the Reader over it, the on-page button and the queue
  there at once, no note, the link out of the queue. `tests/link-queue.test.mjs` as before.
- `npm test`: 211 pass, 3 skipped. `npm run test:browser`: 49 suites pass.
- Docs: `README.md` (A queue of links), `TODO.md`, `clipper-reader-request.md`.

## 4.95.0 — 2026-11-21 (claude/confident-clarke-i0r3ji)

**The queue keeps its links and steps through them: ‹ prev, "3 / 10", next ▸** (the owner: "I want the
keep and step yes", after bookmark-rememory-ext's RSS reading queue was looked at, which keeps its items
and moves through them with previous, a position and next).

- **`src/lib/linkQueue.ts`**: `QUEUE_AT_KEY` (`linkQueueAt`, a new setting in `uiState.ts`): the link
  the queue is at, by its address ('' none yet), so links added or dropped elsewhere don't move it.
  `queuePosition`, `stepTo(queue, at, step)` (`next`: the one after, the first while at none;
  `previous`; or a queued link's address; null at the end, the start, or for an address not queued)
  and `atAfterDropping` (dropping the link it is at leaves it at the one before). `takeNext` removed:
  nothing takes a link out of the queue but × and clear.
- **`src/background.ts`**: `changeQueue` reads and writes the queue and where it is at together, in
  turn; `stepQueued(step)` (was `takeQueued`) moves `linkQueueAt` and leaves the links;
  `goToQueued(tabId, step)` and `readQueued(tab, step)` step, then open. `queue-next` takes
  `step: 'previous'` beside a link's address (default next). The toolbar menu's **Queue: go to the
  next link** steps on, as before.
- **`src/components/LinkQueue.tsx`**: **‹ prev** (off at the first), the position ("3 / 10", and the
  link's title while folded), **next ▸** (off at the last); the link it is at marked (an ink bar,
  `aria-current`) and those before it dimmed; × and clear keep where it is at right.
- Tests: `tests/link-queue.test.mjs` (steps from none, the middle, the ends, to an address, from a link
  gone; dropping the link it is at). `tests/browser-link-queue.mjs`: next keeps the links, "1 / 3", no
  previous, the link marked; a clicked link and **reader** make it the one the queue is at; at the last
  no next, the worker's previous, **‹ prev** on the page, "2 / 3" in the extension's window too; opened
  in a new tab, the queue stays where it was (fails on 4.94.0: "1 / 3" never shown).

## 4.94.0 — 2026-11-21

**The Reader's tab is named in the extension's window, with the queue and a way back to the page; ⋯ →
Queue; × on the queue; the page-top arrow left of the button, smaller** (the owner: "the queue and the
extension UI doesnt show on the reader page anymore ... I want it to show right up so I can save the
slides"; "It says 'This tab shows no web page'"; "should be a menu (... menu) option to open the queue on
the main panel, also an x button on the queue panel"; "move the arrow to go to top of page to the left of
the app icon in the bottom right and make it smaller, still clickable").

- **Why nothing showed.** 4.93.0's **reader** opens the clipper's `reader.html?url=`, a page of that
  extension: Chrome runs no extension in another's page, whatever its permissions, so no button,
  queue or Save slides can be there, and the window can't read that tab's address ("no web page").
  Before 4.93.0 the Reader was the one switched on inside the web page, where the extension runs.
- **`src/background.ts`**: `readerTabs` (`sessionStore` key `readerTabs`): the tab **reader** opened
  and the link it shows (`setReaderTab`), forgotten when the tab closes or reaches an address the
  extension can read. From the window only (`fromExtensionPage(sender, 'panel.html')`): `reader-tab`
  (which link a tab is the Reader of) and `reader-page` (the tab sent to the page itself). `queue-next`
  takes the window's `tabId` too (from the window only; a page's sender is its own tab, as before);
  `reader: true` gets that tab with `chrome.tabs.get`.
- **`src/panel/panel.tsx`**: `useReaderOf(tab, loads)`; on such a tab the notice names the Reader and
  the page and offers **open the page**; on any tab with no web page of ours the queue is shown under
  the notice (not while it is a flyout).
- **`src/components/LinkQueue.tsx`**: `embedded` (in a flyout or the window: always open, no frame;
  the window's tab from `WindowTabContext`, named to the worker), `page` (what **+ this page** adds
  there); **×** on the page's queue (the setting `queueHidden`: gone until **queue** opens it or a link
  is added); the toggle's title is "Fold the queue to its count". Fix: two hooks came after an early
  return (4.93.0), so their order changed when the queue went from empty to not.
- **⋯ → Queue** (`PanelShell.tsx`, the setting `queueInPanel`): the queue as a `Flyout` beside the
  panel, in the page and the window, its × closing it.
- **The page-top arrow** (`TriggerButton.tsx`): left of the button on its row, drawn at 2px a pixel
  (`ARROW_PIXEL`, was 4: 16×14), its padding (`.trigger--top`, 6px 8px) keeping a target of 32×26.
- Looked at for this: bookmark-rememory-ext's RSS reading queue (`react/src/content/ContentOverlay.jsx`):
  the queue a view of its main panel (taken: ⋯ → Queue), a close ×, and a position with previous/next
  (not taken: here a link opened leaves the queue).
- Tests: `tests/browser-link-queue.mjs`: on the Reader's tab the window names it, shows the queue and
  puts the page back, the button there at once (fails on 4.93.1: no such notice); × closes the page's
  queue, a link added brings it back; ⋯ → Queue opens the flyout with the links, its × closes it.
  `tests/browser-page-top.mjs`: the arrow left of the button on its row, drawn at most 16×14, a
  target at least 24×24.
## 4.93.1 — 2026-11-21

**A queued link's title is the link; the "link" button beside it is gone** (the owner: "dont need a
'link button - the title is the link").

- `src/components/LinkQueue.tsx`: the title is an `<a href>` (`rel="noreferrer noopener"`). A plain
  click goes to it through the worker as before, and it leaves the queue; a middle click, a click
  with Ctrl, Shift, Alt or ⌘, or the browser's menu on it (new tab, copy) is the browser's own, and
  the link stays in the queue. **link** (4.93.0) removed; the list is 380px wide (was 420).
- Tests: `tests/browser-link-queue.mjs`: the title is an `A` with the link's `href`, no "link" beside
  it; middle-clicked it opens in a new tab and still waits. `npm test`: 211 pass, 3 skipped.
  `npm run test:browser`: 49 suites pass.
- Docs: `README.md` (A queue of links).

## 4.93.0 — 2026-11-21

**Each queued link has the link itself and "reader": opened in Obsidian Web Clipper's Reader** (the
owner: "each queue list item I guess needs a direct link and then a button to open it in obsidian web
clipper Reader - reader specifically - the book icon in the extension").

- **How another extension's Reader is reached.** The clipper answers no other extension's messages
  (no `onMessageExternal`, no `externally_connectable`), so its Reader can't be switched on in a page
  from here. But it has the Reader as a page of its own, `reader.html?url=<address>` (its
  `background.ts` `openReaderPage`), which loads the address and shows it as the Reader does.
- **`src/lib/linkQueue.ts`**: `readerUrl(extensionId, url)` (null for what is no id: 32 letters a to
  p), `READER_ID_DEFAULT` (the Chrome Web Store's clipper, `cnjifjpddelmedmihgijeibhnjfabmlf`, from
  memory: not checked against the store here). The setting `readerExtensionId` (`uiState.ts`): a
  build loaded unpacked (the owner's fork) has its own id, on chrome://extensions.
- **`src/background.ts`, `readQueued(tab, url?)`** (`{ channel: 'queue-next', reader: true }`,
  answered with `{ error }`): asks first whether the clipper is there, by fetching its `reader.css`
  (which its manifest lets any extension read); then takes the link out of the queue and opens the
  Reader's page **in a new tab where the tab was, and closes the old one**. Not `chrome.tabs.update`:
  the browser lets no extension send a tab to another extension's page that is not web accessible
  (tried in Chromium: the tab lands on an error page), while `chrome.tabs.create` opens it. So the
  tab's Back does not lead to the page before. No clipper at that id: said under the list, the link
  still waiting and the tab as it was. `goToQueued` is as before (`takeQueued` shared).
- **`src/components/LinkQueue.tsx`**: per row, **reader** (off while the id set is none) and
  **link**, a plain `<a>` (`rel="noreferrer noopener"`): clicked, opened in a new tab or copied as
  any link, and it stays in the queue. **reader id** in the queue's last row shows the id's field.
  The list is 420px wide (was 340).
- **On the Reader's page the queue is not shown** (no extension runs in another's page): the
  toolbar button's right-click **Queue: go to the next link** leads on from there, to the link
  itself, not its Reader. `TODO.md` §8.
- Not tried with the real clipper: `tests/fixtures/reader-extension/` (new) stands in for it, an
  extension with a `reader.html` that is not web accessible and a `reader.css` that is, its id fixed
  by its key.
- Tests: `tests/link-queue.test.mjs` (`readerUrl`). `tests/browser-link-queue.mjs`, both extensions
  loaded: the link's `href` and `rel`; the default id; what is no id turns **reader** off; an id no
  extension has is said, the link waiting; the stand-in's id: the Reader's page given the link, in
  a new tab, the old one closed, no tab more than before, the link out of the queue.
- Docs: `README.md` (A queue of links; Layout), `TODO.md`.
- `npm test`: 211 pass, 3 skipped. `npm run test:browser`: 49 suites pass.
- Picture: `evaluations/link-queue-4.93-reader.png` (project files).

## 4.92.0 — 2026-11-21

**`claude/project-thread-1rsx4f` merged into `main`**: the on-page button put back on a page a reader
view empties and the arrow to the page's top (its 4.90.0), and the queue of links (its 4.91.0), beside
`main`'s 4.89.1 (a printed slide over as many pages as it needs), which the branch lacked.

- Conflicts: `CHANGELOG.md` (every entry kept), `TODO.md` (Where things stand: both), the version in
  `package.json`, `manifest.json`, `package-lock.json`. No code conflicted; no fix was needed.
- `npm test`: 210 pass, 3 skipped. `npm run test:browser`: 49 suites pass, all run on the merged tree.

## 4.91.0 — 2026-11-21

**A queue of links: open one after another in the tab you are in, instead of a tab each** (the owner:
"a way to queue links, have an overlay on the page with the queue, a next button etc to go to the next
url in the web clipper ... can manually add a video url by pasting or right clicking a linked element
in the right click context menu", then "it may save me opening a bunch of tabs at once, if I can queue
them, have them in view without opening in a new tab ... show with a thumbnail maybe, site provided or
an image tied to the element used to add to queue").

- **`src/lib/linkQueue.ts`** (new). `QueuedLink { url, title?, thumbnail? }`; the queue is one list for
  every tab, the setting `linkQueue` (`uiState.ts`, in `chrome.storage.local`; `queueOpen`: its list
  shown). `linksIn(text)`: the http(s) links of a pasted text; `queuedWith`: added at the end, each
  address once, 200 at most (`QUEUE_MOST`); `takeNext(queue, url?)`: the first, or the one asked for
  if it waits; `linkLabel`, `linkPicture` (the picture found, else a YouTube video's own by its
  address); `linkOnPage(url)`: what the page shows of a link it holds, the longest text of its links
  to that address and the picture in the link, else the one picture of the card around it (up to 6
  levels, `thumbnailLink.ts` `thumbnailsIn`; several pictures: a grid, none taken); `thisPage()`:
  the page's title and og:image.
- **`src/components/LinkQueue.tsx`** (new). `LinkQueue`, left of the on-page button (`App.tsx`,
  `GalleryApp.tsx`, the button's `aside`): **queue n** and **next ▸** while links wait; opened, each
  link with its picture (64×36, requested without a Referer) and title or address (click: go to it,
  out of its turn; ×: drop it), a field (paste adds every link in the text; typed, Enter adds; its
  keys are kept from the page's shortcuts), **+ this page**, **clear**. `LinkQueueToggle`: **queue**
  among the hovered button's actions (`PageActions.tsx` `PageActionDial`), to open it while empty.
  `useQueueLinkDetails`: answers the worker's `queue-link` with `linkOnPage`.
- **`src/background.ts`**: the browser's right-click menu on a link, on any page, **Add link to the
  queue** (`contexts: ['link']`; the browser's own menu, nothing is put into a page of a site that is
  off). `queueMenuLink` asks the tab for the link's title and picture where the extension is on,
  else takes the picture right-clicked on (`info.srcUrl`). `goToQueued(tabId, url?)` takes the link
  out of the queue, then sends the tab there (`chrome.tabs.update`): for the page's **next** and
  list (`{ channel: 'queue-next' }`, only the sender's own tab, only to a link that waits) and for
  the toolbar button's right-click **Queue: go to the next link**, which works where the extension
  is off and its queue is not on the page. Changes to the queue from the worker go one after
  another (`changeQueue`). Menus are made at install or update, as the others are.
- **What the panel has, the queue has** (the owner: "queue overlay should have all the same UI QOL
  features as the main capture panel - no background mode, transparency on unfocus, hold ctrl to click
  through, and share the same UI themes and fonts"). It is drawn in the panel's host under the same
  `ThemeRoot`, so the theme, the face, **No background** (`[data-clear]`) and Ctrl held
  (`seeThroughWhileHeld`) hold for it as they are; **Transparent when idle** (`panelTransparent`) is
  its own: faded to 0.4 while the pointer is elsewhere and nothing is typed in its field. All set
  from the panel's ⋯ menu, as before: the queue has no menu of its own.
- **A link gone to leaves the queue**; back is the browser's own. bookmark-rememory-ext's reading
  queue (its RSS panel, `react/src/content/ContentOverlay.jsx`, read for this) keeps its items and
  a place among them, with previous and next: not taken, since here the queue is what is still to
  open. Taken from it: **clear**, and the queue's count always in view.
- **Not done**: the queue in the extension's window and in the in-page panel (it shows with the
  on-page button only, so not while the panel is open in the page); drag to reorder; a picture
  for a pasted link that is not YouTube's (nothing is fetched to find one); telling Obsidian's
  reader to open on the page arrived at (another extension's: its own shortcut does). `TODO.md` §8.
- Tests: `tests/link-queue.test.mjs` (new: links in a text, added once, next and asked-for, label and
  picture). `tests/browser-link-queue.mjs` (new, in `test:browser`): opened from the hovered button;
  typed, pasted among other words, added by the worker; the page's `keydown` listener hears nothing
  from the field; × and next and a clicked link, the queue following to the page arrived at, a site
  that is off reached and left through the worker; a right-clicked link of a card with its title and
  picture, a plain link, **+ this page** with og:image; the pictures without a Referer; on a site
  that is off, the picture clicked on; the theme's surface and the chosen face taken; faded when idle
  and whole when hovered; no surface and words on the ink with No background; Ctrl held, a click on
  **next** reaching the page and going nowhere; clear; closed and empty, nothing on the page.
  `tests/library.test.mjs`: the worker's menus now count the two new ones.
- `npm test`: 210 pass, 3 skipped. `npm run test:browser`: 49 suites pass, run before the queue's
  fade was added (`LinkQueue.tsx` only); `browser-link-queue.mjs` run again after it.
- Docs: `README.md` (A queue of links; Layout), `TODO.md`.
- Picture: `evaluations/link-queue-4.91.png` (project files).

## 4.90.0 — 2026-11-21

**The on-page button stays on a page a reader view is made of, and an arrow beside it leads to the
page's top** (the owner: "switching between them I often have to turn the ext off and on again when
going to a new web clipper page even if another one is open simultaneously - it says its open for that
site, but it doesnt show until I toggle it", and "with pages where save page, save chat, save article
are applicable, I need an up arrow to take me quick to the top of the page").

- **Why the button was gone.** Not the one tab per site of 4.87.0, which was looked at first (a tab
  shown or focused mounts, `siteTab.ts`). Obsidian Web Clipper's reader, read in the owner's fork
  (`src/utils/reader.ts`, `Reader.apply`): turned on in a page, it removes every child of `<body>`
  but its own container (`doc.body.textContent = ''`) and builds its view there. The extension's
  host element went with the rest, its panel still mounted in it and the tab still "in use", so
  nothing put it back until the site was turned off and on (which mounts anew). Any page that
  empties or replaces its body did the same.
- **`packages/browser-guard/src/pageHost.ts`, `keepInPage(container, signal)`** (new; called in
  `src/mountPanel.tsx` `mount`, stopped with the panel's other listeners): a `MutationObserver` on
  the children of `<html>` and `<body>` only (not the subtree: a busy page costs nothing) appends
  the host to the body again when it is no longer in the page, with its shadow root and everything
  mounted in it as they were. At most once per 200 ms (`PUT_BACK_MS`), so a page that takes it out
  every time can't spin; said in the guard log (`host:put-back`). A body replaced whole is watched
  anew. Taken down by the extension itself (resting, turned off), nothing is put back.
- **`seeThroughWhileHeld`** turned its style off with `style.disabled`, which a style element loses
  when it is taken out of the page and put back: the host came back see-through, taking no click.
  Now by the element's `media` (`not all`), which stays.
- **The arrow.** `src/lib/pageTop.ts` (new), `usePageTop()`: the way to the top while the page is
  scrolled more than 600px down (`FAR_PX`), else null. What scrolls is the page or, where the page
  stays still, the part last scrolled that is at least half the screen each way (a chat's messages,
  a reader's column; a small list or a code block is not): `scroll` caught on `document` in the
  capture phase, read once a frame. `src/components/TriggerButton.tsx` draws it above the on-page
  button in the same pixels and colors (`ARROW`, `.trigger--top` in `mountPanel.tsx`); a click
  scrolls there at once (`behavior: 'instant'`). On every page the button is on, as Save page
  applies to all. Not shown while the panel is open in the page (the button isn't either), nor in
  the extension's window.
- **From the reader's code, what else was weighed and left**: it keeps its own container through
  the wipe by naming it; the extension's host has a new name on each page on purpose
  (browser-guard 2.5), so being put back is the way. Its extraction (Defuddle), outline and
  highlighter are its own to keep: Save article already reads the reader's page as it stands
  (`transcript.ts`, 4.83.0). The reader's other form, a page of its own extension
  (`reader.html?url=`), is no site's page: no extension can run there.
- Tests: `tests/browser-page-top.mjs` (new, in `test:browser`): the arrow after a long scroll, not
  after a short one, leading to the top and gone there; the body emptied as the reader does, the
  button back in the body and working, the arrow too, the panel opening; a body replaced; turned
  off, nothing put back; a page scrolling a part of itself (the column counts, a 200×300 list does
  not). Fails on 4.89.0 (no arrow), and with `style.disabled` at the click after the wipe (seen:
  "<p> intercepts pointer events"). `packages/browser-guard/test/dom.browser.mjs`: a host put back
  after `<body>` is emptied and after it is replaced, its button taking the click; stopped, it
  stays out. Fails without `keepInPage` (stashed, run: the host never returns).
- Not tried with the real Obsidian Web Clipper installed beside it: the test page does what
  `Reader.apply` does to the body.
- Docs: `README.md` (The look; Saving the page; Layout), `TODO.md`,
  `packages/browser-guard/README.md`, `RULES.md` (2.8).
- Picture: `evaluations/link-queue-4.91.png` (project files; the arrow above the button, beside 4.91.0's queue).
## 4.89.1 — 2026-11-21

**A printed slide with more paragraphs than fit its page goes on over the next pages** (the owner: "fix
the cutoff"). 4.89.0 put the paragraphs said over one picture together beside it; printed, a slide was
given the page's height (`height: 100vh`), so what did not fit was cut off.

- `src/lib/slides.ts`, `slidesDocument`'s print styles: a slide is as tall as its words (`display:
  flow-root`, no fixed height) and still starts a page (`break-after: page`). The picture floats at
  the left (58%), the words beside it and then across the whole page under it, so the pages it goes
  on over are not half empty. A picture and a paragraph are never split between pages, and a chapter's
  heading stays with the paragraph after it. On screen nothing changed (a slide was already as tall as
  its words there).
- Checked by looking: a slide of 41 paragraphs printed to A4 landscape in Chromium, five pages, every
  paragraph whole. Not printed from Safari or Firefox.
- Tests: `tests/browser-transcript.mjs`: with print styles, every slide holds its last paragraph (on
  4.89.1's code before the fix: 1532 px past its end), and the printed PDF has the long slide on pages
  of its own.
- Docs: `README.md` (Save slides), `TODO.md`.

## 4.89.0 — 2026-11-21

**Save slides writes a picture that stays up once, the paragraphs said over it together under it** (the
owner: "cut repeated frames out, but bundle the paragraphs that would be separate together under/next
to the same repeat frames - different if the pics go 'same, same, same, different, different again,
same', then eg for the last same you would put whatever matches the timestamp next to the last 'same'").

- `src/lib/slides.ts`, `captureFrames`: each frame is also drawn small in greys (`lookOf`: 64×36) and
  compared with the last picture written (`sameLook`: the same when at most 1% of the cells differ by
  more than 32 of 255; `LOOK_*`, `CELL_DIFFERS`, `CELLS_MAY_DIFFER`). A slide whose frame looks the
  same is marked `Slide.repeat` and has no picture. Compared with the first of its run, so a slow
  change does not slip through a little at a time. **Only slides one after another share a picture**:
  red, red, red, green, red gives three pictures, the last red its own at its own time. A slide
  without a time, or whose frame could not be read, ends the run.
- Strict on purpose: a line added to a slide, or a speaker moving in a corner of it, is more than 1%
  of the cells and is written as a new picture. A lecture filmed of a person is as it was (every frame
  differs); one of slides is what gets shorter. The two numbers are guesses, not tuned on a real
  lecture.
- Written (`grouped`): **.html**, one slide per picture, its paragraphs one under another beside it,
  each with its time, the chapter's heading where it changes; **.md**, the picture, then its
  paragraphs, the rule (`---`) between pictures. `Slides.repeats` counts them; the status says
  "Slides saved: 7, 4 with the video's picture, 3 more under the picture before".
- Left: a slide with many paragraphs is taller than a screen, and printed (a slide a landscape page)
  what does not fit the page is cut off (`TODO.md`).
- Tests: `tests/browser-transcript.mjs`: `sameLook` at its edges (noise, 23 and 24 of 2304 cells,
  another size), and a transcript over the stand-in player that stays on red for three paragraphs
  (the chapter changing under it), goes to green, comes back to red and ends on blue twice: seven
  slides, four pictures, both files checked whole. Fails on 4.88.0 (`sameLook` is not there).
  The cs-learning hub reads the Markdown as before (nothing in its form changed).
- Docs: `README.md` (Save slides), `TODO.md`.

## 4.88.0 — 2026-11-20

**Save slides writes smaller pictures** (the owner: "Can ig rb ext reduce the res, size or memory of
the screenshot images", after lectures saved as Markdown, 4 to 15 MB each, froze the cs-learning hub's
reader on the iPhone; the hub now reads those too: its `REVIEW.md` 151).

- `src/lib/slides.ts`: a frame is at most **960px wide** (`FRAME_WIDTH`, was 1280; `frameSize`, its
  shape kept, a smaller video's as it is) and written as **WebP at 0.7** (`FRAME_QUALITY`,
  `framePicture`; was JPEG at 0.85), or as JPEG at 0.7 where the browser writes no WebP (WebKit's
  `toDataURL` gives a PNG then, which is told by its prefix). Both files, .html and .md.
- Measured in Chromium on two 1280×720 stand-ins, base64 per frame: a slide of code 198 KB → 63 KB
  (JPEG at 960: 95 KB); a camera's picture with noise 145 KB → 12 KB (JPEG: 33 KB). So a file is a
  third or less of what it was, and a frame drawn takes 2.1 MB of memory where it took 3.7.
  Not measured on a real lecture's frames; whether small print on a slide still reads at 960 is the
  owner's to say (`FRAME_WIDTH` is the one number to change).
- Files saved before stay as they are: save the video again for a smaller one.
- Not done: leaving out a frame that looks the same as the one before (a slide that stays up for
  several paragraphs), which would cut a slides lecture much further (`TODO.md`).
- Tests: `tests/browser-transcript.mjs` (the pictures are WebP; `frameSize` for 1920×1080, 1280×720,
  320×180 and an upright 1080×1920), `tests/browser-features.mjs` (WebP in both files). Both fail on
  4.87.0.
- Docs: `README.md` (Save slides), `TODO.md`.

## 4.87.0 — 2026-11-20

**`claude/project-thread-djmd6c` merged into `main`**: one tab of a site holds the extension at a
time (its 4.85.0, below, under its branch's name), beside `main`'s 4.85.0 and 4.86.0 (Save slides
as Markdown, with the video's details), which the branch lacked.

- Conflicts: `CHANGELOG.md` (both 4.85.0 entries kept), `TODO.md` (Where things stand: both),
  the version in `package.json`, `manifest.json`, `package-lock.json`. No code conflicted; no fix
  was needed.
- `npm test`: 206 pass, 3 skipped. `npm run test:browser`: 47 suites pass, all run on the
  merged tree.

## 4.86.0 — 2026-11-20

**Save slides starts with the video's details and description; the description's chapter times
link to the video** (the owner: "Can it get the video description and timestamps at the top
before the full transcript starts and put it at the top of the export with the title?", then
"video date also").

- **Slides, HTML and Markdown**: the title, then the channel, date and source (the reader's own,
  `readerDetails`), then the video's description, then the slides. The description is the
  article Save article reads, without its transcript: `captureArticle(doc, url, omitTranscripts)`
  passes the flag to `cleanHtml` → `reflowTranscripts(root, url, omit)`, which removes the
  transcripts instead of regrouping them. `Slides.article` is that whole `Article` now;
  `slidesDocument` puts its cleaned HTML in the `<header>` (`.description`), `slidesMarkdown`
  starts with `articleMarkdown(article)` and a rule. The date is as Save article writes it (the
  reader's locale: "8/11/2026" in en-US).
- **Times written in the article link to the video** (`linkTimes` in `src/lib/transcript.ts`,
  run by `reflowTranscripts` where the article holds a transcript and the video is known): each
  "0:47", "12:14" or "1:02:03" in its text, outside the transcript and existing links
  (`WRITTEN_TIME`; not inside a longer number such as "12:345"), becomes a link to that second.
  So Save article (.html, .md, copy) links the description's chapter list too. Pages without a
  transcript are untouched.
- Tests: `tests/browser-transcript.mjs`: the slides' page has a date and a chapter list ("00:00
  Warm", "00:01 Cool", a stray "2:30pm" linked, "12:345" not); the Markdown is checked whole, the
  HTML header's details, its three links, and no transcript in it. `tests/browser-features.mjs`:
  the slides' Markdown starts with the description. On 4.85.0 the description is missing.
- Sample: `exports/youtube-transcript-4.86.0.md` in the project's files (the owner's pasted page,
  Save article (.md)).
- Docs: `README.md` (Save article, Save slides), `TODO.md`.

## 4.85.0 — 2026-11-20

**Save slides as Markdown too** (the owner: "Can there be a md option also, want it to be able to
render in the hub"). `Save slides (.md)` ("slides md") beside `Save slides (.html)` in the Article
row, on a page with a video's transcript.

- `src/lib/slides.ts`: `slidesMarkdown(deck)`. Markdown has no side by side, so a slide is its
  picture (`![The video at 0:18][frame-3]`), then its time (the link, or bold without a video) and
  words; `---` between slides; the chapter as a `##` heading where it changes; the title and
  details first, as Save article's Markdown has them. The pictures are `data:` JPEGs named by
  reference and defined at the file's end (`[frame-3]: data:…`), the way Save chat keeps its
  pictures, so the text stays readable. The page's words go through `escapeText`.
- `captureSlides` now returns the slides themselves (`Slides`: `article`, `slides`, `video`,
  `pictures`) and the caller writes the file (`slidesDocument(deck)` or `slidesMarkdown(deck)`);
  `PageActionsContext.tsx`: `slidesAction(format)`, saved as `<title>-<date>-slides.md`.
- Tests: `tests/browser-transcript.mjs` (the whole Markdown file of the three-colour page, by
  pattern), `tests/browser-features.mjs` (the row in the extension, its file's start and its
  three pictures). Run again for this change: `npm test` and the browser suites it reaches
  (smoke, features, save-page, chat, page-fit, transcript); the rest passed at 4.84.0.
- **Not opened in the hub**: that its renderer shows a picture named by reference is assumed
  (`TODO.md`).
- Docs: `README.md` (Save slides), `TODO.md`.
## 4.85.0 — 2026-11-20 (claude/project-thread-djmd6c)

**One tab of a site holds the extension at a time: the tab used last** (the owner: "Assessing
memory efficiency - maybe only ever active on one tab of each site its activated on at a time").

- **Measured first** (4.84.0, the heap the extension adds to a tab, `Runtime.getHeapUsage` after a
  collection, against the same page with the site off): 1.2 MB on a small page with an empty
  library; 2.3 MB with 2,000 detected items in the library (every tab holds a copy of the
  detected list); 4.1 to 4.3 MB once auto scan has read a page of 1,000 pictures (the engine's
  maps, the snapshot it published). A hidden tab already took its panel down and held the saved
  list's index only (4.44.0), and scanned nothing (auto waits for the tab to show); the rest
  stayed, in every tab. Taken down whole, the same tab holds 1.0 to 1.4 MB: the script's own code,
  which a page keeps once it has run.
- **`src/lib/siteTab.ts`** (new). `siteTab(show, hide)`: a tab is its site's tab in use when it
  is loaded in front, shown again (`visibilitychange`), when its window takes the focus (`focus`
  on `window`), when the pointer moves or presses on its page while it rests (a window beside the
  focused one), or when the extension's window connects to it while it rests (the port closed, for
  `connectToTab`'s next try to find the agents). It then mounts and tells the worker
  (`{ channel: 'site-tab' }`), which sends the same to the site's other tabs
  (`background.ts`, by `tabsOf(host)`; a site is a hostname, as turning on is): they rest. Only
  the browser's own events (`byUser`) and the extension's own messages count. A tab loaded in the
  background mounts nothing until used. `keepAwake()` / `useKeptAwake(working)`: a tab at work
  rests when the work is done, unless used again first: a page action running
  (`PageActionsContext.tsx`, `busy`: save page, slides, chat, yt-dlp) and Instagram's
  auto-capture (`CaptureAgent.tsx`, `isAutoNav`).
- **`src/mountPanel.tsx`**: `mountPanel(id, app)` mounts (the host element, its listeners, the
  root) while the tab is in use and takes all of it down while it rests; turned off or replaced,
  it also stops `siteTab`. `app` is now a function making the element (`content.tsx`,
  `gallery-content.tsx`): Preact keeps the rendered tree on the element it was given, so one
  element held for the next mount kept the whole tree, engine and all, in memory after unmount
  (found with a heap snapshot: 3.0 MB at rest instead of 1.4).
- **What a resting tab loses**, and gets back as it mounts: the engine's findings and `foundOn`
  (a gallery tab that had scanned reads its page again once, `GalleryAgent.tsx` `scannedBefore`,
  whatever **auto** says, so **this page** lists what it did; Instagram's capture reads the page
  as it starts) and its log (not kept). The detected list is the library's and stays. A browser
  whose tabs can't be listed or sent to (the popup build's) rests none: every tab holds its own,
  as before.
- Tests: `tests/site-tab.test.mjs` (new, the browser stood in for: mounts in front, rests when
  told, mounts anew on focus, show, the pointer; nothing in a background tab until shown; made-up
  events, another extension's message and another port ignored; the window's port closed and the
  tab mounted; at work, rest waits for the work, and is dropped if used again; stopped, no
  listener left). `tests/browser-site-tab.mjs` (new, in `test:browser`): a second tab of the site
  takes it, the first has nothing of the extension in its page and its share of the heap falls
  (1.4 MB at rest, 2.6 MB in use after 1,000 pictures; fails on 4.84.0, where the first tab keeps
  its button); another site's tab is left alone; focus brings the first back with **+** working,
  the pointer the second; turned off, a resting tab stays empty. Pages there have
  `Emulation.setFocusEmulationEnabled` off: Playwright otherwise has every page focused at once
  and tells none.
- Tests that used two tabs of one site at once: `browser-smoke.mjs` (the second tab is now
  another site's, `localhost`, the settings and library shared as before), `browser-clicks.mjs`
  (the Ctrl+clicked link leads to another site: a test's new tab is in front and would take the
  extension), `browser-this-page.mjs` and `browser-features.mjs` (back to a tab with
  `tests/activate.mjs` `use(page)`: brought to front, the pointer moved; this-page's first tab,
  mounted anew with auto off, lists the picture both pages show again: without `scannedBefore` it
  listed two of three).
- `npm test`: 206 pass, 3 skipped. `npm run test:browser`: 47 suites pass.
- Docs: `README.md` (Turning it on, Layout), `extension-window-plan.md` (Risks), `TODO.md`.

## 4.84.0 — 2026-11-20

**Save slides: a video's transcript as slides, each paragraph beside the video's picture at its
time** (the owner, of 4.83.0's paragraphs: "would it be able to … get screencaps of the videos at
these timestamps (the ones in the md) and make sort of slides with notes (the caption/transcript
paragraph at that timestamp) side by side?", then "yes, auto mute vid when running").

- **`src/lib/slides.ts`** (new). `captureSlides(signal, onProgress)`: the page's paragraphs
  (`transcriptParagraphs`, below), then `findVideo`: the largest `<video>` with a picture, in the
  page or in a frame of the page's own site (Obsidian's reader plays `youtube.com/embed/…` inside
  YouTube's page, so its document can be read; another site's frame can't). `captureFrames` sets
  the video `muted` and pauses it, and for each paragraph `frameAt` sets `currentTime`, waits for
  `seeked` (`SEEK_MS`, 10s: the player loads that part first) and for the picture to be drawn
  (`requestVideoFrameCallback`, or `DRAW_MS`, 500ms, in a tab not shown), and copies it through a
  canvas as a JPEG at most `FRAME_WIDTH` (1280px) wide. In a `finally` the video is put back: its
  time, `muted`, and playing if it was. A moment never reached, or a picture that may not be read
  (a tainted canvas), leaves that slide without one; none at all is an error, as are no
  transcript, no video with a picture ("play it for a moment first") and an advert playing
  (`.ad-showing` around the video). The signal ends it between two pictures.
- **The file** (`slidesDocument`): the title and details as Save article has them
  (`captureArticle`), then a `<section class="slide">` per paragraph: `<figure><img>` and the
  notes (the chapter as `<h2>`, the time as the same link Save article writes, the words),
  side by side, a screen high, stacked under 800px, one landscape page each in print. It carries
  `SAVED_PAGE_POLICY` (browser-guard): no script, pictures as `data:` only.
- **The action**: `Save slides (.html)` ("slides") in the Article row of the html menu, only where
  the page holds a transcript (`pageFit`: `GroupFit.transcript`, the note "n words, with a video's
  transcript"); `PageActionsContext.tsx` (`slidesAction`), saved as `<title>-<date>-slides.html`.
  **stop & save** ends it (its title now "Stop and save what there is so far").
- `src/lib/transcript.ts`: `transcriptParagraphs(root)` (each paragraph with its chapter, the last
  heading below `h2`, its seconds and words), `transcriptVideo`, `videoAt`; `clock` exported.
  Fixed on the way: a line written `<strong>0:13</strong> words`, without the reader's dot, kept
  a space before its words (`readSegment`).
- Tests: `tests/colourPlayer.mjs` (new): a player's page whose video is red, green, then blue, a
  second each, recorded in the page and played through a MediaSource, as YouTube plays.
  `tests/browser-transcript.mjs`: the library on a reader's page with that player in a frame of
  its own site: each slide's picture is the colour of its time, the video was silent and paused
  at each move and is back at 1s, unmuted, at its volume; the file asks for nothing; the errors
  for no video and no transcript. `tests/browser-features.mjs`: in the extension, the row is
  absent on an article and present on `/talk`, and its file holds three pictures.
- **Never run on live YouTube**: what its player does when moved while paused is assumed
  (`TODO.md` lists what to look at).
- Docs: `README.md` (Save slides, Layout), `TODO.md`.

## 4.83.0 — 2026-11-20

**Save article regroups a video's transcript into paragraphs, each linked to its time in the
video** (the owner: "Obsidian clipper page for videos/youtube videos, they give transcriptions
but I want to re-form them when scraping the page - its line by line with timestamp next to it but
I'd like it to render in paragraphs with metadata/links to timestamps either after or on the
text"). Made from the page the owner pasted: Obsidian Web Clipper's reader open on a YouTube
video, 42 lines under 12 chapter headings, which come out as 23 paragraphs. Applies to Save
article (.html), (.md) and Copy article; Save page and Save styled article keep the page as it is.

- **`src/lib/transcript.ts`** (new). `reflowTranscripts(root, pageUrl)` runs in `article.ts`'s
  `cleanHtml`, on the inert copy, before the classes and `data-` attributes it reads are
  stripped. A transcript is a `.transcript` holding `.transcript-segment` lines. A line's time is
  its `[data-timestamp]` (seconds, the reader's) or else the words of its `<strong>` ("0:13",
  "1:02:03": a clipped note's `<strong>0:13</strong> · words`); its words are its
  `.transcript-segment-text`, inside the line (the reader builds a `<div>` in a `<p>`) or after it
  (the same page read by the HTML parser, which can't keep that), or else what follows the time.
  `paragraphs` starts a new one at a heading (kept, in place), at another `speaker-N` class, and
  once the open one has `PARAGRAPH_WORDS` (100); a line with no words adds nothing. Each
  paragraph is `<p><a href="https://www.youtube.com/watch?v=ID&t=18s">0:18</a> words</p>`, the
  video being `youTubeId` of the page's address, else of the article's `/embed/` player; with
  neither, or for a time that is none, `<strong>0:18</strong>` or no time. Everything else in the
  transcript (the reader's scrub bar) goes, and the reader's `.player-toggles` ("Pin player",
  "Auto-scroll"), which were coming out as a line of the article.
- **The reader's title, channel and date** (`readerDetails`, used first in `captureArticle`):
  `.obsidian-reader-content`'s `h1`, `.metadata-author` and the `.metadata-details` span that is
  a date. YouTube changes videos without loading a page, leaving `og:title` and the JSON-LD of
  the first one.
- **save article lights** on such a page (`articleFit`: a transcript in the body counts as the
  page saying it is an article), ahead of yt-dlp for a video's page.
- Tests: `tests/browser-transcript.mjs` (new, in `npm run test:browser`; the library bundled into
  made-up pages, no build): the reader's shape with a stale `<head>`, chapters, two speakers, an
  hour mark and an empty line, as the reader has it and as the parser reads it; a clipped note
  with a player; one with no video. Fails on 4.82.0 at its first check (the title from
  `og:title`).
- Not read: YouTube's own transcript panel, and a transcript of a video that isn't YouTube's
  (`TODO.md`).
- Docs: `README.md` (Save article, Layout), `TODO.md`.

## 4.82.0 — 2026-11-20

**Save chat keeps each message's time on ChatGPT-shaped pages and on Google's AI Mode** (the
owner: "the ext should be able to get the timestamps of each message - either clicking on ... on
chatgpt sites", then "it gets timestamps for claude actually, but not chatgpt - and make sure it
does for google"). Before, a ChatGPT-shaped turn gave its time (the `<time>` above it) to the
prompt only, and AI Mode's messages had none. All in `src/lib/chat/extract.ts`.

- **A ChatGPT reply's time, from its "More actions" menu (⋯).** The page says it nowhere else.
  `ChatSite.timeMenu(row)` names the button: the last `button[aria-haspopup="menu"]` of the
  reply's turn (`[data-turn-key]`, or an `article` on the older pages) that is in no message, so
  not a model picker before it nor a menu inside the reply. `capturePane` asks once a message
  (`menuTime`, kept by the message's key, so a turn drawn again keeps it), and only when all of the
  button shows in the scroller (`shows`): a closed Radix menu gives the focus back to its button,
  which would scroll one out of view into it and move the page under the reading. `timeInMenu`
  opens the menu the way Radix's open, a `pointerdown` on the button (a click does nothing
  there), waits for `aria-expanded="true"` and the menu (`aria-controls`, else
  `[role="menu"][aria-labelledby=<button id>]`, drawn at the end of the page), reads it and
  closes it with an `Escape` keydown; no item of it is pressed. The time is a `<time datetime>`'s,
  else the words of the one row that tells an hour (`4:50`): the widest element that does and
  holds no `[role^="menuitem"]`, so not a group of the row and the items after it. Words stay as
  the page says them ("Jun 3, 2025 at 4:51 PM"): no date is parsed, since a browser reads
  "6/3/2025" one way only. After three menus in a row that tell no time or never open, the
  page's menus are left alone for that capture.
  **Not seen: the open menu's own markup** (the owner sent the closed button twice); the reading
  above is made for either shape and confirmed only on a stand-in for it.
- **AI Mode: each turn's day** (`googleDay`), for its prompt and its reply: the page shows it
  beside the prompt ("November 14, 2026" in the owner's saved page), with no hour and under class
  names that change, so it is the last short leaf text there with a year in it, the prompt and
  its buttons aside. A page that says "Today" there gives none.
- **A time is one short line, and no markup** (found on the way): a page's `datetime` went into
  the Markdown file's heading as it was, so one with line breaks or `<…>` in it added lines and
  HTML of the page's choosing to the `.md` (the HTML export escaped it already). `stamp` puts
  every time, an attribute's or a menu's words, on one line of at most 40 characters, and
  `transcriptToMarkdown` escapes the heading (`escapeText`).
- `readVisibleMessages` is `readVisibleRows` (each message with its row, for its menu) and no
  longer exported: nothing else used it.
- Tests (`tests/browser-chat.mjs`): the self-hosted page has menus made like Radix's (open on
  `pointerdown`, drawn 40 ms later at the end of the page, closed by Escape with the focus back
  on the button), a model picker before "More actions" and a menu inside a reply; the times asked
  for are a `<time>`'s, a row's words, an item's ("Sent 4:53 PM") and none, each menu opened once
  and closed, nothing clicked, and the page scrolled only by the reading's own steps (without
  `shows`: 490, 1066… instead of 576, 1152…). A second page whose menus never open: three are
  tried, then none. A hostile `datetime` stays on its heading's line, escaped. AI Mode: a
  different day for each turn. All fail on 4.81.0 (the first: no day on AI Mode's messages).
- Docs: `README.md` (Save chat), `review.md` (4.82.0 section, S8, the chat row), `TODO.md`.

## 4.81.0 — 2026-11-20

**A build for Orion on an iPhone or iPad: `npm run build:orion`** (the owner: "lets fit it so it
will work in orion, I want to try that, how would I install it"). Orion installs Chrome and
Firefox extensions on iOS, from a store or from a file, and has part of their APIs ("preliminary",
"in beta", by its own help pages). Which part isn't known: Kagi's per-API table is drawn by a
script on a host this session couldn't reach, and **nothing here ran in Orion**. So the extension
no longer depends on any API it can do without, and a build for Orion uses the surfaces every
browser has. Chromium's build behaves as before.

- **`scripts/orion.mjs`** (`npm run build:orion`): `dist/` → `dist-orion/` with `orionManifest`,
  and `ig-rb-ext-orion-<version>.zip` and `.xpi` (one file under both names, `zipOf`: deflate, the
  manifest at the root, the same bytes for the same build; both ignored by git). The manifest:
  no `downloads`, `nativeMessaging` or `commands`; **`action.default_popup: "panel.html"`**; the
  background as `service_worker` and `scripts` both (one wrapped script, no `type: module`);
  `browser_specific_settings.gecko.id`. No `content_scripts`: a site that isn't on gets nothing.
- **The popup is the panel** (`actionOpensPopup()`, `packages/browser-guard/src/browsers.ts`: the
  manifest has a popup). A phone has no extension windows, and a click on a button without a popup
  may never reach the worker. `src/panel/panel.tsx`: the tab followed is the active one of the
  window the popup is in (`currentWindow`), without `chrome.windows`; **turn on** as before and,
  in the popup, **turn off** ("On for site. turn off"); a failed turn-on is said ("Failed: …");
  and what the browser lacks is listed under "This browser lacks n of the extension's APIs"
  (`missingApis()`), since a phone shows no console. `panel.html` has a viewport; the popup is
  380 × 600 at most. `PanelShell.tsx`: no "Open in new window" / "Back into the page" there.
- **The worker starts without the APIs it can do without** (`src/background.ts`). Before, the first
  missing one (`chrome.windows.onRemoved`, `chrome.commands`, `chrome.contextMenus`,
  `declarativeNetRequest`'s enums, read while the script loads) threw and the rest of the script,
  every message listener after it, never ran. Now each is asked for with `?.`; the badge calls go
  through `quietly`; `sessionStore` is `storage.session`, else `storage.local`; the cookie rule is
  built inside its promise, so its failure is reported (`reportFailed`) and nothing else stops; a
  clean copy without `declarativeNetRequest` is fetched with the browser's own headers (still no
  cookies). `tabsOf` asks for every tab and picks the site's (no `url` filter to rely on).
- **No window** (`hasPanelWindow`: not the popup build, and `chrome.windows.create` exists):
  `panelHome` is `'page'` and stored so, so the page's button opens the panel in the page;
  `openPanelWindow` refuses, saying why.
- **Scripts put in as pages load** (the popup build): `siteActivation({ persistent: false })`
  (`packages/browser-guard/src/siteActivation.ts`) keeps the list of sites and registers nothing;
  `tabs.onUpdated` (`complete`) puts a turned-on site's scripts into the page (`putInto`:
  `chrome.scripting.executeScript`, else the older `chrome.tabs.executeScript`, which has no page
  world, so X's interceptor is left out there). One way that doesn't depend on
  `registerContentScripts` doing what it says in a browser that can't be tried. Turning a site on
  there leaves the page's own panel closed (`panelOpen`): the popup is the panel.
- `src/lib/panelWindow.ts`: the window's width from `innerWidth` where `chrome.windows` is missing.
- Tests: `tests/orion.test.mjs` (the manifest; the zip read back by its central directory; the
  worker against a stand-in with messages, `storage.local` and `tabs` only: it starts whole, reports
  the two network rules it couldn't install, turns a site on, puts the script into that site's
  loaded pages and no other's, refuses a window. Fails on 4.80.0: "Cannot read properties of
  undefined (reading 'addListener')"). `tests/browser-orion.mjs` (in `npm run test:browser`, on
  `dist-orion-test/`): Chromium loads the build; the popup's page turns a site on, nothing is
  registered, a later page gets the script, the page's menu has no window item, turn off.
- Docs: README "Orion on iOS" (install, what differs, what to report back), `review.md`,
  `TODO.md` §12, `extension-window-plan.md`, browser-guard `README.md` and `RULES.md` 6.9.
- Not done, and not known until it runs on a phone: whether Orion's file install takes the `.zip`
  or the `.xpi`; whether the popup opens, `tabs.query`, `tabs.connect` and `executeScript` work
  there; whether pictures in the popup carry cookies where the rule can't be installed (they would:
  `review.md`). Saving a file relies on the page's own download (`<a download>`) or a new tab.

## 4.80.0 — 2026-11-20

**Save chat reads a claude.ai project's page: its chat, then the thread open beside it as a chat
nested in it; pictures, folds, links, outputs and icons are kept** (the owner, with a saved page:
"same with this", "this is a second chat on the right nested, a sub thread on the right of the
larger thread on the left - need both, signifiers of that hierarchy, one after the other, dont try
to put them side by side", and "get all the images, expandables, collapsed items, text inside the
collapsed items, links, sources, icons, etc"). On that page Save chat saved nothing: its rows have
no `[data-testid="user-message"]`, `.standard-markdown` or `[data-step-key]`, and the page holds
two lists of rows, both numbered from 0.

- **Several chats on one page** (`src/lib/chat/extract.ts`): a `ChatSite` may name `panes()`, its
  chats with the main one first; `rows(within)` now reads one of them. `captureChat` reads the
  main chat, then each nested one (`capturePane`: its own scroller, walk, folds and keys), and the
  transcript gains `threads: [{ title, messages }]` (`ChatThread`; absent when there is none).
  For claude.ai (`claudePanes`): every `[data-testid="epitaxy-virtual-transcript"]`, the one in
  `[data-chat-column="project"]` first, a thread's name its pane's `aria-label`.
- **The hierarchy, said three ways.** In the chat, each thread is marked where it starts
  (`↳ Thread: **name** (Resolved)`, from the row's `project-thread-line`), and the one saved says
  `, saved below`. After the chat comes `## ↳ Thread: name` with "A sub-thread of the chat above."
  and its messages a heading deeper (`###`); in the HTML a `<section class="thread">` set in by a
  rule, its messages inside it under `<h3>`. Never side by side.
- **A project's rows** (`claudeEntry`, on a copy): the prompt (`[data-cds="UserMessage"]`) or the
  reply read whole, with what the page draws as widgets made plain markup: a thread line and a
  `session-chip` as `↳ name (status)`; a checklist (`li` with `[data-home-status-mark]`) as a task
  list, `[x]` when its step is "done", else its status after it; `message-outputs` as **Outputs**
  and a list of links, each with its title, icon and site; file cards and attached pictures as the
  picture and its name. A status said only to screen readers (`.sr-only`: "Resolved", "done") is
  what its icon means, so it is kept as words. Left out: each row's buttons, its time (the heading
  has it) and the day between rows. A session's rows (steps, `.standard-markdown`) read as before.
- **Pictures** (`markdown.ts` `pictureUrl`, `pictureData`, `isPictureData`): a picture the page
  holds is kept in the file as `data:`: one that already is (a raster image in base64, nothing
  else of that scheme), and one the page may read (its own site's, a blob's), drawn on a canvas
  from the loaded `<img>` (or the canvas claude.ai drew it on), at most 2000 px a side, as WebP.
  No request is made (the test counts them). Another site's picture stays a web link, as before.
  The HTML's policy is now `img-src data: http: https:`; an `<img>`'s own `width`/`height` are
  kept, so a 12 px icon stays one. In the Markdown file a kept picture is named where it stood
  (`![name][picture-1]`) and its data goes to the end (`picturesLast`; code blocks untouched).
- **Folds.** claude.ai's `toggles` now open any fold in a message (`[aria-expanded="false"]`
  without `aria-haspopup`, so no menu or dialog), not only a step's row; they are closed again
  after. `<details>` stays a `<details>` in both exports instead of running into the text.
- **Icons and links.** An icon font's glyphs (private-use characters) are left out of text
  (`shownText`); an icon with a name (`role="img"` + `aria-label`, a labelled `<svg>`) is its
  name ("Merged PR #21"). A copied row has no address to resolve links against (`about:blank`),
  so a site's own relative links lost their address: `rowCopy` gives the copy the page's full
  ones (Google's AI Mode too).
- `PageActionsContext.tsx`: the status says "Chat saved: 33 messages, and 5 in its sub-thread".
- Tests: `tests/browser-chat.mjs`, a made-up project page of that shape (chat and thread, both
  from row 0; thread lines, chips, a fold filled only when opened, a checklist, a notice, outputs,
  a file card, an attached picture behind the site's own address): both chats in order, the
  hierarchy in Markdown and HTML, pictures in the file, nothing asked of the network, the fold
  closed again and the dialog button not pressed, none of the page's furniture. Fails on 4.79.0,
  without `panes`, and with the old `toggles`. The ChatGPT-shaped page gained a fold, icons and
  `data:` pictures (a raster one kept, SVG and `text/html` not); Google's a relative link.
  `tests/chat-security.test.mjs`: which `data:` addresses count as a picture.
- Not done: only the thread open beside the chat is saved; the others are marked in the chat but
  not opened. A picture not yet loaded when its row is read stays a link (for claude.ai's own,
  one that needs the sign-in). Run on the owner's saved page itself (not kept in the repo: it is
  their chat): the 24 rows it held and the thread's 5, no furniture; a saved page has no canvas
  pixels and no rows above the fold, so that file's attachment is blank and it starts mid-chat.

## 4.79.0 — 2026-11-20

**Save chat finds a self-hosted chat made like ChatGPT's newer pages** (the owner, with a snippet of
their site's markup: "I own the site, its a custom html ... so it should be able to pull these chat
logs"). The page has no address the extension knows and none of the old `data-message-author-role`
rows: a chat list that keeps only the turns near the viewport in the page
(`[data-virtualized-turn]` > `[data-turn-key]`), a `<time>` above each turn, and a unit per message
(`[data-chatgpt-search-unit-key="…:0:user"]`, `"…:1:assistant"`, its ids in
`data-chatgpt-search-message-ids`) holding the prompt as typed (`.whitespace-pre-wrap`) or the reply
as rendered Markdown (`[data-markdown-text-style="assistant-message"]`). Before, Save chat there
fell to the guess (`guessChatSite`: the largest repeated list, which was a reply's bullets).

- **Known by its markup** (`src/lib/chat/extract.ts`): a `ChatSite` may name `marks`, a selector
  only its chat has. `findChatSite()` (no address given: the page being read) tries the addresses
  first, then the marks; `findChatSite(url)` still goes by the address alone. The `chatgpt` entry
  has `marks: GPT_UNIT` and reads both shapes: its rows are `[data-message-author-role]` and the
  units; the role is the attribute or the end of the unit's key; the text every `.markdown` or
  assistant-message block in the row, else `.whitespace-pre-wrap`, else the row; the turn's time
  goes to its first message (the prompt). `messageKey` takes the first of
  `data-chatgpt-search-message-ids`, so the same prompt typed twice is two messages (keyed by text,
  one was dropped) and a reply read twice while scrolling is one. `captureChat` is unchanged: its
  walk from the top already collects a list that unmounts what is off screen. A page can so make
  itself known as a chat, as it can as an article (`og:type`): that lights the dot and offers
  **save chat**, which still runs only on a click and saves the page's own text through the same
  clean export.
- **The dot and the quick action follow the page, not the address at load**
  (`src/context/PageActionsContext.tsx`): **save chat** is on the dial and above the on-page button
  when `fit.best === 'Chat'` (it was `findChatSite()` once, when the panel mounted: before a
  site drawn by script had its chat in the page), and `pageFit` is checked again 1.5 s after the
  site moves to another address without loading (`useCurrentPage`): a chat opened from the site's
  list lights up. Google's AI Mode opened from a search takes the same path (not tested there).
- Tests: `tests/browser-chat.mjs`, a made-up page of that shape at `chat.example.org`, five turns
  of which two are in the page at a time, read from the middle: all ten messages in order (the
  repeated "continue" twice), times on the prompts, the prompt as typed, the reply's headings and
  nested list, no "ChatGPT said:" or buttons, the scroll position put back; a plain page at an
  unknown address is no chat. Fails on 4.78.0 (`findChatSite()` null) and without the id key (8
  messages). `tests/browser-page-fit.mjs`: that markup at an unknown address is `best: 'Chat'`.
  `tests/browser-features.mjs`: in the extension, a chat drawn 2.5 s after load with
  `history.pushState` gets **save chat** above the button, which saves it (fails with the dial
  decided at mount). Run on the owner's snippet itself (not kept in the repo: it is their chat):
  both messages, the time, the whole reply.

## 4.78.0 — 2026-11-18

**Merge of `claude/project-thread-todbdp` into `main`**: both sides were 4.77.0 (`main`: groups saved
before 4.76.0 export as groups, save as group; the branch: `npm run build` keeps page capture's replay at
its pinned version, and `npm run capture` starts page capture's server). Both entries are kept below, the
branch's heading naming it. The merge needed only `TODO.md`'s "Where things stand" (both lines kept,
renumbered) and these headings; no code conflicted.

## 4.77.0 — 2026-11-18

**Groups saved before 4.76.0 export as groups too** (the owner, asked whether 4.76.0 was
retroactive, chose both: group the old saves by post once, and a way to regroup by hand).

- **Once, on updating** (`model.ts` `migrate`, the library's `version` now 4; `groupedByPost`):
  two or more Instagram items of one post (`canonicalizePageKey` of an `isInstagramPost` address),
  in no group yet, become that post's group, named by the first one's `postUrl`. One item of a
  post, another site's items and a group already kept stay as they are. Nothing told a single save
  from **save all** before 4.76.0, so a slide saved alone from a post of which more were saved
  joins the group. The archive is grouped with the list (`background.ts` `loadOnce`, when the stored
  library is older than 4 and has an archive): a post's items split between the two are one group.
  The backup taken before a new version first writes the library (as since 4.24) holds it as it was.
- **save as group** (`SequenceGroupCard.tsx`): when every item of a group is saved but not all with
  this group (`ungrouped`: saved on its own, or before), the button that said a disabled **all
  saved** says **save as group** and saves them as one; **all saved** only once they are.
- Tests: `tests/library.test.mjs` "a library saved before groups were kept" (`migrate`: grouped,
  once, single and other sites' left alone, exported as one entry) and "the worker groups a post's
  items split between the saved list and its archive" (fails without the `background.ts` change);
  version 4 asserted where 3 was. `tests/browser-instagram-feed.mjs` imports the carousel's three
  without a group, then **save as group** saves them as its post's group (fails on 4.76.0's card).

## 4.77.0 — 2026-11-18 (claude/project-thread-todbdp)

**`npm run build` keeps page capture's replay at its pinned version** (the owner: "once its installed,
make sure any changes to the replay stuff, updates are bundled into the npm run build").

- `mobile/replay/package.json` (new, committed): pins ReplayWeb.page exactly (2.5.4); its installed
  copy (`mobile/replay/node_modules/`) stays out of git (`.gitignore` now ignores that and the lockfile,
  not the folder). `mobile/replay.py` reads `VERSION` from it, so the pin and the check are one.
- `scripts/replay-sync.mjs` (new), first in `npm run build`: an installed copy at another version is
  brought to the pin (`npm install --prefix mobile/replay`); none is installed where there is none; a
  failed install is said and the build goes on. `npm run replay:install` (`--install`) installs it the
  first time and fails when the install does. Checked by hand: a copy pinned at 2.5.3, the pin moved to
  2.5.4, one run brought it there.
- Messages and docs say `npm run replay:install` (`replay.files()`, `browser-mobile.mjs`, `mobile/README.md`
  Replay, `README.md` Development and Layout, TODO §11).
- Test: `tests/mobile-server.test.mjs` "npm run build keeps an installed replay…": not installed, nothing
  done; installed at the pin, left; the pin exact; the build runs the sync.

**`npm run capture` starts page capture's server** (the owner: "do I need to keep running the python3
mobile/server.py ... make it an auto part of the npm run start:network in cs-learning hub, OR make it a npm
command in ig-rb-ext, both"). Both: this is the command, and the hub's `start:network` runs it.

- `scripts/capture.mjs` (new; `package.json` `capture`): finds a Python 3.9+ (`python3`, `python`; `py -3`
  first on Windows; `PYTHON` names another), runs `mobile/server.py` with the arguments after `--`, passes
  Ctrl+C and SIGTERM on to it, and exits with it, so whatever starts it (the cs-learning hub) stops it.
- Docs: `mobile/README.md` Start it, `README.md` page capture and Development, TODO §11.
- Test: `tests/mobile-server.test.mjs` "npm run capture starts the server…": `--help` reaches the server,
  no Python said, the server answers, and SIGTERM to the command stops it (without the forwarding the
  server stays up and the test does not finish).

## 4.76.0 — 2026-11-18

**A group saved as a group exports as one in JSON** (the owner: "any grouping if saved as a group,
if a single item is saved even if its grouped in detection it should be a single item in the json,
but if its saved as a group, export it as a group in the json").

- `model.ts` `LibraryItem.group` (saved items only): the group it was saved with, the post's
  address (a carousel), or the burst's first file. `SequenceGroupCard.tsx` **save all** saves every
  item of the group with it (those saved before too); a card's own save sets none, so an item saved
  alone stays alone though the detected list grouped it.
- `export.ts` `jsonEntries`: a JSON export lists two or more items of one group as one entry where
  the first was, `{ "group": …, "items": [ … ] }`, each member with its own fields (`jsonFields`, as
  before, without `group`); one member exported alone is that item. URL lists and bookmarks are
  unchanged. `fromJson` reads a group back into its items, each with `group` (a web address only;
  its items checked as any), so an import keeps it.
- README "What an item holds" says so.
- Tests: `tests/library.test.mjs` "a JSON export lists what was saved as a group as one entry"
  (fails on 4.75.0's export), and `tests/browser-instagram-feed.mjs` checks that **save all 3**
  saves the carousel's three with its post as `group`. `npm test` and `npm run test:browser` pass.

## 4.75.0 — 2026-11-18

**Instagram: a post's group names its account, and a post's page or modal groups only the post's
own media** (the owner: "if it found the username it should say that 2 from one @username post";
"when you go to a single posts page, it has More posts from @username under the main post. these
detected are all put under \"37 from one post\", they should be separated out"; "clicking through a
carousel should certainly always get all items inside it and group them"; and a profile page with a
carousel open in a modal over the grid, "sort out and compartmentalize/group appropriately").
Both pages were pasted and are the tests' fixtures.

- **The title** (`SequenceGroupCard.tsx`): **3 from one @account post** (reel, story) when the
  post's account is known (the first of its items' `username` that is an account name), else as
  before.
- **Thumbnails of other posts** (`DomScanner.scanOtherPostsThumbnails`, run on every scan of a
  post's page or modal): a picture inside a link to another post (the "More posts from" grid, the
  profile grid behind a modal) is that post's: its addresses (src and srcset) are noted as that
  post's (`MediaCollection.notePages`, now on `IMediaWriter`), so a request or a performance entry
  for it goes there too and what was put under the open post moves, and it is added under that
  post, with the account the link names (`/USER/p/CODE/`). The post's own slides are in no such
  link and stay its group, those clicked to later too.
- **The page's scripts** (`DomScanner.scanScripts`, post pages only): a script holding API data
  (`apiMedia`) names each media's post; another post's media is no longer added under the open
  one (Instagram keeps the page visited before in its data: @meantimephl's carousels, 18 slides
  among them, were listed under an @sfpc.study post). Those pages are noted (`notePages`).
- A post's page is still not tapped for Instagram's answers (`CaptureAgent.tsx` `manyOnPage`,
  `tests/browser-instagram-api.mjs`): the grid's thumbnails and the page's data are enough, and the
  page's `fetch` stays its own unless a saved video waits.
- **One post, two addresses** (`UrlUtils.samePost`): `/p/CODE/` and `/reel/CODE/` are one post
  when a known page is compared (`MediaCollection.addMedia`, `notePages`): an answer names a video
  post's page a reel's, which would otherwise split it.
- **Profile pictures on the newer path** (`t51.82787-19`, the commenters' and likers' avatars) are
  excluded like `t51.2885-19` (`UrlUtils.isExcluded`, any `/t51.N-19/`; the string left
  `EXCLUDED_PATTERNS`).
- Tests: `tests/browser-instagram-post-page.mjs` (fixture `instagram-post-more-posts.html`: the
  post's slides, a third added as a click shows it, are one group "3 from one @meantimephl post";
  the grid's six each under their own post and account) and
  `tests/browser-instagram-profile-modal.mjs` (fixture `instagram-profile-post-modal.html`, the
  page's JSON scripts kept, Instagram's code and the extension's panel taken out: "2 from one
  @sfpc.study post", 23 grid thumbnails each under their own post and account, the last page's
  posts not listed). Both fail on 4.74.0. In `test:browser`. The groups that now name their account
  in `browser-instagram-feed.mjs` ("3 from one @someone_CAR111 post") and
  `browser-carousel-export.mjs` ("3 from one @infographics post") look for the new title.
  `npm test` (191 pass) and `npm run test:browser` (44 suites) pass.

## 4.74.0 — 2026-11-18

**Merge of `claude/project-thread-todbdp` (its 4.73.0: its merge with 4.72.0's page capture Replay, PDF,
picture and sizes) into `main` (4.73.0: the Reels tab merge).** `main` moved while the branch's own
merge was tested, so both sides numbered 4.73.0 (and 4.72.0 twice before): every entry stays below,
the repeated headings naming their branch. No code fixes: only `CHANGELOG.md` and `TODO.md` conflicted.
`npm test` and `npm run test:browser` (42 suites, with `CHROME_EXECUTABLE` and `PAGE_CAPTURE_REPLAY`)
pass on the merged tree.

## 4.73.0 — 2026-11-18

**Merge of `main` (4.72.0 from `claude/project-thread-c1tdmv`: any page's own video first) into the
merge of `claude/project-thread-1uf491` (its 4.72.0: the Reels tab's own account and caption).**
`main` moved while that merge was tested, so both sides numbered 4.72.0: both entries stay below,
the repeated heading naming its branch. No code fixes: `CHANGELOG.md`, `TODO.md` and
`package.json` (`test:browser` runs `browser-page-video.mjs` and `browser-instagram-reels-tab.mjs`)
conflicted, all kept. `npm test` and `npm run test:browser` pass on the merged tree.

## 4.73.0 — 2026-11-18 (claude/project-thread-todbdp)

**Merge of `claude/project-thread-todbdp` (its 4.72.0: page capture's Replay of a kept archive with
its scripts, a PDF and a full-page picture, sizes before saving) into `main` (4.72.0 from
`claude/project-thread-c1tdmv`: any page's own video first).** Both numbered 4.72.0 from 4.71.0: both
entries stay below, the repeated heading naming its branch. No code fixes: only `CHANGELOG.md`, `TODO.md`
and the version files conflicted. `npm test` and `npm run test:browser` (with `CHROME_EXECUTABLE` and
`PAGE_CAPTURE_REPLAY`) pass on the merged tree.

## 4.72.0 — 2026-11-18

**Any page's own video, first** (the owner: "How well can this detect and prioritize a page with
any type of video player, and prioritize the main video being played ... the video who owns the
page title, the main video and not the thumbnails or any peripherals, same on vimeo, and any other
video player page"; "custom dev video players, commonly used video players by more independent
sites"; "even if it has limited functionality with it, will it detect and show/do what it can?").
Before, only YouTube's page video had a card; elsewhere a streaming player (`blob:`) or a frame was
not seen at all, `og:video` and JSON-LD were read only on RedGifs, and nothing was ranked.

- **New `src/lib/pageVideo.ts`** `findPageVideo`: the page's video from, merged in this order,
  what it **declares** (`og:video*`, `twitter:player[:stream]`, a JSON-LD VideoObject at the top,
  in `@graph` or as a page's `video`; not one in an ItemList: `jsonLdVideo`), its **largest player**
  (a video or `video-js` element, or a frame `isPlayerFrame` takes for another site's player: a
  list of known hosts, or an embed-like address shown at a video's proportions), at least
  400×225 (`PLAYER_MIN`; on a phone 80% of the width, `NARROW`), and none when a second player is
  80% as large (`RIVAL_SHARE`: a feed), and a player **set up in a script** (`scriptVideo`: JW Player,
  video.js, Plyr, Flowplayer, Clappr, hls.js, dash.js, Shaka, … ; JSON escapes and relative
  addresses handled). With no file or stream named, the first `.m3u8`/`.mpd` the page loaded.
  The picture: declared, the poster, the share image, the script's. The title: the declared name,
  `og:title`, the page's.
- **`GalleryEngine.ts`** `playerVideo` (from `notePageVideo` and each scan; not on YouTube,
  Instagram, Reddit or X: `OWN_VIDEO_HANDLING`): one item per page, keyed by the first address it
  was found under (file, else picture, else stream, else the page; `pageVideoKeys`), with
  `pageVideoFields` (link to the page, title, `thumbnailUrl`, `directUrls` [file or stream],
  `playerUrl`, `pageVideo`, `isVideo`) spread by `GalleryAgent.tsx` over the item. Its file,
  stream and picture are not listed again (`absorbed`). `watchStreams`: a PerformanceObserver
  (resource entries, buffered) noting the stream playlists the page loads, per page; nothing
  requested.
- **`GalleryAgent.tsx`**: the page's video is looked for at once, and 400 ms after a change that
  could show it (`touchesPlayer`: a player, a frame, a source, an inline script, `og:video`), a
  stream loaded, or `load`; YouTube's title watch is unchanged.
- **The card** (`MediaCard.tsx`): **This page's video · direct file / stream / player only**
  (`videoKind`, `VIDEO_KINDS`, with what each lets it do in the tooltip); **get link** and
  **download video** (size first) as on YouTube; **download** for a file, **download stream** for a
  stream (through yt-dlp, with the page as Referer), none for a player only; **copy** gives the
  player's or the page's address then; **Stream ↗**, **Player ↗**; a 🎞️ when there is no picture;
  the hover plays the file, else shows the picture. `model.ts` `pageVideo`, `playerUrl`
  (imported by `export.ts`).
- **The rest of the page** (`GalleryMediaPreview.tsx`): on a page with its video in the list, every
  thumbnail leading to another page (related videos, other articles; YouTube's side list as before)
  waits behind one row, **n thumbnails of other pages on this page · show**; the page's own
  pictures stay. (On YouTube: **n other videos**, as before, now any linked thumbnail.)
- **yt-dlp falls back to the player**: `askYtDlp` sends `player`; background `yt-dlp-run` runs on the
  page, then, when that gives nothing (or a download doesn't start), on the player with the page
  as `--referer` (both checked by `reachableFrom`).
- `isPageVideo` moved from `youtube.ts` to `pageVideo.ts` and covers both.
- Tests: new `tests/browser-page-video.mjs` (in `test:browser`): the card before any scan for a
  file player (poster, title, buttons), a blob player whose playlist was fetched (not the related
  video its JSON-LD lists), a declared Vimeo frame (player only, no download), a JW Player setup;
  none for a small video or two equal players; after a scan two related thumbnails behind the row,
  the page's own picture shown, the file listed once. New `tests/page-video.test.mjs` (JSON-LD,
  script setups, frames, kinds). `browser-thumbnail-links.mjs`: its list page's 640×360 video is
  now that page's (linked to it) and its thumbnails open from the row; `youtube.test.mjs` imports
  `isPageVideo` from `pageVideo.ts`. Not covered: the yt-dlp fallback to the player (no host here).
  README (Cards; A page's own video; What an item holds; Privacy; Layout), `python/README.md`, TODO.
- The branch merged `main` (4.68.0–4.71.0: the lit page actions, page capture's Every part, Instagram's
  feed details, a post's export) before this went in: conflicts in the version files, this file and
  `TODO.md` only; all entries kept.

## 4.72.0 — 2026-11-18 (claude/project-thread-1uf491)

**Merge of `claude/project-thread-1uf491` (its 4.71.0: the Reels tab, the reel showing its own
account and caption, the next reel's picture kept off it) into `main` (4.71.0 from
`claude/project-thread-gyp5al`: an Instagram post exports as one file in two clicks).** Both sides
numbered 4.71.0: both entries stay below, the repeated heading naming its branch. No code fixes:
`CHANGELOG.md`, `TODO.md` and `package.json` (`test:browser` runs both new suites) conflicted, all
kept. `npm test` and `npm run test:browser` (42 suites) pass on the merged tree.

## 4.72.0 — 2026-11-18 (claude/project-thread-todbdp)

**Page capture: Replay of a kept archive with the page's own scripts, on an origin of its own; a PDF
and a full-page picture beside it; each one's size before it is saved** (the owner chose replay as
"Optional install, like Playwright"; then "show file size of wacz before downloading etc, also can
they be viewed in other format").

- `mobile/replay.py` (new): ReplayWeb.page (Webrecorder, AGPL-3.0) is not in the repository; installed
  beside the server (`npm install --prefix mobile/replay replaywebpage@2.5.4`, `mobile/replay/` in
  `.gitignore`; `PAGE_CAPTURE_REPLAY` names another folder), `files()` takes it only at the checked
  version and only if its service worker's policy for replayed pages is the one it knows, served
  narrowed (`REPLAYED_POLICY` → `NARROWED_POLICY`: no `ws: wss:`). `Tickets`: a random ticket names
  one WACZ for 12 hours (50 kept). `byte_range`: single ranges (ReplayWeb.page reads a WACZ by range).
- `mobile/server.py`: `ReplayHandler` on `--replay-port` (8766; another origin, same name and
  certificate): `/` (the player, `/player.js`), `/replay/` (its frame), `/replay/ui.js`, `/replay/sw.js`,
  `/wacz/<ticket>.wacz` (200, 206, 416, HEAD), its own policy (`replay.POLICY`: everything `'self'`),
  nothing else (no `/api`, no app; POST 405). `/api/replay?path=` gives a ticket for a `.wacz` inside
  Captures (`replay_ticket`). `/api/hello` says `replay` (its port, or 0). A replay port that can't be
  bound is said, not fatal.
- `mobile/archive.py`: the WACZ is now written without zip64 records and its page entry dated as the
  page's own record (`page_date`): ReplayWeb.page found no page in 4.69.0's (bisected against a WACZ
  py-wacz made from the same WARC). The index as py-wacz writes it (`compressed_index`: `index.cdx.gz`
  in blocks and `index.idx`). With Every part the browser also keeps the opened page printed
  (`page.pdf`) and pictured whole (`page.screenshot(full_page=True)`, JPEG), `Recording.views`.
- `mobile/server.py`: `render_page` answers `archive.outputs` (`wacz`, `pdf`, `jpg`: each its `size`,
  and `saved` when kept in Captures as `<title> (<date>).<kind>`); `/api/archive?id=&as=wacz|pdf|jpg`
  (`send_output`, `output_of`).
- `mobile/index.html`: the archive card lists each output with its size (**Save** / **Save a copy**),
  and **Replay, with its scripts**, a link made ready with its ticket before it is tapped
  (`replayLink`); the card is kept with the page in Saved (`item.archive`).
- Tests: `tests/mobile-server.test.mjs` "replay" (a stand-in package: another version not served,
  the policy narrowed, tickets refused for `../`, `.html`, missing and absolute paths, ranges, no
  `/api` or app on the replay origin) and "every part" (the PDF and JPEG kept, sizes as on disk, served
  by `as=`); `tests/browser-mobile.mjs`: the card's three outputs with sizes and places, and with
  ReplayWeb.page installed (`PAGE_CAPTURE_REPLAY`), Replay opened from the card on its own port with
  the fixture site closed: the page's own script ran (its title), its picture came from the archive,
  and nothing was asked of any other address (skipped, said, without the package). Every port the
  tests start is `--replay-port 0`.
- Docs: `mobile/README.md` (Every part: PDF and picture; Replay), `README.md` (section, Layout),
  `review.md`, `packages/browser-guard/RULES.md` 4.3d (new), TODO §11.

## 4.71.0 — 2026-11-18

**An Instagram post exports as one file in two clicks: export ▾, then PDF, long image or zip; the
post's details first, its slides in order** (the owner: "save carousels together, and export
together in one (image/pdf/???) - since some are like infographics etc where they all need to be
saved, be in order, etc, and have caption metadata printed at the top with username, date, etc";
"like maybe 2 clicks, choose format"; "post frame/username/caption/metadata first in the list").

- **Where**: `SequenceGroupCard.tsx`, a post's group (**n from one post**), **export ▾** (a
  `Dropdown`) beside **download all**; its title says what failed (`export ✕`).
- **What** (`src/lib/carouselExport.ts`, new; `exportPost(postUrl, items, format)`, the formats in
  `POST_EXPORTS`, PDF first): `postInfo` takes the account and date the first slide naming them
  has, the longest caption (a feed's is cut short until the post opens) and the most likes (4.70.0
  gives feed items all four). **PDF**: a first page of the details (`headerLines`: @account, the
  date, the post's address as a link annotation, "n slides · n likes", the caption, drawn on a
  canvas so emoji and every script show), then a page per slide at its own size (0.75 pt a pixel),
  each as wide as the first; the account, caption and link are the PDF's Author, Subject and
  Keywords too. **Long image**: the details and the slides stacked 1080 wide in one JPEG (narrower
  past 32,000 pixels tall). **Zip**: `00-caption.txt` (`captionText`), then `01.jpg` … as fetched.
  A video is its poster marked ▶ VIDEO (`NN-video-poster.jpg` in the zip); a slide that wasn't
  fetched is a page saying so, so the numbering holds. Named `account_CODE_date.pdf|jpg|zip`
  (`exportFileName`).
- **Why PDF by default**: one file, a page per slide in order, each JPEG put in untouched
  (`DCTDecode`, no quality lost), opens and prints anywhere, its text properties searchable.
- `src/lib/pdf.ts` (new): `buildPdf` (JPEG pages, links, UTF-16 properties), `jpegInfo`;
  `src/lib/zip.ts` (new): a stored zip with UTF-8 names. No dependency added.
- **Fetching**: the slides through the worker's `fetch-resource` (as Save page does): no cookies,
  no referrer; one at a time, in order.
- **Order** is the order the slides were found, which is the carousel's when it is clicked through
  forwards (Instagram loads slides as they come up); see TODO.
- Tests: `tests/carousel-export.test.mjs` (new): the PDF's pages in order, its cross-reference
  table, the JPEG untouched, UTF-16 properties, the link; a non-JPEG refused; the zip's names,
  order and checksums; `postInfo`, the file name, caption.txt, the header's lines.
  `tests/browser-carousel-export.mjs` (new, in `npm run test:browser`): a feed carousel of three
  JPEGs exports as a PDF (4 pages, the slides' own bytes in order, each page its slide's size, the
  link, account and caption), a long image (1080 wide, taller than the slides) and a zip
  (`00-caption.txt`, `01–03.jpg`, the caption.txt's lines); the worker fetched each slide once, in
  order, with `credentials: 'omit'` and `no-referrer`. README (the Instagram list, Layout).

## 4.71.0 — 2026-11-18 (claude/project-thread-1uf491)

**The Reels tab: the reel showing takes its own account and caption, and the next reel's picture
stays off it** (the owner pasted one reel of instagram.com/reels/, after the home feed's details
in 4.69.0). Three things were wrong there, all seen in the pasted reel's shape:

- The name on a reel links `/USER/reels/`, which `accountOf` (`postDetails.ts`) took for no
  account, so the reel had no author. It now takes `/USER/` and `/USER/reels/`.
- The overlay was looked for 8 levels above the media showing (`MAX_OVERLAY_LEVELS`); the
  reel's video sits 13 under the reel that holds its name. Now 16: the search still stops at the
  first container that links one account, and gives up at one that links several.
- No caption was read on the Reels tab. `extractPostDetails`, when the page has no date link to
  the post and is the Reels tab, reads `reelsTabDetails()`: the overlay's account and the first
  `div[dir="auto"]` outside a link in the same reel (the caption; the counts are spans, the
  audio a link). It shows no date. `overlayAround()` is the container both use.
- `DomScanner.scanPerformanceEntries` put every picture the page loaded under the reel showing,
  the next reel's thumbnail too. On the Reels tab a picture the page shows outside the reel
  showing (`picturesOutside(shownReel())`) is no longer put under it.
- Tests: `tests/browser-instagram-reels-tab.mjs` (new, in `npm run test:browser`): two reels in
  the pasted shape; the one the address names gets its account and caption, the next one's
  thumbnail is not among its media. On 4.70.0 the author is null, no caption, and the next
  reel's thumbnail is listed under the reel showing. README (Reels tab).

## 4.70.0 — 2026-11-18

**Merge of `claude/project-thread-1uf491` (its 4.69.0: Instagram's home feed, each post's media
its own author, caption, date and likes) into `main` (4.69.0 from `claude/project-thread-todbdp`:
page capture's Every part).** Both sides numbered 4.69.0: both entries stay below, the repeated
heading naming its branch. No code fixes: only `CHANGELOG.md` and `TODO.md` conflicted, both kept
(TODO's "Where things stand" names both, 40 browser suites). `npm test` and `npm run
test:browser` pass on the merged tree.

## 4.69.0 — 2026-11-18

**Merge of `claude/project-thread-todbdp` (its 4.68.0: page capture's Every part, a page opened
throughout and recorded as a WACZ) into `main` (4.68.0 from `claude/project-thread-bg6qm8`: what
applies to the page lights up, the html menu a row per group).** `main` moved while the branch's
own merge was being tested, so both sides numbered 4.68.0: both entries stay below, the repeated
heading naming its branch. No code fixes: only `CHANGELOG.md` and `TODO.md` conflicted, both kept.
`npm test` (181 pass, with `CHROME_EXECUTABLE`) and `npm run test:browser` (39 suites) pass on the
merged tree.

## 4.69.0 — 2026-11-18 (claude/project-thread-1uf491)

**Instagram's home feed: each post's media takes its own author, caption, date and likes** (the
owner: "poster username, caption, individual post metadata being attributed to only its
images/media/reels/carousel items, each getting its right username etc. each post is an article
on the main timeline", with two articles pasted back to back: a reel whose header has a
"Suggested for you" audio line naming another account, and a carousel "Liked by" another account
with its caption cut short). Until now the feed set none of these: `CaptureEngine` reads details
only for the post in the address or a modal, so feed media had no author, caption or date.

- `postDetails.ts`: `articlePostLink(article)`, the article's own post (the link its date is in,
  else its first link that leads to a post; not `/reels/audio/ID/`, which matched
  `POST_LINK_SELECTOR` first and made `getPostUrlFromArticle` skip the article when it came
  first); `extractArticleDetails(article)`, read inside that article only: the author is the
  first account linked in the nearest container around the date (the byline, not the audio line
  under it), the caption is the text after the author's name outside the byline (`feedCaption`,
  "... more" cut), the likes only as spelled out in full (`feedLikes`: "and 8,606 others" is
  8,607; the rounded "8.6K" by the heart is not read).
- `DomScanner.scanFeedArticles` sets them for each article's post before scanning its media
  (`setArticleDetails`; the scanner now holds the collection as an `IUsernameStore` too);
  `getPostUrlFromArticle` uses `articlePostLink`.
- `MediaCollection.setPostDetails`: a longer caption replaces a shorter one (the feed's is cut
  until opened; the date known still stays); `likes` kept, the last seen. `PostDetails.likes`,
  `MediaItem.likes` (`types.ts`): the card already shows ♥ for an item's `likes`.
- Tests: `tests/browser-instagram-feed-details.mjs` (new, in `npm run test:browser`): two
  articles shaped as the pasted ones; each post's pictures carry its own author, caption, date
  and likes, none the audio line's account or a liker's. It fails on 4.68.0 (every author null).
  README (Instagram: On the home feed).

## 4.68.0 — 2026-11-18

**What applies to the page lights up: one glowing dot, the most specific; the html menu a row per
group** (the owner: "Need to maybe consolidate, and can the app indicate when the page the user is
on is eliggible, suitable to one of the scripts, article or page or other?"; then "maybe theres a
glowing dot on the html button if something applies, and its highlighted in the context menu",
"the option pops up above the small icon in the bottom right of the screen if its collapsed"; and
"double check in depth the engine that detects the type of page ... if theres one that lights up on
most pages anyway, then only light up the more specific one").

- **The engine** (`src/lib/pageFit.ts`, new): `pageFit()` reads the page when asked (no observer)
  and gives each group a note of what it found and whether it did, and `best`: a chat on a known
  chat site (`findChatSite`), else an article, else a video's page (`og:type` `video.*`, or a
  YouTube video or short), else the page. Saving the page applies everywhere and never lights; a
  `<video>` anywhere (an ad) is noted under yt-dlp but never lights.
- **What an article is** (`article.ts` `articleFit`, replacing the word count alone, which most
  pages pass: a front page's teasers, documentation in `<main>`): words of prose (the body's `<p>`
  text, `proseWords`, or the structured data's when longer), and either the page says it is an
  article (JSON-LD `@type` matching `ARTICLE_TYPES`: `*Article`, `BlogPosting`, `LiveBlogPosting`,
  `Report`, `Review`, `Recipe`, `HowTo`, a list of types too; `og:type` `article`;
  `article:published_time`; `itemprop="articleBody"`) and holds more than an excerpt (150 words,
  `EXCERPT_WORDS`, moved here), or it keeps 300 words (`UNDECLARED_PROSE_WORDS`) in an `<article>` of
  its own (at most two on the page). `structuredArticle` notes `declared`. Save article itself is
  unchanged: it still takes what it finds anywhere.
- **Shown** (`PageActions.tsx`): `.glow-dot` on **html** (`PageActionsMenu`, the button's name still
  "html"), the group's row marked in its menu (`.menu__choices--marked`) with the dot by its note;
  `PageActionHint` above the on-page button while the panel is closed and the button isn't hovered
  (`TriggerButton` `hint`, in `App.tsx` and `GalleryApp.tsx`): that group's quick action with the
  dot; the hover menu (`PageActionDial`) puts the dot on it too. The dot glows (still under
  `prefers-reduced-motion`), in the theme's ink (`mountPanel.tsx`).
- **The html menu, consolidated**: a heading per group (Page, Article, Chat, yt-dlp), the note of
  what the page holds for it under it ("everything on it", "1,240 words", "only 60 words", "not a
  chat site: a guess", "a video's page"), and its actions side by side as short words
  (`PageAction.menuLabel`: save html, open clean copy; html, md, styled html, copy; md, html, json;
  find media, download video), each named in full for screen readers and on hover (the old labels:
  every test finds them as before). A group that found nothing is faint, still there.
  `Dropdown.tsx`: `{ choices }` rows, a heading's `note`, `marked`, and `onOpen`.
- **When it is read**: 1.5 s after the page's script starts, when the html menu opens, when the
  hover menu shows, and after each action (`checkFit`, also over the extension window's agent).
- Tests: `tests/browser-page-fit.mjs` (new, in `npm run test:browser`; the library bundled into
  made-up pages): a declared news story, a recipe, a long undeclared post light Article; a front page
  of cards, documentation, a short post and a paywalled excerpt light nothing; a YouTube video lights
  yt-dlp, a shop page's ad video doesn't; a chat site lights Chat though it reads like an article.
  `browser-features.mjs`: the dot on **html** before the menu opens, the article's row the one
  marked, the notes; with the panel closed, **save article** waits above the button and saves.
  README (the header's **html**, the on-page button). Screenshots in the project files
  (`evaluations/page-fit-4.68-*.png`).

## 4.68.0 — 2026-11-18 (claude/project-thread-todbdp)

**Merge of `claude/project-thread-todbdp` (4.66.0: page capture's Every part, a page opened throughout
and recorded as a WACZ) into `main` (4.67.0: the saved list opens only when you open it; 4.66.0 from
`claude/project-thread-bg6qm8`: a styled article scrolls to its end, a clean copy keeps its pictures).**
Both branches numbered 4.66.0 from 4.65.1, so both entries stay below, the repeated heading naming its
branch. The merge needed no code fixes: only `CHANGELOG.md`, `TODO.md` (Where things stand) and the
version files conflicted, both sides kept. `npm test` (181 pass, with `CHROME_EXECUTABLE`) and
`npm run test:browser` (38 suites) pass on the merged tree.

## 4.67.0 — 2026-11-18

**The saved list opens only when you open it; the saved button has its own color with No
background** (the owner: "want to reduce instances of the saved panel opening up automatically
as a result of some action"; "in no background mode - the saved button should be a different
color").

- **No more opening by itself** (`lib/savedFocus.ts` `useOpenSavedOnMatch`). The one place
  that opened the saved list without a click was a page showing a saved item (each scan, and
  every rescan of auto-detect or Instagram's capture). It still sets the list's tab and marks
  the items (`savedFocus`), and the rim still lights, but it no longer sets `savedOpen`. Open,
  the list shows them at once, as before.
- **The saved button counts them** (`SavedMediaPanel.tsx` `SavedToggle`): closed, with marks,
  it reads **saved 61 · 1 here** (and says so in its title); clicking it opens the list on them,
  scrolled to and marked until a click elsewhere.
- **Its own color with No background** (`mountPanel.tsx`, the `[data-saved-toggle]` rule):
  every other control floats on the ink; the saved button has the theme's text color (`--fg`)
  behind it and its words in the ink. Hovered or focused, it inverts like the rest.
- Tests: `browser-saved-focus.mjs` (a scan showing a saved item opens nothing, the button reads
  "saved 62 · 1 here", and opens the list on it; the archived part the same; fails on 4.66.0),
  `browser-clicks.mjs` (with No background the saved button's background is not the ink and its
  text is; fails on 4.66.0), `browser-image-sizes.mjs` (opens the list from the button).
  README (No background; A page showing something saved), TODO.

## 4.66.0 — 2026-11-18

**A styled article scrolls to its end; a clean copy keeps its pictures** (the owner, with a
screenshot of a Verge review saved with Save styled article: "it doesnt let me scroll? ... it just
cuts off and strangely doesnt have anything at all below, doesnt even show a scroll bar"; and "open
clean copy gets the cleanest representation besides the styled page, but it doesnt have the
pictures").

- **Scrolling given back** (`savePage.ts` `PageCopier.unlockScroll`). The copy keeps the page's
  styles as they were when saved, and a page that had locked scrolling (a dialog or sign-up wall:
  `overflow: hidden` or `position: fixed` with a negative `top` on `<html>`/`<body>`) stayed locked,
  with no script left to unlock it. Read from the page shown: `<html>` and `<body>` that clip get
  `overflow-y` back, `height: auto`, `max-height: none`, and a fixed one `position: static`, all
  `!important` in their `style`. Save page gets this too (a clean copy, fetched, has no lock). In a styled article,
  what holds the article and any box in it that holds a `<p>` and cuts it off (a paywall's
  `max-height` with `overflow: hidden`) are opened the same way (`PageCopier` now takes the
  article, and makes `outsideArticle` itself).
- **A clean copy's pictures** (`copyImage`, `sizeToEmbed`). A fetched copy is never shown, so none
  of its images loads: `isPixelOrUnloaded` found every one "unloaded" and the copy left them all out
  (Open clean copy, and Save page or Save styled article with Clean copy on). For a copy not shown,
  only a `width`/`height` of 0 or 1 marks a pixel, and the file embedded is a lazy loader's address,
  else the smallest of its `srcset` sizes at least 1200px wide (else the largest), else its `src`.
- Tests: `browser-features.mjs` (a page whose `<body>` is scroll-locked and whose article is cut
  off at 300px: the styled article, opened in a 400px-high window, scrolls to its last paragraph;
  fails on 4.65.0); `browser-clean-copy.mjs` (the story's photo is embedded in the clean Save page,
  only its 1600w size fetched, and shown in Open clean copy; fails on 4.65.0). README (Saving the
  page, its article or its chat).
## 4.66.0 — 2026-11-18 (claude/project-thread-todbdp)

**Page capture: Every part of a page, archived** (the owner: "capture is general capture/web archiving,
maybe use some webrecorder open source techniques etc - get all tabs and preserve all tabs without
linking back to the internet"; then, of two tasks, chose "Every part of a page first" over the hub's
own Capture and Twitter pages).

- `mobile/archive.py` (new): `browse(url, fetch, every_part)` loads the page in headless Chromium
  (Playwright for Python, async; `CHROME_EXECUTABLE` names a Chromium). Every request is answered by
  the server's `fetch` (`context.route('**/*')` then `route.fulfill`), recorded as an `Exchange`
  (body on disk, `Recording`), cookies dropped both ways, a navigation away after load stopped,
  WebSockets closed, service workers blocked, popups and dialogs closed, and the browser's proxy a
  closed port with no loopback exception. With `every_part`, `BEHAVIORS` (in the page): to the end,
  every `<details>` open, each tab and `aria-expanded` control pressed once, "show/load/see more|all"
  up to five times (never in a form or a link that leaves), media started; 45 s, 60 presses; a
  panel a script took out is put back (`data-capture-kept`). `Recording.write_wacz`: WARC 1.1
  response and request records (each its own gzip member), a CDXJ index (`surt`), `pages.jsonl`
  and `datapackage.json` (WACZ 1.1.1, sha256 of each part), zip stored. 100 MB a file, 500 MB a page.
- `mobile/server.py`: `/api/page?archive=1[&keep=1]` (`render_page(url, every_part, keep)`; the WACZ
  kept as `Captures/<site>/<title> (<date>).wacz`), `/api/archive?id=` (the WACZ as an attachment),
  `archive=<id>` on `/api/fetch` and `/api/keep` (files from the recording: `Recording.lookup`), the
  newest three recordings kept 15 minutes (`remember`, `recording_of`). `browser_fetch` goes through
  `raw_opener` (`build_opener(follow=False)`: the browser follows redirects itself) and decodes
  gzip/deflate with a size cap (`decoded`). **Run scripts** (`render=1`) now uses the same path: its
  requests used to be made by the browser itself after a name check (`route.continue_()`), open to a
  name resolving locally in between and to WebSockets (review.md). A local page is refused before a
  browser starts.
- `mobile/index.html`: an **Every part** switch (beside Run scripts, when the server has Playwright);
  `transport.page(url, {render, archive, keep})`, `transport.recording` passed as `archive=` while the
  copy is made and its media kept; `archiveCard` says what was recorded and where the WACZ is, or
  links **Save the archive (.wacz)**.
- Tests: `tests/mobile-server.test.mjs` "every part…" (skipped without Playwright for Python): a
  page whose script builds content, a tab that fetches its panel and removes the other, a POST
  "Load more", a WebSocket and a cookie: all in the copy, the removed panel given back, the WACZ's
  parts and index (the POST too), no cookie sent or kept, no WebSocket out, the copy's files and a
  kept file from the recording, the WACZ downloaded, a local page refused (403). `tests/browser-mobile.mjs`:
  Every part from the app, the archive kept in Captures, the stylesheet asked of the site once. The
  WACZ also passed py-wacz's `wacz validate` and `warcio check` by hand (not in the suites).
- Not done: replay (ReplayWeb.page and wabac.js are AGPL-3.0; the owner decides), site-specific
  behaviors. Docs: `mobile/README.md` (Every part; what the server does), `README.md` (section, Layout),
  `review.md`, `packages/browser-guard/RULES.md` 4.3c (new), TODO §11.

## 4.65.1 — 2026-11-18

**Google Images, checked against a whole results page: titles kept where two results share a page,
the preview paired by the id Google gives it** (the owner pasted a whole Google Images page with
one result open, after 4.65.0 asked for it).

- **The page's data is as 4.65.0 read it**: `"ID",["THUMBNAIL",height,width],["FULL",height,width]`
  in an inline script, for every result first loaded (100 of the page's 111 tiles; the others are
  their thumbnail until hovered or opened). Run through the scan, the pasted page gave 112 entries:
  100 at full size with Google's thumbnail under them and the size Google tells, the open preview
  one of them, nothing of Google's own, no `srsltid`. No code change was needed for it.
- **Two results from one page** (16 of those 100: a newsroom's two pictures) link to neither, as
  any pictures one page links to (`sharedLinkPages`), but now keep their title: the result's title
  goes in the engine's own `titles` (`GalleryEngine.titles`, read by `GalleryAgent` before
  `pageLinks`), not with the link; + on one saves it with its title too (`ThumbnailSaver`
  `itemsToSave`). 4.65.0 showed them by file name.
- **The preview** (`googleImages.ts` `previewResult`): Google marks the open preview's panel with
  the result's id (`<div jsname="wOKxyc" data-tbnid="…">` beside the picture's link): within three
  levels of the picture, that id picks the result; the page a link leads to, then the alt, only
  when no id is there (`PREVIEW_ID_LEVELS`). The panel's link carries `srsltid`, as the tile's
  page does; both drop it.
- Test: `browser-google-images.mjs`: the preview shaped as on the pasted page (its link with
  `srsltid`, Google's thumbnail hidden beside the picture, `data-tbnid`); two results on one page,
  each one entry, titled, linked to neither (fails on 4.65.0: no title).
- Docs: README (On Google Images), TODO (never run against the real thing: the page data is
  seen now), review.md.

## 4.65.0 — 2026-11-18

**Google Images: each result at full size, linked to its page and titled** (the owner, with a
pasted Google Images results page: "How can detection of full size images and anything else,
general UI of dealing with a google images results page be improved?"). Before, a results page
listed next to nothing: Google's thumbnails (`encrypted-tbn0.gstatic.com/images?q=tbn:…`) have no
file extension, so the scan took none of them; + on a result saved that thumbnail, linked to
Google's own `/imgres` page once Google had set it.

- **`src/lib/googleImages.ts`** (new) reads a result as Google builds it (`[data-lpage][data-docid]`,
  as in the pasted page): its page (`data-lpage`), its title (the thumbnail's `alt`), Google's
  thumbnail, and its full size, from, best first: the result's link once hovered (Google sets it to
  `/imgres?imgurl=FULL&imgrefurl=PAGE&w=…&h=…`, `imgresLink`); the page's data (`pageData`: a
  script that follows a result's id with `["THUMBNAIL",h,w],["FULL",h,w]`, read once per script);
  the preview a click opens (`previewImages`, `previewResult`: a picture shown large outside the
  results, paired with the one result a link near it leads to, else the one titled as its alt).
  The page-data format is the one scrapers describe: the pasted page (`#center_col` only) did not
  hold it, so that path is tested on a made-up page only. `resultPage` drops the id Google adds to
  shops' links (`srsltid`).
- **The scan** (`GalleryEngine.scanGoogleImages`, step 5 of `scanPage`, on Google's hosts,
  `isGoogleHost`): each result is one entry, its full size on top (any address, extension or not)
  and Google's thumbnail under **2 sizes** (`noteSizes`, `shownAs`), at the size Google tells
  (`imageSizes`, until the card measures it), so the size filter (HD+ …) reads the full size before
  anything loads; linked to the page (`addShown` takes the link) and titled (`pageLinks`' `title`,
  new for the gallery scan). A result not scrolled to yet (a 1×1 placeholder) is listed from the
  page's data; one whose full size isn't told yet is its thumbnail until it is. Google's own
  pictures (logo, icons: `isGoogleOwn`) are left out. Two results from one page keep the rule
  every page has (`sharedLinkPages`): saved as themselves, without the link.
- **Auto** rescans when a link comes to name a full size (`touchesMedia`: an `href` with
  `imgurl=`; `GalleryAgent` watches `href` too), as Google sets a result's when hovered.
- **+ on a result** (`ThumbnailSaver` `googleThumbnail`) saves its full size, with Google's
  thumbnail, its page and its title; while the full size isn't told it looks again a moment later
  (`fullSizeUnknown`, as it does for a link a hover script sets), and the overlay follows the media
  it would save, not only the element. + on the open preview saves that picture as its result's.
- **Links**: `thumbnailLink.ts` `linkTarget` reads a link to Google's `/imgres` as the page it
  names, and drops `srsltid` from any link, so the scan, + and the saved items' link check agree.
- **A card whose full size doesn't load** (`MediaCard`: its site refuses it, a 403 from a shop's
  CDN) shows the smaller copy the page showed (`thumbnailUrl`), dimmed and saying so in its
  tooltip, and the hover preview shows it as "the full size did not load · smaller copy", where it
  said "Preview unavailable". Any image with a smaller copy gets this, not Google's alone.
- Tests: `tests/browser-google-images.mjs` (new, in `test:browser`): a made-up google.com built
  like the pasted page; four results whose full size the page's data, a hover, a lazy placeholder
  with data, and a preview tell; Google's logo and the sites' icons left out; + after a hover saves
  the full size; the shop's refused full size shows Google's thumbnail (fails on 4.64.0: nothing
  is detected). `tests/google-images.test.mjs` (new): `imgresLink` on the pasted page's link,
  `resultPage`, `isGoogleHost`, `isGoogleOwn`. Run against the pasted page itself (not kept: 720 KB
  of Google's markup): its 11 thumbnails with web addresses listed, linked and titled, its 3
  hovered results at full size, no `srsltid` left.
- Docs: README (What it does, Cards: On Google Images, Thumbnail overlay, Layout), TODO (where
  things stand, never run against the real thing), review.md (against the stated goals).

## 4.64.0 — 2026-11-17

**Save article: a diagram's labels stay on its picture and emptied lists go; Save styled article
keeps the site's look** (the owner, with screenshots of an NYT live page saved with Save article: a
"skinny column" of fragments, "Suspected / of spying / Aims to limit / China's access ...", and
three empty bullets above a heading; then: "the clean copy preserves the html much better style
wise - any way to integrate that? but delineate and keep the progress we've made with the save
article html").

- **A diagram's labels** (`article.ts` `readLayout`, which replaces `keepShownSizes` and still keeps
  each picture's shown size). NYT draws diagrams with ai2html: a picture with its labels laid over
  it by the site's styles, one `<p>` per line. Without those styles each line stood alone under the
  picture. Text the page positioned absolutely over a picture (its `offsetParent` holds an `<img>`)
  now gets `class="label"` and its place on the picture in percent, with its size, weight,
  alignment, wrapping and color; its container `class="graphic"` and its width. `articleDocument`'s
  style places them. The graphic's other versions, hidden at this width (ai2html draws one per
  screen size), are left out. Text 1px or smaller (for screen readers) is left as it was. Only a
  page laid out has this (a fetched clean copy has the page's own width and height alone).
  `articleMarkdown` leaves the labels out: the picture stays.
- **Emptied lists** (`removeEmpty`): an element left with no text and no picture once the page's
  furniture is gone (a `<li>` that held a share or save button, then its `<ul>`) is removed; table
  cells and rows stay.
- **Save styled article (.html)** (`PageActionsContext.tsx`, html menu; `-article.html`): Save page
  with `articleOnly` (`savePage.ts`). `articleContainer` finds the article as Save article does
  (with the `<article>` around it, for its headline); `outsideArticle` tells `PageCopier` which of
  the page's elements are not copied at all (so nothing of theirs is fetched): everything but the
  article, what holds it, the `<head>` and stylesheets; inside the article, what Save article
  calls furniture (`FURNITURE_SELECTOR`, now apart from `NOISE_SELECTOR`, which adds what only the
  site's styles or scripts draw: `svg`, `canvas`, `style`). No detected media are added after it.
  Elements in shadow roots and frames are their host's to decide.
- Test: `browser-features.mjs` (article): an ai2html-shaped graphic and a list of buttons in the
  article. Save article: the label 25% across and 10% down the picture, as on the page; the hidden
  version and the list gone (fails on 4.63.0); the .md has the picture, not the labels. Save styled
  article: the article without the menu, share bar or buttons, the site's CSS rules, the picture
  embedded, the label where the site's styles put it. README (Saving the page, its article or its
  chat), `TODO.md`.

## 4.63.0 — 2026-11-17

**Page capture: a capture works in the cs-learning hub, read and pressed as a page, with nothing
of it run** (the owner: "the html export should work well in cs-learning once its input/opened in
cs-learning - it should be able to interact with the page to a reasonable extent, while seucre").
The hub serves a page from a served folder under `/raw/` with its own policy (`CSP_RAW` in its
`server-cpp/src/hub.cpp`: no script, pictures, fonts and media from the hub alone) in a frame the
reader reaches into to highlight and dress. Three things broke there, and the hub's rules stay as
they are:

- **The reader's typeface was refused.** "Pages in theme" adds a `<style>` whose `@font-face` comes
  from the hub (`/vendor/fonts`); the copy's own policy said `font-src data:`. `SAVED_PAGE_POLICY`
  now says `font-src data: 'self'`, in both copies (`packages/browser-guard/src/inertCopy.ts`, which
  Save page uses too, and `mobile/index.html`): a font from whoever serves the file, never the site
  the page came from (`'self'` is the hub, the app's viewer, or `file:`). A new unit test keeps the
  two copies the same word for word (`tests/mobile-server.test.mjs`).
- **A linked video or sound could not play**: the hub plays media from itself only. With **Keep in
  Captures** on, the app keeps each video and sound the copy links to (not streams: `.m3u8`, `.mpd`)
  in `Captures/<site>/<title> files/` and links the kept copy there with a relative address
  (`keepInCaptures`; `capture()` returns them as `linked`). The copy kept on the phone still links
  the site. `mobile/server.py` `/api/keep` takes `folder=` (cleaned as any name, so always inside the
  site's folder; tested with `../../`).
- **What a page opens with a script stayed shut** (tabs, "show more", accordions). `openableWithoutScripts`
  turns a `role="tablist"`'s tabs and any `[aria-controls][aria-expanded]` control into `<details>`
  (the control's words, class and style its `<summary>`, its panel the rest, open as it was), with a
  small style that shows the panel. They open and close with no script: in the hub, in the app's
  viewer and in a file opened alone. Carousels and anything a script builds stay as they were captured.
- Test: `tests/browser-mobile.mjs`. The fixture has a "Show more" control, two tabs and a real webm
  (a second of a canvas, recorded by the browser). New: the copy's `<details>`, opened and closed in
  the app's viewer; the Captures copy linking `Fixture%20gallery%20files/clip.webm`, kept there; and
  `inTheHub`, which serves the Captures folder with the hub's `CSP_RAW` word for word in a frame
  `sandbox="allow-same-origin"`, dresses it from the parent as the reader does, and checks the font
  is fetched, the pictures show, the kept video plays (64 px wide), the summaries open, and no
  policy refuses anything. The font check fails on 4.62.1's policy. Docs: `mobile/README.md` (With
  the cs-learning hub), `review.md`, `packages/browser-guard/RULES.md` 4.7, TODO §11.

## 4.62.1 — 2026-11-17

**Page capture's server: an empty token file no longer opens it to anyone** (found by the offline
and low-power evaluation, `evaluations/offline-readiness-4.61.0.md` in the project's files; the owner
said to fix it). `load_token` took whatever `~/.config/page-capture/token` held, stripped. A file left
empty, blank or zeroed (a power cut just after it was first written, which was not synced to disk, or
any truncation) made the token `''`, and `allowed()` compared that to a request with no token and let
it in: every `/api/` call, fetches, yt-dlp and writes into Captures, for anyone on the network.

- `mobile/server.py` `load_token`: a file's token is taken only if it is one (`VALID_TOKEN`: 16 or more
  of `A-Z a-z 0-9 _ -`, what `token_urlsafe` makes); otherwise the server says so ("empty or damaged:
  … pair the phone again") and makes a new one. `new_token`: written to `token.part` created `0600`
  (no moment readable by others, as `write_text` then `chmod` had), synced, then renamed into place,
  so a cut leaves the old file or the new one. `Handler.allowed`: an empty token matches nothing,
  whatever the token came from.
- Test: `tests/mobile-server.test.mjs` "a token file that is empty or damaged…": an empty, a blank, a
  zeroed and a short file each refuse a request with no token and with the damaged one, say so, hold
  a new 24-character token `0600`, and pair the phone to it; a good file is kept. Fails on 4.62.0
  (200 with no token).
- Docs: `review.md` (page capture, Who may ask), `mobile/README.md` (What the server does),
  `packages/browser-guard/RULES.md` 3.6 (a stored secret that is empty matches nothing), TODO §11.

## 4.62.0 — 2026-11-17

**Merge of `claude/project-thread-bg6qm8` (4.61.0: Save article keeps pictures' shown size, and as
Markdown) into `main` (4.61.0: page capture on a phone, from `claude/project-thread-todbdp`, then 4.61.1 from it: limits per address).** Both
branches numbered from 4.60.0, so both 4.61.0 entries stay below, each heading naming its branch.
The merge needed no code fixes: `CHANGELOG.md` and `TODO.md` (Where things stand) conflicted only in
their text, both kept; `package.json`'s `test:browser` runs both new suites (`browser-mobile.mjs`,
`browser-chat.mjs`).

## 4.61.0 — 2026-11-17 (claude/project-thread-bg6qm8)

**Save article: pictures at the size the page showed them, and a Markdown export** (the owner, with a
screenshot of an NYT live article saved as HTML: "the html is huge like this for what are supposed to
be small icons ... and also a md export - can it try to make the main article most prominent").

- **Pictures keep the size they were shown at** (`article.ts` `keepShownSizes`). `cleanHtml` dropped
  every attribute but a few, `width` and `height` included, and the export has none of the site's
  styles, so each picture was drawn at its file's size (`max-width: 100%`): a byline's 40px headshot
  filled the column. Each `<img>` of the copy now gets the width and height the page laid it out at
  (`getBoundingClientRect`); one not laid out (a clean copy, fetched; a hidden picture) keeps the
  page's own `width`/`height` attributes, now in `KEPT_ATTRIBUTES`.
- **Save article (.md)** (`PageActionsContext.tsx`, html menu): `articleMarkdown` — `# title`, then
  byline · date · link, then the body through the chat's `toMarkdown` (`chat/markdown.ts`), parsed in
  a document with no window. The page's headline is left out when it repeats the title, and so are
  pictures shown under `ICON_SIZE` (100px) either way: headshots, logos. The date is written as the
  HTML export writes it (`publishedDate`, shared).
- `chat/markdown.ts`: `header`, `figure` and `figcaption` are blocks (a caption was glued to its
  picture's line).
- Test: `browser-features.mjs` (article): a 40px headshot (a larger file) is saved `width="40"`, a
  photo at its shown 320×180 (fails on 4.60.0); the .md starts with the title, the link, the byline
  and the body, has the headline once, no headshot, the photo with its caption. README (Saving the
  page, its article or its chat).

## 4.61.1 — 2026-11-17 (claude/project-thread-todbdp)

**Page capture's server limits what a stranger on the network can cost** (the owner asked how its
security sits beside the cs-learning hub's rules; `SUITE.html` section 7 there asks every app of
the suite to limit connections per address and pairing attempts, which 4.61.0 did not).

- `mobile/server.py` `Server`: 32 connections at once in all (the rest wait unaccepted, as the
  hub's server does) and 8 from one address (more are closed as they come); an idle connection lets
  go of its thread after 60 seconds. A dropped connection prints no traceback.
- `Pairing`: besides a new code after 5 wrong tries of one code, an address with 10 wrong tries in
  10 minutes is answered 429 for the rest of them, the right code too.
- Tests (`tests/mobile-server.test.mjs`, both fail on 4.61.0): ten wrong codes from one address, then
  the right one refused; eight idle connections kept, the ninth closed at once, their places free
  again after.
- Still open, written in `review.md`: `SUITE.html` asks for the pairing code to be used in a key
  exchange bound to it (a PAKE); here the code is traded for a token over TLS. On plain http (no hub
  certificate) both cross the Wi-Fi readable. Docs: `mobile/README.md`, `review.md`, TODO §11.

## 4.61.0 — 2026-11-17 (claude/project-thread-todbdp)

**Page capture on a phone** (the owner: "a mobile capable, mobile first app or html file with all
these capabilities ... input urls and it can pull and reproduce/scrape like singlefile extension";
then "could this be passed to-combined with cs-learning hub? ... keep all of its output sort of
contained"). A page in Safari can't read other sites (CORS) and can't run yt-dlp, so the owner chose
a web app with a small server on their computer (over an HTML file with a public proxy, or Python
on the phone in a-Shell). New folder `mobile/`, apart from the extension's build; nothing of the
extension changes.

- `mobile/index.html`: the app, one file, no build. The copy is made on the phone as `savePage.ts`
  makes it, from the HTML the server fetched (`DOMParser`, a document with no window): scripts,
  handlers, preloads, `<base>` and frames out (frames become links), stylesheets with their
  `@import`s inlined, every `url()`, image (its lazy loader's address, else its largest `srcset`
  size, `<picture>` included), poster and icon embedded as `data:` (`Resources`, markers, six at a
  time, 40 MB each), videos linked unless **Embed videos**, `SAVED_PAGE_POLICY` and no-referrer
  first in `<head>`, links to a new tab. `findMedia`: the page's pictures (no pixels, no SVG), videos,
  sounds, `og:`/`twitter:` tags, JSON-LD `contentUrl`, links to media files, and the videos a
  rendering loaded. Captures kept on the phone (IndexedDB `page-capture`, **Saved** tab) and in
  Captures; **View** in a frame that runs nothing; share sheet for the `.html` and each file. A
  **yt-dlp** card: the download's size first, keep it in Captures or send it to the phone, the
  direct links. `?url=` (a Shortcut, the hub) captures at once. Pairing by code. A CORS proxy as
  the fallback with no server.
- `mobile/server.py`: Python's standard library and `python/host.py`'s yt-dlp helpers. Serves the
  app, `/api/page` (the HTML; `render=1` loads it in headless Chromium if Playwright is installed,
  scrolled to the end), `/api/fetch` (a file, or any size streamed as an attachment), `/api/media`
  and `/api/ytdlp` (yt-dlp), and keeps what is asked in `~/Captures/<site>/` (`/api/save`,
  `/api/keep`, POST `/api/ytdlp`), never over a file that is there. Token from a pairing code;
  never the local network (resolved, checked, connected to the address checked; http(s) only).
  Beside the cs-learning hub it serves HTTPS at the suite's name for this computer
  (`learner-servr.local`, or `<label>.learner-servr.local`) with the hub's certificate, port 8765,
  refusing another Host; a certificate for another name or copied from the home computer is said
  in words (`suite_tls`).
- `mobile/sw.js`: the app kept on the phone, so it opens, and **Saved** reads, with the server off.
- **Found while writing it** (`review.md`): Python's default `build_opener()` reads `file:`
  addresses; the server's opener is built from http(s) handlers alone. `packages/browser-guard/RULES.md`
  4.3b (a server fetching for a page: pin the checked address; build the client from the handlers
  you mean).
- Tests: `tests/mobile-server.test.mjs` (in `npm test`: token, pairing and its limits, Origin, the
  local network and `file:` refused (fails on the first opener), cookies and Referer, yt-dlp with a
  stand-in, Captures names and no overwrite, HTTPS with an openssl-made hub certificate and the wrong
  ones refused); `tests/browser-mobile.mjs` (in `npm run test:browser`: an iPhone-sized Chromium
  pairs, captures a fixture page, checks the copy, the media list, Captures, and reopens with the
  server stopped). Docs: `mobile/README.md` (new), README (What it does, Page capture on a phone,
  Layout), `python/README.md` (the server uses the host's helpers), `review.md`, TODO §11.
- Not done: a real iPhone, **Run scripts** (Playwright for Python isn't installed here), a redirect
  from a public page to a local one. The hub's "+ → Capture a page" is a pull request in cs-learning.

## 4.60.0 — 2026-11-17

**Save chat: Google's AI Mode, an HTML export, and Markdown that says what the chat said** (the
owner: "any improvements to scraping these chats and ones like the pasted, outputting to html and
md", with an AI Mode conversation's markup pasted). On AI Mode the chat was a guess (the page's main
repeated list): no roles, and the page's buttons, tooltips and feedback form in the text. There was
no HTML export, only Save page (the whole page, the site's markup and styles).

- **Google AI Mode** is a known chat site (`extract.ts` `SITES`, `google-ai-mode`): `google.*`
  at `/search?udm=50` or `/ai` (`findChatSite` now takes the page's URL, not its host: a plain
  Google search is not a chat). A turn (`[data-scope-id="turn"]`) is its `h2` (the prompt) and its
  `[data-subtree="aimc"]` (the reply). `googlePrompt`: the prompt as typed, from the text beside the
  heading, not "You said: …". `googleReply`: an inert copy without `GOOGLE_NOISE` (what Google's own
  Copy skips, `data-ignore-copy`; hidden popups, tooltips, the feedback form), with the sources of
  the column beside it added at the end as **Sources**, each once. The class names there are
  generated, so nothing reads them.
- **Save chat (.html)** (`PageActionsContext.tsx`, html menu; the on-page button still offers the
  .md): `transcriptToHtml` writes one file with a small style of its own (light and dark), a
  Content-Security-Policy that allows no script and no request but the chat's pictures, and no
  referrer. Each message's HTML is made by the new `html.ts` `toHtml`: an allowlist of tags, no
  attribute but a web `href`/`src` (`markdownUrl`), an `alt`, a list's `start` and a code block's
  language. A text part of the transcript now holds `html` beside `markdown`, a step `html` too,
  and the transcript `assistant` (the .json export carries them).
- **Markdown** (`markdown.ts`), the HTML export the same where it applies:
  a prompt shown as typed (`white-space: pre…`) keeps its line breaks (they were collapsed into one
  line) and is not escaped; other text is (`escapeText`: `*`, `` ` ``, `\`, `_` outside a word,
  `<` before a tag), so `2 * 3 * 4` is not italics; a KaTeX or `data-math` formula is its TeX
  (`$…$`, `$$…$$`), not its text twice (`mathSource`); a list item's later lines are indented under
  it, so a code block in a list no longer ends the list; task-list checkboxes are `[x]`/`[ ]`; an
  empty list item is dropped; `role="heading"` with `aria-level` is a heading (`headingLevel`);
  bold inside bold is one run; inline code holding a backtick gets a longer delimiter; a link with
  no text (a source chip) is named by its `aria-label`; `<textarea>` is skipped.
- The chat's site is looked for again when the action runs (`chatAction`), since AI Mode can open
  from a search without loading a page.
- Test: `tests/browser-chat.mjs` (new, in `npm run test:browser`; the library bundled into pages
  made up from the two sites' markup, no extension): which URLs are chats; AI Mode's roles, prompt,
  reply without the page's furniture, sources; a typed prompt's lines, escapes, formulas, code in a
  list, task lists; the exported HTML has no script, control, handler or `javascript:` link, and the
  page's `onerror` does not run in it. It fails on 4.59.0 (no AI Mode site, no HTML export).
  Not tested: claude.ai and Gemini (no saved markup of theirs here), and the menu's click itself.
  README (features, Saving the page, Layout), `review.md` (the chat capture row), `TODO.md`.

## 4.59.0 — 2026-11-17

**A post's group downloads in one click** (the owner: "need a dl button for ig"). A card of one
file had **download**, but a carousel's group ("n from one post") had only save all and remove all:
its files could be downloaded only one by one, after **expand**.

- `SequenceGroupCard.tsx`: **download all n**, each picture at its largest size (by the browser, in
  one request), each video with its sound asked for as its post's page asks (through yt-dlp, else the
  browser), as `MediaCard`'s download does (background `download` channel, unchanged). Its tooltip
  says how many files; a failure turns it red with the reason. Numbered bursts get it too (same card).
- Test: `browser-instagram-feed.mjs`: the carousel's **download all 3** downloads its three
  pictures and nothing else (fails on 4.58.0: no such button). README (the Instagram list).

## 4.58.0 — 2026-11-17

**YouTube: the page's own video first, the suggested ones out of the way, a link or a download said
apart, the download's size before it starts** (the owner: "when youre on a youtube videos page, it
doesnt seem to get detected ... I'm getting mostly thumbnails of every other suggested vid"; "is
there a way for the full video button to get the direct video url or does it have to download ...
download should be its own designated option and made more clear ahead of time"; "dl should show
the file size").

- **The video a YouTube page plays is listed without a scan** (Auto is off by default, and YouTube
  moves between videos without loading, so the list was the last scan's: the side list of an earlier
  page). `GalleryEngine.ts` `notePageVideo` (the thumbnail standing for the page, under the page's
  title; `pageVideoTitle` won't give a video the title still showing of the one before it);
  `GalleryAgent.tsx` calls it when the tab's page is a video's and again when `<title>` changes,
  reading nothing else of the page. Its card says **This page's video** (`MediaCard.tsx`,
  `youtube.ts` `isPageVideo`), comes last in the list (the newest end, `GalleryContext.tsx`), and
  passes the size filter; every YouTube video's entry counts as a video to **videos only**.
- **The other videos the page shows wait behind one row**, "n other videos on this page · show"
  (`GalleryMediaPreview.tsx`), just above the page's video; only on a video's page, and only while
  its card is in the list. Home, search and channel pages list every video as before.
- **get link** (was **get urls**) and **download video** (was **full video**) on a YouTube card;
  the audio button reads **download audio**. **get link** on a card not saved yet saves it, then
  keeps the links on it (it used to fail with "yt-dlp found nothing": only a saved item could hold them).
- **The download's size first**: `python/host.py` `download_plan` reads from `yt-dlp -J` what a
  download would save (`requested_formats`: their sizes together, exact or yt-dlp's estimate; the
  picture's height; the file's kind) and answers it as `download` beside the URLs. The first click of
  **download video** only asks that; the button then reads **download 1080p mp4 · 84 MB** (or
  "size unknown") and the next click starts it. **get link** learns it too. `ytDlp.ts`
  `describeDownload`, `DownloadPlan`.
- Not changed: a direct link to a YouTube video with sound is still only what YouTube serves as one
  file (360p, when it has one) and the audio; higher quality is picture and sound apart, which only
  a download joins. The plain **download** of other sites' files shows no size.
- Tests: `browser-youtube.mjs` (the page's video listed before any scan and named; after a scan the
  two suggested videos behind the row, shown when asked, the page's video last; fails on 4.57.0);
  `python-yt-dlp.test.mjs` (the download's size, quality and kind; no size when a format's is
  unknown); `youtube.test.mjs` (`isPageVideo`, `describeDownload`). README (Cards, On YouTube),
  `python/README.md` (YouTube).

## 4.57.0 — 2026-11-13

- **A theme that is the page: `page`** (the owner asked for the panel to feel embedded in the
  page, with pop). New `src/lib/pageLook.ts`: `readPageLook` (the page's computed background,
  text color, the commonest color of its worded links, its font-family; nothing requested,
  nothing written), `watchPageLook` (again when the page restyles its root, the system scheme
  flips, or it has loaded; only while the theme is on), and the color math (`contrast`,
  `readable`, `mix`). `ThemeContext.tsx` `pageTheme(look)`: the surface is the page's background
  at 0.8 (`GLASS`), text the page's, the ink its link color; each is moved until it reads
  (text 4.5:1, ink 3:1; dark is whichever of black or white reads best on the background; links
  with no color get a hot ink). `ThemeName` gains `page` (`PAGE_THEME`; not in `themes`), the
  context `glass`, the root `data-glass` and `--page-font`. `mountPanel.tsx`: under `data-glass`
  surfaces blur and saturate what is behind, are rounded and softly lifted, cards have a thin
  line (a new one an ink bar), and what is read is in the page's font.
- **The rim**: new `src/components/PanelRim.tsx`, a canvas over the panel (no pointer events,
  `aria-hidden`) with a line in the ink; one lap of light when the detected list grows or
  `savedFocus` is set, no frames drawn otherwise, only a brightening with reduced motion.
  `PanelShell.tsx` shows it with the page theme, not with No background.
- **HTML-in-canvas was tried and left out**: in Chrome 153 `layoutsubtree`/`drawElementImage`
  exist only behind Experimental Web Platform features. With the flag a panel-like element
  draws into a canvas and can be distorted; whether clicks line up was not established.
- Tests: `theme-contrast.test.mjs` (the page theme readable on six pages, hostile ones too; it
  takes the page's colors); new `tests/browser-page-theme.mjs` in `test:browser` (background,
  text, ink, font, blur, radius; the rim drawn in the ink and click-through; follows the page
  turning light; another theme has neither).
- The branch merged `main` (4.56.2: a card's changed thumbnail keeps its link) before this went in:
  conflicts in the version files, this file and `TODO.md` only; both entries kept.
## 4.56.2 — 2026-11-13

**Fixed: thumbnails lost the page they link to** (the owner: "getting the Link to value url less
often now since recent updates"). Since 4.46.1 the scan counted the images linking to a page over
every scan, for a lightbox's pictures; so a card whose thumbnail changed between scans (a lazy
loader's placeholder then the real picture, the frames a hover plays) had two images linking to its
page, which made the page "several pictures'" (`sharedLinkPages`): the scan dropped the link of
both for good, and **+** on the page saved the thumbnail without it.

- `GalleryEngine.ts` `scanPage`: several images linking to one page are counted in the scan
  itself (`linkedNow`, as before 4.46.1), and from scan to scan only for pictures shown large
  (`linkedLarge`, `isShownLarge`: at least `PAGE_IMAGE_MIN`'s area and `LARGE_VIEWPORT_SHARE`,
  15%, of the window), which is what a lightbox's picture is and a list's thumbnail is not.
  `linkedFrom` now holds only the shared pages' media (what `unlinked` names).
- Not covered: a list whose cards are that large and change their picture still loses the link,
  as a lightbox would.
- Test: `tests/browser-thumbnail-links.mjs`: a linked thumbnail's `src` changes and the page is
  scanned again; both addresses keep the card's page. Fails on 4.56.1 (both lose it).
  `browser-lightbox.mjs` passes unchanged. README (Saved, the thumbnail's link).

## 4.56.1 — 2026-11-12

**Fixed: a feed carousel's group took in the posts under it** (the owner: a carousel of 3 grouped
as 5, "the group included the 2 posts under it, which were the only 3 posts loaded on the page").
On the home feed, pictures loading after capture started (the feed loads them lazily) came in
through the PerformanceObserver, which put each under the first article in view, the carousel's;
the article scan that read each picture's own post later was dropped as seen already.

- `NetworkInterceptor.ts` `postFor` (was `getPostUrlOrFallback`): the open post; else, for a
  picture the page shows, the post of the article it sits in (`shownPost`, by file name in
  `src`/`currentSrc`/`srcset`); else the playing video's post; else the article in view only when
  it is the only one, else `/feed/`. All but the first two are marked `guessed`. A response body
  (every post the feed loads) is never put under an article: the open post, else `/feed/`, guessed.
- `MediaCollection.ts` `addMedia(…, guessed)`: a file placed by a guess (`guessedKeys`) moves to the
  post a later certain find names (the article scan, `DomScanner`), and the move is published as an
  update of its `postUrl`. `interfaces.ts` `IMediaWriter.addMedia` takes the flag.
- Test: `tests/browser-instagram-feed.mjs` (new, in `test:browser`): a feed of a carousel of three
  and two posts of one, pictures loading after the panel opens; each under its own post, one group
  "3 from one post". Fails on 4.56.0 (all five under the carousel). README (the Instagram list).

## 4.56.0 — 2026-11-12

**Saved items take the link their thumbnail has, or are offered it** (the owner: "if user visits a
page that has a thumbnail that's saved/archived/imported, it will auto find and update the url it
links to, or correct it if it wasn't right", and for a different link "ask softly … a replace arrow
next to the link button, hover and see both on a flyout, the current one designated"). Builds
before saved some pictures with the page found on but not the page linked to.

- **The check** (`ThumbnailSaver.tsx` `useLinkCheck`, on every page of a site turned on, Instagram
  aside): a second after the page last added or changed media (`LINK_CHECK_DELAY_MS`), each
  thumbnail with a link (`thumbnailLinkUrl`) not looked at yet in that state is looked up in the
  saved index the tab holds (`savedItem`, archived too) by its largest size, the size shown and a
  video's poster. A saved one sends `{ type: 'link', id, linkUrl }`, once a tab per item and page.
  A page more than one picture (`imageKey`) of the page links to, or one in `sharedLinkPages`, is
  skipped. Nothing new goes into the page.
- **The library** (`model.ts` `linkedItem`, action `link`): an item with no link takes it and its id
  becomes the page's (`savedId`); one with another link gets `linkSuggestion` (not if it is the one
  declined, `linkDeclined`). `chosen` (the card): the item takes the link, the old one becomes the
  suggestion; choosing the current one declines the other. Refused when the page is another saved
  item's: `applyAction` checks the saved list, `background.ts` `linkTaken` the archive too; archived
  items change in the archive (the `refresh`/`update` path). Both fields are exported and imported
  (`export.ts` `URL_FIELDS`).
- **The card** (`MediaCard.tsx` `LinkChoice`): ⇄ beside **Link ↗** on a saved item with a
  suggestion; hovered, focused or clicked, a box with both links, **● current** and **○ found**,
  **keep** / **use this** (disabled when another saved item has that page). The box is portaled into
  the panel's theme element, `pointerEvents: auto` (the panel's layers let clicks through).
- **Option**: **options → Check saved items' links** (`uiState.ts` `galleryLinkCheck`, on by default;
  `GalleryPanel.tsx`). Its cost is a walk of the page's pictures (as a scan's), at most once a second
  while the page changes, a `WeakMap` of what each was and a set of links per page; no requests.
- **Instagram cards say what they were found on** (`igGroups.ts` `instagramKind`): **Post**, **Reel**,
  **Story**, **Profile** (an account's grid, reels or tagged tab) before the media type on the card
  (`MediaCard.tsx`); a post's group says "from one reel" / "from one story" (`SequenceGroupCard.tsx`).
- Tests: `tests/pairs.test.mjs` (a link taken, offered, switched, declined; refused for another
  item's page and for Instagram), `tests/ig-groups.test.mjs` (`instagramKind`), `tests/browser-link-check.mjs`
  (new, in `test:browser`: the option off takes nothing; an unlinked item and an archived one take their
  link; a wrong link is offered, switched with the card's ⇄ and kept; an album's pictures take none).
  Docs: `README.md` (Saved items' links), `review.md`, `TODO.md`.

## 4.55.0 — 2026-11-10

**A thumbnail and the full picture on the page it links to are paired** (the owner: "if one pic
has a Link to value that matches a later pic's source page, they should get paired up in the UI
and data", and "not only on" that page). Before, they were two items: the thumbnail saved under
its page (`page:…`), the full picture under its file (`file:…`), nothing tying them.

- **Which picture is the thumbnail's** (`src/lib/library/pairs.ts`, new): `imageKey` is a picture's
  site (no subdomain) and its file name less the extension and size words (`_thumb`, `-1600x1200`,
  `@2x`, `w400`…); a name without a digit or under 6 characters is none (`cover.jpg`). `pairUp`
  pairs a linked thumbnail with a picture linking nowhere, found on any page, of its key; or with
  the picture its linked page is about (`pageImage`). Only when that is one picture (one size
  group) for one page: a key two pages' thumbnails share, or two pictures for one page, pair nothing.
- **The picture a page is about** (`GalleryEngine.ts` `pageImageOf`, kept in `pageImages`, sent by
  `GalleryAgent.tsx` as the detected-only `pageImage`): the one picture its `og:image` /
  `twitter:image` names (by address or `imageKey`), else its only picture shown 400 × 300 or larger
  (`PAGE_IMAGE_MIN`) that links to no other page. `pageImage` is not saved, refreshed in or exported
  (`model.ts` `save`, `refresh`; `export.ts`).
- **UI**: `GalleryMediaPreview.tsx` runs `pairUp` over the whole gallery detected list (shown or
  filtered out), then groups as before: a pair shares a `sizeGroup` (`pair:<page>`), so `SizesCard`
  shows the full picture on top (ranked ahead until measured) with the thumbnail under **2 sizes**,
  and the full picture carries the page (`linkUrl`, **Link ↗**). As for any picture of a page, only
  the size saved shows saved (**2 sizes · 1 saved**).
- **Data**: saving the paired full picture lands on the page's item and replaces the thumbnail (as
  another size does). Without the detected list's pairing, `savedIndex.sameImage` (`putSaved`) still
  lands a save on the one saved picture of its `imageKey` when one of the two links to a page and
  the other doesn't: a full picture saved after its thumbnail replaces it; a thumbnail saved after
  its full picture gives that item the page (`linkUrl`, id `page:…`) and keeps the full picture.
  What shows saved is unchanged (`find`, the tabs' index): the full picture never shows saved
  because its thumbnail is.
- Tests: `tests/pairs.test.mjs` (new: keys, pairing by name anywhere and by the page's picture,
  the ambiguous cases left apart, saves in both orders; the saves fail on 4.54.0);
  `tests/browser-pairs.mjs` (new, in `test:browser`: a list and three photo pages, paired by name and
  by `og:image`, a page with two large pictures paired with nothing, the thumbnail then the full
  picture saved as one item).

## 4.54.0 — 2026-11-10

Merge of `claude/project-thread-kadv69` (the saved button's arrow to the open saved list, its
4.52.0, merged on the branch as 4.53.0) into `main` at 4.53.0 (find source on every Instagram card;
Reels tab and stories). Both 4.53.0 entries are kept, the branch's heading naming it. Only
`CHANGELOG.md`, `TODO.md` and the version conflicted; no code. Tests: `npm test` and
`npm run test:browser` on the merged tree.

## 4.53.0 — 2026-11-10

Merge of `claude/project-thread-v0uf9c` (its 4.51.0: find source on every Instagram card; the
Reels tab and stories name the account on the slide showing and place what the page loads ahead
by Instagram's answers) into `main` at 4.52.0 (Instagram grouping; "n detected outside filter").
The branch's 4.51.0 entry is kept below, named. Only `CHANGELOG.md`, `TODO.md` and the version
files conflicted; `package.json` keeps `main`'s and adds `browser-instagram-reels.mjs` to
`test:browser`. Grouping (`igGroups.ts`) goes by each item's `postUrl`, which the Reels tab's
moves (`MediaCollection.notePages`) now set to the reel's own. Fix the merge needed:
`browser-instagram-reels.mjs` reads Instagram's answer before checking the cards, since with
grouping the two reels' videos, found under the reel showing until the answer moves one, are a
single post group whose cards are folded.

## 4.53.0 — 2026-11-10 (claude/project-thread-kadv69)

Merge of `claude/project-thread-kadv69` (the saved button's arrow to the open saved list, 4.52.0)
into `main`, which had `claude/project-thread-hm2lom` (Instagram grouping, merged as 4.52.0): both
4.52.0 entries keep their number, the branch's heading naming it. Only `CHANGELOG.md` and
`TODO.md` needed hands; no code conflicted. Tests: `npm test` and `npm run test:browser` on the
merged tree.

## 4.52.0 — 2026-11-10

Merge of `claude/project-thread-hm2lom` (Instagram grouping, 4.51.0) into `main`, which had
`claude/project-thread-4172ge` ("n detected outside filter", also 4.51.0): both keep their
number, each heading naming its branch. The merge needed `MediaPreviewPanel.tsx` to take both:
the grouped entries (`groupInstagram`) and `NothingShown`'s `outside` (the way out of filters
that hide everything found), and `browser-panel-clarity.mjs`'s new videos-chip part to wait
for the post's group, not a second card. Tests: `npm test` and `npm run test:browser` on the merged tree.

## 4.52.0 — 2026-11-10 (claude/project-thread-kadv69)

**The saved button points to the saved list while it is open** (the owner: "on the saved button
on the main capture panel - add an arrow pointing to the saved panel when its open - sometimes get
the 2 panels mixed up"). Open, **saved 19** reads **saved 19 ←** with the list on the panel's left
(docked right, or floating on the page's right half), **→** with it on the right (docked left,
floating on the left half, docked at the bottom, the extension's window side by side), **↓** in a
narrow extension window where it stacks below. Closed, no arrow. Both panels (Instagram's and the
gallery's) share the toggle.

- `src/components/PanelShell.tsx`: `useFlyoutArrow` (a context with which way the flyouts sit,
  from the same `sideOnRight`, strip and `sideBySide` the layout uses).
- `src/components/Flyout.tsx`: `FlyoutToggle` `pointsToFlyout` adds the arrow while open
  (`data-flyout-arrow`, `aria-hidden`, so the button's name stays "saved n" for tests and readers).
- `src/components/SavedMediaPanel.tsx`: `SavedToggle` sets it; logs and options don't.
- Tests: `tests/browser-saved-flyout.mjs` (no arrow closed; ← docked right, → docked left, each
  matched to where the list really sits; gone again when closed). Fails on 4.51.0.

## 4.51.0 — 2026-11-10 (claude/project-thread-4172ge)

**A list the filters empty offers what they hide** (the owner: "if nothing matches a filter (usually
resolution filter), show a clickable (x detected outside filter), that changes the filter to open
them"). Where the chips (size, **videos**, **this page**) hide all that was found, the empty list
now says "None of the 14 found pass the filters." with a button, **n detected outside filter**: it
sets the nearest chips that show some, n being how many they show, and its tooltip names the change
("Show them: size 480px+"). Nearest first: the size filter lowered one step at a time, only as far
as it must (from Full HD+ to 480px+ for 640 px pictures, not to any size), then the same with
videos off, with this page off, with both. The search field is never loosened for them: when only
the search hides them, the line stays "None of the n found match “…”" with **clear filter**.

- `src/lib/library/filter.ts`: `Chips`, `nearestShowing` (which chips, and how many they show).
- `src/components/FilterChips.tsx`: `useOutsideFilter` (reads and sets `galleryMinSize`, `videosOnly`,
  `thisPageOnly`), `NothingShown` takes `outside`.
- Gallery: `GalleryContext.tsx` `outside` (with the size filter) → `GalleryPanel.tsx` →
  `GalleryMediaPreview.tsx`. Instagram: `CaptureContext.tsx` `outside` (no size filter: it never
  changes the gallery's) → `CapturePanel.tsx` → `MediaPreviewPanel.tsx`.
- Tests: `tests/filter.test.mjs` (new: the order chips are loosened in); `tests/browser-panel-clarity.mjs`
  (videos and Full HD+ hiding the gallery's list, each opened by its button, the size set to 480px+;
  Instagram's videos chip).

## 4.51.0 — 2026-11-10 (claude/project-thread-hm2lom)

**The Instagram list groups a file's renditions, and a post's media** (the owner: "can it batch
ig posts, different resolutions of the same vid, and batch carousel posts together into an
expandable").

- **One file, one entry.** The detected list holds every rendition a tab or a page sent (a
  feed's smaller copy, a post page's larger one, another bitrate): each tab's collection keeps
  the best per post, but the library keeps them all. Now the renditions of a file are one
  entry, the best on top (`getQualityScore`), the others under **n sizes** (`SizesCard`, as
  the gallery's image sizes). A video's renditions share the asset id in `efg`
  (`cdnLookup.ts` `assetKeyOf`, its sound kept apart), an image's its file name
  (`UrlUtils.ts` `getMediaId`).
- **One post, one group.** The files found on the same post's page (`/p/`, `/reel/` and
  `/tv/` of one shortcode are one post; a story's page too) are one entry, **n from one
  post · n videos**, the post's link under it, opened with **expand**: the gallery's group
  card for numbered bursts, given a `postUrl` (`SequenceGroupCard.tsx`: its first slide as
  the cover, the post's link instead of the file names). A post with one file is no group.
- **What can't be grouped**: a file is grouped by the post it was found for (`postUrl`: the
  post open, or on the feed the post its article links to). One found for no post (the
  `/feed/` fallback) stays on its own unless another rendition of it names one. A slide's
  `ig_cache_key` is no help (it names the slide, not the post). A network video found on
  the feed takes the post in view as its post (`NetworkInterceptor.getPostUrlOrFallback`),
  which may be a neighbour's: the group follows it.
- Where: `src/lib/igGroups.ts` (new: `groupInstagram`, `renditionKey`),
  `MediaPreviewPanel.tsx` (renders the entries; the cards remove by address), `MediaCard.tsx`
  (the **n sizes** tooltip no longer says "image"). Display only: what is detected, saved and
  exported is unchanged.
- Tests: `tests/ig-groups.test.mjs` (new: renditions of a video and of an image, a post's
  slides with their renditions where the first was, a feed's files apart, a feed rendition
  joining its post, `/reel/` and `/p/` as one post); `browser-instagram-auto.mjs` checks the
  post's two slides are one group (and opens groups to find a slide);
  `browser-panel-clarity.mjs` waits for the group instead of a second card.

## 4.51.0 — 2026-11-10 (claude/project-thread-v0uf9c)

From an evaluation of how the extension works out an Instagram post from a CDN link (the owner:
"make it so every ig media link card has a button like source post next to it that runs the
script to find its og post, does what it can"; and "make sure IG reels pages and IG stories
pages, both video and photo work well, and it can easily get the right username").

**find source on every Instagram card, photos and videos alike** (`FindSource.tsx`):

- Before, a photo without `ig_cache_key` got a disabled button ("names no post"), and only a
  video could be searched for. Now every Instagram CDN file is searched for by its **media key**
  (`cdnLookup.ts` `mediaKeyOf`: a video's asset, else the picture's file name, which stays the
  same across sizes). A click takes, in order: a detected copy of the same file found for a post
  (the surest: a carousel slide's `ig_cache_key` may name the slide, not its post), the post a
  photo's own address names, else a search (`sourceSearch` now holds media keys).
- **Instagram's answers list pictures and stories too** (`apiVideos` → `apiMedia`): every size of
  `image_versions2`, a carousel's slides under their post, and a story at its own page
  (`/stories/USER/PK/`, from `user.username` and a string `pk` or `id`; a numeric pk past 2^53
  is no page) (`pageOfMedia`). The tap's needle is `_versions` (`API_MEDIA_NEEDLE`, background.ts).
- The tap is set up once while anything is wanted (`CaptureAgent.tsx`): the wanted keys are read
  as each answer comes, so one more find no longer re-taps the page (an answer could slip by).

**A post is one page however it is written** (`youtube.ts` `samePage`): `/p/CODE/`, `/reel/`,
`/reels/`, `/USER/p/CODE/`, `?img_index=2`. re-dl's "this page" (`filter.ts` `isOfPage`,
`ReplaceList.tsx`), re-dl's matches (`model.ts` `freshMatches`) and the Instagram panel's "this
page" (`CaptureContext.tsx`) use it. `pageKey` is unchanged: saved items' ids are made of it.

**Reels tab and stories** (`postDetails.ts`, `PostDetector.ts`, `DomScanner.ts`, `MediaCollection.ts`):

- **The username is the one on the slide showing.** `shownMedia` (the largest media on screen,
  no avatar) and `overlayDetails` (the nearest container around it linking to exactly one
  account, and the time there). A story's account is the one its address names, a highlight's
  the overlay's; before, the first name-and-time on the page could be a neighbouring story's. On
  a reel's page or the Reels tab the overlay names the author when the post's own link doesn't.
  The guess from the page's scripts (the first `"username"`, often the viewer's own) is gone.
- **The Reels tab reads only the reel showing** (`isReelsTab`, `DomScanner.shownReel`), not the
  next reel's video on the page.
- **Instagram's answers place what the page loads ahead** (`MediaCollection.notePages`): on the
  Reels tab and stories the panel reads the page's answers (as it already did for re-dl), and a
  file whose page an answer names goes there, now and when found later; one put under the reel
  showing moves. Files no answer names still go to the page showing (`TODO.md`).

Tests: `cdn-lookup.test.mjs` (pictures, slides, stories in answers; media keys), `youtube.test.mjs`
(`samePage`, `isOfPage` on a reel and a slide), `browser-instagram-api.mjs` (a photo with no
`ig_cache_key` found from an answer at another size), `browser-instagram-story.mjs` (a neighbour
named first), new `browser-instagram-reels.mjs` (overlay name, not the scripts' or the next reel's;
the next reel's video moved to its own reel). The story and reels tests fail on 4.50.0.

## 4.50.0 — 2026-11-10

From the review of the replace flow and the exports at 4.48.1 (the owner: "Exports, pls build the
proposed shape w the reviews changes/observations, and yes 1-6 for the re-dl"). What the review
proposed and this leaves is in `TODO.md` §10.

**Exports: the thumbnail and every size travel with the media.**

- **`thumbnailUrl` is the address the page displayed**, on every item where that is another one
  than its media: the smaller size an `<img>` showed of an image found larger (its `srcset`, the
  file it links to), the picture a full-size address was worked out from, a plain `<video>`'s
  poster. Before, only kvs players, X/Twitter videos and **+** on a video kept one.
  `GalleryEngine.ts`: new `shownAs` (media → shown address, filled in `scanPage` from each image's
  `currentSrc`), `videoThumbnails` filled from `poster` in step 3 (with the video's size when the
  page loaded it, since a card with a poster doesn't load the video to measure it);
  `GalleryAgent.tsx` `publishResults` puts it on the item. Cards still draw an image from its
  own file, which is the one they measure (`MediaCard.tsx`, `SequenceGroupCard.tsx`: the
  thumbnail is drawn for videos only, as before).
- **`sizes`, new, on saved items**: every size the site offered of the image when it was saved or
  last replaced, largest first, `{ url, width?, height? }` (measured where a file was loaded, else
  the width the site tells: new detected-only field `offeredWidth`, from a `srcset`'s `800w`).
  `model.ts` `MediaSize`, `sizesOf` (the detected media of the item's `sizeGroup`), set in `save`
  and `refresh`. Which size is saved is still `mediaUrl`; another size's card still shows unsaved.
- **Exported JSON** carries both, and no longer the detected list's bookkeeping: `detectedAt`,
  `sizeGroup`, `sizeRank`, `offeredWidth`, `shownUrls`, `archived` stay out with `id`, `imported`
  and `replaced` (`export.ts` `exportContent`). **Import** takes `sizes` as it takes the rest of a
  file: web addresses only, measures only when they are positive numbers, 24 at most
  (`sizesFrom`). Older files import as before.
- Not changed: the URL list and the bookmarks file. The review proposed the page link for an item
  that is a thumbnail of a page; nothing tells such an item from a picture that links to its own
  page, and a page address in a URL list would import as media (`TODO.md` §10).

**re-dl, the review's steps 1 to 6** (`ReplaceList.tsx`, rewritten around the same rows):

1. **replace n ready**, one button over the list, replaces every URL a page showed again, each
   with the copy found for it (the same `refresh` a row's button sends, one after another); the
   line over the list counts those ready: "13 to replace · 4 ready · 1 opened". It is the user's
   click (4.32.0). yt-dlp's rows are not in it: each asks the host.
2. **A replacement takes the address the page showed.** With full size preferred (the default)
   the scan lists an address worked out from the shown one (size parameters and thumbnail folders
   dropped); a signed one may not load, and it was what replaced the URL, under a hint saying
   "the URL its page shows now". The engine now keeps the shown addresses beside it (`shownUrls`
   on detected items), and `model.ts` `shownCopy` gives the replacement the shown one: the only
   one, else the one whose query has the most in common with the item's own (`w=800` for an item
   that was `w=800`); when that singles none out, the worked-out address stays and the hint says
   so. A replacement also brings the thumbnail and sizes that load now, and drops the old ones.
3. **Each row says where it stands**, in words beside its button (`[data-stand]`), not only in a
   tooltip: ready, yt-dlp, n candidates (`freshMatches`, new, counts the files of the item's name
   on its page instead of returning nothing), scan this page, not on this page (it was scanned:
   the old hint still said to open and scan it), open its page, opened, no page known. A failure
   is written in the row (`role="alert"`), no longer only the button's color and tooltip.
4. **The list stays on re-dl** when the page shows a saved item (`savedFocus.ts`
   `useOpenSavedOnMatch`): it used to jump to the imported tab while the user was replacing.
5. **Order and reading**: this page's rows under one heading ("this page · n", then "other
   pages") instead of a mark on each; in each part the ready first, then those to find, then the
   replaced. The two page links read **page ↗** and **link ↗**. An address shows without its
   scheme and always with its file name (`CutUrl`: the query gives way first, then the folders).
6. **A page opened from the list is scanned once**, when it has loaded and shows: the row's click
   notes the page (new setting `replaceToScan`, 50 pages at most), and the gallery panel on that
   page scans and takes it off the list (`GalleryAgent.tsx`). It is the user's click that asks for
   it, on a site that is turned on, with the panel there; no other page is scanned on its own.

Tests: `tests/library.test.mjs`, three new (a saved image keeps its thumbnail and sizes and
exports them, and a file's odd sizes are refused; a replacement takes the shown address, with
its thumbnail and sizes; several files of a name are counted). `tests/browser-redl.mjs`, new and
in `npm run test:browser`: the whole of the above in one run, from an import to the exported
JSON. `tests/browser-features.mjs` follows the rows' new words, and no longer presses scan on
the page it opens from the list. `README.md` (Replacing expired URLs, What an item holds).

## 4.49.1 — 2026-11-10

- A test made steadier, nothing in the extension: in the full browser run of 4.49.0,
  `tests/browser-panel-clarity.mjs` stopped once in "the saved count" with a click that timed out
  (every other suite passed; the suite alone passed five times). The part pressed **+** three
  times in a row on "the first card not saved"; on a busy machine a press can come before the
  card just saved redraws, and land on it again, so the "saved 3" it then clicks never shows.
  That cause is the likely one, not a proven one: the failure did not come back to be read. The
  part now waits for the saved count after each press.

## 4.49.0 — 2026-11-09

The owner asked: "make some new themes, on code with the current ones", and "I dont like the
yellow on the midnight theme, maybe a different accent color for that theme".

- **Five new themes**, written the way the others are (`src/context/ThemeContext.tsx`, `themes`,
  each one a `tinted(...)` call: a surface tint, five text colors, four accents and an ink from
  across the color wheel). Light: **sky** (sky blue, scarlet ink `#ff2400`) and **citron**
  (yellow-green, electric violet ink `#8f00ff`). Dark: **plum** (purple, electric lime ink
  `#ccff00`), **lagoon** (teal, coral ink `#ff6b5e`) and **garnet** (deep red, turquoise ink
  `#00e8c6`). The ⋯ menu's Theme list reads `themes`, so they appear there with nothing else
  changed. Fourteen themes now: seven light, seven dark.
- **Midnight's ink is cadmium orange** (`#ff8a00`), not cadmium yellow (`#fff600`): the titles,
  hovered buttons and "this page" marks of that theme. The trigger button a page shows keeps its
  own yellow hover (`mountPanel.tsx`); it is not part of a theme.
- Tests: `tests/theme-contrast.test.mjs` asks for at least 14 themes (every one still has 4.5:1
  text and accents) and, new, that no two themes share an ink. `tests/browser-panel-clarity.mjs`,
  new part "the themes": the menu offers the five, plum paints the panel `rgba(30, 18, 40, 0.97)`
  with lime titles, midnight's titles are `rgb(255, 138, 0)`; it fails on 4.48.1.
- `README.md` (Look) names the fourteen.

## 4.48.1 — 2026-11-09

- A test fix, nothing in the extension: `tests/browser-instagram.mjs` waited for the header's
  count in its old order ("posts · n media"); 4.48.0 put the media first, and the full browser
  run stopped there. 4.48.0 was committed while that run was still going (its own suite and the
  unit tests had passed), so this is the version that passes `npm run test:browser` whole.

## 4.48.0 — 2026-11-09

From a review of 4.47.0, user experience first (the owner asked for it, then: "Start pls"): six
places where the panel said something unclear or untrue. What the review found and didn't build
is in `TODO.md` §9.

- **A group of similar images shows its cover in the extension's window.** `SequenceGroupCard.tsx`
  read `inWindow ? loadsInWindow(cover) : foundOnThisSite(cover, pageUrl) ? <img> : <div>`: in the
  window that is a boolean, which draws nothing, so every group's cover was blank there (since
  4.12.1). The condition is parenthesized.
- **A list the filters empty says so.** The search text is a stored setting every tab shares
  (4.46.0), so a search typed in another tab, or yesterday, left the list reading "No media found.
  Scan a page to collect items." with media found. `FilterChips.tsx` new `NothingShown`: with
  nothing found, each panel's old sentence; with a search, "None of the n found match “text”." and
  **clear filter** (empties the field); otherwise "None of the n found are shown: the filters above
  hide them." `GalleryMediaPreview.tsx` and `MediaPreviewPanel.tsx` take `found` (the gallery's
  `collectedUrls.length`; Instagram's new `found` from `CaptureContext.tsx`).
- **The saved button counts archived items**, as they count as saved (4.40.0): it read 200 with
  2,200 saved. `SavedMediaPanel.tsx` `savedTotal(state)` is the button's number, the flyout's title
  ("Saved (2200, 2000 archived)", was "Saved (200 + 2000 archived)") and **Clear → Everything**'s;
  the tabs are its parts.
- **The header's count starts where the panel's name ends**, not under it (the count sat under
  "Gallery" and "Capture", mostly unreadable). `PanelShell.tsx`: `useWidth` measures the name (the
  script face loads after the first paint) and `countLeft` indents the count past it, inside the
  room the header always kept for the name (`NAME_ROOM`, 52px as before, so a narrow window's
  header wraps no sooner). Where there is no room the count is cut short, or left out. Instagram's
  reads media first ("2 media · 1 posts", `CapturePanel.tsx`): at the panel's default width its end
  is cut.
- **Text keeps 4.5:1 against the panel in every theme.** In the five light themes the muted,
  success, warning, danger and info colors measured 2.9 to 4.4:1 (card details, "saved", "remove",
  the logs' colors). `ThemeContext.tsx`: those values darkened a step, hues kept (midnight's muted
  a step lighter); `themes` is exported for the test.
- **Menus close on Escape, and stay open while a list scrolls under them.** `Dropdown.tsx` closed
  on any scroll inside the panel, and lists scroll themselves as media arrives, so a menu opened
  during a scan shut by itself. Now only a scroll that moves the menu's button closes it. Escape
  (the user's own press) closes the open menu and puts the focus back on its button; the page
  doesn't hear that press (Instagram would close its post).
- Tests: new `tests/theme-contrast.test.mjs` (every theme's text colors on `panelBg`, the hover
  pair too). New `tests/browser-panel-clarity.mjs` in `test:browser`: the count clear of the name
  (gallery in the page and the window, Instagram), both empty-list sentences and **clear filter**
  (gallery, Instagram), a menu open while the list scrolls, Escape, the saved count with two
  archived, a group's cover in the window; each of these ten parts fails on 4.47.0. An eleventh
  holds a 380px window's header to one row (it failed on this release's first try, which padded the
  count instead). `browser-archive.mjs` expects the new title and the button's total.
- Seen once and not explained: `browser-instagram-auto.mjs` timed out waiting for the auto menu's
  item (its line 53) in one full run on 4.47.0, with another browser running beside it; 10 of 10
  alone afterwards. In `review.md`, item 14.

## 4.47.0 — 2026-11-08

- **Instagram's auto is a menu of two** (the owner: its auto meant something else than the
  gallery's). `CapturePanel.tsx`: **scan**, then **auto** as a `Dropdown` (underlined while either
  is on: new `pressed` prop; items take a `title` now) with **Auto-capture** (stepping through
  posts, what auto was) and **Auto-detect** (rescanning as the page adds media, what the gallery's
  auto is). Auto-detect is the new setting `captureAutoDetect` (`uiState.ts`, on by default: as
  before); `CaptureAgent.tsx` hands it to `CaptureEngine.setAutoDetect`, which starts or stops the
  DOM observers (mutation, visibility); off, `NetworkInterceptor` takes no pictures as they load
  (new `detectsPictures`), but videos and sound still (a played stream can't be found by a scan).
- Test: new `tests/browser-instagram-auto.mjs` in `test:browser` (both in the menu, auto-detect
  on and underlined; a slide the page adds detected without scan; off, the next waits for scan;
  off across a reload; auto-capture checks in the menu; fails on 4.46.2).

## 4.46.2 — 2026-11-07

- **Only the search field filters the saved list; "this page" and "videos" are the main list's**
  (the owner: "this page" doesn't apply to the saved list or other lists, just the main pane; by
  "filter" they meant the text search). 4.45.0 had the chips narrow the saved tabs and put this
  page's saved items first; that goes. `SavedMediaPanel.tsx` `useListed(items, text)` keeps what the
  search matches, newest first as saved (`useSavedFilter` gone); re-dl's rows and the archive the
  same (`ArchivedList` takes `text`; `archive.ts` `archivePage(offset, limit, text)`; `background.ts`
  `archiveReply` `page` filters by `text`, `listFilterOf` gone). `filter.ts` keeps `matchesText`,
  `pagesOf`, `isOfPage` (`ListFilter`, `passesFilter` gone); `GalleryContext.tsx` applies **videos**
  and the search itself. The detected lists still show this page's media as the newest (4.45.0).
- Tests: `browser-this-page.mjs` (the saved list newest first, not narrowed by **this page**; the
  search narrows it, × and an emptied field clear it; 4.46.1 narrowed it); `library.test.mjs` (the
  archive's pages by `text`; `matchesText`).

## 4.46.1 — 2026-11-07

- **Pictures a lightbox shows one at a time save on their own** (the owner: saving Dress%20(102)
  marked (103), (104)… saved, only (102) was; unsaving any unsaved them all, saving another took its
  place). The scan files a picture under the page it links to, unless several images link there, but
  counted that per scan: a lightbox shows one picture at a time under the same links (back to the
  album), so each scan gave its one picture the album, and every picture was the saved item
  `page:<album>` (4.45.0's sizes then made saving another replace it). Now:
  - `GalleryEngine.scanPage` counts the images linking to each page over every scan (`linkedFrom`;
    an image's sizes are one, as known at the time): a page several have linked to goes into
    `thumbnailLink.ts` `sharedLinkPages`, and none of them keeps it (`pageLinks`). `engine.unlinked`
    names those media URLs; `clear()` forgets both.
  - The collect names them (`GalleryAgent.tsx` → `LibraryContext.tsx` `useCollectionPublisher`
    `publish(items, resend, unlinked)`, each sent once until a resend), and `model.ts` `collect`
    takes the detected copies' `linkUrl` away (`unlinked`): a link once published stayed, as an
    empty field never replaces one.
  - **+** on the page (`ThumbnailSaver.tsx`) saves a picture whose link is such a page as itself
    (no link, labelled **Save this picture**).
  A picture saved under the album before keeps it (its id `page:…`) and still shows saved by its
  own file; the others don't, and save alongside it.
- Tests: `library.test.mjs` (an unlinked collect: copies lose the link, the saved one still shows
  saved, the other doesn't and saves alongside); new `tests/browser-lightbox.mjs` in `test:browser`
  (a lightbox's 102, 103, 104 under one album link: no link kept, each saved, unsaved and saved again
  alone in the panel, + saves the picture shown as itself and ✓ unsaves it alone; fails on 4.46.0's
  `GalleryEngine`).

## 4.46.0 — 2026-11-07

- **The filter field filters every list, and has a ×** (the owner: the saved list wasn't filtered;
  a × to clear it; cleared input, no filter). New `src/lib/library/filter.ts`: `ListFilter` (text,
  `videosOnly`, `page` while **this page** is on), `matchesText` (the media URL, the link or the
  title contains it, ignoring case; blank or spaces filter nothing), `passesFilter`, and `pagesOf` /
  `isOfPage` (moved from `ReplaceList.tsx`). One field for both panels (`FilterChips.tsx`
  `TextFilter`, now in the Instagram panel too): **×** or Escape empties it. The setting is
  `listFilter` (was `galleryFilter`, which matched the media URL only). It narrows the gallery's
  detected list (`GalleryContext.tsx`), Instagram's (`CaptureContext.tsx`), and every saved tab
  (`SavedMediaPanel.tsx` `useSavedFilter`): saved and imported (`useListed`), re-dl (its rows), and
  the archive, which the worker filters (`archive.ts` `archivePage(…, filter)`, `background.ts`
  `archiveReply` `page` with `listFilterOf`), its pages and **more** counting what matches, the pulled
  up rows filtered too. Each says "n of m shown: filtered" (`FilteredNote`). The size select stays
  the detected list's.
- **+ on the page shows ✓ only for the size it saves** (the owner: double-check saving sizes): an
  image offering several sizes is asked about as one of them (`ThumbnailSaver.tsx` `thumbnailMedia`
  gives it a `sizeGroup`, so `model.ts` `isOneSize` holds), so with a smaller size saved from the
  panel, + shows + and saves the largest in its place. Before, + showed ✓ while the panel showed the
  largest unsaved.
- **n sizes says when a size under it is the one saved**: "3 sizes · 1 saved" (`SizesCard.tsx`,
  `MediaCard.tsx` `otherSizeSaved`), so a closed stack whose top isn't saved doesn't read as unsaved.
- Archived items keep their saved state per size (4.45.0's archive index flag 8), now tested: the
  size saved shows saved from the archive, another doesn't, and saving another brings the item back
  in that size.
- Tests: `library.test.mjs` (archived sizes, and the archive's pages filtered: fails on 4.45.1;
  the filters themselves); `browser-this-page.mjs` (the field filters the detected and saved lists,
  × and an emptied field clear it, "None match the filters"); `browser-image-sizes.mjs` ("3 sizes ·
  1 saved", then + on the page saves the largest in place of the smallest: fails on 4.45.1's
  `ThumbnailSaver`); `browser-archive.mjs` (the field filters the archived tab, × restores it).

## 4.45.1 — 2026-11-07

- **A tab shown again, or back on a page, lists that page's media again; so does every scan**
  (the owner: tabs visited before showed nothing under **this page**, and on Instagram no **+**,
  until reloaded). The detected list keeps the newest `MAX_DETECTED` (2000), and media found again
  keeps its first place, so a page found long ago was the first to drop out; the tab's publisher
  (`LibraryContext.tsx` `useCollectionPublisher`) only ever sent what it had not sent before, so
  nothing brought it back but a reload. On Instagram the **+** of a post reads the post's detected
  media (`ThumbnailSaver.tsx` `captured`), so a playing reel had none either. Now:
  - the publisher sends its whole snapshot again, as new, when the tab is shown again
    (`visibilitychange`) or moves to another page (`useCurrentPage`), and on **scan**
    (`publish(items, resend)`: `GalleryAgent.tsx` `scanAndPublish(manual)`, `CaptureAgent.tsx` `scan`);
  - `model.ts` `collect`: a collect that changes nothing returns the state (no revision, nothing sent
    to tabs), so sending again costs a message; the list past 2000 drops its oldest but never what
    the collect itself sent (`capDetected`);
  - each collect names the clear it comes after (`epoch`, the library's `detectedEpoch` when the tab
    read it or took its last clear): a tab hidden through a **clear** elsewhere, sending all it found
    when shown, adds nothing back (it may still fill in details of what is listed).
- Tests: `library.test.mjs` (a page's media sent again with something new survives the cap, keeping
  its place; a collect of what is held changes nothing; a stale epoch adds nothing; the first two fail
  on 4.45.0); `browser-this-page.mjs` (2,000 other items push the page's media out: **scan** brings
  it back, then moving to another address and back does; fails on 4.45.0).

## 4.45.0 — 2026-11-07

- **Saving a thumbnail no longer marks the picture's other sizes saved** (the owner: a thumbnail
  saved, its full size on its page showed saved, and all 3 sizes in **n sizes** showed saved while
  the saved list held the smallest; it took unsave and save again). A picture linking to a page is
  saved under the page's id (`page:…`, unchanged: one item per page), and every file linking there
  matched it. Now one size of a picture asked about (`model.ts` `isOneSize`: one of an image's
  sizes, `sizeGroup`, or shown on the page it links to) matches a saved plain picture of the page
  (`isSizeOfPage`: linked, not a video, no `directUrls`/`audioUrl`, not imported) only in the same
  file (`isSameSize`), in `savedIndex.find` and in the index tabs use (`indexLookup`; archive entry
  flag 8). Another listing's thumbnail of the page (no `sizeGroup`, found elsewhere) still matches,
  so a video's thumbnails stay one item (`browser-features.mjs` /again).
- **Saving another size replaces the saved one** (upgrade, not alongside: one item per page, as the
  saved list shows): `putSaved` lands a save by id first (`savedIndex.withId`), and `save` drops the
  old file's `width`, `height`, `thumbnailUrl` when the file changes (`withoutFileFields`).
- **The page the tab shows comes as the newest** in both detected lists, with **this page** off
  (`currentPage.ts` `thisPageLast`, `GalleryContext.tsx`, `CaptureContext.tsx`; `GalleryMediaPreview`
  now keeps the order it is given, it re-read `state.detected`'s). The lists are pinned to the newest end.
- **this page** and **videos** narrow the saved list too (saved and imported tabs), with "n of m
  shown"; unfiltered, the page's saved items come first (`SavedMediaPanel.tsx` `useListed`; `pagesOf`
  exported from `ReplaceList.tsx`). The exp menu still exports the whole tab; choosing items to export
  offers those shown.
- Tests: `library.test.mjs` (sizes of a picture of a page: only the saved size matches, in the items
  and the index; another listing's thumbnail does; another size saved replaces it without its
  measures; a resolved video thumbnail matches any file; fails on 4.44.0); `browser-image-sizes.mjs`
  (the 3 sizes' save buttons, then saving the smallest; fails on 4.44.0 with all 3 saved);
  `browser-this-page.mjs` (this page's media last in the detected list; the saved list this page's
  first, narrowed by **this page** with "1 of 2 shown").

## 4.44.0 — 2026-11-07

- **Tabs without a panel hold the saved list's index, not its items** (the owner chose it: tabs
  shouldn't each grow with the saved list). Only a document that shows the panel holds the
  saved and blocked items: the extension's window, or the panel open in the page while that tab
  is the one shown (`LibraryContext.tsx` `useShowsPanel`; `mountPanel.tsx` tells the window's
  provider `items`). Every other tab asks with `lite: true` and is sent the library with
  `saved` and `blocked` empty, plus `index` (new `src/lib/library/tabIndex.ts` `TabIndex`: the
  saved items' entries as the archive's index has them (hashes, no URLs), Instagram items by
  post, the blocked URLs' hashes, the imported video assets re-dl waits for), again only with
  a change that touches them (`background.ts` `syncReply`, `LEAVES_INDEX`). A replayed save
  doesn't fill the lists back in (they stay empty). The lookups tabs use are one interface over
  either (`lookupsOfState`, `lookupsOfIndex`: `savedItem`, `savedOfPost`, `untitledFor`,
  `isBlocked`, `importedAssets`), now read by `ThumbnailSaver.tsx` (✓, titles from linked
  pages), `CaptureAgent.tsx` and `GalleryAgent.tsx`. A tab names a saved item by its stand-in id
  (`SAVED_ID` and the id's hash), which the worker turns back (`withOwnId`). The panel opened, or
  the tab shown again, reads the items; closed or hidden, the index again. `model.ts`: the
  archive's index lookup is `indexLookup` with a prefix; an entry's flag 4 marks an item linking
  to a page whose own title it hasn't taken.
- **Collects are logged without what they block**, and **an archive with the count it leaves**
  (`archive` takes an optional `archived`, `model.ts`), so a tab replaying them without the
  saved and blocked items keeps the same detected list and archive count (`background.ts` `apply`).
- **The panel in the page is drawn in the tab shown only** (`App.tsx`, `GalleryApp.tsx`, new
  `src/lib/pageVisible.ts`): "panel open" is still one setting for every tab, but a background
  tab takes its panel down and draws it again when shown, a moment later.
- Measured: with 1,500 saved (1.2 KB captions) and 5,000 blocked, a tab without a panel gains
  2.1 MB from the extension, against 4.4 MB on 4.43.0.
- Tests: `library.test.mjs` (a tab without a panel: no items, an index naming no URL, the same
  answers as the items, a title and a removal through stand-in ids, no index for a collect, a
  blocked item left out of the logged collect; fails on 4.43.0's worker; the archive count of a
  tab replaying a lowered Archive past, which fails on 4.43.0's reducer); new
  `tests/browser-tab-index.mjs` in `test:browser` (✓, + and removal from a tab without a panel,
  the panel opened there holds the items, closed it goes back; the heap with 1,500 saved under
  3 MB, which fails on 4.43.0 at 4.4 MB). Headless Chromium never hides a tab, so a panel taken
  down in a background tab isn't tested in the browser.

## 4.43.0 — 2026-11-07

- **Cards let go of their media once far off screen** (the owner: tabs reached 500 MB and froze
  with 2,200 saved). `src/lib/useNearViewport.ts` was one-way: a card that had come near the
  screen kept its `<img>` or `<video>` for good, so scrolling a long saved or detected list held
  every full-size picture and a media player per video. It now follows the card both ways
  (`isIntersecting`, 600px `rootMargin` and `scrollMargin`, the latter so the lists' own scroll
  boxes count), and `MediaCard.tsx` shows media only while near. Card thumbnails decode off the
  main thread (`decoding="async"`). Measured with 60 saved 720p videos scrolled end to end: the
  tab's process 473 MB before, 293 MB after (48 players held against 11). Chrome purges decoded
  pictures under memory pressure, but not video players.
- **Preact in place of React**: `vite.config.ts` aliases `react`, `react-dom`, `react-dom/client`
  and the JSX runtimes to `preact/compat` (new dependency `preact` 10). The components are
  unchanged. Every bundle is about 120 KB smaller: `content.js` 342→222 KB, `gallery-content.js`
  323→202 KB, `panel.js` 247→126 KB.
- **A late archive read no longer brings back a pulled-out item**: `SavedMediaPanel.tsx`
  `ArchivedList` drops an `archiveItemsOf` answer once a newer read started (the archive changed
  meanwhile), which left a pulled-out item listed under **On pages lately** at times.
  `browser-saved-focus.mjs` waits for the list to go instead of checking at once.
- Tests: new `tests/browser-card-media.mjs` in `test:browser` (no React in the bundles; 120 saved
  cards scrolled end to end hold fewer than 40 pictures, and the top card shows its picture again
  when scrolled back; it fails on 4.42.0 with 76 held).

## 4.42.0 — 2026-11-06

- **Archive past 200** (the owner asked for smaller saved caps): `model.ts` `ARCHIVE_CHOICES` gains
  200 (keeps two thirds, 133), beside 500, 1000, 1500 (the default), 2500, 5000 and never. The
  saved list's **exp → Archive past** lists it; `archiveAtOf` accepts it. README updated.
- Tests: `library.test.mjs` (200 is a choice; fails on 4.41.0, where it fell back to the default);
  `browser-archive.mjs` lowers to 200 (saved 133) instead of 500.

## 4.41.0 — 2026-11-06

- **Archived items pages show are pulled up, still archived, and the user pulls out each**
  (the owner asked). New setting `archiveSurfaced` (`uiState.ts`, stored: every tab's archived
  tab agrees): `savedFocus.ts` puts the archived matches first (`SURFACED_KEPT` 100).
  `SavedMediaPanel.tsx` `ArchivedList`: **On pages lately (n)** at the top (op `items`, in the
  order shown; ones pulled out or removed meanwhile drop off), each row **pull out** (`restore`)
  and **×** (dismiss: stays archived), **pull these out**, **dismiss all**; those just shown are
  marked until a click elsewhere, the rest stay pulled up. Rows' **restore** is **pull out**
  (aria-label "Pull out to saved"), **restore all** is **pull all out**.
- **Nothing pulls an archived item out but the user**: `background.ts`: `refresh`/`update` of an
  archived item (yt-dlp from its card, find source) runs the saved list's own rules on the item
  alone and keeps the result in the archive (`updatedInArchive`, written with the batch); new
  action `archiveTouched` (`model.ts`) bumps `archiveVersion`, so tabs read the index again.
- Tests: `library.test.mjs` (new URLs stay in the archive, the index finds the new one, pulled out
  with them); `browser-saved-focus.mjs` (pulled up under On pages lately, still archived after the
  mark goes, pulled out to the saved list and off the list; fails on 4.40.0); `browser-archive.mjs`
  (the new button names).

## 4.40.0 — 2026-11-06

- **"Already saved" counts archived items** (the owner: it definitely should). Tabs don't hold
  the archive, so the worker gives them its index: `model.ts` `archiveIndexOf` (per item the
  hashes, `hashKey` (cyrb53, base 36), of its id, its file (`itemKey`) and its URLs, and flags:
  links to a page, from a file) and `archivedLookup`, which matches as `savedIndex.find` does
  and returns a stand-in (the item asked about, `id` `ARCHIVED_ID` + the id's hash,
  `archived: true`). `LibraryContext.tsx` reads it (`archive.ts` `archiveIndex`, op `index`)
  whenever the new `archiveVersion` changes (bumped by every change to the archive) and
  `savedItem` looks there after the saved list: cards say **saved**, the overlay's + and
  +new (`GalleryContext.tsx` now uses `savedItem`) skip them, and `savedFocus.ts` opens the
  archived tab, where `ArchivedList` shows the items named (op `items`) on top, marked
  (`data-marked`), until a click elsewhere (`useMarksUntilClickAway`, now shared with
  `SavedList`). `background.ts` takes the stand-in ids (`ownId`): `unsave` of an archived item
  takes it out of the archive (`archived` left, set by the worker), `restore` restores it, and
  `refresh`/`update` restore it first.
- Tests: `library.test.mjs` (the index has only hashes and finds by id, file (not across
  linked pages) and a bare URL; the worker's index and items, unsave out of the archive, a
  refresh bringing one back); `browser-saved-focus.mjs` (an archived item on the page: its card
  saved, the archived tab open on it marked, removed from its card; fails on 4.39.0).

## 4.39.0 — 2026-11-06

- **Items from files go straight to the archive, but re-dl's** (the owner asked). `model.ts`
  `toArchive(state, at, forReplacing)` archives every imported item at once unless
  `forReplacing` keeps it; `background.ts` passes `expiredUrl` with re-dl's keywords
  (`replaceKeywords`, read and watched like `archiveAt`), so an item whose URL contains a
  keyword stays in every tab, for re-dl to list and pages to replace. New keywords restore the
  archived imports they name and archive those no longer named; the worker also looks once per
  start (`archiveChecked`), so imports from before go. An archived import imported again comes
  back, merges and goes back, staying one. `clearSaved` gets `archived` (left after the worker
  takes the archived imports out too: `dropped`); the archive write keeps a restored item that
  was archived again in the same batch, and a Clear takes only what was archived before it.
  `SavedMediaPanel.tsx`: an import says how many went to the archive and how many to re-dl, and
  shows that tab; each tab's export carries its archived items (`withArchive`: saved, imported,
  all); archived rows say **from a file**; the imported tab says where the others are.
- **Restored, an item from a file is saved**: `restore` asked by a tab drops `imported` (else the
  import rule would send it straight back); the worker's keyword restores keep it
  (`keepImported`). The archived tab has **restore all** (a backup imported, say: a file that
  holds a saved item's URLs marks it imported, as before, so it goes to the archive too).
- **A page showing a saved item opens the saved list on it** (the owner asked). New
  `src/lib/savedFocus.ts` `useOpenSavedOnMatch`, in `GalleryContext.tsx` and
  `CaptureContext.tsx` (whose "this page" rule is now `onThisPage`): media newly found on this
  page that the saved lookup matches (its address, or the same file under a new signature, as
  the card's **saved**) opens the saved list on its tab and sets `savedFocus` (a new UI key set
  for this document only, never stored). `SavedList` scrolls to it, marks it (`card--new`) until a
  user's click elsewhere (a `pointerdown` listener on the window only while marked, `isTrusted`
  only; a click on the marked card keeps it), and shows **↑ latest** once scrolled down
  (`LATEST_MARGIN`), back to the top. Saving from the detected list opens nothing.
- Tests: `library.test.mjs` (imports archived but what a keyword names; new keywords swap them;
  an archived import imported again stays one; Clear imported takes the archived ones; the
  archiving test no longer imports); `browser-features.mjs` (keywords naming all six keep their
  cards; narrowed, five go to the archive); new `tests/browser-saved-focus.mjs` in `test:browser`
  (scrolled to and marked, kept by a click on it, cleared by one on the page, ↑ latest, saving
  opens nothing; fails on 4.38.0); `browser-image-sizes.mjs` counts the detected list's cards only
  (the saved list now opens on what + saved there) and checks it opened; `browser-youtube.mjs`
  keeps its imported video live with a re-dl keyword; `browser-archive.mjs` restores all with
  **never** set, and finds **Restore** by its exact name.

## 4.38.0 — 2026-11-06

- **How many saved items to keep before archiving is a setting** (the owner: a dropdown,
  not a change in code). **exp → Archive past** (the saved list menu's footer,
  `SavedMediaPanel.tsx`): never, 500, 1000, 1500 (default), 2500, 5000. New setting
  `archiveAt` (`uiState.ts`); `model.ts` `ARCHIVE_CHOICES`, `archiveLimits(at)` (keeps two
  thirds, `at` × 2 KB as JSON), `archiveAtOf` (only a choice counts; anything else, which a
  page could not write but a stale build might, is the default), `toArchive(state, at)`.
  `background.ts`: reads it (`archiveAtNow`) and, when it changes, archives at once
  (`applyOwn`); `flush` now puts every `archive` action's items in the archive, its own or
  the setting's. The archived tab says where the setting is.
- Tests: `library.test.mjs` (600 saved stay at the default; 500 archives down to 333 at once;
  never archives none of 2,333; a value that is no choice is the default; the fake chrome has
  `storage.onChanged`); `browser-archive.mjs` (the menu shows 1500; choosing 500 leaves 333).

## 4.37.0 — 2026-11-06

- **A large saved list is archived, so pages stay fast** (the owner: with many items every
  page slowed down). Every tab holds the saved list and each card looked it up, so cost grew
  with it (review.md P3, P4, P6, M4). `model.ts`: `ARCHIVE_AT` 1500 items or `ARCHIVE_BYTES`
  3 MB; `toArchive` picks the oldest `archivable` (not imported, not replaced-unexported)
  down to `ARCHIVE_KEEP` 1000; actions `archive` (ids out of `saved`, `archived` count up)
  and `restore` (a tab asks with `ids`, the worker turns it into `items`, so every tab's copy
  stays the same); `clearSaved` (everything) zeroes `archived`. `background.ts` `flush`: after a
  change to the saved list it archives; a `save`/`import` of an archived item restores it first;
  the archive (`store.ts` `loadArchive`/`saveArchive`, its own IndexedDB key) is written with
  new items before the library leaves them out, and loses restored ones only after the library
  has them, so a failed write loses none. New read-only channel `media-archive`
  (`archiveReply`: a page, all, backups, a backup); `src/lib/library/archive.ts` asks it.
  `SavedMediaPanel.tsx`: tab **archived**, shown once anything is archived (`ArchivedList`: text rows, 50 a page, **restore**,
  no media loaded); the saved tab's and Everything's exports fetch the archive and include it;
  the title and Clear count it. `uiState.ts` `SavedTab` has `archived`.
- **The saved lookup is built once** per change of the saved list, in `LibraryProvider`
  (`savedItem`), not once per card that asks (review.md P4: 6.3 ms each at 5,000 saved).
- **Updates keep the saved list, with a backup** (the owner asked). `background.ts`
  `loadOnce`: when the version that last wrote the library (`libraryBuiltWith` in
  chrome.storage) is not this one, it keeps a copy (`store.ts` `saveBackups`: saved, archive,
  blocked; `BACKUPS_KEPT` 3) before the first write, and writes nothing if it can't;
  `libraryNow` loads once however many ask. **exp → Backups** downloads one as JSON, to import.
  `manifest.json`: `unlimitedStorage` (no quota for the library; no warning shown).
- Tests: `library.test.mjs` (archiving, reading, saving and restoring back, a failed write
  losing nothing, clear; backups per version, three kept, no write without one; the fake store
  has the archive and backups); new `tests/browser-archive.mjs` in `test:browser` (1500 saved
  and one more: 1000 shown, 501 archived, text rows without their media, restore, the export
  carries all 1501, the backup in the menu).

## 4.36.0 — 2026-11-06

- **A press of scan makes what it found the newest batch, seen before or not** (the owner:
  with Auto on, scan should bring up what it finds and passes the filter, new or not). Auto
  had found it all already, so a scan found nothing new and nothing was outlined, nor
  saved by **+new**/Ctrl+Space. `GalleryAgent.tsx`: `scan` (the button only, not Auto's
  scans) publishes `scanned` ({ count, urls }: the engine's `lastScanUrls`, everything the
  scan found on the page); `GalleryContext.tsx` makes those the newest batch, and what is
  published just after joins it. The filters still decide what shows and what +new saves.
  Auto's own scans mark only what is new, as before. `panel.tsx`: the detached stand-in has it.
- Test: new `tests/browser-scan-newest.mjs` in `test:browser` (Auto marks only a new image;
  scan marks all four; filtered, two show outlined and +new saves those two; fails on 4.35.0).

## 4.35.0 — 2026-11-06

- **An image's stack shows its largest on top** (the owner: an 828 × 828 on top, a
  1920 × 1920 among its 3 sizes). Sizes were ranked only by the width the site tells
  (`GalleryEngine.groupBySize`): one it tells no width of (the full size guessed by dropping
  `w=`/`size=`, a lazy loader's `data-src`) went last, and it is often the largest; the sizes
  cards measured never re-ranked them. Now `imageSizes.ts` `groupSizes` orders the measured
  sizes by their pixels among the places they hold (`largestFirst`; one not measured yet
  keeps the site's place, equal ones the site's order), and `SizesCard.tsx`
  `useMeasureSizes` measures a stack's unmeasured sizes (up to 8, each once per page) when
  it nears the screen, loaded as a card loads its media: only on the site it was found on, or
  in the extension's window without the Referer and nothing local. What is saved follows
  (+new saves the first size). Stacks are keyed by their image (`sizeGroup`), so one stays
  open when its top changes (`GalleryMediaPreview.tsx`, `SequenceGroupCard.tsx`).
- Tests: `image-sizes.test.mjs` (measured by pixels; unmeasured keeps its place; ties);
  `browser-image-sizes.mjs`: srcset 640w/828w and a `data-src` really 1920 × 1920 shows and
  saves the 1920 on top (fails on 4.34.0).

## 4.34.0 — 2026-11-06

- **Instagram stories: their pictures are detected** (the owner: story videos were, story
  images not). A story's page names no post and its picture is in no `<article>`, so the
  DOM scan took nothing, and the resource watcher misses it: the viewer preloads stories
  and shows them from the cache. Now the story's own address is its page
  (`postUrl.ts` `storyUrlFromPath`, `isStoryUrl`; `PostDetector.getCurrentPostUrl`), and
  `DomScanner.scanStory` takes the largest visible CDN picture that is no profile picture
  (`/t51.*-19/`). The stories the viewer shows beside it are left out: on a story the
  resource watcher (`NetworkInterceptor`'s observer) and `scanPerformanceEntries` take no
  pictures. Story videos keep coming from the network, now for the story's page.
- **A story's account and time from its overlay** (the owner: the name at its top left links
  to the account): `postDetails.ts` `extractStoryDetails` finds the profile link (`/USER/`,
  not Instagram's own pages) around the story's `time[datetime]`; a highlight's address names
  no account, a story's is the fallback. `MediaCard.tsx`: **Profile ↗** for an Instagram item
  with an account (only a link, not the item's `linkUrl`, which would offer yt-dlp on the profile).
- `cdnLookup.ts`: a story picture's `ig_cache_key` is a story's id, so `postUrlFromCdn`
  names no post for a `STORY` `vencode_tag`; `isInstagramPost` counts a story's page.
- Tests: `cdn-lookup.test.mjs` (story pages, highlights, the owner's story picture names no
  post); new `tests/browser-instagram-story.mjs` in `test:browser` (a highlight: only its
  picture, for its page, `@someone`, Profile ↗, its date; fails on 4.33.0: nothing detected).

## 4.33.0 — 2026-11-06

- **find source on a card** (the owner asked: a button next to Source post, audio and the
  rest, for cdninstagram links with no source). New `src/components/FindSource.tsx`,
  shown by `MediaCard.tsx` when `needsSource` (an Instagram CDN file, `isInstagramCdn`,
  whose `postUrl` is no post, `isInstagramPost`; both in `cdnLookup.ts`). A photo's post
  comes from `postUrlFromCdn`; a video's asset key goes on the new shared UI setting
  `sourceSearch` (`uiState.ts`), which `CaptureAgent.tsx` adds to the assets it reads
  Instagram's API answers for (4.32.0's tap, the same guards); `SourceWatch`, mounted only
  while searching, takes the post of the first detected rendition of that asset on a post.
  A saved item keeps the post (`refresh` with `postUrl`) when it had no page or only an
  Instagram feed/profile (`takesPost`); a page of another site stays, the link is shown.
- `MediaCard.tsx`: no **Source post ↗** for a bare URL (its page was its own file).
- Tests: `cdn-lookup.test.mjs` (`isInstagramCdn`, `isInstagramPost`);
  `browser-instagram-api.mjs` (a photo's post at once; a video's searched, found from the
  page's answer; both kept on the saved items).

## 4.32.0 — 2026-11-06

- **re-dl finds a saved reel's post from Instagram's own answers** (the owner: the
  extension reads network responses, so it can look the asset id up itself). A video's
  CDN address names no post; Instagram's API answers (a grid, the Reels tab, a post) list
  each post's `code` with its `video_versions`, whose `efg` carries the same asset id.
  While the Instagram panel is open and a saved item from a file has a video asset id,
  the tab's API answers that list videos are read; a video whose asset is one of those is
  added to the detected list for its post, and **replace** turns green. Nothing else from
  the answers is taken, and the replacement is still the user's click.
- **Why a page-world script:** the Instagram engine's `fetch`/XHR wrapping
  (`NetworkInterceptor`) runs in the content script's isolated world, whose `fetch` is its
  own, so it never saw the page's answers (its "Network Body" path only sees the content
  script's requests; left as it was).
- **browser-guard `pageResponses`** (new, reusable): `listenForPageResponses(channel, onText)`
  picks a one-off event name (`tapName`, 20 random letters: rule 2.5) and asks the worker;
  `injectPageResponseTap(sender, name, needle, maxLength, allowed)` injects
  `tapPageResponses` with `chrome.scripting.executeScript` into the asking frame only
  (`sender.tab`, `sender.frameId`), only for a tap name and when `allowed` (the worker: an
  `instagram.com` host turned on). The tap wraps `fetch` (JSON only) and XHR, hands on
  answers holding `needle` up to `maxLength`, and puts both back on the stop event; the
  stop runs when the panel closes or nothing waits any more. RULES.md 1.1b and 3.5,
  PENTEST.md §2, review.md (2026-11-06).
- Instagram side: `cdnLookup.ts` `apiVideos(text)` (each media object's first video
  version and post; only https `cdninstagram.com`/`fbcdn.net` addresses and shortcode
  letters are kept, depth capped), `assetKeyOf(url)` (asset id; a sound stream's as
  `:audio`), `API_VIDEOS_NEEDLE`/`API_VIDEOS_MAX_LENGTH`. `CaptureAgent.tsx` taps while
  `panelOpen` and an imported saved item has an asset key; `CaptureEngine.addMedia`.
  `background.ts`: the `instagram-api-tap` listener.
- `model.ts` `freshLookup`: after the page lookups, a detected rendition of the same asset
  (`sameAsset`): the highest bitrate, only when every rendition is of one post; an item
  without a page takes the copy's post, one with a page keeps its own.
- Fix: a Reel's `vencode_tag` is in capitals (`…INSTAGRAM.CLIPS…`): `cdnVideoHint` reads
  it case-insensitively (the `ig_cdn_lookup.py` script has the same miss).
- Tests: `cdn-lookup.test.mjs` (asset keys; `apiVideos`: carousel, reel, other hosts,
  plain http, bad codes, streamed lines); `library.test.mjs` (a bare reel replaced by the
  best rendition of its asset, not the sound; two posts, none); new
  `tests/browser-instagram-api.mjs` in `test:browser`: the page's `fetch` stays native while
  nothing waits, is tapped while a reel waits, its answer makes replace ready (the other
  post's video is not taken), and is put back once replaced (fails on 4.31.0).

## 4.31.0 — 2026-11-06

- **re-dl: a photo's CDN address names its page; a video's address says what it can**
  (the owner's ask, from the `ig-cdn-to-post-url.py` and `ig_cdn_lookup.py` scripts).
  New `src/lib/cdnLookup.ts`, no network: `postUrlFromCdn` decodes a photo's
  `ig_cache_key` (base64 of the media id, converted to the shortcode with `BigInt`, the
  id is past 2^53) into `instagram.com/p/<code>/`; `cdnVideoHint` reads a video's `efg`
  (asset id, length, Reel, loose posting window from `asset_age_days` and `oe`). Videos
  carry no post id, and the `oh=` signature forbids editing the address.
- `ReplaceList.tsx`: an item with no page of its own now gets the page its address names
  (last in `pagesOf`, so it also ranks first on that page, and as the ↗ link); a video
  with no page shows the hint in the replace button's tooltip. The account search of
  `ig_cdn_lookup.py` (instaloader, logged-in requests to Instagram) is not part of the
  extension: it would send requests the owner's rules forbid.
- Test: `tests/cdn-lookup.test.mjs` (the shortcode of the scripts' example,
  `DZeEH5Hs19_`; no id, no post; the video hint).

## 4.30.1 — 2026-10-30

- **No background: an open menu's elements are outlined in white** (the owner asked), so
  they read apart from the panel's words behind them: a 1px white ring around each
  element on the accent, and a white outline on text without a box (the script
  headings). `mountPanel.tsx`, rules under `[data-theme-root][data-clear] .menu`.
  Test: `browser-clicks.mjs` (a menu item's ring is white).

## 4.30.0 — 2026-10-30

- **No background: a wheel over a list's gaps scrolls the list** (the owner: with many
  detected items, scrolling needed the pointer on a thumbnail). The gaps stay the page's
  for clicks. `mountPanel.tsx`: a capture `wheel` listener (trusted only, not Ctrl+wheel,
  not over what the extension draws, only in that mode) finds the innermost panel list
  under the pointer that can still scroll that way (`scrollListAt`) and scrolls it,
  stopping the page's own scroll; at the list's end the page scrolls as before.
- Test: `browser-clicks.mjs` wheels over a gap in the detected list (fails on 4.29.0).

## 4.29.0 — 2026-10-30

- **`main` merges the `work` branch**, on the owner's request. Both built No background's
  click-through, handle and grip side by side, each numbered 4.28.0 (entries below, the
  `work` one named). `main`'s implementation stands (`mountPanel.tsx`'s pointer rules,
  `PanelShell.tsx`'s absolute handle at the top); from `work` it takes the titles
  **Drag panel** / **Resize panel** on the handle and grip, and its test checks in
  `browser-clicks.mjs`: one visible grip and no invisible resize edge in every dock, the
  wheel scrolling a list over its items, and the grip resizing the panel.

## 4.28.0 — 2026-10-30

- **No background lets the page have the empty parts** (the owner's ask, 4.27.0's open
  question): in that mode only what is drawn takes a click (words, controls, fields,
  pictures, svgs); the panel's empty areas, header space and gaps are the page's. Wheel
  scrolling over lists still works; dragging a scrollbar does not.
  - A **visible handle** at the top of the panel (`data-drag-handle`, `PanelShell.tsx`,
    drawn on the accent) moves it; the header's empty space no longer can.
  - The invisible resize edges would take the page's clicks, so one visible **grip**
    (`data-resize-grip`, `CLEAR_GRIP`) resizes instead, at the corner facing the page.
  - `mountPanel.tsx`: `:where([data-theme-root][data-clear]) *` is `pointer-events:
    none`, drawn things `auto`, both at zero specificity, so browser-guard's Ctrl
    see-through (which has more) still lets clicks through everything drawn too.
- Test: `browser-clicks.mjs` (an empty part of the panel is the page's, the handle takes
  the click and a drag from it floats the panel).
- Not looked at in a real browser yet: only screenshots of 4.27.0's look exist; the
  handle's and grip's placement over the different docks and the extension window
  (which has neither: it has no move or resize) want an eye.

## 4.28.0 — 2026-10-28 (work)

- **No background: click through empty space.** Shared styles in `mountPanel.tsx`
  make only drawn text, fields, controls and media take clicks. Ctrl still overrides
  them. Wheel scrolling over list items remains; scrollbar tracks let clicks through.
- `PanelShell.tsx`: visible top drag handle and one visible resize grip (bottom-left
  docked right, bottom-right docked left or floating, top bar docked bottom). The
  invisible resize edges remain only in normal mode. No handles in the extension window.
- `browser-clicks.mjs` checks real page clicks in empty space, controls, Ctrl,
  dragging, resizing and reload persistence. README and TODO describe the behavior.

## 4.27.0 — 2026-10-29

- **⋯ → No background** (the owner asked): every surface of the panel goes (the panel,
  flyouts, menus, cards: no background, frame or shadow) and what holds only text
  (words, buttons, counts, captions, fields) floats on the theme's accent (`--ink`,
  text `--on-ink`), as wide as its words, so it reads apart from the site's own UI.
  Text among other elements glows in the accent; elements with a color of their own
  keep it; a hovered or focused control inverts (`--on-ink` behind `--ink`); the
  just-found mark stays, the watermark goes. Pure CSS in `mountPanel.tsx`'s shared
  styles, under `[data-theme-root][data-clear]` (containers found with `:has(*)`, text
  leaves with `:not(:has(*))`); `ThemeRoot` (`ThemeContext.tsx`) sets `data-clear` from
  uiState `panelClear` (default off), so it holds in every tab and in the extension's
  window; the toggle is in `PanelShell.tsx`'s menu. Clicks are taken as before (the
  panel's area is still its own): Ctrl still sees through and clicks through.
- Test: `browser-clicks.mjs` (no surface or frame on the panel, a control on the
  accent, clicks as before, Ctrl still fades and clicks through, kept on reload).

## 4.26.0 — 2026-10-29

A review of everything merged since 4.16.1 (4.16.2–4.25.0, five branches): security and
privacy, correctness, and how docs, tests and process held. Findings, fixes and the one
current open list: `review.md` (Review of 4.16.2–4.25.0). Also the owner's Mac report.

- **The Mac's Control+click through the panel is a plain click** (the owner, on Brave
  with Command mapped to Control): Control+click is the Mac's right click, so it opened
  the menu and clicked nothing. Over what the extension shows, while seen through, the
  menu is stopped and what is under it (the page, or a solid **+**/**×**) gets a plain
  click; a click the browser sends after it is swallowed. browser-guard `pageHost.ts`
  (`seeThroughWhileHeld`, `onMac`, `elementAt`); test in `browser-clicks.mjs` (a Mac's
  platform reported over CDP, the right click made with Control held).
- **A link Ctrl+clicked through the panel gets `link.click()`**, not `window.open`: the
  page's own handler runs (routers, lightboxes) and the browser applies `target`,
  `rel=noreferrer` and `referrerpolicy`, which `window.open` dropped off `_blank`.
- **Data loss fixed: re-dl replace could delete another saved item.** `refresh`
  (`model.ts`) no longer takes the detected copy's `linkUrl`, `sizeGroup`, `sizeRank`:
  a link the scan gave it (another saved item's page) changed its id and dropped that
  item. Test `a refresh keeps the item what it was…` (`library.test.mjs`).
- **Data loss fixed: pictures sharing a link saved as one item.** A page several images
  link to in one scan (an album in one link, an author's page on every card) is none of
  theirs (`GalleryEngine.scanPage`). Album and author cases in `browser-thumbnail-links.mjs`.
- **Local network**: a final dot (`localhost.`, `nas.local.`) no longer passes
  `isLocalHost` or the DNR patterns (`NAME_END`), and credentials with `'()*` match them
  (`USER`), in browser-guard `localNetwork.ts`; yt-dlp no longer runs on a player's
  sources the page couldn't reach (`findDirectUrls` in `background.ts`, refused ones
  logged; `refused` takes the page URL). Tests in `guard.test.mjs`.
- **Save page no longer asks the local network from the page** when the worker refused
  to (`savePage.ts` `fetchDataUrl`): after the worker's refusal it fell back to a fetch
  from the content script, which still reached the router for a public page. Found when
  `browser-guard-log.mjs`'s router check, which could not fail, was made to (it now
  fails on 4.25.0).
- **An IPv6 site turned off keeps no scripts** (`siteActivation` `hostOf` split on `:`
  since 4.16.2). Test in `guard.test.mjs`.
- **Site access**: `requestSiteAccess` (browser-guard `browsers.ts`) checks access
  granted at install before asking (Chrome refuses a request without a gesture even for
  access it has: measured), so the toolbar button doesn't depend on its worker click
  counting as one; `toggle` ignores the answer when turning off. Test in `guard.test.mjs`.
- **Turning a site off removes every listener**: `replaceable` returns its remover and
  `mountPanel.tsx` uses it, with a sender check; `logs.ts`'s `guard-log` listener checks
  the sender.
- **re-dl keywords**: a run of `[n]` is one `\d{k,}` (`[n][n][n]…` froze the panel for
  seconds); patterns compiled once per list (`export.ts` `patternsOf`). Test in
  `library.test.mjs`.
- **Image sizes**: a URL that images with different offers share (a fallback) joins no
  image, and `imageOf` compresses paths (`GalleryEngine.ts`); `getFullSizeUrl` keeps the
  rest of a query (`?width=400&format=webp` became `&format=webp`). Tests in
  `browser-image-sizes.mjs`, `image-sizes.test.mjs` (the engine now unit-tested).
- Small: `migrate` takes a library without `saved`; a malformed `data-src` no longer
  breaks Save page (`lazySources`); the window's **turn on** / **reconnect** connects again
  after the port gave up (`panel.tsx`, `reconnects`).
- **Tests and process**: `npm test` typechecks first; the version test wants the newest
  changelog heading to be the version; `browser-guard-log.mjs`'s router check and
  `browser-clean-copy.mjs`'s script check can now fail; `npm run dev` watches the panel.
  AGENTS.md §21: merge `origin/main` before bumping (no rebase, as `CLAUDE.md` says),
  re-read the instruction files after merging, no assertions that can't fail, no CI.
- Docs: README (the Mac, blocked list capped at 5000, on across restarts, four Vite
  passes, Layout: `panel/`, `reader/`, more of `lib/`); TODO "Where things stand" rewritten
  and done items ticked; browser-guard 0.5.0 (RULES 2.4b, new 2.4c, PENTEST §4, README
  tests); `plug.md` and `python/README.md` (the **logs** button, turning things on).

## 4.25.0 — 2026-10-25

- **`[n]` in a re-dl keyword stands for a number** of one or more digits, so
  `pic-s[n]` picks out `pic-s3` and `pic-s250` (the owner asked for it). The rest of
  a keyword still matches as written, case aside: regular-expression characters are
  escaped. `keywordPattern` and `expiredUrl` in `src/lib/library/export.ts`; the
  keywords field's placeholder (`ReplaceList.tsx`) and README (Replacing expired URLs)
  say so; test `[n] in a keyword stands for…` in `tests/library.test.mjs`.

## 4.24.1 — 2026-10-24

- **Merging into `main` is now standing**, on the owner's word: `CLAUDE.md` (Merge to
  main) and AGENTS.md §21's last requirement tell an agent to merge its finished,
  tested, pushed branch into `main` every time, not only when asked.

## 4.24.0 — 2026-10-24

The owner on 4.23.0: imports still came first and pushed what was saved down; a replaced
URL should join what was saved, not stay among the imports; the re-dl list needed
scrolling all around; an export of what was saved should carry the replaced URLs.

- **The saved list has three tabs** (`SavedMediaPanel.tsx`, a `tablist` under the
  flyout's header; uiState `savedTab`, one for every browser tab): **saved** (what was
  saved from pages, and what came from a file and was found again), **imported** (items
  with `imported`: from files, not found again since) and **re-dl**. An import selects
  the imported tab. Each tab's list is `SavedList` with the tab's items.
- **What leaves the imports comes to the top of the saved tab** (`model.ts`): `refresh`
  of an imported item (re-dl's **replace**) moves it to the end of `saved`, and so does
  `putSaved` when a save makes an imported item a saved one. New URLs for an item that
  was not imported (yt-dlp's own `refresh`) leave it in place. **Clear → Imported items**
  so keeps every replaced item (it takes only what still has `imported`).
- **Retroactively, once** (the owner asked for the session already begun): the library
  goes to version 3 (`migrate`). Imports land in their tab from their flag alone; the
  items replaced and not yet exported move to the top of the saved list. The
  migration also drops 4.23.0's `savedAt` from saved items and the library's old count
  of replaced URLs. Runs where the worker loads the library; idempotent.
- **4.23.0's session order is gone**: with imports in their own tab, the browser
  session's start (`chrome.runtime.onStartup`, `browserSessionStart` in storage, which
  may linger unused), the `at` of `save`, the `session` of `import`, `savedAt` and
  `putSaved`'s `newAt` (`sessionStartIndex`) have nothing left to order. The worker's
  `flush` stamps only `collect` again.
- **re-dl is a tab, filling the list** (`ReplaceList.tsx`; uiState `replaceOpen` gone,
  the header's re-dl toggle too): the keywords and a line counting what is left to
  replace, how many of those were opened and how many replaced, then one scrolling
  list: this page's items first, then the rest still to replace, then those replaced.
  Coming to a page of its items scrolls it to the top. A row whose page was opened
  from it (click or middle click on its title or ↗) is marked **opened** (uiState
  `replaceOpened`, ids kept only while listed).
- **The menu exports the tab shown** (re-dl: the saved tab, where replaced items are):
  heading `Export saved|imported (n)`, the four formats, **Choose items to export…**
  (on that tab), and **Everything, saved and imported (.json)**. `exported` gets the ids
  of what went out. Clear's **All saved** is now **Everything**, as it takes both tabs.
- Tests: `tests/library.test.mjs` (an item found again tops the saved list, a page
  item's new URLs don't move it, clearing imports keeps the replaced; the migration from
  4.23.0; the 4.23.0 session tests removed; library version 3);
  `tests/browser-features.mjs` (an import fills the imported tab and leaves the saved
  one, re-dl as a tab with **opened** and the count line, the replaced item on top of
  the saved tab, the saved tab's export with the new URL and no import, choosing in the
  saved tab); `tests/browser-saved-flyout.mjs` (the three tabs under yt-dlp this page);
  `tests/browser-smoke.mjs` (**Everything**).

## 4.23.0 — 2026-10-23

- **Imports never come above what this browser session saved**: a file's new items go
  right below the run of items saved since the browser started (the top of the saved
  list), above what earlier sessions saved; the next file goes there again, and what is
  saved next tops them all. Until now an import put everything it brought on top.
  - Saved items carry `savedAt` (`model.ts`), the time the worker stamps on a `save`
    action (`at`); an `import` action carries `session`, when the browser started.
    `putSaved` takes where new items go (`newAt`), and `sessionStartIndex` finds it.
  - `background.ts`: `stamped` adds both to a tab's action (and the worker's own, as
    `collect`'s `at` was); the session is `chrome.runtime.onStartup`'s time, kept in
    `chrome.storage.local` (`browserSessionStart`) so extension and worker restarts
    don't start one. Before the first browser restart with this version it is 0: every
    stamped save counts as this session's. Items saved before 4.23.0 carry no stamp and
    count as earlier sessions'.
- **Export what you check**: the saved list's **exp** menu has **Choose items to
  export…**, which puts a checkbox on every saved card (`SavedList`) and a bar over the
  list (`ExportChoice`, `SavedMediaPanel.tsx`): **select all** / **deselect all** (one
  toggle), "n of m checked", the four exports of the checked items only, and **done**.
  The menu's own exports are now under **Export all**, its copy entry **Copy (JSON)**;
  both use one list of exports (`EXPORTS`).
- **re-dl: the current page's items, and what was replaced** (`ReplaceList.tsx`):
  - The items whose page (the one found on, or linked to) is the one the panel shows
    (`usePanelPageUrl`, compared with `pageKey`) come first, marked **this page** and
    with the ink echo of `card--new` (its CSS comment in `mountPanel.tsx` says so).
  - A replaced item stays in its row: **replaced**, with its new URL(s) in place of the
    old, each a link that opens in a new tab (no Referer). It leaves the list once
    exported. The rows (`ReplaceRow`: `url` while up for replacement) are worked out in
    `OpenSavedFlyout`, in the saved list's order; **re-dl n** counts those still to do.
- **What waits to be exported is a flag on each item** (`replaced`), not the library's
  count (`LibraryState.replaced`, gone; a stored count is ignored, so an **exp\*** that
  was showing goes until the next replacement). `refresh` and `save` set it
  (`markReplaced`); `exported` takes `ids` and clears only theirs (the checked items),
  all without. Unsaving or clearing a replaced item no longer leaves a stale count.
  JSON exports leave `replaced` and `savedAt` out, as they do `id` and `imported`; the
  saved list's change marks (`signature`) ignore them, so an export marks nothing.
- Tests: `tests/library.test.mjs` (imports below the session's saves, also when taking in
  a bare URL; the worker stamps saves and imports; a partial export clears only its
  flags; the replaced count and the worker's yt-dlp save updated; the worker stand-in
  has `onStartup`); `tests/browser-features.mjs` (the session's saves above an import,
  **this page** on the item's page, the new URL opening in a new tab after **replace**,
  choosing what to export). The import order fails on 4.22.1.

## 4.22.1 — 2026-10-23

- **`CLAUDE.md` has the merge into `main`**, on the owner's request: what an agent does
  when told "merge to main" (fetch, `--no-ff` merge of the branch, conflict and version
  rules as the past `Merge … into main` commits had them, both test suites, push `main`,
  fast-forward the branch to it). `claude.md` is renamed `CLAUDE.md`: lowercase, Claude
  Code never loaded it on a case-sensitive system. It still imports `AGENTS.md`, whose
  standing requirement on merging, and README's Development section, now point to it.
  TODO's "`claude.md` and `AGENTS.md` are the same text" is ticked.

## 4.22.0 — 2026-10-23

- **`main` merges the three branches worked on side by side**, on the owner's request:
  `claude/keen-shannon-spukmz` (4.16.2–4.17.0: the extension runs on browser-guard's
  code; Safari build), `claude/vibrant-ptolemy-8u6c4f` (4.17.0–4.21.0: yt-dlp this page
  in the saved list, flyouts drag the panel, + and × stay solid under Ctrl and links open
  as a plain click, the size filter holds for videos, re-dl n, the guard log) and
  `claude/upbeat-darwin-i7o8n2` (4.17.0–4.18.0: links on detected media; every size of an
  image as one entry). Each numbered from 4.16.x, so their versions overlap: the entries
  below keep their numbers (as their commits say them), a repeated one naming its branch,
  the last merged first. 4.22.0 is the first version after all of them.
- **The guard log fitted to keen's refactor** (vibrant wrote it against the worker and
  mount code before it): `background.ts` checks addresses with browser-guard's
  `reachableFrom(url, sender.url)` (its own copy is gone) and the refused line's **code**
  is that function in `localNetwork.ts`; downloads are logged on Safari too (a tab, it
  has no downloads API); the local-network block's line sits beside keen's rules and
  failure report. The page firing the replace event is reported by browser-guard's
  `replaceable` (`pageHost.ts`), which holds that listener since keen, not by
  `mountPanel.tsx`, whose source the worker no longer bundles.
- Merge fixes: every browser test launches with browser-guard's `launchWithExtension`
  (`browser-saved-flyout.mjs`, `browser-video-size.mjs`, `browser-guard-log.mjs`, with
  `mapHosts`, and `browser-image-sizes.mjs` were written before it);
  `browser-thumbnail-links.mjs` runs vibrant's Ctrl part, then the scan part;
  `test:browser` runs every branch's tests; browser-guard's README has keen's Safari rows
  with vibrant's `pageHost`, `guardLog` and no-Referer text.
- **Safari is soft-decommissioned** (the owner: not extension-friendly): its code paths
  stay, but `npm run build:safari` is gone (`scripts/safari.mjs` remains) and its tests
  are skipped (`tests/safari.test.mjs`, the Safari worker test in `library.test.mjs`).
  README's Safari section, TODO and browser-guard's README say so.
- Where the branches' tests met the other's code: keen's `fetchForPage` test expects
  vibrant's `referrerPolicy: 'no-referrer'`; vibrant's `sourceOf` test reads keen's longer
  `isLocalIpv4`; the fetched-files line's **code** is `fetchForPage`
  (`extensionRequests.ts`, now bundled for the log), where the request's options live
  since keen, and `browser-guard-log.mjs` opens that.
- Two tests read a new tab's address the moment it existed, before it navigated; with
  the pinned Playwright 1.56 and a newer Chromium (`CHROME_EXECUTABLE`) that read `''`.
  They now wait for it (`waitForURL`): `browser-features.mjs` (the replace list's page),
  `browser-clicks.mjs` (a card's media).

## 4.21.0 — 2026-10-23

- **The guard log**: the panel's logs show, marked ⛨, what the extension did that touches
  privacy and the page's reach, and each line opens on its facts (**details**) and on the
  code that decided it (**code**, read from the worker by name). **⛨ guard n** in the
  logs shows only these.
  - Worker (`background.ts`, `guardLog`, `refused`, `logFetched`, channel `guard-log` to
    the tab, `guard-code` for the source): files fetched for a saved page (one line per
    burst, by site), addresses refused (`reachableFrom`: local from a public page, or not
    web), clean copies (proxy, headers, redirects; another site's page refused), yt-dlp
    runs (from this computer), the browser's downloads (with the site's cookies), and the
    window's local-network media block turning on or off (`refreshLocalMediaBlock`).
  - Page: made-up Ctrl (`seeThroughWhileHeld`), see-through on, a link Ctrl+clicked
    through (`pageHost.ts`); made-up Ctrl+Space (`GalleryAgent.tsx`); made-up hovers
    (`ThumbnailSaver.tsx`); the page firing the replace event (`mountPanel.tsx`). Each at
    most once per 10 s (`reportRepeated`).
  - browser-guard `guardLog.ts`: `reportGuard`, `onGuardEvent`, `reportRepeated`,
    `sourceOf` (a declaration's source with its comment); RULES 5.7.
  - `lib/logs.ts`: `useLogs`, the log both agents used to build each on its own, now with
    the guard log; `LogPanel.tsx` shows it. The source is bundled only with the worker
    (Vite `?raw`; `tests/library.test.mjs` loads it as text too).
- **Fetches for a saved page set `referrerPolicy: 'no-referrer'`** (`fetchResource`, and
  browser-guard's `fetchForPage`), so no Referer is the code's doing, not the browser's.
- Tests: `packages/browser-guard/test/guard-log.test.mjs`; `tests/browser-guard-log.mjs`
  (in `test:browser`).

## 4.18.0 — 2026-10-23 (claude/upbeat-darwin-i7o8n2)

- **Every size a site offers of an image is detected, and listed as one entry**, its
  largest first. The scan (`GalleryEngine.scanPage`, step 1) reads each `<img>`'s sizes
  with `offeredSizes` (`src/lib/imageSizes.ts`): its `srcset`, now resolved when relative
  (they were dropped before: 4.17.0's TODO) and parsed so URLs may hold commas
  (`srcsetCandidates`), its `<picture>`'s sources, a lazy loader's `data-srcset` /
  `data-src` (`data-full*` counts as the full size), and a link around it, and it alone,
  to an image file (the full size). The separate srcset step is gone. The engine keeps
  which sizes are one image's across scans (`noteSizes`, `groupBySize`), ranked by the
  width the site declares (`800w`; `2x` of the shown width; unknown last); the gallery
  agent publishes that on each detected item as `sizeGroup` (named after the largest)
  and `sizeRank` (`model.ts`), which saving drops. A placeholder a lazy loader shows
  (its `src` while `data-src`/`data-srcset` hold another address) is found but joins no
  image, so cards sharing it stay apart.
- The detected list (`GalleryMediaPreview`, `groupSizes`) shows each image as its largest
  size in a `SizesCard` (new): **n sizes** (`MediaCard`'s new `sizes` props) lists the
  others under it; **×** on it removes all of them. A numbered sequence groups images by
  their largest size (`SequenceGroupCard` now takes each image's sizes).
- Saved as the largest: the card, **+new** / Ctrl+Space (`GalleryContext.saveNewest`, one
  per image) and **+** on the page (`ThumbnailSaver`'s `thumbnailMedia`, `largestSize`).
- Save page appends, of what the page no longer shows, each image once in its largest
  size, and nothing of an image it shows in some size (`savePage.ts`).
- `lazySources` moved from `GalleryEngine.ts` to `imageSizes.ts`.
- Tests: `tests/image-sizes.test.mjs` (srcset parsing, grouping),
  `tests/browser-image-sizes.mjs` (every kind of size, the list, +, +new; fails on
  4.17.0), and a srcset image in `browser-save-page.mjs`.

## 4.17.0 — 2026-10-23 (claude/upbeat-darwin-i7o8n2)

- **Media saved from the detected list keeps the page its thumbnail links to** (`linkUrl`,
  the card's **Link ↗**), beside the page it was found on (`postUrl`, **Source post ↗**).
  Until now only **+** on the page, and YouTube entries, saved a link; a picture saved
  from the list had only its source. The gallery scan (`GalleryEngine.scanPage`,
  `addShown`) now reads each picture's link the way **+** does, from the DOM: the link it
  sits in (`<a>`, `<area>`, `data-href`, `data-permalink`), else its card's (only page,
  most-linked page, title's page). That covers `<img>`, its lazy address and `<picture>`
  sources, `<video>`, and inline background images (the link they sit in only). Left
  without a link: anything under 60px (avatars, icons), a link to a media file, the
  page's own player, and a picture several cards show that link to different pages (a
  placeholder). A detected picture with a link is the linked page's item, as with
  **+**: saving it and **+** on it land on the same saved item, which then gets a
  **yt-dlp** button.
- The link rules moved out of `ThumbnailSaver.tsx` into `src/lib/thumbnailLink.ts`
  (`thumbnailLinkUrl` for the scan; `cardOf`, `cardLinkUrl`, `isMainPlayer`,
  `enclosingPageUrl` shared with **+**). `cardOf` stops at the first other thumbnail
  instead of measuring every picture in the grid: a scan of 1000 unlinked cards takes
  ~18ms instead of ~250ms.
- Test: `tests/browser-thumbnail-links.mjs` scans a list page and checks each detected
  picture's link (and none for a placeholder, an avatar, a full-size link, a loose
  picture, the player), then saves one from the list; fails on 4.16.1.
## 4.20.0 — 2026-10-23

- **The size filter holds for videos**, also with **videos** on (it was turned off then):
  `GalleryContext.tsx` filters by `minSize` whatever `videosOnly` is (the
  `activeMinSize` switch is gone); `GalleryPanel.tsx`'s size select is no longer disabled.
  Videos' sizes come from their cards' metadata, as before. Test:
  `tests/browser-video-size.mjs` (two videos recorded from a canvas; in `test:browser`).
- **"replace n" is now "re-dl n"** in the saved list's header (`SavedMediaPanel.tsx`);
  the per-item **replace** button in its list keeps its name. Tests follow
  (`browser-features.mjs`, `browser-saved-flyout.mjs`).

## 4.19.0 — 2026-10-23

- **Ctrl held, a link clicked through the extension opens as a plain click would**: in the
  tab (or its `target`), not in a new tab. Off what the extension shows, Ctrl+click is
  the browser's own. In browser-guard's `seeThroughWhileHeld` (`pageHost.ts`): a
  non-passive capture `click` listener stops the default for a trusted Ctrl+click over the
  shown UI and follows the link (`linkOf`: http(s), not `download`) with `window.open`,
  keeping `target` and `noreferrer`; the page's own handlers still run. `overShown` now
  takes a point. Test: `browser-clicks.mjs` (one link under the panel, one off it).

## 4.18.0 — 2026-10-23 (claude/vibrant-ptolemy-8u6c4f)

- **Holding Ctrl leaves the thumbnail overlay's + and × as they are**: shown and
  clickable, while the panel and everything else still fade and let clicks through.
  browser-guard's `pageHost.ts` exports `STAYS_SOLID` (`data-stays-solid`); the
  see-through style skips marked elements and fades the largest parts holding none
  (opacity can't be undone below a faded parent). `ThumbnailSaver.tsx` marks its two
  buttons. Test: `browser-thumbnail-links.mjs` (× hides a card with Ctrl held); RULES 2.4b
  and review.md item 5 updated.

## 4.17.0 — 2026-10-23 (claude/vibrant-ptolemy-8u6c4f)

- **Dragging a flyout's header moves the panel**, so the saved list (and logs, options)
  moves the UI as the panel's header does. `PanelShell.tsx` provides its `startMove`
  through `PanelMoveContext` (`usePanelMove`, null in the extension's window) around the
  `side` flyouts in all three layouts; `Flyout.tsx` puts it on its header.
- **"yt-dlp this page" in the saved list's header, before the replace count**
  (`SavedMediaPanel.tsx`): runs the existing "Find this page's media" page action, found
  by the new `YT_DLP_FIND_LABEL` (`PageActionsContext.tsx`); hidden where the window has
  no page actions, disabled while one runs.
- Test: `tests/browser-saved-flyout.mjs` (in `test:browser`).
## 4.17.0 — 2026-10-23 (claude/keen-shannon-spukmz)

- **Safari.** `npm run build:safari` turns the build into `dist-safari/`, a Safari web
  extension for Xcode's packager (README, "Safari"); `scripts/safari.mjs` writes its
  manifest: no `downloads` or `nativeMessaging`, Safari 26 at least
  (`strict_min_version`). The code is the same and finds out at run time
  (`onSafari()`). Nothing has run in a real Safari yet: browser-guard's PENTEST.md §8 is
  the checklist, RULES.md §6 the security considerations, `review.md` the findings.
- **browser-guard 0.4.0, `src/browsers.ts`:** `extensionHost()`, the host network rules
  see on the extension's own requests (Chrome's id, Safari's per-launch UUID), now in
  every rule's `initiatorDomains` instead of `runtime.id`, which matched nothing outside
  Chrome; `onSafari()`; `requestSiteAccess(host)`, asked in the user's click.
  `siteActivation`'s `toggle(host, access)` turns a site on only if access was granted.
  `anonymousMediaRule` leaves out `responseHeaders` in Safari, which can't change them.
  `LOCAL_URL_PATTERNS` is rewritten in the regex subset Safari takes (23 patterns, no
  `|`, `{n,m}`, `(?:`, `\d`, `[^…]`; Chromium takes them too).
- `src/background.ts`: the toolbar button asks for the site's access before turning it on;
  the clean copy's header rule names `extensionHost()` and uses `tabIds` only outside
  Safari; `windows.onBoundsChanged` only where it exists (also `src/lib/panelWindow.ts`);
  downloads open in a tab without the downloads API; the Python host is refused at once
  in Safari and the yt-dlp menu items aren't offered. `src/panel/panel.tsx`: "turn on"
  asks for the site's access in the click.
- Tests: `guard.test.mjs` (Safari's origin in the rules, no `responseHeaders`, the regex
  subset, `@` in paths, `requestSiteAccess`, `toggle` with access);
  `tests/library.test.mjs` starts the worker as Safari has it (no downloads, no
  `onBoundsChanged`, a UUID origin) and checks it runs no helper; `tests/safari.test.mjs`
  checks the Safari manifest.

## 4.16.5 — 2026-10-23

- **browser-guard 0.3.0: the agent port needs no React, and its name is yours.**
  `packages/browser-guard/src/agentPort.ts` gains `serveAgentsToWindows(getAgents, name)`
  (tab side: only the extension's own pages, on that port name; `changed`, `stop`) and
  `connectToTab(tabId, onAgents, { name, retryMs, retries })` (window side: null while
  the tab has no agents, tries again a while, returns a disconnect): the Chrome wiring
  that was inside the hooks. The hooks `useAgentServer` / `useRemoteAgents` are now thin
  wrappers in `src/react.ts` (`browser-guard/react`), with an optional port name, and
  the only module needing React; `index.ts` exports the port again. The extension's
  `src/lib/agentPort.ts` re-exports both; nothing changes in how it works.
- `tests/agent-port.test.mjs` moved to `packages/browser-guard/test/agentPort.test.mjs`,
  with tests of the new wiring (port name and sender checks, stop, reconnecting and
  giving up, disconnect).
- browser-guard's `package.json` declares its optional peers: `@types/chrome`, React
  (for `browser-guard/react`), Playwright (for `testing/`).

## 4.16.4 — 2026-10-21

- **Protections that fail at start are reported, not swallowed** (RULES.md 1.3). In
  browser-guard, `installSessionRules` (`extensionRequests.ts`) rejects when the browser
  refuses a rule, and `siteActivation`'s `synced` tries every site, then rejects naming
  the ones it couldn't register (one failing no longer stops the rest; later changes go
  on). In `src/background.ts`, `reportFailed` sends these, and a failed update of the
  window's local-media block (`refreshLocalMediaBlock`), to `console.error`: Errors on
  chrome://extensions. Best-effort UI calls (badges, messages to closed tabs) still ignore
  failures.
- Tests: `guard.test.mjs` checks both rejections. `tests/library.test.mjs` starts its
  workers through `runWorker`, which fills in the start-up APIs a stand-in leaves out
  (the swallowed errors had hidden that they lacked `storage.local.get` and
  `declarativeNetRequest`) and records what a worker reports; the last test asserts
  nothing was.

## 4.16.3 — 2026-10-21

- **Fixed: a public page could pass for a local one.** `isLocalHost`
  (`packages/browser-guard/src/localNetwork.ts`) ran its IPv6 range checks on every
  hostname, and `parseInt('fd00.com', 16)` is `0xfd00`: a page on `fd00.com` (`fe80.net`,
  `ff00.io`, …) could have the extension fetch local addresses (`reachableFrom`) and lifted
  the window's local-media block. IPv6 checks now apply only to IPv6 addresses.
- **The local network is the Local Network Access spec's**: carrier-grade NAT
  (100.64.0.0/10, where Tailscale puts devices), benchmarking (198.18.0.0/15) and the IPv6
  documentation ranges count as local, in `isLocalHost` and in `LOCAL_URL_PATTERNS` (a new
  DNR block rule, so the window installs one more session rule).
- browser-guard `replaceable` (`pageHost.ts`): a replaced copy's `remove` runs once and
  its document listener goes with it.
- browser-guard 0.2.0: `agentPort` (React) is no longer in `index.ts`; import it as
  `browser-guard/agentPort`. `esbuild` and `playwright` pinned in its devDependencies.
- **Browser tests work out of the box**: `playwright` (~1.56.1) and `esbuild` are dev
  dependencies; Chromium once with `npx playwright install chromium`. Every
  `tests/browser-*.mjs` launches through browser-guard's new
  `testing/extensionBrowser.mjs` (`launchWithExtension`); `browser-clicks.mjs` uses
  `clicksTaken`, `browser-window-lan.mjs` `startLoggingServer` (whose routes may now be
  functions of the request) and `mapHosts`.
- browser-guard tests: `test/guard.test.mjs` adds the spec's ranges, names that look like
  IPv6 ranges, DNR patterns agreeing with `isLocalUrl`, and the request rules and
  `fetchForPage`; the new `test/dom.browser.mjs` (in `npm run test:browser`) checks the
  page host, see-through, `replaceable` and `inertCopy` in Chromium.
- `review.md`: a section for this review of the package; `TODO.md`: Playwright and the
  package's tests done, swallowed errors in `installSessionRules`/`siteActivation` open.

## 4.16.2 — 2026-10-21

- **The extension runs on browser-guard's code, not copies of it.** Nothing changes for
  the user; the package's code is now what the browser tests exercise.
  - `src/background.ts`: per-site on/off is `siteActivation` (the worker's own
    `activeSites`, `turnOn`/`turnOff`, `syncSiteScripts`, `inTurn` are gone; the panel,
    badge and open-tab work moved into its `onOn`/`onOff`); sender checks are
    `fromOwnExtension` / `fromExtensionPage` (the window's `site` channel, the reader's
    `reader-copy`); the cookie-less media rule and local-network media block are
    `anonymousMediaRule` / `localMediaBlockRules` / `installSessionRules`;
    `fetch-resource` uses `fetchForPage`; the worker's own `reachableFrom` is the package's.
  - `src/mountPanel.tsx`: the host is `createPageHost`, replacing a running copy is
    `replaceable` (same `ig-rb-ext` names as before).
  - `src/lib/savePage.ts`, `src/lib/article.ts`: `inertCopy` and `SAVED_PAGE_POLICY`.
- browser-guard `siteActivation`: an id under its prefix in another scheme (the
  extension's old `site:<host>:x` for X's page-world script) still names its host, so
  existing installs have it replaced by `site:<host>#1` at the next start instead of
  left registered beside it. Test in `packages/browser-guard/test/guard.test.mjs`.

## 4.16.1 — 2026-10-21

- **Docs kept current on every commit**, for the several agents working here:
  `AGENTS.md` §21 says what to read before starting (this file, `git log`), what each
  commit carries (version, an entry here naming files and functions, tests) and which
  doc to update for which change, plus the owner's standing privacy requirements.
  `README.md` points to it.
- Caught up: `review.md` (Still open: the see-through key, browser-guard) and `TODO.md`
  (per-site on/off done since 4.1.0, the see-through key, the Instagram browser test,
  browser-guard).

## 4.16.0 — 2026-10-21

- **Hold Ctrl to see through the extension** on a page: the panel, its buttons and the
  thumbnail overlay fade and let every click through to the page under them. Let go
  and it stays see-through while the pointer is over them, for a plain (not Ctrl)
  click, until one went through or the pointer moves off. Only real key presses count,
  held alone; Ctrl shortcuts and Ctrl+scroll zoom don't trigger it. It is in
  browser-guard (`seeThroughWhileHeld`), with a rule and a pentest step.

## 4.15.0 — 2026-10-21

- **browser-guard**, the extension's security and privacy model as a package for other
  extensions and apps (`packages/browser-guard`): opt-in per site, the closed and
  click-through page host, sender and URL checks, the window's agent port, requests
  without cookies, referrer or local-network reach, inert copies; `RULES.md`, the rules
  learned from every fix here, each with how to test it; `PENTEST.md`, the playbook; and
  the test tools (a server that logs what each request told it, hostile-page probes).
  The extension now takes its local-network checks and agent port from it, and
  `npm test` runs its tests.

## 4.14.0 — 2026-10-21

- **The extension window's header no longer slides out of view** with a long detected
  list. The window wrapped the panel and the flyouts, and a wrapped line is as tall as
  its tallest list (the header ended up 5000px above the window). They now share one
  line that fits the window: side by side once it is wide enough, flyouts below the
  panel when narrow. A browser test holds it.
- **Docked at the bottom, the saved list (and the other flyouts) sit beside the panel**
  in its strip, as in the extension's window, instead of above it.
- **The thumbnail overlay finds links more often**: links a site sets when the thumbnail
  is hovered (looked for again a moment later), cards with a title link and an author
  link (the title's wins), thumbnails in web components' shadow DOM, and cards linked
  with `data-href` / `data-permalink`.

## 4.13.2 — 2026-10-21

- Lighter traffic between the page and the extension's window: only what changed is
  sent, and the list of where media was found only when it changes (it was sent whole
  with every scan).

## 4.13.1 — 2026-10-21

- Opening the panel window while it is minimized brings it back up.
- README: the permissions and local-network notes cover the window.

## 4.13.0 — 2026-10-21

- **Alt+Shift+G** opens the panel window (a browser shortcut, changeable on
  chrome://extensions/shortcuts).
- The window offers **reconnect** for a tab whose page doesn't answer though its site
  is on (open since before an extension reload, say): it puts the extension into the
  page again, the new copy replacing the cut-off one.

## 4.12.2 — 2026-10-21

- A page can no longer unmount the extension from itself by firing the event a newly
  injected copy uses to replace an old one (which stopped scanning, and the window's
  connection): a running copy is replaced through its own world, and only a copy an
  extension reload cut off heeds the event.
- The element the extension adds to a page has a new name on each page (production
  build), so no fixed id marks the extension.

## 4.12.1 — 2026-10-21

- The extension's window loads a picture or video on the local network (a router's
  address, say) only for an item found on a local page: a public page could otherwise
  have had the window reach the local network for it, which the browser keeps the page
  itself from doing. Found in the window's pentest (`review.md`, extension window,
  phase 7).

## 4.12.0 — 2026-10-21

The panel now lives in a window of the extension's own by default, out of every page's
reach (extension window, phase 6).

- Turning a site on opens the window; the page's button brings it forward. **⋯ → Back
  into the page** keeps the panel in the page instead, and is remembered.
- Right-click the toolbar button → **Open the panel window**, on any site.
- **Copy article** asked from the window: the page, not focused then, hands the article
  to the window, which copies it.
- Browser tests: page actions (a download, a copy) and Instagram's panel in the window,
  and the window as the default when nothing says otherwise.

## 4.11.0 — 2026-10-21

- In the extension's window every card shows its media, from any site, asked for with
  no cookies, no Referer and no Origin, and setting no cookie (a standing session rule
  for the extension's own image and media requests). In the page, previews still show
  only on the site they were found on. (Extension window, phase 5.)

## 4.10.0 — 2026-10-21

- **⋯ → Open in new window** now opens a window of the extension's own (panel.html)
  instead of a Picture-in-Picture window, which was the page's own and could be
  covered by it. No site can reach the new window. It follows the active tab across
  tabs and page loads (the old one closed with its page), works through the tab's
  page agents over a port (scan, auto scan, this page, page actions, Ctrl+Space,
  Instagram capture), offers **turn on** for a site that is off while still showing
  the lists, and keeps its place and size. The page keeps its button, which brings
  the window forward; **⋯ → Back into the page** returns the panel. (Extension
  window, phase 4; the in-page panel is still the default.)

## 4.9.2 — 2026-10-21

- Internal, no change in behaviour: the port between the panel in an extension window
  and the page agents in the tab (extension window, phase 3). Each content script
  serves its agents on it; only the extension's own pages can connect, and only the
  agents' own functions can be called.

## 4.9.1 — 2026-10-21

- Internal, no change in behaviour: the Instagram panel is split from its page agent,
  as the gallery's was (extension window, phase 2). A browser test of the Instagram
  panel on a made-up instagram.com post: capture for the post, the html menu and quick
  actions, this page, and × for good.

## 4.9.0 — 2026-10-21

- **On and off per site are kept across browser restarts** (they used to last the
  browser session), and still hold for every tab of the site. The sites turned on are
  kept in storage, and their scripts registered again whenever the extension starts,
  so an extension reload or update can't quietly turn a site off. Sites on when you
  update stay on. Two quick clicks on the button can't interleave any more.

## 4.8.0 — 2026-10-21

yt-dlp on the page you're on, easier to reach, now that the toolbar button turns the
extension on and off:

- **Right-click the toolbar button → yt-dlp: find this page's media / download this
  page's video**, on any site. Where the extension is off, yt-dlp gets only the page's
  address and the page isn't touched; the button's badge tells how it went.
- **yt-dlp** in the on-page button's quick actions.
- **html → yt-dlp → Download this page's video**, beside Find this page's media.
- Instagram's panel gets the **html** menu and the quick actions too (save page,
  article, yt-dlp, …).
- New permission: `contextMenus` (the right-click menu; no prompt).

## 4.7.2 — 2026-10-21

- Internal, no change in behaviour: the gallery panel is split from its page agent
  (scanning, logs, where media was found, auto scan, Ctrl+Space), the first step
  toward the panel in a window of the extension's own (`extension-window-plan.md`).

## 4.7.1 — 2026-10-21

- The detected lists are in the order media was first detected. Media found again (a
  reload, another page of the site, another tab) used to move to the end, so what a
  site shows on every page (header pictures, avatars) kept sticking to the bottom, or
  the top with newest first. It now keeps its place and its time, and only new media
  is marked new. A numbered group stays where its first member was found, instead of
  following its latest.

## 4.7.0 — 2026-10-21

- **this page** (toolbar, both panels): the detected list narrowed to what was found on
  the page the tab shows. One setting for every tab, kept across loads; it follows
  sites that change address without loading (YouTube, X, Instagram).

## 4.6.0 — 2026-10-21

- **YouTube: one entry per video** in the detected list, linked to its watch page and
  titled. Every thumbnail variant (`hqdefault`, `hq720?sqp=…`, webp, `mqdefault`) is the
  same entry; videos are also found by their links, before their thumbnails load, and
  the video playing on a watch or Shorts page is always listed. Avatars, emoji,
  storyboard sprites, animated previews and videos linked in text are left out. The
  entry is the same item as one saved from the page or by yt-dlp.
- **googlevideo.com streams are labelled** on cards (**360p + sound**, **1080p**,
  **audio 160k**, from YouTube's stream numbers), and struck through once expired.

## 4.5.0 — 2026-10-20

- **html → Open clean copy** (also on the page button's quick actions): the page
  fetched again the Ladder way and opened in a new tab to read, the way Periscope shows
  it, instead of only saved. The tab is the extension's own: the copy's scripts never
  run there and the site can't reach it; **save .html** keeps it.
- README: where a clean copy can't work (sites that verify Google's crawler, articles
  loaded by script, Corsfix refusing an extension).

## 4.4.0 — 2026-10-20

- **⋯ → Open in new window**: the panel moves out of the page into a window of its own
  (Document Picture-in-Picture), to put anywhere on the screen. It keeps scanning and
  saving its tab's page, with its flyouts beside it; **Back into the page**, or closing
  the window, returns it. Copying and confirmations work from the window.

## 4.3.0 — 2026-10-20

- **Clicks reach the page** everywhere around the panel, its flyouts and the on-page
  button. Before, the gaps between flyouts and the area around the button took them.
- A group of similar images opens its media in a new tab when its picture is clicked,
  like a single card.
- **Turning a site off** now holds for its later pages too. Before, it only removed the
  panel from open tabs; the site's script stayed registered, so the next page loaded
  got the panel again.
- **Save page and Save article load nothing the page had not.** Copying the page made
  its images load again, so tracking pixels and images blocked by tracker blocking were
  requested once more, with the page as referer. Copying an article loaded its lazy
  images. Both are copied into a document with no window now.
- Saved pages carry a Content-Security-Policy: no scripts and no requests when opened.
  Videos and sounds load only when played, and links drop `ping`. A cross-origin frame
  becomes a link to its page.
- Downloads and yt-dlp refuse local-network addresses named by a page, like page saving.
- `npm run test:browser` builds `dist/` as well, which the security test loads; the
  clean-copy test no longer races the proxy setting into an open page.

## 4.2.0 — 2026-10-20

- The detected list no longer jumps with every card as media arrives: it holds still,
  then glides to the bottom once arrivals settle.
- **⋯ → Newest at the top**: newest media first, the list kept at the top (both panels).
- Thumbnails load more reliably: a third try after a moment, no lazy loading on top of
  the list's own, and **retry** on one that still fails.
- A menu that would run off the window scrolls.

## 4.1.0 — 2026-10-20

The extension now runs only where you turn it on.

- **Turn it on per site** with the toolbar button (badge **on**); again to turn it off.
  For the browser session, in every tab of the site. Every other page gets nothing of
  it: no script, no element, no listener, no font, nothing a page or its trackers can
  see or set off. Before, every page got the button and the overlay's listeners, and
  X pages a wrapped `fetch`.
- yt-dlp on the current page moves from the toolbar button to **html → Find this
  page's media**. Rate-limited sites still pause for 15 minutes; the toolbar badge no
  longer shows yt-dlp results (the panel's status and logs do).
- The panel's large watermark is clipped to the panel, so it covers nothing outside it.
- Removed the `alarms` permission; the always-on content scripts are gone from the manifest.
- Known limits: after you turn a site off, a page of X keeps its wrapped `fetch` until
  reloaded; titles from linked pages are only taken on sites that are turned on.

## 4.0.1 — 2026-10-20

- The header's **page** menu is now **html**, and the lists' **list** menus are **exp**.

## 4.0.0 — 2026-10-20

A new panel, a new look, and page saving that can get past what a site holds back.

**Panel**
- One list (the detected media) under two slim rows of controls. Saved, logs and
  options open as flyouts beside the panel and stay open until closed, so the
  detected and saved lists can be read side by side.
- Menus grouped by what they act on: **html** (save the page, its article, its chat),
  **exp** (export, import, clear), **⋯** (window, theme, font).
- Quick actions on the on-page button, now a bumpy pixel line (Klein blue, yellow on hover).

**Look**
- Controls are plain words, set on a hot pigment ink when hovered (one per theme).
- Titles in an ornate script (Ballet) that spills out of its box; a font picker for
  the controls (DotGothic16 by default). Fonts ship in the extension and load from
  no website.

**Saving pages**
- Save page: one self-contained HTML file, the way SingleFile does (added in 3.x).
- Clean copy (option): the page fetched again the way Ladder and Periscope do, with
  Ladder's site rules, without cookies; optionally through a CORS proxy so the site
  sees the proxy's address.

**yt-dlp**
- Runs three at once without holding up scans; reads `yt-dlp -J`, keeping the best
  file with picture and sound; downloads report where they saved or why they stopped;
  failures name their fix; **update yt-dlp** in options.

**Instagram**
- A reel's picture and sound are one entry (the video carrying `audioUrl`), in the
  list and in every export; its best sound is kept.

**Privacy and security**
- No third-party cookies on a saved page's files; tracking pixels and images the
  browser blocked are not fetched again; nothing on the local network is fetched for
  a page that isn't on it; saved pages keep no `javascript:` links or form targets.
- Fixed: every gallery scan failed on pages with SVG links.

See `review.md` for the reviews behind these changes.
