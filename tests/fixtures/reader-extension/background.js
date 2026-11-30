// What the clipper's fork does when another extension asks for its Reader (clipper-reader-request.md):
// in the tab, what Reader.apply does to the page: <body> emptied, its own view built there.
chrome.runtime.onMessageExternal.addListener((request, sender, respond) => {
  if (request?.action !== 'enterReader' || typeof request.tabId !== 'number') return;
  chrome.scripting.executeScript({ target: { tabId: request.tabId }, func: () => {
    document.body.textContent = '';
    const reader = document.createElement('article');
    reader.id = 'reading';
    reader.textContent = `Reader: ${location.href}`;
    document.body.appendChild(reader);
  } }).then(() => respond({ success: true }), error => respond({ success: false, error: String(error) }));
  return true;
});
