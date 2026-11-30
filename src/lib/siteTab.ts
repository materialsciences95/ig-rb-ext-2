// One tab of a site holds the extension at a time: the tab last used. Tabs each held the panel's
// tree, what their scans found and a copy of the detected list (1 to 4 MB of heap each, measured
// at 4.84.0), though only one is in front of the user. A tab is in use when it is shown (loaded
// in front, or switched to), when its window takes the focus, when the pointer moves or presses
// on its page (a window beside the focused one), or when the extension's window asks for its
// page; it then tells the worker, which has the site's other tabs rest (background.ts, 'site-tab'). A resting tab takes down everything it mounted and keeps these
// listeners only; in use again, it mounts anew, as a page just loaded does. A tab at work (a page
// action running, Instagram's auto-capture) rests once the work is done. A tab loaded in the
// background mounts nothing until it is shown.

import { useEffect } from 'react';
import { byUser, fromOwnExtension } from '../../packages/browser-guard/src/senders';
import { PANEL_PORT } from './agentPort';

const CHANNEL = 'site-tab';

// Work under way in this tab, which a rest would cut short.
let atWork = 0;
let workDone = () => {};

/** Keeps the tab from resting until the function returned is called (asked to meanwhile, it rests then). */
export function keepAwake(): () => void {
  atWork++;
  return () => { if (!--atWork) workDone(); };
}

/** Keeps the tab from resting while `working`. */
export function useKeptAwake(working: boolean): void {
  useEffect(() => working ? keepAwake() : undefined, [working]);
}

/**
 * Calls `show` while this tab is its site's tab in use and `hide` once another is.
 * Returns how to stop (the extension turned off or replaced here): it calls neither again.
 */
export function siteTab(show: () => void, hide: () => void): () => void {
  let awake = false;
  // Asked to rest while at work: done when the work is, unless the tab is used again first.
  let restAsked = false;

  const use = () => {
    if (awake && !restAsked) return;
    restAsked = false;
    if (!awake) {
      awake = true;
      listenAtRest(false);
      show();
    }
    chrome.runtime.sendMessage({ channel: CHANNEL }).catch(() => {});
  };
  const rest = () => {
    restAsked = atWork > 0;
    if (!awake || restAsked) return;
    awake = false;
    hide();
    listenAtRest(true);
  };
  // Only the browser's own events count: a page can make up both.
  const shown = (event: Event) => { if (byUser(event) && !document.hidden) use(); };
  const focused = (event: Event) => { if (byUser(event)) use(); };
  const asked = (message: { channel?: string }, sender: chrome.runtime.MessageSender) => {
    if (fromOwnExtension(sender) && message?.channel === CHANNEL) rest();
  };
  // The extension's window connecting to a resting tab (it follows the tab in front): the port is
  // closed, and the window's next try (agentPort.ts connectToTab) finds the agents mounted.
  function wanted(port: chrome.runtime.Port) {
    if (port.name !== PANEL_PORT || port.sender?.id !== chrome.runtime.id) return;
    port.disconnect();
    use();
  }

  // What only a resting tab hears: the user's pointer on the page, and the extension's window.
  const pointed = (event: Event) => { if (byUser(event)) use(); };
  function listenAtRest(listen: boolean) {
    for (const type of ['pointermove', 'pointerdown']) {
      if (listen) window.addEventListener(type, pointed, { capture: true, passive: true });
      else window.removeEventListener(type, pointed, { capture: true });
    }
    if (listen) chrome.runtime.onConnect.addListener(wanted);
    else chrome.runtime.onConnect.removeListener(wanted);
  }

  workDone = () => { if (restAsked) rest(); };
  document.addEventListener('visibilitychange', shown);
  window.addEventListener('focus', focused);
  chrome.runtime.onMessage.addListener(asked);
  if (document.hidden) listenAtRest(true);
  else use();

  return () => {
    workDone = () => {};
    document.removeEventListener('visibilitychange', shown);
    window.removeEventListener('focus', focused);
    chrome.runtime.onMessage.removeListener(asked);
    listenAtRest(false);
  };
}
