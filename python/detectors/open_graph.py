"""Example detector: media declared in Open Graph / Twitter card meta tags.

Many sites put their main image or video there even when the player hides the
file URL. Copy this file as a starting point for your own detector.
"""

import html
import re

# Optional: only run on pages whose URL matches one of these regexes.
# Leave out (or empty) to run on every page.
MATCHES = []

META = re.compile(
    r'<meta[^>]+(?:property|name)=["\'](og:video(?::secure_url|:url)?|og:image|twitter:image|twitter:player:stream)["\']'
    r'[^>]+content=["\']([^"\']+)["\']',
    re.IGNORECASE,
)


def detect(page):
    """Return media found on `page` (has .url, .html, .title).

    Each result is a URL string, or a dict:
      {"url": "...", "thumbnail": "... (optional)", "video": True/False (optional)}
    """
    found = {}
    for kind, url in META.findall(page.html):
        url = html.unescape(url)
        if url.startswith('http'):
            found[url] = {'url': url, 'video': 'video' in kind.lower() or 'stream' in kind.lower()}
    return list(found.values())
