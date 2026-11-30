// Instagram's auto is two things, in one menu: auto-capture (stepping through posts) and
// auto-detect (rescanning as the page adds media, as the gallery's auto does), on by default.
// Off, what the page adds waits for scan. Run like browser-smoke.mjs, after `npm run build:test`.
import assert from 'node:assert/strict';
import { activate } from './activate.mjs';
import { launchWithExtension } from '../packages/browser-guard/testing/extensionBrowser.mjs';

const POST = 'https://www.instagram.com/p/ABC123/';
const photo = name => `https://scontent.cdninstagram.com/v/t51.29350-15/${name}_1080x1080.jpg?stp=dst-jpg&_nc_ht=scontent.cdninstagram.com`;
const PAGE = `<title>A post • Instagram</title><body><main>
  <article>
    <header><a href="/someone/">someone</a></header>
    <div role="presentation" id="slides"><img src="${photo('first')}" alt="A photo" width="600" height="600"></div>
    <a href="/p/ABC123/"><time datetime="2026-10-01T10:00:00.000Z">Oct 1</time></a>
  </article>
</main></body>`;
const IMAGE = '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1080"><rect width="1080" height="1080" fill="#b35"/></svg>';

const context = await launchWithExtension('dist-test', { viewport: { width: 1280, height: 900 } });
await context.route(/^https:\/\/(www\.instagram\.com|scontent\.cdninstagram\.com)\//, route =>
  route.request().url().startsWith('https://www.instagram.com/')
    ? route.fulfill({ contentType: 'text/html', body: PAGE })
    : route.fulfill({ contentType: 'image/svg+xml', body: IMAGE }));
try {
  await activate(context, 'www.instagram.com');
  const page = await context.newPage();
  await page.goto(POST);
  await page.getByTitle('Start IG Capture').click();
  const cards = page.getByLabel('Open media');
  await cards.first().waitFor({ timeout: 5000 });
  // A post's media are one group (lib/igGroups.ts): opened, its slides show their cards.
  const detected = async () => {
    for (const closed of await page.getByRole('button', { name: 'expand', exact: true }).all()) await closed.click();
    return cards.evaluateAll(links => links.map(link => link.getAttribute('href')));
  };
  const addSlide = name => page.evaluate(src => document.getElementById('slides')
    .insertAdjacentHTML('beforeend', `<img src="${src}" alt="" width="600" height="600">`), photo(name));

  // One menu, both kinds: auto-detect on by default, auto-capture off.
  const auto = page.getByRole('button', { name: 'auto', exact: true });
  assert.match(await auto.getAttribute('class'), /control--on/, 'underlined: auto-detect is on');
  // A menu's button: no toggle, told as opening a menu (deep review 4.101.0, D6).
  assert.equal(await auto.getAttribute('aria-pressed'), null);
  assert.equal(await auto.getAttribute('aria-expanded'), 'false');
  await auto.click();
  const detect = page.getByRole('button', { name: /Auto-detect$/ });
  const capture = page.getByRole('button', { name: /Auto-capture$/ });
  assert.equal(await auto.getAttribute('aria-expanded'), 'true');
  assert.equal(await detect.getAttribute('aria-pressed'), 'true', 'a switch in a menu is told as pressed');
  assert.equal(await capture.getAttribute('aria-pressed'), 'false');
  assert.match(await detect.textContent(), /✓/);
  assert.doesNotMatch(await capture.textContent(), /✓/);

  // Auto-detect: what the page adds is detected without a scan.
  await page.keyboard.press('Escape');
  await page.mouse.click(5, 5);
  await addSlide('second');
  for (let tries = 0; tries < 40 && !(await detected()).includes(photo('second')); tries++) await page.waitForTimeout(100);
  assert.ok((await detected()).includes(photo('second')), 'detected as the page added it');
  assert.ok(await page.getByText('2 from one post').isVisible(), "the post's two slides are one group");

  // Off: what the page adds waits for scan.
  await auto.click();
  await detect.click();
  await page.mouse.click(5, 5);
  await page.waitForTimeout(300);
  await addSlide('third');
  await page.waitForTimeout(1500);
  assert.ok(!(await detected()).includes(photo('third')), 'not detected while auto-detect is off');
  await page.getByRole('button', { name: 'scan', exact: true }).click();
  for (let tries = 0; tries < 40 && !(await detected()).includes(photo('third')); tries++) await page.waitForTimeout(100);
  assert.ok((await detected()).includes(photo('third')), 'scan finds it');
  // The setting stays across pages; auto-capture still starts from the menu.
  await page.reload();
  await cards.first().waitFor({ timeout: 5000 }); // the panel is up, with its first scan
  await page.waitForTimeout(300);
  await page.getByRole('button', { name: 'auto', exact: true }).click();
  assert.doesNotMatch(await page.getByRole('button', { name: /Auto-detect$/ }).textContent(), /✓/);
  await page.getByRole('button', { name: /Auto-capture$/ }).click();
  await page.getByRole('button', { name: 'auto', exact: true }).click();
  assert.match(await page.getByRole('button', { name: /Auto-capture$/ }).textContent(), /✓/);
  await page.getByRole('button', { name: /Auto-capture$/ }).click(); // stops it
  console.log('PASS: Instagram auto menu: auto-capture and auto-detect; auto-detect (on by default) finds what the page adds, off it waits for scan, and stays off across pages.');
} finally {
  await context.close();
}
