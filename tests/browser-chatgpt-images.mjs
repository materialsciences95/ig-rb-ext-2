// ChatGPT: its pictures (images.openai.com, addresses with no file extension) are detected, and the
// one its image viewer shows at full size is linked to the page the link under it names (without
// ChatGPT's utm_source) and titled by its alt. A made-up chatgpt.com, its viewer built as ChatGPT's
// (a dialog in a portal, the picture ten levels from the link, the link's favicon inside it).
// Its diagrams (an SVG written into the <img>'s address, in a box with a caption) are detected as rasters, titled by
// the caption, downloaded as a file; Save chat (.md) and Save styled chat keep the diagram and the picture.
// Run like browser-smoke.mjs, after `npm run build:test`.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { activate } from './activate.mjs';
import { launchWithExtension } from '../packages/browser-guard/testing/extensionBrowser.mjs';

const THUMB = 'https://images.openai.com/static-rsc-4/AbCdThumb?purpose=inline';
const FULL = 'https://images.openai.com/static-rsc-4/AbCdFull?purpose=fullsize';
const FAVICON = 'https://t0.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&url=https%3A%2F%2Fshop.example&size=32';
const PAGE_URL = 'https://shop.example/products/laptop-16';
const TITLE = 'Laptop 16 (2021), 16GB RAM – Shop';
// Its script and handler would set `top.svgRan`: shown only as an <img>, and kept as a raster, it never runs.
const SVG = '<svg viewBox="0 0 340 295" width="100%" xmlns="http://www.w3.org/2000/svg" onload="top.svgRan = 1" fill="currentColor">'
  + '<script>top.svgRan = 2</script><rect x="77" y="5" width="186" height="58" rx="7" fill="#718cae"/><text x="170" y="23">M1 Pro logo</text></svg>';
const CAPTION = 'Conceptual architecture. For public distribution at scale, move the relay to a VPS.';
const DIAGRAM = `<div data-d-component="box" data-d-direction="col" style="width: 680px"><img alt="" data-d-component="svg" decoding="async"
  src="data:image/svg+xml;charset=utf-8,${encodeURIComponent(SVG)}" style="aspect-ratio: auto 340 / 295; width: 100%;">
  <span data-d-component="caption">${CAPTION}</span></div>`;
const nest = (levels, inner) => '<div>'.repeat(levels) + inner + '</div>'.repeat(levels);
const PAGE = `<title>ChatGPT</title><body style="margin:0">
  <main><div data-message-author-role="user"><div class="whitespace-pre-wrap">draw it</div></div>
    <div data-message-author-role="assistant"><div class="markdown"><p>Here:</p><img src="${THUMB}" alt="${TITLE}" style="width:200px;height:150px">${DIAGRAM}</div></div></main>
  <div class="contents"><div style="position:fixed;inset:0"><div role="dialog" aria-label="Image preview" aria-modal="true" style="position:fixed;inset:0">
    ${nest(9, `<img referrerpolicy="no-referrer" alt="${TITLE}" src="${FULL}" style="width:800px;height:600px">`)}
    <div><a rel="noopener noreferrer" target="_blank" href="${PAGE_URL}?utm_source=chatgpt.com"><span><img alt="" referrerpolicy="no-referrer" src="${FAVICON.replace(/&/g, '&amp;')}" width="16" height="16"></span><span>shop.example · ${TITLE}</span></a></div>
  </div></div></div></body>`;
const svg = ([width, height]) => `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="${width}" height="${height}" fill="#6778cd"/></svg>`;

const context = await launchWithExtension('dist-test', { viewport: { width: 1280, height: 900 } });
await context.route(/^https:\/\/([\w-]+\.)*(chatgpt\.com|openai\.com|gstatic\.com|example)\//, route => {
  const url = route.request().url();
  if (url.startsWith('https://chatgpt.com/')) return route.fulfill({ contentType: 'text/html; charset=utf-8', body: PAGE });
  return route.fulfill({ contentType: 'image/svg+xml', body: svg(url === FULL ? [1600, 1200] : url === THUMB ? [400, 300] : [32, 32]) });
});
try {
  const worker = await activate(context, 'chatgpt.com');
  const detected = () => worker.evaluate(() => new Promise(done => {
    const request = indexedDB.open('media-library', 1);
    request.onsuccess = () => {
      const read = request.result.transaction('library').objectStore('library').get('detected');
      read.onsuccess = () => { request.result.close(); done(Object.fromEntries((read.result ?? []).map(item => [item.mediaUrl, item]))); };
    };
  }));
  const page = await context.newPage();
  await page.goto('https://chatgpt.com/c/test');
  await page.getByTitle('Open Gallery Collector').click();
  await page.getByRole('button', { name: 'scan', exact: true }).click();
  let found = {};
  for (let tries = 0; tries < 50 && !(found[FULL] && found[THUMB]); tries++) {
    await new Promise(done => setTimeout(done, 100));
    found = await detected();
  }
  assert.ok(found[THUMB], 'a picture in the chat is detected');
  assert.ok(found[FULL], 'the viewer\'s full-size picture is detected');
  assert.deepEqual([found[FULL].linkUrl, found[FULL].title], [PAGE_URL, TITLE], 'linked to its page without utm_source, titled by its alt');

  // The diagram: its raster (never its SVG), titled by its caption, linked to nothing, shown though its text says "logo".
  const diagrams = Object.values(found).filter(item => item.mediaUrl.startsWith('data:'));
  assert.equal(diagrams.length, 1, 'the diagram is detected once');
  const [diagram] = diagrams;
  assert.match(diagram.mediaUrl, /^data:image\/webp;base64,[A-Za-z0-9+/]+=*$/);
  assert.deepEqual([diagram.title, diagram.linkUrl], [CAPTION, undefined]);
  assert.ok(!Object.keys(found).some(url => url.includes('svg+xml')), 'no SVG address kept');
  // Drawn at twice its viewBox (340 × 295), on white (its text is currentColor, black in an <img>), whatever its layout.
  assert.deepEqual(await page.evaluate(async url => {
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = Object.assign(document.createElement('canvas'), { width: img.naturalWidth, height: img.naturalHeight });
    const context = canvas.getContext('2d');
    context.drawImage(img, 0, 0);
    return [img.naturalWidth, img.naturalHeight, [...context.getImageData(1, canvas.height - 2, 1, 1).data]];
  }, diagram.mediaUrl), [680, 590, [255, 255, 255, 255]]);
  assert.ok(diagram.mediaUrl.length < 200 * 1024, `${diagram.mediaUrl.length} bytes`);
  const card = page.locator('#gallery-collector-root .card').filter({ has: page.locator(`img[src="${diagram.mediaUrl}"]`) });
  await card.waitFor({ timeout: 10000 });
  // Opened, it is a file of the panel's (a browser opens no data: address a page links to).
  const tab = context.waitForEvent('page');
  await card.getByRole('link', { name: 'Open media' }).click();
  const shown = await tab;
  await shown.waitForURL(/^blob:https:\/\/chatgpt\.com\//);
  assert.equal(await shown.evaluate(() => document.contentType), 'image/webp');
  await shown.close();
  // Downloaded from the panel as a file of its own: the worker, which downloads web addresses only, never sees it.
  const file = page.waitForEvent('download');
  await card.hover();
  await card.getByRole('button', { name: 'Download to disk', exact: true }).click();
  const download = await file;
  assert.match(download.suggestedFilename(), /^Conceptual architecture.*-\d{4}-\d{2}-\d{2}\.webp$/);
  assert.equal((await readFile(await download.path())).subarray(8, 12).toString(), 'WEBP');

  // Save chat (.md): the diagram as its raster with its caption; the picture as its address.
  const root = page.locator('#gallery-collector-root');
  const save = async name => {
    const event = page.waitForEvent('download');
    await root.getByRole('button', { name: 'html', exact: true }).click();
    await root.getByRole('button', { name, exact: true }).click();
    return readFile(await (await event).path(), 'utf8');
  };
  const markdown = await save('Save chat (.md)');
  assert.match(markdown, new RegExp(`!\\[\\]\\[picture-1\\] ${CAPTION.split('.')[0]}`));
  assert.match(markdown, /\n\[picture-1\]: data:image\/webp;base64,[A-Za-z0-9+/=]+\n$/);
  assert.ok(markdown.includes(`(${THUMB})`) && !markdown.includes('svg+xml'), 'the picture by its address; no SVG');
  // Save styled chat: the diagram shown as the page shows it (an <img>, inert under the file's policy), the picture embedded.
  const styled = await save('Save styled chat (.html)');
  assert.ok(styled.includes('data:image/svg+xml') && styled.includes(CAPTION) && !/<script/i.test(styled), 'the diagram as the page shows it, no script');
  assert.ok(!styled.includes(THUMB) && (styled.match(/<img /g) ?? []).length === 2, 'the picture embedded, beside the diagram');
  const view = await context.newPage();
  await view.setContent(styled);
  await view.waitForTimeout(300);
  assert.deepEqual(await view.evaluate(() => [window.svgRan, [...document.images].every(img => img.complete && img.naturalWidth > 0 || img.getBoundingClientRect().width > 0)]),
    [undefined, true], 'nothing in the diagram ran; every picture shows');
  await view.close();
  assert.equal(await page.evaluate(() => window.svgRan), undefined, 'nothing in the diagram ran on the page');
  console.log('PASS: ChatGPT\'s pictures and diagrams detected (the viewer\'s linked and titled, a diagram as its raster, titled by its caption, downloaded); chat saves keep both.');
} finally {
  await context.close();
}
