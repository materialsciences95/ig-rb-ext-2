// The size everything of the extension's is drawn at (⋯ → Size): smaller where a page's own
// elements are large and the panel would cover them, larger where the page is zoomed out.
// mountPanel.tsx sets it as a CSS `zoom` around the whole app, so a length inside is that many
// times as long on the screen. What the browser reports (the window's size, an element's box,
// the pointer) is in screen pixels: whatever places or sizes something from those asks here.

import { uiValue } from './uiState';

/** The sizes offered, as shares of the designed size. */
export const PANEL_SCALES = [0.6, 0.7, 0.8, 0.9, 1, 1.15, 1.3, 1.5, 1.75, 2];

/** The size chosen: one of those offered, else (anything else stored) the designed size. */
export const panelScale = (): number => PANEL_SCALES.includes(uiValue('panelScale')) ? uiValue('panelScale') : 1;

/** A length the browser reported, in the app's own pixels. */
export const scaled = (length: number): number => length / panelScale();

/** The window's inner size. */
export const viewWidth = (): number => scaled(window.innerWidth);
export const viewHeight = (): number => scaled(window.innerHeight);

/** Where an element is in the window. */
export function boxOf(element: Element): { left: number; top: number; right: number; bottom: number; width: number; height: number } {
  const { left, top, right, bottom, width, height } = element.getBoundingClientRect();
  return { left: scaled(left), top: scaled(top), right: scaled(right), bottom: scaled(bottom), width: scaled(width), height: scaled(height) };
}
