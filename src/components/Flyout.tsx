import React, { useEffect, useRef } from 'react';
import { useTheme } from '../context/ThemeContext';
import { TextButton } from './Button';
import { useFlyoutArrow, usePanelMove } from './PanelShell';

/** The flyouts open, in the order they opened, each by the root (page's shadow root, or window) it is in. */
const open: { root: Document | ShadowRoot }[] = [];

interface FlyoutProps {
  title: React.ReactNode;
  /** Controls in the flyout's header, for what it shows. */
  actions?: React.ReactNode;
  onClose: () => void;
  /** Fills the flyout; style it with `SCROLL_FILL` so it scrolls on its own. */
  children: React.ReactNode;
}

/**
 * A window beside the panel (see PanelShell's `side`) that stays open until closed;
 * dragging its header moves the panel, as the panel's own header does.
 * Its title is a flourish that spills over its top edge, onto the page and its neighbours.
 */
export function Flyout({ title, actions, onClose, children }: FlyoutProps) {
  const { colors } = useTheme();
  const move = usePanelMove();
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  // Escape (the user's own, heard in the panel's root) closes the flyout opened last, the focus back on
  // what opened it, its toggle; not while a menu is open, which Escape closes first, nor from a field (deep review 4.101.0, D9).
  useEffect(() => {
    const root = ref.current!.getRootNode() as Document | ShadowRoot;
    const opener = root.activeElement as HTMLElement | null;
    const me = { root };
    open.push(me);
    const onKey = (event: Event) => {
      if (!event.isTrusted || (event as KeyboardEvent).key !== 'Escape' || event.defaultPrevented) return;
      if (open.filter(flyout => flyout.root === root).pop() !== me || root.querySelector('.menu')) return;
      // In a field, Escape is the field's (the filter's empties it).
      if ((event.composedPath()[0] as Element).closest?.('input, textarea, select')) return;
      // Heard here, not by the page too (a site's own Escape would close its post or dialog).
      event.preventDefault();
      event.stopPropagation();
      close.current();
      if (opener?.isConnected) opener.focus();
    };
    root.addEventListener('keydown', onKey);
    return () => {
      root.removeEventListener('keydown', onKey);
      open.splice(open.indexOf(me), 1);
    };
  }, []);
  return <div ref={ref} style={{ flex: '1 1 0', minHeight: 0, minWidth: 0, position: 'relative', display: 'flex' }}>
    <span className="flourish" style={{ top: -12, left: -18, fontSize: 40 }}>{title}</span>
    <section className="box" style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden', pointerEvents: 'auto',
      background: colors.panelBg, color: colors.textPrimary }}>
      <div onMouseDown={move ?? undefined}
        style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'flex-end', gap: 12, padding: '7px 10px 5px', borderBottom: `1px solid ${colors.headerBorder}`, flexShrink: 0,
          ...move && { userSelect: 'none', cursor: 'grab' } }}>
        {actions}
        <TextButton onClick={onClose} title="Close" label="Close this flyout">×</TextButton>
      </div>
      {children}
    </section>
  </div>;
}

interface FlyoutToggleProps {
  open: boolean;
  onToggle: () => void;
  title: string;
  /** Marks the toggle, e.g. when what its flyout shows needs attention. */
  alert?: boolean;
  /** While open, show an arrow pointing to the flyout. */
  pointsToFlyout?: boolean;
  children: React.ReactNode;
}

/**
 * The text that opens and closes a flyout; underlined while open, with an arrow to where the
 * flyout sits, so it isn't taken for another (`pointsToFlyout`).
 */
export function FlyoutToggle({ open, onToggle, title, alert, pointsToFlyout, children }: FlyoutToggleProps) {
  const { colors } = useTheme();
  const arrow = useFlyoutArrow();
  return <TextButton onClick={onToggle} title={title} pressed={open} style={alert ? { color: colors.dangerColor } : undefined}>
    {children}
    {open && pointsToFlyout && <span data-flyout-arrow aria-hidden> {arrow}</span>}
  </TextButton>;
}
