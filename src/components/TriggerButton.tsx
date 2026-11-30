import React from 'react';
import { usePageTop } from '../lib/pageTop';

interface TriggerButtonProps {
  onClick: () => void;
  title?: string;
  /** Quick actions, shown above the button while it is hovered or has the keyboard's focus. */
  children?: React.ReactNode;
  /** Shown above the button while it isn't hovered (the quick action that applies to the page). */
  hint?: React.ReactNode;
  /** Shown beside the button, e.g. what a quick action is doing. */
  aside?: React.ReactNode;
}

// The button is a thick pixel line with a few bumps: each step is one column, raised
// (-1), level (0) or lowered (1) by a pixel.
const BUMPS = [0, 0, -1, -1, 0, 0, 1, 0, 0, -1, 0, 0, 0, 1, 1, 0];
const PIXEL = 4;
// The way to the page's top, in the same pixels at half their size, left of the button: each row
// is its columns filled, from the tip down. Its padding keeps a target as large as the button's.
const ARROW = ['...##...', '..####..', '.######.', '########', '...##...', '...##...', '...##...'];
const ARROW_PIXEL = 2;

// The quick actions stay this long after the pointer leaves, so it can cross to them.
const LEAVE_MS = 400;

export const TriggerButton: React.FC<TriggerButtonProps> = ({ onClick, title = 'Start IG Capture', children, hint, aside }) => {
  const [isHovered, setIsHovered] = React.useState(false);
  const leaving = React.useRef(0);
  const enter = () => { clearTimeout(leaving.current); setIsHovered(true); };
  const leave = () => { leaving.current = window.setTimeout(() => setIsHovered(false), LEAVE_MS); };
  React.useEffect(() => () => clearTimeout(leaving.current), []);
  // The keyboard's way to them: focus on the button (or on one of them) shows them, focus gone
  // elsewhere hides them, and Escape (the user's own) hides them with the focus back on the button.
  const trigger = React.useRef<HTMLButtonElement>(null);
  const escaped = React.useRef(false);
  const focus = () => { if (!escaped.current) enter(); };
  const pointerIn = React.useRef(false);
  const blur = (event: React.FocusEvent) => {
    if (!pointerIn.current && !event.currentTarget.contains(event.relatedTarget as Node | null)) { clearTimeout(leaving.current); setIsHovered(false); }
  };
  const key = (event: React.KeyboardEvent) => {
    if (!event.nativeEvent.isTrusted || event.key !== 'Escape' || !isHovered) return;
    event.stopPropagation();
    clearTimeout(leaving.current);
    setIsHovered(false);
    escaped.current = true;
    trigger.current?.focus();
    escaped.current = false;
  };
  const toTop = usePageTop();

  return (
    <div
      onMouseEnter={() => { pointerIn.current = true; enter(); }}
      onMouseLeave={() => { pointerIn.current = false; leave(); }}
      onFocus={focus}
      onBlur={blur}
      onKeyDown={key}
      // Only the button, its quick actions and the status take clicks: the gaps between them are the page's.
      style={{ position: 'fixed', bottom: '20px', right: '20px', display: 'flex', alignItems: 'flex-end', gap: '14px', pointerEvents: 'none' }}
    >
      {aside}
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '10px' }}>
        {isHovered ? children : hint}
        <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          {toTop && (
            <button className="trigger trigger--top" style={{ pointerEvents: 'auto' }} onClick={toTop} title="To the top of the page" aria-label="To the top of the page">
              <svg className="trigger__line" width={ARROW[0].length * ARROW_PIXEL} height={ARROW.length * ARROW_PIXEL} viewBox={`0 0 ${ARROW[0].length} ${ARROW.length}`} shapeRendering="crispEdges" aria-hidden>
                {ARROW.flatMap((row, y) => [...row].map((cell, x) => cell === '#' && <rect key={`${x},${y}`} x={x} y={y} width={1.02} height={1.02} fill="currentColor" />))}
              </svg>
            </button>
          )}
          <button ref={trigger} className="trigger" style={{ pointerEvents: 'auto' }} onClick={onClick} title={title} aria-label={title}>
            <svg className="trigger__line" width={BUMPS.length * PIXEL} height={5 * PIXEL} viewBox={`0 0 ${BUMPS.length} 5`} shapeRendering="crispEdges" aria-hidden>
              {BUMPS.map((bump, column) => <rect key={column} x={column} y={1 + bump} width={1.02} height={3} fill="currentColor" />)}
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
};
