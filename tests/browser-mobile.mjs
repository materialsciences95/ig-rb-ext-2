// Browser check of the mobile app (mobile/index.html, served by mobile/server.py), on a
// phone-sized screen: paired with the code the server prints, a page captured through
// the server into one file that shows everything without the network (no scripts, its
// stylesheets, imports, fonts and the largest of its images embedded), its media listed,
// the capture and a file of it kept in the server's Captures folder, every request to
// the site made by the server, never by the phone, and, with the server stopped, the
// app still opening with what was captured. Then the capture as the cs-learning hub
// shows it (its /raw/ policy, a frame the reader reaches into, the reader's typeface):
// its pictures, its video kept beside it playing, its tabs and "show more" opening.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';

// Playwright as the other browser tests take it (PLAYWRIGHT_MODULE names another install).
const { chromium, devices } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');

const python = ['python3', 'python'].find(command => spawnSync(command, ['--version']).status === 0);
if (!python) {
  console.log('browser-mobile: skipped (needs python)');
  process.exit(0);
}

const TOKEN = 'mobile-test-token';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const page = `<!DOCTYPE html><html><head><title>Fixture gallery</title>
<link rel="stylesheet" href="/style.css">
<link rel="preload" href="/never.js" as="script">
<meta property="og:image" content="/og.png">
<script type="application/ld+json">{"@type":"VideoObject","contentUrl":"/ld-clip.mp4","thumbnailUrl":"/ld-thumb.png"}</script>
<style>@import "/more.css"; .box { background: url(/box.png); }</style>
<script>document.title = 'scripts ran'</script>
</head><body>
<h1 onclick="steal()">Fixture gallery</h1>
<img id="sized" src="/small.png" srcset="/small.png 200w, /large.png 1200w" width="200" height="150">
<img id="lazy" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" data-src="/lazy.png" width="200" height="150">
<img id="pixel" src="/pixel.png" width="1" height="1">
<video id="clip" src="/clip.webm" poster="/poster.png" autoplay></video>
<div class="box">box</div>
<button class="more" aria-expanded="false" aria-controls="more">Show <b>more</b></button>
<div id="more" hidden><p id="rest">The rest of the story.</p></div>
<div role="tablist"><button role="tab" aria-selected="true" aria-controls="tab-a">First tab</button><button role="tab" aria-selected="false" aria-controls="tab-b">Second tab</button></div>
<div id="tab-a" role="tabpanel"><p id="panel-a">Panel A</p></div><div id="tab-b" role="tabpanel" hidden><p id="panel-b">Panel B</p></div>
<iframe src="/frame.html"></iframe>
<a href="javascript:alert(1)">bad link</a> <a href="/next">next</a>
</body></html>`;
const files = {
  '/page.html': ['text/html', page],
  '/style.css': ['text/css', '@font-face { font-family: F; src: url(/font.woff2); } body { background: url(/body.png); font-family: F; }'],
  '/more.css': ['text/css', 'h1 { background-image: url("/imported.png"); }'],
  '/font.woff2': ['font/woff2', Buffer.from('wOF2fake')],
};

// A real video (a second of a canvas, recorded by the browser), so that playing it proves something.
const browser = await chromium.launch({ executablePath: process.env.CHROME_EXECUTABLE });
{
  const maker = await browser.newPage();
  await maker.goto('about:blank');
  const recorded = await maker.evaluate(() => new Promise(resolve => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 64, height: 48 });
    const paint = canvas.getContext('2d');
    const recorder = new MediaRecorder(canvas.captureStream(10), { mimeType: 'video/webm' });
    const chunks = [];
    recorder.ondataavailable = event => chunks.push(event.data);
    recorder.onstop = async () => resolve([...new Uint8Array(await new Blob(chunks).arrayBuffer())]);
    let frame = 0;
    const timer = setInterval(() => { paint.fillStyle = frame++ % 2 ? '#c33' : '#36c'; paint.fillRect(0, 0, 64, 48); }, 50);
    recorder.start();
    setTimeout(() => { clearInterval(timer); recorder.stop(); }, 1000);
  }));
  files['/clip.webm'] = ['video/webm', Buffer.from(recorded)];
  await maker.close();
}

const requests = [];
const site = createServer((request, response) => {
  requests.push({ url: request.url, agent: request.headers['user-agent'] });
  const file = files[request.url];
  if (file) return response.writeHead(200, { 'Content-Type': file[0] }).end(file[1]);
  if (request.url.endsWith('.png')) return response.writeHead(200, { 'Content-Type': 'image/png' }).end(PNG);
  response.writeHead(404).end();
});
await new Promise(resolve => site.listen(0, '127.0.0.1', resolve));
const siteUrl = `http://127.0.0.1:${site.address().port}`;

const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/_proxy$/i.test(key)));
const captures = await mkdtemp(join(tmpdir(), 'captures-'));
const server = spawn(python, ['-u', 'mobile/server.py', '--host', '127.0.0.1', '--port', '0', '--replay-port', '0', '--allow-local', '--captures', captures],
  { env: { ...env, CAPTURE_TOKEN: TOKEN, HUB_STATE: join(captures, 'no-hub') } });
const [appUrl, pairingCode] = await new Promise((resolve, reject) => {
  let output = '';
  server.stdout.on('data', chunk => {
    output += chunk;
    const code = /Pairing code: (\S+)/.exec(output);
    if (code) resolve([`http://localhost:${/on port (\d+)/.exec(output)[1]}/`, code[1]]); // localhost: a secure address, as the hub's https name is
  });
  server.on('exit', code => reject(new Error(`server exited ${code}`)));
});

try {
  const context = await browser.newContext({ ...devices['iPhone 13'] });
  const tab = await context.newPage();
  const errors = [];
  tab.on('pageerror', error => errors.push(error.message));

  // A first visit asks for the pairing code the server printed; a wrong one is said, the right one pairs.
  await tab.goto(appUrl);
  await tab.getByLabel('Pairing code').fill('AAAA-AAAA');
  await tab.getByRole('button', { name: 'Pair and connect' }).click();
  await tab.getByText(/^Not paired: wrong code/).waitFor();
  await tab.getByLabel('Pairing code').fill(pairingCode.toLowerCase());
  await tab.getByRole('button', { name: 'Pair and connect' }).click();
  await tab.getByRole('button', { name: 'Connection settings' }).filter({ hasText: 'Server' }).waitFor();
  assert.equal(await tab.locator('.sheet').count(), 0, 'paired: the sheet is gone');

  // Nothing wider than the phone.
  const overflow = await tab.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.ok(overflow <= 0, `the page scrolls sideways by ${overflow}px`);

  await tab.getByLabel('Page address').fill(`${siteUrl}/page.html`);
  await tab.getByRole('button', { name: 'Capture', exact: true }).first().click();
  await tab.getByText(/^Captured: \d+ files embedded, kept in captures-/).waitFor({ timeout: 20000 });

  // The same file on the phone and in the server's Captures folder, under its site; there, its video is kept beside it.
  const saved = await tab.evaluate(async () => (await library.all())[0].blob.text());
  const today = new Date().toLocaleDateString('sv');
  const pageName = `Fixture gallery (${today}).html`;
  const kept = await readFile(join(captures, '127.0.0.1', pageName), 'utf8');
  assert.equal(kept, saved.replace(/src="http:\/\/127\.0\.0\.1:\d+\/clip\.webm"/, 'src="Fixture%20gallery%20files/clip.webm"'));
  assert.deepEqual(await readFile(join(captures, '127.0.0.1', 'Fixture gallery files', 'clip.webm')), files['/clip.webm'][1]);
  assert.doesNotMatch(saved, /<script/i, 'no scripts');
  assert.doesNotMatch(saved, /scripts ran/, 'the title is the page’s own');
  assert.doesNotMatch(saved, /onclick|javascript:|never\.js/, 'no handlers, script links or preloads');
  assert.match(saved, /http-equiv="Content-Security-Policy" content="default-src 'none'/);
  assert.match(saved, /<img id="sized" [^>]*src="data:image\/png;base64,/, 'the largest size, embedded');
  assert.match(saved, /<img id="lazy" [^>]*src="data:image\/png;base64,/, 'the lazy image, embedded');
  assert.match(saved, /url\("data:font\/woff2;base64,/, 'the stylesheet’s font');
  assert.match(saved, /h1 \{ background-image: url\("data:image\/png/, 'the @import, inlined');
  assert.match(saved, /<video [^>]*src="http:\/\/127\.0\.0\.1:\d+\/clip\.webm"/, 'the video linked, not embedded');
  assert.match(saved, /<details data-capture=""><summary class="more">Show <b>more<\/b><\/summary><div id="more" data-capture-panel=""><p id="rest">/, '"show more" made a <details>, closed');
  assert.match(saved, /<details data-capture="" open=""><summary>First tab<\/summary><div id="tab-a" role="tabpanel" data-capture-panel="">.*<details data-capture=""><summary>Second tab<\/summary><div id="tab-b" role="tabpanel" data-capture-panel="">/s, 'each tab a <details>, the chosen one open');
  assert.match(saved, /poster="data:image\/png/);
  assert.doesNotMatch(saved, /autoplay/);
  assert.match(saved, /Embedded page: http:\/\/127\.0\.0\.1:\d+\/frame\.html/, 'a frame becomes a link');
  assert.match(saved, /<a href="http:\/\/127\.0\.0\.1:\d+\/next" target="_blank" rel="noopener noreferrer">/);
  const asked = requests.map(request => request.url);
  assert.ok(asked.includes('/large.png') && !asked.includes('/small.png'), `only the largest size is fetched: ${asked}`);
  assert.ok(!asked.includes('/never.js') && !asked.includes('/frame.html'), 'nothing removed is fetched');
  for (const { url, agent } of requests) assert.match(agent, /iPhone OS 18_0/, `${url} was asked by the server, not the phone`);

  // The media: the page's pictures (not its pixel), its video, its og:image and structured data's video.
  const tiles = await tab.locator('.tile').evaluateAll(nodes => nodes.map(node => node.title.replace(/^http:\/\/[^/]+/, '')));
  assert.deepEqual(new Set(tiles), new Set(['/clip.webm', '/ld-clip.mp4', '/large.png', '/lazy.png', '/og.png']));
  await tab.locator('.tile[title$="/large.png"] img').evaluate(img => img.decode());
  await tab.locator('.tile[title$="/clip.webm"]').click();
  await tab.getByRole('link', { name: 'Download', exact: true }).waitFor();
  assert.match(await tab.getByRole('link', { name: 'Download', exact: true }).getAttribute('href'), /\/api\/fetch\?url=.*clip\.webm.*download=1/);
  await tab.locator('.sheet-back').click({ position: { x: 10, y: 10 } });
  await tab.locator('.tile[title$="/large.png"]').click();
  await tab.getByRole('button', { name: 'Keep in Captures' }).click();
  await tab.getByText(/^Kept in captures-[^/]+\/127\.0\.0\.1\/large\.png$/).waitFor();
  assert.deepEqual(await readFile(join(captures, '127.0.0.1', 'large.png')), PNG);
  await tab.locator('.sheet-back').click({ position: { x: 10, y: 10 } });

  // The copy, shown in a frame that runs nothing: its pictures show, from the file alone.
  const before = requests.length;
  await tab.getByRole('button', { name: 'View' }).click();
  const frame = tab.frameLocator('.viewer iframe');
  await frame.locator('#sized').waitFor();
  assert.equal(await frame.locator('#sized').evaluate(img => img.complete && img.naturalWidth), 1);
  assert.equal(requests.length, before, 'showing the copy asks the site for nothing');
  await tab.getByRole('button', { name: 'Close' }).click();

  // In the app's viewer, which runs no script either, "show more" and the tabs open and close.
  await tab.getByRole('button', { name: 'View' }).click();
  await frame.locator('#tab-a').waitFor();
  assert.equal(await frame.locator('#rest').isVisible(), false);
  await frame.locator('summary', { hasText: 'Show more' }).click();
  assert.equal(await frame.locator('#rest').isVisible(), true);
  assert.deepEqual([await frame.locator('#panel-a').isVisible(), await frame.locator('#panel-b').isVisible()], [true, false]);
  await frame.locator('summary', { hasText: 'Second tab' }).click();
  assert.equal(await frame.locator('#panel-b').isVisible(), true);
  await tab.getByRole('button', { name: 'Close' }).click();

  await inTheHub(join(captures, '127.0.0.1'), pageName);

  // Kept on the phone across a reload.
  await tab.reload();
  await tab.getByRole('tab', { name: 'Saved' }).click();
  await tab.getByText('Fixture gallery').waitFor();
  assert.match(await tab.locator('#library').innerText(), /127\.0\.0\.1 · .* · 5 media/);

  // A share sheet shortcut opens the app with ?url=… and it captures straight away.
  await tab.goto(`${appUrl}?url=${encodeURIComponent(`${siteUrl}/page.html`)}`);
  await tab.getByText(/^Captured: /).waitFor({ timeout: 20000 });
  assert.equal(await tab.evaluate(async () => (await library.all()).length), 2);

  assert.equal((await readdir(join(captures, '127.0.0.1'))).filter(name => name.endsWith('.html')).length, 2, 'the second capture is beside the first, not over it');

  // "Every part" (Playwright for Python on the server): the page recorded as it ran in the server's browser, kept as a
  // .wacz beside its copy in Captures, and the copy's files taken from that recording, not asked of the site again.
  if (await tab.locator('#opt-archive').isEnabled()) {
    const before = requests.length;
    await tab.locator('#opt-archive').check();
    await tab.getByLabel('Page address').fill(`${siteUrl}/page.html`);
    await tab.getByRole('button', { name: 'Capture', exact: true }).first().click();
    await tab.getByText(/^Captured: /).waitFor({ timeout: 90000 });
    const outputs = tab.locator('.output');
    await outputs.first().waitFor();
    const said = (await outputs.allInnerTexts()).map(text => text.replace(/\s+/g, " "));
    for (const [label, kind] of [['Archive \\(\\.wacz\\)', 'wacz'], ['PDF', 'pdf'], ['Full-page picture', 'jpg']]) {
      assert.ok(said.some(text => new RegExp(`^${label} · \\d+ KB kept in captures-[^/]+/127\\.0\\.0\\.1/scripts ran \\(\\d{4}-\\d\\d-\\d\\d\\)\\.${kind}`).test(text)), `${kind}, its size and where it is kept: ${said}`);
    }
    const kept = await readdir(join(captures, '127.0.0.1'));
    for (const kind of ['wacz', 'pdf', 'jpg']) assert.ok(kept.some(name => name.endsWith(`.${kind}`)), kind);

    // Replay (ReplayWeb.page installed beside the server): the page with its own scripts, from the archive, on its own
    // origin, with the site gone and nothing asked of any other address.
    const replayLink = tab.getByRole('link', { name: 'Replay, with its scripts' });
    if (await replayLink.count()) {
      await tab.waitForFunction(() => document.querySelector('a.btn.primary[href*="ticket="]'));
      const replayAt = new URL(await replayLink.getAttribute('href'));
      assert.notEqual(replayAt.port, new URL(appUrl).port, 'replay on an origin of its own');
      site.close();
      const [player] = await Promise.all([context.waitForEvent('page'), replayLink.click()]);
      const outside = [];
      player.on('request', request => { if (!request.url().startsWith(replayAt.origin) && !/^(data|blob):/.test(request.url())) outside.push(request.url()); });
      const replayed = await new Promise((resolve, reject) => {
        const until = Date.now() + 30000;
        const look = setInterval(() => {
          const frame = player.frames().find(candidate => /mp_\//.test(candidate.url()));
          if (frame) { clearInterval(look); resolve(frame); } else if (Date.now() > until) { clearInterval(look); reject(new Error('no replayed page')); }
        }, 250);
      });
      await replayed.locator('#pixel').waitFor({ timeout: 20000 });
      await replayed.waitForFunction(() => document.querySelector('#pixel').complete && document.querySelector('#pixel').naturalWidth === 1,
        null, { timeout: 15000 }); // a picture of it, answered from the archive
      assert.equal(await replayed.evaluate(() => document.title), 'scripts ran', 'its own script ran in the replay');
      assert.deepEqual(outside, [], 'nothing asked of any other address');
      await player.close();
      site.listen(new URL(siteUrl).port, '127.0.0.1');
    } else console.log('browser-mobile: replay not checked (ReplayWeb.page not installed: npm run replay:install)');
    assert.equal(requests.slice(before).filter(request => request.url === '/style.css').length, 1, 'the stylesheet asked once, by the recording browser');
    await tab.locator('#opt-archive').uncheck();
  } else console.log('browser-mobile: "Every part" not checked (no Playwright for Python on the server)');

  // The server stopped: the app still opens (its service worker kept it) and shows what was captured.
  await tab.evaluate(() => navigator.serviceWorker.ready);
  await tab.reload(); // the worker's own fetch of the page, kept
  await tab.getByRole('button', { name: 'Connection settings' }).filter({ hasText: 'Server' }).waitFor();
  server.kill();
  await new Promise(resolve => server.on('exit', resolve));
  await tab.reload();
  await tab.getByRole('button', { name: 'Connection settings' }).filter({ hasText: 'Not connected' }).waitFor();
  await tab.getByRole('tab', { name: 'Saved' }).click();
  await tab.getByRole('button', { name: 'Open' }).first().click();
  await tab.getByRole('button', { name: 'View' }).click();
  assert.equal(await tab.frameLocator('.viewer iframe').locator('#sized').evaluate(img => img.complete && img.naturalWidth), 1);

  assert.deepEqual(errors, []);
  console.log('browser-mobile: ok');
} finally {
  await browser.close();
  server.kill();
  site.close();
}

/**
 * The capture as the cs-learning hub shows it: served under /raw/ with the hub's policy for a page (CSP_RAW in
 * cs-learning's server-cpp/src/hub.cpp, copied here word for word), in a frame the reader reaches into
 * (sandbox allow-same-origin), dressed in the reader's own typeface as "pages in theme" does (dressBook in its
 * hub/app.js: a <style> appended to the page, its font from the hub). Nothing the policies refuse; the pictures
 * show; the video kept beside the page plays; "show more" and the tabs open.
 */
async function inTheHub(folder, pageName) {
  const CSP_RAW = "sandbox allow-same-origin allow-scripts; default-src 'none'; img-src 'self' data: blob:; media-src 'self' data: blob:; "
    + "style-src 'self' 'unsafe-inline'; font-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'self'";
  const TYPES = { '.html': 'text/html; charset=utf-8', '.webm': 'video/webm', '.woff2': 'font/woff2' };
  const asked = [];
  const hub = createServer(async (request, response) => {
    const path = decodeURIComponent(new URL(request.url, 'http://hub').pathname);
    asked.push(path);
    if (path === '/') return response.writeHead(200, { 'Content-Type': 'text/html' }).end(`<!doctype html><iframe sandbox="allow-same-origin" style="width:400px;height:900px" src="/raw/${encodeURIComponent(pageName)}"></iframe>`);
    if (path === '/vendor/fonts/reader.woff2') return response.writeHead(200, { 'Content-Type': 'font/woff2' }).end(files['/font.woff2'][1]);
    if (!path.startsWith('/raw/') || path.includes('..')) return response.writeHead(404).end();
    try {
      const body = await readFile(join(folder, path.slice(5)));
      response.writeHead(200, { 'Content-Type': TYPES[extname(path)] ?? 'application/octet-stream', 'Content-Security-Policy': CSP_RAW }).end(body);
    } catch { response.writeHead(404).end(); }
  });
  await new Promise(resolve => hub.listen(0, '127.0.0.1', resolve));
  const reader = await browser.newPage();
  try {
    const refused = [];
    reader.on('console', message => { if (/Content Security Policy/i.test(message.text())) refused.push(message.text()); });
    await reader.goto(`http://127.0.0.1:${hub.address().port}/`);
    const frame = reader.frames().find(f => f.url().includes('/raw/'));
    await frame.locator('#sized').waitFor();
    // The page runs no script of its own (the frame's sandbox): what is done in it is done from the reader, as the hub's is.
    const inPage = (work, arg) => reader.evaluate(([source, arg]) => {
      const page = document.querySelector('iframe').contentDocument;
      return new Function('page', 'arg', `return (${source})(page, arg)`)(page, arg);
    }, [String(work), arg]);
    // The reader reaches the page (to highlight and take notes) and dresses it.
    await inPage(page => {
      const dress = page.createElement('style');
      dress.textContent = '@font-face { font-family: Reader; src: url(/vendor/fonts/reader.woff2); } body { font-family: Reader, serif !important; }';
      page.head.append(dress);
      return page.fonts.load('16px Reader').catch(() => null).then(() => null);
    });
    assert.ok(asked.includes('/vendor/fonts/reader.woff2'), 'the reader’s typeface reaches the page');
    assert.equal(await inPage(page => page.querySelector('#sized').complete && page.querySelector('#sized').naturalWidth), 1, 'its pictures show');
    const played = await inPage(page => new Promise(resolve => {
      const video = page.querySelector('video');
      const done = () => resolve(video.videoWidth);
      if (video.readyState >= 2) return done();
      video.addEventListener('loadeddata', done);
      video.addEventListener('error', () => resolve(`error ${video.error?.code}`));
      video.load();
      setTimeout(() => resolve(`readyState ${video.readyState}`), 10000);
    }));
    assert.equal(played, 64, 'the video kept beside the page plays');
    assert.ok(asked.includes('/raw/Fixture gallery files/clip.webm'));
    await frame.locator('summary', { hasText: 'Show more' }).click();
    assert.equal(await frame.locator('#rest').isVisible(), true, '"show more" opens');
    await frame.locator('summary', { hasText: 'Second tab' }).click();
    assert.equal(await frame.locator('#panel-b').isVisible(), true, 'the second tab opens');
    assert.deepEqual(refused, [], 'nothing refused by either policy');
  } finally {
    await reader.close();
    hub.close();
  }
}
