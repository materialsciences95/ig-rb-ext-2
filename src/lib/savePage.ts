// Saving the whole page as one self-contained HTML file, the way SingleFile does: a
// copy of the page as it is now (built by its scripts, lazy content loaded), with
// no scripts, and its stylesheets, fonts and images embedded as data: URLs.
// The gallery engine scans the page as it scrolls. What it finds that the copy
// doesn't show (full-size versions, the real files behind blob: players, items a
// virtualized gallery dropped as they scrolled away) is added at the end of the page.

import { GalleryEngine, isPixelOrUnloaded } from './GalleryEngine';
import { lazySources, offeredSizes } from './imageSizes';
import type { GalleryOptions } from './GalleryEngine';
import { loadLazyContent } from './lazyLoad';
import { cleanOrLiveDocument } from './cleanCopy';
import { articleContainer, outsideArticle } from './article';
import { isPanelHost } from '../mountPanel';
import { inertCopy, SAVED_PAGE_POLICY } from '../../packages/browser-guard/src/inertCopy';
import { Resources } from './saveResources';
import { DEFAULT_MEDIA_CHOICES, isMediaData, isPlayable, playerElement, playerFile, playerOf, pictureSources, videoElement, withPlayers } from './saveMedia';
import type { MediaChoices, Player } from './saveMedia';
import { isPictureData } from './library/export';
import { fileName } from './library/export';

export interface SavePageOptions {
  /** Scroll through the page first, so its lazy and infinite-scroll content loads. */
  loadLazy: boolean;
  /** Embed video and audio files too (up to the size limit) instead of linking them. */
  embedMedia: boolean;
  /** Which size of each picture, and what of each video and player (saveMedia.ts). */
  media?: MediaChoices;
  /** Save the page as its site rule fetches it again (siteRules.ts), not as this tab shows it. */
  clean?: boolean;
  /** A CORS proxy the clean copy is fetched through, when one is set. */
  proxy?: string;
  detection: GalleryOptions;
  /** Only the page's article (article.ts `articleContainer`), in the site's own style: Save styled article. */
  articleOnly?: boolean;
  /** Ends the scrolling early; what has loaded is saved. */
  signal?: AbortSignal;
  onProgress: (text: string) => void;
}

export interface SavedPage {
  blob: Blob;
  filename: string;
  /** Files embedded, and files that could not be fetched (they stay linked). */
  embedded: number;
  failed: number;
  /** Detected media added after the page. */
  added: number;
  /** Why the clean copy was refused, when the page as shown was saved instead. */
  refused?: string;
}

// Not part of what the page shows, or would act differently once saved.
const REMOVED_SELECTOR = [
  'script', 'noscript', 'base', 'meta[charset]', 'meta[http-equiv]',
  ...['preload', 'modulepreload', 'prefetch', 'preconnect', 'dns-prefetch'].map(rel => `link[rel~="${rel}" i]`),
  '[id^="__gallery_tw_"]', // the gallery engine's own stores
].join(', ');
const MAX_IMPORT_DEPTH = 5;
const CSS_URL = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)\s'"]*))\s*\)/gi;
const CSS_IMPORT = /@import\s+(?:url\(\s*)?(["']?)([^"')\s;]+)\1\s*\)?\s*([^;]*);/gi;

export async function savePage({ loadLazy, embedMedia, media = DEFAULT_MEDIA_CHOICES, clean, proxy, detection, articleOnly, signal, onProgress }: SavePageOptions): Promise<SavedPage> {
  const engine = new GalleryEngine(() => {});
  const detected = new Set<string>();
  const scan = () => engine.scanPage(detection).forEach(url => detected.add(url));
  let restoreScroll = () => {};
  let source = document;
  let refused: string | undefined;
  // A clean copy is the page as the site sends it: nothing is scrolled or scanned in this tab.
  // A site that refuses it (bot protection) gets the page as this tab shows it instead.
  if (clean) {
    onProgress('Fetching a clean copy');
    ({ doc: source, refused } = await cleanOrLiveDocument(location.href, proxy));
  }
  if (source === document) {
    if (loadLazy) restoreScroll = await loadLazyContent({ signal, onStep: scan, onProgress });
    else scan();
  }

  onProgress('Copying the page');
  const resources = new Resources(onProgress);
  const article = articleOnly ? articleContainer(source) : null;
  if (articleOnly && !article) throw new Error('no article found on this page');
  const copier = new PageCopier(resources, embedMedia, media, article);
  const copy = await copier.copyDocument(source);
  restoreScroll();
  const title = source.title.trim() || document.title.trim() || location.hostname;
  if (copier.articleCopy) withTitle(copier.articleCopy, title);
  // One file per image the copy shows in no size (nor left out): its largest. Not after an article.
  const extra = article ? [] : engine.groupBySize([...detected]).filter(sizes => !sizes.some(url => resources.has(url) || copier.leftOut.has(url))).map(sizes => sizes[0]);
  if (extra.length) copy.querySelector('body')?.append(detectedSection(copy.ownerDocument, extra, engine, copier));

  const savedAt = new Date();
  const header = `<!--\n Saved from: ${location.href.replace(/--/g, '%2D%2D')}\n Saved on: ${savedAt.toISOString()}\n-->`;
  const blob = await resources.assemble(`<!DOCTYPE html>\n${header}\n${copy.outerHTML}`);
  const name = fileName(document.title || location.hostname, 'page', 80);
  return { blob, filename: `${name}-${savedAt.toISOString().slice(0, 10)}.html`, embedded: resources.embedded, failed: resources.failed, added: extra.length, refused };
}

/**
 * Save styled article: the page's title (the one the file is named after) as the article's
 * heading, when the article has no <h1> of its own. A site's header (title, authors) is often
 * outside its <article> (Taylor & Francis, for one), so the copy started with the body text.
 * The site's styles for an article's h1 apply; the inline ones only make sure it reads as one.
 */
export function withTitle(article: Element, title: string): void {
  if (article.querySelector('h1')) return;
  const h1 = article.ownerDocument.createElement('h1');
  h1.textContent = title;
  h1.setAttribute('style', 'font-size:2em;line-height:1.25;font-weight:700;margin:0 0 .75em');
  article.prepend(h1);
}

/**
 * Save styled chat: the chat's messages in the site's own markup and styles. A long chat's list holds only the
 * messages near the view, so each is copied (`add`, with its pictures) while the chat is read, as it shows then;
 * `save` sets them, in order, in a copy of the page that holds only the list they were in, with what is around it
 * (its stylesheets, and the elements whose classes and themes the messages' styles hang on).
 */
export class StyledChat {
  private readonly resources: Resources;
  private readonly rows = new Map<string, Element>();
  private readonly copying: Promise<void>[] = [];
  /** The elements of the page every message read was in, innermost first. */
  private around: Element[] | null = null;

  constructor(private readonly embedMedia: boolean, onProgress: (text: string) => void, private readonly media = DEFAULT_MEDIA_CHOICES) {
    this.resources = new Resources(onProgress);
  }

  /** A message's row, copied the first time the chat's reading comes to it (its folds opened by then). */
  add(key: string, row: Element): void {
    if (this.rows.has(key)) return;
    const { copy, done } = new PageCopier(this.resources, this.embedMedia, this.media).copyPart(row);
    // A row a list placed itself (over the space kept for those it dropped) goes after the one before it.
    if (/absolute|fixed/.test(getComputedStyle(row).position)) copy.setAttribute('style', `${copy.getAttribute('style') ?? ''};${important(['position: relative', 'top: auto', 'left: auto', 'transform: none'])}`);
    this.rows.set(key, copy);
    this.copying.push(done);
    const around: Element[] = [];
    for (let parent = row.parentElement; parent; parent = parent.parentElement) around.push(parent);
    this.around = this.around?.filter(element => around.includes(element)) ?? around;
  }

  /** The saved file: the chat's messages (`chats`, each a sub-thread's after the main one's, under its title) in the page's styles. */
  async save(chats: { title?: string; keys: string[] }[]): Promise<{ blob: Blob; embedded: number; failed: number }> {
    // The innermost still in the page: a list can draw its rows in a box of their own, made anew as it scrolls.
    const list = this.around?.find(element => element.isConnected);
    if (!list) throw new Error('the chat is no longer in the page');
    const copier = new PageCopier(this.resources, this.embedMedia, this.media, list, element => element !== list && (list.contains(element) || outsideArticle(list)(element)));
    const copy = await copier.copyDocument(document);
    const listCopy = copier.articleCopy!;
    const doc = listCopy.ownerDocument;
    listCopy.replaceChildren(...chats.flatMap(({ title, keys }) => {
      const rows = keys.map(key => this.rows.get(key)).filter((row): row is Element => !!row);
      if (title === undefined) return rows;
      const heading = doc.createElement('h2');
      heading.textContent = `↳ Thread: ${title}`;
      heading.setAttribute('style', 'margin:2.5rem 0 1rem;padding-top:1rem;border-top:2px solid #8886;font:600 1rem system-ui,sans-serif');
      return [heading, ...rows];
    }));
    // The space a list kept for the messages it dropped is no longer needed: they are all in it now.
    listCopy.setAttribute('style', `${listCopy.getAttribute('style') ?? ''};${important(['height: auto', 'min-height: 0'])}`);
    await Promise.all(this.copying);
    const savedAt = new Date();
    const header = `<!--\n Saved from: ${location.href.replace(/--/g, '%2D%2D')}\n Saved on: ${savedAt.toISOString()}\n-->`;
    const blob = await this.resources.assemble(`<!DOCTYPE html>\n${header}\n${copy.outerHTML}`);
    return { blob, embedded: this.resources.embedded, failed: this.resources.failed };
  }
}

/** The media found while scrolling that the copy doesn't show, as a gallery for the end of the page. */
function detectedSection(doc: Document, urls: string[], engine: GalleryEngine, copier: PageCopier): HTMLElement {
  const section = doc.createElement('section');
  section.setAttribute('style', 'clear:both;margin:2rem 0;padding:1rem;border-top:2px solid #888;font:14px sans-serif');
  const heading = doc.createElement('h2');
  heading.textContent = `Media found while saving (${urls.length})`;
  const grid = doc.createElement('div');
  grid.setAttribute('style', 'display:flex;flex-wrap:wrap;gap:8px;align-items:flex-start');
  for (const url of urls) {
    if (engine.isVideo(url)) {
      const video = doc.createElement('video');
      video.setAttribute('controls', '');
      video.setAttribute('preload', 'none');
      video.setAttribute('src', copier.mediaUrl(url));
      const poster = engine.videoThumbnails.get(url);
      if (poster) video.setAttribute('poster', copier.resources.embed(poster));
      video.setAttribute('style', 'width:320px;max-width:100%');
      grid.append(video);
    } else {
      const link = doc.createElement('a');
      link.href = url;
      const img = doc.createElement('img');
      img.setAttribute('src', copier.resources.embed(url)); // embedded, so not lazy: there is nothing to load later
      img.setAttribute('style', 'width:320px;max-width:100%;height:auto');
      link.append(img);
      grid.append(link);
    }
  }
  section.append(heading, grid);
  return section;
}

const wrapMedia = (css: string, media: string) => media && media !== 'all' ? `@media ${media} {\n${css}\n}` : css;

/**
 * For an image not shown (a fetched copy's): of the sizes its markup offers, the smallest at least
 * 1200px wide (a column at twice its size), else the largest; none when no width is told.
 */
function sizeToEmbed(img: HTMLImageElement): string | undefined {
  const sized = offeredSizes(img).filter(size => Number.isFinite(size.width)).sort((a, b) => a.width! - b.width!);
  return (sized.find(size => size.width! >= 1200) ?? sized[sized.length - 1])?.url;
}

const clips = (shown: CSSStyleDeclaration) => /hidden|clip/.test(shown.overflowY);
const important = (fixes: string[]) => fixes.map(fix => `${fix} !important`).join(';');

/** Copies a document (and its same-origin frames and shadow roots) the way it is shown now. */
class PageCopier {
  /** Images left out of the copy (pixels, ones the page could not load): not added back at the end either. */
  readonly leftOut = new Set<string>();
  /** The article's element in the copy (Save styled article). */
  articleCopy: Element | null = null;

  private readonly leftOutOfCopy: (original: Element) => boolean;
  /** Video and sound files are embedded: asked for (Embed videos), or as the video files the saved file keeps. */
  private readonly embedMedia: boolean;

  /**
   * `article`: the page's article, when only it is copied (Save styled article). `leftOut`: the page's elements
   * not copied, when not those outside the article (Save styled chat leaves out what its list shows now too).
   */
  constructor(readonly resources: Resources, embedMedia: boolean, private readonly media: MediaChoices, private readonly article: Element | null = null,
    leftOut?: (element: Element) => boolean) {
    this.embedMedia = embedMedia || media.videos === 'file';
    // The page's elements not copied at all, so nothing of theirs is fetched.
    this.leftOutOfCopy = leftOut ?? (article ? outsideArticle(article) : () => false);
  }

  /** A copy of one element of the page (and all it holds), its files embedded as the page's are. */
  copyPart(original: Element): { copy: Element; done: Promise<void> } {
    const copy = inertCopy(original);
    return { copy, done: this.copyTree(original, copy) };
  }

  /** A video or audio file's address in the copy. */
  mediaUrl(url: string): string {
    return this.embedMedia ? this.resources.embed(url) : this.resources.link(url);
  }

  async copyDocument(doc: Document): Promise<HTMLElement> {
    // Copied into a document with no window, so the copy's images and media never load.
    const copy = inertCopy(doc.documentElement);
    await this.copyTree(doc.documentElement, copy);
    let head = copy.querySelector('head');
    if (!head) copy.prepend(head = copy.ownerDocument.createElement('head'));
    const adopted = await this.adoptedCss(doc);
    if (adopted) head.append(adopted);
    const charset = copy.ownerDocument.createElement('meta');
    charset.setAttribute('charset', 'utf-8');
    const policy = doc.createElement('meta');
    policy.setAttribute('http-equiv', 'Content-Security-Policy');
    // The saved file loads nothing from the network when opened (everything it shows is embedded): no tracker learns it was viewed.
    // Only the players it keeps playable, when asked to (saveMedia.ts), load from their sites: known once all is copied.
    policy.setAttribute('content', this.resources.later(async () => withPlayers(SAVED_PAGE_POLICY, this.resources.frames)));
    head.prepend(charset, policy);
    return copy;
  }

  /** Fix up each element of a copy from its original: both trees have the same shape. */
  private async copyTree(original: Element | ShadowRoot, copy: Element | DocumentFragment): Promise<void> {
    const originals = [...original.querySelectorAll('*')];
    const copies = [...copy.querySelectorAll('*')];
    // Checked by node type: a frame's nodes are not instances of this window's classes.
    if (original.nodeType === Node.ELEMENT_NODE) {
      originals.unshift(original as Element);
      copies.unshift(copy as Element);
    }
    // Parents come first, so what lies inside an element removed from the copy is skipped.
    const root = copy.getRootNode();
    await Promise.all(originals.map((element, at) => copies[at].getRootNode() === root && this.copyElement(element, copies[at])));
  }

  private async copyElement(original: Element, copy: Element): Promise<void> {
    if (isPanelHost(original) || copy.matches(REMOVED_SELECTOR) || this.leftOutOfCopy(original)) return copy.remove();
    if (original === this.article) this.articleCopy = copy;
    for (const { name } of [...copy.attributes]) {
      if (/^on/i.test(name)) copy.removeAttribute(name);
    }
    const style = copy.getAttribute('style');
    if (style?.includes('url(')) copy.setAttribute('style', this.cssUrls(style, original.baseURI));
    const shadow = shadowRootOf(original);
    const work: Promise<void>[] = shadow ? [this.copyShadow(shadow, copy)] : [];
    switch (original.localName) {
      case 'link': work.push(this.copyLink(original as HTMLLinkElement, copy)); break;
      case 'style': work.push(this.copyStyle(original as HTMLStyleElement, copy)); break;
      case 'img': this.copyImage(original as HTMLImageElement, copy); break;
      // The picked file is set on the <img>, <video> or <audio> itself.
      case 'source': copy.remove(); break;
      case 'video': case 'audio': this.copyMedia(original as HTMLMediaElement, copy); break;
      case 'canvas': copyCanvas(original as HTMLCanvasElement, copy); break;
      case 'input': copyInput(original as HTMLInputElement, copy); break;
      case 'textarea': copy.textContent = (original as HTMLTextAreaElement).value; break;
      case 'select': [...(original as HTMLSelectElement).options].forEach((option, at) => copy.querySelectorAll('option')[at]?.toggleAttribute('selected', option.selected)); break;
      case 'iframe': case 'frame': work.push(this.copyFrame(original as HTMLIFrameElement, copy)); break;
      // Links and form targets, made absolute (the copy has no <base>); none that would run script.
      // Links lose `ping` (a request to a tracker on each click).
      case 'a': case 'area': this.copyUrlAttribute(original, copy, original.hasAttribute('href') ? 'href' : 'xlink:href'); copy.removeAttribute('ping'); break;
      case 'form': this.copyUrlAttribute(original, copy, 'action'); break;
      case 'image': { // SVG
        const href = original.getAttribute('href') ?? original.getAttribute('xlink:href');
        if (href) copy.setAttribute(original.hasAttribute('href') ? 'href' : 'xlink:href', this.resources.embed(new URL(href, original.baseURI).href));
        break;
      }
    }
    this.unlockScroll(original, copy);
    await Promise.all(work);
  }

  /**
   * The copy has no script to give scrolling back once the page took it away: a dialog's scroll lock
   * (`overflow: hidden` or `position: fixed` on <html> or <body>), and, in a copied article, a box
   * that cuts its text off (a paywall's, a "read more"). Only a page shown has such styles to read.
   */
  private unlockScroll(original: Element, copy: Element): void {
    const view = original.ownerDocument.defaultView;
    if (!view) return;
    const root = original === original.ownerDocument.documentElement || original === original.ownerDocument.body;
    const fixes: string[] = [];
    if (root) {
      const shown = view.getComputedStyle(original);
      if (clips(shown)) fixes.push(`overflow-y: ${original.localName === 'html' ? 'auto' : 'visible'}`, 'height: auto', 'max-height: none');
      if (shown.position === 'fixed') fixes.push('position: static', 'top: auto');
    } else if (this.article && (original.contains(this.article) || (this.article.contains(original) && original.querySelector('p')))) {
      if (clips(view.getComputedStyle(original)) && original.scrollHeight > original.clientHeight + 1) fixes.push('overflow-y: visible', 'height: auto', 'max-height: none');
    }
    if (fixes.length) copy.setAttribute('style', `${copy.getAttribute('style') ?? ''};${important(fixes)}`);
  }

  private copyUrlAttribute(original: Element, copy: Element, name: string): void {
    const value = original.getAttribute(name);
    if (!value) return;
    try {
      const url = new URL(value, original.baseURI);
      if (/^(https?|mailto|tel):$/.test(url.protocol)) copy.setAttribute(name, url.href);
      else copy.removeAttribute(name);
    } catch { copy.removeAttribute(name); }
  }

  private copyImage(img: HTMLImageElement, copy: Element): void {
    // A 1×1 or unloaded image is a lazy-loading placeholder: its real address is in an attribute.
    const lazy = lazySources(img)[0];
    // A fetched copy (a clean copy) is not shown: none of its images loaded, so only its markup tells a pixel.
    const shownHere = !!img.ownerDocument.defaultView;
    const pixel = shownHere ? isPixelOrUnloaded(img) : ['width', 'height'].some(name => /^[01]$/.test(img.getAttribute(name) ?? ''));
    // Without one, a pixel or an image the page could not load is left out: saving never asks for it.
    if (!lazy && pixel) {
      this.leftOut.add(img.currentSrc || img.src);
      return copy.remove();
    }
    const shown = shownHere && img.complete && img.naturalWidth > 1 ? img.currentSrc || img.src : '';
    const src = shown || lazy || (shownHere ? img.currentSrc : sizeToEmbed(img)) || img.src;
    ['srcset', 'sizes', 'loading'].forEach(name => copy.removeAttribute(name));
    // Its largest size first (saveMedia.ts pictureSources), then the one shown when that can't be fetched.
    const inPage = src.startsWith('data:') ? src : undefined;
    const tries = [...(this.media.pictures === 'largest' ? pictureSources(img) : []), ...(inPage ? [] : [src])];
    // A larger size stands in only as a picture (a link to its "file" may answer with a viewer's page); the one shown as it is.
    if (src || tries.length) copy.setAttribute('src', this.resources.embed(tries, inPage, (data, url) => url === src || data.startsWith('data:image/')));
  }

  private copyMedia(media: HTMLMediaElement, copy: Element): void {
    const src = media.currentSrc || media.src || media.querySelector('source')?.src || '';
    // A blob: stream (from a site's own player) can't be saved; the detected list gets its file, when known.
    if (src && !src.startsWith('blob:')) copy.setAttribute('src', this.mediaUrl(src));
    else copy.removeAttribute('src');
    const poster = media.localName === 'video' && (media as HTMLVideoElement).poster;
    if (poster) copy.setAttribute('poster', this.resources.embed(poster));
    copy.setAttribute('controls', ''); // the site's own controls were scripts
    copy.removeAttribute('autoplay');
    copy.setAttribute('preload', 'none'); // a linked file is asked for only when played
  }

  private async copyLink(link: HTMLLinkElement, copy: Element): Promise<void> {
    const rel = link.relList;
    if (rel.contains('stylesheet')) {
      const css = link.sheet ? await this.sheetCss(link.sheet, link.href) : await this.fetchedCss(link.href, 0);
      const style = copy.ownerDocument.createElement('style');
      style.textContent = wrapMedia(css, link.media);
      copy.replaceWith(style);
    } else if (rel.contains('icon') || rel.contains('apple-touch-icon')) {
      copy.setAttribute('href', this.resources.embed(link.href));
    } else if (link.href) {
      copy.setAttribute('href', link.href);
    }
  }

  private async copyStyle(style: HTMLStyleElement, copy: Element): Promise<void> {
    // The rules, not the text: CSS-in-JS libraries add theirs with insertRule, leaving the element empty.
    copy.textContent = style.sheet ? await this.sheetCss(style.sheet, style.baseURI) : this.cssUrls(style.textContent ?? '', style.baseURI);
  }

  private async copyFrame(frame: HTMLIFrameElement, copy: Element): Promise<void> {
    let doc: Document | null = null;
    try { doc = frame.contentDocument; } catch { /* another origin's frame */ }
    if (doc?.documentElement) {
      copy.setAttribute('srcdoc', `<!DOCTYPE html>${(await this.copyDocument(doc)).outerHTML}`);
      copy.removeAttribute('src');
      return;
    }
    // Another site's player (YouTube, Vimeo…): its picture and link, the player itself, or its file (saveMedia.ts).
    const player = playerOf(frame);
    if (player) copy.replaceWith(await this.playerCopy(player, copy.ownerDocument));
    else if (frame.src) {
      // Another site's frame (an embed, an ad) would load live whenever the file is opened: a link to it instead.
      const link = copy.ownerDocument.createElement('a');
      link.setAttribute('href', frame.src);
      link.setAttribute('style', 'display:inline-block;padding:1em;border:1px dashed #888;font:13px sans-serif');
      link.textContent = `Embedded page: ${frame.src}`;
      copy.replaceWith(link);
    }
  }

  /** A player as the saved file keeps it: its file when asked for and found, else playable or its picture and link. */
  private async playerCopy(player: Player, doc: Document): Promise<Element> {
    const { videos } = this.media;
    if (videos === 'player' && isPlayable(player)) {
      this.resources.frames.add(new URL(player.embed).origin);
      return playerElement(doc, player, true);
    }
    // Its picture only where the file shows it: under its link, or as its file's poster.
    const poster = player.posters.length ? await this.resources.embedNow(player.posters, isPictureData) : null;
    if (videos === 'file') {
      const file = await playerFile(player);
      const data = file && await this.resources.embedNow(file, isMediaData);
      if (data) return videoElement(doc, data, poster);
    }
    return playerElement(doc, player, false, poster);
  }

  private async copyShadow(shadow: ShadowRoot, copyHost: Element): Promise<void> {
    // Declarative shadow DOM: the browser attaches it again when the saved file opens.
    const template = copyHost.ownerDocument.createElement('template');
    template.setAttribute('shadowrootmode', 'open');
    shadow.childNodes.forEach(child => template.content.append(template.content.ownerDocument.importNode(child, true)));
    await this.copyTree(shadow, template.content);
    const adopted = await this.adoptedCss(shadow);
    if (adopted) template.content.prepend(adopted);
    copyHost.prepend(template);
  }

  /** Stylesheets that scripts gave a document or shadow root (constructable stylesheets), as one <style>. */
  private async adoptedCss(root: Document | ShadowRoot): Promise<HTMLStyleElement | null> {
    const sheets = root.adoptedStyleSheets ?? [];
    if (!sheets.length) return null;
    const doc = root.nodeType === Node.DOCUMENT_NODE ? root as Document : (root as ShadowRoot).ownerDocument;
    const style = doc.createElement('style');
    style.textContent = (await Promise.all(sheets.map(sheet => this.sheetCss(sheet, doc.baseURI)))).join('\n');
    return style;
  }

  /** A stylesheet's CSS as the page has it now, its imports inlined and its files embedded. */
  private async sheetCss(sheet: CSSStyleSheet, base: string, depth = 0): Promise<string> {
    let rules: CSSRuleList | null = null;
    try { rules = sheet.cssRules; } catch { /* another origin's stylesheet: its text is fetched */ }
    if (!rules) return sheet.href ? this.fetchedCss(sheet.href, depth) : '';
    const parts = await Promise.all([...rules].map(async rule => {
      if (!('styleSheet' in rule)) return this.cssUrls(rule.cssText, base);
      const imported = rule as CSSImportRule;
      const href = new URL(imported.href, base).href;
      if (depth >= MAX_IMPORT_DEPTH) return '';
      const css = imported.styleSheet ? await this.sheetCss(imported.styleSheet, href, depth + 1) : await this.fetchedCss(href, depth + 1);
      return wrapMedia(css, imported.media.mediaText);
    }));
    return parts.join('\n');
  }

  /** A stylesheet fetched as text: its @imports go first, inlined, then its own rules. */
  private async fetchedCss(url: string, depth: number): Promise<string> {
    const text = await this.resources.text(url) ?? '';
    const imports: Promise<string>[] = [];
    const rules = text.replace(CSS_IMPORT, (_match, _quote, href: string, media: string) => {
      const absolute = new URL(href, url).href;
      if (depth < MAX_IMPORT_DEPTH) imports.push(this.fetchedCss(absolute, depth + 1).then(css => wrapMedia(css, media.trim())));
      return '';
    });
    return [...await Promise.all(imports), this.cssUrls(rules, url)].join('\n');
  }

  /** CSS with each file it references (images, fonts) embedded. */
  private cssUrls(css: string, base: string): string {
    return css.replace(CSS_URL, (match, double?: string, single?: string, bare?: string) => {
      const value = (double ?? single ?? bare ?? '').trim();
      if (!value || value.startsWith('#') || value.startsWith('data:') || this.resources.isMarker(value)) return match;
      try { return `url("${this.resources.embed(new URL(value, base).href)}")`; } catch { return match; }
    });
  }
}

/** An element's shadow root, closed ones included (content scripts may read those). */
function shadowRootOf(element: Element): ShadowRoot | null {
  if (element.shadowRoot) return element.shadowRoot;
  try { return chrome.dom?.openOrClosedShadowRoot(element as HTMLElement) ?? null; } catch { return null; }
}

/** A canvas as the image it shows (a canvas another origin drew into can't be read). */
function copyCanvas(canvas: HTMLCanvasElement, copy: Element): void {
  let data: string;
  try { data = canvas.toDataURL(); } catch { return; }
  const img = copy.ownerDocument.createElement('img');
  for (const { name, value } of copy.attributes) img.setAttribute(name, value);
  img.setAttribute('src', data);
  copy.replaceWith(img);
}

/** Form fields keep what was typed or picked, except passwords. */
function copyInput(input: HTMLInputElement, copy: Element): void {
  if (input.type === 'checkbox' || input.type === 'radio') copy.toggleAttribute('checked', input.checked);
  else if (input.type === 'password' || input.type === 'file') copy.removeAttribute('value');
  else copy.setAttribute('value', input.value);
}
