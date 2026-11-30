// Google Images: each result listed at its full size, told by the page's data, by the result's link
// once hovered (/imgres?imgurl=…), or by the preview a click opens, with Google's thumbnail as its
// smaller size; linked to the page the picture is on (without Google's srsltid) and titled as that
// page; Google's own pictures left out. + on a result saves its full size, and a card whose full size
// won't load shows Google's thumbnail. A made-up google.com, its tiles built as Google's are
// (data-docid, data-lpage, the thumbnail's alt), served through the browser's request routing.
// Run like browser-smoke.mjs, after `npm run build:test`.
import assert from 'node:assert/strict';
import { activate } from './activate.mjs';
import { launchWithExtension } from '../packages/browser-guard/testing/extensionBrowser.mjs';

const tbn = name => `https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9Gc${name}&s=10`;
const PLACEHOLDER = 'data:image/gif;base64,R0lGODlhAQABAIAAAP///////yH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
const LOGO = 'https://www.google.com/images/branding/googlelogo/2x/googlelogo_color_92x30dp.png';
// Each result, and how the page tells its full size.
const DATA = { id: 'AAAAdata01', page: 'https://shop.example/products/laptop-16?srsltid=AYCX9vTRACK', title: 'Laptop 16 | Shop',
  thumbnail: tbn('data'), full: 'https://shop.example/cdn/files/laptop-16.heic?v=17&width=1600' };
const HOVERED = { id: 'BBBBhover2', page: 'https://news.example/review/laptop', title: 'Laptop review | News',
  thumbnail: tbn('hovered'), full: 'https://img.example/photos/IMG_2041.jpg' };
const LAZY = { id: 'CCCClazy03', page: 'https://blog.example/post/laptop', title: 'A laptop post',
  thumbnail: tbn('lazy'), full: 'https://blog.example/media/laptop-photo' };
const PREVIEW = { id: 'DDDDprev04', page: 'https://wiki.example/wiki/Laptop', title: 'Laptop - Wiki',
  thumbnail: tbn('preview'), full: 'https://upload.wiki.example/laptop/picture' };
// Two pictures on one page: each its own entry, titled, linking to neither (as any pictures one page links to).
const TWINS = [1, 2].map(n => ({ id: `EEEEtwin0${n}`, page: 'https://news.example/apple/newsroom', title: `Newsroom picture ${n}`,
  thumbnail: tbn(`twin${n}`), full: `https://news.example/images/newsroom-photo-${n}.jpg` }));
// The pictures' real sizes; the shop refuses its full size.
const PIXELS = new Map([[HOVERED.full, [1600, 1200]], [LAZY.full, [1200, 800]], [PREVIEW.full, [1024, 768]], ...TWINS.map(({ full }) => [full, [800, 600]])]);
const REFUSED = DATA.full;
const IMGRES = `/imgres?q=laptop&imgurl=${encodeURIComponent(HOVERED.full)}&imgrefurl=${encodeURIComponent(HOVERED.page)}&docid=x&tbnid=${HOVERED.id}&w=1600&h=1200`;

const html = text => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
// A result tile as Google builds it: the thumbnail in a link with no address (Google sets one when
// hovered), the page under it as a caption link.
const tile = ({ id, page, title }, src) => `
  <div jscontroller="S1D9Wd" data-attrid="images universal" data-docid="${id}" data-lpage="${html(page)}" data-ref-docid="r${id}" jsname="dTDiAc">
    <div data-snf="MYwrkc"><div jsname="qQjpJ" data-img-wrapper=""><a><div jsname="G3m5s" id="e-${id}">
      <div jsname="PNoEC" style="aspect-ratio:225/169" role="button" tabindex="0"><div data-bla="">
        <img alt="${html(title)}" id="dimg_${id}" src="${html(src)}" style="width:200px;height:150px">
      </div></div></div></a></div></div>
    <div data-snf="ub58cd"><a class="LBcIee" href="${html(page)}" target="_blank"><div>${html(title)}</div>
      <div><img src="data:image/jpeg;base64,/9j/4AAQSkZJRg==" width="16" height="16" alt=""><span>Site</span></div></a></div>
  </div>`;
// The page's data, as Google's scripts write it: a result's id, then its thumbnail and its full size, each [address, height, width].
const escaped = url => url.replace(/=/g, '\\u003d').replace(/&/g, '\\u0026');
const entry = ({ id, thumbnail, full }, [height, width]) => `"${id}":[1,[0,"${id}",["${escaped(thumbnail)}",169,225],["${escaped(full)}",${height},${width}],null,0,"rgb(1,2,3)"]]`;
const PAGE = `<title>laptop - Google Search</title><body style="margin:0">
  <img src="${LOGO}" width="92" height="30" alt="Google">
  <div id="center_col" style="display:grid;grid-template-columns:repeat(2,220px);gap:10px">
    ${tile(DATA, DATA.thumbnail)}${tile(HOVERED, HOVERED.thumbnail)}${tile(LAZY, PLACEHOLDER)}${tile(PREVIEW, PREVIEW.thumbnail)}
    ${TWINS.map(twin => tile(twin, twin.thumbnail)).join('')}
  </div>
  <div id="preview"></div>
  <script nonce="">(function(){var m={${entry(DATA, [900, 1600])},${entry(LAZY, [800, 1200])},${TWINS.map(twin => entry(twin, [600, 800])).join(',')}};})();</script>
  <script>
    // Google names a result's full size in its link once the pointer is over it.
    const hovered = document.getElementById('e-${HOVERED.id}').closest('a');
    hovered.addEventListener('mouseover', () => setTimeout(() => hovered.setAttribute('href', ${JSON.stringify(IMGRES)}), 50));
    // A click opens the result's preview, as Google's (a pasted page with one open): the picture large in a link to
    // its page, Google's thumbnail hidden beside it, the panel marked with the result's id.
    document.getElementById('e-${PREVIEW.id}').addEventListener('click', () => {
      document.getElementById('preview').innerHTML = '<div jsname="figiqf"><a href="${PREVIEW.page}?srsltid=AYCX9v" aria-label="Visit Wiki">'
        + '<img src="${PREVIEW.full}" class="sFlh5c FyHeAf" jsname="kn3ccd" alt="${PREVIEW.title}" width="480" height="360">'
        + '<img src="${PREVIEW.thumbnail}" jsname="JuXqh" alt="${PREVIEW.title}" style="display:none"><span>1,024 × 768</span></a>'
        + '<div jsname="wOKxyc" data-tbnid="${PREVIEW.id}"></div></div>';
    });
  </script></body>`;
const svg = ([width, height]) => `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="${width}" height="${height}" fill="#6778cd"/></svg>`;

const context = await launchWithExtension('dist-test', { viewport: { width: 1280, height: 900 } });
await context.route(/^https:\/\/([\w-]+\.)*(google\.com|gstatic\.com|example)\//, route => {
  const url = route.request().url();
  if (url.startsWith('https://www.google.com/search')) return route.fulfill({ contentType: 'text/html', body: PAGE });
  if (url === REFUSED) return route.fulfill({ status: 403, body: '' });
  return route.fulfill({ contentType: 'image/svg+xml', body: svg(PIXELS.get(url) ?? (url.includes('gstatic') ? [225, 169] : [92, 30])) });
});
try {
  const worker = await activate(context, 'www.google.com');
  const stored = list => worker.evaluate(list => new Promise(done => {
    const request = indexedDB.open('media-library', 1);
    request.onsuccess = () => {
      const read = request.result.transaction('library').objectStore('library').get(list);
      read.onsuccess = () => { request.result.close(); done(read.result ?? []); };
    };
  }), list);
  const detected = async () => Object.fromEntries((await stored('detected')).map(item => [item.mediaUrl, item]));
  const until = async (check, message) => {
    for (let tries = 0; tries < 50 && !await check(); tries++) await new Promise(done => setTimeout(done, 100));
    assert.ok(await check(), message);
  };
  const page = await context.newPage();
  await page.goto('https://www.google.com/search?q=laptop&udm=2');
  await page.getByTitle('Open Gallery Collector').click();
  const scan = () => page.getByRole('button', { name: 'scan', exact: true }).click();
  await scan();
  await until(async () => Object.keys(await detected()).length >= 10, 'the results are detected');

  const found = await detected();
  const shop = 'https://shop.example/products/laptop-16';
  assert.deepEqual(Object.keys(found).sort(), [DATA.full, DATA.thumbnail, HOVERED.thumbnail, LAZY.full, LAZY.thumbnail, PREVIEW.thumbnail,
    ...TWINS.flatMap(({ full, thumbnail }) => [full, thumbnail])].sort(),
    'each result at its full size where the page tells it, else its thumbnail; Google\'s logo and the sites\' icons left out');
  // The page's data: the full size first, at the size it tells (height, then width), with Google's thumbnail under it.
  assert.deepEqual([found[DATA.full].linkUrl, found[DATA.full].title, found[DATA.full].width, found[DATA.full].height, found[DATA.full].thumbnailUrl],
    [shop, DATA.title, 1600, 900, DATA.thumbnail], 'linked to its page without srsltid, titled, sized as told, with the thumbnail it was shown as');
  assert.equal(found[DATA.full].sizeGroup, found[DATA.thumbnail].sizeGroup, 'the full size and the thumbnail are one entry');
  assert.equal(found[DATA.full].sizeRank, 0, 'the full size on top');
  assert.deepEqual([found[DATA.thumbnail].linkUrl, found[DATA.thumbnail].title], [shop, DATA.title]);
  // A result not scrolled to yet (its picture a placeholder) is listed from the page's data.
  assert.deepEqual([found[LAZY.full].linkUrl, found[LAZY.full].width, found[LAZY.full].height], [LAZY.page, 1200, 800]);
  assert.equal(found[LAZY.full].sizeGroup, found[LAZY.thumbnail].sizeGroup);
  // Two results from one page: each one entry, titled, and linked to neither, so each is saved as itself.
  for (const { full, thumbnail, title } of TWINS) {
    assert.deepEqual([found[full].linkUrl, found[full].title, found[full].sizeGroup], [undefined, title, found[thumbnail].sizeGroup]);
  }
  assert.notEqual(found[TWINS[0].full].sizeGroup, found[TWINS[1].full].sizeGroup);
  // A result whose full size isn't told yet is its thumbnail, linked and titled.
  assert.deepEqual([found[HOVERED.thumbnail].linkUrl, found[HOVERED.thumbnail].title], [HOVERED.page, HOVERED.title]);

  // A card draws Google's thumbnail, not the full size (deep review of 4.101.0, M2); where the full size's site
  // refuses it, its preview shows the thumbnail, saying so.
  const refusedCard = page.locator('#gallery-collector-root .card').filter({ has: page.locator(`a[aria-label="Open media"][href="${REFUSED}"]`) });
  await refusedCard.locator(`img[src="${DATA.thumbnail}"]`).waitFor({ timeout: 10000 });
  await refusedCard.locator('a[aria-label="Open media"]').focus();
  await page.locator('#gallery-collector-root img[title^="The full size did not load"]').waitFor({ timeout: 10000 });
  await refusedCard.locator('a[aria-label="Open media"]').blur();

  // + on a result Google names the full size of once hovered: that full size, its page, its title, its thumbnail.
  await page.mouse.move(600, 800);
  await page.locator(`#dimg_${HOVERED.id}`).hover();
  await page.waitForTimeout(600);
  await page.getByTitle('Save thumbnail and its link').click();
  await until(async () => (await stored('saved')).length === 1, '+ saves the result');
  const [saved] = await stored('saved');
  assert.deepEqual([saved.mediaUrl, saved.linkUrl, saved.title, saved.thumbnailUrl], [HOVERED.full, HOVERED.page, HOVERED.title, HOVERED.thumbnail]);
  // The scan lists it at its full size now, at the size the link tells.
  await scan();
  await until(async () => !!(await detected())[HOVERED.full], 'the hovered result\'s full size is detected');
  const hovered = await detected();
  assert.deepEqual([hovered[HOVERED.full].linkUrl, hovered[HOVERED.full].width, hovered[HOVERED.full].height], [HOVERED.page, 1600, 1200]);
  assert.equal(hovered[HOVERED.full].sizeGroup, hovered[HOVERED.thumbnail].sizeGroup);

  // The preview a click opens is its result's full size (an address with no file extension), one entry with the thumbnail.
  await page.locator(`#dimg_${PREVIEW.id}`).click();
  await page.locator('#preview img[jsname="kn3ccd"]').waitFor();
  await scan();
  await until(async () => !!(await detected())[PREVIEW.full], 'the preview\'s picture is detected');
  const previewed = await detected();
  assert.deepEqual([previewed[PREVIEW.full].linkUrl, previewed[PREVIEW.full].title, previewed[PREVIEW.full].width, previewed[PREVIEW.full].height],
    [PREVIEW.page, PREVIEW.title, 1024, 768]);
  assert.equal(previewed[PREVIEW.full].sizeGroup, previewed[PREVIEW.thumbnail].sizeGroup, 'the preview and its result are one entry');
  assert.ok(!Object.keys(previewed).some(url => url.startsWith('https://www.google.com/')), 'nothing of Google\'s own');
  console.log('PASS: Google Images results at full size (page data, hovered link, preview), linked to their pages and titled; + saves the full size; Google\'s thumbnail stands in for a refused one.');
} finally {
  await context.close();
}
