import React, { createContext, useContext, useLayoutEffect, useRef, useState } from 'react';
import { useUiState } from '../lib/uiState';
import type { PanelDock } from '../lib/uiState';
import { PanelRim } from './PanelRim';
import { LinkQueue } from './LinkQueue';
import { UndoRow } from './Undo';
import { Flyout } from './Flyout';
import { THEME_NAMES, useTheme } from '../context/ThemeContext';
import { UI_FONTS, uiFont } from '../lib/fonts';
import { PANEL_SCALES, boxOf, panelScale, scaled, viewHeight, viewWidth } from '../lib/panelScale';
import { useExtensionWindowWidth, useInExtensionWindow } from '../lib/panelWindow';
import type { UiFontId } from '../lib/fonts';
import type { ThemeName } from '../context/ThemeContext';
import { actionOpensPopup } from '../../packages/browser-guard/src/browsers';
import { TextButton } from './Button';
import { Dropdown } from './Dropdown';
import type { DropdownItem } from './Dropdown';

const MARGIN = 12;
const MIN_WIDTH = 280;
const WINDOW_MIN_WIDTH = 200;
const MIN_HEIGHT = 160;
// Flyouts (the `side` column) sit this wide beside the panel, this far from it.
const SIDE_WIDTH = 360;
const SIDE_GAP = 8;
const DOCKS: [PanelDock, string][] = [['right', '◨ Dock right'], ['left', '◧ Dock left'], ['bottom', '⬓ Dock bottom'], ['float', '❐ Floating']];

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));

/** A side or corner of the window, by compass direction. */
type Edge = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

// Docked panels resize from the sides facing the page; floating ones from every side.
const RESIZE_EDGES: Record<PanelDock, Edge[]> = {
  right: ['w', 's', 'sw'],
  left: ['e', 's', 'se'],
  bottom: ['n'],
  float: ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'],
};
// With no background the edges can't be seen, and would take the page's clicks: one visible grip resizes instead.
const CLEAR_GRIP: Record<PanelDock, Edge> = { right: 'sw', left: 'se', bottom: 'n', float: 'se' };
const EDGE = 6;
const CORNER = 14;
const CURSORS: Record<Edge, string> = { n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize', ne: 'nesw-resize', sw: 'nesw-resize', nw: 'nwse-resize', se: 'nwse-resize' };

/** Invisible grab area along an edge or in a corner of the window. */
function handleStyle(edge: Edge): React.CSSProperties {
  const corner = edge.length === 2;
  const style: React.CSSProperties = { position: 'absolute', zIndex: corner ? 11 : 10, cursor: CURSORS[edge] };
  if (edge.includes('n')) style.top = 0;
  if (edge.includes('s')) style.bottom = 0;
  if (edge.includes('w')) style.left = 0;
  if (edge.includes('e')) style.right = 0;
  if (corner) return { ...style, width: CORNER, height: CORNER };
  return edge === 'n' || edge === 's'
    ? { ...style, left: 0, right: 0, height: EDGE }
    : { ...style, top: 0, bottom: 0, width: EDGE };
}

/** Lets a flyout's header move the panel it sits beside; null where the panel can't be moved. */
const PanelMoveContext = createContext<((e: React.MouseEvent) => void) | null>(null);
export const usePanelMove = () => useContext(PanelMoveContext);

/** Which way the flyouts sit from the panel, as an arrow: a flyout's toggle points to it while it is open. */
const FlyoutArrowContext = createContext<'←' | '→' | '↓'>('→');
export const useFlyoutArrow = () => useContext(FlyoutArrowContext);

// The header's own padding on the left; the room it always keeps for the panel's name (the name
// is wider: controls may sit under its end, the count may not); the gap from the name to the count.
const HEADER_PAD = 12;
const NAME_ROOM = 52;
const NAME_GAP = 8;
// The gap between the header's controls.
const HEADER_GAP = 10;

/** An element's width, kept current: the script face loads after the first paint, and sets wider. */
function useWidth(ref: React.RefObject<HTMLElement>): number {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => setWidth(element.offsetWidth);
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    measure();
    return () => observer.disconnect();
  }, [ref]);
  return width;
}

interface PanelShellProps {
  /** The panel's name, set as a flourish too big for the header. */
  icon: string;
  /** Shown as the header's tooltip. */
  title: string;
  stats: React.ReactNode;
  /** Panel-specific header controls. */
  actions: React.ReactNode;
  menuItems?: DropdownItem[];
  /** Pinned below the scrolling body. */
  footer?: React.ReactNode;
  /** Open flyouts, stacked in a column beside the panel on the side facing the page. */
  side?: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
}

/** Moves the panel into the extension's own window (true), or back into the page (false); see background.ts. */
const panelWindow = (open: boolean) => void chrome.runtime.sendMessage({ channel: 'panel-window', open }).catch(() => {});

/**
 * The window both panels share: one-row header, menu, docking (right, left,
 * bottom or floating) or a window of its own, resizing, minimizing and
 * transparency. Layout settings are shared, so both panels always look and sit the same.
 */
export const PanelShell: React.FC<PanelShellProps> = ({ icon, title, stats, actions, menuItems = [], footer, side, onClose, children }) => {
  const { colors, theme, setTheme, glass } = useTheme();
  const [dock, setDock] = useUiState('panelDock');
  const [width, setWidth] = useUiState('panelWidth');
  const [height, setHeight] = useUiState('panelHeight');
  const [pos, setPos] = useUiState('panelPos');
  // In the extension's window the panel fills it: no docking, moving, resizing, minimizing or fading there.
  const inWindow = useInExtensionWindow();
  const [, setScale] = useUiState('panelScale');
  const windowWidth = useExtensionWindowWidth();
  const [fades, setTransparent] = useUiState('panelTransparent');
  const [clear, setClear] = useUiState('panelClear');
  const [folded, setMinimized] = useUiState('panelMinimized');
  const transparent = fades && !inWindow;
  const minimized = folded && !inWindow;
  const [font, setFont] = useUiState('uiFont');
  const [newestFirst, setNewestFirst] = useUiState('listNewestFirst');
  const [dragging, setDragging] = useState(false);
  const [hovered, setHovered] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  // ⋯ → Queue: the queue of links as a flyout beside the panel, with the others.
  const [queueInPanel, setQueueInPanel] = useUiState('queueInPanel');
  const queueFlyout = queueInPanel && <Flyout title="Queue" onClose={() => setQueueInPanel(false)}><LinkQueue embedded /></Flyout>;
  const sideOpen = !minimized && (React.Children.toArray(side).length > 0 || queueInPanel);

  /** Follow the mouse until release. Updates during the drag stay in this tab; `onUp` persists the result. */
  const trackDrag = (e: React.MouseEvent, onMove: (dx: number, dy: number) => void, onUp: () => void) => {
    e.preventDefault();
    setDragging(true);
    const startX = e.clientX;
    const startY = e.clientY;
    const move = (ev: MouseEvent) => onMove(scaled(ev.clientX - startX), scaled(ev.clientY - startY));
    const up = () => {
      setDragging(false);
      onUp();
      document.removeEventListener('mousemove', move);
      document.removeEventListener('mouseup', up);
    };
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', up);
  };

  const maxWidth = viewWidth() - 2 * MARGIN;
  const maxHeight = viewHeight() - 2 * MARGIN;
  const shownWidth = clamp(width, MIN_WIDTH, maxWidth);
  const shownHeight = clamp(height, MIN_HEIGHT, maxHeight);
  const x = clamp(pos.x, 0, viewWidth() - shownWidth);
  const y = clamp(pos.y, 0, viewHeight() - 48);

  // Dragging a west or north edge of a floating window also moves it, so the opposite edge stays put.
  const startResize = (edge: Edge) => (e: React.MouseEvent) => {
    let next = { w: shownWidth, h: shownHeight, x, y };
    trackDrag(e, (dx, dy) => {
      const w = clamp(edge.includes('e') ? shownWidth + dx : edge.includes('w') ? shownWidth - dx : shownWidth, MIN_WIDTH, maxWidth);
      const h = clamp(edge.includes('s') ? shownHeight + dy : edge.includes('n') ? shownHeight - dy : shownHeight, MIN_HEIGHT, maxHeight);
      next = {
        w,
        h,
        x: dock === 'float' && edge.includes('w') ? x + shownWidth - w : x,
        y: dock === 'float' && edge.includes('n') ? y + shownHeight - h : y,
      };
      setWidth(w, false);
      setHeight(h, false);
      if (dock === 'float') setPos({ x: next.x, y: next.y }, false);
    }, () => {
      setWidth(next.w);
      setHeight(next.h);
      if (dock === 'float') setPos({ x: next.x, y: next.y });
    });
  };

  // Dragging the header moves the panel, undocking it into a floating window.
  const startMove = (e: React.MouseEvent) => {
    if (inWindow || e.button !== 0 || (e.target as HTMLElement).closest('button, select, input')) return;
    const rect = boxOf(rootRef.current!);
    const [clientX, clientY] = [scaled(e.clientX), scaled(e.clientY)];
    const grabX = Math.min(clientX - rect.left, shownWidth - 60);
    const grabY = clientY - rect.top;
    let next = pos;
    let moved = false;
    trackDrag(e, (dx, dy) => {
      if (!moved && Math.abs(dx) + Math.abs(dy) < 5) return;
      if (!moved) setDock('float', false);
      moved = true;
      next = { x: clientX + dx - grabX, y: clientY + dy - grabY };
      setPos(next, false);
    }, () => {
      if (!moved) return;
      setDock('float');
      setPos(next);
    });
  };

  // A fixed height lets the lists inside share it and scroll on their own, instead of the whole body.
  const bodyHeight = minimized ? undefined : shownHeight;
  const placement: Record<PanelDock, React.CSSProperties> = {
    right: { top: MARGIN, right: MARGIN, width: shownWidth, height: bodyHeight },
    left: { top: MARGIN, left: MARGIN, width: shownWidth, height: bodyHeight },
    bottom: { left: MARGIN, right: MARGIN, bottom: MARGIN, height: bodyHeight },
    float: { left: x, top: y, width: shownWidth, height: bodyHeight && Math.min(bodyHeight, viewHeight() - y - MARGIN) },
  };

  // The flyout column moves with the panel, on its side nearer the page's middle. (Docked at the
  // bottom, the panel and its open flyouts share the strip instead, as in the extension's window.)
  const sideOnRight = dock === 'left' || (dock === 'float' && x + shownWidth / 2 < viewWidth() / 2);
  const sidePlacement: React.CSSProperties = { top: 0, height: '100%', flexDirection: 'column', width: clamp(viewWidth() - shownWidth - 3 * MARGIN, MIN_WIDTH, SIDE_WIDTH),
    [sideOnRight ? 'left' : 'right']: `calc(100% + ${SIDE_GAP}px)` };
  const strip = !inWindow && dock === 'bottom';
  // In the extension's window the flyouts sit beside the panel once it is wide enough, below it before.
  const sideBySide = scaled(windowWidth ?? 0) >= 2 * MIN_WIDTH + 3 * MARGIN;
  const flyoutArrow = inWindow ? (sideBySide ? '→' : '↓') : strip || sideOnRight ? '→' : '←';
  const flyouts = <PanelMoveContext.Provider value={inWindow ? null : startMove}>{side}{queueFlyout}</PanelMoveContext.Provider>;
  // The panel's name spills over the header from the left: the count starts where the name ends,
  // not under it. Where the header has no room for that, the count is cut short or left out.
  const name = useRef<HTMLSpanElement>(null);
  // With the flyouts on its left it starts at the panel's edge, off their exp and × (deep review 4.101.0, D7).
  const flyoutsLeft = sideOpen && !inWindow && !strip && !sideOnRight;
  const nameLeft = inWindow ? -8 : flyoutsLeft ? 0 : -40;
  const countLeft = Math.max(0, nameLeft + useWidth(name) + NAME_GAP - HEADER_PAD - NAME_ROOM);
  // Where the header's first row has no room for the whole count, it takes a line of its own under
  // it rather than being cut to "1…" (deep review 4.101.0, D2). The room is what the count and the
  // space after it take in that row; with the count below, the space alone, less the gap the count would bring back.
  const statsBox = useRef<HTMLDivElement>(null);
  const statsText = useRef<HTMLSpanElement>(null);
  const headerRoom = useRef<HTMLSpanElement>(null);
  const [boxWidth, textWidth, roomWidth] = [useWidth(statsBox), useWidth(statsText), useWidth(headerRoom)];
  const [statsBelow, setStatsBelow] = useState(false);
  useLayoutEffect(() => {
    const room = statsBelow ? roomWidth - HEADER_GAP : roomWidth + boxWidth;
    // A few pixels more to come back up: widths are rounded, and the count mustn't jump between rows at the edge.
    if (room > 0) setStatsBelow(NAME_ROOM + countLeft + textWidth + (statsBelow ? 3 : 0) > room);
  }, [boxWidth, textWidth, roomWidth, countLeft, statsBelow]);

  const menu: DropdownItem[] = [
    ...menuItems,
    ...inWindow
      ? actionOpensPopup() ? [] : [{ label: '⧈ Back into the page', onClick: () => panelWindow(false) }]
      : [
        ...DOCKS.map(([value, label]) => ({ label, checked: value === dock, onClick: () => setDock(value) })),
        // A window of the extension's own, which no site can reach or cover; it stays open across pages.
        // (Not in the popup build: no window there, the toolbar button opens the panel.)
        ...actionOpensPopup() ? [] : [{ label: '⧉ Open in new window', onClick: () => panelWindow(true) }],
        { label: 'Transparent when idle', checked: transparent, onClick: () => setTransparent(!transparent) },
      ],
    { label: 'No background', checked: clear, onClick: () => setClear(!clear) },
    { label: 'Newest at the top', checked: newestFirst, onClick: () => setNewestFirst(!newestFirst) },
    { label: 'Queue', checked: queueInPanel, onClick: () => setQueueInPanel(!queueInPanel) },
    ...inWindow ? [] : [{ label: `${minimized ? 'Restore' : 'Minimize'} (double-click header)`, onClick: () => setMinimized(!minimized) }],
  ];
  const picker = (label: string, value: string, options: [string, string][], onChange: (value: string) => void) => (
    <label className="menu__field" style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
      <span className="script-text" style={{ color: colors.textMuted, width: 52 }}>{label}</span>
      <select className="control" value={value} onChange={e => onChange(e.target.value)} style={{ flex: 1 }}>
        {options.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select>
    </label>
  );
  const appearance = (
    <div style={{ borderTop: `1px solid ${colors.headerBorder}`, marginTop: 4, paddingTop: 2 }}>
      {picker('Theme', theme, THEME_NAMES.map(name => [name, name]), name => setTheme(name as ThemeName))}
      {picker('Size', String(panelScale()), PANEL_SCALES.map(size => [String(size), `${Math.round(size * 100)}%`]), size => setScale(Number(size)))}
      {picker('Font', uiFont(font).id, Object.entries(UI_FONTS).map(([id, { label }]) => [id, label]), id => setFont(id as UiFontId))}
    </div>
  );

  const panel = (
    <div
      ref={rootRef}
      data-panel
      className="box"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        position: 'fixed',
        ...inWindow ? { position: 'relative', flex: `1 1 ${WINDOW_MIN_WIDTH}px`, minHeight: 0, minWidth: 0, overflow: 'hidden' }
          : strip ? { position: 'relative', flex: '1 1 0', minWidth: 0 } : placement[dock],
        display: 'flex',
        flexDirection: 'column',
        background: colors.panelBg,
        color: colors.textPrimary,
        colorScheme: colors.scheme,
        // Transparent mode fades the whole window until the mouse is over it.
        opacity: transparent && !hovered && !dragging ? 0.4 : 1,
        transition: dragging ? 'opacity 0.2s' : 'opacity 0.2s, width 0.2s, height 0.2s',
        pointerEvents: 'auto',
        zIndex: 2147483647,
      }}
    >
      {/* The page theme's rim (not with no background, which has no panel to rim). */}
      {glass && !clear && <PanelRim />}
      {/* The name spills over the page; the oversized watermark stays inside the panel's hit area. */}
      <span ref={name} className="flourish" style={{ top: -12, left: nameLeft, fontSize: 52 }}>{icon}</span>
      {!minimized && <span className="watermark-clip" aria-hidden>
        <span className="flourish flourish--behind" style={{ bottom: -40, right: -24, fontSize: 170 }}>{icon}</span>
      </span>}
      {sideOpen && !inWindow && !strip && (
        // Only the flyouts take clicks: the gaps between them are the page's.
        <div style={{ position: 'absolute', ...sidePlacement, display: 'flex', gap: SIDE_GAP, pointerEvents: 'none' }}>
          {flyouts}
        </div>
      )}
      {!minimized && !inWindow && (clear ? [CLEAR_GRIP[dock]] : RESIZE_EDGES[dock]).map(edge => <div key={edge} onMouseDown={startResize(edge)}
        data-resize-grip={clear || undefined} title={clear ? 'Resize panel' : undefined} style={clear && edge === 'n' ? { ...handleStyle(edge), right: 'auto', left: 8, width: 40 } : handleStyle(edge)} />)}
      {/* With no background the header's empty space is the page's: this bar moves the panel. */}
      {clear && !inWindow && <div data-drag-handle onMouseDown={startMove} title="Drag panel"
        style={{ position: 'absolute', top: 1, left: '50%', transform: 'translateX(-50%)', width: 64, height: 7, zIndex: 12, cursor: dragging ? 'grabbing' : 'grab' }} />}
      <div
        onMouseDown={startMove}
        onDoubleClick={e => !inWindow && !(e.target as HTMLElement).closest('button') && setMinimized(!minimized)}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: HEADER_GAP,
          flexWrap: inWindow || statsBelow ? 'wrap' : 'nowrap',
          padding: '6px 10px 5px 12px',
          borderBottom: minimized ? 'none' : `1px solid ${colors.headerBorder}`,
          flexShrink: 0,
          userSelect: 'none',
          cursor: inWindow ? 'default' : dragging ? 'grabbing' : 'grab',
        }}
      >
        <div ref={statsBox} className="pixel-text" title={`${title} · v${chrome.runtime.getManifest().version}`}
          style={{ flex: '1 1 0', minWidth: 0, paddingLeft: NAME_ROOM + countLeft, fontSize: '11px', color: colors.textMuted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
            ...statsBelow && { order: 1, flexBasis: '100%', marginTop: -4 } }}>
          <span ref={statsText} style={{ display: 'inline-block' }}>{stats}</span>
        </div>
        <span ref={headerRoom} style={{ flex: 1, minWidth: 0 }} />
        {actions}
        <Dropdown label="⋯" title="Window: dock, size, theme, font" items={menu} footer={appearance} />
        <TextButton onClick={onClose} title="Close" label="Close the panel">×</TextButton>
      </div>
      {!minimized && (
        <>
          {/* Lists scroll themselves; this only scrolls when the window is too small for their minimum heights. */}
          <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column' }}>
            <FlyoutArrowContext.Provider value={flyoutArrow}>{children}</FlyoutArrowContext.Provider>
          </div>
          {/* "Removed · undo" for a few seconds after ×, remove or unblock (Undo.tsx). */}
          <UndoRow place="panel" />
          {footer}
        </>
      )}
    </div>
  );
  if (strip) {
    // Only the panel and the flyouts take clicks: the gaps between them are the page's.
    return <div style={{ position: 'fixed', ...placement.bottom, display: 'flex', gap: MARGIN, pointerEvents: 'none', zIndex: 2147483647 }}>
      {panel}
      {!minimized && <div className="flyouts" style={{ flex: '1 1 0', minWidth: 0, display: 'flex', flexDirection: 'row', gap: SIDE_GAP }}>{flyouts}</div>}
    </div>;
  }
  if (!inWindow) return panel;
  // In a narrow extension window the panel stays on top and flyouts stack below it;
  // once widened enough for both minimum widths they sit side by side (sideBySide).
  return <div style={{ position: 'absolute', inset: MARGIN, display: 'flex', flexDirection: sideBySide ? 'row' : 'column', gap: MARGIN, overflow: 'hidden' }}>
    {panel}
    {!minimized && <div className="flyouts" style={{ flex: `1 1 ${sideBySide ? MIN_WIDTH : WINDOW_MIN_WIDTH}px`, minHeight: 0, minWidth: 0, display: 'flex', flexDirection: 'column', gap: SIDE_GAP }}>{flyouts}</div>}
  </div>;
};

interface ScanToggleProps {
  onScan: () => void;
  auto: boolean;
  onToggleAuto: () => void;
}

/** Scan once, and auto scan on/off (underlined while on). */
export const ScanToggle: React.FC<ScanToggleProps> = ({ onScan, auto, onToggleAuto }) => <>
  <TextButton onClick={onScan} title="Scan now">scan</TextButton>
  <TextButton onClick={onToggleAuto} title={auto ? 'Stop auto scan' : 'Start auto scan'} pressed={auto}>auto</TextButton>
</>;
