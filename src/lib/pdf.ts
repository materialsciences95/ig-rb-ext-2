// A PDF of pictures: each page holds JPEGs placed where it says, and links. Small on purpose: the
// pictures go in as they are (DCTDecode), so a JPEG keeps every byte it had; nothing else is drawn.

/** A JPEG's measures and color components, read from its frame header; null for anything else. */
export function jpegInfo(bytes: Uint8Array): { width: number; height: number; components: number } | null {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  for (let at = 2; at + 9 < bytes.length;) {
    if (bytes[at] !== 0xff) return null;
    const marker = bytes[at + 1];
    // Fill bytes, and markers that carry no length.
    if (marker === 0xff) { at++; continue; }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { at += 2; continue; }
    const length = (bytes[at + 2] << 8) | bytes[at + 3];
    // A start of frame (SOF0–SOF15, but not DHT c4, JPG c8 or DAC cc) gives the measures.
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      const height = (bytes[at + 5] << 8) | bytes[at + 6];
      const width = (bytes[at + 7] << 8) | bytes[at + 8];
      return width && height ? { width, height, components: bytes[at + 9] } : null;
    }
    at += 2 + length;
  }
  return null;
}

/** A picture on a page, in points from its bottom left corner. */
export interface PdfImage { jpeg: Uint8Array; x: number; y: number; width: number; height: number }
/** A link on a page, its rectangle in points from the bottom left corner. */
export interface PdfLink { url: string; x: number; y: number; width: number; height: number }
export interface PdfPage { width: number; height: number; images: PdfImage[]; links?: PdfLink[] }
/** The document's properties, as a reader's "Document properties" shows them. */
export interface PdfInfo { title?: string; author?: string; subject?: string; keywords?: string; creator?: string }

/** Text as a PDF string any reader shows in full: UTF-16BE with its byte-order mark, in hex. */
const textString = (text: string) =>
  `<FEFF${Array.from({ length: text.length }, (_, at) => text.charCodeAt(at).toString(16).padStart(4, '0')).join('')}>`;

/** An address as a PDF string: ASCII only, its parentheses and backslashes escaped. */
const uriString = (url: string) =>
  `(${url.replace(/[^\x21-\x7e]/g, encodeURIComponent).replace(/[\\()]/g, char => `\\${char}`)})`;

const number = (value: number) => String(Math.round(value * 100) / 100);

/** The PDF's bytes: one page each, in the order given. */
export function buildPdf(pages: PdfPage[], info: PdfInfo = {}): Uint8Array {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  let length = 0;
  const offsets: number[] = [];
  const write = (part: string | Uint8Array) => {
    const bytes = typeof part === 'string' ? encoder.encode(part) : part;
    chunks.push(bytes);
    length += bytes.length;
  };
  // Objects are numbered as they are written; 1 is the catalog, 2 the page tree, 3 the info.
  let next = 4;
  const reserve = () => next++;
  const object = (id: number, body: string | Array<string | Uint8Array>) => {
    offsets[id] = length;
    write(`${id} 0 obj\n`);
    for (const part of typeof body === 'string' ? [body] : body) write(part);
    write('\nendobj\n');
  };

  write('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n');
  const pageIds: number[] = [];
  for (const page of pages) {
    const imageIds = page.images.map(image => {
      const id = reserve();
      const jpeg = jpegInfo(image.jpeg);
      if (!jpeg || (jpeg.components !== 1 && jpeg.components !== 3)) throw new Error('A page\'s picture is not a JPEG in gray or RGB');
      object(id, [`<< /Type /XObject /Subtype /Image /Width ${jpeg.width} /Height ${jpeg.height} /ColorSpace /${jpeg.components === 1 ? 'DeviceGray' : 'DeviceRGB'}`
        + ` /BitsPerComponent 8 /Filter /DCTDecode /Length ${image.jpeg.length} >>\nstream\n`, image.jpeg, '\nendstream']);
      return id;
    });
    const content = page.images.map((image, at) =>
      `q ${number(image.width)} 0 0 ${number(image.height)} ${number(image.x)} ${number(image.y)} cm /I${at} Do Q`).join('\n');
    const contentId = reserve();
    object(contentId, `<< /Length ${encoder.encode(content).length} >>\nstream\n${content}\nendstream`);
    const linkIds = (page.links ?? []).map(link => {
      const id = reserve();
      object(id, `<< /Type /Annot /Subtype /Link /Border [0 0 0] /Rect [${[link.x, link.y, link.x + link.width, link.y + link.height].map(number).join(' ')}]`
        + ` /A << /Type /Action /S /URI /URI ${uriString(link.url)} >> >>`);
      return id;
    });
    const pageId = reserve();
    pageIds.push(pageId);
    object(pageId, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${number(page.width)} ${number(page.height)}] /Contents ${contentId} 0 R`
      + ` /Resources << /XObject << ${imageIds.map((id, at) => `/I${at} ${id} 0 R`).join(' ')} >> >>`
      + `${linkIds.length ? ` /Annots [${linkIds.map(id => `${id} 0 R`).join(' ')}]` : ''} >>`);
  }
  object(1, '<< /Type /Catalog /Pages 2 0 R >>');
  object(2, `<< /Type /Pages /Kids [${pageIds.map(id => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`);
  const fields = { Title: info.title, Author: info.author, Subject: info.subject, Keywords: info.keywords, Creator: info.creator };
  object(3, `<< ${Object.entries(fields).filter(([, value]) => value).map(([key, value]) => `/${key} ${textString(value!)}`).join(' ')} >>`);

  const xref = length;
  write(`xref\n0 ${next}\n0000000000 65535 f \n${offsets.slice(1, next).map(offset => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}`);
  write(`trailer\n<< /Size ${next} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

  const pdf = new Uint8Array(length);
  let at = 0;
  for (const chunk of chunks) { pdf.set(chunk, at); at += chunk.length; }
  return pdf;
}
