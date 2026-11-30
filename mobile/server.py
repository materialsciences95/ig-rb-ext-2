"""Page capture's server: what a phone's browser can't do, for mobile/index.html.

A page in Safari can't read other sites (CORS) and can't run yt-dlp. This server, run on
a computer you own, does both, serves the app itself, and keeps what is captured in one
folder of its own (~/Captures), which the cs-learning hub can show as a folder:

    python3 mobile/server.py            # then open the address it prints, on your phone

GET  /                    the app (index.html); /sw.js, /icon.png, /manifest.webmanifest beside it
POST /api/pair            {"code"}: the pairing code printed at start, for the token: {"token"}
GET  /api/hello           what this server can do: {"ytdlp", "render", "captures"}
GET  /api/fetch?url=      a file, as the site sends it (no cookies; `ref` names the page that shows it);
                          `download=1` sends it as an attachment, whatever its size
GET  /api/page?url=       a page's HTML: {"url": final URL, "html": ..., "media": [...]};
                          `render=1` loads it in headless Chromium first (if Playwright is installed),
                          so pages built by scripts come with their content, and lists the media it loaded;
                          `archive=1` also opens every part of it (tabs, "show more", to the end) and records
                          it all (archive.py), `keep=1` keeping the recording as a WACZ in Captures/<site>/.
                          Both answer "archive": {"id", ...}: `archive=<id>` on /api/fetch and /api/keep
                          then takes files from that recording, not the site (kept 15 minutes)
GET  /api/archive?id=&as=wacz|pdf|jpg   the recording as a WACZ, or the opened page as a PDF or one picture, an attachment
GET  /api/replay?path=    a ticket for a WACZ kept under Captures, to replay it: {"port", "ticket"}. The replay is
                          served on a port of its own (8766, replay.py) when ReplayWeb.page is installed beside this
GET  /api/media?url=      yt-dlp's media for a page: {"title", "thumbnail", "urls", "withSound", "download"}
GET  /api/ytdlp?url=&kind=video|audio
                          yt-dlp downloads it here and sends the file back as an attachment
POST /api/save?url=&title=   the body (a captured page) written into Captures/<site>/: {"saved": path}
POST /api/keep?url=&ref=&folder=   a file fetched into Captures/<site of ref>/[<folder>/]: {"saved": path}
POST /api/ytdlp?url=&kind=   yt-dlp's download kept in Captures/<site>/: {"saved": path}

Every /api request but /api/pair needs the token (header X-Token, or `token=` on a link),
kept in ~/.config/page-capture/token. The server never fetches an address on its own
machine or network (a page could name your router), unless started with --allow-local.

Beside the hub (klyle-11/cs-learning, SUITE.html) it serves HTTPS at this computer's name,
https://learner-servr.local:8765, with the certificate in the hub's state folder: a phone
that trusts the hub trusts this. Without that folder it serves plain http.
"""

import argparse
import contextlib
import http.client
import http.server
import ipaddress
import json
import mimetypes
import os
import re
import secrets
import shutil
import socket
import ssl
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import zlib
from pathlib import Path

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE.parent / 'python'))
import host  # noqa: E402  the extension's yt-dlp helpers, shared
sys.path.insert(0, str(HERE))
import archive  # noqa: E402  every part of a page, recorded as a WACZ
import replay  # noqa: E402  a kept WACZ replayed, on an origin of its own
sys.stdout = sys.__stdout__  # host.py takes stdout for its message channel; a server prints

PORT = 8765  # this app's port in the suite's register (cs-learning, SUITE.html)
REPLAY_PORT = 8766  # its replay's, an origin of its own (replay.py)
MAX_FILE_BYTES = 40 * 1024 * 1024  # a file the app embeds; larger ones stay links
MAX_SAVE_BYTES = 200 * 1024 * 1024  # a captured page (the hub's own upload limit)
FETCH_TIMEOUT = 30
DOWNLOAD_TIMEOUT = 15 * 60
BROWSER_UA = ('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 '
              '(KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1')
TOKEN_FILE = Path(os.environ.get('CAPTURE_TOKEN_FILE', Path.home() / '.config' / 'page-capture' / 'token'))
VALID_TOKEN = re.compile(r'[A-Za-z0-9_-]{16,}')  # what token_urlsafe makes; an empty, zeroed or cut file is not one
MEDIA_TYPE = re.compile(r'^(image|video|audio)/|mpegurl|dash\+xml', re.IGNORECASE)
CGNAT = ipaddress.ip_network('100.64.0.0/10')
BENCHMARK = ipaddress.ip_network('198.18.0.0/15')
ICON = HERE.parent / 'icons' / 'icon-128.png'
# Added to the home screen, the app opens on its own, without the browser's bars.
MANIFEST = {'name': 'Page Capture', 'short_name': 'Capture', 'start_url': '/', 'display': 'standalone',
            'background_color': '#111214', 'theme_color': '#111214',
            'icons': [{'src': '/icon.png', 'sizes': '128x128', 'type': 'image/png'}]}
HOME_NAME = 'learner-servr.local'  # the suite's name for the computer that runs the hub
PAIR_MINUTES = 10
PAIR_TRIES = 5  # wrong tries of one code, from anywhere, before a new code is printed
PAIR_TRIES_PER_ADDRESS = 10  # wrong tries from one address, in PAIR_MINUTES, before it is refused for the rest of them
CONNECTIONS = 32  # at once, in all: the rest wait unaccepted
CONNECTIONS_PER_ADDRESS = 8  # at once, from one address: more are closed as they come
PAIR_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'  # none that read alike

allow_local = False
captures = None  # the folder captures are kept in, or None


class Refused(Exception):
    """An address the server won't fetch, or a request it won't serve."""


# ---------------------------------------------------------------- fetching, never the local network

def is_public(address):
    ip = ipaddress.ip_address(address)
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped:
        ip = ip.ipv4_mapped
    return ip.is_global and ip not in CGNAT and ip not in BENCHMARK and not ip.is_multicast


def public_address(hostname, port):
    """An address `hostname` resolves to, refused if any it resolves to is on this machine or its network."""
    try:
        infos = socket.getaddrinfo(hostname, port, type=socket.SOCK_STREAM)
    except socket.gaierror as error:
        raise Refused(f'cannot resolve {hostname}: {error}')
    addresses = [info[4][0] for info in infos]
    if not allow_local and not all(is_public(address) for address in addresses):
        raise Refused(f'{hostname} is on the local network')
    return addresses[0]


class PinnedHTTPConnection(http.client.HTTPConnection):
    """Connects to the address checked, so a name can't resolve to another one in between."""

    def connect(self):
        if self._tunnel_host:  # through a proxy: the target was checked by name, the proxy is the user's
            return super().connect()
        self.sock = socket.create_connection((public_address(self.host, self.port), self.port), self.timeout)


class PinnedHTTPSConnection(http.client.HTTPSConnection):
    def connect(self):
        if self._tunnel_host:
            return super().connect()
        sock = socket.create_connection((public_address(self.host, self.port), self.port), self.timeout)
        self.sock = self._context.wrap_socket(sock, server_hostname=self.host)


def checked(request):
    """Refuses a request (a redirect's too) for anything but a public http(s) address."""
    parts = urllib.parse.urlsplit(request.full_url)
    if parts.scheme not in ('http', 'https') or not parts.hostname:
        raise Refused(f'not an http(s) address: {request.full_url}')
    public_address(parts.hostname, parts.port or (443 if parts.scheme == 'https' else 80))


class GuardedHTTP(urllib.request.HTTPHandler):
    def http_open(self, request):
        checked(request)
        return self.do_open(PinnedHTTPConnection, request)


class GuardedHTTPS(urllib.request.HTTPSHandler):
    def https_open(self, request):
        checked(request)
        return self.do_open(PinnedHTTPSConnection, request, context=self._context)


def build_opener(follow=True):
    """http(s) only (build_opener's default would also read file: and ftp: addresses), with no cookie jar, redirects checked.
    `follow=False`: every answer as the site gave it, a redirect or an error too (a browser being recorded follows them itself)."""
    opener = urllib.request.OpenerDirector()
    handlers = [urllib.request.ProxyHandler(), urllib.request.UnknownHandler(), GuardedHTTP(), GuardedHTTPS()]
    if follow:
        handlers += [urllib.request.HTTPDefaultErrorHandler(), urllib.request.HTTPRedirectHandler(), urllib.request.HTTPErrorProcessor()]
    for handler in handlers:
        opener.add_handler(handler)
    return opener


opener = build_opener()
raw_opener = build_opener(follow=False)


def web_address(url):
    if not url.startswith(('http://', 'https://')):
        raise Refused(f'not an http(s) address: {url}')
    return url


def public_web_address(url):
    """An http(s) address whose host resolves to public addresses only (unless --allow-local): for a tool that
    fetches it itself (yt-dlp), checked before it starts. Its redirects and later requests are its own: not checked."""
    parts = urllib.parse.urlsplit(web_address(url))
    if not parts.hostname:
        raise Refused(f'not an http(s) address: {url}')
    if not allow_local:
        public_address(parts.hostname, parts.port or (443 if parts.scheme == 'https' else 80))
    return url


def open_url(url, referer=''):
    """The site's response, asked for as a phone's browser would, without cookies; `referer` only when it is a page's address."""
    headers = {'User-Agent': BROWSER_UA, 'Accept': '*/*', 'Accept-Language': 'en-US,en;q=0.9'}
    if referer.startswith(('http://', 'https://')):
        headers['Referer'] = referer
    return opener.open(urllib.request.Request(web_address(url), headers=headers), timeout=FETCH_TIMEOUT)


def read_limited(response, limit=MAX_FILE_BYTES):
    data = response.read(limit + 1)
    if len(data) > limit:
        raise Refused(f'larger than {limit // (1024 * 1024)} MB')
    return data


def decode_html(data, content_type):
    charset = re.search(r'charset=([\w-]+)', content_type or '', re.IGNORECASE)
    meta = re.search(rb'<meta[^>]+charset=["\']?([\w-]+)', data[:4096], re.IGNORECASE)
    for encoding in (charset and charset.group(1), meta and meta.group(1).decode('ascii', 'ignore'), 'utf-8'):
        if encoding:
            try:
                return data.decode(encoding)
            except (LookupError, UnicodeDecodeError):
                continue
    return data.decode('utf-8', 'replace')


def fetch_page(url):
    with open_url(url) as response:
        return {'url': response.geturl(), 'html': decode_html(read_limited(response), response.headers.get('Content-Type')), 'media': []}


def importable(name):
    import importlib.util
    return importlib.util.find_spec(name) is not None


RENDERS = threading.BoundedSemaphore(2)
RECORDINGS = {}  # id -> archive.Recording, the newest few, for the copy made from them
RECORDINGS_KEPT = 3
RECORDINGS_LOCK = threading.Lock()


def decoded(data, encoding):
    """A body as the site compressed it, decompressed; no larger than a file kept may be."""
    if encoding not in ('gzip', 'x-gzip', 'deflate'):
        return data
    inflate = zlib.decompressobj(zlib.MAX_WBITS | 32 if encoding != 'deflate' else zlib.MAX_WBITS)
    try:
        out = inflate.decompress(data, archive.FILE_BYTES + 1)
    except zlib.error:
        out = zlib.decompressobj(-zlib.MAX_WBITS).decompress(data, archive.FILE_BYTES + 1)  # deflate sent raw
    if len(out) > archive.FILE_BYTES:
        raise Refused(f'larger than {archive.FILE_BYTES // (1024 * 1024)} MB unpacked')
    return out


def browser_fetch(method, url, headers, body):
    """One request of the page's browser, made here through the same guard, with no cookie; the site's answer, whatever its status."""
    request = urllib.request.Request(web_address(url), data=body or None, method=method,
                                     headers={**dict(headers), 'User-Agent': BROWSER_UA, 'Accept-Encoding': 'gzip'})
    with raw_opener.open(request, timeout=FETCH_TIMEOUT) as response:
        data = decoded(read_limited(response, archive.FILE_BYTES), (response.headers.get('Content-Encoding') or '').strip().lower())
        return archive.Answer(response.status, response.reason or '', list(response.headers.items()), data)


def remember(recording):
    """Keeps a recording for the copy made from it: the newest few, none older than archive.KEPT_MINUTES."""
    with RECORDINGS_LOCK:
        RECORDINGS[recording.id] = recording
        old = time.time() - archive.KEPT_MINUTES * 60
        for key in [key for key, kept in RECORDINGS.items() if kept.made < old] + list(RECORDINGS)[:-RECORDINGS_KEPT]:
            gone = RECORDINGS.pop(key, None)
            if gone:
                gone.close()


def recording_of(key):
    with RECORDINGS_LOCK:
        recording = RECORDINGS.get(key or '')
    if key and not recording:
        raise Refused('that recording is gone (kept 15 minutes): capture the page again')
    return recording


def render_page(url, every_part=False, keep=False):
    """The page after its scripts ran, scrolled to the end so lazy content loads; with `every_part`, every tab and
    "show more" opened too (archive.py). Its media, and the recording the copy's files come from."""
    parts = urllib.parse.urlsplit(web_address(url))
    public_address(parts.hostname, parts.port or (443 if parts.scheme == 'https' else 80))  # said plainly, before a browser starts
    with RENDERS:
        recording = archive.browse(url, browser_fetch, every_part=every_part, user_agent=BROWSER_UA)
    remember(recording)
    made = {'id': recording.id, 'files': len(recording.exchanges), 'bytes': recording.bytes,
            'refused': recording.refused, 'presses': recording.presses, 'outputs': {}}
    if every_part:
        stem = f'{clean_name(recording.title or urllib.parse.urlsplit(recording.url).hostname)} ({time.strftime("%Y-%m-%d")})'
        for kind in ('wacz', 'pdf', 'jpg'):
            with output_of(recording, kind) as file:
                if not file:
                    continue
                made['outputs'][kind] = {'size': os.fstat(file.fileno()).st_size, 'saved': None}
                if keep:
                    made['outputs'][kind]['saved'] = keep_stream(file, None, site_folder(web_address(recording.url)), f'{stem}.{kind}')
    return {'url': recording.url, 'html': recording.html, 'media': recording.media(MEDIA_TYPE), 'archive': made}


def output_of(recording, kind):
    """What was made of a recording, an open file: 'wacz' (written once, in the recording's folder), or the page as the
    browser printed it ('pdf') or pictured it whole ('jpg'); an empty context when there is none."""
    if kind == 'wacz':
        path = Path(recording.folder) / 'page.wacz'
        with recording.lock:
            if not path.exists():
                with path.open('wb') as out:
                    recording.write_wacz(out, recording.url, recording.title)
        return path.open('rb')
    path = recording.views.get(kind)
    return open(path, 'rb') if path else contextlib.nullcontext()


# ---------------------------------------------------------------- yt-dlp

def yt_dlp_media(url):
    logs, url = [], public_web_address(url)
    with host.YT_DLP_RUNS:
        info, error = host.yt_dlp_info(url, report=logs.append)
    if not info:
        return {'error': host.last_line(error or 'yt-dlp found nothing'), 'logs': logs}
    found = host.media_urls(info, with_audio=True)
    reply = {**found, 'logs': logs, 'download': host.download_plan(info)}
    if isinstance(info.get('title'), str):
        reply['title'] = info['title']
    if isinstance(info.get('thumbnail'), str):
        reply['thumbnail'] = info['thumbnail']
    return reply


def yt_dlp_download(url, kind, folder):
    """`yt-dlp` into `folder`; the file it saved, or an error."""
    choice = ['-f', 'bestaudio/best', '-x'] if kind == 'audio' else ['-f', 'bv*+ba/b', '--merge-output-format', 'mp4']
    options = [*host.YT_DLP_COMMON, *choice, '-P', str(folder), '-o', '%(title).80B [%(id)s].%(ext)s',
               '--print', 'after_move:filepath', '--', public_web_address(url)]
    with host.YT_DLP_RUNS:
        result = subprocess.run([*host.yt_dlp_command(), *options], stdin=subprocess.DEVNULL, capture_output=True,
                                encoding='utf-8', errors='replace', timeout=DOWNLOAD_TIMEOUT)
    saved = result.stdout.strip().splitlines()
    if result.returncode != 0 or not saved or not Path(saved[-1]).is_file():
        return None, host.last_line(result.stderr or 'yt-dlp saved nothing')
    return Path(saved[-1]), None


# ---------------------------------------------------------------- the Captures folder

def clean_name(name, fallback='page'):
    """A file or folder name any system takes: no separators, control characters or leading dots."""
    name = re.sub(r'[\x00-\x1f\x7f/\\:*?"<>|]+', ' ', name)
    return re.sub(r'\s+', ' ', name).strip(' .')[:100].strip(' .') or fallback


def site_folder(url):
    """Captures/<site>/: one folder for each site's pages and files (made when something is kept in it)."""
    if captures is None:
        raise Refused('this server keeps no captures (started with --captures none)')
    site = clean_name((urllib.parse.urlsplit(url).hostname or '').removeprefix('www.'), 'unknown site')
    return captures / site


def free_path(folder, name):
    """`name` in `folder`, or `name 2`, `name 3`… when taken: nothing kept is ever written over."""
    stem, suffix = Path(name).stem, Path(name).suffix
    for count in range(1, 10000):
        path = folder / (name if count == 1 else f'{stem} {count}{suffix}')
        if not path.exists():
            return path
    raise Refused('too many files of that name')


def keep_stream(source, length, folder, name):
    """Writes a stream into `folder` beside its final name first, then puts it in place; its path under Captures."""
    folder.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=folder, prefix='.part-', delete=False) as part:
        try:
            if length is None:
                shutil.copyfileobj(source, part, 1024 * 1024)
            else:
                while length > 0:
                    piece = source.read(min(length, 1024 * 1024))
                    if not piece:
                        raise OSError('the upload ended early')
                    part.write(piece)
                    length -= len(piece)
        except BaseException:
            part.close()
            os.unlink(part.name)
            raise
    path = free_path(folder, name)
    os.replace(part.name, path)
    return path.relative_to(captures).as_posix()


# ---------------------------------------------------------------- who may ask: a token, given for a pairing code

class Pairing:
    """A short code, printed here, that a phone types once for the token. Few tries, soon expired, then a new one;
    an address that keeps guessing is refused for a while (SUITE.html, section 7: limit pairing attempts)."""

    def __init__(self):
        self.lock = threading.Lock()
        self.misses = {}  # address -> times of its wrong tries in the last PAIR_MINUTES
        self.new_code()

    def refused(self, address):
        """Whether `address` has guessed wrong too often lately."""
        with self.lock:
            since = time.monotonic() - PAIR_MINUTES * 60
            self.misses = {where: kept for where, times in self.misses.items() if (kept := [t for t in times if t > since])}
            return len(self.misses.get(address, ())) >= PAIR_TRIES_PER_ADDRESS

    def new_code(self):
        raw = ''.join(secrets.choice(PAIR_ALPHABET) for _ in range(8))
        self.code, self.tries, self.until = f'{raw[:4]}-{raw[4:]}', PAIR_TRIES, time.monotonic() + PAIR_MINUTES * 60
        print(f'Pairing code: {self.code} (for {PAIR_MINUTES} minutes; type it in the app on your phone)', flush=True)

    def token_for(self, code, address):
        with self.lock:
            if time.monotonic() > self.until:
                self.new_code()
                return None
            given = re.sub(r'[^A-Z0-9]', '', str(code).upper())
            if secrets.compare_digest(given.encode(), self.code.replace('-', '').encode()):
                self.new_code()  # a code pairs one device
                return Handler.token
            self.misses.setdefault(address, []).append(time.monotonic())
            self.tries -= 1
            if self.tries <= 0:
                self.new_code()
            return None


def load_token():
    """The token from $CAPTURE_TOKEN or TOKEN_FILE; a file that is missing, empty or damaged (a power cut) gets a new one."""
    if os.environ.get('CAPTURE_TOKEN'):
        return os.environ['CAPTURE_TOKEN']
    if TOKEN_FILE.is_file():
        token = TOKEN_FILE.read_text(errors='replace').strip()
        if VALID_TOKEN.fullmatch(token):
            return token
        print(f'The token in {TOKEN_FILE} was empty or damaged: a new one is made, so pair the phone again.', flush=True)
    return new_token()


def new_token():
    """A new token in TOKEN_FILE, readable by its owner only, on the disk before it is in place."""
    token = secrets.token_urlsafe(18)
    TOKEN_FILE.parent.mkdir(parents=True, exist_ok=True)
    part = TOKEN_FILE.with_name(TOKEN_FILE.name + '.part')
    with os.fdopen(os.open(part, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), 'w') as file:
        file.write(token)
        file.flush()
        os.fsync(file.fileno())
    os.replace(part, TOKEN_FILE)
    return token


# ---------------------------------------------------------------- the hub's certificate (the suite)

def hub_state():
    if os.environ.get('HUB_STATE'):
        return Path(os.environ['HUB_STATE'])
    return Path(os.environ['APPDATA']) / 'hub' if sys.platform == 'win32' and os.environ.get('APPDATA') else Path.home() / '.config' / 'hub'


def suite_tls():
    """(TLS context, this computer's name, days the certificate has left) from the hub's state folder; or (None, why not, 0)."""
    folder = hub_state()
    cert, key = folder / 'cert.pem', folder / 'key.pem'
    if not cert.is_file() or not key.is_file():
        return None, f'no certificate in {folder} (the hub makes one: cs-learning, CERTIFICATES.md)', 0
    names = [line.strip() for line in (folder / 'cert.names').read_text().splitlines() if line.strip()] if (folder / 'cert.names').is_file() else []
    name = HOME_NAME if not names or HOME_NAME in names else next((n for n in names if n.endswith(f'.{HOME_NAME}')), '')
    if not name:
        return None, f'{folder / "cert.names"} lists no name under {HOME_NAME}', 0
    if name == HOME_NAME and not (folder / 'issuer-key.pem').is_file():
        return None, (f'the certificate in {folder} is the home computer\'s, copied here: this computer needs a name of its own '
                      '(on the home computer: cd cs-learning/hub && npm run suite:computer -- <label> <new folder>)'), 0
    days = 0
    try:
        decoded = ssl._ssl._test_decode_cert(str(cert))  # the first certificate of the file: this computer's
        covered = [value for kind, value in decoded.get('subjectAltName', ()) if kind == 'DNS']
        if name not in covered:
            return None, f'the certificate in {folder} is for {", ".join(covered) or "no name"}, not {name}', 0
        days = int((ssl.cert_time_to_seconds(decoded['notAfter']) - time.time()) // 86400)
        if days < 0:
            return None, f'the certificate in {folder} ran out {-days} days ago (the hub renews it when it starts)', 0
    except (AttributeError, KeyError, ValueError, ssl.SSLError):
        pass  # a Python that can't read it out: cert.names is taken at its word
    try:
        context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        context.minimum_version = ssl.TLSVersion.TLSv1_2
        context.load_cert_chain(cert, key)
    except (ssl.SSLError, OSError) as error:
        return None, f'the certificate in {folder} could not be used: {error}', 0
    return context, name, days


# ---------------------------------------------------------------- the server

def attachment(name):
    ascii_name = re.sub(r'[^\w. ()\[\]-]+', '_', name)[:150] or 'file'
    return f"attachment; filename=\"{ascii_name}\"; filename*=UTF-8''{urllib.parse.quote(name)}"


class Server(http.server.ThreadingHTTPServer):
    """One thread a connection, CONNECTIONS at once (the rest wait unaccepted) and CONNECTIONS_PER_ADDRESS from
    one address (more are closed at once): what a stranger on the network can cost (SUITE.html, section 7)."""
    daemon_threads = True
    tls = None   # an SSLContext when serving HTTPS
    name = ''    # then: the one Host answered

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.places = threading.BoundedSemaphore(CONNECTIONS)
        self.open = {}  # address -> its connections now
        self.counting = threading.Lock()

    def get_request(self):
        self.places.acquire()  # a place first: past the limit, connections wait in the listen queue
        try:
            return super().get_request()
        except BaseException:
            self.places.release()
            raise

    def process_request(self, request, client_address):
        with self.counting:
            busy = self.open.get(client_address[0], 0) >= CONNECTIONS_PER_ADDRESS
            if not busy:
                self.open[client_address[0]] = self.open.get(client_address[0], 0) + 1
        if busy:
            self.shutdown_request(request)
            return self.places.release()
        try:
            super().process_request(request, client_address)
        except BaseException:
            self.let_go(client_address)
            raise

    def let_go(self, client_address):
        with self.counting:
            left = self.open.get(client_address[0], 1) - 1
            if left:
                self.open[client_address[0]] = left
            else:
                self.open.pop(client_address[0], None)
        self.places.release()

    def process_request_thread(self, request, client_address):
        try:
            if self.tls:  # the handshake on the request's own thread: a slow one holds up nobody else
                try:
                    request.settimeout(15)
                    request = self.tls.wrap_socket(request, server_side=True)
                    request.settimeout(None)
                except (ssl.SSLError, OSError):
                    return self.shutdown_request(request)
            super().process_request_thread(request, client_address)
        finally:
            self.let_go(client_address)

    def handle_error(self, request, client_address):
        pass  # a connection dropped mid-answer: nothing to print (the request's own path was logged)


class Handler(http.server.BaseHTTPRequestHandler):
    server_version = 'PageCapture'
    protocol_version = 'HTTP/1.1'
    timeout = 60  # an idle connection (kept for the next request) lets go of its thread
    token = ''
    pairing = None
    replay_port = 0  # where kept archives are replayed, when ReplayWeb.page is installed
    tickets = replay.Tickets()

    def end_headers(self):
        self.send_header('Referrer-Policy', 'no-referrer')
        self.send_header('X-Content-Type-Options', 'nosniff')
        super().end_headers()

    def routed(self):
        """The request's path and query, or None when it was refused: a Host that is not this computer's name
        (HTTPS), or a POST another site's page made."""
        parts = urllib.parse.urlsplit(self.path)
        query = {key: values[0] for key, values in urllib.parse.parse_qs(parts.query).items()}
        host_name = (self.headers.get('Host') or '').lower()
        keep, self.close_connection = not self.close_connection, True  # a refusal reads no body, so ends the connection
        if self.server.name and host_name.rsplit(':', 1)[0] != self.server.name:
            self.send_json({'error': f'this server answers at {self.server.name} only'}, 421)
            return None
        origin = self.headers.get('Origin')
        if self.command == 'POST' and origin and urllib.parse.urlsplit(origin).netloc.lower() != host_name:
            self.send_json({'error': 'not from this app'}, 403)
            return None
        self.close_connection = not keep
        return parts.path, query

    def allowed(self, query):
        given = self.headers.get('X-Token') or query.get('token', '')
        if self.token and secrets.compare_digest(given.encode(), self.token.encode()):  # no token is never a match
            return True
        self.send_json({'error': 'wrong or missing token'}, 401)
        return False

    def do_GET(self):
        route = self.routed()
        if not route:
            return
        path, query = route
        if path in ('/', '/index.html'):
            return self.send_file(HERE / 'index.html', 'text/html; charset=utf-8')
        if path == '/sw.js':
            return self.send_file(HERE / 'sw.js', 'text/javascript; charset=utf-8')
        if path == '/icon.png':
            return self.send_file(ICON, 'image/png')
        if path == '/manifest.webmanifest':
            return self.send_json(MANIFEST, content_type='application/manifest+json')
        if not path.startswith('/api/'):
            return self.send_json({'error': 'not found'}, 404)
        if not self.allowed(query):
            return
        url = query.get('url', '')
        self.answer(lambda: {
            '/api/hello': lambda: self.send_json({'ytdlp': shutil.which('yt-dlp') is not None or importable('yt_dlp'),
                                                  'render': importable('playwright'), 'captures': captures.name if captures else None,
                                                  'replay': self.replay_port}),
            '/api/replay': lambda: self.send_json(self.replay_ticket(query.get('path', ''))),
            '/api/fetch': lambda: self.proxy(url, query.get('ref', ''), query.get('download'), recording_of(query.get('archive'))),
            '/api/page': lambda: self.page(url, query),
            '/api/archive': lambda: self.send_output(recording_of(query.get('id')), query.get('as', 'wacz')),
            '/api/media': lambda: self.send_json(yt_dlp_media(url)),
            '/api/ytdlp': lambda: self.yt_dlp_file(url, query.get('kind', 'video')),
        }.get(path, lambda: self.send_json({'error': 'not found'}, 404))())

    def do_POST(self):
        route = self.routed()
        if not route:
            return
        path, query = route
        try:
            if self.headers.get('Transfer-Encoding'):
                raise ValueError
            length = int(self.headers.get('Content-Length', '0'))
        except ValueError:
            self.close_connection = True
            return self.send_json({'error': 'a length is needed'}, 411)
        if length < 0 or length > MAX_SAVE_BYTES:
            self.close_connection = True
            return self.send_json({'error': f'larger than {MAX_SAVE_BYTES // (1024 * 1024)} MB'}, 413)
        if path != '/api/save':
            self.close_connection = bool(length)  # only a page to save has a body worth reading
        if path == '/api/pair':
            if self.pairing.refused(self.client_address[0]):
                return self.send_json({'error': f'too many wrong codes from here: wait up to {PAIR_MINUTES} minutes'}, 429)
            try:
                code = json.loads(self.rfile.read(min(length, 1024)) or b'{}').get('code', '')
            except (ValueError, AttributeError):
                code = ''
            token = self.pairing.token_for(code, self.client_address[0])
            return self.send_json({'token': token} if token else {'error': 'wrong code (a new one is printed after five wrong tries or ten minutes)'}, 200 if token else 403)
        if not self.allowed(query):
            self.close_connection = True  # its body was not read
            return
        url = query.get('url', '')
        self.answer(lambda: {
            '/api/save': lambda: self.save_page(url, query.get('title', ''), length),
            '/api/keep': lambda: self.keep_file(url, query.get('ref', ''), query.get('folder', ''), recording_of(query.get('archive'))),
            '/api/ytdlp': lambda: self.keep_yt_dlp(url, query.get('kind', 'video')),
        }.get(path, lambda: self.send_json({'error': 'not found'}, 404))())

    def answer(self, action):
        """Runs a request's action; whatever goes wrong is an answer saying so, not a dropped connection."""
        try:
            return action()
        except Refused as error:
            return self.fail({'error': str(error)}, 403)
        except urllib.error.HTTPError as error:
            return self.fail({'error': f'the site answered {error.code} {error.reason}'}, 502)
        except (urllib.error.URLError, OSError, subprocess.SubprocessError, ValueError) as error:
            reason = getattr(error, 'reason', error)
            return self.fail({'error': str(reason) if isinstance(reason, Refused) else f'{type(error).__name__}: {reason}'},
                             403 if isinstance(reason, Refused) else 502)
        except Exception as error:  # a Playwright failure, say
            return self.fail({'error': f'{type(error).__name__}: {error}'}, 500)

    def fail(self, value, status):
        self.close_connection = True  # a body may be half read, or an answer half sent
        try:
            self.send_json(value, status)
        except OSError:
            pass

    def page(self, url, query):
        every_part = query.get('archive') == '1'
        if (every_part or query.get('render') == '1') and importable('playwright'):
            return self.send_json(render_page(url, every_part, query.get('keep') == '1'))
        if every_part:
            raise Refused('archiving needs Playwright on the server (pip install playwright)')
        return self.send_json(fetch_page(url))

    def replay_ticket(self, path):
        """A ticket the replay origin takes for one WACZ under Captures, and that origin's port."""
        if not self.replay_port:
            raise Refused('replay is not served here: ' + replay.files()[1])
        if captures is None:
            raise Refused('this server keeps no captures (started with --captures none)')
        wacz = (captures / path).resolve()
        if not wacz.is_relative_to(captures) or wacz.suffix.lower() != '.wacz' or not wacz.is_file():
            raise Refused('not an archive kept in Captures')
        return {'port': self.replay_port, 'ticket': self.tickets.give(wacz)}

    def send_output(self, recording, kind):
        types = {'wacz': 'application/wacz', 'pdf': 'application/pdf', 'jpg': 'image/jpeg'}
        if kind not in types:
            raise Refused('as=wacz, pdf or jpg')
        with output_of(recording, kind) as file:
            if not file:
                return self.send_json({'error': f'no {kind} was made of this page'}, 404)
            self.send_response(200)
            self.send_header('Content-Type', types[kind])
            self.send_header('Content-Length', str(os.fstat(file.fileno()).st_size))
            self.send_header('Content-Disposition', attachment(f'{clean_name(recording.title, "page")}.{kind}'))
            self.end_headers()
            shutil.copyfileobj(file, self.wfile, 1024 * 1024)

    def proxy(self, url, referer, download, recording=None):
        found = recording and recording.lookup(url)
        if found and found[0] == 200:  # as the page was answered when recorded: the site is not asked again
            _, kind, path = found
            self.send_response(200)
            self.send_header('Content-Type', kind or 'application/octet-stream')
            self.send_header('Content-Length', str(os.path.getsize(path)))
            self.send_header('X-Final-Url', url)
            if download:
                self.send_header('Content-Disposition', attachment(name_of(url, kind)))
            self.end_headers()
            with open(path, 'rb') as file:
                return shutil.copyfileobj(file, self.wfile, 1024 * 1024)
        with open_url(url, referer) as response:
            kind = response.headers.get('Content-Type', 'application/octet-stream')
            if not download:
                data = read_limited(response)
                self.send_response(200)
                self.send_header('Content-Type', kind)
                self.send_header('Content-Length', str(len(data)))
                self.send_header('X-Final-Url', response.geturl())
                self.end_headers()
                return self.wfile.write(data)
            # A download: streamed, whatever its size, as an attachment the phone saves.
            self.send_response(200)
            self.send_header('Content-Type', kind)
            if response.headers.get('Content-Length'):
                self.send_header('Content-Length', response.headers['Content-Length'])
            else:
                self.close_connection = True  # its end is the connection's
            self.send_header('Content-Disposition', attachment(file_name(response, kind)))
            self.end_headers()
            shutil.copyfileobj(response, self.wfile, 1024 * 1024)

    def yt_dlp_file(self, url, kind):
        with tempfile.TemporaryDirectory(prefix='page-capture-') as folder:
            path, error = yt_dlp_download(url, kind, folder)
            if error:
                return self.send_json({'error': error}, 502)
            self.send_response(200)
            self.send_header('Content-Type', mimetypes.guess_type(path.name)[0] or 'application/octet-stream')
            self.send_header('Content-Length', str(path.stat().st_size))
            self.send_header('Content-Disposition', attachment(path.name))
            self.end_headers()
            with path.open('rb') as file:
                shutil.copyfileobj(file, self.wfile, 1024 * 1024)

    def save_page(self, url, title, length):
        if not length:
            raise Refused('nothing to save')
        folder = site_folder(web_address(url))
        name = f'{clean_name(title or urllib.parse.urlsplit(url).hostname)} ({time.strftime("%Y-%m-%d")}).html'
        self.send_json({'saved': keep_stream(self.rfile, length, folder, name)})

    def keep_file(self, url, referer, inside='', recording=None):
        """A file the page at `referer` shows, kept in its site's folder (in `inside` there: a page's own files);
        from the `recording` of the page when it holds it."""
        folder = site_folder(referer if referer.startswith(('http://', 'https://')) else web_address(url))
        if inside:
            folder = folder / clean_name(inside, 'files')
        found = recording and recording.lookup(web_address(url))
        if found and found[0] == 200:
            with open(found[2], 'rb') as file:
                return self.send_json({'saved': keep_stream(file, None, folder, clean_name(name_of(url, found[1]), 'file'))})
        with open_url(url, referer) as response:  # refused before anything is made here
            name = clean_name(file_name(response, response.headers.get('Content-Type', '')), 'file')
            self.send_json({'saved': keep_stream(response, None, folder, name)})

    def keep_yt_dlp(self, url, kind):
        folder = site_folder(public_web_address(url))  # refused before a folder is made
        folder.mkdir(parents=True, exist_ok=True)
        path, error = yt_dlp_download(url, kind, folder)
        if error and not any(folder.iterdir()):
            folder.rmdir()  # nothing came of it: no empty folder for a site
        self.send_json({'error': error} if error else {'saved': path.relative_to(captures).as_posix()}, 502 if error else 200)

    def send_file(self, path, kind):
        data = path.read_bytes()
        self.send_response(200)
        self.send_header('Content-Type', kind)
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'no-cache')
        self.end_headers()
        self.wfile.write(data)

    def send_json(self, value, status=200, content_type='application/json'):
        data = json.dumps(value).encode()
        self.send_response(status)
        self.send_header('Content-Type', content_type)
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, format, *args):
        # Addresses asked for are the user's browsing: not printed (the query holds them, and the token).
        sys.stderr.write(f'{self.command} {urllib.parse.urlsplit(self.path).path} {args[1] if len(args) > 1 else ""}\n')


class ReplayHandler(Handler):
    """The replay origin: the player, ReplayWeb.page's files, and a WACZ a ticket names; nothing else, no /api."""
    files = {}

    def end_headers(self):
        self.send_header('Content-Security-Policy', replay.POLICY)
        self.send_header('Cross-Origin-Resource-Policy', 'same-origin')
        super().end_headers()

    def do_HEAD(self):
        self.do_GET(head=True)

    def do_POST(self):
        self.close_connection = True
        self.send_json({'error': 'not here'}, 405)

    def do_GET(self, head=False):
        route = self.routed()
        if not route:
            return
        path = route[0]
        kinds = {'/': ('text/html; charset=utf-8', replay.PLAYER), '/player.js': ('text/javascript; charset=utf-8', replay.PLAYER_SCRIPT),
                 '/replay/': ('text/html; charset=utf-8', replay.FRAME), '/replay/index.html': ('text/html; charset=utf-8', replay.FRAME),
                 '/replay/ui.js': ('text/javascript; charset=utf-8', self.files.get('ui.js')),
                 '/replay/sw.js': ('text/javascript; charset=utf-8', self.files.get('sw.js'))}
        if path in kinds and kinds[path][1]:
            return self.send_bytes(*kinds[path], head)
        wacz = path.startswith('/wacz/') and path.endswith('.wacz') and self.tickets.path(path[6:-5])
        if not wacz:
            return self.send_json({'error': 'not found'}, 404)
        size = wacz.stat().st_size
        wanted = replay.byte_range(self.headers.get('Range'), size)
        if wanted == 'bad':
            self.send_response(416)
            self.send_header('Content-Range', f'bytes */{size}')
            self.send_header('Content-Length', '0')
            return self.end_headers()
        start, end = wanted or (0, size - 1)
        self.send_response(206 if wanted else 200)
        self.send_header('Content-Type', 'application/wacz')
        self.send_header('Accept-Ranges', 'bytes')
        self.send_header('Content-Length', str(end - start + 1))
        if wanted:
            self.send_header('Content-Range', f'bytes {start}-{end}/{size}')
        self.end_headers()
        if head:
            return
        with wacz.open('rb') as file:
            file.seek(start)
            left = end - start + 1
            while left > 0 and (piece := file.read(min(left, 1024 * 1024))):
                self.wfile.write(piece)
                left -= len(piece)

    def send_bytes(self, kind, data, head=False):
        self.send_response(200)
        self.send_header('Content-Type', kind)
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'no-cache')
        self.end_headers()
        if not head:
            self.wfile.write(data)


def file_name(response, kind):
    """A fetched file's name: the last part of its address, with an extension for its kind when it has none."""
    return name_of(response.geturl(), kind)


def name_of(url, kind):
    name = urllib.parse.unquote(Path(urllib.parse.urlsplit(url).path).name) or 'download'
    return name if '.' in name else name + (mimetypes.guess_extension(kind.split(';')[0].strip()) or '')


def lan_address():
    """This machine's address on its network (no packet is sent: a UDP socket only picks a route)."""
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe:
        try:
            probe.connect(('192.0.2.1', 9))
            return probe.getsockname()[0]
        except OSError:
            return '127.0.0.1'


def main():
    global allow_local, captures
    parser = argparse.ArgumentParser(description='Page capture: the server mobile/index.html uses.')
    parser.add_argument('--host', help='address to listen on (default: every one, so a phone on your network reaches it)')
    parser.add_argument('--port', type=int, default=PORT)
    parser.add_argument('--replay-port', type=int, default=REPLAY_PORT, help='where kept archives are replayed (with ReplayWeb.page installed)')
    parser.add_argument('--captures', default=str(Path.home() / 'Captures'),
                        help='the folder captures are kept in (default ~/Captures); "none" keeps nothing here')
    parser.add_argument('--no-tls', action='store_true', help="plain http even beside the hub's certificate")
    parser.add_argument('--allow-local', action='store_true', help='also fetch addresses on this machine and its network (tests, your own LAN pages)')
    options = parser.parse_args()
    allow_local = options.allow_local
    if options.captures != 'none':
        captures = Path(options.captures).expanduser().resolve()
        captures.mkdir(parents=True, exist_ok=True)
    Handler.token = load_token()

    tls, name, days = (None, '', 0) if options.no_tls else suite_tls()
    listen = options.host
    if not tls and name and hub_state().is_dir() and not options.no_tls:
        # The hub is here but its certificate can't be used: said in words, and nothing plain is put on the network.
        print(f'Not serving HTTPS: {name}.', flush=True)
        listen = listen or '127.0.0.1'
    server = Server((listen or '0.0.0.0', options.port), Handler)
    port = server.server_address[1]
    if tls:
        server.tls, server.name = tls, name
        print(f'Page capture on port {port}: https://{name}:{port}/', flush=True)
        print(f'  with the hub\'s certificate ({days} days left{"; under 30: start the hub to renew it" if days < 30 else ""}).'
              f' {name} is announced by the hub: it has to be running.', flush=True)
    else:
        print(f'Page capture on port {port}: http://{lan_address() if (listen or "0.0.0.0") == "0.0.0.0" else listen}:{port}/', flush=True)
    if captures:
        print(f'Captures are kept in {captures}', flush=True)
    replay_files, why = replay.files()
    if replay_files and captures:
        ReplayHandler.files = replay_files
        try:
            player = Server((listen or '0.0.0.0', options.replay_port), ReplayHandler)
        except OSError as error:
            player, why = None, f'port {options.replay_port}: {error.strerror}'
    if replay_files and captures and player:
        player.tls, player.name = server.tls, server.name
        Handler.replay_port = player.server_address[1]
        threading.Thread(target=player.serve_forever, daemon=True).start()
        print(f'Replay of kept archives on port {Handler.replay_port} (ReplayWeb.page {replay.VERSION}).', flush=True)
    else:
        print(f'Replay of kept archives: {why or "needs Captures"}.', flush=True)
    Handler.pairing = Pairing()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == '__main__':
    main()
