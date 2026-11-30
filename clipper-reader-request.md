# Asking Obsidian Web Clipper for its Reader (from the queue's **reader**)

The queue's **reader** (`src/background.ts` `readQueued`, 4.94.0) goes to the link in the tab, then
asks Obsidian Web Clipper to show its Reader over that page:

```js
chrome.runtime.sendMessage(clipperId, { action: 'enterReader', tabId })  // answered { success: true }
```

The Reader then sits in the site's own page, where ig-rb-ext stays on (its element is put back when
the Reader empties `<body>`: browser-guard's `keepInPage`), so **save slides**, **save article** and
the queue are there at once. The clipper's own Reader page (`reader.html?url=`) is no site's page:
no other extension can run there, which is why 4.93.0's way (opening that page) lost the extension.

The clipper as published answers no other extension (no `onMessageExternal`). Without an answer the
tab is still on the link and the queue says to press **Alt+Shift+R** (the clipper's shortcut). The
owner's fork (`klyle-11/obsidian-clipper`) needs these lines in `src/background.ts`, beside the
`toggle_reader` command's handler, whose steps they repeat:

```ts
// Another extension (ig-rb-ext's link queue) asks for the Reader over a tab. Only ever turns it on:
// a page already in the Reader is left as it is.
browser.runtime.onMessageExternal.addListener((request: any, _sender, sendResponse) => {
	if (request?.action !== 'enterReader' || typeof request.tabId !== 'number') return;
	const tabId: number = request.tabId;
	(async () => {
		const [{ result: active }] = await browser.scripting.executeScript({
			target: { tabId },
			func: () => document.documentElement.classList.contains('obsidian-reader-active'),
		});
		if (!active) {
			await ensureContentScriptLoadedInBackground(tabId);
			await injectReaderScript(tabId);
			const response = await browser.tabs.sendMessage(tabId, { action: 'toggleReaderMode' }) as { isActive?: boolean };
			readerModeState[tabId] = response?.isActive ?? false;
			debouncedUpdateContextMenu(tabId);
		}
		sendResponse({ success: true });
	})().catch(error => sendResponse({ success: false, error: String(error) }));
	return true;
});
```

To let only ig-rb-ext ask, compare `_sender.id` with its id (chrome://extensions; an unpacked build's
id changes with its folder unless its manifest has a `key`). Left open, any extension could turn the
Reader on in a tab, and nothing more.

Then set the fork's id in the queue's **reader id** (chrome://extensions, the clipper's card).
