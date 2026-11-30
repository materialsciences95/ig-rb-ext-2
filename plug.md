# Plugging Python scripts into the detection engine

Drop a `.py` file into `python/detectors/` and the gallery collector runs it on
every page it scans, alongside the built-in detection. Whatever your script
returns shows up in the panel like any other detected item.

For how it works under the hood and troubleshooting, see [python/README.md](python/README.md).

---

## 1. One-time setup

1. Install Python 3.8 or newer.
2. Copy the extension ID: open `chrome://extensions` (or `vivaldi://extensions`,
   `edge://extensions`), turn on **Developer mode**, and copy the 32-letter ID on
   the extension's card.
3. Register the detector host:

   ```bash
   python python/install.py <extension-id>
   ```

   Loaded in more than one browser? Pass each ID: `python python/install.py <id-1> <id-2>`.
4. Reload the extension once on the extensions page (it needs the native messaging permission).
5. Turn the extension on for the site (its toolbar button), and **Python detectors** on in the
   panel's options (off by default: it sends the page's HTML to your detectors).
6. Scan a page. When a detector finds something, the panel's **logs** shows
   `🐍 <detector>: found N`.

You don't need to start a server. The browser launches Python on the first scan and keeps it running.
Run `install.py` again if the extension's ID changes or you move this folder.
To remove it: `python python/install.py --uninstall`.

---

## 2. Writing a detector

Create `python/detectors/my_site.py`:

```python
import re

# Optional: only run on pages whose URL matches one of these regexes.
# Leave it out to run on every page.
MATCHES = [r'^https://(www\.)?my-site\.com/']


def detect(page):
    # page.url   - the page address
    # page.html  - the live page HTML, after scripts have run
    # page.title - the page title
    urls = re.findall(r'"(https://cdn\.my-site\.com/[^"]+\.mp4)"', page.html)
    return [{'url': url, 'video': True} for url in urls]
```

Save it and scan. You don't need to restart or rebuild; edited files reload on the next scan.

### What `detect` returns

A list where each item is either a URL string or a dict:

```python
return [
    'https://cdn.example.com/photo.jpg',
    {'url': 'https://cdn.example.com/stream', 'video': True, 'thumbnail': 'https://cdn.example.com/poster.jpg'},
]
```

| Key | Required | Meaning |
|---|---|---|
| `url` | yes | Media URL, must start with `http://` or `https://` |
| `thumbnail` | no | Preview image shown in the panel |
| `video` | no | `True` when it's a video but the URL doesn't end in `.mp4`, `.webm`, etc. |

Return an empty list (or `None`) when nothing is found. If any entry is invalid
(e.g. not an `http(s)` URL), that detector's results for the scan are dropped and
the log shows the error.

---

## 3. Managing detectors

| To… | Do this |
|---|---|
| Disable a detector | Rename it with a leading underscore: `_my_site.py` |
| Turn all Python detection off | Uncheck **Options → Python detectors** in the gallery panel |
| Debug | `print()` inside `detect`; output appears in **logs** as `🐍 my_site: …` |
| See errors | Exceptions show in the log with a short traceback; other detectors keep running |

### Included examples

- `open_graph.py` (on by default): finds media declared in `og:` / `twitter:` meta tags.
- `_yt_dlp_example.py` (off by default): uses yt-dlp's extractors for supported sites.
  To enable it, run `pip install yt-dlp`, rename it without the underscore, and set `MATCHES`
  to the sites you want.

---

## 4. When detectors run

- **Scan** runs them on every click.
- **Auto Scan** runs them once per page URL, including in-page navigation.
- All detectors together must finish within 30 seconds per scan. Detectors run one
  after another, so a slow one delays the rest. For anything slow, especially code
  that makes network requests, set `MATCHES` so it only runs where it's needed.
- Instagram pages use the Instagram engine and don't run Python detectors.

## 5. What happens to the results

Media from your detectors goes through the same steps as built-in detection:

- The **size filter** and **Videos Only** apply.
- Items removed with **×** stay blocked, even if a detector finds them again.
- Media already in the list that's detected on a new page **moves to the bottom**
  and gets the gold "newest" outline, instead of being duplicated.
- Numbered bursts (`frame_001`, `frame_002`, …) are **grouped** into one collapsible entry.
- Saving, **Ctrl+Space** (save newest), Copy All and Export all include them.

## 6. Tips

- You can use any package installed for the Python that ran `install.py`
  (`requests`, `beautifulsoup4`, `yt-dlp`, …).
- `page.html` is the rendered DOM, so content added by scripts is already in it.
- Media is matched by exact URL. Sites that add a random query value per visit
  (e.g. `?rnd=123`) produce a new URL each time.
- **Vivaldi:** the installer registers the host under both Vivaldi's and Chrome's
  registry keys. If Vivaldi still logs `Python detectors not installed`, check
  [python/README.md](python/README.md#troubleshooting).
