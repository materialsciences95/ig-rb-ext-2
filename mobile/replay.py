"""Replay of a kept WACZ, with the page's own scripts, and nothing asked of the internet.

ReplayWeb.page (Webrecorder, AGPL-3.0) does the replay: its service worker answers every request
the archived page makes from the WACZ. It is not part of this repository; install it beside the
server, at the version pinned in mobile/replay/package.json, and the server serves it:

    npm run replay:install       (after that, `npm run build` keeps it at the pinned version)

It is served on a port of its own (8766), so the archived page's scripts run on an origin that
holds nothing: not the app's token, not its saved pages, no /api. That origin answers only the
player, ReplayWeb.page's two files and a WACZ named by a ticket the app was given (one file,
12 hours). Its policy keeps everything on it, and the replayed pages' own policy (set by the
service worker) is narrowed here so they can't open a WebSocket to anywhere either.
"""

import json
import os
import secrets
import threading
import time
from pathlib import Path

PIN = Path(__file__).parent / 'replay' / 'package.json'  # the version checked: its service worker's policy is the one narrowed below
VERSION = json.loads(PIN.read_text())['dependencies']['replaywebpage']
PACKAGE = Path(os.environ.get('PAGE_CAPTURE_REPLAY') or PIN.parent / 'node_modules' / 'replaywebpage')
INSTALL = 'npm run replay:install'

# The policy ReplayWeb.page's service worker gives each replayed page; the same without ws: and wss:, which
# would let a replayed page's script reach any address.
REPLAYED_POLICY = "default-src 'unsafe-eval' 'unsafe-inline' 'self' data: blob: mediastream: ws: wss: ; form-action 'self' ; object-src 'none'"
NARROWED_POLICY = "default-src 'unsafe-eval' 'unsafe-inline' 'self' data: blob: mediastream: ; form-action 'self' ; object-src 'none'"
# The player's own page and files.
POLICY = ("default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; "
          "font-src 'self' data:; media-src 'self' data: blob:; connect-src 'self'; frame-src 'self'; worker-src 'self'; "
          "object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'")
TICKET_HOURS = 12
TICKETS_KEPT = 50

PLAYER = b"""<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Replay</title>
<style>html, body { margin: 0; height: 100%; background: #111214; } replay-web-page { display: block; height: 100%; }</style>
<script src="/replay/ui.js"></script></head>
<body><script src="/player.js"></script></body></html>
"""
# The frame the player opens at replaybase (/replay/), as ReplayWeb.page's embedding asks: its app, which loads the WACZ.
FRAME = b"""<!doctype html>
<html><head><meta charset="utf-8"><script src="./ui.js"></script></head>
<body><replay-app-main></replay-app-main></body></html>
"""
PLAYER_SCRIPT = b"""const query = new URLSearchParams(location.search);
const player = document.createElement('replay-web-page');
player.setAttribute('source', '/wacz/' + encodeURIComponent(query.get('ticket') || '') + '.wacz');
if (query.get('url')) player.setAttribute('url', query.get('url'));
player.setAttribute('replaybase', '/replay/');
player.setAttribute('embed', 'default');
document.body.append(player);
"""


def files():
    """{'ui.js': bytes, 'sw.js': bytes} when the checked version is installed, else (None, why not)."""
    try:
        version = json.loads((PACKAGE / 'package.json').read_text()).get('version')
        ui, worker = (PACKAGE / 'ui.js').read_bytes(), (PACKAGE / 'sw.js').read_text(encoding='utf-8')
    except (OSError, ValueError):
        return None, f'not installed ({PACKAGE}): {INSTALL}'
    if version != VERSION:
        return None, f'replaywebpage {version} is installed; this server checked {VERSION} ({INSTALL}, or npm run build)'
    if worker.count(REPLAYED_POLICY) != 1:
        return None, f'replaywebpage {version}: its replayed pages\' policy is not the one this server narrows, so it is not served'
    return {'ui.js': ui, 'sw.js': worker.replace(REPLAYED_POLICY, NARROWED_POLICY).encode()}, ''


class Tickets:
    """A WACZ under Captures, named to the replay origin by a random ticket: that origin answers nothing else."""

    def __init__(self):
        self.kept = {}  # ticket -> (path, until)
        self.lock = threading.Lock()

    def give(self, path):
        ticket = secrets.token_urlsafe(18)
        with self.lock:
            now = time.time()
            self.kept = {key: value for key, value in self.kept.items() if value[1] > now}
            while len(self.kept) >= TICKETS_KEPT:
                self.kept.pop(next(iter(self.kept)))
            self.kept[ticket] = (path, now + TICKET_HOURS * 3600)
        return ticket

    def path(self, ticket):
        with self.lock:
            found = self.kept.get(ticket)
        return found[0] if found and found[1] > time.time() else None


def byte_range(header, size):
    """(start, end) for a single `bytes=` range within `size`, None for none, or 'bad'."""
    if not header:
        return None
    unit, _, spec = header.partition('=')
    if unit.strip() != 'bytes' or ',' in spec:
        return 'bad'
    first, _, last = spec.strip().partition('-')
    try:
        if first:
            start, end = int(first), int(last) if last else size - 1
        else:
            start, end = max(0, size - int(last)), size - 1
    except ValueError:
        return 'bad'
    if start > end or start >= size:
        return 'bad'
    return start, min(end, size - 1)
