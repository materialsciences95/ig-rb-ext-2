/**
 * Twitter/X video URL interceptor.
 *
 * Runs in the MAIN world (page JS context) at document_start so it hooks
 * fetch/XHR before any page scripts execute.  Captured video.twimg.com MP4
 * URLs and pbs.twimg.com thumbnail URLs are stored in hidden textareas that
 * the gallery content script reads during scans.
 */
(function () {
  var STORE_ID = '__gallery_tw_videos';
  var THUMB_STORE_ID = '__gallery_tw_thumbnails';
  // Each post's own media, as X's API answers name it (read by xArchive.ts): one line a post,
  // `<post id><TAB>[{"type","url","video"?}]`, so a post's pictures and video are known even when
  // the page never draws them (scrolled past, its player not mounted yet).
  var POST_STORE_ID = '__gallery_tw_posts';

  // Ensure store element exists (may not if body isn't ready yet)
  function getStore(id) {
    var s = document.getElementById(id);
    if (s) return s;
    // Body might not exist yet at document_start; create lazily
    var target = document.body || document.documentElement;
    if (!target) return null;
    s = document.createElement('textarea');
    s.id = id;
    s.style.display = 'none';
    target.appendChild(s);
    return s;
  }

  var BS = String.fromCharCode(92); // backslash
  var NL = String.fromCharCode(10);
  // The most videos (and posters) each store holds, the oldest going first: a tab open on X for
  // hours would otherwise keep every file its answers ever named, three times over.
  var MAX_VIDEOS = 2000;

  // A video's id across its files and posters (GalleryEngine.extractTwVideoId), else null.
  function videoId(url) {
    var num = url.match(/(?:amplify_video(?:_thumb)?|ext_tw_video(?:_thumb)?)\/(\d+)/);
    if (num) return num[1];
    var gif = url.match(/tweet_video(?:_thumb)?\/([^/.?]+)/);
    return gif ? 'tw_' + gif[1] : null;
  }
  // A file's size in pixels, from its address's WxH (GalleryEngine.parseTwResolution).
  function pixels(url) {
    var m = url.match(/\/(\d+)x(\d+)\//);
    return m ? parseInt(m[1], 10) * parseInt(m[2], 10) : 0;
  }

  // Each store: one address per video (a video's largest file, a video's first poster), those not yet
  // written (by video, so a burst writes only the best of each), and how many lines the page's store holds. `better(held, url)`: url replaces held.
  function makeStore(id, better) { return { id: id, byId: new Map(), pending: new Map(), lines: 0, better: better }; }
  var found = makeStore(STORE_ID, function (held, url) { return pixels(url) > pixels(held); });
  var thumbs = makeStore(THUMB_STORE_ID, function () { return false; });
  var posts = makeStore(POST_STORE_ID, function (held, line) { return held !== line; });

  function remember(store, url, key) {
    key = key || videoId(url) || url;
    var held = store.byId.get(key);
    if (held && (held === url || !store.better(held, url))) return;
    store.byId.delete(key);
    store.byId.set(key, url);
    if (store.byId.size > MAX_VIDEOS) store.byId.delete(store.byId.keys().next().value);
    store.pending.delete(key);
    store.pending.set(key, url);
    flush();
  }

  // New lines are appended (the readers read only what was added); once the store holds twice
  // what is kept, it is written again as what is kept, which the readers see as a shorter store.
  function write(store) {
    if (!store.pending.size) return;
    var s = getStore(store.id);
    if (!s) return;
    if (store.lines + store.pending.size > 2 * MAX_VIDEOS) {
      s.value = Array.from(store.byId.values()).join(NL);
      store.lines = store.byId.size;
    } else {
      s.value += (s.value ? NL : '') + Array.from(store.pending.values()).join(NL);
      store.lines += store.pending.size;
    }
    store.pending.clear();
  }

  // A burst of new URLs is written once, after it.
  var flushing = false;
  function flush() {
    if (flushing) return;
    flushing = true;
    setTimeout(function () {
      flushing = false;
      write(found);
      write(thumbs);
      write(posts);
    }, 100);
  }

  function clean(raw) {
    var u = raw;
    // Unescape JSON-encoded \/ sequences
    while (u.indexOf(BS + '/') !== -1) u = u.replace(BS + '/', '/');
    // Unescape \u0026 -> &
    while (u.indexOf(BS + 'u0026') !== -1) u = u.replace(BS + 'u0026', '&');
    // Unescape HTML entities
    while (u.indexOf('&amp;') !== -1) u = u.replace('&amp;', '&');
    return u;
  }

  function scan(text) {
    if (!text || typeof text !== 'string') return;

    // Scan for video URLs (existing logic)
    var needle = 'video.twimg.com';
    var idx = 0;

    while (true) {
      var p = text.indexOf(needle, idx);
      if (p === -1) break;

      // Walk backwards to find URL start (stop at whitespace or quotes)
      var start = p;
      while (start > 0 && text.charCodeAt(start - 1) > 32
        && text[start - 1] !== '"' && text[start - 1] !== "'") {
        start--;
      }

      // Walk forwards to find URL end
      var end = p + needle.length;
      while (end < text.length && text.charCodeAt(end) > 32
        && text[end] !== '"' && text[end] !== "'") {
        end++;
      }

      var raw = text.substring(start, end);
      if (raw.indexOf('.mp4') !== -1) {
        var u = clean(raw);
        if (u.indexOf('http') === 0) remember(found, u);
      }
      idx = end;
    }
    // Also scan for thumbnail URLs
    scanThumbnails(text);
    scanPosts(text);
  }

  // The largest MP4 of a video or GIF X names (its variants also hold an HLS playlist).
  function largestMp4(media) {
    var variants = (media.video_info && media.video_info.variants) || [];
    var best = null;
    for (var i = 0; i < variants.length; i++) {
      var v = variants[i];
      if (v && v.content_type === 'video/mp4' && typeof v.url === 'string' && (!best || (v.bitrate || 0) > (best.bitrate || 0))) best = v;
    }
    return best ? best.url : null;
  }

  // Every post in an API answer: an object with its id (`id_str`) and its media (`extended_entities`),
  // the tweet's `legacy` in X's GraphQL answers. A post it quotes is an object of its own, kept under its own id.
  function scanPosts(text) {
    if (text.indexOf('"extended_entities"') === -1) return;
    var data;
    try { data = JSON.parse(text); } catch (e) { return; }
    var stack = [data];
    while (stack.length) {
      var node = stack.pop();
      if (!node || typeof node !== 'object') continue;
      var media = node.extended_entities && node.extended_entities.media;
      if (typeof node.id_str === 'string' && Array.isArray(media)) {
        var list = [];
        for (var i = 0; i < media.length; i++) {
          var m = media[i];
          if (!m || typeof m.media_url_https !== 'string') continue;
          var item = { type: m.type, url: m.media_url_https };
          var file = m.type === 'photo' ? null : largestMp4(m);
          if (file) item.video = file;
          list.push(item);
        }
        if (list.length) remember(posts, node.id_str + '\t' + JSON.stringify(list), node.id_str);
      }
      for (var key in node) if (node[key] && typeof node[key] === 'object') stack.push(node[key]);
    }
  }

  function scanThumbnails(text) {
    if (!text || typeof text !== 'string') return;
    // Check for pbs.twimg.com thumbnail URLs
    var thumbPatterns = [
      /https?:[^"'\\]*pbs\.twimg\.com[^"'\\]*amplify_video_thumb[^"'\\]*/gi,
      /https?:[^"'\\]*pbs\.twimg\.com[^"'\\]*tweet_video_thumb[^"'\\]*/gi,
      /https?:[^"'\\]*pbs\.twimg\.com[^"'\\]*ext_tw_video_thumb[^"'\\]*/gi,
    ];
    for (var i = 0; i < thumbPatterns.length; i++) {
      var match;
      while ((match = thumbPatterns[i].exec(text)) !== null) {
        var url = match[0];
        // Clean up escaped characters
        url = url.replace(/\\\//g, '/').replace(/\\u0026/g, '&').replace(/&amp;/g, '&');
        if (url.indexOf('http') === 0) remember(thumbs, url);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 1. Hook fetch — captures API responses containing video variant URLs
  // ---------------------------------------------------------------------------
  // Only JSON (the API's answers) is read: media, streams and the rest are left alone,
  // so no response is held in memory twice or read to its end when it never ends.
  var origFetch = window.fetch;
  window.fetch = function () {
    var promise = origFetch.apply(this, arguments);
    promise.then(function (res) {
      try {
        if ((res.headers.get('content-type') || '').indexOf('json') !== -1) res.clone().text().then(scan).catch(function () { });
      } catch (e) { }
    }).catch(function () { });
    return promise;
  };

  // ---------------------------------------------------------------------------
  // 2. Hook XHR — same purpose, catches legacy/fallback requests
  // ---------------------------------------------------------------------------
  var origOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function () {
    this.addEventListener('load', function () {
      try { scan(this.responseText); } catch (e) { }
    });
    return origOpen.apply(this, arguments);
  };

  // ---------------------------------------------------------------------------
  // 3. Performance Resource Timing — catches video.twimg.com URLs from the
  //    browser's actual network log, including requests made before hooks were
  //    installed or video segments loaded by MSE.
  // ---------------------------------------------------------------------------
  function addDirectUrl(url) {
    // Check for video URLs
    if (url && url.indexOf('video.twimg.com') !== -1 && url.indexOf('.mp4') !== -1) {
      var cleaned = clean(url);
      if (cleaned.indexOf('http') === 0) remember(found, cleaned);
    }
    // Also check for thumbnail URLs (pbs.twimg.com)
    if (url && url.indexOf('pbs.twimg.com') !== -1 &&
        (/amplify_video_thumb|tweet_video_thumb|ext_tw_video_thumb/i.test(url))) {
      var cleanedThumb = clean(url);
      if (cleanedThumb.indexOf('http') === 0) remember(thumbs, cleanedThumb);
    }
  }

  // Scan resources already loaded (covers page-load and pre-hook requests)
  function scanExistingResources() {
    try {
      var entries = performance.getEntriesByType('resource');
      for (var i = 0; i < entries.length; i++) {
        addDirectUrl(entries[i].name);
      }
    } catch (e) { }
  }

  // Real-time observer for new resource loads (video segments, lazy fetches)
  try {
    var observer = new PerformanceObserver(function (list) {
      var entries = list.getEntries();
      for (var i = 0; i < entries.length; i++) {
        addDirectUrl(entries[i].name);
      }
    });
    observer.observe({ type: 'resource', buffered: true });
  } catch (e) {
    // buffered not supported — fall back to periodic scan
  }

  // Once the page has loaded, the resources so far. The observer above sees every later
  // one (observers get entries even when the page's resource buffer is full).
  if (document.readyState === 'complete') {
    scanExistingResources();
  } else {
    window.addEventListener('load', scanExistingResources);
  }
})();
