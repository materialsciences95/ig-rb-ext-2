import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const load = async entry => {
  const result = await build({ entryPoints: [entry], bundle: true, write: false, platform: 'node', format: 'esm' });
  return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
};
const { buildPdf, jpegInfo } = await load('src/lib/pdf.ts');
const { zip, crc32 } = await load('src/lib/zip.ts');
const { postInfo, exportFileName, captionText, headerLines } = await load('src/lib/carouselExport.ts');

// A 2×1 baseline JPEG, RGB: the smallest real picture a PDF can hold.
const JPEG = Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/wAALCAABAAIBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==', 'base64');
const POST = 'https://www.instagram.com/p/CAR111/';

test('a JPEG\'s measures and components come from its frame header; anything else is none', () => {
  assert.deepEqual(jpegInfo(new Uint8Array(JPEG)), { width: 2, height: 1, components: 1 });
  assert.equal(jpegInfo(new Uint8Array([0x89, 0x50, 0x4e, 0x47])), null);
});

test('the PDF: a page per picture in order, every object where the cross-reference says, the details as UTF-16 text, the link', () => {
  const page = (width, height) => ({ width, height, images: [{ jpeg: new Uint8Array(JPEG), x: 0, y: 0, width, height }] });
  const pdf = buildPdf([{ ...page(810, 300), links: [{ url: POST, x: 0, y: 10, width: 200, height: 20 }] }, page(810, 1012.5), page(810, 405)],
    { title: '@someone · 18 November 2026', author: 'someone', subject: 'Slide one 👉 more', keywords: POST });
  const text = Buffer.from(pdf).toString('latin1');
  assert.ok(text.startsWith('%PDF-1.4\n') && text.endsWith('%%EOF\n'));
  assert.equal(text.match(/\/Type \/Page\b/g).length, 3);
  assert.match(text, /\/Count 3/);
  // The pages in the order given: their heights in the page tree's order.
  const kids = text.match(/\/Kids \[([^\]]*)\]/)[1].match(/\d+(?= 0 R)/g);
  const heightOf = id => text.match(new RegExp(`\\n${id} 0 obj\\n<< /Type /Page [^\\n]*?/MediaBox \\[0 0 810 ([\\d.]+)\\]`))[1];
  assert.deepEqual(kids.map(heightOf), ['300', '1012.5', '405']);
  // The cross-reference table: each object's offset is where that object starts.
  const xref = Number(text.match(/startxref\n(\d+)/)[1]);
  const entries = text.slice(xref).match(/(\d{10}) 00000 n /g).map(entry => Number(entry.slice(0, 10)));
  entries.forEach((offset, at) => assert.ok(text.startsWith(`${at + 1} 0 obj\n`, offset), `object ${at + 1} at ${offset}`));
  assert.match(text, new RegExp(`/Size ${entries.length + 1} `));
  // The picture as it was: its bytes, untouched; gray, as its frame says.
  assert.ok(Buffer.from(pdf).includes(JPEG));
  assert.match(text, /\/ColorSpace \/DeviceGray/);
  // Details as UTF-16BE (the emoji as its two halves), the link as an annotation.
  const utf16 = value => `<FEFF${Buffer.from(value, 'utf16le').swap16().toString('hex').toUpperCase()}>`.replace(/[A-F]/g, c => c.toLowerCase()).replace('<feff', '<FEFF');
  assert.ok(text.includes(`/Subject ${utf16('Slide one 👉 more')}`));
  assert.ok(text.includes(`/URI (${POST})`));
});

test('a page whose picture is no JPEG is refused, not written broken', () => {
  assert.throws(() => buildPdf([{ width: 1, height: 1, images: [{ jpeg: new Uint8Array([1, 2, 3]), x: 0, y: 0, width: 1, height: 1 }] }]));
});

test('the zip: its files in order under their names, each with its checksum, the directory where the end says', () => {
  const files = [{ name: '00-caption.txt', bytes: new TextEncoder().encode('@someone\n') }, { name: '01.jpg', bytes: new Uint8Array(JPEG) }];
  const bytes = Buffer.from(zip(files));
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
  const end = bytes.length - 22;
  assert.equal(bytes.readUInt32LE(end), 0x06054b50);
  assert.equal(bytes.readUInt16LE(end + 10), 2);
  let at = bytes.readUInt32LE(end + 16);
  const names = [];
  for (const file of files) {
    assert.equal(bytes.readUInt32LE(at), 0x02014b50);
    assert.equal(bytes.readUInt32LE(at + 16), crc32(file.bytes));
    const nameLength = bytes.readUInt16LE(at + 28);
    const local = bytes.readUInt32LE(at + 42);
    assert.equal(bytes.readUInt32LE(local), 0x04034b50);
    const data = local + 30 + bytes.readUInt16LE(local + 26);
    assert.ok(bytes.subarray(data, data + file.bytes.length).equals(Buffer.from(file.bytes)));
    names.push(bytes.subarray(at + 46, at + 46 + nameLength).toString());
    at += 46 + nameLength;
  }
  assert.deepEqual(names, ['00-caption.txt', '01.jpg']);
});

test('the post\'s details: the first account and date its media name, the longest caption (a feed\'s is cut short)', () => {
  const items = [
    { mediaUrl: 'a', postUrl: POST, username: null, caption: 'Ten tips… more' },
    { mediaUrl: 'b', postUrl: POST, username: 'someone', postedAt: '2026-11-18T18:19:45.000Z', caption: 'Ten tips for archiving\nSave every slide' },
    { mediaUrl: 'c', postUrl: POST, username: 'someone' },
  ];
  const info = postInfo(POST, items);
  assert.deepEqual(info, { postUrl: POST, username: 'someone', postedAt: '2026-11-18T18:19:45.000Z', caption: 'Ten tips for archiving\nSave every slide' });
  assert.equal(exportFileName(info), 'someone_CAR111_2026-11-18.pdf');
  assert.equal(exportFileName({ postUrl: 'https://www.instagram.com/reel/R1/' }), 'instagram_R1.pdf');
  const caption = captionText(info, 3);
  assert.match(caption, /^@someone\n.*\(2026-11-18T18:19:45.000Z\)\nhttps:\/\/www\.instagram\.com\/p\/CAR111\/\n3 slides\n\nTen tips for archiving\nSave every slide\n$/);
  // The header, first in the file: account, date, link, count, caption.
  const lines = headerLines(info, 3).map(line => line.text).filter(text => text.trim());
  assert.equal(lines[0], '@someone');
  assert.equal(lines[2], 'instagram.com/p/CAR111/');
  assert.equal(lines[3], '3 slides');
  assert.equal(lines.at(-1), 'Ten tips for archiving\nSave every slide');
});
