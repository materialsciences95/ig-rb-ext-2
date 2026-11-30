// What the panel says is readable and true: the header's count sits clear of the panel's name;
// a list the filters empty says so (and how to clear the search, or the chips: "n detected outside
// filter") instead of "scan a page"; the
// saved button counts archived items; a menu closes on Escape and stays open while a list scrolls
// under it; a group of similar images shows its cover in the extension's window too; the themes
// are offered and color the panel. Run like
// browser-smoke.mjs, after `npm run build:test`.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { activate } from './activate.mjs';
import { launchWithExtension } from '../packages/browser-guard/testing/extensionBrowser.mjs';

const PICTURE = '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"><rect width="640" height="480" fill="#6778cd"/></svg>';
// Names that number into no burst: fourteen cards, more than the panel shows at once.
const NAMES = ['alder', 'birch', 'cedar', 'dogwood', 'elm', 'fir', 'ginkgo', 'hazel', 'ivy', 'juniper', 'larch', 'maple', 'nutmeg', 'oak'];
const server = createServer((request, response) => {
  if (request.url.endsWith('.jpg')) {
    response.setHeader('Content-Type', 'image/svg+xml');
    return void response.end(PICTURE);
  }
  response.setHeader('Content-Type', 'text/html');
  response.end(request.url === '/burst'
    ? `<title>Burst</title><body>${Array.from({ length: 6 }, (_, at) => `<img src="/frame_00${at + 1}.jpg" width="320" height="240">`).join('')}</body>`
    : `<title>Trees</title><body>${NAMES.map(name => `<a href="/tree/${name}"><img src="/${name}.jpg" width="320" height="240"></a>`).join('')}</body>`);
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const base = `http://127.0.0.1:${server.address().port}`;

// Each part is checked on its own, so one that fails doesn't hide the others.
const failed = [];
const part = async (name, run) => {
  try { await run(); } catch (error) { failed.push(`${name}: ${error.message.split('\n')[0]}`); }
};
const WAIT = { timeout: 5000 };

/** Where the panel's name ends and where the header's count (the text matching `count`) starts, in `root`. */
const nameAndCount = (target, rootId, count) => target.evaluate(([rootId, count]) => {
  const root = document.getElementById(rootId).shadowRoot;
  const name = root.querySelector('.flourish').getBoundingClientRect();
  const stats = [...root.querySelectorAll('.pixel-text')].find(element => new RegExp(count).test(element.textContent));
  const range = document.createRange();
  range.selectNodeContents(stats.firstElementChild ?? stats);
  const text = range.getBoundingClientRect();
  return { nameEnds: Math.round(name.right), countStarts: Math.round(text.left), shown: Math.round(stats.getBoundingClientRect().right - text.left),
    whole: stats.scrollWidth <= stats.clientWidth, text: stats.textContent };
}, [rootId, count]);
const clearOfName = async (target, rootId, count, where) => {
  const { nameEnds, countStarts, shown, whole, text } = await nameAndCount(target, rootId, count);
  assert.ok(countStarts >= nameEnds, `${where}: the count starts at ${countStarts}px, the panel's name ends at ${nameEnds}px`);
  assert.ok(shown >= 30, `${where}: ${shown}px of the count show`);
  // All of it (deep review 4.101.0, D2: it was cut to "10 f…" at 380px).
  assert.ok(whole, `${where}: the count "${text}" is cut short`);
};

// The gallery's panel in the page.
const context = await launchWithExtension('dist-test', { viewport: { width: 1280, height: 800 } });
try {
  await activate(context);
  const page = await context.newPage();
  await page.goto(`${base}/`);
  await page.getByTitle('Open Gallery Collector').click();
  const cards = page.locator('#gallery-collector-root [data-panel] > div a[aria-label="Open media"]');
  const filter = page.getByPlaceholder('filter');
  // Nothing found yet: that is what it says.
  await page.getByText('No media found. Scan a page to collect items.').waitFor();
  await page.getByRole('button', { name: 'scan', exact: true }).click();
  await page.getByText(`${NAMES.length} found`).waitFor();

  await part('the header count', () => clearOfName(page, 'gallery-collector-root', '\\d+ found', 'the gallery panel in the page'));
  await part('the header count at 380px', async () => {
    await page.setViewportSize({ width: 380, height: 700 });
    await page.waitForTimeout(400);
    await clearOfName(page, 'gallery-collector-root', '\\d+ found', 'the gallery panel in a 380px page');
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.waitForTimeout(400);
  });

  await part('a search that matches nothing', async () => {
    await filter.fill('zzz');
    await page.getByText(`None of the ${NAMES.length} found match “zzz”.`).waitFor(WAIT);
    assert.equal(await page.getByText('No media found').count(), 0, 'not "No media found": media was found');
    // Its way out empties the field, and the cards are back.
    await page.getByRole('button', { name: 'clear filter' }).click();
    await page.getByText(`None of the ${NAMES.length} found`).waitFor({ state: 'detached', ...WAIT });
    assert.equal(await filter.inputValue(), '');
  });
  await filter.fill('');

  const videos = page.getByRole('button', { name: 'videos', exact: true });
  const sizeFilter = page.locator('#gallery-collector-root select[title^="Minimum size"]');
  await part('chips that hide everything', async () => {
    await videos.click();
    await page.getByText(`None of the ${NAMES.length} found pass the filters.`).waitFor(WAIT);
    // Its way out turns videos off, and the cards are back.
    await page.getByRole('button', { name: `${NAMES.length} detected outside filter` }).click();
    await page.getByText(`None of the ${NAMES.length} found`).waitFor({ state: 'detached', ...WAIT });
    assert.equal(await videos.getAttribute('aria-pressed'), 'false');
  });
  await part('a size filter that hides everything', async () => {
    await sizeFilter.selectOption('1920');
    await page.getByText(`None of the ${NAMES.length} found pass the filters.`).waitFor(WAIT);
    // Its way out lowers the size only as far as it must (the pictures are 640 by 480): 480px+, not any size.
    const outside = page.getByRole('button', { name: `${NAMES.length} detected outside filter` });
    assert.equal(await outside.getAttribute('title'), 'Show them: size 480px+');
    await outside.click();
    await page.getByText(`None of the ${NAMES.length} found`).waitFor({ state: 'detached', ...WAIT });
    assert.equal(await sizeFilter.inputValue(), '480');
  });
  if (await videos.getAttribute('aria-pressed') === 'true') await videos.click();
  await sizeFilter.selectOption('0');
  await page.getByText(`None of the ${NAMES.length} found`).waitFor({ state: 'detached' });

  const menuItem = page.getByRole('button', { name: 'Clear detected' });
  const menuButton = page.getByTitle('Detected media: export, clear');
  await part('a menu while the list scrolls', async () => {
    await menuButton.click();
    await menuItem.waitFor(WAIT);
    // The list scrolls itself, as it does to media just found.
    const scrolled = await page.evaluate(() => {
      const card = document.getElementById('gallery-collector-root').shadowRoot.querySelector('[aria-label="Open media"]');
      let list = card.parentElement;
      while (list && getComputedStyle(list).overflowY !== 'auto') list = list.parentElement;
      const before = list.scrollTop;
      list.scrollTop = before > 60 ? before - 60 : before + 60;
      return list.scrollTop !== before;
    });
    assert.ok(scrolled, 'the list did not scroll');
    await page.waitForTimeout(300);
    assert.equal(await menuItem.count(), 1, 'the menu closed as the list scrolled');
  });
  await part('Escape in a menu', async () => {
    // With the list at rest, so only Escape can close it; from an item in it, so the focus has somewhere to come back from.
    await page.waitForTimeout(1500);
    if (!await menuItem.count()) await menuButton.click();
    await menuItem.focus();
    await page.waitForTimeout(300);
    assert.equal(await menuItem.count(), 1, 'the menu closed before Escape');
    await page.keyboard.press('Escape');
    await menuItem.waitFor({ state: 'detached', ...WAIT });
    const focused = await page.evaluate(() => document.getElementById('gallery-collector-root').shadowRoot.activeElement?.getAttribute('title'));
    assert.equal(focused, 'Detected media: export, clear', 'the focus did not go back to the menu\'s button');
  });
  if (await menuItem.count()) await page.mouse.click(5, 5);

  await part('the saved count', async () => {
    // Three saved from the page, two from a file (which go to the archive): five saved in all.
    // One at a time: a second click before the first card redraws as saved would land on the same card.
    for (let at = 0; at < 3; at++) {
      await page.getByRole('button', { name: 'Add to Saved' }).first().click();
      await page.getByRole('button', { name: `saved ${at + 1}`, exact: true }).waitFor(WAIT);
    }
    await page.getByRole('button', { name: 'saved 3', exact: true }).click();
    await page.locator('#gallery-collector-root input[type="file"]').setInputFiles({ name: 'more.txt', mimeType: 'text/plain',
      buffer: Buffer.from(`${base}/elsewhere/one.jpg\n${base}/elsewhere/two.jpg\n`) });
    await page.getByRole('tab', { name: 'archived 2', exact: true }).waitFor(WAIT);
    await page.getByRole('tab', { name: 'saved 3', exact: true }).waitFor(WAIT);
    await page.getByRole('button', { name: 'saved 5', exact: true }).waitFor(WAIT);
    await page.getByText('Saved (5, 2 archived)').waitFor(WAIT);
  });

  await part('the panel\'s name off an open flyout', async () => {
    // Docked right, the flyouts sit on the panel's left, where its name spilled over Saved's exp and × (deep review 4.101.0, D7).
    await page.getByText(/^Saved \(/).waitFor(WAIT);
    const overlap = await page.evaluate(() => {
      const root = document.getElementById('gallery-collector-root').shadowRoot;
      const name = root.querySelector('[data-panel] > .flourish').getBoundingClientRect();
      const close = [...root.querySelectorAll('[data-panel] section.box button[title="Close"]')].map(button => button.getBoundingClientRect());
      return close.length ? close.some(box => box.right > name.left && box.left < name.right && box.bottom > name.top && box.top < name.bottom) : 'no flyout';
    });
    assert.equal(overlap, false, 'the panel\'s name lies over a flyout\'s ×');
  });

  await part('Escape closes a flyout', async () => {
    // From inside it, the focus back on its toggle; a menu open closes first (deep review 4.101.0, D9).
    const toggle = page.getByRole('button', { name: 'saved 5', exact: true });
    const flyoutTitle = page.getByText(/^Saved \(/);
    await page.getByTitle('Saved media: export, import, clear').click();
    await page.locator('#gallery-collector-root .menu').waitFor(WAIT);
    await page.waitForTimeout(300); // the menu hears keys once it has drawn
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    assert.equal(await flyoutTitle.count(), 1, 'Escape in a menu closed the flyout too');
    assert.equal(await page.locator('#gallery-collector-root .menu').count(), 0, 'Escape left the menu open');
    await page.evaluate(() => { window.escapes = 0; document.addEventListener('keydown', event => { if (event.key === 'Escape') window.escapes++; }); });
    await page.locator('#gallery-collector-root [data-panel] section.box button[title="Close"]').first().focus();
    await page.keyboard.press('Escape');
    await flyoutTitle.waitFor({ state: 'detached', ...WAIT });
    assert.equal(await page.evaluate(() => window.escapes), 0, 'the page heard the Escape that closed the flyout');
    assert.equal(await toggle.evaluate(element => element.getRootNode().activeElement === element), true, 'the focus is not back on the flyout\'s toggle');
    await toggle.click();
    await flyoutTitle.waitFor(WAIT);
  });

  await part('a menu to the keyboard and screen readers', async () => {
    // (deep review 4.101.0, D6) Its button says it opens, not that it is pressed; opened, the focus is on its
    // first action, the arrows move it; a switch says whether it is on; each × says what it does.
    const menuButton = page.getByTitle('Window: dock, size, theme, font');
    assert.equal(await menuButton.getAttribute('aria-pressed'), null);
    assert.equal(await menuButton.getAttribute('aria-expanded'), 'false');
    await menuButton.click();
    assert.equal(await menuButton.getAttribute('aria-expanded'), 'true');
    const focused = () => page.evaluate(() => document.getElementById('gallery-collector-root').shadowRoot.activeElement?.textContent);
    await page.waitForTimeout(200);
    const first = await focused();
    assert.ok(first && /panel|dock/i.test(first), `the focus is on "${first}", not the menu's first action`);
    await page.keyboard.press('ArrowDown');
    assert.notEqual(await focused(), first, 'ArrowDown did not move the focus');
    await page.keyboard.press('End');
    assert.match(await focused(), /Minimize|Restore/);
    await page.keyboard.press('Home');
    assert.equal(await focused(), first);
    assert.equal(await page.getByRole('button', { name: 'Newest at the top', exact: true }).getAttribute('aria-pressed'), 'false');
    assert.equal(await page.getByRole('button', { name: '◨ Dock right', exact: true }).getAttribute('aria-pressed'), 'true');
    await page.keyboard.press('Escape');
    await page.locator('#gallery-collector-root .menu').waitFor({ state: 'detached', ...WAIT });
    const root = page.locator('#gallery-collector-root');
    assert.equal(await root.getByRole('button', { name: 'Close the panel', exact: true }).count(), 1);
    assert.equal(await root.getByRole('button', { name: '×', exact: true }).count(), 0, 'a control is named only ×');
  });

  await part('the themes', async () => {
    // The five added in 4.49.0 are offered; one picked colors the panel and inks its name; midnight's ink is orange.
    await page.getByTitle('Window: dock, size, theme, font').click();
    const picker = page.getByLabel('Theme');
    const offered = await picker.locator('option').evaluateAll(options => options.map(option => option.value));
    for (const name of ['sky', 'citron', 'plum', 'lagoon', 'garnet']) assert.ok(offered.includes(name), `${name} is not offered`);
    const look = () => page.evaluate(() => {
      const root = document.getElementById('gallery-collector-root').shadowRoot;
      return [getComputedStyle(root.querySelector('[data-panel]')).backgroundColor, getComputedStyle(root.querySelector('.flourish')).color].join(' ');
    });
    const shows = async (name, colors) => {
      await picker.selectOption(name);
      for (let tries = 0; tries < 30 && await look() !== colors; tries++) await page.waitForTimeout(100);
      assert.equal(await look(), colors, `${name}'s panel and ink`);
    };
    await shows('plum', 'rgba(30, 18, 40, 0.97) rgb(204, 255, 0)');
    await shows('midnight', 'rgba(15, 20, 40, 0.97) rgb(255, 138, 0)');
    await picker.selectOption('gold');
    await page.keyboard.press('Escape');
  });
} finally {
  await context.close();
}

// The gallery's panel in the extension's window, on a numbered burst.
const windowed = await launchWithExtension('dist-test', { viewport: { width: 1000, height: 700 } });
try {
  await activate(windowed, '127.0.0.1', { home: 'window' });
  const page = await windowed.newPage();
  await page.goto(`${base}/burst`);
  await page.getByTitle('Open Gallery Collector').click();
  let win;
  for (let tries = 0; tries < 50 && !win; tries++) {
    win = windowed.pages().find(tab => tab.url().endsWith('/panel.html'));
    await page.waitForTimeout(100);
  }
  await page.bringToFront();
  await win.getByText(/Connecting/).waitFor({ state: 'detached' });
  await win.getByRole('button', { name: 'scan', exact: true }).click();
  await win.getByText('6 similar images').waitFor();
  await part('a group\'s cover in the window', async () => {
    const cover = win.getByLabel('Open media').first().locator('img');
    await cover.waitFor(WAIT);
    assert.match(await cover.getAttribute('src'), /frame_006\.jpg$/, 'its last picture, as in the page');
  });
  await part('the header count in the window', () => clearOfName(win, 'panel-window-root', '\\d+ found', 'the gallery panel in the window'));
  await part('the header of a narrow window', async () => {
    // The count gives way there: making room for it doesn't push the header's controls onto a second row.
    await win.setViewportSize({ width: 380, height: 700 });
    await win.waitForTimeout(300);
    const top = async button => Math.round((await button.boundingBox()).y);
    assert.equal(await top(win.getByTitle('Close', { exact: true }).first()), await top(win.getByRole('button', { name: 'scan', exact: true })), 'the close button left the header\'s first row');
    await clearOfName(win, 'panel-window-root', '\\d+ found', 'the gallery panel in a 380px window');
  });
} finally {
  await windowed.close();
  server.close();
}

// Instagram's panel: the same empty list, the same header.
const POST = 'https://www.instagram.com/p/ABC123/';
const photo = name => `https://scontent.cdninstagram.com/v/t51.29350-15/${name}_1080x1080.jpg?stp=dst-jpg&_nc_ht=scontent.cdninstagram.com`;
const instagram = await launchWithExtension('dist-test', { viewport: { width: 1280, height: 900 } });
await instagram.route(/^https:\/\/(www\.instagram\.com|scontent\.cdninstagram\.com)\//, route =>
  route.request().url().startsWith('https://www.instagram.com/')
    ? route.fulfill({ contentType: 'text/html', body: `<title>A post • Instagram</title><body><main><article>
        <header><a href="/someone/">someone</a></header>
        <div role="presentation"><img src="${photo('first')}" alt="A photo" width="600" height="600"><img src="${photo('second')}" alt="A photo" width="600" height="600"></div>
        <a href="/p/ABC123/"><time datetime="2026-10-01T10:00:00.000Z">Oct 1</time></a></article></main></body>` })
    : route.fulfill({ contentType: 'image/svg+xml', body: PICTURE }));
try {
  await activate(instagram, 'www.instagram.com');
  const page = await instagram.newPage();
  await page.goto(POST);
  await page.getByTitle('Start IG Capture').click();
  // The post's two photos, as one group (lib/igGroups.ts).
  await page.getByText('2 from one post').waitFor();
  await part('Instagram\'s header count', () => clearOfName(page, 'ig-capture-root', '\\d+ media', 'Instagram\'s panel'));
  await part('Instagram\'s search that matches nothing', async () => {
    await page.getByPlaceholder('filter').fill('zzz');
    await page.getByText('None of the 2 found match “zzz”.').waitFor(WAIT);
    await page.getByRole('button', { name: 'clear filter' }).click();
    await page.getByText('2 from one post').waitFor(WAIT);
  });
  await part('Instagram\'s videos chip that hides everything', async () => {
    await page.getByRole('button', { name: 'videos', exact: true }).click();
    await page.getByRole('button', { name: '2 detected outside filter' }).click();
    await page.getByText('2 from one post').waitFor(WAIT);
    assert.equal(await page.getByRole('button', { name: 'videos', exact: true }).getAttribute('aria-pressed'), 'false');
  });
} finally {
  await instagram.close();
}

assert.deepEqual(failed, []);
console.log('PASS: the header\'s count clear of the panel\'s name (gallery in the page and the window, Instagram); a list the filters empty says so, with a way to clear the search and an "n detected outside filter" that loosens the chips as little as it must; '
  + 'a menu stays open while the list scrolls and closes on Escape; the saved button counts archived items; a group\'s cover shows in the extension\'s window; the new themes are offered and color the panel.');
