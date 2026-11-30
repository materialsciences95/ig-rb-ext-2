// A page naming a picture on the local network (a router's) can't have the extension's
// window load it: the browser keeps public pages from reaching the local network, and
// the window, which it doesn't, loads such an address only for an item found on a local
// page. Run like browser-smoke.mjs, after `npm run build:test`.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { activate } from './activate.mjs';
import { launchWithExtension } from '../packages/browser-guard/testing/extensionBrowser.mjs';
import { mapHosts, startLoggingServer } from '../packages/browser-guard/testing/loggingServer.mjs';
const localHostBundle = await build({ entryPoints: ['src/lib/localHost.ts'], bundle: true, write: false, platform: 'node', format: 'esm' });
const { LOCAL_URL_PATTERNS } = await import(`data:text/javascript;base64,${Buffer.from(localHostBundle.outputFiles[0].text).toString('base64')}`);

// Every other .jpg is a picture.
const site = await startLoggingServer({
  '/': () => ({ body: `<title>Public</title><body><img src="/photo.jpg" width="300" height="200"><img src="/redirect.jpg" width="300" height="200"><img src="http://router:${site.port}/router.jpg" width="300" height="200"></body>` }),
  '/redirect.jpg': () => ({ status: 302, headers: { Location: `http://router:${site.port}/redirected.jpg` } }),
});
const { port, requests } = site;
// public.test stands for a site on the internet; "router", a bare name, for a device on the local network.
const context = await launchWithExtension('dist-test', { viewport: { width: 1280, height: 800 }, args: [mapHosts({ 'public.test': '127.0.0.1', router: '127.0.0.1' })] });
try {
  const page = await context.newPage();
  await page.goto(`http://public.test:${port}/`);
  const worker = await activate(context, 'public.test', { home: 'window' });
  const regexSupport = await worker.evaluate(patterns => Promise.all(patterns.map(regex => chrome.declarativeNetRequest.isRegexSupported({ regex }))), LOCAL_URL_PATTERNS);
  assert.ok(regexSupport.every(result => result.isSupported), `the local-network rules are supported: ${JSON.stringify(regexSupport)}`);
  const sessionRules = await worker.evaluate(() => chrome.declarativeNetRequest.getSessionRules());
  assert.equal(sessionRules.length, LOCAL_URL_PATTERNS.length + 1, 'the anonymous-media and local-network rules are installed');
  let win;
  for (let tries = 0; tries < 100 && !win; tries++) {
    win = context.pages().find(tab => tab.url().endsWith('/panel.html'));
    await page.waitForTimeout(100);
  }
  await page.bringToFront();
  await win.getByText(/Connecting/).waitFor({ state: 'detached' });
  await win.getByRole('button', { name: 'scan', exact: true }).click();
  await win.getByLabel('Open media').nth(1).waitFor();
  await win.waitForFunction(() => [...document.getElementById('panel-window-root').shadowRoot.querySelectorAll('[aria-label="Open media"] img')]
    .some(img => img.naturalWidth > 0));
  await win.waitForTimeout(500);

  const fromWindow = requests.filter(request => request.path.endsWith('.jpg') && !request.referer);
  assert.ok(fromWindow.some(request => request.path === '/photo.jpg'), 'the public picture shows in the window');
  assert.deepEqual(fromWindow.filter(request => request.host === 'router'), [], 'the window asked the local network for nothing');
  console.log('PASS: the extension\'s window loads no local-network media a public page named.');
} finally {
  await context.close();
  site.close();
}
