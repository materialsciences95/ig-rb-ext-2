import React, { useEffect, useRef, useState } from 'react';
import { boxOf, viewHeight, viewWidth } from '../lib/panelScale';
import { createPortal } from 'react-dom';
import { useTheme } from '../context/ThemeContext';
import { useLibrary, useLibraryActions } from '../context/LibraryContext';
import { useNearViewport } from '../lib/useNearViewport';
import { exportUrls, isAudioUrl, isPictureData, openPictureData, savePictureData } from '../lib/library/export';
import { googleVideoStream, isYouTubeUrl, pageKey, youTubeId } from '../lib/youtube';
import { isPageVideo, isStreamUrl, isVideoFile, VIDEO_KINDS, videoKind } from '../lib/pageVideo';
import { isLocalHost } from '../lib/localHost';
import { askYtDlp, describeDownload, directUrlFields } from '../lib/ytDlp';
import type { DownloadPlan } from '../lib/ytDlp';
import { instagramKind } from '../lib/igGroups';
import { savedId as idWhenSaved } from '../lib/library/model';
import type { LibraryItem } from '../lib/library/model';
import { FindSource, needsSource } from './FindSource';
import { offerUndo } from './Undo';
import { ANONYMOUS_MEDIA, copyText, useInExtensionWindow, usePanelPageUrl } from '../lib/panelWindow';

type YtDlpAction = 'urls' | 'download';

const siteOf = (url: string) => {
  try {
    const parsed = new URL(url);
    return /^https?:$/.test(parsed.protocol) ? parsed.origin : null;
  } catch { return null; }
};

/**
 * Whether this page is on the site an item was found on. A card loads the item's
 * media only then. Media loaded in a page is requested as that page, and the
 * page's site can see the address (its service worker is asked for it), so on any
 * other site a card would tell that site what is saved. A site already knows its own media.
 */
export const foundOnThisSite = (item: LibraryItem, pageUrl: string) => {
  const origin = siteOf(item.postUrl);
  return origin !== null && origin === siteOf(pageUrl);
};
export const ELSEWHERE_HINT = 'Shown only on the site it was found on, so other sites cannot see what you saved';
const SMALLER_COPY_HINT = 'The full size did not load (its site may refuse it here): this is the smaller copy the page showed';

const isLocalUrl = (url = '') => {
  try { return /^https?:$/.test(new URL(url).protocol) && isLocalHost(new URL(url).hostname); } catch { return false; }
};

/**
 * Whether the extension's window loads an item's media: from any site, but from the
 * local network only for an item found on a local page. A page can name a local address
 * (a router's); the browser keeps public pages from reaching it, not the extension's window.
 */
export const loadsInWindow = (item: LibraryItem) =>
  isLocalUrl(item.postUrl) || ![item.thumbnailUrl, item.mediaUrl, item.avatarUrl].some(url => isLocalUrl(url));

// Before the last try, a moment's wait: a site often refuses a burst of requests, not the file.
const RETRY_MS = 1500;
const TRIES = 3;
// The pointer rests this long on a thumbnail before its preview opens.
const PREVIEW_DELAY_MS = 300;

/**
 * How loading `url` goes. A site may refuse its media to a page that names
 * itself: an image that fails is tried again without the Referer, at once and
 * then after a moment. A new URL (an expired one replaced) starts over, and so
 * does `retry`. `anonymous` (the extension's window): never with cookies or the Referer.
 */
function useLoad(url: string, anonymous: boolean) {
  const [state, setState] = useState({ url, failures: 0 });
  const failures = state.url === url ? state.failures : 0;
  const failAgain = () => failures === TRIES - 2
    ? window.setTimeout(() => setState(now => now.url === url && now.failures === failures ? { url, failures: failures + 1 } : now), RETRY_MS)
    : setState({ url, failures: failures + 1 });
  return {
    failed: failures >= TRIES,
    /** The key of the image for this try: each try is a new element. */
    attempt: failures,
    image: { src: url, ...(anonymous ? ANONYMOUS_MEDIA : { referrerPolicy: failures ? 'no-referrer' as const : undefined }), onError: failAgain } as const,
    /** A video cannot leave out the Referer, so its first failure is final. */
    fail: () => setState({ url, failures: TRIES }),
    retry: () => setState({ url, failures: 0 }),
  };
}

interface Props {
  item: LibraryItem;
  /** The saved item this card's media is saved as, when it is. */
  savedId?: string;
  savedList?: boolean;
  /** Should be a stable function, so unchanged cards can skip re-rendering. */
  onRemove?: (item: LibraryItem) => void;
  expanded?: boolean;
  /** Gold outline marking the newest detected results, or a saved item that just changed */
  highlight?: boolean;
  /** An image the site offers in several sizes, this card its largest (SizesCard): how many, whether the others show. */
  sizes?: number;
  /** One of the others is the size saved (this one isn't): said on n sizes, so a closed stack shows it. */
  otherSizeSaved?: boolean;
  sizesOpen?: boolean;
  onToggleSizes?: () => void;
}

// Memoized: a library change re-renders only the cards whose props changed.
export const MediaCard = React.memo(function MediaCard({ item, savedId, savedList = false, onRemove, expanded, highlight, sizes, otherSizeSaved, sizesOpen, onToggleSizes }: Props) {
  const saved = !!savedId;
  const { colors } = useTheme();
  const { ready, dispatch, latest } = useLibraryActions();
  const [pending, setPending] = useState(false);
  const [copied, setCopied] = useState(false);
  const [download, setDownload] = useState<{ running?: boolean; error?: string; folder?: string }>({});
  const [ytDlp, setYtDlp] = useState<{ running?: YtDlpAction; failed?: YtDlpAction; error?: string; rateLimited?: boolean; folder?: string }>({});
  const [hover, setHover] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  // Media shows only while the card is near the screen, and is let go once it is far off (useNearViewport).
  const nearViewport = useNearViewport(ref);
  const measured = useRef('');
  // The smaller copy the page displayed of an image (its `thumbnailUrl`: X's `name=small` beside its `name=orig`).
  const smallerCopy = !item.isVideo && item.thumbnailUrl && item.thumbnailUrl !== item.mediaUrl ? item.thumbnailUrl : '';
  // A video's card shows its poster; an image's, its smaller copy when it has one: an original drawn in a 60 px
  // card is decoded whole (about 10 MB for X's 4096 px), and the hover preview, opening, saving and downloading
  // take the original anyway (deep review of 4.101.0, M2). An image with no copy shows itself.
  const thumbnail = (item.isVideo && item.thumbnailUrl) || smallerCopy || item.mediaUrl;
  // A page's video (`pageVideo`) is listed under its file, a picture of it or the page: what it can do is
  // what its addresses are (pageVideo.ts `videoKind`). Without a picture or a file it shows a placeholder.
  const videoOfPage = item.pageVideo ? videoKind(item) : undefined;
  const playable = item.pageVideo ? item.directUrls?.find(isVideoFile) ?? (isVideoFile(item.mediaUrl) ? item.mediaUrl : undefined) : item.isVideo ? item.mediaUrl : undefined;
  const noPicture = !!item.pageVideo && !item.thumbnailUrl && !playable;
  // What the hover preview plays or shows: a page's video plays its file, else shows its picture.
  const preview = item.pageVideo ? playable ?? item.thumbnailUrl : item.mediaUrl;
  // In the extension's window every card shows its media, asked for anonymously (lib/panelWindow.ts).
  const inWindow = useInExtensionWindow();
  const media = inWindow ? ANONYMOUS_MEDIA : {};
  const pageUrl = usePanelPageUrl();
  const here = inWindow ? loadsInWindow(item) : foundOnThisSite(item, pageUrl);
  // The card and the hover preview load on their own: one failing leaves the other.
  const small = useLoad(thumbnail, inWindow);
  const full = useLoad(preview ?? '', inWindow);
  // A preview whose original doesn't load shows the smaller copy (Google's thumbnail of a picture whose
  // site refuses it), saying so; a card whose smaller copy doesn't load shows the original.
  const copy = useLoad(smallerCopy, inWindow);
  const showsCopy = (load: { failed: boolean }) => load.failed && !!smallerCopy && !copy.failed;
  const original = useLoad(smallerCopy && small.failed ? item.mediaUrl : '', inWindow);
  // The page this item's files play on, which their site expects to be the one asking for them
  // (a download through yt-dlp names it): for direct URLs the page it links to, else the page it was found on.
  const page = item.directUrls?.length && item.linkUrl ? item.linkUrl : item.postUrl !== item.mediaUrl ? item.postUrl : item.linkUrl;
  // What on Instagram it was found on (a post, a reel, a story, a profile), which the list's grouping doesn't say.
  const kind = item.source === 'instagram' ? instagramKind(item.postUrl) : undefined;
  const dimensionLabel = item.width && item.height ? `${item.width} × ${item.height}` : item.isAudio ? 'Audio' : 'Dimensions unavailable';

  useEffect(() => {
    if (!hover) return;
    const close = () => setHover(null);
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') close(); };
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('keydown', key);
    };
  }, [hover]);

  const dimensions = (width: number, height: number) => {
    if (!width || !height || (item.width === width && item.height === height)) return;
    const key = `${width}:${height}`;
    if (measured.current === key) return;
    measured.current = key;
    void dispatch({ type: 'dimensions', mediaUrl: item.mediaUrl, width, height }).then(ok => {
      if (!ok) measured.current = '';
    });
  };
  // The original's size, where the card shows a smaller copy and the size isn't known: measured once, loaded but
  // never drawn, so not decoded (as SizesCard measures), and only where the card would load it.
  const unmeasured = !!smallerCopy && here && nearViewport && !(item.width && item.height);
  useEffect(() => {
    if (!unmeasured) return;
    const image = new Image();
    if (inWindow) image.referrerPolicy = ANONYMOUS_MEDIA.referrerPolicy;
    image.onload = () => dimensions(image.naturalWidth, image.naturalHeight);
    image.src = item.mediaUrl;
    return () => { image.onload = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `dimensions` is the card's, new each render
  }, [unmeasured, item.mediaUrl, inWindow]);
  // The preview is the thumbnail's: shown on its focus, or after the pointer rests on it a moment
  // (moving across a list fetches no card's full file), beside the card, else above or below it,
  // else not at all: never over the card's own buttons (deep review 4.101.0, D4).
  const resting = useRef(0);
  useEffect(() => () => clearTimeout(resting.current), []);
  const showPreview = () => {
    const bounds = ref.current && boxOf(ref.current);
    if (!bounds || item.isAudio || !here || !preview) return;
    const [viewW, viewH] = [viewWidth(), viewHeight()];
    const width = Math.min(380, viewW - 24);
    const height = Math.min(420, viewH - 24);
    const left = bounds.left >= width + 24 ? bounds.left - width - 12 : viewW - bounds.right >= width + 24 ? bounds.right + 12 : undefined;
    if (left !== undefined) return setHover({ left, top: Math.max(12, Math.min(bounds.top, viewH - height - 12)), width, height });
    const top = bounds.top >= height + 24 ? bounds.top - height - 12 : viewH - bounds.bottom >= height + 24 ? bounds.bottom + 12 : undefined;
    if (top !== undefined) setHover({ left: Math.max(12, Math.min(bounds.left, viewW - width - 12)), top, width, height });
  };
  const restOn = () => { clearTimeout(resting.current); resting.current = window.setTimeout(showPreview, PREVIEW_DELAY_MS); };
  const hidePreview = () => { clearTimeout(resting.current); setHover(null); };
  const toggleSaved = async () => {
    setPending(true);
    // Taken out of the saved list, it can be put back where it was for a moment (an archived one can't: the tab doesn't hold it).
    const saved = latest()?.saved ?? [];
    const at = saved.findIndex(other => other.id === savedId);
    const done = await dispatch(savedId ? { type: 'unsave', id: savedId } : { type: 'save', items: [item] });
    if (done && savedId && at >= 0) {
      const held = saved[at];
      offerUndo('panel', 'unsave', count => `Removed ${count} from saved`, () => dispatch({ type: 'resave', item: held, at }));
    }
    setPending(false);
  };
  const youTube = isYouTubeUrl(item.linkUrl);
  // The files behind this item: a YouTube video's audio (its full video comes from
  // yt-dlp), else the direct URLs of its linked page when known, else the media
  // itself with a video's separate audio stream.
  const fileUrls = youTube && item.audioUrl ? [item.audioUrl] : exportUrls(item);
  // Only on click. Video and audio are asked for as the item's page asks (through yt-dlp, into
  // the Downloads folder) when one is known; for the rest the browser's download settings decide.
  const streamed = item.isVideo || item.isAudio || !!item.directUrls?.length || !!item.audioUrl;
  const downloadFiles = async () => {
    setDownload({ running: true });
    const urls = savePictureData(fileUrls, item.title || 'picture');
    const reply: { error?: string; folder?: string } | undefined = !urls.length ? {}
      : await chrome.runtime.sendMessage({ channel: 'download', urls, referer: streamed ? page : undefined }).catch(error => ({ error: String(error) }));
    setDownload(reply?.error ? { error: `Download failed: ${reply.error}` } : { folder: reply?.folder });
  };
  // Ask the background to run yt-dlp on the linked page. 'urls' keeps the page's direct media
  // URLs on this item (saved first, when it isn't), replacing any found before. 'download'
  // (YouTube only, whose video and sound are separate streams) saves the full video with its
  // sound to disk, in two clicks: the first asks what would be saved and how large it is
  // (`plan`, which 'urls' learns too), the second starts it.
  const [plan, setPlan] = useState<DownloadPlan>();
  const runYtDlp = async (action: YtDlpAction) => {
    setYtDlp({ running: action });
    const starts = action === 'download' && !!plan;
    const reply = await askYtDlp(item, starts);
    if (reply.urls?.length) setPlan(reply.download ?? {});
    const keep = async () => {
      const fields = directUrlFields(item, reply);
      const id = savedId ?? (fields && await dispatch({ type: 'save', items: [item] }) ? idWhenSaved(item) : undefined);
      return !!fields && !!id && await dispatch({ type: 'refresh', id, fields });
    };
    const done = starts ? !!reply.started : action === 'download' ? !!reply.urls?.length : await keep();
    setYtDlp(done ? { folder: starts ? reply.folder : undefined } : { failed: action, error: reply.error || 'yt-dlp found nothing', rateLimited: reply.rateLimited });
  };
  // A YouTube video and a page's video: a link, or the video downloaded. Any other linked item: yt-dlp's URLs of its page.
  const asVideo = youTube || !!item.pageVideo;
  const ytDlpActions: YtDlpAction[] = !item.linkUrl ? [] : asVideo ? ['urls', 'download'] : ['urls'];
  const ytDlpLabel = (action: YtDlpAction) => action === 'download' ? plan ? `download ${describeDownload(plan)}` : 'download video'
    : asVideo ? 'get link' : 'yt-dlp';
  const ytDlpHint = (action: YtDlpAction) => action === 'download'
    ? ytDlp.folder ? `Downloading to ${ytDlp.folder}`
      : plan ? `Click to download it into your Downloads folder: the full video with its sound, ${describeDownload(plan)}${plan.size ? ' (yt-dlp\'s figure, which can be an estimate)' : ''}`
      : 'Download the full video, with sound, into your Downloads folder (yt-dlp). This click only checks what would be saved and how large it is; the next one downloads'
    : youTube ? 'Find direct links to this video\'s files, nothing downloaded (yt-dlp): its audio, and a video file with sound when YouTube has one, which is low quality (360p). '
      + 'Higher quality is picture and sound apart, which only a download joins. The links stop working after a few hours'
    : item.pageVideo ? `Find direct links to this video with yt-dlp, nothing downloaded: a file with sound, or picture and sound apart${item.playerUrl ? ' (the page, else the player it plays in)' : ''}. Such links often stop working after a while`
    : 'Run yt-dlp -g on the linked page and keep its media URLs with this item';
  // Inside the theme's element, for its colors; the preview is fixed, so it is not clipped by the list.
  const portalTarget = ref.current?.closest('[data-theme-root]') ?? document.body;
  const mediaStyle: React.CSSProperties = { width: '100%', height: '100%', objectFit: 'contain' };

  return <div ref={ref}
    className={highlight ? 'card card--new' : 'card'}
    style={{ display: 'flex', alignItems: 'center', gap: 10, padding: 8, margin: '0 2px',
      // Off-screen cards skip layout and paint.
      contentVisibility: 'auto', containIntrinsicSize: `auto ${expanded ? 98 : 78}px` }}>
    <a href={item.pageVideo ? item.directUrls?.[0] ?? item.linkUrl ?? item.mediaUrl : item.mediaUrl} target="_blank" rel="noopener noreferrer" aria-label="Open media"
      onClick={isPictureData(item.mediaUrl) ? event => { event.preventDefault(); openPictureData(item.mediaUrl); } : undefined}
      onMouseEnter={restOn} onMouseLeave={hidePreview} onFocus={showPreview} onBlur={hidePreview}
      style={{ width: expanded ? 80 : 60, height: expanded ? 80 : 60, flexShrink: 0,
        overflow: 'hidden', background: colors.thumbnailBg, display: 'grid', placeItems: 'center', color: colors.textMuted }}>
      {item.isAudio ? '♫' : !here ? <span title={ELSEWHERE_HINT} style={{ fontSize: 22 }}>{item.isVideo ? '🎞️' : '🖼️'}</span>
        : small.failed && smallerCopy && !original.failed ? <img key={`original-${original.attempt}`} alt="" decoding="async" style={mediaStyle} {...original.image}
          onLoad={event => dimensions(event.currentTarget.naturalWidth, event.currentTarget.naturalHeight)} />
        : noPicture ? <span title="The page shows no picture of it" style={{ fontSize: 22 }}>🎞️</span>
        : small.failed ? <span role="button" title="Try loading it again" style={{ fontSize: 10, textAlign: 'center', cursor: 'pointer' }}
          onClick={event => { event.preventDefault(); small.retry(); }}>Preview unavailable · retry</span> : !nearViewport ? null :
        // Videos with a poster show it; the video itself only plays in the hover preview.
        // Loaded while the card is near the screen (nearViewport): no lazy loading on top, which a scrolled list in a shadow root can stall.
        item.isVideo && item.thumbnailUrl ? <img key={small.attempt} alt="" decoding="async" style={mediaStyle} {...small.image} /> :
        item.isVideo ?
        <video src={playable ?? item.mediaUrl} {...media} muted playsInline preload="metadata" style={mediaStyle}
          onLoadedMetadata={event => dimensions(event.currentTarget.videoWidth, event.currentTarget.videoHeight)}
          onError={small.fail} /> :
        <img key={small.attempt} alt="" decoding="async" style={mediaStyle} {...small.image}
          onLoad={event => !smallerCopy && dimensions(event.currentTarget.naturalWidth, event.currentTarget.naturalHeight)} />}
    </a>
    <div style={{ flex: 1, minWidth: 0, fontSize: 11 }}>
      <div title={item.title || item.mediaUrl} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: colors.textPrimary }}>
        {item.avatarUrl && here && <img src={item.avatarUrl} {...media} alt="" loading="lazy" style={{ width: 14, height: 14, borderRadius: '50%', verticalAlign: 'middle', marginRight: 4 }} />}
        {item.title || (item.username ? `@${item.username}` : item.mediaUrl.split('/').pop()?.split('?')[0] || 'Media')}
      </div>
      {item.caption && <div title={item.caption} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: colors.textSecondary, marginTop: 2 }}>
        {item.caption}
      </div>}
      <div className="pixel-text" style={{ color: colors.textMuted, marginTop: 3 }}>
        {kind && <span style={{ color: colors.infoColor }}>{kind} · </span>}
        {isPageVideo(item, pageKey(pageUrl)) ? 'This page\'s video' : item.isAudio ? 'Audio' : item.isVideo ? 'Video' : youTubeId(item.linkUrl) ? 'YouTube video' : 'Image'}
        {videoOfPage && <span title={VIDEO_KINDS[videoOfPage].hint} style={{ color: colors.infoColor }}> · {VIDEO_KINDS[videoOfPage].label}</span>} · {dimensionLabel}
        {item.postedAt && ` · ${new Date(item.postedAt).toLocaleDateString()}`}
        {item.likes !== undefined && ` · ♥ ${item.likes.toLocaleString()}`}
        {item.reposts !== undefined && ` · 🔁 ${item.reposts.toLocaleString()}`}
      </div>
      {/* A bare URL from a file names its own file as its page: no source to link. */}
      {item.postUrl && item.postUrl !== item.mediaUrl && <a href={item.postUrl} target="_blank" rel="noopener noreferrer" style={{ color: colors.infoColor }}>Source post ↗</a>}
      {item.postUrl && item.postUrl !== item.mediaUrl && pageKey(item.postUrl) !== pageKey(pageUrl) && <GoToTab page={item.postUrl} />}
      {item.source === 'instagram' && item.username && /^[\w.]{1,30}$/.test(item.username) && <a href={`https://www.instagram.com/${item.username}/`}
        target="_blank" rel="noopener noreferrer" title={`@${item.username} on Instagram`} style={{ color: colors.infoColor, marginLeft: 6 }}>Profile ↗</a>}
      {needsSource(item) && <FindSource key={item.mediaUrl} item={item} savedId={savedId} />}
      {item.linkUrl && <a href={item.linkUrl} target="_blank" rel="noopener noreferrer" title={item.linkUrl} style={{ color: colors.infoColor, marginLeft: 6 }}>Link ↗</a>}
      {item.linkUrl && item.linkSuggestion && savedId && <LinkChoice id={savedId} current={item.linkUrl} other={item.linkSuggestion} />}
      {ytDlpActions.map(action => <button key={action} className="control"
        style={{ marginLeft: 8, color: ytDlp.failed === action ? colors.dangerColor : undefined }}
        disabled={!ready || !!ytDlp.running || ytDlp.rateLimited} onClick={() => void runYtDlp(action)}
        title={(ytDlp.failed === action && ytDlp.error) || `${ytDlpHint(action)}\nRuns on: ${item.linkUrl}`}>
        {ytDlp.running === action ? '…' : ytDlpLabel(action)}
      </button>)}
      {item.playerUrl && <a href={item.playerUrl} target="_blank" rel="noopener noreferrer" title={`The player it plays in: ${item.playerUrl}`} style={{ color: colors.infoColor, marginLeft: 6 }}>Player ↗</a>}
      {item.directUrls?.map(url => <StreamLink key={url} url={url} fallback={isAudioUrl(url) ? 'Audio' : isStreamUrl(url) ? 'Stream' : 'Video'} />)}
      {item.audioUrl && <StreamLink url={item.audioUrl} fallback="Audio" />}
      <div style={{ display: 'flex', gap: 12, marginTop: 5, flexWrap: 'wrap' }}>
        <button className="control" style={{ color: saved ? colors.successColor : undefined }}
          disabled={!ready || pending} onClick={() => void toggleSaved()}
          title={saved ? 'Remove from Saved' : 'Add to Saved'} aria-label={saved ? 'Remove from Saved' : 'Add to Saved'}>
          {pending ? '…' : savedList ? 'remove' : saved ? 'saved' : 'save'}
        </button>
        <button className="control" title={videoOfPage === 'player' ? 'Copy the address of the player it plays in, or of its page: it names no file' : undefined} onClick={() => {
          void copyText(videoOfPage === 'player' ? item.playerUrl ?? item.linkUrl ?? item.mediaUrl : exportUrls(item)[0]).then(() => setCopied(true), () => setCopied(false));
        }}>{copied ? 'copied' : 'copy'}</button>
        {videoOfPage !== 'player' && <button className="control" style={{ color: download.error ? colors.dangerColor : undefined }} disabled={download.running}
          onClick={() => void downloadFiles()} aria-label="Download to disk"
          title={download.error || (download.folder ? `Downloading to ${download.folder}` : youTube && item.audioUrl ? 'Download the audio alone to disk (the full video: download video)'
            : videoOfPage === 'stream' ? 'Download the stream as one file: yt-dlp joins its pieces (without yt-dlp the browser saves only the playlist)'
            : `Download to disk${fileUrls.length > 1 ? ` (${fileUrls.length} files: video and audio are separate)` : ''}`)}>
          {download.running ? '…' : youTube && item.audioUrl ? 'download audio' : videoOfPage === 'stream' ? 'download stream' : 'download'}
        </button>}
        {sizes && <button className={sizesOpen ? 'control control--on' : 'control'} onClick={onToggleSizes} aria-expanded={sizesOpen}
          title={`${sizesOpen ? 'Hide the other sizes' : 'The other sizes the site offers of this'}${otherSizeSaved ? ': another size is the one saved' : ''}`}>
          {sizes} sizes{otherSizeSaved ? ' · 1 saved' : ''}</button>}
        {onRemove && <button className="control" onClick={() => onRemove(item)} aria-label={sizes ? `Remove all ${sizes} sizes and block them` : 'Remove and block'}
          title={sizes ? `Remove all ${sizes} sizes and block them from future scans (saved copies are kept)` : 'Remove and block from future scans (saved copy is kept)'}>×</button>}
      </div>
    </div>
    {hover && createPortal(<div role="tooltip" className="box" style={{ position: 'fixed', ...hover, zIndex: 2147483647,
      pointerEvents: 'none', background: colors.panelBg, color: colors.textPrimary, padding: 10 }}>
      <div style={{ height: 'calc(100% - 28px)', display: 'grid', placeItems: 'center', background: colors.thumbnailBg }}>
        {showsCopy(full) ? <img key={`copy-${copy.attempt}`} alt="Smaller copy" title={SMALLER_COPY_HINT} style={mediaStyle} {...copy.image} />
          : full.failed ? 'Preview unavailable' : item.isVideo && preview === playable ?
          <video src={preview} poster={item.thumbnailUrl} {...media} autoPlay loop muted playsInline style={mediaStyle}
            onLoadedMetadata={event => dimensions(event.currentTarget.videoWidth, event.currentTarget.videoHeight)} onError={full.fail} /> :
          <img key={full.attempt} alt="Larger media preview" style={mediaStyle} {...full.image}
            onLoad={event => preview === item.mediaUrl && !item.isVideo && dimensions(event.currentTarget.naturalWidth, event.currentTarget.naturalHeight)} />}
      </div>
      <div className="pixel-text" style={{ fontSize: 12, lineHeight: '24px', textAlign: 'center' }}>{showsCopy(full) ? 'the full size did not load · smaller copy' : dimensionLabel}</div>
    </div>, portalTarget)}
  </div>;
});

// The link switcher's box closes this long after the pointer left it and its arrow, so it can be crossed to.
const LINK_CHOICE_CLOSE_MS = 300;

/**
 * ⇄ beside a saved item's **Link**, when a page showed a thumbnail of it linking elsewhere (`linkSuggestion`,
 * ThumbnailSaver `useLinkCheck`): hovered or clicked, a box with both links, the current one marked. **use this**
 * switches (the old link is then the one offered, to switch back); **keep** declines the other, not offered again.
 */
function LinkChoice({ id, current, other }: { id: string; current: string; other: string }) {
  const { colors } = useTheme();
  const { ready, dispatch } = useLibraryActions();
  const { state } = useLibrary();
  // Where the box goes (inside the theme's element, as the arrow is: never into the page itself) and where it sits.
  const [box, setBox] = useState<{ left: number; top: number; into: Element } | null>(null);
  const [busy, setBusy] = useState(false);
  const closing = useRef<number>();
  const arrow = useRef<HTMLButtonElement>(null);
  // Another saved item is the other page (its id): switching would make them one, which the library refuses.
  const taken = state.saved.some(item => item.id === `page:${pageKey(other)}` && item.id !== id);
  const open = () => {
    clearTimeout(closing.current);
    const into = arrow.current?.closest('[data-theme-root]');
    const bounds = arrow.current && boxOf(arrow.current);
    if (into && bounds) setBox({ left: Math.max(8, Math.min(bounds.left, viewWidth() - 328)), top: bounds.bottom + 4, into });
  };
  const closeSoon = () => { clearTimeout(closing.current); closing.current = window.setTimeout(() => setBox(null), LINK_CHOICE_CLOSE_MS); };
  useEffect(() => {
    if (!box) return;
    const close = () => setBox(null);
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') close(); };
    window.addEventListener('scroll', close, true);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('keydown', key);
    };
  }, [box]);
  useEffect(() => () => clearTimeout(closing.current), []);
  const choose = async (linkUrl: string) => {
    setBusy(true);
    await dispatch({ type: 'link', id, linkUrl, chosen: true });
    setBusy(false);
    setBox(null);
  };
  const row = (url: string, isCurrent: boolean) => <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, padding: '4px 0' }}>
    <span className="pixel-text" style={{ flexShrink: 0, width: 66, whiteSpace: 'nowrap', color: isCurrent ? colors.successColor : colors.textMuted }}>{isCurrent ? '● current' : '○ found'}</span>
    <a href={url} target="_blank" rel="noopener noreferrer" title={url}
      style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: colors.infoColor }}>{url.replace(/^https?:\/\/(www\.)?/, '')}</a>
    {isCurrent
      ? <button className="control" disabled={!ready || busy} onClick={() => void choose(current)} title="Keep this link; the other is not offered again">keep</button>
      : <button className="control" disabled={!ready || busy || taken} onClick={() => void choose(url)}
        title={taken ? 'Another saved item already links to this page' : 'Link this item to this page instead; the current link stays offered, to switch back'}>use this</button>}
  </div>;
  return <>
    <button ref={arrow} className="control" style={{ marginLeft: 4, color: colors.warningColor }}
      onMouseEnter={open} onMouseLeave={closeSoon} onFocus={open} onClick={() => box ? setBox(null) : open()}
      aria-expanded={!!box} aria-label="Another link was found for this item" title="Another link was found for this item: hover to compare">⇄</button>
    {box && createPortal(<div role="dialog" aria-label="Choose this item's link" className="box" onMouseEnter={open} onMouseLeave={closeSoon}
      style={{ position: 'fixed', left: box.left, top: box.top, width: 320, zIndex: 2147483647, pointerEvents: 'auto', background: colors.panelBg, color: colors.textPrimary, padding: '6px 10px', fontSize: 11 }}>
      {row(current, true)}
      {row(other, false)}
    </div>, box.into)}
  </>;
}

/**
 * **go to tab** on a card found on another page than the one shown (with "this page" off, the
 * detected list holds every tab's): brings forward the open tab showing that page, else the one
 * used last on its site (goToTab.ts, the worker's 'go-to-tab'). Only a real click asks; a page
 * can click its in-page panel's buttons, but such a click is not the user's (isTrusted false).
 */
function GoToTab({ page }: { page: string }) {
  const { colors } = useTheme();
  const [state, setState] = useState<{ busy?: boolean; error?: string; site?: boolean }>({});
  const go = async (event: React.MouseEvent) => {
    if (!event.isTrusted) return;
    setState({ busy: true });
    const reply: { ok?: boolean; exact?: boolean; error?: string } | undefined = await chrome.runtime.sendMessage({ channel: 'go-to-tab', page })
      .catch(error => ({ error: String(error) }));
    setState(reply?.ok ? { site: !reply.exact } : { error: reply?.error ?? 'No answer' });
  };
  return <button className="control" onClick={event => void go(event)} disabled={state.busy}
    style={{ marginLeft: 6, color: state.error ? colors.dangerColor : undefined }}
    title={state.error ?? (state.site ? `No open tab shows ${page}: went to the tab used last on its site` : `Switch to the open tab this was found in: ${page}`)}>
    {state.busy ? '…' : state.error ? 'not open' : 'go to tab'}
  </button>;
}

/**
 * A link to one of an item's files. A YouTube stream (googlevideo.com) says what it
 * is ("720p", "audio 160k") and, once its signed address has run out, that it has:
 * yt-dlp's button finds fresh ones.
 */
function StreamLink({ url, fallback }: { url: string; fallback: string }) {
  const { colors } = useTheme();
  const stream = googleVideoStream(url);
  const expired = !!stream?.expiresAt && stream.expiresAt < Date.now();
  return <a href={url} target="_blank" rel="noopener noreferrer"
    title={expired ? 'This address has expired: get link finds fresh ones' : stream?.expiresAt ? `Works until ${new Date(stream.expiresAt).toLocaleString()}` : url}
    style={{ color: expired ? colors.textMuted : colors.successColor, marginLeft: 6, textDecoration: expired ? 'line-through' : undefined }}>
    {stream?.label ?? fallback} ↗
  </a>;
}
