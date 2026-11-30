// Which copy of the page to save when the clean copy (siteRules.ts) is on: the clean one,
// unless the site refused it or it holds less than the tab shows. Bot protection
// (Cloudflare, Akamai, DataDome, ...) turns away a crawler with no cookies, with an HTTP
// error or a challenge page; a site may also send the crawler less than a visitor sees.
// Then the page as this tab shows it is saved, and the status line says why.

import { articleFit } from './article';
import { fetchCleanDocument } from './siteRules';

// The tab's page wins when its article is this much longer than the clean copy's.
const LONGER_MARGIN = 1.2;

/** The clean copy, or this tab's own page with `refused` saying why the clean copy wasn't used. */
export async function cleanOrLiveDocument(url: string, proxy = ''): Promise<{ doc: Document; refused?: string }> {
  let clean: Document;
  try {
    clean = await fetchCleanDocument(url, proxy);
  } catch (error) {
    return { doc: document, refused: error instanceof Error ? error.message : String(error) };
  }
  const cleanWords = articleFit(clean).words;
  const liveWords = articleFit(document).words;
  return liveWords > cleanWords * LONGER_MARGIN && liveWords - cleanWords > 50
    ? { doc: document, refused: `it held ${cleanWords} words of the ${liveWords} shown` }
    : { doc: clean };
}

/** What a status line adds when the page as shown was saved instead of the clean copy. */
export const refusedNote = (refused?: string) => refused ? ` (no clean copy: ${refused}; saved the page as shown)` : '';
