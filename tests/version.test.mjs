import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = file => JSON.parse(readFileSync(file, 'utf8'));

test('the manifest and package.json carry one version, and the changelog has it', () => {
  const { version } = read('package.json');
  assert.match(version, /^\d+\.\d+\.\d+$/, 'major.minor.patch, as the browser compares versions');
  assert.equal(read('manifest.json').version, version, 'bump with `npm version`, which updates both');
  // The newest entry is this version's (not a version that merely starts the same, 4.16.10 for 4.16.1).
  const newest = readFileSync('CHANGELOG.md', 'utf8').match(/^## (\d+\.\d+\.\d+)\b/m)?.[1];
  assert.equal(newest, version, `CHANGELOG.md's newest entry is for ${newest}, not ${version}: bump with npm version and add the entry on top`);
});
