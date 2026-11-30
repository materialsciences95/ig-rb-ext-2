// Where the panel is shown: in the page, or in the extension's own window (panel.html),
// which shows the page of the active tab. What depends on that asks here.

import { createContext, useContext, useEffect, useState } from 'react';

/** Set by the extension's window: the tab whose page it shows (none: id null, url ''). Null in the page itself. */
export const WindowTabContext = createContext<{ id: number | null; url: string } | null>(null);

/** Whether the panel is the extension's window, not part of a page. */
export const useInExtensionWindow = () => useContext(WindowTabContext) !== null;

/** The extension window's live inner width; null while the panel is in a page. */
export function useExtensionWindowWidth(): number | null {
  const inWindow = useInExtensionWindow();
  // Render narrow until Chrome reports the popup's bounds. `innerWidth` can be a
  // fixed test viewport and is not necessarily the native popup's width.
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!inWindow) return;
    let id: number | undefined;
    const resized = (win: chrome.windows.Window) => {
      if (id === undefined) id = win.id;
      if (win.id === id) setWidth(win.width ?? window.innerWidth);
    };
    // In a popup, or a browser that tells nothing of its windows: the page's own width.
    const read = () => chrome.windows?.getCurrent ? void chrome.windows.getCurrent().then(resized, () => setWidth(window.innerWidth)) : setWidth(window.innerWidth);
    read();
    window.addEventListener('resize', read);
    chrome.windows?.onBoundsChanged?.addListener(resized); // not in Safari: the resize event alone tells it there
    return () => {
      window.removeEventListener('resize', read);
      chrome.windows?.onBoundsChanged?.removeListener(resized);
    };
  }, [inWindow]);
  return inWindow ? width : null;
}

/** The address of the page the panel is about: its own page, or the tab's in the extension's window. */
export const usePanelPageUrl = () => {
  const tab = useContext(WindowTabContext);
  return tab ? tab.url : location.href;
};

export const copyText = (text: string) => navigator.clipboard.writeText(text);

/**
 * How the panel's pictures and videos are asked for in the extension's window: without
 * the Referer, and (the background's session rule) without cookies, setting none. No
 * site's service worker sees an extension page's requests, so the window shows every
 * card's media and no site learns who asked. (Not crossorigin="anonymous": Chrome still
 * sends an extension's cookies then, and names the extension in an Origin header.)
 */
export const ANONYMOUS_MEDIA = { referrerPolicy: 'no-referrer' } as const;
