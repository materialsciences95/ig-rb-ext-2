// One tab of a site holds the extension at a time (src/lib/siteTab.ts): when a tab mounts, rests
// and mounts again, with the browser stood in for.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const result = await build({ entryPoints: ['src/lib/siteTab.ts'], bundle: true, write: false, platform: 'node', format: 'esm' });
const { siteTab, keepAwake } = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);

const OWN = 'own-extension-id';

/** A tab's page and the extension's APIs in it; `hidden`: a background tab. */
function tab({ hidden = false } = {}) {
  const listeners = { visibilitychange: new Set(), focus: new Set(), pointermove: new Set(), pointerdown: new Set(), message: new Set(), connect: new Set() };
  const event = name => ({
    addListener: listener => listeners[name].add(listener),
    removeListener: listener => listeners[name].delete(listener),
  });
  const sent = [];
  globalThis.document = {
    hidden,
    addEventListener: (type, listener) => listeners[type].add(listener),
    removeEventListener: (type, listener) => listeners[type].delete(listener),
  };
  globalThis.window = {
    addEventListener: (type, listener) => listeners[type].add(listener),
    removeEventListener: (type, listener) => listeners[type].delete(listener),
  };
  globalThis.chrome = {
    runtime: { id: OWN, onMessage: event('message'), onConnect: event('connect'), sendMessage: async message => void sent.push(message) },
  };
  const state = { mounts: 0, mounted: false };
  const stop = siteTab(() => { state.mounts++; state.mounted = true; }, () => { state.mounted = false; });
  const fire = (name, ...args) => [...listeners[name]].forEach(listener => listener(...args));
  return {
    state, sent, stop, listeners,
    /** The worker's word that another tab of the site is in use (`from`: who sent it). */
    rest: (from = OWN) => fire('message', { channel: 'site-tab' }, { id: from }),
    show: (isTrusted = true) => { globalThis.document.hidden = false; fire('visibilitychange', { isTrusted }); },
    focus: (isTrusted = true) => fire('focus', { isTrusted }),
    point: (isTrusted = true, type = 'pointermove') => fire(type, { isTrusted }),
    /** The extension's window connecting; returns whether the port was closed on it. */
    connect: (name = 'panel', from = OWN) => {
      let closed = false;
      fire('connect', { name, sender: { id: from }, disconnect: () => { closed = true; } });
      return closed;
    },
  };
}

test('a tab loaded in front mounts and says it is in use; told another is, it rests; used again, it mounts anew', () => {
  const page = tab();
  assert.deepEqual([page.state.mounted, page.sent], [true, [{ channel: 'site-tab' }]]);
  // Shown or focused while in use: nothing more to mount or say.
  page.focus();
  page.show();
  assert.deepEqual([page.state.mounts, page.sent.length], [1, 1]);

  page.rest();
  assert.equal(page.state.mounted, false);
  page.focus(); // its window takes the focus
  assert.deepEqual([page.state.mounted, page.state.mounts, page.sent.length], [true, 2, 2]);
  page.rest();
  page.show(); // switched to
  assert.deepEqual([page.state.mounted, page.state.mounts, page.sent.length], [true, 3, 3]);
  page.rest();
  page.point(); // the pointer over it, in a window beside the focused one
  assert.deepEqual([page.state.mounted, page.state.mounts, page.sent.length], [true, 4, 4]);
  // In use, the pointer isn't listened for.
  assert.deepEqual([page.listeners.pointermove.size, page.listeners.pointerdown.size], [0, 0]);
  page.rest();
  page.point(true, 'pointerdown');
  assert.equal(page.state.mounted, true);
  page.stop();
});

test('a tab loaded in the background mounts nothing until it is shown', () => {
  const page = tab({ hidden: true });
  assert.deepEqual([page.state.mounts, page.sent], [0, []]);
  page.show();
  assert.deepEqual([page.state.mounted, page.sent.length], [true, 1]);
  page.stop();
});

test('only the browser\'s own events and the extension\'s own messages count', () => {
  const page = tab();
  page.rest('another-extension');
  assert.equal(page.state.mounted, true, 'another extension can\'t make it rest');
  page.rest();
  page.focus(false);
  page.show(false);
  page.point(false);
  page.point(false, 'pointerdown');
  assert.equal(page.state.mounted, false, 'events the page made up don\'t wake it');
  assert.equal(page.connect('panel', 'another-extension'), false);
  assert.equal(page.connect('another-port'), false);
  assert.equal(page.state.mounted, false, 'nor does a port that isn\'t the extension window\'s');
  page.stop();
});

test('a resting tab the extension\'s window connects to mounts, and closes that port for the window to try again', () => {
  const page = tab();
  page.rest();
  assert.equal(page.connect(), true, 'the port is closed: nothing serves it yet');
  assert.deepEqual([page.state.mounted, page.sent.length], [true, 2]);
  // In use, the port is the mounted agents' to answer: this listener is gone.
  assert.equal(page.listeners.connect.size, 0);
  page.stop();
});

test('a tab at work rests once the work is done, unless it is used again first', () => {
  const page = tab();
  const done = keepAwake();
  const alsoDone = keepAwake();
  page.rest();
  assert.equal(page.state.mounted, true, 'at work: it stays');
  done();
  assert.equal(page.state.mounted, true, 'other work is still under way');
  alsoDone();
  assert.equal(page.state.mounted, false, 'the work done, it rests');

  page.focus();
  const again = keepAwake();
  page.rest();
  page.focus(); // used again while at work: it is the site's tab once more, and says so
  assert.equal(page.sent.length, 3);
  again();
  assert.equal(page.state.mounted, true, 'used again first: it stays');
  page.stop();
});

test('stopped (the site turned off), it leaves no listener and mounts no more', () => {
  const page = tab();
  page.rest();
  page.stop();
  assert.deepEqual(Object.values(page.listeners).map(set => set.size), [0, 0, 0, 0, 0, 0]);
  const mounts = page.state.mounts;
  keepAwake()();
  assert.equal(page.state.mounts, mounts);
});
