// The sizes a site offers of one image: its srcset, its <picture>'s sources, and the
// addresses a lazy loader keeps. The gallery scan (GalleryEngine.ts) finds them all and
// the detected list shows them as one entry, largest first; the thumbnail overlay's +
// saves the largest.

// Attributes where lazy-loading scripts keep an image's real address until it is shown.
const LAZY_SOURCE_ATTRIBUTES = ['data-src', 'data-original', 'data-lazy', 'data-lazy-src', 'data-fullsize', 'data-full', 'data-full-src'];
// Of those, the ones naming the full-size file.
const FULL_SIZE_ATTRIBUTES = new Set(['data-fullsize', 'data-full', 'data-full-src']);
// And where they keep its srcset.
const LAZY_SRCSET_ATTRIBUTES = ['data-srcset', 'data-lazy-srcset'];

export interface ImageSize {
  url: string;
  /**
   * Its width in pixels as the site tells it: a srcset's 800w, or 2x the width the image
   * is shown at. Infinity for a full-size file of unknown width; none when nothing tells.
   */
  width?: number;
}

interface SrcsetCandidate {
  url: string;
  width?: number;
  density?: number;
}

/**
 * A srcset's candidates, resolved against `base`: each URL with its width (800w) or
 * pixel density (2x) descriptor. A URL may hold commas (…/w_400,h_300/…).
 */
export function srcsetCandidates(srcset: string, base: string): SrcsetCandidate[] {
  const candidates: SrcsetCandidate[] = [];
  let rest = srcset;
  for (;;) {
    rest = rest.replace(/^[\s,]+/, '');
    if (!rest) return candidates;
    let url = rest.match(/^\S+/)![0];
    rest = rest.slice(url.length);
    // A URL ending in a comma has no descriptor; otherwise the descriptor runs to the next comma.
    let descriptor = '';
    if (url.endsWith(',')) url = url.replace(/,+$/, '');
    else {
      descriptor = rest.match(/^[^,]*/)![0];
      rest = rest.slice(descriptor.length);
    }
    if (!URL.canParse(url, base)) continue;
    const width = descriptor.match(/(\d+)w\b/)?.[1];
    const density = descriptor.match(/(\d*\.?\d+)x\b/)?.[1];
    candidates.push({ url: new URL(url, base).href, ...(width ? { width: Number(width) } : {}), ...(density ? { density: Number(density) } : {}) });
  }
}

/** The addresses an image's lazy-loading attributes hold, absolute. */
export const lazySources = (img: HTMLImageElement): string[] => LAZY_SOURCE_ATTRIBUTES
  .map(name => img.getAttribute(name)?.trim())
  .filter((value): value is string => !!value && URL.canParse(value, img.baseURI)) // a malformed one is no address
  .map(value => new URL(value, img.baseURI).href);

/**
 * The sizes a site offers of the image an <img> shows, each with its width where the
 * site tells it: its srcset and its <picture>'s sources (a lazy loader's data-srcset
 * too), the addresses a lazy loader keeps, and its own address. A placeholder it shows
 * until a lazy loader puts the real image in is not one of them.
 */
export function offeredSizes(img: HTMLImageElement): ImageSize[] {
  const sizes = new Map<string, number | undefined>();
  const add = (url: string, width?: number) => {
    if (!/^https?:/.test(url)) return;
    const known = sizes.get(url);
    sizes.set(url, known === undefined ? width : width === undefined ? known : Math.max(known, width));
  };
  // A density (2x) is of the width the image is shown at.
  const shownWidth = img.width;
  const sources = img.parentElement instanceof HTMLPictureElement ? [...img.parentElement.querySelectorAll('source')] : [];
  const candidates = [img, ...sources]
    .flatMap(element => ['srcset', ...LAZY_SRCSET_ATTRIBUTES].map(name => element.getAttribute(name) ?? ''))
    .flatMap(srcset => srcsetCandidates(srcset, img.baseURI));
  for (const { url, width, density = 1 } of candidates) add(url, width ?? (density * shownWidth || undefined));
  for (const name of LAZY_SOURCE_ATTRIBUTES) {
    const value = img.getAttribute(name)?.trim();
    if (value && URL.canParse(value, img.baseURI)) add(new URL(value, img.baseURI).href, FULL_SIZE_ATTRIBUTES.has(name) ? Infinity : undefined);
  }
  const lazyLoaded = [...LAZY_SOURCE_ATTRIBUTES, ...LAZY_SRCSET_ATTRIBUTES].some(name => img.hasAttribute(name));
  if (img.src && (!lazyLoaded || sizes.has(img.src))) {
    // Without a 1x or a width among the candidates, the image's own address is its 1x.
    const isOneX = !candidates.some(({ width, density = 1 }) => width !== undefined || density === 1);
    add(img.src, isOneX ? shownWidth || undefined : undefined);
  }
  return [...sizes].map(([url, width]) => ({ url, ...(width !== undefined ? { width } : {}) }));
}

/** The largest of an image's sizes whose width the site tells, if any. */
export function largestSize(img: HTMLImageElement): ImageSize | undefined {
  return offeredSizes(img).reduce<ImageSize | undefined>((largest, size) =>
    size.width !== undefined && size.width > (largest?.width ?? 0) ? size : largest, undefined);
}

type Sized = { mediaUrl: string; sizeGroup?: string; sizeRank?: number; width?: number; height?: number };

/** Its pixels, once measured (a card's or a size's own load: the `dimensions` action). */
const pixelsOf = ({ width, height }: Sized) => width && height ? width * height : undefined;

/**
 * An image's sizes, largest first: in the order of the widths the site tells (`sizeRank`),
 * then those measured ordered by their pixels among the places they hold. A size whose width
 * the site doesn't tell (a full-size guess, a lazy loader's link) ranks last until measured,
 * and is often the largest; one not measured yet keeps its place.
 */
function largestFirst<T extends Sized>(sizes: T[]): T[] {
  const ranked = [...sizes].sort((a, b) => (a.sizeRank ?? 0) - (b.sizeRank ?? 0));
  const measured = ranked.filter(size => pixelsOf(size) !== undefined).sort((a, b) => pixelsOf(b)! - pixelsOf(a)!);
  return ranked.map(size => pixelsOf(size) === undefined ? size : measured.shift()!);
}

/**
 * Detected items by image: the sizes of one (those sharing a `sizeGroup`, see
 * GalleryEngine.groupBySize) together, largest first (`largestFirst`), where the first of
 * them was detected. An item on its own is an image in one size.
 */
export function groupSizes<T extends Sized>(items: T[]): T[][] {
  const images = new Map<string, T[]>();
  for (const item of items) {
    // A group is named after its largest size, so that item joins it even before it is told so.
    const key = item.sizeGroup ?? item.mediaUrl;
    const sizes = images.get(key);
    if (sizes) sizes.push(item);
    else images.set(key, [item]);
  }
  return [...images.values()].map(largestFirst);
}
