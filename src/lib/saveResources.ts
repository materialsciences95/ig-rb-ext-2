// The files a saved file embeds (Save page, Save styled article and chat, Save chat): each fetched
// once, a few at a time, standing in the copy as a marker until the file is assembled, so the
// saved HTML and its files are never joined into one huge string. Moved out of savePage.ts so the
// chat exports embed the same way (saveMedia.ts picks what to embed).

import { reachableFrom } from '../../packages/browser-guard/src/localNetwork';

// Same as the background worker's limit: larger files stay linked.
const MAX_RESOURCE_BYTES = 40 * 1024 * 1024;
const CONCURRENT_FETCHES = 6;

export class Resources {
  private readonly marker = `sfres${Math.random().toString(36).slice(2)}_`;
  private readonly entries: { fallback: string; data: Promise<string | null> }[] = [];
  private readonly ids = new Map<string, number>();
  private readonly known = new Set<string>();
  private readonly linked = new Set<string>();
  private readonly pieces: (() => Promise<string>)[] = [];
  private running = 0;
  private readonly waiting: (() => void)[] = [];
  /** The origins of the players a saved file keeps playable (saveMedia.ts): its policy lets them load. */
  readonly frames = new Set<string>();
  embedded = 0;
  failed = 0;

  constructor(private readonly onProgress: (text: string) => void = () => {}) {}

  /**
   * A marker that becomes the first of `urls` that can be fetched, as a data: URL, in the saved file (the
   * largest size of a picture first, then the one shown). When none can be: `fallback` (the pixels the page
   * showed), else the first address, linked. `accept`: what a fetched file must be to stand in the file (a
   * picture of a chat's must be a raster picture, not whatever type the server says).
   */
  embed(urls: string | string[], fallback?: string, accept: (data: string, url: string) => boolean = () => true): string {
    const tries = [...new Set([urls].flat().filter(Boolean))];
    if (!tries.length) return fallback ?? '';
    if (tries[0].startsWith('data:')) return tries[0];
    const key = tries.join(' ');
    let id = this.ids.get(key);
    if (id === undefined) {
      id = this.entries.length;
      this.ids.set(key, id);
      tries.forEach(url => this.known.add(url));
      this.entries.push({ fallback: fallback ?? tries[0], data: this.firstFetched(tries, accept).then(data => this.counted(data)) });
    }
    return `${this.marker}${id}_`;
  }

  /** A marker for text worked out only if the saved file holds the marker (a player asked of yt-dlp), when it is assembled. */
  later(piece: () => Promise<string>): string {
    this.pieces.push(piece);
    return `${this.marker}p${this.pieces.length - 1}_`;
  }

  /** Note that the copy shows `url`, linked rather than embedded. */
  link(url: string): string {
    this.linked.add(url);
    return url;
  }

  has(url: string): boolean {
    return this.known.has(url) || this.linked.has(url);
  }

  isMarker(value: string): boolean {
    return value.startsWith(this.marker);
  }

  /** A stylesheet's text. */
  async text(url: string): Promise<string | null> {
    const data = await this.limited(() => fetchDataUrl(url));
    return data && new TextDecoder().decode(Uint8Array.from(atob(data.slice(data.indexOf(',') + 1)), char => char.charCodeAt(0)));
  }

  /** The saved file: `html` with each marker replaced by what it stands for (its file, or what it falls back to). */
  async assemble(html: string, type = 'text/html'): Promise<Blob> {
    const later = new RegExp(`${this.marker}p(\\d+)_`, 'g');
    const asked = [...new Set([...html.matchAll(later)].map(match => Number(match[1])))];
    const pieces = new Map(await Promise.all(asked.map(async at => [at, await this.pieces[at]().catch(() => '')] as const)));
    const text = html.replace(later, (_marker, at: string) => pieces.get(Number(at)) ?? '');
    const data = await Promise.all(this.entries.map(entry => entry.data));
    const parts = text.split(new RegExp(`${this.marker}(\\d+)_`));
    return new Blob(parts.map((part, at) => at % 2 ? data[+part] ?? this.entries[+part].fallback : part), { type });
  }

  /** `embed`, its file fetched now: the marker, or null when none of `urls` can be (the caller shows something else). */
  async embedNow(urls: string | string[], accept?: (data: string, url: string) => boolean): Promise<string | null> {
    const marker = this.embed(urls, undefined, accept);
    if (!this.isMarker(marker)) return marker || null;
    return await this.entries[Number(marker.slice(this.marker.length, -1))].data ? marker : null;
  }

  private async firstFetched(urls: string[], accept: (data: string, url: string) => boolean): Promise<string | null> {
    for (const url of urls) {
      const data = await this.limited(() => fetchDataUrl(url)).catch(() => null);
      if (data && accept(data, url)) return data;
    }
    return null;
  }

  private counted(data: string | null): string | null {
    if (data) this.embedded++;
    else this.failed++;
    this.onProgress(`Embedding files: ${this.embedded + this.failed} of ${this.entries.length}`);
    return data;
  }

  private async limited<T>(task: () => Promise<T>): Promise<T> {
    if (this.running >= CONCURRENT_FETCHES) await new Promise<void>(resolve => this.waiting.push(resolve));
    this.running++;
    try {
      return await task();
    } finally {
      this.running--;
      this.waiting.shift()?.();
    }
  }
}

/**
 * A file as a data: URL, or null when it can't be fetched. The page's own files
 * (and its blob: URLs) are fetched here, with its cookies; other origins' by the
 * background worker, else here when they allow it (CORS), which sends the page as
 * referrer; never an address the page couldn't reach (the local network, from a public page). Other origins never get cookies: they would be third-party cookies,
 * which tracker blocking withholds from them.
 */
async function fetchDataUrl(url: string): Promise<string | null> {
  let local: boolean;
  try { local = url.startsWith('blob:') || new URL(url).origin === location.origin; } catch { return null; }
  if (local) return fetchInPage(url);
  const reply: { type?: string; base64?: string } | undefined =
    // (None where there is no worker to ask: a page the library is tested in.)
    await Promise.resolve().then(() => chrome.runtime.sendMessage({ channel: 'fetch-resource', url })).catch(() => undefined);
  if (reply?.base64 !== undefined) return `data:${mimeType(reply.type)};base64,${reply.base64}`;
  // What the worker refused (the local network, for a public page) isn't asked from here instead.
  return reachableFrom(url, location.href) ? fetchInPage(url) : null;
}

async function fetchInPage(url: string): Promise<string | null> {
  try {
    const response = await fetch(url); // cookies only for the page's own origin
    if (!response.ok) return null;
    const blob = await response.blob();
    if (blob.size > MAX_RESOURCE_BYTES) return null;
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(`data:${mimeType(blob.type)};base64,${(reader.result as string).split(',')[1] ?? ''}`);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

/** A Content-Type's media type, safe to write into a data: URL. */
const mimeType = (type = '') => /^[\w.+-]+\/[\w.+-]+$/.test(type.split(';')[0].trim()) ? type.split(';')[0].trim() : 'application/octet-stream';
