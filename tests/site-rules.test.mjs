import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const result = await build({ entryPoints: ['src/lib/siteRules.ts'], bundle: true, write: false, platform: 'node', format: 'esm' });
const { siteRule, ruleUrl, botCheck } = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);

test('a site rule matches its domains and their subdomains, not lookalikes', () => {
  assert.ok(siteRule('https://www.nytimes.com/2026/01/01/story.html').headers.cookie.includes('nyt-gdpr'));
  assert.ok(siteRule('https://cooking.nytimes.com/recipe').headers.cookie);
  assert.equal(siteRule('https://notnytimes.com/story').headers.cookie, undefined);
});

test('a rule limited to paths applies only under them', () => {
  assert.deepEqual(siteRule('https://www.americanbanker.com/news/a').removeClasses, ['inline-gate', 'inline-gated']);
  assert.equal(siteRule('https://www.americanbanker.com/opinion/a').removeClasses, undefined);
});

test('a page no rule is for gets the crawler headers', () => {
  const rule = siteRule('https://example.org/post');
  assert.match(rule.headers['user-agent'], /Googlebot/);
  assert.equal(rule.remove, undefined);
});

test('a rule with no headers of its own still gets the crawler headers', () => {
  assert.match(siteRule('https://www.washingtonpost.com/a').headers['user-agent'], /Googlebot/);
});

test('a rule adds its query parameters to the address', () => {
  assert.equal(ruleUrl('https://www.tagesspiegel.de/a?x=1', siteRule('https://www.tagesspiegel.de/a?x=1')), 'https://www.tagesspiegel.de/a?x=1&amp=1');
  assert.equal(ruleUrl('https://example.org/a', siteRule('https://example.org/a')), 'https://example.org/a');
});

test('a bot check page is told by what only block pages hold, a real page is not', () => {
  assert.equal(botCheck('Just a moment...', '<p>Verifying you are human.</p>', 40), 'Cloudflare');
  assert.equal(botCheck('', '<script>window._cf_chl_opt={}</script>', 0), 'Cloudflare');
  assert.equal(botCheck('Access Denied', 'Reference #18.1 https://errors.edgesuite.net/18.1', 80), 'Akamai');
  assert.equal(botCheck('example.com', '<iframe src="https://geo.captcha-delivery.com/captcha/"></iframe>', 0), 'DataDome');
  assert.equal(botCheck('Access to this page has been denied', '<div id="px-captcha"></div>', 60), 'HUMAN (PerimeterX)');
  assert.equal(botCheck('', 'Request unsuccessful. Incapsula incident ID: 1', 60), 'Imperva');
  // A real page behind Cloudflare loads its scripts too (the owner's 403 page, Taylor & Francis): not a bot check.
  const real = '<script src="/cdn-cgi/challenge-platform/scripts/precursor/main.js?ray=1"></script><!-- cloudflare --><script src="https://static.cloudflareinsights.com/beacon.min.js"></script>';
  assert.equal(botCheck('Full article: Introduction', real, 500), null);
  // A long page is the page, whatever it mentions.
  assert.equal(botCheck('Just a moment...', '<p>an article about Cloudflare</p>', 5000), null);
});
