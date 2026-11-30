// Google Images' addresses: what a result's /imgres link names, the id Google adds to shops' links,
// and which hosts and pictures are Google's own (src/lib/googleImages.ts). The page itself is tested
// in browser-google-images.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

globalThis.location = new URL('https://www.google.com/search?q=macbook&udm=2');
const load = async entry => {
  const result = await build({ entryPoints: [entry], bundle: true, write: false, platform: 'node', format: 'esm' });
  return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
};
const { imgresLink, resultPage, isGoogleHost, isGoogleOwn } = await load('src/lib/googleImages.ts');

test('a result\'s /imgres link names its full size, that size, and its page without srsltid', () => {
  // As Google set it on a hovered result (from a pasted results page).
  const href = '/imgres?q=hi-res%20macbook&imgurl=https%3A%2F%2Fmacshack.co.za%2Fcdn%2Fshop%2Ffiles%2F8BEFB8EA_1_201_a.heic%3Fv%3D1788248894%26width%3D1400'
    + '&imgrefurl=https%3A%2F%2Fmacshack.co.za%2Fproducts%2Fmacbook-pro-16%3Fsrsltid%3DAYCX9vIt0PGRtizjENCG&docid=UZkupsVP_lxFLM&tbnid=0HILN7wldzERUM&w=1400&h=1400&hcb=2';
  assert.deepEqual(imgresLink(href), {
    full: { url: 'https://macshack.co.za/cdn/shop/files/8BEFB8EA_1_201_a.heic?v=1788248894&width=1400', width: 1400, height: 1400 },
    page: 'https://macshack.co.za/products/macbook-pro-16',
  });
  assert.equal(imgresLink('/imgres?imgurl=https%3A%2F%2Fa.example%2Fb.jpg').page, null, 'no page named: none');
  assert.equal(imgresLink('/imgres?imgurl=javascript%3Aalert(1)&imgrefurl=https%3A%2F%2Fa.example%2F'), null, 'only a web address is a picture');
  assert.equal(imgresLink('https://example.com/imgres?imgurl=https%3A%2F%2Fa.example%2Fb.jpg'), null, 'only Google\'s /imgres');
  assert.equal(imgresLink('/search?q=imgres'), null);
});

test('Google\'s id on links to shops is left off, the rest of the address kept', () => {
  assert.equal(resultPage('https://www.walmart.com/ip/Laptop/150246?conditionGroupCode=3&srsltid=AYCX9v'), 'https://www.walmart.com/ip/Laptop/150246?conditionGroupCode=3');
  assert.equal(resultPage('https://techable.com/products/m1-max?srsltid=AYCX9vJm'), 'https://techable.com/products/m1-max');
  assert.equal(resultPage('https://en.wikipedia.org/wiki/MacBook_Pro_(Apple_silicon)'), 'https://en.wikipedia.org/wiki/MacBook_Pro_(Apple_silicon)');
});

test('Google\'s own sites and pictures', () => {
  for (const host of ['google.com', 'www.google.com', 'www.google.co.uk', 'images.google.com.au', 'www.google.de']) assert.ok(isGoogleHost(host), host);
  for (const host of ['googleapis.com', 'notgoogle.com', 'google.example', 'mail.google.com']) assert.ok(!isGoogleHost(host), host);
  for (const url of ['https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQ&s=10', 'https://www.google.com/images/branding/googlelogo/2x/googlelogo_color_92x30dp.png',
    'https://ssl.gstatic.com/gb/images/bar/al-icon.png']) assert.ok(isGoogleOwn(url), url);
  // Pictures Google finds can be on Google's storage and blogs: those are the sites'.
  for (const url of ['https://storage.googleapis.com/bucket/photo.jpg', 'https://blogger.googleusercontent.com/img/b/R29vZ2xl/photo.jpg',
    'https://www.pcmag.com/google.com/x.jpg']) assert.ok(!isGoogleOwn(url), url);
});
