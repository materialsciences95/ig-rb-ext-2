// The guard log: what the extension's worker fetched for a page and kept from the sites
// (no cookies, no Referer, as the server saw it), what it refused (a local-network
// address a public page named), and made-up input the page fired; each line opens on its
// details and on the code that decided it. Run like browser-smoke.mjs, after `npm run build:test`.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { activate } from './activate.mjs';
import { launchWithExtension } from '../packages/browser-guard/testing/extensionBrowser.mjs';
import { mapHosts } from '../packages/browser-guard/testing/loggingServer.mjs';

const cdnRequests = [];
const routerRequests = [];
const server = createServer((request, response) => {
  const host = request.headers.host.split(':')[0];
  if (host === 'router') routerRequests.push({ path: request.url, accept: request.headers.accept ?? '' });
  if (host === 'cdn.test') cdnRequests.push({ path: request.url, accept: request.headers.accept ?? '', cookie: request.headers.cookie ?? '', referer: request.headers.referer ?? '' });
  if (request.url.endsWith('.jpg')) {
    response.setHeader('Content-Type', 'image/svg+xml');
    return void response.end('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="#888"/></svg>');
  }
  if (request.url.endsWith('.css')) {
    response.setHeader('Content-Type', 'text/css');
    return void response.end('body { color: #333 }');
  }
  response.setHeader('Content-Type', 'text/html');
  response.end(`<title>Public</title><link rel="stylesheet" href="http://cdn.test:${port}/style.css">
    <body><img src="http://cdn.test:${port}/photo.jpg" width="300" height="200"><img src="http://router:${port}/admin.jpg" width="300" height="200"></body>`);
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const port = server.address().port;
// public.test and cdn.test stand for sites on the internet; "router", a bare name, for a device on the local network.
const context = await launchWithExtension('dist-test', { viewport: { width: 1400, height: 900 },
  args: [mapHosts({ 'public.test': '127.0.0.1', 'cdn.test': '127.0.0.1', router: '127.0.0.1' })] });
try {
  await activate(context, 'public.test');
  await context.addCookies([{ name: 'tracker', value: 'id-123', url: `http://cdn.test:${port}` }]);
  const page = await context.newPage();
  await page.goto(`http://public.test:${port}/`);
  await page.waitForLoadState('load');
  await page.getByTitle('Open Gallery Collector').click();
  const downloaded = page.waitForEvent('download', { timeout: 60000 });
  await page.getByRole('button', { name: 'html', exact: true }).click();
  await page.getByRole('button', { name: 'Save page (.html)', exact: true }).click();
  await downloaded;
  // The page makes up the save shortcut, twice: one line in the log for both.
  await page.evaluate(() => {
    for (let count = 0; count < 2; count++) dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ', ctrlKey: true }));
  });

  // The worker's fetches accept anything; an <img> or a stylesheet asks for its own types.
  const fromWorker = cdnRequests.filter(request => request.accept === '*/*');
  assert.ok(fromWorker.length >= 2, `the worker fetched the page's files from cdn.test: ${JSON.stringify(cdnRequests)}`);
  assert.ok(fromWorker.every(request => !request.cookie && !request.referer), `without cookies or Referer: ${JSON.stringify(fromWorker)}`);

  await page.getByRole('button', { name: /^logs \d+$/ }).click();
  await page.getByRole('button', { name: /^⛨ guard \d+$/ }).click();
  const line = text => page.getByText(text).first();
  await line(/^Fetched \d+ file\(s\) for this page, without cookies, Referer or redirects$/).waitFor({ timeout: 10000 });
  await line(/^Refused to fetch 1 address\(es\) the page named: on the local network, from a public page$/).waitFor();
  await line('The page made up Ctrl+Space: ignored, nothing saved').waitFor();
  assert.equal(await page.getByText(/^The page made up Ctrl\+Space/).count(), 1, 'a made-up event repeated is one line');
  // The page's own <img> may ask the router (it asks for image types); the worker never did, the whole run.
  assert.deepEqual(routerRequests.filter(request => request.accept === '*/*'), [], 'the worker fetched nothing from the router');

  // The fetch's line opens on its details, and on the code that decided them.
  const fetchedLine = page.locator('div').filter({ has: line(/^Fetched \d+ file/) }).filter({ has: page.getByRole('button', { name: /details/ }) }).last();
  await fetchedLine.getByRole('button', { name: /details/ }).click();
  await fetchedLine.getByText('none (referrerPolicy: no-referrer)').waitFor();
  assert.match(await fetchedLine.innerText(), /cdn\.test \(\d+\)/);
  await fetchedLine.getByRole('button', { name: /^code: fetchForPage/ }).click();
  const code = await page.getByLabel('fetchForPage in packages/browser-guard/src/extensionRequests.ts').innerText();
  assert.match(code, /export function fetchForPage\(url: string/);
  assert.match(code, /credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer'/);
  assert.match(code, /\n}$/);
  console.log('PASS: the guard log shows the worker\'s fetches (no cookies or Referer, as the server saw), the local address it refused and the page\'s made-up shortcut, each with its details and code.');
} finally {
  await context.close();
  server.close();
}
