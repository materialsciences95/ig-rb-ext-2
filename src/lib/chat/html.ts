// A rendered chat message as clean HTML: only the tags below, no attribute but a web link, an image's
// address and size, and a code block's language. Skips what markdown.ts skips, so both exports say the same.
import { escapeHtml } from '../library/export';
import { codeLanguage, headingLevel, iconLabel, markdownUrl, mathSource, mediaSaving, pictureUrl, posterData, preformatted, shownText, skipped, videoPoster } from './markdown';
import { isMediaData, isPlayable, outerHtml, playerElement, playerFile, playerOf, videoElement, videoFileOf } from '../saveMedia';

const KEPT = new Set(['P', 'UL', 'OL', 'LI', 'PRE', 'BLOCKQUOTE', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD',
  'STRONG', 'B', 'EM', 'I', 'DEL', 'S', 'U', 'MARK', 'SUP', 'SUB', 'KBD', 'DETAILS', 'SUMMARY']);

// A picture's own size (a 12px favicon's) is kept, so an icon stays one.
const size = (image: Element) => ['width', 'height'].map(name => /^\d+$/.test(image.getAttribute(name) ?? '') ? ` ${name}="${image.getAttribute(name)}"` : '').join('');

function html(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return escapeHtml(shownText(node.textContent ?? ''));
  if (node.nodeType !== Node.ELEMENT_NODE) return '';
  const element = node as Element;
  const icon = iconLabel(element);
  if (icon) return `${escapeHtml(icon)} `;
  if (skipped(element)) return '';
  const math = mathSource(element);
  if (math) return `<code class="math">${escapeHtml(math.display ? `$$${math.tex}$$` : `$${math.tex}$`)}</code>`;
  const inner = [...element.childNodes].map(html).join('');
  const tag = element.tagName.toLowerCase();
  const level = headingLevel(element);
  if (level) return `<h${level}>${inner}</h${level}>`;
  switch (element.tagName) {
    case 'BR': case 'HR': return `<${tag}>`;
    case 'INPUT': return element.getAttribute('type') !== 'checkbox' ? '' : (element as HTMLInputElement).checked ? '☑ ' : '☐ ';
    case 'CODE': {
      const language = codeLanguage(element);
      return `<code${language ? ` class="language-${language}"` : ''}>${inner}</code>`;
    }
    case 'A': {
      const href = markdownUrl(element.getAttribute('href'), element.baseURI);
      const text = inner.trim();
      const label = text || escapeHtml(element.getAttribute('aria-label')?.trim() ?? '');
      return href ? `${text ? '' : ' '}<a href="${escapeHtml(href)}">${label || escapeHtml(href)}</a>` : label;
    }
    case 'IMG': {
      const src = pictureUrl(element);
      const alt = escapeHtml(element.getAttribute('alt') ?? '');
      return src ? `<img src="${escapeHtml(src)}" alt="${alt}"${size(element)}>` : alt;
    }
    case 'IFRAME': return player(element);
    case 'VIDEO': {
      const src = videoFileOf(element);
      const poster = videoPoster(element);
      const saving = mediaSaving();
      if (!src) return poster ? `<img src="${escapeHtml(poster)}" alt="Video">` : '';
      const linked = outerHtml(doc => videoElement(doc, src, poster));
      if (saving?.choices.videos !== 'file') return linked;
      // The file in the saved file when asked for (up to 40 MB), fetched only when the HTML is put together; else linked: it loads when played.
      const { resources } = saving;
      return resources.later(async () => {
        const data = await resources.embedNow(src, isMediaData);
        return data ? outerHtml(doc => videoElement(doc, data, poster)) : linked;
      });
    }
    case 'OL': {
      const start = Number(element.getAttribute('start'));
      return `<ol${start > 1 ? ` start="${start}"` : ''}>${inner}</ol>`;
    }
    case 'LI': return inner.trim() ? `<li>${inner}</li>` : '';
    case 'DIV': case 'SECTION': case 'ARTICLE':
      // A wrapper around blocks adds nothing; one holding text of its own is a paragraph.
      if (!inner.trim() || [...element.childNodes].every(child => child.nodeType === Node.TEXT_NODE ? !child.textContent!.trim() : true)) return inner;
      return `<div${typed(element)}>${inner}</div>`;
    default:
      return KEPT.has(element.tagName) ? `<${tag}${typed(element)}>${inner}</${tag}>` : inner;
  }
}

/**
 * Another site's player as the saved chat keeps it (saveMedia.ts): its file, found by yt-dlp as the file is
 * put together, else its picture and link; playable; or its picture and link.
 */
function player(frame: Element): string {
  const found = playerOf(frame);
  if (!found) return '';
  const saving = mediaSaving();
  if (!saving) return outerHtml(doc => playerElement(doc, found, false));
  const { resources, choices: { videos } } = saving;
  if (videos === 'player' && isPlayable(found)) {
    resources.frames.add(new URL(found.embed).origin);
    return outerHtml(doc => playerElement(doc, found, true));
  }
  // Its picture fetched into the file (none if it can't be), its file asked of yt-dlp: only when the HTML is put together.
  return resources.later(async () => {
    const poster = await posterData(found, resources);
    const file = videos === 'file' ? await playerFile(found) : null;
    const data = file && await resources.embedNow(file, isMediaData);
    return outerHtml(doc => data ? videoElement(doc, data, poster) : playerElement(doc, found, false, poster));
  });
}

const typed = (element: Element) => element.tagName !== 'PRE' && preformatted(element) ? ' class="typed"' : '';
const BLOCK = /^<(p|div|ul|ol|pre|blockquote|table|details|h[1-6])\b/;

export function toHtml(element: Element) {
  const content = html(element).trim();
  // A message that is only a run of text (a prompt in a <span>) still gets its paragraph.
  return BLOCK.test(content) ? content : `<p${typed(element)}>${content}</p>`;
}

/** What a fold holds, all of a <details> but its summary: the Markdown export keeps a fold's content as HTML (markdown.ts, `fold`). */
export function foldHtml(details: Element) {
  const content = [...details.childNodes].filter(child => (child as Element).tagName !== 'SUMMARY').map(html).join('').trim();
  return !content || BLOCK.test(content) ? content : `<p>${content}</p>`;
}
