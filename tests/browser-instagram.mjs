// The Instagram panel on a made-up instagram.com, served through the browser's request
// routing: a post's picture captured for that post, the html menu and quick actions,
// "this page", and × removing an item for good. Run like browser-smoke.mjs, after
// `npm run build:test`.
import assert from 'node:assert/strict';
import { activate } from './activate.mjs';
import { launchWithExtension } from '../packages/browser-guard/testing/extensionBrowser.mjs';

const POST = 'https://www.instagram.com/p/ABC123/';
const PHOTO = 'https://scontent.cdninstagram.com/v/t51.29350-15/12345_1080x1080.jpg?stp=dst-jpg&_nc_ht=scontent.cdninstagram.com';
const PAGE = `<title>A post • Instagram</title><body><main>
  <article>
    <header><a href="/someone/">someone</a></header>
    <div role="presentation"><img src="${PHOTO}" alt="A photo" width="600" height="600"></div>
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

  // The page actions are on Instagram too: the button's quick actions, and the panel's html menu.
  const button = page.getByTitle('Start IG Capture');
  await button.hover();
  await page.getByRole('button', { name: 'save page', exact: true }).waitFor();
  assert.ok(await page.getByRole('button', { name: 'yt-dlp', exact: true }).isVisible());
  await button.click();
  await page.getByRole('button', { name: 'html', exact: true }).click();
  await page.getByRole('button', { name: 'Find this page\'s media', exact: true }).waitFor();
  await page.keyboard.press('Escape');
  await page.mouse.click(10, 10);

  // Opening the panel starts capture: the post's picture, for that post.
  const card = page.getByLabel('Open media');
  await card.first().waitFor({ timeout: 5000 });
  assert.equal(await card.count(), 1);
  assert.equal(await card.first().getAttribute('href'), PHOTO);
  await page.getByRole('link', { name: 'Source post ↗' }).first().waitFor();
  assert.equal(await page.getByRole('link', { name: 'Source post ↗' }).first().getAttribute('href'), POST);

  // "this page": the post is this page.
  await page.getByRole('button', { name: 'this page', exact: true }).click();
  assert.equal(await card.count(), 1, 'the post\'s own picture is on this page');
  await page.getByRole('button', { name: 'this page', exact: true }).click();

  // × removes it, and scanning again does not bring it back.
  await page.getByRole('button', { name: 'Remove and block' }).last().click();
  await card.first().waitFor({ state: 'detached' });
  await page.getByRole('button', { name: 'scan', exact: true }).click();
  await page.waitForTimeout(800);
  assert.equal(await card.count(), 0, 'removed media stays removed');
  // In the extension's window: the Instagram panel, capturing through the tab.
  await page.getByRole('button', { name: 'scan', exact: true }).click();
  await page.getByRole('button', { name: '⋯' }).click();
  await page.getByRole('button', { name: /Open in new window/ }).click();
  let win;
  for (let tries = 0; tries < 50 && !win; tries++) {
    win = context.pages().find(tab => tab.url().endsWith('/panel.html'));
    await page.waitForTimeout(100);
  }
  await win.getByText(/\d+ media · \d+ posts/).waitFor();
  await win.getByRole('button', { name: 'html', exact: true }).click();
  await win.getByRole('button', { name: 'Find this page\'s media', exact: true }).waitFor();
  console.log('PASS: Instagram: a post\'s picture captured for the post; html menu and quick actions; this page; × for good; in the extension\'s window.');
} finally {
  await context.close();
}
