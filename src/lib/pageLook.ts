// The page's own look, for the "page" theme: its background, text and link colors and its
// font, read from what the page already computed (no request, nothing written to the page).
// Everything read is the page's to choose, so it is only ever used as a color or a font name,
// and the theme made from it (ThemeContext.tsx pageTheme) keeps its text readable whatever it is.

export type Rgb = [number, number, number];

export interface PageLook {
  bg: Rgb;
  fg: Rgb;
  /** The color of the page's links: its accent, as far as a page tells. */
  accent: Rgb;
  /** The page's font-family list, as written. */
  font: string;
}

export const NEUTRAL_LOOK: PageLook = { bg: [255, 255, 255], fg: [24, 24, 27], accent: [0, 47, 167], font: 'system-ui, sans-serif' };

/** An opaque `rgb()`/`rgba()` color as the browser computes it; undefined for a transparent or other one. */
export function parseRgb(color: string): Rgb | undefined {
  const match = color.match(/^rgba?\(\s*(\d+(?:\.\d+)?)[,\s]+(\d+(?:\.\d+)?)[,\s]+(\d+(?:\.\d+)?)(?:\s*[,/]\s*(\d*\.?\d+%?))?\s*\)$/);
  if (!match) return undefined;
  const alpha = match[4] === undefined ? 1 : match[4].endsWith('%') ? parseFloat(match[4]) / 100 : parseFloat(match[4]);
  return alpha < 0.5 ? undefined : [Number(match[1]), Number(match[2]), Number(match[3])].map(Math.round) as Rgb;
}

const channel = (value: number) => {
  const part = value / 255;
  return part <= 0.03928 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
};
export const luminance = ([r, g, b]: Rgb) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
/** WCAG contrast ratio of two colors. */
export function contrast(a: Rgb, b: Rgb): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}
export const mix = (a: Rgb, b: Rgb, share: number): Rgb => a.map((value, at) => Math.round(value + (b[at] - value) * share)) as Rgb;
export const css = ([r, g, b]: Rgb, alpha = 1) => alpha === 1 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${alpha})`;
/** How far a color is from grey, 0 to 1. */
export const saturation = ([r, g, b]: Rgb) => (Math.max(r, g, b) - Math.min(r, g, b)) / 255;

/** `color`, moved toward `toward` until it keeps `ratio` against `on`. */
export function readable(color: Rgb, on: Rgb, toward: Rgb, ratio = 4.5): Rgb {
  for (let share = 0; share <= 1; share += 0.1) {
    const tried = mix(color, toward, share);
    if (contrast(tried, on) >= ratio) return tried;
  }
  return toward;
}

// How many links are asked for their color: the commonest is the page's accent.
const LINKS_SAMPLED = 24;
const FONT_MAX = 200;

/** The look of the page `doc` shows now. */
export function readPageLook(doc: Document): PageLook {
  const view = doc.defaultView;
  if (!view || !doc.body) return NEUTRAL_LOOK;
  const body = view.getComputedStyle(doc.body);
  const bg = parseRgb(body.backgroundColor) ?? parseRgb(view.getComputedStyle(doc.documentElement).backgroundColor) ?? NEUTRAL_LOOK.bg;
  const fg = parseRgb(body.color) ?? NEUTRAL_LOOK.fg;
  const counts = new Map<string, number>();
  // Links of words: one around a picture shows no color, and keeps the browser's own.
  const worded = [...doc.querySelectorAll('a[href]')].filter(link => !link.querySelector('img, picture, video, svg') && link.textContent?.trim());
  for (const link of worded.slice(0, LINKS_SAMPLED)) {
    const color = view.getComputedStyle(link).color;
    counts.set(color, (counts.get(color) ?? 0) + 1);
  }
  const commonest = [...counts].sort((a, b) => b[1] - a[1]).map(([color]) => parseRgb(color)).find(color => color && saturation(color) > 0.2);
  return { bg, fg, accent: commonest ?? NEUTRAL_LOOK.accent, font: body.fontFamily.slice(0, FONT_MAX) || NEUTRAL_LOOK.font };
}

const sameLook = (a: PageLook, b: PageLook) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Calls `onLook` with the page's look now, and again when it changes: the page restyles its
 * root (a dark mode switch), the system scheme flips, or the page has finished loading.
 * Returns the stop.
 */
export function watchPageLook(doc: Document, onLook: (look: PageLook) => void): () => void {
  let last: PageLook | null = null;
  let timer = 0;
  const read = () => {
    const look = readPageLook(doc);
    if (last && sameLook(last, look)) return;
    last = look;
    onLook(look);
  };
  // Restyling comes in bursts: read once it has settled.
  const soon = () => { clearTimeout(timer); timer = window.setTimeout(read, 150); };
  read();
  const observer = new MutationObserver(soon);
  for (const root of [doc.documentElement, doc.body]) if (root) observer.observe(root, { attributes: true, attributeFilter: ['class', 'style', 'data-theme', 'data-color-mode'] });
  const scheme = doc.defaultView?.matchMedia('(prefers-color-scheme: dark)');
  scheme?.addEventListener('change', soon);
  doc.defaultView?.addEventListener('load', soon);
  const settled = window.setTimeout(read, 1500);
  return () => {
    observer.disconnect();
    scheme?.removeEventListener('change', soon);
    doc.defaultView?.removeEventListener('load', soon);
    clearTimeout(timer);
    clearTimeout(settled);
  };
}
