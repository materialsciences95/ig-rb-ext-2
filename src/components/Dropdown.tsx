import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { boxOf, viewHeight, viewWidth } from '../lib/panelScale';
import { useTheme } from '../context/ThemeContext';
import { TextButton } from './Button';
import { fromPanel } from '../mountPanel';

/** One of a row of actions: `label` shown, `name` its full name (to screen readers, on hover). */
export interface DropdownChoice { label: string; name: string; onClick: () => void }

/**
 * An action; a heading over the actions that follow it, with a line of note under it; or a row of short
 * actions (`faint`: they may not apply here). `marked`: what applies to the page, with a glowing dot.
 * `checked`: an action that switches something, on (✓) or off; told to screen readers as pressed or not.
 */
export type DropdownItem =
  | { label: string; onClick: () => void; title?: string; checked?: boolean }
  | { heading: string; note?: string; marked?: boolean }
  | { choices: DropdownChoice[]; faint?: boolean; marked?: boolean };

interface DropdownProps {
  label: React.ReactNode;
  title: string;
  items: DropdownItem[];
  /** Extra controls below the items; using them keeps the menu open. */
  footer?: React.ReactNode;
  /** Underlined while closed too: something it switches is on. */
  pressed?: boolean;
  /** Called as the menu opens. */
  onOpen?: () => void;
}

const GAP = 6;

// Narrower than this from the window's left edge, a menu opens rightwards from its button.
const MENU_WIDTH = 200;

/** Where the menu sits: under its button (over it when there is more room above), not over the flyouts beside the panel. */
function menuPosition(trigger: HTMLElement): React.CSSProperties {
  const button = boxOf(trigger);
  const across = button.right > MENU_WIDTH ? { right: viewWidth() - button.right } : { left: button.left };
  return viewHeight() - button.bottom >= button.top
    ? { ...across, top: button.bottom + GAP }
    : { ...across, bottom: viewHeight() - button.top + GAP };
}

/** Text that opens a menu of actions. */
export const Dropdown: React.FC<DropdownProps> = ({ label, title, items, footer, pressed, onOpen }) => {
  const { colors } = useTheme();
  const [position, setPosition] = useState<React.CSSProperties | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  // A menu that would run off the window scrolls instead (its headings then stay inside it).
  const [fits, setFits] = useState(true);
  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!menu) return setFits(true);
    const box = menu.getBoundingClientRect();
    setFits(box.top >= 0 && box.bottom <= window.innerHeight);
  }, [position]);

  // Close on any outside click, on Escape, or when a scroll takes the button away from the menu.
  // A click in the panel is heard at the panel's root, where the path to it shows;
  // heard on the page, it only shows the panel, so there it is left to the root.
  useEffect(() => {
    if (!position) return;
    const root = ref.current!.getRootNode();
    const close = () => setPosition(null);
    const onDown = (e: Event) => {
      if (!fromPanel(e) && !e.composedPath().includes(ref.current!)) close();
    };
    // The menu hangs from its button, where it was when it opened. A list scrolling under it
    // (lists scroll themselves as media arrives) leaves the button there, and the menu open.
    const opened = ref.current!.getBoundingClientRect();
    const onScroll = () => {
      const now = ref.current!.getBoundingClientRect();
      if (now.top !== opened.top || now.left !== opened.left) close();
    };
    // Escape (the user's own) closes it, the focus back on its button; nothing else hears that press.
    const onKey = (e: Event) => {
      if (!e.isTrusted || (e as KeyboardEvent).key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      close();
      ref.current?.querySelector('button')?.focus();
    };
    document.addEventListener('mousedown', onDown);
    root.addEventListener('mousedown', onDown);
    root.addEventListener('scroll', onScroll, true);
    root.addEventListener('keydown', onKey);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('mousedown', onDown);
      root.removeEventListener('mousedown', onDown);
      root.removeEventListener('scroll', onScroll, true);
      root.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', close);
    };
  }, [position]);

  const toggle = () => {
    if (!position) onOpen?.();
    setPosition(position ? null : menuPosition(ref.current!));
  };
  // Opened, the focus goes to its first action; the arrows, Home and End move it among them.
  useEffect(() => {
    if (position) menuRef.current?.querySelector<HTMLElement>('.menu__item')?.focus({ preventScroll: true });
  }, [!!position]);
  const step = (event: React.KeyboardEvent) => {
    const actions = [...menuRef.current!.querySelectorAll<HTMLElement>('.menu__item')];
    const at = actions.indexOf(event.target as HTMLElement);
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: actions.length - 1 }[event.key];
    if (at < 0 || to === undefined) return;
    event.preventDefault();
    actions[(to + actions.length) % actions.length].focus();
  };
  // A column for ✓ where any action switches something, so the labels line up.
  const checks = items.some(item => 'checked' in item && item.checked !== undefined);

  return (
    <div ref={ref} style={{ flexShrink: 0 }}>
      <TextButton onClick={toggle} title={title} pressed={pressed} expanded={!!position}>{label}</TextButton>
      {position && (
        // Not scrolled while it fits, so its headings can spill past its edge.
        <div ref={menuRef} className="menu box" style={{ position: 'fixed', ...position, minWidth: 190, padding: '4px 0',
          ...(fits ? {} : { maxHeight: viewHeight() - 2 * GAP, overflowY: 'auto', top: GAP, bottom: undefined }),
          background: colors.panelBg, color: colors.textPrimary, zIndex: 20 }} onKeyDown={step}>
          {items.map((item, at) => 'heading' in item ? (
            <React.Fragment key={item.heading}>
              <div className="menu__heading">{item.heading}</div>
              {item.note && <div className="menu__note">{item.marked && <span className="glow-dot" aria-hidden="true" />}{item.note}</div>}
            </React.Fragment>
          ) : 'choices' in item ? (
            <div key={at} className={item.marked ? 'menu__choices menu__choices--marked' : 'menu__choices'} style={item.faint ? { opacity: 0.6 } : undefined}>
              {item.choices.map(choice => (
                <button key={choice.name} className="menu__item" aria-label={choice.name} title={choice.name} onClick={() => { choice.onClick(); setPosition(null); }}>
                  <span className="menu__label">{choice.label}</span>
                </button>
              ))}
            </div>
          ) : (
            <button key={item.label} className="menu__item" title={item.title} aria-pressed={item.checked} onClick={() => { item.onClick(); setPosition(null); }}>
              {checks && <span aria-hidden="true" style={{ display: 'inline-block', width: '1.4em' }}>{item.checked ? '✓' : ''}</span>}
              <span className="menu__label">{item.label}</span>
            </button>
          ))}
          {footer}
        </div>
      )}
    </div>
  );
};
