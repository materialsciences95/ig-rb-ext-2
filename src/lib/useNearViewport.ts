import { useEffect, useState } from 'react';
import type { RefObject } from 'react';

// How far from the screen a card counts as near: its media loads before it scrolls in, and is
// let go once it is further. `scrollMargin` extends the lists' own scroll boxes too (Chrome 120+),
// which `rootMargin` alone doesn't: a card in a scrolled list would load only once in view.
const MARGIN = '600px';

// One observer shared by every card, watching each for as long as it is mounted.
const callbacks = new Map<Element, (near: boolean) => void>();
let observer: IntersectionObserver | null = null;

function watch(element: Element, onChange: (near: boolean) => void): () => void {
  observer ??= new IntersectionObserver(entries => {
    for (const entry of entries) callbacks.get(entry.target)?.(entry.isIntersecting);
  }, { rootMargin: MARGIN, scrollMargin: MARGIN } as IntersectionObserverInit);
  callbacks.set(element, onChange);
  observer.observe(element);
  return () => {
    callbacks.delete(element);
    observer?.unobserve(element);
  };
}

/**
 * True while the element is within reach of the screen, false once it is far off again. A card
 * shows its media only while near, so a long list (the saved list scrolled end to end) holds the
 * pictures around the screen, not every one it ever showed: decoded, a large image is tens of MB.
 */
export function useNearViewport(ref: RefObject<Element>): boolean {
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    return watch(ref.current, setNear);
  }, [ref]);
  return near;
}
