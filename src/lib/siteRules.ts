// Site rules for a clean copy of a page, the way Ladder and Periscope fetch one: the
// page is fetched again, without the user's cookies and with the headers a site
// shows its full articles to (a search engine crawler, a link from social media),
// and the overlays, ads and banners the site still sends are removed.
// Ported from Ladder's ruleset (https://github.com/everywall/ladder-rules, MIT).
// Ladder's rules inject scripts; a Manifest V3 extension can't run those, so each
// script's work is written here as what it removes.

export interface SiteRule {
  /** Hostnames the rule is for; their subdomains included. */
  domains: string[];
  /** Only pages whose path starts with one of these. */
  paths?: string[];
  /** Request headers to send. An empty value removes the header. */
  headers?: Record<string, string>;
  /** Query parameters to add to the address (a site's AMP version, for one). */
  query?: Record<string, string>;
  /** Elements to remove from the page. */
  remove?: string[];
  /** Classes to take off every element: the ones that hide or blur the text. */
  removeClasses?: string[];
}

// Ladder's defaults, for sites with no rule of their own: Google's crawler. (Ladder also
// forges an X-Forwarded-For of Google's; that header is a lie a proxy tells, and is left out.)
const DEFAULT_HEADERS: Record<string, string> = {
  'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
  referer: 'https://www.google.com/',
};
const DESKTOP_CHROME = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Safari/537.36';

export const SITE_RULES: SiteRule[] = [
  {
    domains: ['thestar.com', 'niagarafallsreview.ca', 'stcatharinesstandard.ca', 'thepeterboroughexaminer.com', 'therecord.com', 'thespec.com', 'wellandtribune.ca'],
    remove: ['div.subscriber-offers', 'div.subscription-required', 'div.redacted-overlay', 'div.subscriber-hide', 'div.tnt-ads-container', 'div[class*="adLabelWrapper"]', 'div[id^="tncms-region-article"]'],
    removeClasses: ['subscriber-only'],
  },
  {
    domains: ['nytimes.com', 'time.com'],
    headers: { ...DEFAULT_HEADERS, cookie: 'nyt-a=; nyt-gdpr=0; nyt-geo=DE; nyt-privacy=1' },
    remove: ['div[data-testid="inline-message"]', 'div[id^="ad-"]', 'div[id^="leaderboard-"]', 'div.expanded-dock', 'div.pz-ad-box', 'div#top-wrapper', 'div#bottom-wrapper'],
  },
  {
    domains: ['architecturaldigest.com', 'bonappetit.com', 'cntraveler.com', 'epicurious.com', 'gq.com', 'newyorker.com', 'vanityfair.com', 'vogue.com', 'wired.com'],
    remove: ['.paywall-bar', 'div[class^="MessageBannerWrapper-"]'],
  },
  {
    domains: ['americanbanker.com'],
    paths: ['/news'],
    removeClasses: ['inline-gate', 'inline-gated'],
  },
  {
    domains: ['washingtonpost.com'],
    remove: ['div[data-qa$="-ad"]', 'div#leaderboard-wrapper', 'div[data-qa="subscribe-promo"]'],
  },
  {
    domains: ['usatoday.com'],
    remove: ['div.roadblock-container', '.gnt_nb', '[aria-label="advertisement"]', 'div#main-frame-error'],
  },
  {
    domains: ['medium.com'],
    headers: { referer: 'https://t.co/x?amp=1', 'x-forwarded-for': '', 'user-agent': DESKTOP_CHROME, cookie: '' },
  },
  {
    domains: ['tagesspiegel.de'],
    headers: { 'user-agent': DESKTOP_CHROME },
    query: { amp: '1' },
  },
  {
    domains: ['nzz.ch'],
    paths: ['/international', '/sport', '/wirtschaft', '/technologie', '/feuilleton', '/zuerich', '/wissenschaft', '/gesellschaft', '/panorama', '/mobilitaet', '/reisen', '/meinung', '/finanze'],
    remove: ['.dynamic-regwall'],
  },
  {
    domains: ['myprivacy.dpgmedia.be', 'myprivacy.dpgmedia.nl'],
    headers: { cookie: 'isBot=true; authId=1', 'x-forwarded-for': '', referer: 'https://news.google.com' },
  },
  {
    domains: ['demorgen.be'],
    headers: {
      cookie: 'isBot=true; authId=1',
      'user-agent': 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Googlebot/2.1; Googlebot-News; +http://www.google.com/bot.html) Chrome/121.0.6140.0 Safari/537.36',
      'x-forwarded-for': '',
      referer: 'https://news.google.com',
    },
    remove: ['div[data-temptation-position="ARTICLE_BOTTOM"]', 'div[data-advert-placeholder-collapses]'],
  },
  {
    domains: ['ft.com'],
    headers: { referer: 'https://t.co/x?amp=1' },
    remove: ['.o-cookie-message', '.js-article-ribbon', '.o-ads', '.o-banner', '.o-message', '.article__content-sign-up'],
  },
];

const matches = (rule: SiteRule, url: URL) =>
  rule.domains.some(domain => url.hostname === domain || url.hostname.endsWith(`.${domain}`))
  && (!rule.paths || rule.paths.some(path => url.pathname.startsWith(path)));

/** The rule for a page; a page no rule is for gets the crawler's headers. */
export function siteRule(url: string): SiteRule {
  const parsed = new URL(url);
  const rule = SITE_RULES.find(candidate => matches(candidate, parsed));
  return rule ? { headers: DEFAULT_HEADERS, ...rule } : { domains: [parsed.hostname], headers: DEFAULT_HEADERS };
}

/** The address a rule fetches a page from. */
export function ruleUrl(url: string, rule: SiteRule): string {
  const parsed = new URL(url);
  for (const [key, value] of Object.entries(rule.query ?? {})) parsed.searchParams.set(key, value);
  return parsed.href;
}

/** Remove what a rule says hides or clutters the page. */
export function applyRule(doc: Document, rule: SiteRule): void {
  if (rule.remove?.length) doc.querySelectorAll(rule.remove.join(', ')).forEach(element => element.remove());
  for (const name of rule.removeClasses ?? []) {
    doc.querySelectorAll(`.${CSS.escape(name)}`).forEach(element => element.classList.remove(name));
  }
}

/**
 * The page at `url` fetched again under its site rule (by the background worker),
 * as a document that resolves its addresses against the page. Its scripts are
 * parsed, never run.
 */
export async function fetchCleanDocument(url: string, proxy = ''): Promise<Document> {
  const reply: { html?: string; url?: string; error?: string } | undefined =
    await chrome.runtime.sendMessage({ channel: 'fetch-clean-page', url, proxy }).catch(() => undefined);
  if (reply?.html === undefined) throw new Error(reply?.error ?? 'The extension did not answer');
  const doc = new DOMParser().parseFromString(reply.html, 'text/html');
  const check = botCheck(doc.title, reply.html, doc.body?.textContent?.trim().length ?? 0);
  if (check) throw new Error(`a bot check (${check})`);
  const base = doc.createElement('base');
  base.href = reply.url ?? url;
  doc.head.prepend(base);
  applyRule(doc, siteRule(url));
  return doc;
}


// Pages bot protection sends instead of the page: [the service, the title or markup that tells it].
// A real page can load these services' scripts too (Cloudflare's challenge-platform, Imperva's
// _Incapsula_Resource), so only what their block pages alone hold is named, and only on a short page.
const BOT_CHECKS: [string, RegExp][] = [
  ['Cloudflare', /<title>\s*(Just a moment\.\.\.|Attention Required! \| Cloudflare)\s*<\/title>|window\._cf_chl_opt|id="cf-error-details"/i],
  ['Akamai', /<title>\s*Access Denied\s*<\/title>[\s\S]*errors\.edgesuite\.net/i],
  ['DataDome', /geo\.captcha-delivery\.com|ct\.captcha-delivery\.com/i],
  ['HUMAN (PerimeterX)', /id="px-captcha"|<title>\s*Access to this page has been denied/i],
  ['Imperva', /Incapsula incident ID|Request unsuccessful\. Incapsula|<title>\s*Pardon Our Interruption/i],
  ['AWS WAF', /AwsWafIntegration|awsWafCookieDomainList/i],
  ['a captcha', /<title>[^<]*(captcha|are you a robot|verify you are human|bot check)[^<]*<\/title>/i],
];
// Block pages say a line or two; an article says more than this.
const BOT_CHECK_MOST_TEXT = 2000;

/** The bot protection whose check `html` is instead of the page, or null. `textLength`: the page's visible text. */
export function botCheck(title: string, html: string, textLength: number): string | null {
  if (textLength > BOT_CHECK_MOST_TEXT) return null;
  const marked = `<title>${title}</title>${html}`;
  return BOT_CHECKS.find(([, pattern]) => pattern.test(marked))?.[0] ?? null;
}
