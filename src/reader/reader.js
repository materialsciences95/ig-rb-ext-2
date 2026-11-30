// Shows a clean copy (html → Open clean copy) handed over by the background worker,
// which keeps it only until this page asks for it: a reload finds it gone.
const id = location.hash.slice(1);
const source = document.getElementById('source');

chrome.runtime.sendMessage({ channel: 'reader-copy', id }).then(copy => {
  if (!copy?.html) {
    source.textContent = 'This copy is no longer kept: open it again from the page.';
    return;
  }
  document.title = `Clean copy: ${copy.title || copy.url}`;
  source.textContent = `Clean copy of ${copy.url}`;
  source.title = copy.url;
  // Links in the copy open in new tabs, not inside it.
  document.getElementById('copy').srcdoc = copy.html.replace(/<head>/i, '<head><base target="_blank">');
  const save = document.getElementById('save');
  save.href = URL.createObjectURL(new Blob([copy.html], { type: 'text/html' }));
  save.download = copy.filename;
  save.hidden = false;
}, () => { source.textContent = 'The extension did not answer: open the copy again from the page.'; });
