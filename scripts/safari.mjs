// `npm run build:safari`: the production build (dist/) as a Safari web extension, in
// dist-safari/, for Xcode's packager on a Mac (README, "Safari"). The code is the same;
// it finds out at run time that it is in Safari (browser-guard's onSafari). Only the
// manifest differs: what Safari can't do is not asked for, and Safari older than 26,
// whose network rules can't be limited to the extension's own requests, won't load it.
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** Safari has no downloads API, and its native messaging reaches only the extension's own app, which runs no helper. */
const NOT_IN_SAFARI = ['downloads', 'nativeMessaging'];
/** initiatorDomains, which keeps the extension's network rules to its own requests, came in Safari 26 (RULES.md 6.2). */
export const SAFARI_MIN_VERSION = '26.0';

/** The manifest for Safari, from the one for Chromium. */
export function safariManifest(manifest) {
  return {
    ...manifest,
    permissions: manifest.permissions.filter(permission => !NOT_IN_SAFARI.includes(permission)),
    browser_specific_settings: { safari: { strict_min_version: SAFARI_MIN_VERSION } },
  };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  rmSync('dist-safari', { recursive: true, force: true });
  cpSync('dist', 'dist-safari', { recursive: true });
  const manifest = JSON.parse(readFileSync('dist/manifest.json', 'utf8'));
  writeFileSync('dist-safari/manifest.json', `${JSON.stringify(safariManifest(manifest), null, 2)}\n`);
  console.log(`dist-safari/ → Safari ${SAFARI_MIN_VERSION}+ (package it on a Mac: README, "Safari")`);
}
