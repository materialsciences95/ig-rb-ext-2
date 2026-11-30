// An Instagram carousel exported as one file in two clicks (export ▾, then a format): the post's
// details first, then its slides in order. Each slide is a JPEG of its own color and size, so the
// files show which slide went where. Run like browser-smoke.mjs, after `npm run build:test`.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { activate } from './activate.mjs';
import { launchWithExtension } from '../packages/browser-guard/testing/extensionBrowser.mjs';

const CODE = 'CAR777';
const photo = n => `https://scontent.cdninstagram.com/v/t51.82787-15/7770_${n}_n.jpg?stp=dst-jpg_e35&_nc_ht=scontent.cdninstagram.com`;
const SLIDES = [photo(1), photo(2), photo(3)];
const name = user => `<span><a href="/${user}/" role="link"><div><span dir="auto">${user}</span></div></a></span>`;
// Shaped as Instagram's home feed (see browser-instagram-feed-details.mjs): byline, slides, likes, caption.
const PAGE = `<meta charset="utf-8"><title>Instagram</title><body style="margin:0"><main><article>
  <div><div>${name('infographics')}</div><div><span>•</span><a href="/p/${CODE}/" role="link"><span><time datetime="2026-11-10T10:00:00.000Z" title="Nov 10, 2026">8d</time></span></a></div></div>
  <div role="presentation"><ul style="display:flex;list-style:none;margin:0;padding:0">${SLIDES.map(url =>
    `<li><img alt="" src="${url.replace(/&/g, '&amp;')}" width="300" height="300"></li>`).join('')}</ul></div>
  <section><span>Liked by <a href="/liker_x/" role="link">liker_x</a> and <a href="/p/${CODE}/liked_by/">1,234 others</a></span></section>
  <div><div>${name('infographics')}</div><span dir="auto"><span dir="auto">Five charts on sleep 📊</span></span></div>
</article></main></body>`;

const context = await launchWithExtension('dist-test', { viewport: { width: 1280, height: 1000 }, acceptDownloads: true });
try {
  // Three real JPEGs, as Instagram serves them: red 1080×1350, green 1080×1080, blue 1080×566.
  const maker = await context.newPage();
  const sizes = [[1080, 1350, '#c00'], [1080, 1080, '#0a0'], [1080, 566, '#00c']];
  const jpegs = await maker.evaluate(sizes => sizes.map(([width, height, color]) => {
    const canvas = Object.assign(document.createElement('canvas'), { width, height });
    const context = canvas.getContext('2d');
    context.fillStyle = color;
    context.fillRect(0, 0, width, height);
    return canvas.toDataURL('image/jpeg', 0.9).split(',')[1];
  }), sizes);
  await maker.close();
  const bytes = jpegs.map(base64 => Buffer.from(base64, 'base64'));
  await context.route(/^https:\/\/(www\.instagram\.com|scontent\.cdninstagram\.com)\//, route => {
    const url = route.request().url();
    if (url.startsWith('https://www.instagram.com/')) return route.fulfill({ contentType: 'text/html', body: PAGE });
    const at = SLIDES.indexOf(url);
    return at < 0 ? route.fulfill({ status: 404, body: '' }) : route.fulfill({ contentType: 'image/jpeg', body: bytes[at] });
  });

  const worker = await activate(context, 'www.instagram.com');
  // The worker's own requests don't pass the browser's routing: its fetch answers the slides here,
  // noting how each was asked for (no cookies, no referrer: the site learns nothing of the extension).
  await worker.evaluate(([slides, base64s]) => {
    const real = self.fetch;
    self.asked = [];
    self.fetch = async (url, init = {}) => {
      const at = slides.indexOf(String(url));
      if (at < 0) return real(url, init);
      self.asked.push({ url: String(url), credentials: init.credentials, referrerPolicy: init.referrerPolicy });
      return new Response(Uint8Array.from(atob(base64s[at]), char => char.charCodeAt(0)), { headers: { 'content-type': 'image/jpeg' } });
    };
  }, [SLIDES, jpegs]);
  const page = await context.newPage();
  await page.goto('https://www.instagram.com/');
  await page.getByTitle('Start IG Capture').click();
  await page.getByText('3 from one @infographics post').waitFor({ timeout: 8000 });

  /** Export ▾, then a format: the file downloaded. */
  const exportAs = async label => {
    await page.getByRole('button', { name: 'export ▾' }).click();
    const [download] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), page.getByRole('button', { name: label, exact: true }).click()]);
    return { name: download.suggestedFilename(), file: await readFile(await download.path()) };
  };

  // PDF: the details' page first, then the three slides in order, each its own JPEG untouched, each page its slide's size.
  const pdf = await exportAs('PDF');
  assert.equal(pdf.name, `infographics_${CODE}_2026-11-10.pdf`, 'named whose post, which, and when');
  const text = pdf.file.toString('latin1');
  assert.ok(text.startsWith('%PDF-'));
  assert.match(text, /\/Count 4\b/);
  const at = bytes.map(slide => pdf.file.indexOf(slide));
  assert.ok(at.every(offset => offset > 0), 'every slide\'s own JPEG is in the PDF, as it was');
  assert.ok(at[0] < at[1] && at[1] < at[2], 'the slides in order');
  const boxes = [...text.matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)].map(([, width, height]) => [Number(width), Number(height)]);
  assert.deepEqual(boxes.slice(1), [[810, 1012.5], [810, 810], [810, 424.5]], 'a page per slide, its own size');
  assert.equal(boxes[0][0], 810, 'the details\' page as wide as the slides');
  assert.ok(text.includes(`/URI (https://www.instagram.com/p/${CODE}/)`), 'the post\'s link on the first page');
  const utf16 = value => Buffer.from(value, 'utf16le').swap16().toString('hex');
  assert.ok(text.includes(`/Author <FEFF${utf16('infographics')}>`) && text.includes(`/Subject <FEFF${utf16('Five charts on sleep 📊')}>`),
    'the account and caption in the PDF\'s properties, as text');

  const asked = await worker.evaluate(() => self.asked);
  assert.deepEqual(asked.map(request => request.url), SLIDES, 'each slide fetched once, in order');
  assert.ok(asked.every(request => request.credentials === 'omit' && request.referrerPolicy === 'no-referrer'), 'without cookies or a referrer');

  // Long image: one JPEG, the details on top, then every slide at 1080 wide.
  const image = await exportAs('long image');
  assert.match(image.name, /\.jpg$/);
  const tall = await page.evaluate(async base64 => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/jpeg;base64,${base64}`)).blob());
    return [bitmap.width, bitmap.height];
  }, image.file.toString('base64'));
  assert.equal(tall[0], 1080);
  assert.ok(tall[1] > 1350 + 1080 + 566, `the header above the three slides (${tall[1]} tall)`);

  // Zip: the details first, then the original files, numbered in order.
  const zip = await exportAs('zip');
  assert.match(zip.name, /\.zip$/);
  const names = [];
  for (let offset = zip.file.readUInt32LE(zip.file.length - 6); zip.file.readUInt32LE(offset) === 0x02014b50;) {
    const length = zip.file.readUInt16LE(offset + 28);
    names.push(zip.file.subarray(offset + 46, offset + 46 + length).toString());
    offset += 46 + length;
  }
  assert.deepEqual(names, ['00-caption.txt', '01.jpg', '02.jpg', '03.jpg']);
  assert.ok(bytes.every((slide, index) => zip.file.indexOf(slide) > zip.file.indexOf(names[index + 1])), 'each file holds its slide');
  const caption = zip.file.toString('utf8');
  assert.match(caption, new RegExp(`@infographics\\n.*\\(2026-11-10T10:00:00.000Z\\)\\nhttps://www\\.instagram\\.com/p/${CODE}/\\n3 slides`), 'caption.txt: whose, when, where, how many');
  assert.ok(caption.includes('Five charts on sleep 📊'), 'and the caption');
  console.log('PASS: a carousel exports in two clicks as a PDF (details page, then each slide untouched, in order), a long image, or a zip (00-caption.txt first, the files numbered in order).');
} finally {
  await context.close();
}
