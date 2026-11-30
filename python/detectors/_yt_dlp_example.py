"""Disabled example (files starting with "_" are skipped): use yt-dlp's extractors.

yt-dlp supports thousands of sites. To enable: `pip install yt-dlp`, rename this
file to yt_dlp_sites.py, and list the sites you want in MATCHES (yt-dlp downloads
the page itself, so running it on every page would be slow).
"""

import yt_dlp

MATCHES = [
    r'^https://(www\.)?example-video-site\.com/videos/',
]


def detect(page):
    with yt_dlp.YoutubeDL({'quiet': True, 'skip_download': True}) as ydl:
        info = ydl.extract_info(page.url, download=False)
    entries = info.get('entries') or [info]
    results = []
    for entry in entries:
        # Best single file with both video and audio, if the site offers one.
        formats = [f for f in entry.get('formats') or [] if f.get('vcodec') != 'none' and f.get('acodec') != 'none']
        best = max(formats, key=lambda f: f.get('height') or 0, default=entry)
        if best.get('url'):
            results.append({'url': best['url'], 'thumbnail': entry.get('thumbnail'), 'video': True})
    return results
