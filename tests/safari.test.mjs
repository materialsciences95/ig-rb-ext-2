// The Safari build's manifest (scripts/safari.mjs): what Safari can't do is not asked
// for, and Safari too old to keep the extension's network rules to its own requests
// won't load it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { safariManifest, SAFARI_MIN_VERSION } from '../scripts/safari.mjs';

const manifest = JSON.parse(readFileSync('manifest.json', 'utf8'));

// Safari is soft-decommissioned (4.22.0, the owner: not extension-friendly): its code stays, untested.
test.skip('the Safari manifest asks for nothing Safari lacks, needs Safari 26, and is otherwise the same', () => {
  const safari = safariManifest(manifest);
  assert.ok(manifest.permissions.includes('downloads') && manifest.permissions.includes('nativeMessaging'), 'the Chromium manifest still has them');
  assert.deepEqual(safari.permissions, manifest.permissions.filter(permission => !['downloads', 'nativeMessaging'].includes(permission)));
  assert.deepEqual(safari.browser_specific_settings, { safari: { strict_min_version: SAFARI_MIN_VERSION } });
  assert.equal(SAFARI_MIN_VERSION, '26.0', 'initiatorDomains came in Safari 26');
  const { permissions, browser_specific_settings, ...rest } = safari;
  const { permissions: _, ...chromiumRest } = manifest;
  assert.deepEqual(rest, chromiumRest, 'host permissions, worker, action, commands, version: unchanged');
  // Safari takes PNG icons only, and the worker as a module (16.4+).
  assert.ok(Object.values(manifest.icons).every(icon => icon.endsWith('.png')));
  assert.equal(manifest.background.type, 'module');
});
