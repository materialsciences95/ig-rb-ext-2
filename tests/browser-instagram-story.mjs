// An Instagram story on a made-up instagram.com: its picture is in no article and its page
// names no post, yet it is detected, for the story's own page; the stories before and after
// it (smaller) and the profile pictures are not. Run like browser-smoke.mjs, after `npm run build:test`.
import assert from 'node:assert/strict';
import { activate } from './activate.mjs';
import { launchWithExtension } from '../packages/browser-guard/testing/extensionBrowser.mjs';

// A highlight: its address names no account; the overlay's name link does.
const STORY = 'https://www.instagram.com/stories/highlights/17900000000000001/';
const cdn = path => `https://scontent.cdninstagram.com/v/${path}?stp=dst-jpg_e35_p480x480_tt6&_nc_ht=scontent.cdninstagram.com&oh=1`;
const PICTURE = cdn('t51.82787-15/879959420_story_n.jpg');
const NEIGHBOUR = cdn('t51.82787-15/111_neighbour_n.jpg');
const AVATAR = cdn('t51.82787-19/517340108_avatar_n.jpg');
// As the story viewer lays it out: a neighbour's preview with its own name and time (first on the
// page), then the account's avatar and name over the story.
const PAGE = `<title>Stories • Instagram</title><body style="margin:0"><section>
  <div style="position:absolute;left:40px;top:200px"><img src="${NEIGHBOUR}" alt="" style="width:110px;height:196px">
    <a href="/neighbour/">neighbour</a><time datetime="2026-11-01T00:00:00.000Z">5d</time></div>
  <div style="position:absolute;left:400px;top:40px;width:304px;height:608px">
    <a href="/someone/"><img src="${AVATAR}" alt="" style="width:32px;height:32px"></a><a href="/someone/">someone</a>
    <time datetime="2026-11-06T02:18:31.000Z">15h</time>
    <div style="height:540px;width:304px"><img src="${PICTURE}" alt="" draggable="false" style="width:304px;height:540px"></div>
  </div>
</section></body>`;
const IMAGE = '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920"><rect width="1080" height="1920" fill="#35b"/></svg>';

const context = await launchWithExtension('dist-test', { viewport: { width: 1280, height: 900 } });
await context.route(/^https:\/\/(www\.instagram\.com|scontent\.cdninstagram\.com)\//, route =>
  route.request().url().startsWith('https://www.instagram.com/')
    ? route.fulfill({ contentType: 'text/html', body: PAGE })
    : route.fulfill({ contentType: 'image/svg+xml', body: IMAGE }));
try {
  await activate(context, 'www.instagram.com');
  const page = await context.newPage();
  await page.goto(STORY);
  await page.getByTitle('Start IG Capture').click();
  await page.getByRole('button', { name: 'scan', exact: true }).click();

  const card = page.getByLabel('Open media');
  await card.first().waitFor({ timeout: 5000 });
  await page.waitForTimeout(500);
  assert.deepEqual(await card.evaluateAll(links => links.map(link => link.getAttribute('href'))), [PICTURE],
    'the story\'s picture, not its neighbour\'s or the avatar');
  assert.equal(await page.getByRole('link', { name: 'Source post ↗' }).first().getAttribute('href'), STORY);
  // The overlay's account on the story showing, not the neighbour's named first: the card's name, a profile link, and when it was posted.
  await page.getByText('@someone', { exact: true }).waitFor();
  assert.equal(await page.getByRole('link', { name: 'Profile ↗' }).first().getAttribute('href'), 'https://www.instagram.com/someone/');
  const date = await page.evaluate(() => new Date('2026-11-06T02:18:31.000Z').toLocaleDateString());
  assert.ok((await page.locator('.card').filter({ has: card.first() }).locator('.pixel-text').textContent()).includes(date), 'the story\'s date');
  // Its page is the story: there is no source to find.
  assert.equal(await page.getByRole('button', { name: 'Find source post' }).count(), 0);
  console.log('PASS: Instagram story: its picture detected for the story\'s page, not the neighbours\' or the avatar; its account and date from the overlay on it, not the neighbour\'s.');
} finally {
  await context.close();
}
