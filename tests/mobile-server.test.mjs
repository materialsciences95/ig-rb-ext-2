// mobile/server.py: the token and the pairing code that gives it, the local-network refusal,
// files fetched as a phone's browser would without cookies, yt-dlp's answers and downloads
// (a stand-in yt-dlp on PATH), the Captures folder, and HTTPS with the hub's certificate.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import https from 'node:https';
import { connect } from 'node:net';
import { chmod, mkdir, mkdtemp, readFile, readdir, stat, writeFile, copyFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';

const python = ['python3', 'python'].find(command => spawnSync(command, ['--version']).status === 0);
const skip = (!python || process.platform === 'win32') && 'needs python, and a shell script on PATH';
const LAUNCHES = `import os
from playwright.sync_api import sync_playwright
with sync_playwright() as p: p.chromium.launch(executable_path=os.environ.get('CHROME_EXECUTABLE') or None).close()`;
const skipArchive = skip || (spawnSync(python, ['-c', LAUNCHES]).status !== 0
  && 'needs Playwright for Python and a Chromium it launches (pip install playwright && playwright install chromium, or CHROME_EXECUTABLE)');
const skipTls = skip || (spawnSync('openssl', ['version']).status !== 0 && 'needs openssl, to make a certificate');
const TOKEN = 'test-token';
const today = new Date().toLocaleDateString('sv'); // the server's date: local, as YYYY-MM-DD

const STAND_IN = String.raw`#!/usr/bin/env python3
import json, os, sys
args = sys.argv[1:]
url = args[-1]
if args == ['--version']:
    print('2026.01.01'); sys.exit(0)
open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'runs'), 'a').write(url + '\n')  # every run on an address
if '-J' in args:
    if 'nothing' in url:
        print('ERROR: Unsupported URL: ' + url, file=sys.stderr); sys.exit(1)
    print(json.dumps({'title': 'A clip', 'thumbnail': 'https://cdn.test/thumb.jpg', 'ext': 'mp4', 'height': 720,
        'requested_formats': [{'filesize': 1000}, {'filesize': 24}],
        'formats': [{'url': 'https://cdn.test/both', 'vcodec': 'avc1', 'acodec': 'mp4a', 'height': 720},
                    {'url': 'https://cdn.test/audio', 'vcodec': 'none', 'acodec': 'mp4a', 'tbr': 128}]}))
    sys.exit(0)
folder = args[args.index('-P') + 1]
kind = 'm4a' if '-x' in args else 'mp4'
path = f'{folder}/A clip [abc].{kind}'
open(path, 'wb').write(b'media bytes ' + kind.encode())
print(path)
`;

// Proxies are the machine's: the fixture site is on this one.
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/_proxy$/i.test(key)));
const scratch = prefix => mkdtemp(join(tmpdir(), prefix));
const started = [];

/** The server on a free port: its address, what it printed so far, and its Captures folder. */
async function startServer(flags = [], extraEnv = {}) {
  const bin = await scratch('yt-dlp-stand-in-');
  await writeFile(join(bin, 'yt-dlp'), STAND_IN);
  await chmod(join(bin, 'yt-dlp'), 0o755);
  const captures = await scratch('captures-');
  const server = spawn(python, ['-u', 'mobile/server.py', '--port', '0', '--replay-port', '0', '--captures', captures, ...flags], {
    env: { ...env, PATH: `${bin}${delimiter}${env.PATH}`, CAPTURE_TOKEN: TOKEN, HUB_STATE: join(bin, 'no-hub'), ...extraEnv },
  });
  started.push(server);
  const run = { server, captures, output: '', runs: () => readFile(join(bin, 'runs'), 'utf8').catch(() => '') };
  server.stdout.on('data', chunk => { run.output += chunk; });
  run.code = () => [...run.output.matchAll(/Pairing code: (\S+)/g)].at(-1)[1];
  await new Promise((resolve, reject) => {
    server.stdout.on('data', () => { if (/Pairing code/.test(run.output)) resolve(); });
    server.on('exit', code => reject(new Error(`server exited ${code}: ${run.output}`)));
  });
  run.port = Number(/on port (\d+)/.exec(run.output)[1]);
  run.base = `http://127.0.0.1:${run.port}`;
  return run;
}

let site, siteUrl, guarded, open;
const seen = [];

before(async () => {
  if (skip) return;
  site = createServer((request, response) => {
    seen.push({ url: request.url, headers: request.headers });
    if (request.url === '/moved') return response.writeHead(302, { Location: '/file.txt', 'Set-Cookie': 'id=1' }).end();
    response.writeHead(200, { 'Content-Type': 'text/plain', 'Set-Cookie': 'id=1' }).end('hello');
  });
  await new Promise(resolve => site.listen(0, '127.0.0.1', resolve));
  siteUrl = `http://127.0.0.1:${site.address().port}`;
  guarded = await startServer(['--host', '127.0.0.1']);
  open = await startServer(['--host', '127.0.0.1', '--allow-local']);
});

after(() => {
  site?.close();
  started.forEach(server => server.kill());
});

const get = (base, path, headers = { 'X-Token': TOKEN }) => fetch(`${base}${path}`, { headers });
const post = (base, path, body = '', headers = { 'X-Token': TOKEN }) => fetch(`${base}${path}`, { method: 'POST', body, headers });
const address = url => encodeURIComponent(url);

test('every /api request needs the token; the app itself does not', { skip }, async () => {
  assert.equal((await get(guarded.base, '/api/hello', {})).status, 401);
  assert.equal((await get(guarded.base, '/api/hello', { 'X-Token': 'wrong' })).status, 401);
  assert.equal((await get(guarded.base, `/api/hello?token=${TOKEN}`, {})).status, 200);
  assert.equal((await post(guarded.base, '/api/save?url=https://example.com/', 'x', {})).status, 401);
  const hello = await (await get(guarded.base, '/api/hello')).json();
  assert.equal(hello.ytdlp, true);
  assert.match(hello.captures, /^captures-/, "the Captures folder's name");
  const app = await get(guarded.base, '/', {});
  assert.equal(app.status, 200);
  assert.match(await app.text(), /<title>Page Capture<\/title>/);
  assert.equal((await get(guarded.base, '/manifest.webmanifest', {})).status, 200);
  assert.match((await get(guarded.base, '/sw.js', {})).headers.get('content-type'), /javascript/);
});

test('a token file that is empty or damaged (a power cut) is replaced, never taken as "no token needed"', { skip }, async () => {
  const folder = await scratch('token-');
  for (const [name, damaged] of [['empty', ''], ['blank', ' \n'], ['zeroed', '\0'.repeat(24)], ['short', 'abc']]) {
    const file = join(folder, name);
    await writeFile(file, damaged);
    const run = await startServer(['--host', '127.0.0.1'], { CAPTURE_TOKEN: '', CAPTURE_TOKEN_FILE: file });
    assert.equal((await get(run.base, '/api/hello', {})).status, 401, `${name}: no token is refused`);
    assert.equal((await get(run.base, `/api/hello?token=${encodeURIComponent(damaged)}`, {})).status, 401, `${name}: the damaged one too`);
    assert.match(run.output, /empty or damaged/, `${name}: said in words`);
    const token = (await readFile(file, 'utf8')).trim();
    assert.match(token, /^[\w-]{24}$/, `${name}: a new token in its place`);
    if (process.platform !== 'win32') assert.equal((await stat(file)).mode & 0o777, 0o600, `${name}: readable by its owner only`);
    const paired = await post(run.base, '/api/pair', JSON.stringify({ code: run.code() }), {});
    assert.deepEqual(await paired.json(), { token }, `${name}: pairing gives the new one`);
    assert.equal((await get(run.base, '/api/hello', { 'X-Token': token })).status, 200);
    run.server.kill();
  }
  // A good file is kept as it is.
  const good = join(folder, 'good');
  await writeFile(good, 'kept-token-0123456789abc\n');
  const run = await startServer(['--host', '127.0.0.1'], { CAPTURE_TOKEN: '', CAPTURE_TOKEN_FILE: good });
  assert.equal((await get(run.base, '/api/hello', { 'X-Token': 'kept-token-0123456789abc' })).status, 200);
  assert.doesNotMatch(run.output, /damaged/);
});

test('the pairing code gives the token once; five wrong tries make a new code', { skip }, async () => {
  const pair = code => post(guarded.base, '/api/pair', JSON.stringify({ code }), {});
  const first = guarded.code();
  assert.match(first, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  assert.equal((await pair('AAAA-AAAA')).status, 403);
  const paired = await pair(first.toLowerCase().replace('-', ' '));
  assert.deepEqual(await paired.json(), { token: TOKEN });
  assert.equal((await pair(first)).status, 403, 'a code pairs one device');
  const second = guarded.code();
  assert.notEqual(second, first);
  for (let tries = 0; tries < 4; tries++) assert.equal((await pair('AAAA-AAAA')).status, 403);
  assert.equal((await pair(second)).status, 403, 'after five wrong tries the code is void');
  assert.notEqual(guarded.code(), second);
  // Another site's page can't post here in the phone's name.
  const foreign = await post(guarded.base, '/api/pair', JSON.stringify({ code: guarded.code() }), { Origin: 'https://evil.example' });
  assert.equal(foreign.status, 403);
  assert.match((await foreign.json()).error, /not from this app/);
});

test('an address that keeps guessing codes is refused for a while, the right code too', { skip }, async () => {
  const run = await startServer(['--host', '127.0.0.1']);
  const pair = code => post(run.base, '/api/pair', JSON.stringify({ code }), {});
  for (let tries = 0; tries < 10; tries++) assert.equal((await pair('AAAA-AAAA')).status, 403, `wrong try ${tries + 1}`);
  const right = await pair(run.code());
  assert.equal(right.status, 429);
  assert.match((await right.json()).error, /too many wrong codes from here/);
});

test('at most 8 connections at once from one address: more are closed as they come', { skip }, async () => {
  const run = await startServer(['--host', '127.0.0.1']);
  const open = () => new Promise(resolve => {
    const socket = connect(run.port, '127.0.0.1', () => resolve(socket));
    socket.on('error', () => {});
  });
  const closedSoon = socket => new Promise(resolve => {
    const timer = setTimeout(() => resolve(false), 1500);
    socket.on('close', () => { clearTimeout(timer); resolve(true); });
  });
  const held = await Promise.all(Array.from({ length: 8 }, open));
  const ninth = await open();
  assert.equal(await closedSoon(ninth), true, 'the ninth is closed at once');
  assert.equal(await closedSoon(held[0]), false, 'the eight are kept, idle');
  held.forEach(socket => socket.destroy());
  await new Promise(resolve => setTimeout(resolve, 200));
  assert.equal((await get(run.base, '/api/hello')).status, 200, 'their places are free again');
});

test('addresses on this machine or its network, and anything but http(s), are refused', { skip }, async () => {
  const before = seen.length;
  for (const url of [`${siteUrl}/file.txt`, 'http://localhost/', 'http://[::1]/', 'http://10.0.0.1/', 'http://192.168.1.1/', 'file:///etc/passwd']) {
    assert.equal((await get(guarded.base, `/api/fetch?url=${address(url)}`)).status, 403, url);
    assert.equal((await post(guarded.base, `/api/keep?url=${address(url)}`)).status, 403, `keep ${url}`);
  }
  assert.equal((await get(guarded.base, `/api/page?url=${address(`${siteUrl}/file.txt`)}`)).status, 403);
  assert.equal((await get(guarded.base, `/api/media?url=${address('file:///etc/passwd')}`)).status, 403);
  // yt-dlp fetches for itself: the address is checked, by what it resolves to, before it starts.
  for (const url of [`${siteUrl}/watch`, 'http://localhost/v.mp4', 'http://192.168.1.1/v.mp4', 'http://[::1]/v.mp4']) {
    assert.equal((await get(guarded.base, `/api/media?url=${address(url)}`)).status, 403, `media ${url}`);
    assert.equal((await get(guarded.base, `/api/ytdlp?url=${address(url)}&kind=video`)).status, 403, `ytdlp ${url}`);
    assert.equal((await post(guarded.base, `/api/ytdlp?url=${address(url)}&kind=video`)).status, 403, `keep ytdlp ${url}`);
  }
  assert.equal(await guarded.runs(), '', 'yt-dlp never ran');
  assert.equal(seen.length, before, 'nothing reached the local site');
  assert.deepEqual(await readdir(guarded.captures), [], 'and nothing was kept');
});

test('a file is fetched as a phone would, with no cookies, and the referer only when given', { skip }, async () => {
  seen.length = 0;
  const response = await get(open.base, `/api/fetch?url=${address(`${siteUrl}/moved`)}&ref=${address('https://example.com/post')}`);
  assert.equal(response.status, 200);
  assert.equal(await response.text(), 'hello');
  assert.equal(response.headers.get('x-final-url'), `${siteUrl}/file.txt`);
  assert.equal(seen.length, 2);
  for (const { headers } of seen) {
    assert.equal(headers.cookie, undefined, 'the redirect set a cookie; it is not sent back');
    assert.match(headers['user-agent'], /iPhone/);
  }
  assert.equal(seen[0].headers.referer, 'https://example.com/post');
  seen.length = 0;
  await get(open.base, `/api/fetch?url=${address(`${siteUrl}/file.txt`)}`);
  assert.equal(seen[0].headers.referer, undefined);
  const download = await get(open.base, `/api/fetch?url=${address(`${siteUrl}/file.txt`)}&download=1`);
  assert.match(download.headers.get('content-disposition'), /^attachment; filename="file.txt"/);
  assert.equal(await download.text(), 'hello');
});

test("a page's HTML comes with its address after redirects", { skip }, async () => {
  const page = await (await get(open.base, `/api/page?url=${address(`${siteUrl}/moved`)}`)).json();
  assert.deepEqual(page, { url: `${siteUrl}/file.txt`, html: 'hello', media: [] });
});

test("yt-dlp: the page's media, the download's size, and the file itself", { skip }, async () => {
  const info = await (await get(open.base, `/api/media?url=${address('https://videos.test/watch?v=abc')}`)).json();
  assert.equal(info.title, 'A clip');
  assert.equal(info.thumbnail, 'https://cdn.test/thumb.jpg');
  assert.deepEqual(info.urls, ['https://cdn.test/both', 'https://cdn.test/audio']);
  assert.equal(info.withSound, true);
  assert.deepEqual(info.download, { size: 1024, quality: '720p', ext: 'mp4' });
  const failed = await (await get(open.base, `/api/media?url=${address('https://videos.test/nothing')}`)).json();
  assert.match(failed.error, /Unsupported URL/);

  const video = await get(open.base, `/api/ytdlp?url=${address('https://videos.test/watch?v=abc')}&kind=video`);
  assert.equal(video.status, 200);
  assert.match(video.headers.get('content-disposition'), /filename="A clip \[abc\]\.mp4"/);
  assert.equal(await video.text(), 'media bytes mp4');
  const audio = await get(open.base, `/api/ytdlp?url=${address('https://videos.test/watch?v=abc')}&kind=audio`);
  assert.equal(await audio.text(), 'media bytes m4a');
  assert.deepEqual(await readdir(open.captures), [], 'a download to the phone leaves nothing in Captures');
});

test('Captures: pages, files and yt-dlp downloads kept under their site, never written over or outside', { skip }, async () => {
  const save = (url, title, body) => post(open.base, `/api/save?url=${address(url)}&title=${address(title)}`, body).then(reply => reply.json());
  assert.deepEqual(await save('https://www.example.com/post', 'A post: part 1/2', '<p>one</p>'), { saved: `example.com/A post part 1 2 (${today}).html` });
  assert.deepEqual(await save('https://example.com/post', 'A post: part 1/2', '<p>two</p>'), { saved: `example.com/A post part 1 2 (${today}) 2.html` });
  assert.equal(await readFile(join(open.captures, 'example.com', `A post part 1 2 (${today}).html`), 'utf8'), '<p>one</p>', 'the first is as it was');
  assert.deepEqual(await save('https://example.com/x', '../../../escaped', 'x'), { saved: `example.com/escaped (${today}).html` });
  assert.deepEqual(await save('https://example.com/x', '.hidden', 'x'), { saved: `example.com/hidden (${today}).html` });

  // A file is kept beside the page that shows it; a video, under its own site.
  const kept = await (await post(open.base, `/api/keep?url=${address(`${siteUrl}/moved`)}&ref=${address('https://blog.example/post')}`)).json();
  assert.deepEqual(kept, { saved: 'blog.example/file.txt' });
  assert.equal(await readFile(join(open.captures, 'blog.example', 'file.txt'), 'utf8'), 'hello');
  // A page's own files in a folder of its own beside it, named as a file is: never outside the site's folder.
  const inside = await (await post(open.base, `/api/keep?url=${address(`${siteUrl}/moved`)}&ref=${address('https://blog.example/post')}&folder=${address('../../A post: files')}`)).json();
  assert.deepEqual(inside, { saved: 'blog.example/A post files/file.txt' });
  const clip = await (await post(open.base, `/api/ytdlp?url=${address('https://videos.test/watch?v=abc')}&kind=video`)).json();
  assert.deepEqual(clip, { saved: 'videos.test/A clip [abc].mp4' });
  assert.deepEqual((await readdir(open.captures)).sort(), ['blog.example', 'example.com', 'videos.test']);
  assert.deepEqual((await readdir(join(open.captures, 'example.com'))).filter(name => name.startsWith('.')), [], 'no part files left');

  const none = await startServer(['--host', '127.0.0.1', '--captures', 'none']);
  assert.equal((await (await get(none.base, '/api/hello')).json()).captures, null);
  const refused = await post(none.base, `/api/save?url=${address('https://example.com/')}&title=x`, 'x');
  assert.equal(refused.status, 403);
});

// The hub's state folder, as cs-learning's SUITE.html describes it: an authority, and a certificate for `name`.
async function hubFolder(name, { listed = name, issuerKey = true } = {}) {
  const folder = await scratch('hub-state-');
  const openssl = (...args) => assert.equal(spawnSync('openssl', args, { cwd: folder }).status, 0, `openssl ${args.join(' ')}`);
  openssl('req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-keyout', 'issuer-key.pem', '-out', 'ca.pem', '-subj', '/CN=test authority', '-days', '2');
  openssl('req', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-keyout', 'key.pem', '-out', 'leaf.csr', '-subj', `/CN=${name}`);
  await writeFile(join(folder, 'san.cnf'), `subjectAltName=DNS:${name}\n`);
  openssl('x509', '-req', '-in', 'leaf.csr', '-CA', 'ca.pem', '-CAkey', 'issuer-key.pem', '-CAcreateserial', '-out', 'leaf.pem', '-days', '2', '-extfile', 'san.cnf');
  await writeFile(join(folder, 'cert.pem'), await readFile(join(folder, 'leaf.pem'), 'utf8') + await readFile(join(folder, 'ca.pem'), 'utf8'));
  await writeFile(join(folder, 'cert.names'), `${listed}\n`);
  if (!issuerKey) await copyFile(join(folder, 'issuer-key.pem'), join(folder, 'elsewhere.pem')).then(() => spawnSync('rm', [join(folder, 'issuer-key.pem')]));
  return folder;
}

const httpsGet = (port, ca, hostHeader) => new Promise((resolve, reject) => {
  https.get({ host: '127.0.0.1', port, path: '/api/hello', servername: 'learner-servr.local', ca, headers: { Host: hostHeader, 'X-Token': TOKEN } }, response => {
    response.resume();
    response.on('end', () => resolve(response.statusCode));
  }).on('error', reject);
});

test("beside the hub: HTTPS at this computer's name with the hub's certificate, and no other Host", { skip: skipTls }, async () => {
  const folder = await hubFolder('learner-servr.local');
  const run = await startServer(['--host', '127.0.0.1'], { HUB_STATE: folder });
  assert.match(run.output, new RegExp(`https://learner-servr\\.local:${run.port}/`));
  const ca = await readFile(join(folder, 'ca.pem'));
  assert.equal(await httpsGet(run.port, ca, `learner-servr.local:${run.port}`), 200, 'the certificate verifies for the name');
  assert.equal(await httpsGet(run.port, ca, `127.0.0.1:${run.port}`), 421, 'another Host is refused');
  await assert.rejects(fetch(`${run.base}/`), 'plain http is not answered');
});

test('a hub certificate that is for another name, or copied from the home computer, is said in words and not served', { skip: skipTls }, async () => {
  const wrong = await startServer([], { HUB_STATE: await hubFolder('other.example', { listed: 'learner-servr.local' }) });
  assert.match(wrong.output, /Not serving HTTPS: the certificate in .* is for other\.example, not learner-servr\.local/);
  assert.match(wrong.output, /http:\/\/127\.0\.0\.1:/, 'this computer only: nothing plain on the network');
  const copied = await startServer([], { HUB_STATE: await hubFolder('learner-servr.local', { issuerKey: false }) });
  assert.match(copied.output, /Not serving HTTPS: .*this computer needs a name of its own/);
  const own = await hubFolder('thinkpad.learner-servr.local', { issuerKey: false });
  const named = await startServer(['--host', '127.0.0.1'], { HUB_STATE: own });
  assert.match(named.output, new RegExp(`https://thinkpad\\.learner-servr\\.local:${named.port}/`), 'a computer with a name of its own serves at it');
});

test("the app's copies carry the extension's policy for a saved page, word for word", async () => {
  const app = await readFile(new URL('../mobile/index.html', import.meta.url), 'utf8');
  const guard = await readFile(new URL('../packages/browser-guard/src/inertCopy.ts', import.meta.url), 'utf8');
  const policy = source => /const SAVED_PAGE_POLICY = ("[^"]+")/.exec(source)?.[1];
  assert.ok(policy(guard));
  assert.equal(policy(app), policy(guard));
});

test('every part of a page: its tabs, "load more" and script-built parts recorded as a WACZ, nothing asked twice', { skip: skipArchive }, async () => {
  const PAGE = `<!doctype html><html><head><title>Tabs fixture</title><link rel="stylesheet" href="/style.css"></head><body>
<div id="built"></div>
<div role="tablist"><button role="tab" aria-selected="true" aria-controls="panel">First</button><button role="tab" aria-selected="false" aria-controls="panel-2">Second</button></div>
<div id="panel" role="tabpanel"><p>First panel</p></div>
<ul id="list"><li>one</li></ul><button id="more">Load more</button>
<a href="/elsewhere"><button>Read more</button></a>
<script>
fetch('/data.json').then(r => r.json()).then(d => { document.getElementById('built').textContent = d.text; });
const tabs = document.querySelectorAll('[role=tab]');
tabs[1].onclick = async () => {
  tabs[0].setAttribute('aria-selected', 'false'); tabs[1].setAttribute('aria-selected', 'true');
  document.getElementById('panel').remove(); // as a framework unmounts the panel not shown
  const panel = Object.assign(document.createElement('div'), { id: 'panel-2', innerHTML: await (await fetch('/tab-b.html')).text() });
  document.querySelector('[role=tablist]').after(panel);
};
document.getElementById('more').onclick = async () => {
  for (const text of await (await fetch('/more.json', { method: 'POST', body: 'page=2' })).json()) document.getElementById('list').append(Object.assign(document.createElement('li'), { textContent: text }));
  document.getElementById('more').remove();
};
new WebSocket(\`ws://127.0.0.1:\${location.port}/socket\`);
document.cookie = 'seen=1';
</script></body></html>`;
  const FILES = {
    '/page.html': ['text/html', PAGE], '/style.css': ['text/css', 'body { background: url(/bg.png) }'],
    '/data.json': ['application/json', '{"text":"Built by a script"}'], '/tab-b.html': ['text/html', '<p>Second panel, fetched on click</p>'],
    '/more.json': ['application/json', '["two","three"]'], '/bg.png': ['image/png', 'PNG'],
  };
  const asked = [];
  const fixture = createServer((request, response) => {
    asked.push({ method: request.method, url: request.url, headers: request.headers, upgrade: request.headers.upgrade });
    const file = FILES[request.url];
    if (!file) return response.writeHead(404).end();
    response.writeHead(200, { 'Content-Type': file[0], 'Set-Cookie': 'session=secret' }).end(file[1]);
  });
  fixture.on('upgrade', (request, socket) => { asked.push({ url: request.url, upgrade: 'websocket' }); socket.destroy(); });
  await new Promise(resolve => fixture.listen(0, '127.0.0.1', resolve));
  const pageUrl = `http://127.0.0.1:${fixture.address().port}/page.html`;
  try {
    // On this machine's network, refused before a browser starts.
    const refused = await get(guarded.base, `/api/page?archive=1&url=${address(pageUrl)}`);
    assert.equal(refused.status, 403);
    assert.equal(asked.length, 0);

    const reply = await get(open.base, `/api/page?archive=1&keep=1&url=${address(pageUrl)}`);
    assert.equal(reply.status, 200, await reply.clone().text());
    const { html, archive } = await reply.json();
    assert.match(html, /Built by a script/, 'what a script built');
    assert.match(html, /Second panel, fetched on click/, 'the tab opened');
    assert.match(html, /<div id="panel" [^>]*data-capture-kept="">\s*<p>First panel<\/p>/, 'the panel its script took out, given back');
    assert.match(html, /<li>three<\/li>/, '"Load more" pressed');
    assert.ok(archive.presses >= 2, `presses: ${archive.presses}`);
    const { wacz: archived, pdf, jpg } = archive.outputs;
    assert.equal(archived.saved, `127.0.0.1/Tabs fixture (${today}).wacz`);
    assert.equal(pdf.saved, `127.0.0.1/Tabs fixture (${today}).pdf`);
    assert.equal(jpg.saved, `127.0.0.1/Tabs fixture (${today}).jpg`);
    for (const output of [archived, pdf, jpg]) assert.equal((await stat(join(open.captures, output.saved))).size, output.size, `${output.saved}: its size said`);
    assert.ok(!asked.some(entry => entry.url === '/elsewhere'), 'a "more" inside a link leaves the page: not pressed, or not followed');
    assert.ok(!asked.some(entry => entry.upgrade), 'a WebSocket reaches nothing');
    for (const entry of asked) {
      assert.equal(entry.headers.cookie, undefined, `${entry.url} carried a cookie`);
      assert.match(entry.headers['user-agent'], /iPhone OS 18_0/);
    }

    // The WACZ, as Webrecorder's tools read it: its parts, and an index of every answer (a POST's too).
    const listed = spawnSync(python, ['-c', `import sys, zipfile, json, gzip
z = zipfile.ZipFile(sys.argv[1])
print(json.dumps({'names': z.namelist(), 'index': gzip.decompress(z.read('indexes/index.cdx.gz')).decode(), 'package': json.loads(z.read('datapackage.json')),
                  'warc': z.read('archive/data.warc.gz').__len__()}))`, join(open.captures, archived.saved)], { encoding: 'utf8' });
    const wacz = JSON.parse(listed.stdout);
    assert.deepEqual(wacz.names.sort(), ['archive/data.warc.gz', 'datapackage.json', 'indexes/index.cdx.gz', 'indexes/index.idx', 'pages/pages.jsonl']);
    assert.equal(wacz.package.wacz_version, '1.1.1');
    assert.equal(wacz.package.mainPageURL, pageUrl);
    for (const path of ['/page.html', '/style.css', '/data.json', '/tab-b.html', '/bg.png']) assert.match(wacz.index, new RegExp(`"url":"[^"]*${path.replace('.', '\\.')}"`), path);
    assert.match(wacz.index, /more\.json[^\n]*"method":"POST"/);
    assert.doesNotMatch(spawnSync(python, ['-c', 'import sys, zipfile, gzip; print(gzip.decompress(zipfile.ZipFile(sys.argv[1]).read("archive/data.warc.gz")).decode("latin-1"))',
      join(open.captures, archived.saved)], { encoding: 'utf8' }).stdout, /session=secret/, 'no cookie kept in the archive');

    // The copy's files come from the recording: the site is not asked again.
    const before = asked.length;
    const data = await get(open.base, `/api/fetch?archive=${archive.id}&url=${address(pageUrl.replace('page.html', 'data.json'))}`);
    assert.equal(await data.text(), '{"text":"Built by a script"}');
    const kept = await (await post(open.base, `/api/keep?archive=${archive.id}&url=${address(pageUrl.replace('page.html', 'bg.png'))}&ref=${address(pageUrl)}&folder=Tabs`)).json();
    assert.deepEqual(kept, { saved: '127.0.0.1/Tabs/bg.png' });
    assert.equal(asked.length, before);
    const download = await get(open.base, `/api/archive?id=${archive.id}`);
    assert.match(download.headers.get('content-disposition'), /Tabs fixture\.wacz/);
    assert.equal(Buffer.from(await download.arrayBuffer()).subarray(0, 2).toString(), 'PK');
    const printed = await get(open.base, `/api/archive?id=${archive.id}&as=pdf`);
    assert.equal(Buffer.from(await printed.arrayBuffer()).subarray(0, 4).toString(), '%PDF');
    const pictured = Buffer.from(await (await get(open.base, `/api/archive?id=${archive.id}&as=jpg`)).arrayBuffer());
    assert.deepEqual([...pictured.subarray(0, 3)], [0xff, 0xd8, 0xff], 'a JPEG');
    assert.equal((await get(open.base, `/api/archive?id=${archive.id}&as=html`)).status, 403);
    assert.equal((await get(open.base, '/api/archive?id=gone')).status, 403);
  } finally {
    fixture.close();
  }
});

test('replay: served on an origin of its own when ReplayWeb.page is installed at the checked version, by ticket only', { skip }, async () => {
  const POLICY = "default-src 'unsafe-eval' 'unsafe-inline' 'self' data: blob: mediastream: ws: wss: ; form-action 'self' ; object-src 'none'";
  const fake = async version => {
    const folder = await scratch('replaywebpage-');
    await writeFile(join(folder, 'package.json'), JSON.stringify({ name: 'replaywebpage', version }));
    await writeFile(join(folder, 'ui.js'), 'customElements.define("replay-web-page", class extends HTMLElement {});');
    await writeFile(join(folder, 'sw.js'), `let U="${POLICY}";self.addEventListener("fetch", () => {});`);
    return folder;
  };
  const other = await startServer(['--host', '127.0.0.1'], { PAGE_CAPTURE_REPLAY: await fake('2.6.0') });
  assert.equal((await (await get(other.base, '/api/hello')).json()).replay, 0, 'another version is not served');
  assert.match(other.output, /replaywebpage 2\.6\.0 is installed; this server checked 2\.5\.4/);
  assert.equal((await get(other.base, '/api/replay?path=x.wacz')).status, 403);

  const run = await startServer(['--host', '127.0.0.1'], { PAGE_CAPTURE_REPLAY: await fake('2.5.4') });
  const port = (await (await get(run.base, '/api/hello')).json()).replay;
  assert.ok(port > 0 && port !== run.port, `replay on a port of its own: ${port}`);
  await mkdir(join(run.captures, 'site'), { recursive: true });
  await writeFile(join(run.captures, 'site', 'page.wacz'), '0123456789');
  await writeFile(join(run.captures, 'site', 'page.html'), 'x');
  for (const path of ['../page.wacz', 'site/page.html', 'site/none.wacz', '/etc/passwd']) {
    assert.equal((await get(run.base, `/api/replay?path=${address(path)}`)).status, 403, path);
  }
  const { ticket } = await (await get(run.base, '/api/replay?path=site/page.wacz')).json();
  const replay = `http://127.0.0.1:${port}`;

  const player = await fetch(`${replay}/`);
  assert.match(await player.text(), /<script src="\/replay\/ui\.js">/);
  assert.match(player.headers.get('content-security-policy'), /default-src 'self'; script-src 'self';.*connect-src 'self'/);
  assert.match(await (await fetch(`${replay}/replay/`)).text(), /<replay-app-main>/);
  const worker = await (await fetch(`${replay}/replay/sw.js`)).text();
  assert.ok(!worker.includes('ws: wss:') && worker.includes("mediastream: ; form-action 'self'"), 'replayed pages may open no WebSocket');
  assert.equal(await (await fetch(`${replay}/wacz/${ticket}.wacz`)).text(), '0123456789');
  const part = await fetch(`${replay}/wacz/${ticket}.wacz`, { headers: { Range: 'bytes=2-5' } });
  assert.equal(part.status, 206);
  assert.equal(part.headers.get('content-range'), 'bytes 2-5/10');
  assert.equal(await part.text(), '2345');
  assert.equal((await fetch(`${replay}/wacz/${ticket}.wacz`, { method: 'HEAD' })).headers.get('content-length'), '10');
  assert.equal((await fetch(`${replay}/wacz/${ticket}.wacz`, { headers: { Range: 'bytes=20-' } })).status, 416);
  assert.equal((await fetch(`${replay}/wacz/not-a-ticket.wacz`)).status, 404);
  assert.equal((await fetch(`${replay}/api/hello`, { headers: { 'X-Token': TOKEN } })).status, 404, 'no /api on the replay origin');
  assert.equal((await fetch(`${replay}/index.html`)).status, 404, 'nor the app');
  assert.equal((await fetch(`${replay}/`, { method: 'POST', body: 'x' })).status, 405);
});

test("npm run build keeps an installed replay at the pinned version, and installs none where there is none", async () => {
  const folder = await scratch('replay-pin-');
  await writeFile(join(folder, 'package.json'), JSON.stringify({ private: true, dependencies: { replaywebpage: '2.5.4' } }));
  const sync = () => spawnSync(process.execPath, ['scripts/replay-sync.mjs'], { env: { ...env, REPLAY_FOLDER: folder }, encoding: 'utf8' });
  assert.match(sync().stdout, /not installed \(npm run replay:install\), nothing to update/);
  await mkdir(join(folder, 'node_modules', 'replaywebpage'), { recursive: true });
  await writeFile(join(folder, 'node_modules', 'replaywebpage', 'package.json'), JSON.stringify({ version: '2.5.4' }));
  assert.match(sync().stdout, /ReplayWeb\.page 2\.5\.4, as pinned/);
  const pin = JSON.parse(await readFile('mobile/replay/package.json', 'utf8')).dependencies.replaywebpage;
  assert.match(pin, /^\d+\.\d+\.\d+$/, 'pinned exactly: the version mobile/replay.py checks');
  assert.match(JSON.parse(await readFile('package.json', 'utf8')).scripts.build, /node scripts\/replay-sync\.mjs/);
});

test("npm run capture starts the server with the Python it finds, passes its arguments, and stops it with itself", { skip }, async () => {
  const run = args => spawnSync(process.execPath, ['scripts/capture.mjs', ...args], { env, encoding: 'utf8' });
  assert.match(run(['--help']).stdout, /--replay-port/, 'arguments go to mobile/server.py');
  const none = spawnSync(process.execPath, ['scripts/capture.mjs'], { env: { ...env, PYTHON: 'no-such-python' }, encoding: 'utf8' });
  assert.equal(none.status, 1);
  assert.match(none.stderr, /no Python 3\.9 or later found/);
  assert.match(JSON.parse(await readFile('package.json', 'utf8')).scripts.capture, /node scripts\/capture\.mjs/);

  const bin = await scratch('capture-cmd-');
  const capture = spawn(process.execPath, ['scripts/capture.mjs', '--host', '127.0.0.1', '--port', '0', '--replay-port', '0', '--captures', 'none', '--no-tls'],
    { env: { ...env, CAPTURE_TOKEN: TOKEN, HUB_STATE: join(bin, 'no-hub') } });
  started.push(capture);
  let output = '';
  capture.stdout.on('data', chunk => { output += chunk; });
  await new Promise((resolve, reject) => {
    capture.stdout.on('data', () => { if (/Pairing code/.test(output)) resolve(); });
    capture.on('exit', code => reject(new Error(`exited ${code}: ${output}`)));
  });
  const port = Number(/on port (\d+)/.exec(output)[1]);
  assert.equal((await fetch(`http://127.0.0.1:${port}/`)).status, 200);
  const exited = new Promise(resolve => capture.on('exit', resolve));
  capture.kill('SIGTERM');
  await exited;
  const refused = await new Promise(resolve => {
    const socket = connect(port, '127.0.0.1');
    socket.on('connect', () => { socket.destroy(); resolve(false); });
    socket.on('error', () => resolve(true));
  });
  assert.ok(refused, 'the server stopped with npm run capture');
});
