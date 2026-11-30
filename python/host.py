"""Native messaging host: runs the Python detectors in ./detectors for the extension.

The browser starts this process on the first scan and keeps it running. Messages
are JSON prefixed with a 4-byte little-endian length, in both directions.

Request:  {"id": 1, "page": {"url": "...", "html": "...", "title": "..."}}
Response: {"id": 1, "media": [{"url": "...", "thumbnail": "...", "video": true}],
           "logs": ["detector: message", ...]}

The toolbar button asks yt-dlp for the media of the current page instead:

Request:  {"id": 2, "ytdlp": {"url": "...", "referer": "..."}}
Response: {"id": 2, "urls": ["..."], "withSound": true, "title": "...", "download": {"size": 123, "quality": "1080p", "ext": "mp4"},
           "error": "...", "rateLimited": true}
          "referer" is optional: the page a stream was found on, for sites that only serve it to their own pages.
          "withSound": the first URL is one file with picture and sound; without it, picture and sound are apart.
          For YouTube the best sound alone comes too.
          "download": what a download of the page would save, as yt-dlp chose it; "size" in bytes, left out when yt-dlp can't tell.

A saved item's yt-dlp download button starts `yt-dlp <url>` into the Downloads folder:

Request:  {"id": 3, "ytdlpDownload": {"url": "...", "referer": "..."}}
Response: {"id": 3, "started": true, "folder": "..."} or {"id": 3, "error": "...", "rateLimited": true}
          When the download ends, a last progress message says how: {"id": 3, "progress": "Done: ...", "final": true}.

Request:  {"id": 4, "ytdlpUpdate": {}}
Response: {"id": 4, "version": "2026.08.19"} or {"id": 4, "error": "..."}

While it answers a yt-dlp request the host says what it is doing, in messages that
come before the response: {"id": 2, "progress": "Run: yt-dlp -J --no-playlist -- ..."}.
Each starts with what it is: Run (the command), OK, Failed, Next (what is tried now),
Hint (what would fix a failure), Done.

yt-dlp requests run on threads of their own, a few at a time, so a slow one holds up
neither detector scans nor the others. yt-dlp reads its own config file as usual
(e.g. ~/.config/yt-dlp/config), where options such as --cookies-from-browser go.
"""

import contextlib
import importlib.util
import io
import json
import os
import re
import shutil
import struct
import subprocess
import sys
import tempfile
import threading
import traceback
from datetime import date
from pathlib import Path

DETECTORS_DIR = Path(os.environ.get('DETECTORS_DIR', Path(__file__).parent / 'detectors'))
YT_DLP_TIMEOUT = 60  # seconds
YT_DLP_START_WAIT = float(os.environ.get('YT_DLP_START_WAIT', 5))  # seconds a download is watched for an immediate failure
YT_DLP_UPDATE_TIMEOUT = 180  # seconds
YT_DLP_RUNS = threading.BoundedSemaphore(3)  # yt-dlp runs at once; more wait their turn
# A yt-dlp older than this is likely behind the sites it reads (its version is its release date).
YT_DLP_STALE_DAYS = 60
# Options of every run: UTF-8 output whatever the system's code page (Windows), and only a
# playlist's first video when the address is a playlist alone.
YT_DLP_COMMON = ['--encoding', 'utf-8', '--no-playlist', '--playlist-items', '1']
# Extra options of each attempt: a run that fails is tried once more with
# --legacy-server-connect, for servers that only accept the old TLS handshake.
RETRIES = ([], ['--legacy-server-connect'])
# yt-dlp errors that mean the site is throttling us, not that the page has no media.
YOUTUBE = re.compile(r'^https?://([\w-]+\.)*(youtube\.com|youtu\.be)/', re.IGNORECASE)
RATE_LIMITED = re.compile(r'HTTP Error 429|Too Many Requests|rate.?limit', re.IGNORECASE)
# What fixes the commonest failures, by what yt-dlp says (in its errors or its warnings).
HINTS = [
    (r'No module named yt_dlp|yt-dlp: not found', 'yt-dlp is not installed: `pip install yt-dlp`, or put the yt-dlp program on your PATH'),
    (r'confirm you.?re not a bot|Sign in to|login required|account cookies',
     "the site wants a signed-in browser: add `--cookies-from-browser vivaldi` (or chrome, firefox, …) to yt-dlp's config file"),
    (r'JavaScript runtime', 'YouTube needs a JavaScript runtime for yt-dlp: install Deno (deno.com), then try again'),
    (r'nsig|n challenge|[Ss]ignature extraction|Unable to extract|HTTP Error 403',
     'yt-dlp may be out of date for this site: update it (options → update yt-dlp, or `yt-dlp -U`)'),
    (r'Unsupported URL', 'yt-dlp has no way into this site'),
    (r'ffmpeg (is )?not (installed|found)', 'install ffmpeg, so picture and sound are merged into one file'),
]


def last_line(error):
    """The line of yt-dlp's stderr that says what went wrong: its last, after any warnings."""
    return (error.strip().splitlines() or ['no output'])[-1]


def report_hints(report, output):
    """Says what would fix what yt-dlp complained of, once per hint."""
    for hint in dict.fromkeys(hint for pattern, hint in HINTS if re.search(pattern, output)):
        report(f'Hint: {hint}')


def report_failure(report, error, attempt):
    """Reports a failed run and, when it is worth another (the next of RETRIES), says so; returns whether it is."""
    report(f'Failed: {last_line(error)}')
    report_hints(report, error)
    if _age > YT_DLP_STALE_DAYS:
        report(f'Hint: this yt-dlp is {_age} days old, and sites change often: updating it may fix this (options → update yt-dlp)')
    # Asking a rate-limited site again only extends the limit.
    again = attempt + 1 < len(RETRIES) and not RATE_LIMITED.search(error)
    if again:
        report(f"Next: the same with {' '.join(RETRIES[attempt + 1])}, for servers that only accept the old TLS handshake")
    return again

# stdout is the message channel; detectors' print() output is captured instead.
CHANNEL_OUT = sys.stdout.buffer
sys.stdout = sys.stderr


def read_message():
    header = sys.stdin.buffer.read(4)
    if len(header) < 4:
        return None  # browser closed the connection
    return json.loads(sys.stdin.buffer.read(struct.unpack('<I', header)[0]))


_sending = threading.Lock()


def send_message(message):
    data = json.dumps(message).encode('utf-8')
    with _sending:  # yt-dlp threads answer too: one message at a time
        CHANNEL_OUT.write(struct.pack('<I', len(data)))
        CHANNEL_OUT.write(data)
        CHANNEL_OUT.flush()


class Page:
    """What a detector receives. `html` is the live DOM, including script-rendered content."""

    def __init__(self, data):
        self.url = data.get('url', '')
        self.html = data.get('html', '')
        self.title = data.get('title', '')


# path -> (modified time, module); edited detectors reload on the next scan.
_loaded = {}


def load_detectors(logs):
    modules = []
    for path in sorted(DETECTORS_DIR.glob('*.py')):
        if path.name.startswith('_'):
            continue  # disabled
        modified = path.stat().st_mtime
        cached = _loaded.get(path)
        if not cached or cached[0] != modified:
            try:
                spec = importlib.util.spec_from_file_location(f'detectors.{path.stem}', path)
                module = importlib.util.module_from_spec(spec)
                spec.loader.exec_module(module)
            except Exception:
                logs.append(f'{path.stem}: failed to load\n{traceback.format_exc(limit=3)}')
                _loaded.pop(path, None)
                continue
            cached = _loaded[path] = (modified, module)
        modules.append((path.stem, cached[1]))
    return modules


def matches(module, url):
    patterns = getattr(module, 'MATCHES', None)
    return not patterns or any(re.search(pattern, url) for pattern in patterns)


def normalize(result):
    """Accept a URL string or a dict with at least "url"."""
    item = {'url': result} if isinstance(result, str) else dict(result)
    if not isinstance(item.get('url'), str) or not item['url'].startswith(('http://', 'https://')):
        raise ValueError(f'not an http(s) media URL: {result!r}')
    return {key: item[key] for key in ('url', 'thumbnail', 'video') if item.get(key) is not None}


def run_detectors(page):
    logs, media = [], []
    for name, module in load_detectors(logs):
        detect = getattr(module, 'detect', None)
        if not callable(detect) or not matches(module, page.url):
            continue
        output = io.StringIO()
        try:
            with contextlib.redirect_stdout(output):
                found = [normalize(result) for result in detect(page) or []]
            media.extend(found)
            if found:
                logs.append(f'{name}: found {len(found)}')
        except Exception:
            logs.append(f'{name}: error\n{traceback.format_exc(limit=3)}')
        logs.extend(f'{name}: {line}' for line in output.getvalue().splitlines())
    return media, logs


def yt_dlp_command():
    """A standalone yt-dlp on PATH, else the package installed for this Python."""
    return [shutil.which('yt-dlp')] if shutil.which('yt-dlp') else [sys.executable, '-m', 'yt_dlp']


def run(arguments, timeout):
    """yt-dlp with these arguments, its output read as UTF-8; stdin is the message channel, so it must not inherit it."""
    return subprocess.run([*yt_dlp_command(), *arguments], stdin=subprocess.DEVNULL, capture_output=True,
                          encoding='utf-8', errors='replace', timeout=timeout)


_version = None
_age = 0  # days since that version came out; failures mention it when it is old
_version_lock = threading.Lock()


def yt_dlp_version(report):
    """yt-dlp's version, said once per host run."""
    global _version, _age
    with _version_lock:  # requests run at once: the first asks and says it, the others wait for it
        if _version is None:
            try:
                _version = run(['--version'], 30).stdout.strip()
            except (OSError, subprocess.SubprocessError):
                _version = ''
            released = re.match(r'(\d{4})\.(\d{1,2})\.(\d{1,2})', _version)
            _age = (date.today() - date(*map(int, released.groups()))).days if released else 0
            if _version:
                report(f'yt-dlp {_version}')
        return _version


def start_yt_dlp_download(url, referer='', report=print):
    """`yt-dlp <url>` into the Downloads folder: the full video with its sound, merged when ffmpeg is installed.

    A failure right at the start is the reply; how the download ends comes after it, as a last
    progress message. With `referer`, the URL is a media file asked for as its page asks for it.
    """
    if not url.startswith(('http://', 'https://')):
        return {'error': f'not an http(s) URL: {url!r}'}
    yt_dlp_version(report)
    folder = Path.home() / 'Downloads'
    as_page = ['--referer', referer] if referer.startswith(('http://', 'https://')) else []
    for attempt, retry in enumerate(RETRIES):
        # Printing the saved file's path tells when, and where, the download ended.
        options = [*YT_DLP_COMMON, '-P', str(folder), '--print', 'after_move:filepath', *as_page, *retry, '--', url]
        report(f"Run: yt-dlp {' '.join(options)}")
        errors = tempfile.TemporaryFile()
        process = subprocess.Popen([*yt_dlp_command(), *options], stdin=subprocess.DEVNULL,
                                   stdout=subprocess.PIPE, stderr=errors)
        try:
            failed = process.wait(timeout=YT_DLP_START_WAIT) != 0
        except subprocess.TimeoutExpired:
            failed = False
        if not failed:
            report(f'OK: download started, into {folder}')
            threading.Thread(target=finish_download, args=(process, errors, report), daemon=True).start()
            return {'started': True, 'folder': str(folder)}
        errors.seek(0)
        error = errors.read().decode('utf-8', 'replace').strip() or 'yt-dlp failed'
        errors.close()
        process.stdout.close()
        if not report_failure(report, error, attempt):
            break
    return {'error': error, 'rateLimited': bool(RATE_LIMITED.search(error))}


def finish_download(process, errors, report):
    """Waits for a download (so it leaves no zombie process) and says how it ended, in a last message."""
    saved = process.stdout.read().decode('utf-8', 'replace').strip().splitlines()
    process.wait()
    errors.seek(0)
    error = errors.read().decode('utf-8', 'replace').strip()
    errors.close()
    if process.returncode == 0:
        report(f"Done: saved {saved[-1] if saved else 'the download'}", final=True)
    else:
        report_hints(report, error)
        report(f'Failed: the download stopped: {last_line(error)}', final=True)


def run_yt_dlp(url, referer='', report=print):
    """The media behind a page (or behind a media address its page, `referer`, names), from yt-dlp's information on it."""
    if not url.startswith(('http://', 'https://')):
        return {'urls': [], 'error': f'not an http(s) URL: {url!r}'}
    yt_dlp_version(report)
    as_page = ['--referer', referer] if referer.startswith(('http://', 'https://')) else []
    try:
        info, error = yt_dlp_info(url, *as_page, report=report)
    except subprocess.TimeoutExpired:
        report(f'Failed: yt-dlp timed out after {YT_DLP_TIMEOUT}s')
        return {'urls': [], 'error': f'yt-dlp timed out after {YT_DLP_TIMEOUT}s'}
    found = media_urls(info, with_audio=bool(YOUTUBE.match(url))) if info else {'urls': []}
    if found['urls']:
        report(f"OK: {len(found['urls'])} URL(s), {'with sound' if found.get('withSound') else 'picture and sound apart'}")
        plan = download_plan(info)
        return {**found, **({'download': plan} if plan else {}), **({'title': info['title']} if isinstance(info.get('title'), str) else {})}
    if info:
        error = 'yt-dlp found no media addresses'
        report(f'Failed: {error}')
    return {'urls': [], 'error': error or 'yt-dlp found nothing', 'rateLimited': bool(RATE_LIMITED.search(error))}


def yt_dlp_info(url, *options, report=print):
    """What yt-dlp knows of a page (`yt-dlp -J`: every format, with what it holds), and what it wrote to stderr."""
    for attempt, retry in enumerate(RETRIES):
        command = ['-J', *YT_DLP_COMMON, *options, *retry, '--', url]
        report(f"Run: yt-dlp {' '.join(command)}")
        result = run(command, YT_DLP_TIMEOUT)
        error = result.stderr.strip()
        try:
            info = json.loads(result.stdout) if result.returncode == 0 else None
        except ValueError:
            info, error = None, f'yt-dlp answered with something other than JSON. {error}'
        if info is not None:
            report_hints(report, error)  # warnings: a missing JavaScript runtime still answers, with fewer formats
            # A playlist alone: its first video (yt-dlp was asked for no more).
            while info and info.get('_type') in ('playlist', 'multi_video'):
                info = next((entry for entry in info.get('entries') or [] if entry), None)
            return info, error
        if not report_failure(report, error, attempt):
            break
    return None, error


def media_urls(info, with_audio=False):
    """The addresses worth keeping from yt-dlp's information on a page.

    The best file with picture and sound (a plain file ahead of a stream playlist, then the
    largest), else the best picture and the best sound apart; `with_audio` adds the best
    sound alone as well. A codec yt-dlp does not know (None) may be there; 'none' is not.
    """
    formats = [f for f in info.get('formats') or [info]
               if str(f.get('url', '')).startswith(('http://', 'https://')) and f.get('protocol') not in ('mhtml', 'http_dash_segments')]
    has = lambda f, codec: f.get(codec) != 'none'
    rank = lambda f: (str(f.get('protocol', 'https')).startswith('http'), f.get('height') or 0, f.get('tbr') or f.get('abr') or 0)
    best = lambda candidates: max(candidates, key=rank)['url'] if candidates else None
    audio = best([f for f in formats if not has(f, 'vcodec') and has(f, 'acodec')])
    both = best([f for f in formats if has(f, 'vcodec') and has(f, 'acodec')])
    if both:
        return {'urls': [both, *([audio] if with_audio and audio else [])], 'withSound': True}
    picture = best([f for f in formats if has(f, 'vcodec') and not has(f, 'acodec')])
    return {'urls': [url for url in (picture, audio) if url]}


def download_plan(info):
    """What `yt-dlp <url>` would save, as yt-dlp chose it (`-J` names the formats a download takes).

    Its size in bytes (the formats' sizes together, exact or yt-dlp's estimate; left out when
    one is unknown), its picture ("1080p") and the kind of file ("mp4").
    """
    parts = info.get('requested_formats') or [info]
    sizes = [part.get('filesize') or part.get('filesize_approx') for part in parts]
    size = sum(sizes) if all(sizes) else info.get('filesize') or info.get('filesize_approx')
    height = info.get('height') or max((part.get('height') or 0 for part in parts), default=0)
    plan = {'size': int(size) if size else None, 'quality': f'{height}p' if height else None, 'ext': info.get('ext')}
    return {key: value for key, value in plan.items() if value}


def update_yt_dlp(report):
    """Updates yt-dlp the way it was installed: the program updates itself, the Python package through pip."""
    global _version
    standalone = shutil.which('yt-dlp')
    commands = ([[standalone, '-U']] if standalone else []) + [[sys.executable, '-m', 'pip', 'install', '--upgrade', 'yt-dlp']]
    error = ''
    for command in commands:
        report(f"Run: {' '.join(command)}")
        try:
            result = subprocess.run(command, stdin=subprocess.DEVNULL, capture_output=True, encoding='utf-8', errors='replace',
                                    timeout=YT_DLP_UPDATE_TIMEOUT)
        except (OSError, subprocess.SubprocessError) as failure:
            error = str(failure)
            continue
        output = f'{result.stdout}\n{result.stderr}'.strip()
        if result.returncode == 0:
            report(f'OK: {last_line(output)}')
            _version = None  # said again, as it is now
            return {'version': yt_dlp_version(report)}
        error = last_line(output)
        report(f'Failed: {error}')
    if 'externally-managed' in error or 'pip' in error:
        report('Hint: update yt-dlp the way you installed it (pipx upgrade yt-dlp, brew upgrade yt-dlp, winget upgrade yt-dlp, …)')
    return {'error': error or 'could not update yt-dlp'}


def answer_yt_dlp(message, report):
    """A yt-dlp request, answered on a thread of its own, a few at a time."""
    with YT_DLP_RUNS:
        try:
            if 'ytdlpUpdate' in message:
                reply = update_yt_dlp(report)
            else:
                download = 'ytdlpDownload' in message
                asked = message['ytdlpDownload' if download else 'ytdlp']
                url, referer = asked.get('url', ''), asked.get('referer') or ''
                reply = start_yt_dlp_download(url, referer, report) if download else run_yt_dlp(url, referer, report)
        except Exception as failure:  # an answer, whatever went wrong, so the extension does not wait for nothing
            reply = {'urls': [], 'error': f'{type(failure).__name__}: {failure}'}
            report(f'Failed: {reply["error"]}')
        send_message({'id': message.get('id'), **reply})


def main():
    while (message := read_message()) is not None:
        def report(text, request=message.get('id'), final=False):
            send_message({'id': request, 'progress': text, **({'final': True} if final else {})})
        if any(key in message for key in ('ytdlp', 'ytdlpDownload', 'ytdlpUpdate')):
            threading.Thread(target=answer_yt_dlp, args=(message, report), daemon=True).start()
            continue
        media, logs = run_detectors(Page(message.get('page', {})))
        send_message({'id': message.get('id'), 'media': media, 'logs': logs})


if __name__ == '__main__':
    main()
