// Runs the browser suites a change needs (tests/browser-map.mjs), building only what they load,
// and prints one line per suite: a passing suite's output is dropped, a failing one's tail kept.
//
//   node scripts/test-browser.mjs                 the suites the branch's changes need (npm run test:changed)
//   node scripts/test-browser.mjs --all           every suite (npm run test:browser)
//   node scripts/test-browser.mjs --dry           say which suites and why, run nothing
//   node scripts/test-browser.mjs --base <ref>    changes since <ref> (default: where HEAD left origin/main)
//   node scripts/test-browser.mjs <file>…         as if these files changed; a suite's own file runs it
//
// Changes are the commits since the base plus what is staged, unstaged or untracked.
import { spawn, execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { basename } from 'node:path';
import { browserTests, SHIPPED, ALWAYS, FALLBACK, HUBS, EVERYTHING } from '../tests/browser-map.mjs';

const args = process.argv.slice(2);
const flag = name => args.includes(name);
const baseAt = args.indexOf('--base');
const base = baseAt >= 0 ? args[baseAt + 1] : 'origin/main';
const files = args.filter((arg, i) => !arg.startsWith('--') && (baseAt < 0 || i !== baseAt + 1));

const git = (...argv) => execFileSync('git', argv, { encoding: 'utf8' }).split('\n').filter(Boolean);

function changedFiles() {
  if (files.length) return files;
  const since = git('merge-base', 'HEAD', base)[0];
  return [...new Set([...git('diff', '--name-only', since), ...git('ls-files', '--others', '--exclude-standard')])]
    .filter(path => !versionOnly(since, path));
}

/** Each commit bumps the version in package.json, package-lock.json and manifest.json: that alone tests nothing. */
function versionOnly(since, path) {
  if (!['package.json', 'package-lock.json', 'manifest.json'].includes(path)) return false;
  return git('diff', '-U0', since, '--', path).filter(line => /^[+-](?![+-])/.test(line)).every(line => /^[+-]\s*"version":/.test(line));
}

/** The suites `changed` needs, each with the first reason it was picked. */
export function pick(changed) {
  const picked = new Map();
  const add = (file, why) => { if (!picked.has(file)) picked.set(file, why); };
  const texts = new Map(browserTests.map(({ file }) => [file, readFileSync(file, 'utf8')]));
  for (const path of changed) {
    if (path.endsWith('.md')) continue;
    if (EVERYTHING.some(prefix => path.startsWith(prefix))) for (const { file } of browserTests) add(file, `${path} (every suite depends on it)`);
    // A fixture or a test helper is picked up by its file name too: suites import or read it by name.
    const name = /^(tests|packages\/browser-guard\/testing)\//.test(path) ? basename(path) : null;
    let covered = false;
    for (const { file, covers } of browserTests) {
      const text = texts.get(file);
      if (path === file || covers.some(prefix => path.startsWith(prefix)) || text.includes(path) || (name && text.includes(name))) { add(file, path); covered = true; }
    }
    if (SHIPPED.some(prefix => path.startsWith(prefix))) {
      for (const file of ALWAYS) add(file, `${path} (always for a shipped file)`);
      if (!covered || HUBS.some(prefix => path.startsWith(prefix))) for (const file of FALLBACK) add(file, `${path} (a shared file, or no suite covers it)`);
    }
  }
  return browserTests.filter(({ file }) => picked.has(file)).map(({ file }) => ({ file, why: picked.get(file) }));
}

/** The build a suite loads, as its file names it. */
function buildOf(file) {
  const text = readFileSync(file, 'utf8');
  if (text.includes("'dist-orion-test'")) return 'dist-orion-test';
  if (text.includes("'dist-test'")) return 'dist-test';
  if (text.includes("'dist'")) return 'dist';
  return null;
}

/** Playwright's Chromium, or the newest one installed beside it (a cloud session's /opt/pw-browsers). */
async function chromeExecutable() {
  if (process.env.CHROME_EXECUTABLE) return process.env.CHROME_EXECUTABLE;
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
  if (existsSync(chromium.executablePath())) return undefined;
  const root = process.env.PLAYWRIGHT_BROWSERS_PATH || '/opt/pw-browsers';
  const found = existsSync(root) ? readdirSync(root).filter(name => /^chromium-\d+$/.test(name)).sort((a, b) => b.split('-')[1] - a.split('-')[1])
    .flatMap(name => ['chrome-linux64', 'chrome-linux'].map(dir => `${root}/${name}/${dir}/chrome`)).find(existsSync) : undefined;
  return found;
}

function run(command, argv, env) {
  return new Promise(resolve => {
    const started = Date.now();
    const child = spawn(command, argv, { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    child.stdout.on('data', chunk => { output += chunk; });
    child.stderr.on('data', chunk => { output += chunk; });
    child.on('close', code => resolve({ code, output, seconds: ((Date.now() - started) / 1000).toFixed(1) }));
  });
}

const tail = output => output.trimEnd().split('\n').slice(-40).map(line => `    ${line}`).join('\n');

async function main() {
  const suites = flag('--all') ? browserTests.map(({ file }) => ({ file, why: '--all' })) : pick(changedFiles());
  if (!suites.length) { console.log('No browser suite covers these changes.'); return; }
  console.log(`${suites.length} of ${browserTests.length} browser suites:`);
  for (const { file, why } of suites) console.log(`  ${file}  ← ${why}`);
  if (flag('--dry')) return;

  const env = { ...process.env };
  const chrome = await chromeExecutable();
  if (chrome) env.CHROME_EXECUTABLE = chrome;

  const builds = new Set(suites.map(({ file }) => buildOf(file)));
  const steps = [];
  if (builds.has('dist')) steps.push(['npm', ['run', 'build']]);
  if (builds.has('dist-test') || builds.has('dist-orion-test')) steps.push(['npm', ['run', 'build:test']]);
  if (builds.has('dist-orion-test')) steps.push(['node', ['scripts/orion.mjs', 'dist-test', 'dist-orion-test']]);
  for (const [command, argv] of steps) {
    const result = await run(command, argv, env);
    console.log(`${result.code ? '✗' : '✓'} ${command} ${argv.join(' ')}  ${result.seconds}s`);
    if (result.code) { console.log(tail(result.output)); process.exit(1); }
  }

  const failed = [];
  for (const { file } of suites) {
    const result = await run('node', [file], env);
    console.log(`${result.code ? '✗' : '✓'} ${file}  ${result.seconds}s`);
    if (result.code) { failed.push(file); console.log(tail(result.output)); }
  }
  console.log(failed.length ? `${failed.length} of ${suites.length} failed: ${failed.join(' ')}` : `all ${suites.length} passed`);
  process.exitCode = failed.length ? 1 : 0;
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
