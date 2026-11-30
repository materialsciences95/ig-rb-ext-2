// The size filter holds for videos too, with "videos" on (it was off then). Run like
// browser-smoke.mjs, after `npm run build:test`.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { activate } from './activate.mjs';
import { launchWithExtension } from '../packages/browser-guard/testing/extensionBrowser.mjs';

const context = await launchWithExtension('dist-test', { viewport: { width: 1280, height: 900 } });
// Two short videos, small and HD, recorded from a canvas.
const recorder = await context.newPage();
const record = (width, height) => recorder.evaluate(async ([width, height]) => {
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  const paint = canvas.getContext('2d');
  const media = new MediaRecorder(canvas.captureStream(10), { mimeType: 'video/webm' });
  const chunks = [];
  media.ondataavailable = event => chunks.push(event.data);
  const done = new Promise(resolve => { media.onstop = resolve; });
  media.start();
  for (let frame = 0; frame < 5; frame++) {
    paint.fillStyle = `hsl(${frame * 60} 60% 50%)`;
    paint.fillRect(0, 0, width, height);
    await new Promise(resolve => setTimeout(resolve, 60));
  }
  media.stop();
  await done;
  const bytes = new Uint8Array(await new Blob(chunks).arrayBuffer());
  return btoa(String.fromCharCode(...bytes));
}, [width, height]).then(base64 => Buffer.from(base64, 'base64'));
const videos = { '/small.webm': await record(320, 180), '/big.webm': await record(1920, 1080) };
await recorder.close();

const server = createServer((request, response) => {
  if (videos[request.url]) {
    response.setHeader('Content-Type', 'video/webm');
    return void response.end(videos[request.url]);
  }
  if (request.url.endsWith('.jpg')) {
    response.setHeader('Content-Type', 'image/svg+xml');
    return void response.end('<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1200"><rect width="1600" height="1200" fill="#888"/></svg>');
  }
  response.setHeader('Content-Type', 'text/html');
  response.end('<title>Videos</title><body><video src="/small.webm" width="320" height="180" muted></video><video src="/big.webm" width="480" height="270" muted></video><img src="/photo.jpg" width="400" height="300"></body>');
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
try {
  await activate(context);
  const page = await context.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByTitle('Open Gallery Collector').click();
  await page.getByRole('button', { name: 'scan', exact: true }).click();
  const listed = () => page.getByLabel('Open media').evaluateAll(links => links.map(link => link.href.split('/').pop()).sort());
  const until = async (expected, message) => {
    for (let tries = 0; tries < 50 && JSON.stringify(await listed()) !== JSON.stringify(expected); tries++) await page.waitForTimeout(100);
    assert.deepEqual(await listed(), expected, message);
  };
  await until(['big.webm', 'photo.jpg', 'small.webm'], 'all detected');
  await page.getByRole('button', { name: 'videos', exact: true }).click();
  await until(['big.webm', 'small.webm'], 'videos only');
  await page.getByTitle(/^Minimum size/).selectOption({ label: 'HD+' });
  await until(['big.webm'], 'videos only, HD+');
  console.log('PASS: the size filter holds for videos, with "videos" on.');
} finally {
  await context.close();
  server.close();
}
