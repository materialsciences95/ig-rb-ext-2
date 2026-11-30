// The thumbnail overlay's + finds the page a thumbnail links to in the ways sites build
// their cards: a link the site's own hover script sets, a card with a title link and an
// author link, a web component's shadow DOM, and a card linked by data-href. The gallery
// scan gives detected media the same links, so media saved from the detected list keeps
// its link too. Run like browser-smoke.mjs, after `npm run build:test`.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { activate } from './activate.mjs';
import { launchWithExtension } from '../packages/browser-guard/testing/extensionBrowser.mjs';

const picture = name => `<img src="/${name}.jpg" width="240" height="160" alt="">`;
const PAGE = `<title>Cards</title><body style="display:flex;flex-wrap:wrap;gap:40px">
  <div class="card" id="late"><a class="thumb">${picture('late')}</a></div>
  <div class="card" id="titled">${picture('titled')}<h3><a href="/video/titled-one">Titled one</a></h3><a href="/user/someone">someone</a></div>
  <shadow-card id="shadow"></shadow-card>
  <div class="card" id="scripted" data-href="/post/scripted-9">${picture('scripted')}</div>
  <div class="card" id="preview"><div class="cover"><div class="media"><a href="/video/preview-one/">${picture('preview')}</a></div></div>
    <p class="caption"><a href="/v/preview-one-title">Preview one</a></p><p><a href="/user/someone/">uploader</a></p></div>
  <div class="card" id="layered"><a href="/video/layered-one/">${picture('layered')}</a><p><a href="/user/someone/">uploader</a></p></div>
  <script>
    // Another site's preview: a player of its own at the end of the page, laid over the picture (hidden), larger than a list's.
    document.querySelector('#layered img').addEventListener('mouseenter', event => {
      const { left, top } = event.currentTarget.getBoundingClientRect();
      event.currentTarget.style.visibility = 'hidden';
      const layer = document.body.appendChild(document.createElement('div'));
      Object.assign(layer.style, { position: 'absolute', left: (left + scrollX - 10) + 'px', top: (top + scrollY - 10) + 'px' });
      layer.innerHTML = '<video src="/layered.webm" width="260" height="180" muted></video>';
    }, { once: true });
    // A hover preview: the site hides the picture and plays a webm, in no link, in its place.
    document.querySelector('#preview .media').addEventListener('mouseenter', event => {
      event.currentTarget.querySelector('img').style.display = 'none';
      event.currentTarget.insertAdjacentHTML('beforeend', '<video src="/preview.webm" width="320" height="200" muted loop></video>');
    }, { once: true });
    // The site sets the thumbnail's link when it is hovered, as some do.
    document.querySelector('#late .thumb').addEventListener('mouseover', event => event.currentTarget.setAttribute('href', '/video/late-link'));
    customElements.define('shadow-card', class extends HTMLElement {
      constructor() { super(); this.attachShadow({ mode: 'open' }).innerHTML = '<a href="/video/in-shadow">${picture('shadow')}</a>'; }
    });
  </script></body>`;
// What the scan links and what it leaves without a link. BASE is the server's address.
const LIST = `<title>List</title><body style="display:flex;flex-wrap:wrap;gap:40px">
  <a href="/post/plain">${picture('plain')}</a>
  <div>${picture('listed-titled')}<h3><a href="/video/listed-one">Listed one</a></h3><a href="/user/someone">someone</a></div>
  <div data-href="/post/listed-scripted">${picture('listed-scripted')}</div>
  <a href="/post/framed"><picture><source srcset="BASE/framed-wide.jpg 2x"><img src="/framed.jpg" width="240" height="160"></picture></a>
  <a href="/post/one"><img src="/placeholder.jpg" data-src="/real-one.jpg" width="240" height="160"></a>
  <a href="/post/two"><img src="/placeholder.jpg" data-src="/real-two.jpg" width="240" height="160"></a>
  <a href="/post/frames"><img id="frames" src="/frames-first.jpg" width="240" height="160"></a>
  <a href="/user/someone"><img src="/avatar.jpg" width="32" height="32"></a>
  <a href="/full/zoom-big.jpg">${picture('zoom')}</a>
  ${picture('loose')}
  <div><video src="/clip.mp4" width="640" height="360"></video><a href="/share/clip">share</a>
    <div style="display:none"><a href="/next-story">${picture('end-screen')}</a></div></div>
  <a href="/album/1">${picture('album-a')}${picture('album-b')}</a>
  <div><a href="/post/previewed">${picture('previewed')}</a><a href="/post/previewed"><video src="/previewed.webm" width="240" height="160"></video></a></div>
  <div>${picture('by-alice-1')}<a href="/user/alice">alice</a> <a href="/user/alice">more</a> <a href="/post/a1">open</a></div>
  <div>${picture('by-alice-2')}<a href="/user/alice">alice</a> <a href="/user/alice">more</a> <a href="/post/a2">open</a></div>
</body>`;
// + on a card's title link: the title's page, the card's picture, and the card's preview where one was detected.
const TITLES = `<title>Titles</title><body style="display:flex;flex-wrap:wrap;gap:40px">
  <div class="card" id="plain-card"><a href="/video/t1/">${picture('t1')}</a><p><a id="t1-title" href="/v/t1-title">The first one's title</a></p>
    <p><a class="by" href="/user/someone/">someone</a></p></div>
  <div class="card" id="numbered-card"><a href="/video/t2/"><img src="/thumbs/1/24/142/54356778/8_240.jpg" width="240" height="160" alt=""></a>
    <p><a id="t2-title" href="/v/t2-title">The second one's title</a></p><p><a class="by" href="/user/someone/">someone</a></p></div>
  <div class="card" id="hover-card"><div class="cover"><div class="media" style="position:relative"><a href="/video/t3/"><img src="/thumbs/1/24/142/88880001/8_240.jpg" width="240" height="160" alt=""></a></div></div>
    <p><a href="/v/t3-title">The third one</a></p></div>
  <div class="card" id="detected-card"><a href="/video/t4/"><img src="/thumbs/1/24/142/88880002/8_240.jpg" width="240" height="160" alt=""></a>
    <p><a href="/v/t4-title">The fourth one</a></p></div>
  <script>
    // As the owner's site: hovered, a layer of the site's own over the picture plays the preview, in a link to the card's page.
    const media = document.querySelector('#hover-card .media');
    media.addEventListener('mouseenter', () => media.insertAdjacentHTML('beforeend', '<div id="preview" style="position:absolute;left:0;top:0">'
      + '<a href="/video/t3/"><video src="/thumbs/1/124/142/88880001/88880001-preview.webm" width="240" height="160" muted></video></a></div>'));
    media.addEventListener('mouseleave', () => document.getElementById('preview')?.remove());
  </script>
  <section id="mixed"><img src="/photo.jpg" width="240" height="160" alt=""><div><video src="/clip-of-the-story.mp4" width="640" height="360" muted></video></div></section>
  <article id="article"><img src="/lead.jpg" width="240" height="160" alt=""><p>${'A long paragraph of an article. '.repeat(20)}
    <a id="inline" href="/elsewhere/once">an inline link</a></p></article>
  <div id="stash"><video src="/thumbs/1/124/142/54356778/54356778-preview.webm" width="240" height="160" muted></video>
    <video src="/thumbs/1/124/142/88880002/88880002-preview.webm" width="240" height="160" muted></video></div>
</body>`;
const server = createServer((request, response) => {
  if (request.url.endsWith('.jpg')) {
    response.setHeader('Content-Type', 'image/svg+xml');
    return void response.end('<svg xmlns="http://www.w3.org/2000/svg" width="480" height="320"><rect width="480" height="320" fill="#6778cd"/></svg>');
  }
  response.setHeader('Content-Type', 'text/html');
  response.end(request.url === '/list' ? LIST.replace('BASE', `http://${request.headers.host}`) : request.url === '/titles' ? TITLES : PAGE);
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const base = `http://127.0.0.1:${server.address().port}`;
const context = await launchWithExtension('dist-test', { viewport: { width: 1280, height: 900 } });
try {
  const worker = await activate(context);
  /** The saved (or detected) items as [file name, link] pairs. */
  const storedLinks = (list = 'saved') => worker.evaluate(list => new Promise(done => {
    const request = indexedDB.open('media-library', 1);
    request.onsuccess = () => {
      const read = request.result.transaction('library').objectStore('library').get(list);
      read.onsuccess = () => { request.result.close(); done((read.result ?? []).map(item => [item.mediaUrl.split('/').pop(), item.linkUrl])); };
    };
  }), list);
  const savedLinks = () => storedLinks('saved');
  const page = await context.newPage();
  await page.goto(`${base}/`);
  const save = page.getByTitle(/^Save (thumbnail|video) and its link$/);
  for (const [card, image] of [['#late', 'late'], ['#titled', 'titled'], ['#shadow', 'shadow'], ['#scripted', 'scripted'], ['#preview', 'preview'], ['#layered', 'layered']]) {
    await page.mouse.move(5, 5);
    if (image === 'preview' || image === 'layered') {
      // The preview's picture is hidden once the pointer is on it: the pointer goes to where it is, then the video there.
      const { x, y } = await page.locator(`${card} img`).boundingBox();
      await page.mouse.move(x + 20, y + 20);
      await page.mouse.move(x + 40, y + 40);
    } else await page.locator(`${card} img`).hover();
    await save.click({ timeout: 3000 }).catch(() => assert.fail(`no + on the ${image} thumbnail`));
    for (let tries = 0; tries < 30 && !(await savedLinks()).some(([media]) => media.startsWith(`${image}.`)); tries++) await page.waitForTimeout(100);
  }
  assert.deepEqual(Object.fromEntries(await savedLinks()), {
    'late.jpg': `${base}/video/late-link`,
    'titled.jpg': `${base}/video/titled-one`,
    'shadow.jpg': `${base}/video/in-shadow`,
    'scripted.jpg': `${base}/post/scripted-9`,
    'preview.webm': `${base}/video/preview-one/`, // the hover preview: its card's picture link, not the page or the title's other address
    'layered.webm': `${base}/video/layered-one/`, // a preview in a layer of its own, over the picture the pointer found
  });

  // Ctrl held sees through the extension, but + and × stay shown and take their clicks.
  await page.mouse.move(5, 5);
  await page.locator('#titled img').hover();
  const hide = page.getByTitle('Hide from this page until reload');
  await hide.waitFor();
  await page.keyboard.down('Control');
  await page.waitForTimeout(400);
  const solid = await hide.evaluate(button => {
    const { x, y, width, height } = button.getBoundingClientRect();
    const host = document.getElementById('gallery-collector-root');
    let shown = 1;
    for (let at = button; at instanceof Element; at = at.parentNode instanceof ShadowRoot ? null : at.parentNode) shown *= Number(getComputedStyle(at).opacity);
    return { shown, takes: host.shadowRoot.elementFromPoint(x + width / 2, y + height / 2) === button };
  });
  assert.deepEqual(solid, { shown: 1, takes: true }, '× while Ctrl is held');
  await hide.click();
  await page.keyboard.up('Control');
  assert.ok(!await page.locator('#titled').isVisible(), '× hid the card while Ctrl was held');
  console.log('PASS: + finds the link of a thumbnail whose link the site sets on hover, in a titled card, in shadow DOM, in a data-href card, and of a hover preview video drawn instead of its linked picture, in its card or in a layer of its own; + and × stay clickable while Ctrl sees through the rest.');

  // The scan: detected media gets the link its thumbnail sits in, else its card's, as + would.
  await page.goto(`${base}/list`);
  await page.getByTitle('Open Gallery Collector').click();
  await page.getByRole('button', { name: 'scan', exact: true }).click();
  const detectedLinks = async () => Object.fromEntries(await storedLinks('detected'));
  for (let tries = 0; tries < 30 && !('loose.jpg' in await detectedLinks()); tries++) await page.waitForTimeout(100);
  const detected = await detectedLinks();
  const names = ['plain.jpg', 'listed-titled.jpg', 'listed-scripted.jpg', 'framed.jpg', 'framed-wide.jpg', 'real-one.jpg', 'real-two.jpg',
    'placeholder.jpg', 'avatar.jpg', 'zoom.jpg', 'loose.jpg', 'clip.mp4', 'previewed.jpg', 'previewed.webm', 'album-a.jpg', 'album-b.jpg', 'by-alice-1.jpg', 'by-alice-2.jpg'];
  assert.deepEqual(Object.fromEntries(names.map(name => [name, detected[name]])), {
    'plain.jpg': `${base}/post/plain`,
    'listed-titled.jpg': `${base}/video/listed-one`,
    'listed-scripted.jpg': `${base}/post/listed-scripted`,
    'framed.jpg': `${base}/post/framed`,
    'framed-wide.jpg': `${base}/post/framed`, // a <picture>'s source
    'real-one.jpg': `${base}/post/one`, // a lazy image's real address
    'real-two.jpg': `${base}/post/two`,
    'placeholder.jpg': undefined, // shown by cards that link to different pages
    'avatar.jpg': undefined, // smaller than a thumbnail
    'zoom.jpg': undefined, // links to its own full-size file, not a page
    'loose.jpg': undefined,
    'clip.mp4': `${base}/list`, // the page's own player (its only large one): the page it plays on, not its share link or its end screen's next video
    // A page several pictures link to is none of theirs: saved, they would be one item.
    'previewed.jpg': `${base}/post/previewed`, // a picture and its preview video: one page's, not an album's
    'previewed.webm': `${base}/post/previewed`,
    'album-a.jpg': undefined, // an album in one link
    'album-b.jpg': undefined,
    'by-alice-1.jpg': undefined, // each card's most-linked page is the same author's
    'by-alice-2.jpg': undefined,
  });
  // A card's thumbnail that changes (a lazy loader's placeholder, the frames a hover plays) is still its page's:
  // only pictures shown large (a lightbox's, browser-lightbox.mjs) are counted from one scan to the next.
  await page.evaluate(() => { document.getElementById('frames').src = '/frames-second.jpg'; });
  await page.getByRole('button', { name: 'scan', exact: true }).click();
  for (let tries = 0; tries < 30 && !('frames-second.jpg' in await detectedLinks()); tries++) await page.waitForTimeout(100);
  const frames = await detectedLinks();
  assert.deepEqual([frames['frames-first.jpg'], frames['frames-second.jpg'], frames['plain.jpg']],
    [`${base}/post/frames`, `${base}/post/frames`, `${base}/post/plain`], 'a thumbnail that changed keeps its card\'s page');
  // Saved from the detected list, it keeps its link beside the page it was found on. The page plays a video of its own
  // (browser-page-video.mjs), so its thumbnails of other pages wait behind a row: opened first.
  await page.getByRole('button', { name: /thumbnails of other pages on this page · show/ }).click();
  await page.locator('#gallery-collector-root .card').filter({ has: page.locator('a[aria-label="Open media"][href$="/plain.jpg"]') })
    .getByRole('button', { name: 'Add to Saved' }).click();
  for (let tries = 0; tries < 30 && !(await savedLinks()).some(([media]) => media === 'plain.jpg'); tries++) await page.waitForTimeout(100);
  assert.equal(Object.fromEntries(await savedLinks())['plain.jpg'], `${base}/post/plain`);
  console.log('PASS: the scan gives detected media the page its thumbnail links to (not a placeholder\'s, an avatar\'s or the player\'s), and saving it from the list keeps it.');

  // + on a title link. The page's preview is detected (the scan), then gone, as a site's preview once the pointer leaves.
  await page.goto(`${base}/titles`);
  // The panel stays open from the list above.
  if (await page.getByTitle('Open Gallery Collector').isVisible()) await page.getByTitle('Open Gallery Collector').click();
  await page.getByRole('button', { name: 'scan', exact: true }).click();
  for (let tries = 0; tries < 30 && !('54356778-preview.webm' in Object.fromEntries(await storedLinks('detected'))); tries++) await page.waitForTimeout(100);
  await page.evaluate(() => document.getElementById('stash').remove());
  // The panel closed, off the cards it would cover.
  await page.locator('#gallery-collector-root [data-panel]').getByTitle('Close', { exact: true }).last().click();
  const savedItems = () => worker.evaluate(() => new Promise(done => {
    const request = indexedDB.open('media-library', 1);
    request.onsuccess = () => {
      const read = request.result.transaction('library').objectStore('library').get('saved');
      read.onsuccess = () => { request.result.close(); done(read.result ?? []); };
    };
  }));
  const byLink = async link => (await savedItems()).find(item => item.linkUrl === `${base}${link}`);
  await page.mouse.move(5, 5);
  await page.locator('#t1-title').hover();
  // By hand: the pointer goes from the title's middle to + in small steps, never leaving the link.
  const plus = page.getByTitle('Save this title with its thumbnail');
  const box = await plus.boundingBox().catch(() => null) ?? assert.fail('no + on the first title');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 12 });
  await plus.click({ timeout: 3000 }).catch(() => assert.fail('+ on the first title went away on the way to it'));
  for (let tries = 0; tries < 30 && !await byLink('/v/t1-title'); tries++) await page.waitForTimeout(100);
  const first = await byLink('/v/t1-title');
  assert.deepEqual([first?.mediaUrl, first?.isVideo, first?.title], [`${base}/t1.jpg`, false, 'The first one\'s title'], 'a title + with no preview saves the picture');
  await page.mouse.move(5, 5);
  await page.locator('#t2-title').hover();
  await page.getByTitle('Save this title with its video').click({ timeout: 3000 }).catch(() => assert.fail('no + (video) on the second title'));
  for (let tries = 0; tries < 30 && !await byLink('/v/t2-title'); tries++) await page.waitForTimeout(100);
  const second = await byLink('/v/t2-title');
  assert.deepEqual([second?.mediaUrl, second?.isVideo, second?.thumbnailUrl],
    [`${base}/thumbs/1/124/142/54356778/54356778-preview.webm`, true, `${base}/thumbs/1/24/142/54356778/8_240.jpg`], 'its card\'s preview, by its number, the picture its poster');
  // The picture's + and the preview's are one card: the video, the picture its poster, the card's link.
  const card3 = await page.locator('#hover-card img').boundingBox();
  await page.mouse.move(5, 5);
  await page.mouse.move(card3.x + 120, card3.y + 80, { steps: 4 });
  await page.getByTitle('Save video and its link').click({ timeout: 3000 }).catch(() => assert.fail('no + on the playing preview'));
  for (let tries = 0; tries < 30 && !await byLink('/video/t3/'); tries++) await page.waitForTimeout(100);
  const third = await byLink('/video/t3/');
  assert.deepEqual([third?.mediaUrl, third?.isVideo, third?.thumbnailUrl],
    [`${base}/thumbs/1/124/142/88880001/88880001-preview.webm`, true, `${base}/thumbs/1/24/142/88880001/8_240.jpg`], 'the preview\'s +: its card\'s picture its poster');
  await page.mouse.move(5, 5);
  await page.locator('#detected-card img').hover();
  await page.getByTitle('Save video and its link').click({ timeout: 3000 }).catch(() => assert.fail('the picture\'s + is not its detected preview\'s'));
  for (let tries = 0; tries < 30 && !await byLink('/video/t4/'); tries++) await page.waitForTimeout(100);
  const fourth = await byLink('/video/t4/');
  assert.deepEqual([fourth?.mediaUrl, fourth?.isVideo, fourth?.thumbnailUrl],
    [`${base}/thumbs/1/124/142/88880002/88880002-preview.webm`, true, `${base}/thumbs/1/24/142/88880002/8_240.jpg`], 'the picture\'s +: its preview found by number');
  // A story's own video beside a photo: the photo is not its poster.
  await page.mouse.move(5, 5);
  await page.locator('#mixed video').hover();
  await page.getByTitle('Save video and its link').click({ timeout: 3000 }).catch(() => assert.fail('no + on the story\'s video'));
  for (let tries = 0; tries < 30 && !(await savedItems()).some(item => item.mediaUrl.endsWith('clip-of-the-story.mp4')); tries++) await page.waitForTimeout(100);
  assert.equal((await savedItems()).find(item => item.mediaUrl.endsWith('clip-of-the-story.mp4'))?.thumbnailUrl, undefined, 'no poster from beside it');
  // An author's link, on every card, gets no +.
  await page.mouse.move(5, 5);
  await page.locator('#numbered-card .by').hover();
  await page.waitForTimeout(500);
  assert.equal(await page.getByTitle(/^Save this title/).count(), 0, 'no + on a link many cards share');
  // An article's inline link, beside its lead image, is no card's title.
  await page.mouse.move(5, 5);
  await page.locator('#inline').hover();
  await page.waitForTimeout(500);
  assert.equal(await page.getByTitle(/^Save this title/).count(), 0, 'no + on an article\'s link');
  console.log('PASS: + on a card\'s title saves its page with the card\'s picture, or its preview found by number; none on an author\'s link or an article\'s.');
} finally {
  await context.close();
  server.close();
}
