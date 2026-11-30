// The extension runs only on sites the user turns it on for (the toolbar button), which a
// test cannot click: it asks the worker directly. Pages cannot reach the worker's scope.
// The panel lives in the extension's window by default; these tests are about the panel in
// the page unless they say `home: 'window'` (browser-window.mjs moves it there itself).
export async function activate(context, host = '127.0.0.1', { home = 'page' } = {}) {
  const isExtension = worker => worker.url().startsWith('chrome-extension://');
  const worker = context.serviceWorkers().find(isExtension) ?? await context.waitForEvent('serviceworker', { predicate: isExtension });
  // A worker just started may not have run its script yet.
  for (let tries = 0; !await worker.evaluate(() => typeof globalThis.activateSite === 'function'); tries++) {
    if (tries > 50) throw new Error('the extension\'s worker never got ready');
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  // Turning a site on opens the panel; the tests keep the setting as it was (closed at
  // first, so they open the panel from the page's button), as other settings are.
  await worker.evaluate(async ([host, home]) => {
    const { panelOpen = false } = await chrome.storage.local.get('panelOpen');
    await chrome.storage.local.set({ panelHome: home });
    await globalThis.activateSite(host);
    await chrome.storage.local.set({ panelOpen });
  }, [host, home]);
  return worker;
}

/**
 * Back to a tab whose site had another tab used since: one tab of a site holds the extension at
 * a time (src/lib/siteTab.ts), and a resting one takes it back when shown, focused or pointed at.
 * Playwright has every page shown and focused at once and tells none, so the pointer does it here.
 */
export async function use(page) {
  await page.bringToFront();
  await page.mouse.move(3, 3);
  await page.mouse.move(5, 5);
}
