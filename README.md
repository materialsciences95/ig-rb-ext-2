# IG Network Capture

A private Chromium extension (Chrome, Vivaldi, Edge, Brave) that finds the media on the
pages you visit, lets you save what you want into one library shared by all tabs, and
exports it. It started as an Instagram capture tool and now covers any site.

Open work and known problems are in [TODO.md](TODO.md).

## What it does

- **Detects media** on Instagram (images, reels with their separate audio stream,
  carousels) and on any other site (images, videos, GIFs, with extra handling for
  X/Twitter, Reddit, RedGifs, KVS-based video sites, and Google Images, whose results are
  listed at full size).
- **Saves** items into a library that every tab shares and that survives restarts.
- **Thumbnail overlay**: hover a thumbnail on any page for **+** (save the thumbnail,
  the page it links to and the page it was found on) and **×** (hide it until reload).
- **Completes saved items later**: a saved picture with no link takes the page a thumbnail
  of it links to when a page shows one (one with another link is offered it, beside **Link**),
  a title from the page it links to (an option), and an Instagram post's author, caption and
  date once the post is opened, or shown in the home feed.
- **Exports and imports** the saved list as JSON, a plain URL list, or browser bookmarks.
- **Downloads** an item's files through the browser.
- **yt-dlp** (optional): finds direct media URLs for a page, and downloads full YouTube videos.
- **Python detectors** (optional): drop-in scripts that add your own detection.
- **Article capture**: the article on the current page as clean, standalone HTML.
- **Chat capture**: a claude.ai, ChatGPT, Gemini or Google AI Mode conversation, or one on a self-hosted page made like ChatGPT's, as Markdown, HTML or JSON, with its pictures, folds, links and sources; a claude.ai project's chat with the thread open beside it nested after it.
- **On a phone** (`mobile/`, apart from the extension): a web app that saves a page as one
  file the way Save page does, lists its media and gets its video with yt-dlp, with a small
  server on your computer doing the fetching; captures kept in `~/Captures`, which the
  cs-learning hub can show. See [Page capture on a phone](#page-capture-on-a-phone).

## Install

```bash
npm install
npm run build
```

1. Open `chrome://extensions` (or `vivaldi://extensions`, `edge://extensions`).
2. Turn on **Developer mode**.
3. Click **Load unpacked** and select the `dist` folder.

After rebuilding, click the refresh icon on the extension's card. Load `dist/`, never
`dist-test/` (the test build deliberately exposes its panel to page scripts). Open tabs pick up the
new build without a page reload.

The optional Python parts (detectors and yt-dlp) need a one-time setup: see
[python/README.md](python/README.md).

### Orion on iOS (untried)

Orion (Kagi's browser for iPhone and iPad) installs Chrome and Firefox extensions, from their
stores or from a file. Its support is partial ("in beta", in Kagi's words) and this build has
**not run in Orion yet**: it is made to need as little as it can and to say what is missing.

```bash
npm run build:orion   # dist-orion/, and ig-rb-ext-orion-<version>.zip and .xpi (the same file)
```

1. Get `ig-rb-ext-orion-<version>.zip` onto the phone and into the Files app (AirDrop, iCloud
   Drive, or download it there).
2. In Orion: **⋯ → Settings → Extensions**, turn on **Chrome extensions** and **Firefox
   extensions**.
3. **⋯ → Extensions → +**, choose installing from a file, and pick the `.zip`. If Orion won't
   take it, pick the `.xpi`.
4. Open a site, then **⋯ → Extensions → IG Network Capture**: the panel opens as a popup.
   **turn on** puts the extension into that site; **turn off** takes it out.

What differs there (`scripts/orion.mjs`, 4.81.0):

- **The toolbar button opens the panel** (a popup) rather than turning the site on: the popup's
  first line does that. There is no window of the extension's own; the page's button opens the
  panel in the page.
- **No yt-dlp, Python detectors, keyboard shortcut or downloads folder**: a file is saved by the
  page's own download, or opens in a tab to save from.
- **"This browser lacks n of the extension's APIs"** in the popup lists what Orion doesn't have
  and what is lost with each. Without `declarativeNetRequest`, pictures shown *in the popup* may
  send their site its cookies (the rule that removes them can't be installed).
- To update: remove the extension in Orion and install the new file. The saved list lives in the
  extension's storage, so **export it first** (exp ▾) until it is known whether Orion keeps it.

### Safari (decommissioned)

**Not a target any more** (4.22.0): the owner dropped Safari as not extension-friendly.
The Safari code paths stay in place but are no longer built (`npm run build:safari` is
gone; `scripts/safari.mjs` remains) or tested (its tests are skipped). What follows is
how it worked, kept for reference.

Safari 26 or later, on a Mac with Xcode. Safari takes web extensions packaged inside an
app, so the build is turned into an Xcode project there:

```bash
npm run build:safari     # dist/ as a Safari web extension, in dist-safari/
xcrun safari-web-extension-packager dist-safari --project-location safari-app \
  --app-name "IG Network Capture" --bundle-identifier com.example.IGNetworkCapture --macos-only
```

(Older Xcode names the tool `safari-web-extension-converter`; `--help` lists its options.)
Run the app from Xcode once, allow unsigned extensions (Safari Settings → Developer), then
turn the extension on in Safari Settings → Extensions.

It is the same code: it finds out at run time it is in Safari. What differs there:

- **Turning a site on asks Safari for access to it**, and Safari asks you. Say no and the
  site stays off; Safari Settings → Extensions shows and changes what it has.
- **No downloads:** a card's download opens the file in a tab, to save from there.
- **No yt-dlp or Python detectors:** Safari's native messaging reaches only the
  extension's own app, which can't start them. Their menu items aren't there.
- **The window opens where Safari puts it** (its place isn't remembered), and the button's
  badge keeps Safari's colour.
- **The window's pictures can't have cookies stripped from their answers** (Safari can't
  change response headers): Safari's own cross-site cookie blocking is what keeps sites
  from setting one there.
- Not tried in a real Safari yet: [packages/browser-guard/PENTEST.md](packages/browser-guard/PENTEST.md)
  §8 is the checklist, and [RULES.md](packages/browser-guard/RULES.md) §6 the security
  side. The library lives in the extension's IndexedDB, and whether Safari keeps that
  across launches is unconfirmed: export it before relying on Safari.

## Using it

### Turning it on

The extension does nothing on a site until you turn it on there: click its toolbar
button. Until then the site's pages get no script, no element, no listener and no font
of it, so nothing on them can see or trigger it. Turned on, every tab of the site has it
(the button's badge reads **on**), also after the browser restarts, until you click the
button again on that site. It is per site (one hostname: `www.youtube.com` and
`music.youtube.com` are two). Turning it on opens the panel, in its own window (below).
Right-click the button for **Open the panel window** on any site, and for yt-dlp;
**Alt+Shift+G** opens the window too (change it on `chrome://extensions/shortcuts`).

**One tab of a site holds it at a time**: the tab you used last. Its button, the **+** on
thumbnails, what its scans found and its copy of the detected list are in that tab only; the
site's other tabs rest, with nothing of the extension in their pages, and take it back the
moment you switch to one, click into its window, or move the pointer over its page (it comes
up as on a page just loaded, and reads the page again if it had scanned it). What was detected stays
listed: the library is the extension's, not a tab's. A tab in the middle of saving a page or
going through Instagram posts finishes first. A tab opened in the background mounts nothing
until you look at it. This keeps many open tabs of one site from each holding 1 to 4 MB.

### The panel

The panel lives in a window of the extension's own, which no site can reach: it can't
see it, lay anything over it or close it. The window shows the active tab of the
browser window you used last and follows you across tabs and page loads, scanning,
saving and running page actions through the tab (only on sites turned on). On a tab
whose site is off it says so, offers **turn on**, and still shows the detected and
saved lists; a page that doesn't answer (open since before an extension reload, say)
gets **reconnect**, which puts the extension into it again. Its top line names the tab it
shows ("From: <the page's title>"), and **go to tab** switches to that tab and its window. Every card shows its media there, asked for with no cookies and no Referer,
and setting no cookie, so no site learns who looked. Closing the window closes the
panel; its place and size are kept. **⋯ → Back into the page** puts the panel in the
page instead (as before 4.12), and **⋯ → Open in new window** there moves it back out;
in the page, a site could lay its own elements over the panel.

**Hold Ctrl** (alone, for a moment) to see through everything the extension shows in a
page (the panel and its buttons): it fades and every click goes to the page under it.
The thumbnail overlay's **+** and **×** stay as they are and still take their clicks.
Clicking while Ctrl is still down acts as a plain click on what is under the extension (a
link opens in the tab, not a new one; off the extension, Ctrl+click is the browser's own).
On a Mac, where Control+click is a right click, Control+click through the extension is a
plain click too, not the menu (the **+** and **×** take it as theirs). Letting go first
works too: it stays see-through while the pointer is over it, until a
click went through or the pointer moves off it. Shortcuts with Ctrl
(Ctrl+C, Ctrl+Space) don't trigger it, and a page can't.

On a site it is turned on for, every page gets a small button in the bottom-right corner;
click it to open the panel (or bring its window forward).
Hover it, or reach it with Tab, instead for quick actions (**save page**, **save article**, and **save chat**
on claude.ai, ChatGPT, Gemini, Google's AI Mode and a self-hosted chat made like
ChatGPT's) without opening anything; with the keyboard, Shift+Tab goes among them and Escape
hides them. When
something applies to the page, its quick action waits above the button with a glowing
dot, without hovering: **save chat** on a chat site, else **save article** on an
article, else **yt-dlp** on a video's page. Only the most specific lights, and nothing
lights for what most pages have: saving the whole page, some paragraphs, a video playing
somewhere on it. A page is an article when it says so (its structured data, `og:type`,
a publish date) and holds more than an excerpt, or keeps one long article (300 words)
in an `<article>` of its own, not one card among many. Instagram pages get the
Instagram panel, every other site the gallery panel. In the page, both share one
frame: it docks right, left or bottom, floats, resizes, minimizes (double-click the
header) and has themes, all under **⋯**. **⋯ → Size** (60% to 200%) draws everything of the
extension's smaller or larger, on every site and in the extension's window: the panel, its flyouts and
menus, the on-page button with its actions and queue, and + and × over thumbnails. Smaller for a page
whose own elements are large, where the panel would cover too much; larger for a page zoomed out,
where it would be too small to read. The panel keeps its dock, place and proportions. Whether the panel is open is a shared setting, so opening it
in one tab opens it in all of them; only the tab you are looking at draws it (a background tab
draws it again when you come back to it, a moment later). The page around the panel, its flyouts and the
button stays the page's: every click there reaches the site.

The panel is the detected list and two rows of controls above it. Each control sits
next to what it acts on:

| Where | Control | What it does |
|---|---|---|
| Header | **scan** | Scan the whole page again, and list again all this tab found, even with **auto** on (gallery: also runs Python detectors) |
| | **auto** (underlined while on) | Gallery: rescan whenever the page adds media. Instagram: a menu of two, **Auto-capture** (step through posts, capturing each) and **Auto-detect** (rescan as the page adds media; on by default; off, pictures wait for **scan**, while videos that play are still caught: a played stream can't be found later) |
| | **+new** (gallery) | Save the newest batch (also **Ctrl+Space**): the media just found, outlined in gold. A press of **scan** makes everything it found the newest batch, seen before or not (with **auto** on, it was); what passes the filters shows and is saved |
| | **html** (gallery) | Save this page, its article or its chat (see below): a row for each, under what the page holds for it. A glowing dot on **html**, and its row marked, when something applies to the page |
| | **exp** | The detected list: export (copy as JSON, URLs, bookmarks), clear |
| | **⋯** | The window: dock, size, transparency, theme, font |
| Toolbar | **saved**, **logs**, **options** | Open the saved list, the logs or the options in a flyout beside the panel |
| Logs | **⛨ guard n** | Only the privacy and security lines (below) |
| | filter (**×** clears it), **this page**, **videos**, size | The search field filters every list: both detected lists and the saved list's tabs, the archive too (it matches an item's address, link or title; blank filters nothing). **this page**, **videos** and the size (the longest side, of videos too) filter the detected list only |

Flyouts stay open until closed with their **×**, so the saved list and the detected
list can be read side by side: beside the panel (docked at the bottom, they share its
strip, as in the extension's window). Dragging a flyout's header moves the whole panel,
as dragging the panel's own header does. While the saved list is open, its **saved**
button carries an arrow (← → ↓) pointing to where the list sits, so it isn't taken for
the panel itself. The saved list's header also has **yt-dlp this
page**: it runs the html menu's yt-dlp "Find this page's media" and keeps the URLs on
the page's saved item. Under the header, the saved list has three tabs: **saved**,
**imported** and **re-dl** (below). Its own **exp** menu exports the tab shown, the
items you check in it, or everything (copy as JSON, URLs, details, bookmarks), imports
export files, clears it, and unblocks items removed with ×; it reads **exp\*** while
replaced URLs are waiting to be exported.

The detected list holds what every tab found. **this page** narrows it to what was
found on the page the tab shows (or comes from a post that is that page); it is one
setting for every tab and follows a site that moves to another address without
loading. Off, the page's media still comes as the newest (at the end the list is pinned
to). Each tab knows where it found what, so after a reload the page's media
shows again once it is scanned. The list keeps the newest 2000: a page found long ago
may have dropped out of it, so a tab sends what it found again when shown again, when it
comes back to a page, and on every press of **scan** (with **auto** on too). A tab itself
remembers the newest 2000 it found too (what its last scan found always among them), so a page
left open on an endless feed costs a scan no more after an hour than after a minute. The search
field (both panels) narrows the saved list too (every tab, the archive too; "n of m shown"
says so); its **×**, or Escape, empties it. **this page** and **videos** are the detected
list's alone: the saved list stays newest first. The search is kept, for every tab: a list
it leaves empty says "None of the 14 found match “…”", with **clear filter**. A list the
chips (size, **videos**, **this page**) leave empty says "None of the 14 found pass the
filters." with **n detected outside filter**: it loosens the chips as little as it must for
n to show (the size a step lower at a time, then videos off, then this page off; the
tooltip names the change). The search is never loosened for them.

Instagram capture only runs while the panel is open.

**options** (gallery): prefer full-size images, GIFs only, Python detectors, group
numbered sequences (`frame_001`, `frame_002`, … shown as one entry), take titles from
linked pages (off by default: when you open the page a saved item links to, the item
takes that page's title), and how pages are saved (below).

Both detected lists are in the order media was first detected, whatever filters are
on, the page the tab shows' last (as the newest). Media found again (after a reload, on another page of the site, by another tab)
keeps its place, so what a site shows on every page does not keep coming last; a group
of numbered images stays where its first member was found.

**Every size a site offers of an image is one entry** in the gallery's detected list:
the sizes in its `srcset` (relative addresses too), its `<picture>`'s sources, a lazy
loader's `data-srcset` and `data-src`, and the full-size file a link around it leads to.
The card shows the largest; **n sizes** on it lists the others under it, largest first
(the widths the site declares, `1600w` or `2x`; sizes it declares none for come last until
measured). Once a stack nears the screen its sizes are loaded to measure them (only on the
site it was found on, as its card's media), and the measured ones go by their real pixels:
the full size a site declares no width for comes to the top.
Saving the entry, **+new** and **+** on the page save the largest; **×** on it removes
every size. A placeholder a lazy loader shows in many places joins no image.
A picture linking to a page is one saved item for that page, in one size: only that size
shows **saved** (in **n sizes**, and the full size on the page itself does not), and saving
another size, or the full size, replaces it, as the saved list then shows. **n sizes** reads
**n sizes · 1 saved** when a size under it is the one saved, and **+** on the page shows **✓**
only when the size it saves (the largest) is; archived, the same. Another listing's
thumbnail of the same page (a video's) still shows it saved. A page several pictures link
to (an album a lightbox's pictures all lead back to, an author's page on every card) is
none of theirs: counted in one scan, and over every scan of the tab for pictures shown large
(a lightbox's, one at a time). Each of those pictures is saved, shown saved and unsaved on its
own, and **+** on the page saves it as itself (**Save this picture**). A card's thumbnail that
changes (a lazy loader's placeholder, the frames a hover plays) keeps its card's page.

**A thumbnail and the full picture on the page it links to are one entry, and one saved item**
(`pairs.ts`). The full picture is the one of the thumbnail's file name, found on any page
(`IMG_2041_thumb.jpg` and `IMG_2041-1600x1200.webp`: the name less its size words, on the same
site, and a name with a digit and 6 characters at least, so `cover.jpg` pairs with nothing), or
the picture the linked page is about: its share image (`og:image`), else its only picture shown
400 × 300 or larger that links nowhere else. It pairs only when that singles out one picture for
one page; else both stay apart. The entry shows the full picture on top and the thumbnail under
**2 sizes**; it links to the page (**Link ↗**). Saved in either order, they are the page's one
item, holding the full picture: saving the full picture replaces a saved thumbnail, and saving
the thumbnail of a full picture saved before gives that item the page and keeps its picture.

Both detected lists stay at their bottom, where new media arrives: the list holds still
while media comes in, then glides to the bottom once it settles. Scrolling up lets go;
the **↓ newest** that then appears goes back to the bottom and holds it there again.
With **⋯ → Newest at the top**, the newest media comes first and the list stays at the
top as it arrives; scrolled down, it keeps your place, and **↑ newest** goes back up.

A thumbnail that does not load is tried again without naming the page, then once more
after a moment (sites often refuse a burst of requests, not the file); if it still
fails, **Preview unavailable · retry** tries again. An image the page showed a smaller copy of
(X's `name=small` beside its original, Google Images' thumbnail of a full size) shows that copy on
its card, so a list of originals doesn't take tens of MB a card; the hover preview, opening, saving and
downloading take the original, and its size is measured from it. When the original doesn't load, the
preview shows the copy, its tooltip saying so; when the copy doesn't, the card shows the original.

### Look

Controls are plain words in the face picked under **⋯** (DotGothic16 by default, or
Jersey 10, Handjet, Space Grotesk, DM Mono, Space Mono, Syne Mono); hovered, the word is set on the theme's ink,
a hot pigment from across the color wheel from the theme's own hue (Klein blue on gold,
vermilion on forest, cadmium orange on midnight, shocking pink on light, electric lime on
plum, …). There are fourteen themes, seven light (light, periwinkle, gold, mint, rose,
sky, citron) and seven dark (dark, midnight, forest, mocha, plum, lagoon, garnet). Titles are
an ornate copperplate script that spills out of its box over the page and the panel's
neighbours, never taking a click. The on-page button is a bumpy pixel line, Klein blue,
yellow when hovered; once a page is scrolled far down, a small arrow in the same pixels sits to its left
and leads to the page's top (or to the top of the part of the page that scrolls: a chat's
messages, a reader's column). A page that empties itself to show a reader view (Obsidian Web
Clipper's reader) keeps the button: it is put back. The fonts ship inside the extension and are not exposed to pages:
the extension loads no fonts from the web, and a page can't probe for its files.
In every theme the text keeps a contrast of at least 4.5:1 against the panel
(`tests/theme-contrast.test.mjs`).

A fifteenth theme, **page**, makes the panel part of the page it is on: its surface is the
page's background as glass (the page behind shows through, blurred), its text the page's
text color, what is read is in the page's font, and its ink is the color of the page's
links. Corners are rounded and the shadow soft. A thin rim in the ink runs around the panel,
drawn on a canvas; a light runs once around it when media is detected or the page shows
something saved (with reduced motion it only brightens). The panel follows the page when it
restyles itself (a dark mode switch). Whatever a page's colors, text keeps 4.5:1 and the ink
3:1; links with no color of their own get a hot ink. Reading the page's computed colors and
font asks the site for nothing and writes nothing to the page. In the extension's window
there is no page behind: the theme is a plain light one there. The count in the header starts where the panel's name
ends; where the header's first row has no room for all of it, it takes a line of its own under
it. With the flyouts on the panel's left its name starts at the panel's edge, off their **exp** and
**×**. A menu closes on a click elsewhere or Escape, not when a list scrolls under it; opened, the
focus is on its first action, and the arrows, Home and End move among them. Escape also closes
the flyout opened last (not from a field: there it is the field's), the focus back on its toggle; the page does not hear that press.

**⋯ → No background** takes every surface away: the panel, its flyouts, menus and cards
have no background, frame or shadow, so the page shows between their contents. The
words, buttons, counts and captions float on the theme's ink, tight around them, so
they can't be taken for the site's own; text among other things glows in the ink, and
a hovered control inverts, and an open menu's items are outlined in white. The **saved**
button stands apart: the theme's text color behind it, its words in the ink. The theme's colors stay; the setting holds for every tab and
in the extension's window. Only what is drawn takes a click; the empty parts are the page's (a wheel anywhere
over a list, gaps too, scrolls it; a scrollbar can't be dragged). A bar at the top of the panel moves it
and a grip at its corner resizes it; hold Ctrl to click through even what is drawn. (**Transparent when idle** is another
thing: it fades the whole panel while the pointer is away.)

### Cards

Each detected or saved item is a card. Rest the pointer on its picture (or Tab to it) for a larger
preview, beside the card, else above or below it, never over it; click its picture
(a group's too) to open the media in a new tab. A card shows its
media only on the site the item was found on; anywhere else it shows a placeholder
(see [Privacy and permissions](#privacy-and-permissions)).

| Button | What it does |
|---|---|
| **save** / **saved** / **remove** | Add to or remove from the saved list |
| **copy** | Copy the item's URL (its direct URL when yt-dlp has found one) |
| **download** | Download the item's files; the browser's download settings decide where |
| **×** | Remove from the detected list and block it from future scans (on an image in several sizes, all of them) |
| **n sizes** | An image the site offers in several sizes: list the others under its largest |
| **yt-dlp** | On items with a link: find the linked page's direct media URLs and keep them on the item |
| **get link**, **download video**, **download audio** | YouTube links and a page's own video ([below](#a-pages-own-video)): direct links without downloading, or the full video into Downloads (the button says its size first); see [python/README.md](python/README.md#youtube) |
| **find source** | Every Instagram CDN file whose page is no post or story: find the post, photo or video (see [Replacing expired URLs](#replacing-expired-urls)) |

Links on a card: **Source post ↗** (the page it was found on), **Link ↗** (the page a
thumbnail leads to), **Profile ↗** (an Instagram item's account), and its stream links.
A card found on another page than the one shown (**this page** off) has **go to tab**: it
switches to the open tab showing that page (else the tab of its site used last; **not open**
when there is none). It opens and loads nothing, and only a real click does it.

**The Instagram list groups what belongs together.** The renditions of one file are one
entry: a video's sizes and bitrates (they share the asset id in the address's `efg`) and an
image's sizes (they share its file name); the card shows the best, **n sizes** lists the
others under it, **×** removes them all. The media of one post (a carousel's slides, its
videos and pictures) are one group, **n from one post** (**n from one @account post** once its
account is known), with the post's link, opened with
**expand**; **save all** saves the best rendition of each as one group (**save as group** when they are all saved, but not as one), and **download all n** downloads it (a video with its sound, through yt-dlp as a card's **download** does).
**export ▾** saves the post as one file in two clicks, its details first and its slides in the
order they were found (click through a carousel to its end first, so every slide is found):
**PDF** (the default: a first page with the account, date, post link, slides, likes and caption,
then a page per slide at its own size, each JPEG as Instagram served it, untouched; the account,
caption and link are the PDF's properties too), **long image** (one tall JPEG, the details on top,
the slides under it 1080 wide), or **zip** (`00-caption.txt`, then `01.jpg`, `02.jpg` … as
served). A video is its poster marked ▶ VIDEO (in the zip, `NN-video-poster.jpg`). The files are
fetched by the extension's worker without cookies or a referrer; the file is named
`account_CODE_date`. A file belongs to the post it was found
for: the post or reel open, a story, or on the feed the post of the article showing it. A
file loaded while several posts were in view, and no picture showed it yet, is put under the
one article in view (or `/feed/` when there are several or none) only as a guess: found later
in its own article, it moves there. A file found for no post stays on its own, unless
another rendition of it was found for one.

**On the home feed** each post (an `<article>`) gives its own media its author, date, caption
and likes, read inside that article only: the author is the account named beside the post's
date, not an audio line under it ("Suggested for you", another account's sound) or a liker;
the caption is the text after the author's name lower down, without "... more" (the whole one
replaces it once opened); the likes only when spelled out in full ("and 8,606 others").

**On Instagram stories** the picture showing is detected for the story's own page
(`/stories/USER/ID/`, highlights too). Its account is the one its address names, or for a
highlight the name on the story's own overlay (not the stories the viewer shows beside it,
which name theirs), with the time beside it; the smaller stories beside it, and avatars, are
left out. A story's video comes from the network.

**On the Reels tab** (`/reels/CODE/`) the reel showing is the one the address names: its
account is the name on its overlay (not the next reel's, and never a "username" read from the
page's scripts, which is as likely your own), its caption the text under that name, and only
the video showing is read from the page; a picture the page shows in another reel stays off it. On the Reels tab and on stories, with the panel open, Instagram's own answers are read
for the page of each reel and story the page loads, so a video loaded ahead goes to its own
reel or story, not the one showing.

**On YouTube** each video is one entry: its thumbnail (one address, whatever size or
format the page showed), linked to its watch page and titled as the page lists it.
Videos are found by their thumbnails and by the links that show them (home, search, the
side list, Shorts, playlists), so one whose thumbnail has not loaded yet is listed too,
and so is the video playing. Channel avatars, emoji, storyboard sprites and animated
previews are left out, and so are links in text (a description's timestamps, comments).
Saving the entry, saving its thumbnail from the page, and yt-dlp's URLs for it all land
on the same item. Its stream links (from googlevideo.com, YouTube's video CDN) say what
they are, **360p + sound**, **1080p**, **audio 160k**, and are struck through once their
signed address has expired (its time is in the link's tooltip): **get link** finds fresh ones.

**On a YouTube video's page** the video playing has a card as soon as the panel is on the page,
without a scan, and when YouTube moves to another video: **This page's video**, with the page's
title and the video's thumbnail, last in the list (first when newest come first), whatever the
size filter. The other videos the page shows (its side list, what plays next) wait behind one
row above it, **n other videos on this page · show**.

<a id="a-pages-own-video"></a>**A page's own video, on any site** (not YouTube, Instagram, Reddit or X, which have their
own) is found the same way, before any scan and again as the page's player loads: the video
the page **declares** (`og:video`, Twitter's player, a JSON-LD VideoObject at the top of the
page, not one in a list of related videos), its **largest player** (a video element, or
another site's player in a frame: Vimeo, Dailymotion, Bunny, Wistia, Brightcove, JW Player,
Streamable, Rumble, Loom and more, or any frame whose address says it is a player and is shown
with a video's proportions), and a player **set up in its scripts** (JW Player, video.js,
Plyr, Flowplayer, Clappr, hls.js, dash.js, Shaka, KVS). A player counts at 400×225 or larger
(on a phone, nearly the screen's width); two players of about one size are none of them (a
feed). A streaming player plays a `blob:` address, which names nothing outside the tab: the
playlist it loaded (`.m3u8`, `.mpd`) is read from the browser's record of what the page
loaded, nothing requested. Its card, **This page's video**, is titled as the page (or the
video's declared name), shows the declared picture, the player's poster or the share image,
and says what it can do:

| It says | What it has | What works |
|---|---|---|
| **direct file** | the video's file | **download** saves it, **copy** gives it |
| **stream** | a stream's playlist (**Stream ↗**) | the link plays in VLC; **download stream** has yt-dlp join it into one file |
| **player only** | only a player (**Player ↗** when it is another site's) | **get link** and **download video** ask yt-dlp about the page, then the player |

**get link** and **download video** are there in every case, as on YouTube. The thumbnails
the page shows of other pages (related videos, other articles) wait behind one row,
**n thumbnails of other pages on this page · show**; its own pictures stay.

**On ChatGPT** its pictures (search results, generated or shown images, served from
images.openai.com at addresses with no file extension) are detected, and the one its image viewer
shows at full size is titled by its name and linked to the page under it (**Link ↗**, without the
`utm_source=chatgpt.com` ChatGPT adds). Its diagrams (an SVG written into the picture's address) are listed
as pictures of their own, titled by their captions: drawn at twice their size, on white, as a WebP (never as the
SVG, which could carry script). **Open media** opens one in a tab, the download button saves it as a `.webp`;
Save chat (`.md`, `.html`) keeps each with its caption, and Save styled chat as the page shows it.

**On Google Images** each result is one entry: its full-size picture on top, Google's thumbnail
under **2 sizes**, titled as the page it is on and linked to that page (**Link ↗**; **Source post ↗**
stays the search). The full size comes from what the page tells: a result's link once the pointer
has been over it (Google sets it then), the page's own data, or the preview a click opens. Its size
is the one Google tells until the card loads it, so the size filter (**HD+**, **Full HD+**) keeps
only the large pictures before any of them loads. A result whose full size isn't told yet is its
thumbnail, and becomes its full size once hovered or opened (with **auto** on, at once; else at the
next **scan**). A result not scrolled to yet is listed when the page's data names it. Google's logo
and icons are left out, and so is the id Google adds to shops' links (`srsltid`). Two results from
one page keep their titles but link to neither, and are saved as themselves, as any pictures that
link to one page are. A card shows Google's
thumbnail; where the full size's site refuses it, the card's preview shows the thumbnail, saying so.

### Saved list

**saved n** opens the list beside the panel; n is everything saved, archived items too (the list's title says how many of them are archived). It has three tabs, and a fourth once items are archived, each newest first:

- **saved**: what you saved from pages, and what came from a file and was found again
  since (saved from a page, or its URL replaced in **re-dl**), which then comes to the top;
- **imported**: what came from files, was not found again since, and a re-dl keyword names (the rest of an import goes straight to the archive);
- **re-dl**: the URLs to replace (see [Replacing expired URLs](#replacing-expired-urls));
- **archived** (once there is any): the oldest saved items, kept apart once the list grew large (below).

**A large saved list stays fast.** Only the panel holds the saved items: the extension's window,
or the panel open in the page you are looking at. Every other tab holds a short index of them (a
few hashes an item, no URLs), enough to mark what is saved, so tabs don't each grow with the
list. The saved tab renders the items (each card shows its picture only while near the screen, and lets it go once scrolled far off), so past 1500 items (or about 3 MB) the oldest are archived,
down to 1000: no page is sent them, and no card renders them. **exp → Archive past** sets
how many: 200, 500, 1000, 1500 (the default), 2500, 5000 or never; it keeps two thirds of that,
and lowered, it archives at once. They are still the saved
list's: its exports (the saved tab's and **Everything**) include them. The **archived** tab
lists them as text, 50 at a time, without loading their media; **pull out** brings one back,
and saving one again from a page does too (merged, not twice). **Items from files go to the
archive as they are imported**, except those whose URL contains a re-dl keyword: they stay,
for re-dl to list and pages to replace. Writing a keyword brings the archived imports it
names back; those no keyword names any more go. Replaced URLs not yet exported are never
archived. Pulled out by you, an item from a file is saved. A file that holds a saved item's
URLs marks it imported (they may have expired), so importing your own export or a backup
sends those to the archive too: **pull all out** there brings everything back. Each tab's
export carries its archived items (the saved tab's, the imported tab's, all for
**Everything**). **Clear → Everything** clears the archive too, **Imported items** its imports.

**A page showing something saved sets the saved list on it, without opening it.** When the
page detects media that is a saved item (its address, or the same file under a new signature,
as the card's **saved** says), the **saved** button counts it (**saved 61 · 1 here**); opened,
the list is on its tab, scrolled to it and marked until you click anywhere else (an open list
shows it at once). Nothing opens the saved list but you. **Archived items count as saved**: their cards say **saved** (and **+new**
skips them), and the archived tab opens on them **pulled up**: at its top, under **On pages
lately** (the last 100 pages showed, for every tab), still archived. Each has **pull out**
(back to the saved list) and **×** (no longer pulled up; it stays archived); **pull these
out** takes all of them. Nothing pulls an item out but you: new URLs for it (yt-dlp, its
source found) update it in the archive. Pages hold only a short index of the archive (a few
hashes an item), not its items; **remove** on such a card takes the item out of the
archive. Saving from the detected list opens nothing. Scrolled down, **↑ latest**
goes back to the newest, at the top.

**Updating the extension keeps the saved list and the queue of links.** They live in the
extension's own storage, which a reload, a rebuild of `dist/` or a new version keeps (the queue
with the link it is at). Before a new version first writes them, a copy is kept (the saved list,
its archive, the blocked list, and the queue with the link it was at; the last three versions):
**exp → Backups** downloads a saved list, to import back, or puts a queue back (its links first,
those queued since after them, each once). What does lose it:
**Remove** on the extension's card, or loading it from another folder (an unpacked
extension's identity is its folder: another folder starts with an empty list, the old one
stays with the old folder's). Export first before either.

Which tab is open is one setting for every tab. An item that gets new data keeps its
place: the list skips to it and marks it for a moment. The **exp** menu exports the
saved tab (from **re-dl** too) or the imported one, whichever is shown, as JSON (every
field), a URL list, or bookmarks, and **Everything, saved and imported** as JSON.
**Groups by day and page** there (on the saved tab) exports its items with every field, as JSON
grouped by the day saved and the page found on, each row to **save** (.json) or **copy**: **Today,
this page** (what was saved today from the page the panel is on, or that links to it), **Today,
all pages** (a group per page), **Every day** (a group per day, newest first, with its first and
last save times, and in each a group per page) and **Every page**. Days are the browser's
calendar days; with nothing saved today, the first two name the latest day saved on by its date.
Items saved before 4.120.0 (no save time kept) and imported ones come last in **Every day**
(`"day": null`). The file imports back like any export.
**Choose items to export…** there puts a checkbox on every item of the tab instead, with
**select all** / **deselect all**, how many are checked, and the same exports, of the
checked items only; **done** takes the checkboxes away. The menu imports any of those
files back, several at once: media that more than one file holds, or that is saved
already, is kept once, and what is saved already wins over a file. **Clear → Imported
items** removes the imported tab (what was found again stays), **Everything** both
tabs; **Removed with × (n): unblock…** lists what × removed (only their addresses), each
with **unblock**, and **unblock all**.

**Undo.** For a few seconds after ×, **remove**, **unblock** or **unblock all**, a line under the
panel says what went (`Removed 2: scans skip them`) with **undo**, which puts back exactly that:
a detected item in its place and unblocked, a saved item where it was in the list, the blocked
addresses; the queue's **clear** has the same line in the queue. Several × in a row are one undo.
Only your own click undoes. **Clear** still asks first and cannot be undone.

One saved item is one thing, whatever its URLs do:

- an item saved from a thumbnail (with **+**, or from the detected list when its picture
  links to a page) is the **page it leads to**. Another thumbnail of that page, and the
  direct URLs yt-dlp finds for it, land on the same item;
- Instagram media is a **file of its post**, so a post saved again under new URLs
  updates what is there;
- anything else is its media URL.

### Replacing expired URLs

**re-dl n**, the saved list's third tab, lists the URLs to replace, filling the list;
it stays open in every tab until you pick another. Write keywords there for the URLs that
expire (part of a CDN's host, a signature parameter such as `expires=`), one per line or
separated by commas; change them whenever you like. **`[n]`** in a keyword stands for
any number of one or more digits: `pic-s[n]` catches `pic-s3` and `pic-s250`. Every item that came from an
imported file and has a URL containing a keyword is listed. To check the list you
already have, export it and import the file. A line over the list counts how many are
left to replace, how many of them are ready, how many you opened, and how many were replaced.

- The items of the page the tab shows come first, under the heading **this page** (CDN addresses
  rarely say which page they are from), and the list goes to its top when you come to
  such a page; the other pages' follow. In each part those ready come first, then the rest
  still to replace, then those replaced.
- Each row says where it stands: **ready**, **scan this page**, **not on this page** (it was
  scanned and shows no file of that name), **n candidates** (several files of that name: none
  is taken), **open its page**, **opened**, **no page known**, or **yt-dlp**. Its links read
  **page ↗** (where it was found) and **link ↗** (the page it links to). What goes wrong with a
  replacement is written in the row.
- An Instagram **photo** address names its post (`ig_cache_key`), so such an item opens
  that post even when it was imported bare. A **video** address names none: the replace
  button's tooltip then gives its asset id, length and a loose posting date range. While
  such a video waits, the Instagram panel reads Instagram's own answers in that tab: open
  the account's posts or Reels tab and scroll, and when an answer lists the video,
  **replace** turns green and gives the item its post. Only that video is taken.
- Click an item to open the page it came from, when one is known; it is marked
  **opened**. The page is scanned once on its own when it shows, and the re-dl tab is open
  there too; it stays open though the page shows items that are saved.
- **replace** turns green once the page showed the same file again (same name, same page), and
  replaces the URL, with the address the page showed (not a full-size address worked out from
  it), and with the thumbnail and sizes found with it. **replace n ready**, over the list,
  does it for every row that is ready. For an item with direct URLs **replace** runs yt-dlp on
  its page again instead.
  The item moves to the top of the saved tab, and stays listed here, marked **replaced**,
  with its new URL in place of the old: click it to open it in a new tab.
- After a replacement the saved list's menu reads **exp\*** until you export: the
  saved tab's export carries the new URLs. An export of checked items counts for those
  items; the replaced ones leave the re-dl tab once exported.

When several detected files could be the same media, none is taken.

**find source**, on every card of an Instagram CDN file whose page is no post or story (a
bare URL from a file, one found on a feed or profile), next to **Source post ↗**, finds its
post by what can tell, photo or video: a copy of the same file detected for a post (a video by
its asset, a picture by its file name, whatever its size), else a photo's own address, which
names its post (`ig_cache_key`; a carousel's slide may name only itself, which is why a detected
copy comes first); else it searches (**searching…**, click again to stop) until an Instagram tab
with the panel open is shown the file: open the account's posts, Reels or stories there and
scroll, and Instagram's own answers name its post (a carousel's slides their post's, a story its
own page). Found, it is the card's **Source post ↗**, and a saved item keeps it (one found on
another site keeps that page). A bare URL shows no **Source post ↗** of its own. A file no page
Instagram lists anymore can't be traced: the search then stays open until you stop it.

### Thumbnail overlay

Hover an image or video that links to another page (at least 60px on each side):

- **+** (top-left) saves the thumbnail (in the largest size its `srcset` offers), the
  page it links to, the page you are on, and a title read from the page. On Instagram, **+** on an open post or reel saves everything
  captured for that post.
- **×** (bottom-left) hides the thumbnail's card until the page is reloaded.

A large video that is the page's own player counts too; its link is the page itself.
A video that is no link, in a card whose picture links to one page (`<a href><img></a>`), is that
page's: a site's hover preview (a webm played over the picture, or instead of it when smaller than a page's own player)
is saved with the video page's link, not the page you are on (4.118.0).
A thumbnail that is not itself a link gets its card's link: the card's only page, else
the one most of its links lead to, else the one its picture links to, else the one its title links to (not the author's
or channel's); when that still leaves it open, there is no **+** (save it from the
detected list instead). Links made with `data-href` / `data-permalink`, links a site
only sets when the thumbnail is hovered, and thumbnails inside web components (open
shadow DOM) are found too.
A thumbnail whose page is already saved shows **✓**.

**A card's picture and its preview video are one card** (4.131.0). On a video site's card (a picture
linking to the video's page, the preview playing over it while hovered), **+** on the preview saves it
with the picture as its poster; **+** on the picture saves the card's preview when it is known (playing,
or detected and named by the same number, as `…/54356778/8_240.jpg` and `…/54356778-preview.webm`), the
picture its poster (**Save video and its link**); and the picture and the video saved one after the other
under the same page are one video card, its poster the picture. Elsewhere an image's **+** is as before.

**+ on a card's title link** (4.129.0; a dashed **+ link** tile since 4.131.0, **Save this title with its
thumbnail / video**): over a card's text link (a card being a picture that links to a page
and a little text: its title, uploader, counts), **+** sits at the link's start. It saves the title's page,
titled with the link's text, with the card's picture; or, where the card's preview video is playing or was
detected (a detected video whose file name carries a number the card names, as in
`…/54356778/8_240.jpg` and `…/54356778-preview.webm`), the video with the picture as its poster
(**Save this video**). A link other cards share (an author's), an article's or a post's links, get none.

**A video and the picture drawn for it are one item: the video** (4.113.0). On X, **+** over a
video's player, or over the picture X draws for a video (one whose player isn't started, a tile of
a media grid), is **Save this video**: the video's file where X's answers named it (a GIF's
always), the picture as its poster, under its post with the post's text and counts. While no file
is known for it, the poster is saved standing for the post's video (yt-dlp's buttons on its card
find the file). On Instagram a reel's cover is an image of its own drawn in the player's place: **+**
over either saves the reel's video with the cover as its poster (the cover alone while the video
is only a stream, with nothing captured). In the lists the card shows the poster, and its preview
(rest the pointer on it) plays the video. A scan on X lists a video without its poster beside it,
and Instagram's capture lists a reel's cover only until its video is found: a poster listed before
its video was known leaves the detected list then (a saved copy stays saved).

**TikTok** (4.114.0). On tiktok.com, **+** over a feed item's video (or its cover), a grid tile
linking to a video, or a video page's player is **Save this video**: one card linked to the
video's own page (`/@handle/video/<id>`, which the feed names nowhere), the cover as its picture,
the author, caption and date, and the video's file and counts where TikTok's answers named them.
The page plays its video from a blob, so its file is read from TikTok's own answers to the page,
only once a hovered video lacks one (see Privacy), or from a video page's own data; a video whose
answer came before is saved without its file (yt-dlp's buttons on its card find it). The card's
preview plays the file. A LIVE card and the feed's empty placeholders get no buttons; **×** hides
the whole item and pauses it.

On Google Images, **+** on a result (or on its open preview) saves its full size, with Google's
thumbnail, the page the picture is on and its title; a link to Google's `/imgres` page counts as
the page it names, here and in a scan.

The detected list takes the same links: a scan gives each picture the page its link or
card leads to (its **Link ↗**; **Source post ↗** stays the page it was found on), so
saving it from the list saves both, as **+** does. Pictures under 60px, links to a file,
the page's own player, and a picture that cards linking to different pages share (a
placeholder) get none.

### Saved items' links

Builds before 4.56 saved a picture with the page it was found on but not always the page
its thumbnail links to. Now, when a page of a site you turned on shows a thumbnail of a
saved picture (archived or imported too), linking to one page:

- a saved item **with no link takes that link** (its **Link ↗** appears), without a click;
- a saved **video linked to the page it was found on** (a site's hover preview webm saved with
  **+** before 4.118.0, which took it for the page's own player) **takes its card's link** the
  next time the preview plays on a page, without a click; its card's **⇄** offers the old one back (4.119.0).
  Without a hover too, for a saved video with no link or linked to the page it was found on: on any page of that site, a card that names the number in the video's file
  name (`…/54356778-preview.webm`) in its picture's address (`…/54356778/8_240.jpg`) or its `id`/`data-*`, and no other
  card naming it, gives the video its link (4.123.0);
- a saved item **with another link takes the one just found** (4.128.1), and its card gets **⇄**
  beside **Link ↗** offering the old one. Hover or click it for both links, the current one marked:
  **use this** switches back (the other is then the one offered), **keep** declines the other, which
  is not offered again. X's and TikTok's items, and a post's own video, keep their post's link and are
  only offered the other;
- an **archived** item that takes a link comes back to the saved list with it (4.128.1);
- a video **saved again from another link** (+) is the same item, with the new link, the old one
  offered on **⇄**; archived, it comes back first.

A link several pictures of the page lead to (an album, an author's page) is none of
theirs and is not taken. A link another saved item already has is never taken either,
nor offered to switch to: the two would become one item. Matching is by the picture's
address (its largest size, the size shown, or a video's poster): an item whose address
has expired since (a signed CDN address) isn't found this way; re-dl replaces those.
Instagram's items are their post and are left alone.

It only looks at the saved list's index the tab holds anyway, a second after the page
last added media, and sends nothing for what isn't saved: it adds no request, element or
listener to the page beyond the overlay's own. To turn it off: **options → Check saved
items' links** (on by default).

Instagram cards say what they were found on: **Post**, **Reel**, **Story** or
**Profile** (an account's grid, reels or tagged tab) before the media type, and a post's
group says "from one reel" or "from one story".

On a post's own page, or with a post open in a modal over a profile, only that post's own
slides are its group. The thumbnails around it (the **More posts from @account** grid under the
post, the profile grid behind the modal) each go to the post they link to, with that post's
account, as their own cards; posts the page's data still holds from the page visited before are
not listed.

### Finding a page's media with yt-dlp

Three places run yt-dlp on the page you're on:

- **html → Video and sound: yt-dlp → Find this page's media** / **Download this page's video** in the
  panel (Instagram's too);
- **yt-dlp** among the on-page button's quick actions (hover it);
- **right-click the toolbar button → yt-dlp: find this page's media / download this
  page's video**, on any site. On a site the extension is off for, yt-dlp gets only
  the page's address and the page itself is not touched (no script goes into it, and
  so no player's own source is tried after); the button's badge shows **…** while it
  works, then how many URLs it found, **↓** for a download started, or **✗** (the
  tooltip says why).

Find asks yt-dlp for the page's media and saves
the best file with picture and sound (else picture and sound apart) on the page's saved
item. Download has yt-dlp download the video, picture and sound in one file, into its
folder. When a site answers
with a rate limit, nothing more is run on it for 15 minutes. Needs the Python setup. The URLs are saved for
the page the button was clicked on, even if the tab has moved on to another by the time
yt-dlp answers. Each step (the command run, how it went, what is tried next, and a hint
at the fix when it fails) shows under **logs** in the panel; **options → update yt-dlp**
fixes the commonest failure. See [python/README.md](python/README.md#when-yt-dlp-finds-nothing).

**The guard log**: the logs also say, marked ⛨, what the extension did that touches your
privacy or the page's reach: each request it made for the page and what it kept from the
site (files fetched for a saved page: no cookies, no Referer, no redirects; a clean copy;
yt-dlp, which contacts the site from your computer; downloads, which the browser makes
with the site's cookies), each address it refused (one on the local network that a
public page named), when the extension's window starts or stops blocking local-network
media, and each made-up input the page fired that it ignored (a Ctrl key, Ctrl+Space, a
hover, the event that removes an old copy). **details** under a line shows its facts, and
**code** the source that decided it. **⛨ guard n** in the logs shows only these.

The URLs are kept on one saved item: the one saved from a thumbnail that links to this
page, else a new item for the page. Running it again replaces them. A thumbnail whose
link redirects to another address is not recognised as this page; use that item's own
**yt-dlp** button, which follows the redirect.

### A queue of links

For a run of videos or articles to go through without a tab each. Right-click a link on any page →
**Add link to the queue**; or hover the on-page button → **queue**, and paste links into its field
(every link in the pasted text is added), or **+ this page**. What isn't added is said beside the
field (**already queued**, or **queue full** at 200 links: room is made by dropping links already seen,
the oldest first, and only with none seen is a new one refused; the right-clicked one then shows
**full** on the toolbar button). An address over 2048 characters isn't queued. While links wait, **queue n**, **‹ prev**,
where the queue is (**3 / 10** and that link's title) and **next ▸** sit beside the on-page button on
every site that is on. Links stay in the queue once opened: **next** sends the tab you are in to the
link after the one the queue is at (the first, to begin), **‹ prev** to the one before. **queue n**
opens the list: each link with its picture and title where the page it was added from showed them
(a YouTube video's picture by its address), the one the queue is at marked and those before it
dimmed; click one to go to it, and the queue is at it (its title is the link itself: opened in a new
tab or copied, the queue stays where it was), × to drop it (dropping the one it is at leaves it at
the one before), **clear n** under the links for all, with **undo** for ten seconds after. Escape
folds the opened queue to its count. The queue's **⋯** exports it, as JSON (each link with its title
and picture) or as a Markdown list (`- [title](address)`, which pastes into Obsidian), and imports
such a file, or the web addresses of any text. **reader** goes to it in the tab (the queue then at it) and asks Obsidian Web
Clipper to show its Reader over the page, where the on-page button, the queue and **save slides** stay.
The clipper as published doesn't take such a request: a few lines in its code do
(`clipper-reader-request.md`), then set its id in **reader id**, in the extension's window's queue only (chrome://extensions, the clipper's
card; the Chrome Web Store's is the default): a page can't choose which extension is told a tab's id. Without them the tab goes to the link and the queue
says to press Alt+Shift+R, the clipper's own shortcut for its Reader (said where the queue is open,
not beside every tab's button). The clipper is asked only while the tab is on that very link once
loaded: if you went on elsewhere meanwhile, or the link redirected, it isn't, and the queue says so. On a tab with no web page of
ours (a new tab, another extension's page) the extension's window shows the queue. **⋯ → Queue**
opens the queue as a flyout beside the panel, in the page or the extension's window; on the page,
the queue's **hide** takes it off the page until a link is added or it is opened again. In the extension's window
while it follows no tab (none open yet), next, prev, reader and the links are off ("No tab to open it in").
On a site that is off the queue is not on the page: right-click the toolbar button → **Queue: go to
the next link**. The queue is kept in the extension, shared by every tab, and survives a restart.
A link's picture shows beside the on-page button only on its own site's pages (YouTube's on
YouTube), so no other site learns what is queued; the extension's window shows every public one.
It looks and behaves as the panel does: its theme and face, **No background**, **Transparent when
idle** (the panel's ⋯ menu), and Ctrl held to click the page under it.

### Saving the page, its article or its chat

From **html** in the gallery panel's header, or by hovering the on-page button:

- **Save page** saves the whole page as one HTML file that opens offline, the way
  SingleFile does: scripts removed, stylesheets, fonts and images embedded. With
  **Load everything before saving** (options) it first scrolls to the end until no more
  content arrives, so lazy images and infinite-scroll galleries load (**stop & save**
  keeps what has loaded). Media the gallery scanner finds while scrolling that the page
  no longer shows (full-size versions, items a gallery dropped) is added at the end,
  each image once in its largest size, and none the page shows in some size.
  Videos are linked unless **Embed the page's own video files** (options) is on, or Videos is **video file**; files over 40 MB always stay linked.
- **media in saves** (the foot of the html menu, a click folds it open; also in Options under
  Saving pages) says what every save keeps of pictures and videos, kept for you in every tab:
  - **Pictures: largest** (the default) takes each picture's largest size the site offers
    (its srcset and `<picture>` sources, a lazy loader's full-size address, a link around it
    to its file, Twitter's original), the way the detected list finds them, not the size the
    page happened to show; the file still shows it at the size the page did. Save page, the
    styled saves and Save chat embed that file (Save chat reads the page's own pixels, at their
    own size, when the page already shows the largest); if it can't be fetched, the one shown.
    Save article links it. **as shown** keeps what the page showed, as before.
  - **Videos: picture + link** (the default) turns another site's player (YouTube, Vimeo,
    Dailymotion, …) into its picture (YouTube's largest), linked to the video's page, with a
    "▶ title (site)" link under it: the saved file still asks the network for nothing when
    opened. **player** keeps it playable (YouTube from `youtube-nocookie.com`, Vimeo with
    `dnt=1`, sandboxed, its link under it): it loads from its site each time the file is
    opened, which the menu says when you pick it. YouTube may refuse to play in a file opened
    from disk (it wants to know the page it is on); the link always works. In Markdown it is
    `![title](watch link)`, which Obsidian plays. **video file** puts the video itself in the
    file (up to 40 MB): a page's own video files, and another site's player's file as yt-dlp
    finds it (the Python helper, `python/README.md`); else its picture and link. Markdown never
    holds a video: there a file is linked.
- **Open clean copy** fetches the page again under its site rule (see Clean copy
  below), whatever the option says, and opens it in a new tab to read instead of
  saving it: the same self-contained copy as Save page, shown in a tab of the
  extension's own, where no script of the page runs and the site can't reach it. Its
  links open in new tabs; **save .html** keeps it. Its pictures are embedded too, each
  at the largest size the page offers (with Pictures: as shown, at a column's size). The tab gets the copy once:
  reloaded, it says to open it again.
- **Save article** / **Copy article** reads the article from the page (or the full text
  in its structured data) and exports clean HTML, each picture at the size the page
  showed it (a byline's small headshot stays small), a diagram's labels where the page
  laid them over its picture, and nothing of a list that held only buttons.
  **Save article (.md)** exports it as
  Markdown instead: the title, byline, date and link first, then the body, without the
  headline repeated and without pictures the page showed as icons (under 100px) or a
  diagram's labels. Every Markdown file (article, slides, chat) opens with Obsidian's
  properties: `title`, `source`, `author` (a video's `channel`; a chat's `site`),
  `published`, `created` and `type` (`article`, `video` or `chat`), each a quoted line;
  no `tags`, so the cs-learning hub, which hides the block and reads only its tags,
  files nothing under a tag.
  A saved file is named after the page's title as it is written, letters and digits of
  every script kept (`日本語のチャット-2026-11-22.md`); only what a file system or an
  Obsidian link can't hold (`<>:"/\|?*#^[]`, control and direction marks) becomes `-`,
  and a long title is cut at 60 characters.
  **A video's transcript** (Obsidian Web Clipper's reader on a YouTube page, or a note it
  clipped: one line per caption group, its time beside it) is regrouped into paragraphs
  in all three: a new one at each chapter heading, when the speaker changes, and after
  the line that takes it to 100 words. Each paragraph starts with the time of its first
  line, a link to the video at that moment (`…/watch?v=ID&t=18s`; the time alone, in
  bold, where nothing says which YouTube video it is). The title, channel and date above
  it are the reader's own (YouTube's page data can still describe the video the tab
  first opened on), and the reader's player switches are left out. The times the rest of
  the article writes out (the chapter list in a video's description, "00:47 The problem")
  link to the video there too. With the reader open
  on a video, **save article** is what lights.
- **Save slides** (in the article's row, only on a page with such a transcript) makes one
  HTML file that starts with the video's title, channel, date and link, then its
  description (its chapter times linked), then a slide per transcript paragraph: the video's picture at that paragraph's time on
  the left, the chapter, the time (the same link) and the words on the right; a slide
  fills the screen, and prints as one landscape page. The pictures are copied from the
  player in the page: the video is silenced and paused, moved to each time in turn (a
  second or two each, as the player loads that part), and put back where it was, as loud
  and playing if it was. Play the video for a moment first, so the player has a
  picture, and wait out an advert. **stop & save** ends it early, the remaining slides
  without pictures. A picture is at most 960px wide, a WebP inside the file (a JPEG from
  a browser that writes no WebP), which asks the network for nothing when opened: a
  file is a third or less of what it was to 4.87.0 (1280px JPEGs: 15 MB for a lecture
  of a hundred frames). A protected video (a rented film) gives no
  picture, and neither does a player in another site's frame.
  A picture that stays up while several paragraphs are said (a slide of a lecture) is
  written once, those paragraphs one under another beside it, each with its time; only
  paragraphs one after another share a picture, so one the video comes back to later is
  written again there. Two frames count as the same when all but 1% of the picture is
  alike: a line added to a slide makes a new one. Printed, a slide with more words than
  fit its page goes on over the next ones, the words under its picture then across the
  page.
  **Save slides (.md)** ("slides md") writes the same as Markdown, for a reader that
  shows it (the cs-learning hub, Obsidian): Markdown has no side by side, so each slide
  is its picture, then its time and words, with a rule (`---`) between slides and a
  `##` heading where the chapter changes. The pictures are in the file, named in the
  text (`![The video at 0:18][frame-3]`) and kept on lines of their own at its end, as
  Save chat's are.
- **Save styled article** saves the article alone the way Save page saves the page: the
  site's own styles, fonts and pictures embedded, so it looks as it did on the site
  (charts and diagrams included), without the site's menus, sidebars, footer, share bars,
  buttons and ads. It follows the Save page options (load everything, embed videos,
  clean copy). It scrolls to the article's end even where the page had locked scrolling
  (a dialog, a sign-up wall) or cut the article off in a box. Where the site keeps its
  title outside the article (its header), the article has no heading of its own, so the
  page's title, the one the file is named after, is put on top as one. Save article stays the
  plain, readable copy. On an Ultimate Guitar tab it exports
  the whole sheet instead, each chord over its word, with a fingering diagram for every
  chord in the song.
- **Save chat** scrolls through a conversation on claude.ai, ChatGPT, Gemini or Google's
  AI Mode (`google.com/search?udm=50`, `google.com/ai`) and exports it as Markdown, HTML
  or JSON, thinking and tool steps included. The HTML is one readable file of its own:
  the messages only, in clean markup, with no script and nothing of the site's styles.
  Pictures the page holds (the site's own, attached files) are kept inside the file, read
  from the page without asking for them again, at most 2000 px a side; another site's
  picture or icon stays a link the file loads when opened. In the Markdown file a kept
  picture is named where it stood and its data sits at the end. Folds (a thinking
  section, a step's output) are opened to read them and closed again, and saved shut
  under what their button says ("Thought for 4s"): a `<details>` in both files. In the
  Markdown file a fold is one block of HTML, what it holds included, with no blank line
  in it, so it stays shut in Obsidian as on GitHub (Markdown inside a fold would need
  blank lines, and Obsidian then shows the fold empty and its text open under it). An
  icon with a name is that name ("Merged PR #21"). An AI Mode reply ends with its
  **Sources**, each once; the page's buttons, tooltips and feedback form are left out.
  Both exports keep a prompt's line breaks as typed, formulas as their TeX (`$x^2$`),
  code blocks inside lists, task lists, and text the chat shows literally (`2 * 3`,
  `<div>`) as text. A chat page of your own made like ChatGPT's newer ones is known by
  its markup, whatever its address (a message is a `data-chatgpt-search-unit-key`
  element, its key ending in `:user` or `:assistant`), and a long chat that keeps only
  the turns near the screen in the page is still saved whole. Each message's heading
  has its time where the page tells one: on claude.ai every message's; on a
  ChatGPT-shaped page a prompt's from the time above its turn and a reply's from its
  **⋯** (More actions) menu, which Save chat opens, reads and closes again for each reply
  as it scrolls past (you will see the menus flash; no item of them is pressed); on
  AI Mode the day of each turn, which is all the page shows. A time the page gives in
  words is kept in its words ("Jun 3, 2025 at 4:51 PM").
  On a claude.ai project's page, the project's chat is saved first and the thread open
  beside it after it, never side by side: each thread is marked in the chat where it
  starts (`↳ Thread: name (Resolved)`, the saved one `saved below`), and the thread
  follows under `↳ Thread: name` as a sub-thread, its messages a heading deeper (set in
  by a rule in the HTML; `threads` in the JSON). Checklists come out as task lists, a
  reply's outputs as a list of links, attached pictures and files by name. Only the
  thread that is open is saved: open another and save again for that one.
  **From here or from the top.** Save chat (md, html, json, and **save chat** above the
  on-page button) first asks in the status line where to start: "Save chat from here
  (message 14, “How do I…”) or the top?", with **here**, **the top** and **cancel** (or
  Escape; **here** has the focus, so Enter answers it). **here** is the message your
  selected text starts in, when it is in the chat; else the first message whose top shows
  in the chat's view, the one you scrolled to. It is worked out as you choose Save chat, so
  scrolling while it asks doesn't change it. **here** loads nothing older, which on a long
  chat is much quicker: the chat is scrolled so that message is at the top and read from
  there to its end; the messages before it are left out (by their number on claude.ai, else
  by their place in the page, older turns the site loads meanwhile included). **the top** saves all of it, as
  before. At the chat's top with nothing selected in it the two are the same, and nothing
  is asked. On a claude.ai project's page, **here** saves only the chat or thread it is in:
  from a message of the thread beside the chat, that thread alone; from the chat, the chat
  without the thread. The file says under its title where it starts ("Saved from message
  14, “How do I…”: the messages before it are left out."; `from` in the JSON), and the
  status says "Chat saved from here: n messages". While it asks nothing else starts,
  closing the panel keeps the question (above the on-page button), and turning the site
  off drops it, saving nothing. The answers act on your own click only.
  On any other site, **html → Save chat** takes the page's main
  repeated list as the messages, without saying who wrote which.
  **Save styled chat** (4.124.0, **html → Chat → styled html**) saves the chat the way it
  looks on the site: its messages in the site's own markup, classes and stylesheets, with
  the site's fonts and pictures inside the file, as Save page does, but only the chat's
  list and what it sits in (the page's sidebars and other parts are left out). It asks
  "from here or the top" and scrolls the chat like Save chat, copying each message as it
  shows while it is read, so a long chat whose list keeps only the messages near the
  screen is still saved whole, in order. Folds the reading opens stay open in it. No
  script, and the file asks the network for nothing when opened (the same policy as Save
  page). The file ends in `-styled.html`; the status says how big it is and how many
  files it embeds.

**Archiving X** (4.99.0). On X, **html → X posts: archive → archive json** scrolls the list of posts the
page shows to its end and saves every post as one `.json` file in the saved list's own shape
([What an item holds](#what-an-item-holds)), which **import** reads back (saved → **exp** → **From
files**, as its message says): the posts go to the **archived** tab, listed on top under **Just
imported from x-….json**, with **pull these out to saved** to have them in the saved list with their pictures. It is meant for your
bookmarks (`/i/history`, formerly `/i/bookmarks`), your likes (`/i/history/likes`, formerly
`/<you>/likes`) and any account's timeline (`/<name>`, `/<name>/reposts`, `/media`,
`/with_replies`, `/highlights`, `/articles`; the file is named after the account): there the **html** button's dot
lights and **archive x** shows above the on-page button; on any other X page it is in the menu
only. X keeps only the posts near the screen in the page, so each is read as it comes, as it
changes and as it goes. Scrolling goes as fast as X lays the list out; when X shows "Something
went wrong", its **Retry** is pressed, five times in a row at most. It ends when nothing new has
come for 20 seconds, when you press **stop & save**, or when you leave the page, and saves what
it has. **pause**, beside **stop & save** wherever that shows (the panel, above the on-page
button, the extension's window), stops the scrolling, the Retry and the 20 seconds' count: the
posts you scroll to by hand are still read, and the status says how many. **resume** goes on
from where the page is then, the 20 seconds counted afresh; **stop & save** saves what there is,
paused or not. Keep the tab showing: a hidden tab is given no frames and waits. Archiving again
on the same page, without reloading it, goes on with what was read and saves all of it; a run on
another page in between forgets it (a tab keeps one page's posts, not every list it archived).

Each media is one entry with its post (`postUrl`), author, text, date, avatar and counts; a post
with several is one group; a post with none is one entry whose `mediaUrl` is the post itself.
A post's media is what X's own answers named for it as the page loaded the list (the extension
reads those on X; 4.112.0), so a video whose player X hadn't drawn yet, or a post scrolled past
at once, still has its media; what the page shows besides (a link card's picture) is added.
A picture is its full size (`name=orig`), the smaller size as `thumbnailUrl`. A GIF is
its `.mp4`. A video is the largest file X named for it, its poster as `thumbnailUrl`; where none
was seen, the poster (also its `thumbnailUrl`, so its card shows it) with `linkUrl` the post and
`pageVideo`, for yt-dlp to find later. The extension asks X for
nothing and writes nothing into the page: X sees the scrolling and the Retry.

**Clean copy (site rules)** (options) makes Save page and Save article work the way
[Ladder](https://github.com/everywall/ladder) and
[Periscope](https://github.com/reynaldichernando/periscope) do: instead of what the tab
shows, the page is fetched again without your cookies and with the headers its site
shows full articles to (Google's crawler by default; per-site headers, cookies and
query parameters from Ladder's ruleset), and the site's overlays, ads and paywall
banners are removed. The rules are in `src/lib/siteRules.ts`. Ladder's rules inject
scripts, which an extension can't run, so each is ported as what it removes. Without
the option, what you get is what the site sent your browser: if it only sent an excerpt,
that is the article.

It works where the site shows the crawler more than you, in the HTML itself. It does
not where a site checks that a "Googlebot" really comes from Google (many large news
sites do, and then answer with a block page or the paywalled one), or where the
article only arrives through the page's scripts, which a clean copy never runs. Then the
page as the tab shows it is used instead (`src/lib/cleanCopy.ts`): Save page, Save
article and Open clean copy save or open that, and the status line says why there was
no clean copy. That happens when the site answers with an HTTP error (such as the 403
bot protection gives a crawler with no cookies), with a bot check's page (Cloudflare's
"Just a moment...", Akamai, DataDome, HUMAN/PerimeterX, Imperva, AWS WAF or a captcha,
told apart by what only their block pages hold, on a short page), or with an article
shorter than the one the tab shows. An excerpt both sent shows as "Only N words". Corsfix, as a proxy, may
refuse it: outside local development it answers the origins registered with it, and
an extension's is not one. Another proxy of its kind (or your own) may be needed.

The site sees your IP address on that request, as on any other; an extension cannot
hide it. To fetch through someone else instead, set **via proxy** to a CORS proxy
(Corsfix style, the page's address appended, e.g. `https://proxy.corsfix.com/?`): the
site then sees the proxy's address and the proxy sees which page you asked for, which
is what Periscope does. For everything else (previews, saving a page's files, yt-dlp)
your browser's own proxy or VPN applies; yt-dlp also takes `--proxy` in its config file.

### Page capture on a phone

`mobile/` is the same Save page and yt-dlp, for a phone, outside the extension: a web app
(`mobile/index.html`) and the small server that serves it and fetches for it
(`npm run capture`, i.e. `python3 mobile/server.py`: Python's standard library and the host's yt-dlp helpers;
the cs-learning hub's `npm run start:network` starts it too when this repository sits beside it). Open
the address it prints on the phone, type the pairing code it prints, add it to the home
screen. Type or share an address: the page is saved as one file that opens offline (kept on
the phone, and in `~/Captures/<site>/` on the computer), its pictures, videos and sounds are
listed to share, save or keep, and yt-dlp's video or audio is a tap away. Beside the
cs-learning hub it serves HTTPS at `https://learner-servr.local:8765/` with the hub's
certificate, and the hub shows `~/Captures` as a folder (`npm run add-folder -- ~/Captures`
there). **Every part** has the server's headless browser open every tab and "show more" of
the page and record it all as a WACZ (Webrecorder's archive format) beside the copy, with a PDF and
a full-page picture; with ReplayWeb.page installed beside the server, **Replay** opens the archive
with the page's own scripts, on an origin of its own, nothing asked of the internet.
Everything else: [mobile/README.md](mobile/README.md).

## What an item holds

Exported JSON has one object per item, except media saved as a group: **save all** on a post's
group (a carousel's slides) or a burst saves them as one, and the export lists them as one entry
where the first of them was, `{ "group": "<the post's address, or the burst's first file>",
"items": [ … ] }`, each item with its own fields below. An item saved on its own (with its card's
save) stays its own object though the detected list grouped it; a group of which only one item is
exported is that item. Importing the file keeps the groups. A group whose items are all saved,
but not as one group (each on its own, or before 4.76.0), offers **save as group** in place of
**all saved**. A saved list from before 4.76.0 was grouped once by post on updating: two or more
Instagram items of one post, in the list or its archive, became that post's group.

| Field | Meaning |
|---|---|
| `mediaUrl` | The item's media: the file itself, or the thumbnail for an item saved with **+** |
| `postUrl` | Where it was found: the page, or the post for Instagram and X/Twitter media. An X archive's entry for a post without media has the post as its `mediaUrl` too |
| `linkUrl` | The page the item's thumbnail links to (with **+**, or as the scan found it) |
| `directUrls` | Direct media URLs yt-dlp found for `linkUrl`, or a page's own video's file or stream as the page named it; these usually expire |
| `pageVideo`, `playerUrl` | The item is the video its page (`linkUrl`) plays ([A page's own video](#a-pages-own-video)); the other site's player it plays in |
| `audioUrl` | A video's sound, when the site serves picture and sound apart (Instagram reels, YouTube): the two are one entry, the video carrying its sound. Exports fold a sound saved on its own into its video when both are in the list |
| `videoUrl` | On a sound whose video is not in the list: the video it plays with |
| `thumbnailUrl` | The address the page displayed for the media, when it is another: a video's poster, the smaller picture shown of an image |
| `sizes` | Saved images: every size the site offered when it was saved or last replaced, largest first, each `{ url, width?, height? }`; `mediaUrl` is the one saved |
| `title`, `caption`, `username`, `avatarUrl`, `postedAt`, `likes`, `reposts` | Details read from the page |
| `source` | `instagram` or `gallery` |
| `isVideo`, `isAudio`, `width`, `height` | Type and size |

Direct URLs from Instagram, YouTube and similar CDNs stop working after hours or days.
The page and post URLs do not, so an expired item can be found again from them: see
[Replacing expired URLs](#replacing-expired-urls).

## Privacy and permissions

Nothing is sent to any server of ours; there is none. What the extension does do:

- **Stores** the library in the extension's own IndexedDB and settings in
  `chrome.storage.local`. The detected list is capped at 2000 items and the blocked
  list at the last 5000; the saved list is not capped, but past 1500 items (your choice,
  **exp → Archive past**) its oldest are archived apart (still exported). A copy of the saved list is kept before each new
  version first writes it.
- **Runs only on sites you turn it on for**, until you turn it off (across restarts). Every other page
  gets nothing of it: no script, element, listener or font, so neither the page nor its
  trackers can see it or set it off. (The permission to reach every site, `<all_urls>`,
  is what lets it run wherever you turn it on, and fetch a saved page's files.)
- **Reads which stream playlists a page loaded** (`.m3u8`, `.mpd`), on sites you turned
  on, from the browser's own record of the page's loads (a PerformanceObserver): no request,
  nothing the page can see. It is how a streaming player's video is named.
- **Reads TikTok's answers to its page** (tiktok.com, when turned on) only once you hover a video
  whose file isn't known yet, for two minutes after the last such video, and never while the site
  is off: the page's `fetch` and XHR are wrapped meanwhile (which the page could notice), and
  answers naming a video's file are read for it; every address taken must be TikTok's. The saved
  card's preview then plays the file in the page, asked for as TikTok's own player asks.
- **Does not fetch URLs just to measure them during scanning.** Sizes come from images
  already loaded by the page and from visible card previews. Unknown sizes remain
  visible until measured. Previews can request media the page has not loaded, including
  guessed full-size URLs, and the browser may send cookies with those requests.
  Cards load media only on the exact origin (scheme, hostname and port) where the item
  was found. Elsewhere they show a placeholder, because a page's service worker can see
  the addresses of media loaded in its pages.
- **Keeps the panel closed to the page it sits in**: a page's own scripts cannot read
  what the panel shows or press its buttons, and key presses and pointer moves a page
  makes up are ignored.
- **Sends the page's HTML to the local Python host** when you scan with Python detectors
  on (off by default; an existing explicit setting is preserved). This includes
  logged-in content. It stays on your machine, but detector scripts are code you chose
  to run. After a missing-host error, automatic scans stop retrying until a manual scan
  succeeds or the page reloads.
- **Runs yt-dlp** on a page only when you click a yt-dlp button.
- **Fetches a page again** only for a clean copy: **Open clean copy**, or Save page and
  article with the option on (off by default). That request goes to the page's own site, without your
  cookies, and claims to be Google's crawler (or what the site's rule says). The
  header change is a session rule that matches only the extension's own request and is
  removed as soon as it answers; the page's scripts are never run. Ladder's forged
  `X-Forwarded-For` (Google's address) is not sent. With **via proxy** set, the request
  goes to that proxy instead, which then knows the page you asked for.
- **Saving a page** fetches its stylesheets, fonts and images to embed them: from the
  page's own site with its cookies, from any other site without cookies (those would be
  third-party cookies, which tracker blocking withholds). Images the page could not load,
  usually because tracker blocking stopped them, and 1×1 tracking pixels are left out
  rather than fetched. The page is copied into a document with no window, so copying
  it (or its article) loads nothing the page had not. Nothing else is sent anywhere.
  The saved file carries a Content-Security-Policy that blocks scripts and every
  request: opened, it asks the network for nothing, except a linked video or sound
  when you play it.
- **Can be noticed by the pages you visit.** Its button and panel are elements in the
  page (closed to the page's scripts), and on X a page-world script reads the API's
  answers for video addresses. Nothing identifying you or your library is exposed; the
  font names it adds to a page are made up afresh on each page and name no font. A page
  can lay its own element over the panel (as over anything), but cannot read or press it.
  In the extension's own window (⋯ → Open in new window) the panel is out of every
  page's reach: the page can't see, cover or close it.
- **Never fetches your local network for a page.** Addresses on it (`localhost`,
  `10.x`, `192.168.x`, `.local`, …) named by a page are refused by the worker unless the
  page is on one too: for saving, downloads and yt-dlp alike, and for the pictures the
  extension's window shows.

| Permission | Used for |
|---|---|
| `<all_urls>` | Running on the sites you turn it on for; fetching a saved page's files |
| `storage` | Settings and sync between tabs |
| `unlimitedStorage` | No storage quota for the library, its archive and backups: a write never fails for room |
| `scripting` | Putting the panel on a site's pages when you turn it on there |
| `contextMenus` | The toolbar button's right-click menu (yt-dlp on the page you're on) |
| `nativeMessaging` | The optional Python host |
| `downloads` | Cards' **download** button |
| `clipboardWrite` | Copy buttons |
| `declarativeNetRequestWithHostAccess` | A clean copy's headers, on that one request; and no cookies for the pictures and videos the extension's window shows |

## Development

```bash
npm run dev          # build, then rebuild every bundle on change
npm run build        # build once into dist/; keeps page capture's replay at its pinned version, if installed
npm run build:orion  # the build for Orion on iOS: dist-orion/ and the .zip/.xpi to install ("Orion on iOS")
npm run replay:install   # page capture's replay (ReplayWeb.page, AGPL-3.0), into mobile/replay/node_modules/
npm run capture      # page capture's server (mobile/server.py) with this computer's Python; flags after --
npm run typecheck
npm test             # typecheck and unit tests, a dot each (the Python host tests need Python on PATH)
npm run test:changed # the browser suites the branch's changes need (--dry: which and why)
npm run test:browser # every browser suite; needs Playwright, see below
npm version minor --no-git-tag-version   # bump: package.json and manifest.json together
```

Agents working here: [AGENTS.md](AGENTS.md) §21 lists which docs each commit updates;
[CLAUDE.md](CLAUDE.md) how a finished branch is merged into `main`.

Every change that ships bumps the version (patch for fixes, minor for features,
options and changes in how it works; major only when the owner decides) and gets an entry
in [CHANGELOG.md](CHANGELOG.md). `npm test` fails when the two files disagree or the
changelog has no entry for the version.

CI (`.github/workflows/test.yml`, GitHub Actions, Node 22 and Python 3.12) runs
`npm ci` and `npm test` on every push to `main` and every pull request. It does not run
the browser tests, nor page capture's archive test (that one needs Playwright for Python);
run those yourself before merging: `npm run test:changed` runs the suites that cover what
the branch changed (`tests/browser-map.mjs` says which suite covers which files), building
only what they load; AGENTS.md §21, "Picking tests", says when to run what.

The browser tests are not part of `npm test`. They make their own build in `dist-test/`
(the same code with the panel left open to the page, so the tests can select inside
it), and the security check runs against the real one; `npm run test:browser` builds both.
Playwright is a dev dependency; its Chromium is installed once per machine with
`npx playwright install chromium` (or name another with `CHROME_EXECUTABLE`; another
Playwright install with `PLAYWRIGHT_MODULE`, a module path or `file://` URL). They all
launch through browser-guard's `testing/extensionBrowser.mjs`.

### Layout

```
.github/workflows/test.yml  CI: npm ci and npm test on pushes to main and pull requests (not the browser suite)
manifest.json            extension manifest (copied into dist/)
clipper-reader-request.md  the lines Obsidian Web Clipper (the owner's fork) needs for the queue's **reader**
src/
  content.tsx            Instagram entry: mounts App with the Instagram panel
  gallery-content.tsx    entry for every other site: mounts App with the gallery panel
  App.tsx                the page's shell both entries share: on-page button, page actions, queue, panel
  background.ts          service worker: turning sites on, library writes, Python host, downloads
  tw-interceptor.js      runs in X/Twitter's page context to see video URLs and each post's media in X's answers
  mountPanel.tsx         shadow-DOM mount shared by both entries
  panel/                 the extension's window (panel.html): the panel's default home, talking to the tab's agents
  reader/                the clean copy's tab (reader.html)
  components/            panels, cards (FindSource.tsx: find source), thumbnail overlay
  context/               React-style state (built with Preact): library sync, Instagram capture, gallery, theme
  lib/
    capture/             Instagram engine (scanner, observers, collection, post details)
    GalleryEngine.ts     detection for every other site
    thumbnailLink.ts     the page a thumbnail links to, for the overlay's + and the scan
    googleImages.ts      Google Images' results: page, title, thumbnail and full size, for the scan and +
    chatgptImages.ts     ChatGPT's pictures (images.openai.com), its image viewer's (page and title) and its diagrams (rasters, captions), for the scan
    tiktok.ts            TikTok's web app: a hovered video as one card (its page, cover, file from TikTok's answers), for +
    library/             the shared library: model (reducer), IndexedDB store (library, archive, backups), export/import, urlGroups.ts (JSON groups by day and page), archive.ts (reading the archive), tabIndex.ts (what a tab without a panel holds), filter.ts (the filters every list applies)
    imageSizes.ts        the sizes a site offers of an image (srcset, picture, lazy loaders), grouped as one
    igGroups.ts          the Instagram list's entries: one file's renditions, one post's media
    carouselExport.ts    a post's group as one file (export ▾): PDF, long image or zip, its details first; pdf.ts and zip.ts write them
    library/pairs.ts     a thumbnail and the full picture on the page it links to, paired (imageKey, pairUp)
    pageVideo.ts         a page's own video: declared, its largest player or frame, a script's player, a stream it loaded; what its card can do
    youtube.ts, article.ts, kvsPlayer.ts, sequenceGroups.ts, uiState.ts,
    panelScale.ts (⋯ → Size)
    siteTab.ts           one tab of a site holds the extension at a time: when a tab mounts, rests and mounts again
    linkQueue.ts         the queue of links to open one after another: what counts as a link, the next one, a link's title and picture on its page
    pageTop.ts           the arrow left of the on-page button: the way to the top of a page scrolled far down, or of the part of it that scrolls
    transcript.ts        Save article: a video's transcript (Obsidian's reader) as paragraphs linked to their times
    xArchive.ts          Archive X: a list of posts scrolled to its end, each post read as saved-items entries (full-size pictures, video files)
    pauseControl.ts      a long page action's pause (Archive X's): set by the status line's pause and resume, heard by the action
    slides.ts            Save slides: those paragraphs as slides, each beside the frame the page's player shows at its time
    chat/                Save chat: extract.ts (the sites, the capture and where it starts, the .md and .html files; Save styled chat's rows via `onRow`, copied by `StyledChat` in lib/savePage.ts), markdown.ts and html.ts (a message as Markdown, as clean HTML)
    savePage.ts          Save page: the page as one file that asks the network for nothing
    saveMedia.ts         what every save keeps of pictures (their largest size) and of players and videos ("media in saves")
    saveResources.ts     the files a save embeds, fetched once each, as markers until the file is put together (Save page, styled, Save chat)
    goToTab.ts           go to tab: the open tab showing a page (else its site's used last), brought forward
    panelWindow.ts       what the window needs of the tab it follows; agentPort.ts, localHost.ts: browser-guard's
    siteRules.ts, ytDlp.ts  the clean copy's header rules and the bot checks it tells apart; yt-dlp's requests and log
    cleanCopy.ts         which copy is saved: the clean one, or the tab's when the site refused it or sent less
    cdnLookup.ts         the post (photos) or asset (videos) an Instagram CDN address names; a file's media key; the media an API answer lists, with their pages
    logs.ts              a panel's log: its lines, yt-dlp's, and the guard log
python/                  optional native host: detectors and yt-dlp (see python/README.md)
mobile/                  page capture on a phone, apart from the extension: server.py (fetching, yt-dlp, ~/Captures), archive.py (every part of a page, recorded as a WACZ), replay.py (its replay, on an origin of its own; replay/package.json pins ReplayWeb.page), index.html (the app), sw.js (see mobile/README.md)
packages/browser-guard/  the security and privacy model, reusable: code, RULES.md, PENTEST.md, test tools
scripts/                 capture.mjs (npm run capture: mobile/server.py), replay-sync.mjs (the replay pin, in npm run build), sync-version.mjs (npm version), safari.mjs (the decommissioned Safari build's manifest), orion.mjs (npm run build:orion: the popup build for Orion on iOS, and its zip), test-browser.mjs (npm run test:changed / test:browser: runs the browser suites a change needs, or all)
tests/                   unit tests (*.test.mjs) and browser tests (browser-*.mjs); browser-map.mjs: which browser suite covers which files; count-reporter.mjs: npm test's count line
```

The parts of the security and privacy model that apply to any extension or page-touching
app (the local-network checks, the window's port, opt-in per site, anonymous requests,
the rules learned from `review.md` and the pentest tools) are in
[packages/browser-guard](packages/browser-guard/README.md), for other projects.

The components are written against React's API and built with Preact (`vite.config.ts` aliases
`react` and `react-dom` to `preact/compat`), which keeps each bundle about 120 KB smaller.

Each content script is built as its own self-contained bundle (four Vite passes: Instagram,
gallery, worker, the window's panel), because content scripts cannot share chunks.

### How the library stays consistent

Tabs never write the library. They send actions (`collect`, `save`, `unsave`, `remove`,
…) to the background, which applies them in order with one reducer
(`src/lib/library/model.ts`), saves once per batch, and bumps a revision number. Tabs
see the bump and fetch only the changes they are missing.

## Credits

- Site rules ported from [Ladder's ruleset](https://github.com/everywall/ladder-rules) (MIT).
- DotGothic16, Jersey 10, Handjet, Space Grotesk, DM Mono, Space Mono, Syne Mono and
  Ballet (all from [Google Fonts](https://fonts.google.com), via Fontsource), under the
  SIL Open Font License.
