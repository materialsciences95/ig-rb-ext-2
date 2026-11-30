// Post details - the author, caption and date Instagram shows next to an open post

import { POST_URL_REGEX } from './constants';
import { POST_LINK_SELECTOR, isReelsTab, isStoryUrl, postUrlFromHref } from './postUrl';
import type { PostDetails } from './types';

// How far up from the post's date to look for its caption, and from the caption's timestamp for its text.
const MAX_POST_LEVELS = 15;
const MAX_CAPTION_LEVELS = 4;
// Text shown around a caption that isn't part of it.
const CAPTION_NOISE = ['Verified', 'Edited', '·'];

/**
 * Details of the post at `postUrl`, read from the page. They are only there
 * while the whole post is shown (its page or its modal), not on grids like
 * Explore, so this returns whatever is available now and can be called again.
 */
export function extractPostDetails(postUrl: string): PostDetails {
  if (isStoryUrl(postUrl)) return extractStoryDetails(postUrl);
  const code = postUrl.match(POST_URL_REGEX)?.[2];
  if (!code) return {};
  // The post's date links to the post itself: /username/reel/CODE/ or /p/CODE/.
  // Comment dates link to /p/CODE/c/ID/ instead.
  const ownLink = new RegExp(`/(?:p|reel)/${code}/?$`);
  const dateLink = [...document.querySelectorAll<HTMLAnchorElement>(`a[href*="/${code}/"]`)]
    .find(anchor => ownLink.test(anchor.getAttribute('href') ?? '') && anchor.querySelector('time[datetime]'));
  if (!dateLink) return isReelsTab() ? reelsTabDetails() : {};
  const username = dateLink.getAttribute('href')!.match(/^\/([^/]+)\/(?:p|reel)\//)?.[1];
  const caption = findCaption(dateLink, username);
  return {
    postedAt: dateLink.querySelector('time')!.dateTime,
    ...(username ? { username } : {}),
    ...(caption ? { caption } : {}),
  };
}

/**
 * The caption block carries its own timestamp, the only one in the post that is
 * not a link. The caption is the heading of that block, or else the text next to
 * the author's name and that timestamp.
 */
function findCaption(dateLink: Element, username: string | undefined): string | undefined {
  let post = dateLink.parentElement;
  let captionTime: Element | undefined;
  for (let level = 0; post && level < MAX_POST_LEVELS; level++, post = post.parentElement) {
    captionTime = [...post.querySelectorAll('time[datetime]')].find(time => !time.closest('a'));
    if (captionTime) break;
  }
  if (!post || !captionTime) return undefined; // no caption, or not loaded yet

  const heading = post.querySelector('h1');
  if (heading?.innerText.trim()) return heading.innerText.trim();

  const noise = new Set([username, captionTime.textContent, ...CAPTION_NOISE]);
  const isNoise = (line: string) => line.split(/[\s ]+/).every(word => !word || noise.has(word));
  let block = captionTime.parentElement;
  for (let level = 0; block && level < MAX_CAPTION_LEVELS; level++, block = block.parentElement) {
    const lines = block.innerText.split('\n').map(line => line.trim()).filter(line => line && !isNoise(line));
    if (lines.length) return lines.join('\n');
  }
  return undefined;
}

// Profile links that are no account: Instagram's own pages.
const NOT_ACCOUNTS = new Set(['stories', 'explore', 'direct', 'accounts', 'reels', 'p', 'reel', 'tv']);
// How far up from the media showing to look for the overlay that names its account: on the Reels
// tab the video sits 13 levels under the reel that holds its name.
const MAX_OVERLAY_LEVELS = 16;

/** The account a profile link (/USER/, or its reels, /USER/reels/, as the Reels tab links it) leads to, if it is one. */
const accountOf = (link: Element) => {
  const name = link.getAttribute('href')?.match(/^\/([\w.]{1,30})\/(?:reels\/?)?$/)?.[1];
  return name && !NOT_ACCOUNTS.has(name) ? name : undefined;
};

// How far up from a feed post's caption link to look for the caption's text.
const MAX_FEED_CAPTION_LEVELS = 6;
// The end of a caption cut short in the feed: "... more".
const CAPTION_MORE = /\s*(?:\.\.\.|…)[\s\u00a0]*more$/;

/**
 * The link to the post an article of the home feed is: the one its date is in (a reel's too
 * links /p/CODE/), else its first link that leads to a post. Not the first link whose address
 * has /reels/ in it: the audio line ("Original audio", "Suggested for you") links
 * /reels/audio/ID/, which is no post.
 */
export function articlePostLink(article: Element): HTMLAnchorElement | null {
  const links = [...article.querySelectorAll<HTMLAnchorElement>(POST_LINK_SELECTOR)].filter(link => postUrlFromHref(link.getAttribute('href')));
  return links.find(link => link.querySelector('time[datetime]')) ?? links[0] ?? null;
}

/**
 * The author, date and caption of one article of the home feed, read inside that article only,
 * so a neighbouring post's never lands on it. The author is the account linked nearest the
 * date (the header's name beside it), not the audio line under it, which can name another
 * account; the caption is the text after the author's name further down, without "... more".
 */
export function extractArticleDetails(article: Element): PostDetails {
  const dateLink = articlePostLink(article);
  const time = dateLink?.querySelector<HTMLTimeElement>('time[datetime]');
  let byline: Element | null = null;
  let username: string | undefined;
  for (let around = dateLink?.parentElement ?? null; around && around !== article.parentElement; around = around.parentElement) {
    username = [...around.querySelectorAll('a[href]')].map(accountOf).find(Boolean);
    if (username) { byline = around; break; }
  }
  const caption = username && byline ? feedCaption(article, byline, username) : undefined;
  const likes = feedLikes(article);
  return {
    ...(username ? { username } : {}),
    ...(time ? { postedAt: time.dateTime } : {}),
    ...(caption ? { caption } : {}),
    ...(likes !== undefined ? { likes } : {}),
  };
}

/**
 * A feed post's likes, only as the page spells them out in full: "Liked by NAME and 8,606
 * others" (8,607) or "8,607 likes". Not the count beside the heart, which is rounded ("8.6K").
 */
function feedLikes(article: Element): number | undefined {
  for (const link of article.querySelectorAll('a[href$="/liked_by/"]')) {
    const match = (link.textContent ?? '').trim().match(/^([\d,.\s ]+)\s+(others?|likes?)$/);
    if (!match) continue;
    const count = Number(match[1].replace(/\D/g, ''));
    return /^other/.test(match[2]) ? count + 1 : count;
  }
  return undefined;
}

/** The caption under a feed post: the nearest text around the author's name outside its byline. */
function feedCaption(article: Element, byline: Element, username: string): string | undefined {
  const nameLink = [...article.querySelectorAll('a[href]')].find(link => accountOf(link) === username && !byline.contains(link));
  let block = nameLink?.parentElement;
  for (let level = 0; block && block !== article && level < MAX_FEED_CAPTION_LEVELS; level++, block = block.parentElement) {
    const text = (block as HTMLElement).innerText.trim();
    const caption = text.startsWith(username) ? text.slice(username.length).replace(CAPTION_MORE, '').trim() : '';
    if (caption) return caption;
  }
  return undefined;
}

/**
 * The picture or video the viewer shows: the largest on screen (counting only what is on screen),
 * no profile picture (`/t51.*-19/`). A story viewer shows the stories before and after it smaller,
 * the Reels tab the next reel partly.
 */
export function shownMedia(): Element | null {
  let shown: { element: Element; area: number } | null = null;
  for (const element of document.querySelectorAll<HTMLImageElement | HTMLVideoElement>('img, video')) {
    if (element instanceof HTMLImageElement && (!/cdninstagram\.com|fbcdn\.net/.test(element.currentSrc || element.src) || /\/t51\.\d+-19\//.test(element.currentSrc || element.src))) continue;
    const { left, right, top, bottom } = element.getBoundingClientRect();
    const area = Math.max(0, Math.min(right, innerWidth) - Math.max(left, 0)) * Math.max(0, Math.min(bottom, innerHeight) - Math.max(top, 0));
    if (area && (!shown || area > shown.area)) shown = { element, area };
  }
  return shown?.element ?? null;
}

/**
 * The account the overlay on the media showing names (a story's top left, a reel's bottom left),
 * and the time beside it: the nearest container around the media that links to one account. A
 * container linking to several (the neighbours', a grid, a reel by two accounts) names none.
 */
export function overlayDetails(): PostDetails {
  const overlay = overlayAround();
  if (!overlay) return {};
  const time = overlay.container.querySelector<HTMLTimeElement>('time[datetime]');
  return { username: overlay.username, ...(time ? { postedAt: time.dateTime } : {}) };
}

/** The container around the media showing that links to one account, and that account. */
function overlayAround(): { container: Element; username: string } | null {
  let around = shownMedia()?.parentElement;
  for (let level = 0; around && around !== document.body && level < MAX_OVERLAY_LEVELS; level++, around = around.parentElement) {
    const accounts = new Set([...around.querySelectorAll('a[href]')].map(accountOf).filter(Boolean));
    if (accounts.size > 1) return null;
    if (accounts.size === 1) return { container: around, username: [...accounts][0]! };
  }
  return null;
}

/**
 * The reel showing on the Reels tab: its account (the overlay's name, linked /USER/reels/) and
 * its caption, the block of text (`div[dir="auto"]`, not in a link) under the name in the same
 * reel. The counts beside it are spans, the audio a link. It shows no date.
 */
function reelsTabDetails(): PostDetails {
  const overlay = overlayAround();
  if (!overlay) return {};
  const text = [...overlay.container.querySelectorAll<HTMLElement>('div[dir="auto"]')].find(block => !block.closest('a') && block.innerText.trim());
  const caption = text?.innerText.trim().replace(CAPTION_MORE, '');
  return { username: overlay.username, ...(caption ? { caption } : {}) };
}

/**
 * Details of a story: its account is the one its address names (/stories/USER/ID/), and for a
 * highlight, whose address names none, the one the overlay on the story names; the time is the
 * overlay's. Not the first account named on the page: the stories beside it name theirs too.
 */
export function extractStoryDetails(storyUrl: string): PostDetails {
  const fromPath = storyUrl.match(/\/stories\/([\w.]+)\//)?.[1];
  const overlay = overlayDetails();
  return fromPath && fromPath !== 'highlights' ? { ...overlay, username: fromPath } : overlay;
}
