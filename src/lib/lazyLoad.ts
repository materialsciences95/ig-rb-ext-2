// Getting a page to load what it only loads on demand: native lazy images, images
// that lazy-loading scripts show once scrolled to, and the rest of an infinite-scroll
// gallery, which arrives each time the page is scrolled to its end.

export interface LazyLoadOptions {
  signal?: AbortSignal;
  /** Runs after each scroll step, once the page has settled (a virtualized gallery drops what scrolled away). */
  onStep?: () => void;
  onProgress?: (text: string) => void;
}

// After a step the page counts as settled once its images have loaded and nothing
// changed for this long, or after the step's maximum.
const QUIET_MS = 400;
const STEP_MAX_MS = 3000;
// At the end, how long the page gets to add more before it counts as fully loaded.
const END_WAIT_MS = 2500;
// A gallery that never ends is cut off after this long.
const MAX_DURATION_MS = 10 * 60 * 1000;
// A container that scrolls this much further than it shows holds the page's content.
const MIN_SCROLL_RANGE = 200;

/**
 * Scroll the page (or the container its content scrolls in) to its end, step by
 * step, until no more content arrives. Leaves the page where it ended; call the
 * returned function to scroll back to where it was.
 */
export async function loadLazyContent({ signal, onStep, onProgress }: LazyLoadOptions = {}): Promise<() => void> {
  const scroller = findScroller();
  const startTop = scroller.scrollTop;
  const started = Date.now();
  const atEnd = () => scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2;
  let steps = 0;
  scroller.scrollTop = 0;
  while (!signal?.aborted && Date.now() - started < MAX_DURATION_MS) {
    loadImagesEagerly();
    await settle(STEP_MAX_MS, signal);
    onStep?.();
    if (atEnd()) {
      const height = scroller.scrollHeight;
      await waitFor(() => scroller.scrollHeight > height, END_WAIT_MS, signal);
      if (scroller.scrollHeight <= height) break;
    }
    scroller.scrollTop += Math.max(1, scroller.clientHeight * 0.8);
    onProgress?.(`Scrolling: screen ${++steps}, page ${Math.round(scroller.scrollHeight / scroller.clientHeight)} screens long`);
  }
  return () => { scroller.scrollTop = startTop; };
}

/** The page's own scrolling element, or the largest container that scrolls when the page itself doesn't. */
function findScroller(): Element {
  const root = document.scrollingElement ?? document.documentElement;
  if (root.scrollHeight - root.clientHeight >= MIN_SCROLL_RANGE) return root;
  let best = root;
  let bestArea = 0;
  for (const element of document.body.querySelectorAll('*')) {
    if (element.scrollHeight - element.clientHeight < MIN_SCROLL_RANGE) continue;
    if (!/auto|scroll|overlay/.test(getComputedStyle(element).overflowY)) continue;
    const area = element.clientWidth * element.clientHeight;
    if (area > bestArea) [best, bestArea] = [element, area];
  }
  return best;
}

/** Native lazy images load only near the viewport; asked to load now, they all do. */
function loadImagesEagerly(): void {
  document.querySelectorAll<HTMLImageElement>('img[loading="lazy"]').forEach(img => { img.loading = 'eager'; });
}

/** Resolves once the page's images have loaded and its DOM has stopped changing, or after `maxMs`. */
async function settle(maxMs: number, signal?: AbortSignal): Promise<void> {
  let lastChange = Date.now();
  const observer = new MutationObserver(() => { lastChange = Date.now(); });
  observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'srcset', 'style', 'class'] });
  try {
    await waitFor(() => Date.now() - lastChange >= QUIET_MS && [...document.images].every(img => img.complete), maxMs, signal);
  } finally {
    observer.disconnect();
  }
}

/** Resolves when `done` holds (checked every 100ms), after `maxMs`, or when aborted. */
function waitFor(done: () => boolean, maxMs: number, signal?: AbortSignal): Promise<void> {
  const until = Date.now() + maxMs;
  return new Promise(resolve => {
    const check = () => (done() || signal?.aborted || Date.now() >= until) ? resolve() : setTimeout(check, 100);
    setTimeout(check, 100);
  });
}
