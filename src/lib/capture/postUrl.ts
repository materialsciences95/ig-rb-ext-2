// Post URL - which Instagram post a link, an element or the playing video belongs to

import { POST_URL_REGEX } from './constants';

/** Links that lead to a post, in any of the forms Instagram writes them. */
export const POST_LINK_SELECTOR = 'a[href*="/p/"], a[href*="/reel/"], a[href*="/reels/"], a[href*="/tv/"]';
// How far up from an element to look for the post it sits in.
const MAX_POST_LEVELS = 12;

/**
 * The post an address is about, in one form: /p/CODE/ for posts, /reel/CODE/ for
 * reels however they were linked (/reel/, /reels/, /tv/, with or without a username).
 */
export function postUrlFromHref(href: string | null | undefined): string | null {
  const match = href?.match(POST_URL_REGEX);
  return match ? `https://www.instagram.com/${match[1] === 'p' ? 'p' : 'reel'}/${match[2]}/` : null;
}

/**
 * A story's own address (/stories/USER/ID/, highlights too), for the page whose path it
 * is: what its media is found for. A story is no post, and its page has no post link.
 */
export function storyUrlFromPath(path: string): string | null {
  const match = path.match(/^\/stories\/([\w.]+)\/(\d+)\/?$/);
  return match ? `https://www.instagram.com/stories/${match[1]}/${match[2]}/` : null;
}

export const isStoryUrl = (url: string) => /^https:\/\/www\.instagram\.com\/stories\//.test(url);

/** Whether this page is the Reels tab (/reels/CODE/), which scrolls through many reels, the one showing named by the address. */
export const isReelsTab = () => /^\/reels\/(?!audio\/)[\w-]+\/?$/.test(location.pathname);

/** Whether this page is one post's own page (not a feed, a grid, or the Reels tab that scrolls through many). */
export const isSinglePostPage = () => /^\/(?:[^/]+\/)?(?:p|reel|tv)\/[\w-]+\/?$/.test(location.pathname);

/**
 * The post an element on the page belongs to: the nearest container around it
 * whose post links all lead to the same post. A container linking to several
 * posts is a grid or feed, so the search stops there.
 */
export function postUrlForElement(element: Element | null): string | null {
  let container = element;
  for (let level = 0; container && container !== document.body && level < MAX_POST_LEVELS; level++, container = container.parentElement) {
    const links = [...(container.matches(POST_LINK_SELECTOR) ? [container] : []), ...container.querySelectorAll(POST_LINK_SELECTOR)];
    const posts = new Set(links.map(link => postUrlFromHref(link.getAttribute('href'))).filter(Boolean));
    if (posts.size === 1) return [...posts][0];
    if (posts.size > 1) return null;
  }
  return null;
}

/** The video being watched: the one playing on screen, else the one nearest the middle of the screen. */
export function activeVideo(): HTMLVideoElement | null {
  const middle = window.innerHeight / 2;
  const onScreen = [...document.querySelectorAll('video')].map(video => ({ video, bounds: video.getBoundingClientRect() }))
    .filter(({ bounds }) => bounds.width > 0 && bounds.bottom > 0 && bounds.top < window.innerHeight);
  const fromMiddle = ({ bounds }: { bounds: DOMRect }) => Math.abs((bounds.top + bounds.bottom) / 2 - middle);
  const nearest = (videos: typeof onScreen) => videos.sort((a, b) => fromMiddle(a) - fromMiddle(b))[0]?.video ?? null;
  return nearest(onScreen.filter(({ video }) => !video.paused && !video.ended)) ?? nearest(onScreen);
}
