// The panel's faces: one for controls and counts, picked in the ⋯ menu, and an ornate
// copperplate script (Ballet) for titles, set large enough to spill out of their boxes.
// The files ship in the extension (fonts/, copied there by the build) and are not
// exposed to pages. The background worker reads the one in use and hands its bytes to
// the page, where it is added to the document (a shadow root can't declare fonts):
// no request goes out, and no page's Content-Security-Policy applies to bytes.
// A page can list the fonts added to it, so the family names are made up afresh on
// each page: they can't meet the page's own, and give no fixed sign of the extension.

/** A face's file in its Fontsource package. */
interface FontFile {
  package: string;
  file: string;
}

interface UiFont extends FontFile {
  label: string;
  /** How much larger than the text around it the face is set, and its smallest size in px. */
  scale: number;
  min: number;
}

export const UI_FONTS = {
  dotgothic16: { label: 'DotGothic16', package: 'dotgothic16', file: 'dotgothic16-latin-400-normal.woff2', scale: 1, min: 13 },
  'jersey-10': { label: 'Jersey 10', package: 'jersey-10', file: 'jersey-10-latin-400-normal.woff2', scale: 1.35, min: 17 },
  handjet: { label: 'Handjet', package: 'handjet', file: 'handjet-latin-400-normal.woff2', scale: 1.15, min: 15 },
  'space-grotesk': { label: 'Space Grotesk', package: 'space-grotesk', file: 'space-grotesk-latin-400-normal.woff2', scale: 1, min: 13 },
  'dm-mono': { label: 'DM Mono', package: 'dm-mono', file: 'dm-mono-latin-400-normal.woff2', scale: 0.95, min: 12 },
  'space-mono': { label: 'Space Mono', package: 'space-mono', file: 'space-mono-latin-400-normal.woff2', scale: 0.95, min: 12 },
  'syne-mono': { label: 'Syne Mono', package: 'syne-mono', file: 'syne-mono-latin-400-normal.woff2', scale: 1, min: 13 },
} satisfies Record<string, UiFont>;

export type UiFontId = keyof typeof UI_FONTS;
export const DEFAULT_UI_FONT: UiFontId = 'dotgothic16';
export const SCRIPT_FONT_ID = 'ballet';

/** Every font the extension ships, by id: the UI faces and the script. */
export const FONTS: Record<string, FontFile> = { ...UI_FONTS, [SCRIPT_FONT_ID]: { package: 'ballet', file: 'ballet-latin-400-normal.woff2' } };

/** A stored font id that is no longer offered falls back to the default. */
export const uiFont = (id: string): UiFont & { id: UiFontId } =>
  id in UI_FONTS ? { ...UI_FONTS[id as UiFontId], id: id as UiFontId } : { ...UI_FONTS[DEFAULT_UI_FONT], id: DEFAULT_UI_FONT };

const FAMILY_PREFIX = `f${Math.random().toString(36).slice(2, 10)}`;

/** The CSS family a font is added to this page under: a per-page prefix and the font's number, naming no font. */
export const fontFamily = (id: string) => `${FAMILY_PREFIX}-${Object.keys(FONTS).indexOf(id)}`;

const loading = new Map<string, Promise<void>>();

/** Add a font to this document, once; a font that can't be had leaves the fallback in place. */
export function loadFont(id: string): Promise<void> {
  let load = loading.get(id);
  if (!load) {
    load = (async () => {
      const reply: { base64?: string } | undefined = await chrome.runtime.sendMessage({ channel: 'font', id }).catch(() => undefined);
      if (!reply?.base64) return;
      const face = new FontFace(fontFamily(id), Uint8Array.from(atob(reply.base64), char => char.charCodeAt(0)), { display: 'swap' });
      document.fonts.add(face);
      await face.load();
    })().catch(() => {});
    loading.set(id, load);
  }
  return load;
}
