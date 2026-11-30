# Page capture on a phone

A web app for an iPhone (or any phone): type or share a page's address and it saves the page
the way SingleFile does (one `.html` that opens offline, no scripts, its stylesheets, fonts and
the largest size of each image embedded), lists the pictures, videos and sounds the page shows,
and gets a page's video or audio with yt-dlp. It is the extension's Save page and yt-dlp button,
for a phone.

A page in Safari can't read other sites (CORS) and can't run yt-dlp, so a small server on a
computer of yours does the fetching: `server.py`. It also serves the app, and keeps what you
capture in one folder, `~/Captures/<site>/`.

```
mobile/
  server.py    the server: fetches pages and files, runs yt-dlp, keeps Captures (Python 3, standard library)
  index.html   the app: the copy is made here, on the phone (one file, no build)
  sw.js        keeps the app on the phone, so it opens with the server out of reach
```

## Start it

```bash
npm run capture                 # from the repository's folder; or: python3 mobile/server.py
npm run capture -- --port 8770  # its options (below) after --
```

It runs while the command does: keep it open, or let the hub start it. `npm run capture` finds
Python itself (`python3`, `python`; `py -3` on Windows; or set `PYTHON`) and stops the server
with itself. The cs-learning hub's `npm run start:network` starts it for you when this
repository is beside the hub's (`../ig-rb-ext` from `cs-learning`), and stops it with the hub.

It prints the address to open on the phone and a **pairing code** (8 letters, for 10 minutes;
five wrong tries make a new one). Open the address, type the code once, and add the page to the
home screen (Share → Add to Home Screen): it then opens as an app of its own.

Optional, on the computer:

- **yt-dlp** (`pip install yt-dlp`, or the program on `PATH`), and ffmpeg to join picture and
  sound: the **yt-dlp** card under a capture. It reads its own config file as the extension's
  does (`python/README.md`), so `--cookies-from-browser` there lets it into signed-in pages.
- **Playwright** (`pip install playwright && playwright install chromium`; or name a Chromium with
  `CHROME_EXECUTABLE`): the **Run scripts** and **Every part** switches, for pages that build
  themselves with scripts (most social sites). The page is loaded in a headless browser on the
  computer and scrolled to the end, and the videos it loaded are listed. **Every part** also opens
  it throughout and records it (below).

Options: `--port` (8765), `--replay-port` (8766, below), `--captures <folder>` (`none` keeps nothing on the computer),
`--host` (every address by default), `--no-tls`, `--allow-local` (below).

## With the cs-learning hub

If the computer runs the hub (`klyle-11/cs-learning`), the server finds the hub's certificate
in its state folder (`~/.config/hub`, or `$HUB_STATE`) and serves HTTPS at the hub's name:
**`https://learner-servr.local:8765/`**. A phone that trusts the hub trusts this too, with no
warning, and only on a secure address does the app keep itself on the phone (`sw.js`) and use
the share sheet fully. The hub announces the name, so it has to be running. On another computer
of the suite the server serves at that computer's own name (`<label>.learner-servr.local`); a
copy of the home computer's certificate is refused, as `SUITE.html` asks. Port 8765 is this
app's row in the suite's register (`SUITE.html` there).

To read captures in the hub, serve the folder there once (on the hub's computer):

```bash
cd cs-learning/hub && npm run add-folder -- ~/Captures
```

They are then one folder at the top of the hub, read, highlighted and kept offline as any
document. The hub never writes into a folder it serves: delete a capture on the computer, not
in the hub.

In the hub a capture runs no script (neither the hub nor the copy allows one), and still:

- its links open, its pictures show, and it takes the reader's typeface and highlights;
- tabs, "show more" and other parts a script opened and closed were made `<details>` when it was
  captured, so they open and close with a tap;
- its videos and sounds play: with **Keep in Captures** on, each one the page links is kept beside
  it, in `<title> files/`, and the copy in Captures links that (the copy on the phone links the
  site). A stream (`.m3u8`) can't be kept so: use yt-dlp's **Keep in Captures** for it.

What a script builds as you go (carousels, "load more", custom video players) stays as it was
when captured.

## Every part of a page, archived

With **Every part** on, the server's browser does what a person would before anything is saved:
it scrolls to the end, opens every `<details>`, presses each tab and each control that opens a
panel (`aria-expanded`), presses "Show more", "Load more", "See all" and the like (up to five
times each), and starts the videos and sounds, for 45 seconds and 60 presses at most
(`BEHAVIORS` in `archive.py`; Webrecorder's "behaviors" do the same). It never presses inside a
form or a link that leaves the page, and a press that would load another page is stopped. A
tab's panel that the page's script took out when another was chosen is put back with what it
showed (`data-capture-kept`).

Everything the page was answered along the way is recorded, and kept as a **WACZ**
(`Captures/<site>/<title> (<date>).wacz`, beside the page's copy; or **Save the archive** when
Captures is off): Webrecorder's format, a zip of WARC records with an index and a list of
pages, which ReplayWeb.page and pywb replay with the page's own scripts and nothing asked of the
internet. The page's copy is then made from the recording, every tab shown as a `<details>`,
and none of its files asked of the site a second time.

The server's browser also prints the opened page (**PDF**) and pictures it whole (**Full-page
picture**, a JPEG), kept beside the archive as `<title> (<date>).pdf` and `.jpg`; the PDF reads
and takes highlights in the hub as any PDF. The card under a capture says each one's size before
you save it (**Save** while the server holds the recording, 15 minutes; **Save a copy** when it is
kept in Captures).

### Replay, with the page's own scripts

**Replay, with its scripts** on that card opens the kept `.wacz` in ReplayWeb.page (Webrecorder),
served by this server: the page as it was, its tabs and buttons working, every answer from the
archive. It is not part of this repository (AGPL-3.0); install it beside the server, once:

```bash
npm run replay:install
```

It lands in `mobile/replay/node_modules/` (ignored by git; `PAGE_CAPTURE_REPLAY` names another
folder), at the version pinned in `mobile/replay/package.json`, the one `replay.py` checks. From
then on **`npm run build` keeps it there** (`scripts/replay-sync.mjs`): when the pin moves, the next
build installs that version; where it isn't installed, the build installs nothing, and a failed
install is said without stopping the build. Restart the server to serve the new copy. The server then
serves replay on a port of its own, **8766** (`--replay-port`), at the same name and certificate.
Only that version is served: the server narrows the policy its service worker gives replayed
pages (no WebSocket, to anywhere), and refuses a version whose policy it hasn't checked.

What the replay origin holds and answers (`replay.py`, `ReplayHandler`): the player, ReplayWeb.page's
`ui.js` and `sw.js`, and a WACZ named by a ticket the app asked for (`/api/replay?path=`, with the
token; one file, 12 hours). No `/api`, no app, no token, nothing kept by the app: the archived page's
scripts run there, on an origin of its own. Its policy keeps every request on it
(`connect-src 'self'`, and the same for pictures, frames and workers).

## Using it

- **Capture**: the page's copy is kept on the phone (the **Saved** tab, IndexedDB) and, with
  **Keep in Captures** on, in `Captures/<site>/<title> (<date>).html` on the computer. Nothing
  kept is ever written over (`… 2.html`).
- **View** shows the copy in a frame that runs nothing; **Share / Save .html** hands it to the
  share sheet (Save to Files, AirDrop…).
- **Media on the page**: the pictures (each in its largest size), videos and sounds its tags,
  `og:`/`twitter:` tags, structured data and links name. A tile opens: share or save to Photos,
  keep in Captures, download (any size, streamed by the server), copy the link.
- **yt-dlp**: the download's size and quality first; keep the video or audio in Captures (it
  lands there even if the phone leaves the page), or have it sent to the phone.
- **From the share sheet**: a Shortcut with *Open URLs* `https://learner-servr.local:8765/?url=`
  followed by the Shortcut Input captures what you share in one step. The hub's **+ → Capture a
  page** opens it the same way (cs-learning, once that change is merged there).
- **Without the server** (a CORS proxy set under Connection): static pages only, no yt-dlp, no
  Captures, and the proxy sees every address you capture.

## What the server does and doesn't

- Every `/api/` request needs the token the pairing code gave (`~/.config/page-capture/token`;
  delete it to unpair every phone). A file left empty or damaged, by a power cut say, is replaced
  at start (the server says so, and phones pair again), never taken as "no token". It travels in a
  header, never a cookie. Over plain http (no
  hub certificate) it crosses the Wi-Fi readable: prefer the hub's HTTPS, or Tailscale.
- It fetches as a phone's Safari would, with no cookies, and a page's address as Referer only for
  that page's own files. The site sees the computer's IP address, not the phone's.
- It never fetches an address on its own machine or network (loopback, private, link-local,
  carrier-grade NAT, unique-local IPv6), redirects included, and connects to the address it
  checked, so a name can't resolve to another in between. Only http(s). `--allow-local` lifts
  this (the tests, or pages on your own network).
- yt-dlp is handed only an address whose name resolves to public addresses (checked before it
  starts, the same check; 4.101.x). It then fetches for itself: a redirect it follows, or an
  address its extractor reads from the site, is not checked (`public_web_address` in `server.py`).
- With the hub's certificate, a request for any Host but this computer's name is refused, and a
  POST from another site's page too.
- What a stranger on the network can cost is bounded (`SUITE.html` section 7): 32 connections at
  once, 8 from one address; a new pairing code after 5 wrong tries, and an address with 10 wrong
  tries in 10 minutes refused until they pass. The code is traded for the token over the
  connection, not used in a key exchange as `SUITE.html` asks: on plain http, anyone watching the
  Wi-Fi reads both.
- **Run scripts** and **Every part** run the page's scripts in headless Chromium on the computer,
  and that browser asks the network for nothing itself: every request it makes is answered by
  the server's own guarded fetch (`browser_fetch`, the local-network refusal above), with no
  cookie (none is kept in the archive either); WebSockets are closed, no service worker runs,
  and its proxy is a closed port with no exception for loopback, so whatever slips past (WebRTC)
  has nowhere to go. The site sees what a visit does: its scripts run, as a logged-out phone's.
- It prints no address you capture.

## Tests

`tests/mobile-server.test.mjs` (in `npm test`): the token, a damaged token file, and pairing, the local-network
refusal, cookies and Referer, yt-dlp (a stand-in), the Captures folder, HTTPS with a hub
certificate made by openssl and the wrong ones refused, and (with Playwright for Python) a page
archived: what a script built, a tab's panel loaded on a press and one taken out, "Load more",
the WACZ's parts and index, no cookie sent or kept, no WebSocket out, the copy's files from the
recording, the PDF and picture made and kept with their sizes; replay's origin with a stand-in
ReplayWeb.page (only the checked version served, its policy narrowed, a ticket for a WACZ under
Captures only, ranges, no `/api` there). `tests/browser-mobile.mjs` (in
`npm run test:browser`): the app on an iPhone-sized Chromium, paired, capturing a fixture page,
the copy's contents, the media list, Captures, the copy as the hub serves it (its policy word for
word: the reader's font, the kept video playing, tabs opening), and the app reopened with the server stopped.
With Playwright for Python there, it also captures with **Every part**: the archive, PDF and
picture kept with their sizes shown, the stylesheet asked once; and with ReplayWeb.page installed
(`PAGE_CAPTURE_REPLAY`), **Replay** opens the page from the archive on its own origin with the site
gone, its own script runs, and nothing is asked of any other address. Not seen on a real iPhone yet.
