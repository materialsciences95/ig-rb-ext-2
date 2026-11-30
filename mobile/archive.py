"""Every part of a page, recorded: the page loaded in a headless browser on this computer, its tabs,
"show more"s and lazy parts opened as a person would, and every answer it got written as a WACZ
(Webrecorder's format: WARC records, an index and a list of pages, in one zip), which a replayer
such as ReplayWeb.page serves back with nothing asked of the internet.

The browser asks the network for nothing itself. Every request it makes is answered here
(`page.route`) by the server's own fetch, which refuses this machine and its network and connects
to the address it checked; the browser's proxy is a closed port with no exception for loopback,
so anything not routed (a WebSocket is closed first, a WebRTC candidate) has nowhere to go.
No cookies are sent, none are kept in the archive, and no service worker runs.

    browse(url, fetch, every_part=True) -> Recording   (fetch(method, url, headers, body) -> Answer)
    recording.write_wacz(file, page_url, title)
"""

import asyncio
import gzip
import hashlib
import json
import os
import shutil
import tempfile
import threading
import time
import urllib.parse
import uuid
import zipfile
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field

FILE_BYTES = 100 * 1024 * 1024  # one answer kept; a larger one is refused to the page
# All of a page's answers. Under 4 GB, so the WACZ needs no zip64 records, which ReplayWeb.page 2.5.4 misreads (it found
# no page in one written with them).
ARCHIVE_BYTES = 500 * 1024 * 1024
BEHAVIOR_SECONDS = 45
PRESSES = 60
KEPT_MINUTES = 15  # a recording stays here this long for the copy made from it, then goes
SOFTWARE = 'ig-rb-ext page capture (mobile/archive.py)'

# Request headers the page's own requests carry on to the site: the rest are the browser's or this server's to set.
DROPPED_REQUEST = {'cookie', 'host', 'connection', 'content-length', 'accept-encoding', 'range', 'if-range',
                   'if-none-match', 'if-modified-since', 'proxy-authorization', 'proxy-connection', 'keep-alive', 'upgrade'}
# Response headers that would be wrong for the body as it is kept (whole, decoded) or that keep a session.
DROPPED_RESPONSE = {'set-cookie', 'set-cookie2', 'content-encoding', 'content-length', 'transfer-encoding', 'connection',
                    'keep-alive', 'content-range', 'alt-svc', 'strict-transport-security', 'report-to', 'nel'}


@dataclass
class Answer:
    status: int
    reason: str
    headers: list  # [(name, value)]
    body: bytes


@dataclass
class Exchange:
    method: str
    url: str
    request_headers: list
    request_body: bytes
    answer_at: str  # WARC date
    status: int
    reason: str
    headers: list
    path: str  # the body, in the recording's folder
    size: int
    digest: str = ''
    kind: str = field(default='')


class Recording:
    """What a page was answered, its bodies on disk, until written as a WACZ and let go."""

    def __init__(self):
        self.id = uuid.uuid4().hex
        self.folder = tempfile.mkdtemp(prefix='page-archive-')
        self.exchanges = []
        self.first = {}  # url -> its first GET's exchange
        self.bytes = 0
        self.refused = 0
        self.presses = 0
        self.html = ''
        self.url = ''
        self.title = ''
        self.made = time.time()
        self.lock = threading.Lock()
        self.views = {}  # 'pdf' / 'jpg': the opened page printed, and pictured whole, by the browser

    def keep_view(self, kind, data):
        path = os.path.join(self.folder, f'page.{kind}')
        with open(path, 'wb') as file:
            file.write(data)
        self.views[kind] = path

    def add(self, method, url, request_headers, request_body, answer):
        with self.lock:
            if self.bytes + len(answer.body) > ARCHIVE_BYTES:
                self.refused += 1
                return False
            path = os.path.join(self.folder, str(len(self.exchanges)))
            with open(path, 'wb') as file:
                file.write(answer.body)
            headers = [(name, value) for name, value in answer.headers if name.lower() not in DROPPED_RESPONSE]
            kind = next((value for name, value in headers if name.lower() == 'content-type'), '')
            exchange = Exchange(method, url, request_headers, request_body, warc_date(), answer.status, answer.reason,
                                headers, path, len(answer.body), 'sha256:' + hashlib.sha256(answer.body).hexdigest(), kind)
            self.exchanges.append(exchange)
            if method == 'GET' and url not in self.first:
                self.first[url] = exchange
            self.bytes += len(answer.body)
            return True

    def lookup(self, url):
        """A GET's answer as recorded: (status, content type, body path), or None."""
        exchange = self.first.get(url)
        return exchange and (exchange.status, exchange.kind, exchange.path)

    def media(self, pattern):
        return [{'url': e.url, 'type': e.kind.split(';')[0]} for e in self.first.values()
                if e.status == 200 and pattern.search(e.kind) and e.url.startswith('http')]

    def close(self):
        shutil.rmtree(self.folder, ignore_errors=True)

    # ------------------------------------------------------------ WACZ

    def page_date(self, page_url):
        """When the page itself was answered: a replayer looks the page up at that moment (one later finds nothing)."""
        exchange = self.first.get(page_url) or (self.exchanges[0] if self.exchanges else None)
        return exchange.answer_at if exchange else warc_date()

    def write_wacz(self, out, page_url, title):
        """The recording as a WACZ (spec 1.1.1) written to the open binary file `out`."""
        warc_path = os.path.join(self.folder, 'data.warc.gz')
        index = []
        with open(warc_path, 'wb') as warc:
            write_record(warc, 'warcinfo', None, 'application/warc-fields',
                         f'software: {SOFTWARE}\r\nformat: WARC File Format 1.1\r\n'.encode())
            for exchange in self.exchanges:
                offset = warc.tell()
                response_id = write_record(warc, 'response', exchange, 'application/http; msgtype=response',
                                           http_head(exchange), exchange.path)
                length = warc.tell() - offset
                write_record(warc, 'request', exchange, 'application/http; msgtype=request', request_head(exchange),
                             body=exchange.request_body, concurrent=response_id)
                index.append(f'{surt(exchange.url)} {exchange.answer_at.translate({ord(c): None for c in "-:TZ"})} ' + json.dumps({
                    'url': exchange.url, 'mime': exchange.kind.split(';')[0].strip(), 'status': str(exchange.status),
                    'digest': exchange.digest, 'length': str(length), 'offset': str(offset), 'filename': 'data.warc.gz',
                    **({'method': exchange.method} if exchange.method != 'GET' else {})}, separators=(',', ':')))
        parts = {
            'archive/data.warc.gz': warc_path,
            **compressed_index(sorted(index)),
            'pages/pages.jsonl': (json.dumps({'format': 'json-pages-1.0', 'id': 'pages', 'title': 'All Pages'}) + '\n'
                                  + json.dumps({'id': uuid.uuid4().hex, 'url': page_url, 'title': title, 'ts': self.page_date(page_url)}) + '\n').encode(),
        }
        resources = []
        with zipfile.ZipFile(out, 'w', zipfile.ZIP_STORED) as wacz:
            for name, source in parts.items():
                digest, size = hashlib.sha256(), 0
                if isinstance(source, bytes):
                    wacz.writestr(name, source)
                    digest.update(source)
                    size = len(source)
                else:
                    with open(source, 'rb') as file, wacz.open(name, 'w') as entry:
                        while piece := file.read(1024 * 1024):
                            entry.write(piece)
                            digest.update(piece)
                            size += len(piece)
                resources.append({'name': os.path.basename(name), 'path': name, 'hash': 'sha256:' + digest.hexdigest(), 'bytes': size})
            wacz.writestr('datapackage.json', json.dumps({
                'profile': 'data-package', 'wacz_version': '1.1.1', 'title': title, 'mainPageURL': page_url,
                'created': warc_date(), 'software': SOFTWARE, 'resources': resources}, indent=1))


def compressed_index(lines, block=3000):
    """The index as py-wacz writes it and replayers read it: CDXJ lines in gzip blocks (`index.cdx.gz`), and
    `index.idx`, the first key of each block and where it is, so a replayer reads only the block it needs."""
    cdx, idx = bytearray(), ['!meta 0 ' + json.dumps({'format': 'cdxj-gzip-1.0', 'filename': 'index.cdx.gz'})]
    for start in range(0, len(lines), block):
        chunk = gzip.compress(''.join(line + '\n' for line in lines[start:start + block]).encode(), mtime=0)
        key, stamp, _ = lines[start].split(' ', 2)
        idx.append(f'{key} {stamp} ' + json.dumps({'offset': len(cdx), 'length': len(chunk), 'digest': 'sha256:' + hashlib.sha256(chunk).hexdigest()}))
        cdx += chunk
    return {'indexes/index.cdx.gz': bytes(cdx), 'indexes/index.idx': ''.join(line + '\n' for line in idx).encode()}


def warc_date():
    return time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())


def write_record(warc, kind, exchange, content_type, head, body_path=None, body=b'', concurrent=None):
    """One WARC record, as a gzip member of its own (so the index can point at it); its id."""
    record_id = f'<urn:uuid:{uuid.uuid4()}>'
    size = len(head) + (os.path.getsize(body_path) if body_path else len(body))
    fields = [('WARC-Type', kind), ('WARC-Record-ID', record_id), ('WARC-Date', exchange.answer_at if exchange else warc_date())]
    if exchange:
        fields.append(('WARC-Target-URI', exchange.url))
    if kind == 'response':
        fields.append(('WARC-Payload-Digest', exchange.digest))
    if concurrent:
        fields.append(('WARC-Concurrent-To', concurrent))
    fields += [('Content-Type', content_type), ('Content-Length', str(size))]
    with gzip.GzipFile(fileobj=warc, mode='wb', mtime=0) as member:
        member.write(('WARC/1.1\r\n' + ''.join(f'{name}: {value}\r\n' for name, value in fields) + '\r\n').encode())
        member.write(head)
        if body_path:
            with open(body_path, 'rb') as file:
                shutil.copyfileobj(file, member, 1024 * 1024)
        else:
            member.write(body)
        member.write(b'\r\n\r\n')
    return record_id


def clean_value(value):
    return str(value).replace('\r', ' ').replace('\n', ' ')


def http_head(exchange):
    headers = exchange.headers + [('Content-Length', str(exchange.size))]
    return (f'HTTP/1.1 {exchange.status} {clean_value(exchange.reason) or "OK"}\r\n'
            + ''.join(f'{name}: {clean_value(value)}\r\n' for name, value in headers) + '\r\n').encode('latin-1', 'replace')


def request_head(exchange):
    parts = urllib.parse.urlsplit(exchange.url)
    target = (parts.path or '/') + (f'?{parts.query}' if parts.query else '')
    headers = [('Host', parts.netloc)] + exchange.request_headers
    return (f'{exchange.method} {target} HTTP/1.1\r\n'
            + ''.join(f'{name}: {clean_value(value)}\r\n' for name, value in headers) + '\r\n').encode('latin-1', 'replace')


def surt(url):
    """The index's key for an address: its host backwards, then its path (Sort-friendly URI Reordering Transform)."""
    parts = urllib.parse.urlsplit(url)
    host = (parts.hostname or '').lower().removeprefix('www.')
    key = ','.join(reversed(host.split('.')))
    if parts.port and parts.port not in (80, 443):
        key += f':{parts.port}'
    query = '&'.join(sorted(parts.query.split('&'))) if parts.query else ''
    return (key + ')' + (parts.path or '/') + (f'?{query}' if query else '')).lower()


# ---------------------------------------------------------------- the browser

# What a person would do to see all of a page, done in it: to the end, every tab and disclosure and "more",
# its videos started; a panel a script emptied when another tab was chosen is given back what it showed.
BEHAVIORS = r"""async ({ seconds, presses }) => {
  const end = Date.now() + seconds * 1000;
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const MORE = /^(show|load|see|view|read)\s+(\d+\s+)?(more|all)\b|^more\b|^expand\b|^\d+\s+more\b/i;
  const shown = element => element.isConnected && element.getClientRects().length > 0 && !element.closest('[disabled], [aria-disabled="true"]');
  const pressed = new Map();
  const kept = new Map(); // a panel's id: [its HTML, the control that showed it]
  const keep = control => {
    for (const id of (control.getAttribute('aria-controls') || '').split(/\s+/).filter(Boolean)) {
      const panel = document.getElementById(id);
      if (panel && panel.innerHTML.trim()) kept.set(id, [panel.innerHTML, control]);
    }
  };
  const isMore = element => MORE.test((element.textContent || '').trim().slice(0, 60));
  const next = () => [...document.querySelectorAll('[role="tab"], [aria-expanded="false"], button, [role="button"]')].find(element => {
    const times = pressed.get(element) || 0;
    if (!shown(element) || element.closest('form, a[href]:not([href^="#"])') || element.matches('a[href]:not([href^="#"])')) return false;
    if (element.matches('[role="tab"]:not([aria-selected="true"]), [aria-expanded="false"]')) return times === 0;
    return isMore(element) && times < 5;
  });
  const toEnd = async () => {
    let last = 0;
    for (let i = 0; i < 30 && Date.now() < end; i++) {
      const height = document.scrollingElement.scrollHeight;
      if (height === last) break;
      last = height;
      window.scrollTo(0, height);
      await sleep(600);
    }
  };
  await toEnd();
  document.querySelectorAll('details:not([open])').forEach(details => { details.open = true; });
  document.querySelectorAll('[aria-controls]').forEach(keep);
  let count = 0;
  for (let element; count < presses && Date.now() < end && (element = next()); count++) {
    pressed.set(element, (pressed.get(element) || 0) + 1);
    element.scrollIntoView({ block: 'center' });
    element.click();
    await sleep(700);
    keep(element);
  }
  await toEnd();
  for (const media of document.querySelectorAll('video, audio')) { media.muted = true; media.play().catch(() => {}); }
  if (document.querySelector('video, audio')) await sleep(2500);
  for (const [id, [html, control]] of kept) {
    let panel = document.getElementById(id);
    if (panel && panel.innerHTML.trim()) continue;
    if (!panel) {
      panel = document.createElement('div');
      panel.id = id;
      panel.hidden = true;
      if (control.getAttribute('role') === 'tab') panel.setAttribute('role', 'tabpanel');
      const list = control.closest('[role="tablist"]') || control;
      const siblings = [...(list.querySelectorAll ? list.querySelectorAll('[aria-controls]') : [])]
        .map(other => document.getElementById(other.getAttribute('aria-controls'))).filter(Boolean);
      (siblings.at(-1) || list).after(panel);
    }
    panel.innerHTML = html;
    panel.setAttribute('data-capture-kept', '');
  }
  window.scrollTo(0, 0);
  return count;
}"""

LAUNCH_ARGS = ['--force-webrtc-ip-handling-policy=disable_non_proxied_udp', '--disable-background-networking',
               '--dns-prefetch-disable', '--no-pings']


def browse(url, fetch, every_part=True, viewport=None, user_agent=''):
    """The page at `url` loaded with every request answered by `fetch`; with `every_part`, opened throughout."""
    return asyncio.run(_browse(url, fetch, every_part, viewport or {'width': 390, 'height': 844}, user_agent))


async def _browse(url, fetch, every_part, viewport, user_agent):
    from playwright.async_api import async_playwright
    recording = Recording()
    loop = asyncio.get_running_loop()
    pool = ThreadPoolExecutor(8, thread_name_prefix='archive-fetch')
    state = {'page': None, 'loaded': False}

    async def answer(route):
        request = route.request
        parts = urllib.parse.urlsplit(request.url)
        if parts.scheme in ('data', 'blob'):
            return await route.continue_()
        if parts.scheme not in ('http', 'https'):
            return await route.abort('blockedbyclient')
        if state['loaded'] and request.is_navigation_request() and request.frame == state['page'].main_frame:
            return await route.abort('blockedbyclient')  # a press that would leave the page: it stays
        headers = [(name, value) for name, value in (await request.all_headers()).items()
                   if not name.startswith(':') and name.lower() not in DROPPED_REQUEST]
        body = request.post_data_buffer or b''
        try:
            got = await loop.run_in_executor(pool, fetch, request.method, request.url, headers, body)
        except Exception:  # refused (this network, too large) or failed: the page sees a network error
            recording.refused += 1
            return await route.abort('blockedbyclient')
        if not recording.add(request.method, request.url, headers, body, got):
            return await route.abort('blockedbyclient')
        await route.fulfill(status=got.status, body=got.body,
                            headers=merged([(n, v) for n, v in got.headers if n.lower() not in DROPPED_RESPONSE]))

    try:
        async with async_playwright() as playwright:
            browser = await playwright.chromium.launch(
                executable_path=os.environ.get('CHROME_EXECUTABLE') or None, args=LAUNCH_ARGS,
                proxy={'server': 'http://127.0.0.1:1', 'bypass': '<-loopback>'})
            try:
                context = await browser.new_context(user_agent=user_agent or None, viewport=viewport, service_workers='block',
                                                    accept_downloads=False)
                await context.route('**/*', answer)
                await context.route_web_socket('**/*', lambda socket: socket.close())
                page = state['page'] = await context.new_page()
                context.on('page', lambda other: asyncio.ensure_future(other.close()))  # a window the page opens: closed
                page.on('dialog', lambda dialog: asyncio.ensure_future(dialog.dismiss()))
                await page.goto(url, wait_until='domcontentloaded', timeout=30000)
                state['loaded'] = True
                await quiet(page, 8000)
                if every_part:
                    recording.presses = await page.evaluate(BEHAVIORS, {'seconds': BEHAVIOR_SECONDS, 'presses': PRESSES})
                    await quiet(page, 5000)
                    for kind, make in (('jpg', lambda: page.screenshot(full_page=True, type='jpeg', quality=80, timeout=30000)),
                                       ('pdf', lambda: page.pdf(print_background=True))):
                        try:
                            recording.keep_view(kind, await make())
                        except Exception:
                            pass  # a page too tall to picture, say: the archive and the copy stand without it
                else:
                    await page.evaluate("""async () => { let last = 0; for (let i = 0; i < 30; i++) {
                      const h = document.scrollingElement.scrollHeight; if (h === last) break; last = h;
                      window.scrollTo(0, h); await new Promise(r => setTimeout(r, 600)); } }""")
                recording.url, recording.html, recording.title = page.url, await page.content(), await page.title()
            finally:
                await browser.close()
    except BaseException:
        recording.close()
        raise
    finally:
        pool.shutdown(wait=False, cancel_futures=True)
    return recording


async def quiet(page, timeout):
    try:
        await page.wait_for_load_state('networkidle', timeout=timeout)
    except Exception:
        pass  # pages that never go quiet (ads, live feeds) are taken as they are


def merged(headers):
    """Playwright takes one value a name: repeated ones joined, as HTTP allows (Set-Cookie is not among them)."""
    out = {}
    for name, value in headers:
        out[name] = f'{out[name]}, {value}' if name in out else value
    return out

