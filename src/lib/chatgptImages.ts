// ChatGPT's pictures (GalleryEngine.scanChatGpt). ChatGPT serves the pictures it shows (search
// results, its image viewer) from images.openai.com at addresses with no file extension, which the
// generic scan doesn't take for images. Its image viewer is a dialog (a portal at the end of the
// page) with the picture at full size (`?purpose=fullsize`), its alt naming it, and a link under
// it to the page it came from. Its diagrams are SVGs written into their addresses (`diagrams`).

import { pictureData } from './chat/markdown';

export const isChatGptHost = (host = location.hostname) => /(^|\.)chatgpt\.com$|^chat\.openai\.com$/i.test(host);

/** Whether a URL is one of ChatGPT's pictures: everything images.openai.com serves is one. */
export const isChatGptImage = (url: string) => /^https:\/\/images\.openai\.com\//i.test(url);

export interface ViewerImage {
  img: HTMLImageElement;
  url: string;
  /** The page the picture came from: the viewer's one link to another site. */
  page?: string;
  title?: string;
}

/** A page's address without the mark ChatGPT adds to the links it gives (`utm_source=chatgpt.com`). */
export function sourcePage(href: string): string {
  if (!URL.canParse(href)) return href;
  const url = new URL(href);
  if (url.searchParams.get('utm_source') === 'chatgpt.com') url.searchParams.delete('utm_source');
  return url.href;
}

/** The page a viewer's links lead to, when they all lead to one page (not ChatGPT's own). */
function linkedPage(dialog: Element): string | undefined {
  const pages = new Set([...dialog.querySelectorAll<HTMLAnchorElement>('a[href]')]
    .map(a => a.href)
    .filter(href => /^https?:\/\//i.test(href) && new URL(href).hostname !== location.hostname)
    .map(sourcePage));
  return pages.size === 1 ? [...pages][0] : undefined;
}

/**
 * The picture each open image viewer shows: the largest of ChatGPT's pictures in a dialog that
 * is no link's (the source link's icon is one), with the page it came from and its alt as its title.
 */
export function viewerImages(): ViewerImage[] {
  return [...document.querySelectorAll('[role="dialog"]')].flatMap(dialog => {
    const area = (img: HTMLImageElement) => { const { width, height } = img.getBoundingClientRect(); return width * height; };
    const [img] = [...dialog.querySelectorAll('img')]
      .filter(img => isChatGptImage(img.currentSrc || img.src) && !img.closest('a') && area(img) > 0)
      .sort((a, b) => area(b) - area(a));
    if (!img) return [];
    const page = linkedPage(dialog);
    const title = img.alt.replace(/\s+/g, ' ').trim();
    return [{ img, url: img.currentSrc || img.src, ...(page ? { page } : {}), ...(title ? { title } : {}) }];
  });
}

// ChatGPT draws a diagram as an <img> of an SVG written into its address (`data:image/svg+xml,…`), in a box
// with its caption under it. The largest a diagram's raster may be, kept in the library (a few times a photo's address).
const MAX_DIAGRAM_DATA = 512 * 1024;
const isSvgData = (url: string) => /^data:image\/svg\+xml[;,]/i.test(url);

export interface Diagram {
  img: HTMLImageElement;
  /** The diagram as a raster (`pictureData`): an SVG is never kept as itself, as it can carry script. */
  url: string;
  title: string;
}

/** Each diagram in the chat, as a raster of what the page shows (no request), titled by its caption (else its alt). */
export function diagrams(): Diagram[] {
  return [...document.querySelectorAll<HTMLImageElement>('[data-d-component="box"] img')].flatMap(img => {
    if (!isSvgData(img.currentSrc || img.src)) return [];
    const url = pictureData(img);
    if (!url || url.length > MAX_DIAGRAM_DATA) return [];
    const box = img.closest('[data-d-component="box"]')!;
    const caption = box.querySelector('[data-d-component="caption"]')?.textContent ?? '';
    const title = (caption || img.alt).replace(/\s+/g, ' ').trim() || 'ChatGPT diagram';
    return [{ img, url, title }];
  });
}
