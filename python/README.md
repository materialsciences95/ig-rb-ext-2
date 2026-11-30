# Python detectors

Add your own media detection in Python. Drop a `.py` file into `detectors/`
and the gallery collector's **Scan**, **Auto Scan** and full scan run it on every
page, next to the built-in detection. What your detectors return shows up in the
panel like any other detected item: filters, saving and Ctrl+Space all apply.

Instagram pages use the Instagram engine and don't run Python detectors.

## Setup (once)

1. Install Python 3.8 or newer.
2. Find the extension's ID: open `chrome://extensions` (or `vivaldi://extensions`,
   `edge://extensions`), turn on **Developer mode** and copy the 32-letter ID
   shown on the extension's card.
3. Register the detector host:

   ```bash
   python python/install.py <extension-id>
   ```

   If you load the extension in several browsers, pass each browser's ID:
   `python python/install.py <id-1> <id-2>`.
4. Scan a page. The log shows `🐍 <detector>: found N` when a detector finds something.

The installer registers the host with Chrome, Vivaldi, Edge, Brave and Chromium.
If the extension's folder or ID changes, or you move this repository, run it again.
To remove everything: `python python/install.py --uninstall`.

## Writing a detector

Create `detectors/my_site.py`:

```python
import re

# Optional: only run on pages whose URL matches one of these regexes.
MATCHES = [r'^https://(www\.)?my-site\.com/']

def detect(page):
    # page.url   - the page address
    # page.html  - the page's live HTML (after scripts ran, so rendered content is there)
    # page.title - the page title
    urls = re.findall(r'"(https://cdn\.my-site\.com/[^"]+\.mp4)"', page.html)
    return [{'url': url, 'video': True} for url in urls]
```

`detect` returns a list. Each item is either:

- a URL string: `'https://cdn.example.com/photo.jpg'`, or
- a dict:

  | Key | Required | Meaning |
  |---|---|---|
  | `url` | yes | Media URL (`http`/`https`) |
  | `thumbnail` | no | Preview image URL to show in the panel |
  | `video` | no | `True` if it's a video even though the URL doesn't end in `.mp4` etc. |

That's it. There's no restart or rebuild. Edited files are reloaded on the next scan.

### Tips

- **Examples:** `detectors/open_graph.py` (runs by default: media in `og:`/`twitter:` meta
  tags) and `detectors/_yt_dlp_example.py` (disabled: uses yt-dlp's site extractors).
- **Disable a detector** by renaming it with a leading underscore (`_my_site.py`).
- **Debug with `print()`**: its output appears in the panel's **logs** as
  `🐍 my_site: ...`. So do errors, with a short traceback. A failing detector
  doesn't stop the others.
- **Keep detectors fast.** Auto Scan runs them once per page URL and every manual Scan
  runs them again. Use `MATCHES` for anything slow or site-specific, especially code
  that makes network requests.
- You can use any installed package (`requests`, `beautifulsoup4`, `yt-dlp`, ...). The host
  runs with the Python that ran `install.py`.
- Blocked items (removed with ×) stay blocked even if a detector finds them again.

## yt-dlp button

**html → Find this page's media** in the panel (also the on-page button's **yt-dlp**,
and the toolbar button's right-click menu) asks yt-dlp what it knows of the page (`yt-dlp -J`:
every format, with what it holds) through the same host, and keeps the best file
with picture and sound, a plain file ahead of a stream playlist. When the site has
none, it keeps the best picture and the best sound apart. The URLs go onto the
saved items that link to the page (or are videos detected on it), replacing any
found before, or onto a new saved item, titled by yt-dlp when the page has no title.
It needs the setup above plus yt-dlp, either on your `PATH` or installed with
`pip install yt-dlp`. The URLs are saved for the page the button was clicked on,
whatever the tab shows by the time yt-dlp answers.
A run that fails is tried once more with `--legacy-server-connect`.

Up to three yt-dlp runs go at once, each on its own, so a slow one holds up neither
the others nor detector scans.

When yt-dlp finds nothing for the page, it is tried on the source the page's own
player names (up to two): the `<source>` tags of the largest visible video, in the
page or a frame of it, else that video's `src`. They are read when the button is
clicked. Those runs pass `--referer <the page or frame>`, since sites often serve
media to their own pages alone. A player that assembles its stream itself (a
`blob:` address) names no source, so there is nothing more to try for it.

Every step shows under **logs** in the panel and in the page's console, starting
with `[yt-dlp]` and what it is: the yt-dlp version, `Start`, `Run` (the command),
`OK`, `Failed`, `Next` (what is tried now), `Hint` (what would fix it), `Done`.

### When yt-dlp finds nothing

Most failures are one of a few, and the log names the fix as a `Hint`:

| yt-dlp says | Fix |
|---|---|
| `Unable to extract`, `nsig`, `HTTP Error 403`, or the version is months old | Update yt-dlp: **options → update yt-dlp** (it updates the way it was installed: the program updates itself, the Python package through pip), or `yt-dlp -U` |
| `Sign in to confirm you're not a bot`, `login required` | The site wants a signed-in browser: add `--cookies-from-browser vivaldi` (or chrome, firefox, …) to yt-dlp's config file |
| `No supported JavaScript runtime` (YouTube) | Install [Deno](https://deno.com); yt-dlp needs a JavaScript runtime for YouTube |
| `ffmpeg not installed` | Install ffmpeg, so picture and sound are merged into one file |
| `Unsupported URL` | yt-dlp has no way into the site; the button then tries the page's own player (above) |

yt-dlp reads its own config file as it always does (`~/.config/yt-dlp/config` on
macOS and Linux, `%APPDATA%\yt-dlp\config.txt` on Windows), so options you want on
every run, such as cookies or a proxy, go there.

A card's **download** button uses yt-dlp the same way for video and audio whose page is
known (`yt-dlp --referer <page> -P ~/Downloads <media URL>`), because the browser's
own downloads cannot name the page that asks. Without the host or yt-dlp, or when
yt-dlp does not start the download, the browser downloads the file as before. When
the download ends, the log says where the file went (`Done: saved …`) or why it stopped.

Saved items that have a link also get a **yt-dlp** button in the panel. It runs
the same command on the linked page and stores the URLs on the item as
`directUrls`.

### YouTube

YouTube serves a video's picture and sound as separate streams, so it is handled
differently from every other site:

- A video is one saved item: its thumbnail, page, title and streams. Saving a
  thumbnail with **+** and finding the video page's media end up
  on the same item.
- **get link** (on the item, or **Find this page's media** on the video's page) downloads
  nothing: it keeps direct links on the item, the best audio stream (`audioUrl`) and the
  best single file with picture and sound (`directUrls`). YouTube has such a file only at
  low quality (360p), and often not at all; then only the audio is kept, since a video
  stream without sound is of no use. The links are signed for your address and stop
  working after a few hours; **get link** again finds fresh ones. On a card not saved
  yet, it saves the item first.
- **download audio** downloads the audio stream with the browser.
- **download video** has yt-dlp download the video into your Downloads folder
  (`yt-dlp --no-playlist -P ~/Downloads <url>`), at the best quality, picture and sound
  merged into one file when ffmpeg is installed. The first click downloads nothing: it
  asks yt-dlp what it would save, and the button then says it, **download 1080p mp4 ·
  84 MB** (yt-dlp's figure, sometimes an estimate; "size unknown" when it can't tell).
  The next click starts the download. **get link** fills that in too.

A page's own video on another site (the main README, "A page's own video") has the same two
buttons. yt-dlp is asked about the page; when that gives nothing and the video plays in another
site's player (a Vimeo or Bunny frame, say), it is asked about that player, with the page as
the Referer (`--referer`), as the player expects. A stream the page names (`.m3u8`, `.mpd`) is
downloaded the same way: yt-dlp joins its pieces into one file.

The badge on the button shows the outcome: `…` running, a number for the URLs
found, `!` for an error (hover the button to read it). When a site answers with a
rate limit (HTTP 429), the button is greyed out with `⏳` on that site's pages for
15 minutes.

## Turning it off

Uncheck **Options → Python detectors** in the gallery panel.

## How it works

The extension uses the browser's [native messaging](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging):
on the first scan the browser starts `host.py` (through the `host.bat`/`host.sh`
launcher that `install.py` generates) and keeps it running. For each scan the
extension sends `{url, title, html}`. The host runs every enabled detector whose
`MATCHES` fit, and replies with the media and log lines. Only this extension's ID may
connect to the host, and the page data never leaves your machine.

`mobile/server.py` (page capture on a phone, `mobile/README.md`) imports `host.py` for its
yt-dlp helpers (`yt_dlp_info`, `media_urls`, `download_plan`, `yt_dlp_command`, `YT_DLP_COMMON`,
`YT_DLP_RUNS`): a change to their names or what they return is a change to it too
(`tests/mobile-server.test.mjs` runs them). Importing `host.py` takes `sys.stdout` for the
message channel; the server gives it back.

## Troubleshooting

| Log message | Fix |
|---|---|
| `Python detectors not installed` | Run `install.py` with the ID shown on the extensions page. |
| `Access to the specified native messaging host is forbidden` | The ID changed (e.g. the extension was loaded from another folder). Run `install.py` again with the new ID. |
| `Native host has exited` | Python crashed on start. Run `python python/host.py` in a terminal to see the error (then press Ctrl+C). |
| `timed out after 30s` | A detector is too slow. Narrow it with `MATCHES`. |
