import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// CI is what keeps main tested between agents (deep review F8): it must keep running
// `npm test` on pushes to main and on pull requests.
test('the CI workflow runs npm test on pushes to main and on pull requests', () => {
  const workflow = readFileSync(new URL('../.github/workflows/test.yml', import.meta.url), 'utf8');
  assert.match(workflow, /^on:\n {2}push:\n {4}branches: \[main\]\n {2}pull_request:/m);
  assert.match(workflow, /node-version: 22\b/);
  assert.match(workflow, /^\s*- run: npm ci\b/m);
  assert.match(workflow, /^\s*- run: npm test$/m);
});
