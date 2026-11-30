import React, { useLayoutEffect, useRef, useState } from 'react';
import { useTheme } from '../context/ThemeContext';
import { useUiState } from '../lib/uiState';
import { SCROLL_FILL } from './Layout';

// Closer to the end than this counts as being at it.
const END_MARGIN = 50;
// How long the list must stop changing (media arriving, cards taking their size) before it glides to the end.
const SETTLE_MS = 600;

/**
 * A scrolling list pinned to the end where newly detected media arrives: the
 * bottom, or the top when newest come first (an option, `listNewestFirst`; the
 * caller orders the children). Scrolling away lets go; the arrow, shown while it
 * is let go, goes back to the end and pins it again.
 *
 * Pinned to the bottom, the list holds still while media arrives, then glides to
 * the bottom once nothing has changed for a moment, rather than jumping with every
 * card. Pinned to the top, it stays there and new media lands in view.
 */
export function PinnedList({ children }: { children: React.ReactNode }) {
  const { colors } = useTheme();
  const [newestFirst] = useUiState('listNewestFirst');
  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [pinned, setPinned] = useState(true);
  const lastTop = useRef(0);

  useLayoutEffect(() => {
    const list = scrollRef.current;
    if (!pinned || !list) return;
    if (newestFirst) {
      list.scrollTop = 0;
      lastTop.current = 0;
      return;
    }
    let timer = 0;
    list.scrollTop = list.scrollHeight; // at once on showing or pinning; gliding after
    // A user may scroll before the browser delivers the scroll event above. Record
    // the real starting point now so that first upward scroll releases the pin.
    lastTop.current = list.scrollTop;
    const glide = () => list.scrollTo({ top: list.scrollHeight, behavior: 'smooth' });
    const observer = new ResizeObserver(() => {
      clearTimeout(timer);
      timer = window.setTimeout(glide, SETTLE_MS);
    });
    observer.observe(list);
    observer.observe(contentRef.current!);
    return () => {
      observer.disconnect();
      clearTimeout(timer);
    };
  }, [pinned, newestFirst]);

  // Only the user scrolling away lets go: content growing, or the glide, must not.
  const trackScroll = () => {
    const list = scrollRef.current;
    if (!list) return;
    const atEnd = newestFirst ? list.scrollTop < END_MARGIN : list.scrollHeight - list.scrollTop - list.clientHeight < END_MARGIN;
    const away = newestFirst ? list.scrollTop > lastTop.current : list.scrollTop < lastTop.current;
    if (atEnd || away) setPinned(atEnd);
    lastTop.current = list.scrollTop;
  };

  // Wheel and touch intent arrive before the resulting scroll event. Release the
  // automatic end pin immediately, so a pending smooth glide cannot pull the list
  // away from where the user is trying to go.
  const releaseForWheel = (event: React.WheelEvent) => {
    const away = newestFirst ? event.deltaY > 0 : event.deltaY < 0;
    if (away) setPinned(false);
  };

  const end = newestFirst ? 'top' : 'bottom';
  return <div style={{ ...SCROLL_FILL, overflowY: 'hidden', position: 'relative', display: 'flex', flexDirection: 'column' }}>
    <div ref={scrollRef} onScroll={trackScroll} onWheel={releaseForWheel} onTouchStart={() => setPinned(false)} style={SCROLL_FILL}>
      {/* Pinned to the top, media added above must push the rest down; let go, the browser keeps what is read in place. */}
      <div ref={contentRef} style={{ padding: 8, display: 'flex', flexDirection: 'column', gap: 6, overflowAnchor: newestFirst && pinned ? 'none' : 'auto' }}>{children}</div>
    </div>
    {!pinned && <button onClick={() => {
      scrollRef.current?.scrollTo({ top: newestFirst ? 0 : scrollRef.current.scrollHeight, behavior: 'smooth' });
      setPinned(true);
    }} title={`Go to the ${end} and stay there as new media is detected`} aria-label={`Skip to ${end}`}
      className="box pixel-text" style={{ position: 'absolute', right: 18, [end]: 12, padding: '2px 8px', cursor: 'pointer',
        background: colors.panelBg, color: colors.textPrimary, fontSize: 12 }}>
      {newestFirst ? '↑' : '↓'} newest
    </button>}
  </div>;
}
