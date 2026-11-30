import { useState } from 'react';
import { instagramKind } from '../lib/igGroups';
import { useTheme } from '../context/ThemeContext';
import { useLibraryActions, useSavedLookup } from '../context/LibraryContext';
import type { LibraryItem } from '../lib/library/model';
import { ELSEWHERE_HINT, foundOnThisSite, loadsInWindow } from './MediaCard';
import { SizesCard } from './SizesCard';
import { downloadBlob, exportUrls, savePictureData } from '../lib/library/export';
import { exportPost, POST_EXPORTS, type PostExportFormat } from '../lib/carouselExport';
import { Dropdown } from './Dropdown';
import { ANONYMOUS_MEDIA, useInExtensionWindow, usePanelPageUrl } from '../lib/panelWindow';


interface Props {
  /** Its images, each as the sizes the site offers of it, largest first (SizesCard). */
  images: LibraryItem[][];
  /** The post they are the media of (an Instagram carousel), instead of a numbered burst. */
  postUrl?: string;
  expanded?: boolean;
  newest: Set<string>;
  onRemove: (url: string) => void;
}

const fileName = (url: string) => url.split('?')[0].split('/').pop() || url;

/** A numbered burst (frame_001 … frame_012), or the media of one post, shown as one collapsible entry. */
export function SequenceGroupCard({ images, postUrl, expanded, newest, onRemove }: Props) {
  const { colors } = useTheme();
  const { dispatch } = useLibraryActions();
  const savedItem = useSavedLookup();
  const [open, setOpen] = useState(false);
  // Each image as its largest size: what it shows and what saving saves.
  const items = images.map(sizes => sizes[0]);
  const pageUrl = usePanelPageUrl();
  // In the extension's window it shows, asked for anonymously (lib/panelWindow.ts).
  const inWindow = useInExtensionWindow();
  const [pending, setPending] = useState(false);
  // A post opens on its first slide; a burst shows its latest frame.
  const cover = postUrl ? items[0] : items[items.length - 1];
  const videos = items.filter(item => item.isVideo).length;
  // The post's account, when found: "3 from one @user post".
  const account = postUrl ? items.map(item => item.username).find(name => name && /^[\w.]{1,30}$/.test(name)) : undefined;
  const highlight = images.some(sizes => sizes.some(item => newest.has(item.mediaUrl)));
  const unsaved = items.filter(item => !savedItem(item));
  // The group they would be saved as; saved before as single items (or before 4.76.0), they can be saved as it again.
  const group = postUrl ?? items[0].mediaUrl;
  const ungrouped = items.filter(item => savedItem(item)?.group !== group);
  const size = expanded ? 80 : 60;

  const saveAll = async () => {
    setPending(true);
    // Saved as a group, every one of them (those saved before too): a JSON export keeps them one entry.
    await dispatch({ type: 'save', items: items.map(item => ({ ...item, group })) });
    setPending(false);
  };

  // Every file of the group, each image as its largest size, a video with its sound. Video and audio are asked
  // for as their page asks (through yt-dlp, into the Downloads folder), as a card's download does; the rest by the browser.
  const [download, setDownload] = useState<{ running?: boolean; error?: string; folder?: string }>({});
  const files = items.reduce((count, item) => count + exportUrls(item).length, 0);
  const downloadAll = async () => {
    setDownload({ running: true });
    const streamed = (item: LibraryItem) => item.isVideo || item.isAudio || !!item.audioUrl;
    const ask = (urls: string[], referer?: string): Promise<{ error?: string; folder?: string }> => urls.length
      ? chrome.runtime.sendMessage({ channel: 'download', urls, referer }).then(reply => reply ?? {}, error => ({ error: String(error) }))
      : Promise.resolve({});
    const replies = await Promise.all([
      ask(items.filter(item => !streamed(item)).flatMap(item => savePictureData(exportUrls(item), item.title || 'picture'))),
      ...items.filter(streamed).map(item => ask(exportUrls(item), item.postUrl !== item.mediaUrl ? item.postUrl : undefined)),
    ]);
    const error = replies.find(reply => reply.error)?.error;
    setDownload(error ? { error: `Download failed: ${error}` } : { folder: replies.find(reply => reply.folder)?.folder });
  };

  // A post as one file, its details first and its slides in order (lib/carouselExport.ts).
  const [exported, setExported] = useState<{ running?: PostExportFormat; error?: string }>({});
  const exportAs = async (format: PostExportFormat) => {
    if (!postUrl) return;
    setExported({ running: format });
    try {
      const { blob, filename } = await exportPost(postUrl, items, format);
      downloadBlob(blob, filename);
      setExported({});
    } catch (error) {
      setExported({ error: `Export failed: ${error instanceof Error ? error.message : String(error)}` });
    }
  };

  return <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
    <div className={highlight ? 'card card--new' : 'card'} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: 8, margin: '0 2px' }}>
      {/* Stacked-card look signals several items; like a card's, it opens the media in a new tab */}
      <a href={cover.mediaUrl} target="_blank" rel="noopener noreferrer" aria-label="Open media" style={{ position: 'relative', display: 'block', width: size, height: size, flexShrink: 0 }}>
        <div style={{ position: 'absolute', inset: '0 0 0 6px', background: colors.thumbnailBg, opacity: 0.5, transform: 'translate(4px, -4px)' }} />
        {(inWindow ? loadsInWindow(cover) : foundOnThisSite(cover, pageUrl))
          ? <img src={(cover.isVideo && cover.thumbnailUrl) || cover.mediaUrl} {...(inWindow ? ANONYMOUS_MEDIA : {})} alt=""
            style={{ position: 'relative', display: 'block', width: '100%', height: '100%', objectFit: 'cover', background: colors.thumbnailBg }} />
          : <div title={ELSEWHERE_HINT} style={{ position: 'relative', width: '100%', height: '100%', display: 'grid', placeItems: 'center',
            background: colors.thumbnailBg, fontSize: 22 }}>{cover.isVideo ? '🎞️' : '🖼️'}</div>}
      </a>
      <div style={{ flex: 1, minWidth: 0, fontSize: 11 }}>
        <div style={{ color: colors.textPrimary }}><span className="pixel-text">{postUrl
          ? `${items.length} from one ${account ? `@${account} ` : ''}${(instagramKind(postUrl) ?? 'post').toLowerCase()}${videos ? ` · ${videos} video${videos > 1 ? 's' : ''}` : ''}`
          : `${items.length} similar ${cover.isVideo ? 'videos' : 'images'}`}</span></div>
        <div title={items.map(item => item.mediaUrl).join('\n')}
          style={{ color: colors.textMuted, marginTop: 3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {postUrl
            ? <a href={postUrl} target="_blank" rel="noopener noreferrer" style={{ color: 'inherit' }}>{postUrl.replace(/^https:\/\/(www\.)?/, '')}</a>
            : <>{fileName(items[0].mediaUrl)} → {fileName(cover.mediaUrl)}</>}
        </div>
        <div style={{ display: 'flex', gap: 12, marginTop: 5, flexWrap: 'wrap' }}>
          <button className={open ? 'control control--on' : 'control'} onClick={() => setOpen(!open)} aria-expanded={open}>{open ? 'collapse' : 'expand'}</button>
          <button className="control" style={{ color: ungrouped.length ? undefined : colors.successColor }}
            disabled={pending || !ungrouped.length} onClick={() => void saveAll()}
            title={!unsaved.length && ungrouped.length ? 'All saved, not as one group: save them as one, so a JSON export lists them together' : undefined}>
            {pending ? '…' : unsaved.length ? `save all ${unsaved.length}` : ungrouped.length ? 'save as group' : 'all saved'}
          </button>
          <button className="control" style={{ color: download.error ? colors.dangerColor : undefined }} disabled={download.running}
            onClick={() => void downloadAll()} aria-label={`Download all ${items.length} to disk`}
            title={download.error || (download.folder ? `Videos downloading to ${download.folder}; pictures where the browser saves downloads`
              : `Download all ${items.length} to disk, each picture at its largest size, a video with its sound (${files} file${files === 1 ? '' : 's'})`)}>
            {download.running ? '…' : `download all ${items.length}`}
          </button>
          {postUrl && <Dropdown label={exported.running ? 'exporting…' : exported.error ? 'export ✕' : 'export ▾'}
            title={exported.error ?? `Export the ${items.length} in order as one file, the post's account, date, caption and link first`}
            items={POST_EXPORTS.map(({ format, label, hint }) => ({ label, title: hint, onClick: () => { if (!exported.running) void exportAs(format); } }))} />}
          <button className="control" onClick={() => images.flat().forEach(item => onRemove(item.mediaUrl))}
            title="Remove and block every item in this group (saved copies are kept)">remove all</button>
        </div>
      </div>
    </div>
    {open && <div style={{ display: 'flex', flexDirection: 'column', gap: 6, paddingLeft: 12, borderLeft: `2px solid ${colors.cardBorder}` }}>
      {images.map(sizes => <SizesCard key={sizes[0].sizeGroup ?? sizes[0].mediaUrl} sizes={sizes} expanded={expanded} newest={newest} onRemove={onRemove} />)}
    </div>}
  </div>;
}
