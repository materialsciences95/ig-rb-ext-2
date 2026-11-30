// The way back to the top of a long page (the arrow beside the on-page button). What scrolls is
// the page itself or, on pages that keep it still and scroll a part of it (a chat's messages, a
// reader's column), that part: the one last scrolled that fills most of the screen.
import { useEffect, useState } from 'react';

// Scrolled this far down, the top is worth a button.
const FAR_PX = 600;

const pageScroller = () => document.scrollingElement ?? document.documentElement;
/** Whether an element is what the page scrolls as a whole: the page itself, or a part at least half the screen each way. */
const scrollsThePage = (element: Element) =>
  element === pageScroller() || (element.clientWidth >= window.innerWidth / 2 && element.clientHeight >= window.innerHeight / 2);

/** How to scroll back to the page's top, while it is scrolled far down; else null. */
export function usePageTop(): (() => void) | null {
  const [scrolled, setScrolled] = useState<Element | null>(null);
  useEffect(() => {
    let frame = 0;
    const look = (element: Element) => setScrolled(current => element.scrollTop > FAR_PX ? element : current === element ? null : current);
    // Scroll events don't bubble: caught on their way down. The panel's own lists come as its zero-size host.
    const onScroll = (event: Event) => {
      const element = event.target instanceof Element ? event.target : pageScroller();
      if (!scrollsThePage(element)) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => look(element));
    };
    look(pageScroller()); // a page loaded, or shown again, already scrolled
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('scroll', onScroll, { capture: true });
    };
  }, []);
  if (!scrolled) return null;
  return () => {
    // At once, whatever the page's own scroll-behavior. A part the page has since replaced: the page itself.
    (scrolled.isConnected ? scrolled : pageScroller()).scrollTo({ top: 0, behavior: 'instant' });
    setScrolled(null);
  };
}
