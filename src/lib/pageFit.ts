// Which of the page actions apply to the page the user is on, for the glowing dot on the html button, the
// row marked in its menu and the action shown above the on-page button. One lights at most: the most
// specific (a chat, else an article, else a video's page); saving the page whole applies everywhere and
// never lights, and neither does anything most pages have (some paragraphs, a <video>).
// Read from the page as it is now, when asked (no observer).
import { articleFit, EXCERPT_WORDS } from './article';
import { findChatSite } from './chat/extract';
import { hasTranscript } from './transcript';
import { youTubeId } from './youtube';
import { xListKind, xProfileName } from './xArchive';

export type PageActionGroup = 'Page' | 'Article' | 'Chat' | 'yt-dlp' | 'X';

export interface GroupFit {
  /** The page has what the group saves; false: it may still work, as a guess. */
  found: boolean;
  /** What was found, in a few words. */
  note: string;
  /** The article holds a video's transcript: slides can be made of it (Save slides). */
  transcript?: boolean;
}

export interface PageFit {
  /** The group that applies most specifically: a chat on a chat site, else X's bookmarks, likes or an account's timeline, else an article, else a video's page; else the page. */
  best: PageActionGroup;
  groups: Partial<Record<PageActionGroup, GroupFit>>;
}

/** A page that is one video: one the site calls so (og:type video.*), or a YouTube video's or short's. */
function isVideoPage(): boolean {
  if (/^video\./i.test(document.querySelector('meta[property="og:type"]')?.getAttribute('content')?.trim() ?? '')) return true;
  return /(^|\.)youtube\.com$/.test(location.hostname) && /^\/(watch|shorts\/)/.test(location.pathname) && !!youTubeId(location.href);
}

function articleGroup(): GroupFit {
  const { words, isArticle } = articleFit();
  if (!Number.isFinite(words)) return { found: true, note: 'a chord sheet' };
  const count = `${words.toLocaleString('en')} words`;
  if (isArticle) return hasTranscript(document) ? { found: true, note: `${count}, with a video's transcript`, transcript: true } : { found: true, note: count };
  if (!words) return { found: false, note: 'none found' };
  return { found: false, note: words < EXCERPT_WORDS ? `only ${count}` : `${count}, not an article page` };
}

export function pageFit(): PageFit {
  const chat = findChatSite();
  const article = articleGroup();
  const videoPage = isVideoPage();
  const groups: PageFit['groups'] = {
    Page: { found: true, note: 'everything on it' },
    Article: article,
    Chat: chat ? { found: true, note: `a ${chat.assistantName} chat` } : { found: false, note: 'not a chat site: a guess' },
  };
  // yt-dlp reads the page's address, so it can work without a <video>: said only when one is seen.
  if (videoPage) groups['yt-dlp'] = { found: true, note: 'a video\'s page' };
  else if (document.querySelector('video')) groups['yt-dlp'] = { found: true, note: 'a video on the page' };
  // Any X page lists posts to archive (xArchive.ts); its bookmarks, likes and accounts' timelines are what it is for.
  const xList = xListKind(location.href);
  const account = xProfileName(location.href);
  if (xList) groups.X = { found: true, note: account ? `@${account}'s posts` : xList === 'posts' ? 'a list of posts' : `your ${xList}` };
  const best = chat ? 'Chat' : xList && xList !== 'posts' ? 'X' : article.found ? 'Article' : videoPage ? 'yt-dlp' : 'Page';
  return { best, groups };
}
