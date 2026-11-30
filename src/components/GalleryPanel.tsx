import React from 'react';
import { useUiState } from '../lib/uiState';
import { useGalleryContext } from '../context/GalleryContext';
import { useTheme } from '../context/ThemeContext';
import { LogPanel } from './LogPanel';
import { GalleryMediaPreview } from './GalleryMediaPreview';
import { SavedFlyout, SavedToggle } from './SavedMediaPanel';
import { Flyout, FlyoutToggle } from './Flyout';
import { MediaChoicePickers, PageActionStatus, PageActionsMenu } from './PageActions';
import { YtDlpUpdate } from './YtDlpUpdate';
import { TextButton } from './Button';
import { Dropdown } from './Dropdown';
import { PanelShell, ScanToggle } from './PanelShell';
import { SCROLL_FILL, Toolbar } from './Layout';
import { TextFilter, ThisPageChip, VideosOnlyChip } from './FilterChips';
import { SIZE_FILTERS } from '../lib/GalleryEngine';
import { useExtensionWindowWidth, usePanelPageUrl } from '../lib/panelWindow';

const WIDE = 600;
const NARROW = 380;

interface GalleryPanelProps {
  onClose: () => void;
}

export const GalleryPanel: React.FC<GalleryPanelProps> = ({ onClose }) => {
  const {
    page,
    collectedUrls,
    filteredUrls,
    outside,
    logs,
    options,
    minSize,
    sizeHiddenCount,
    pythonDetectors,
    newestUrls,
    autoScan,
    buildId,
    setMinSize,
    setPythonDetectors,
    saveNewest,
    setAutoScan,
    setOptions,
    quickScan,
    copyAll,
    exportBookmarks,
    clearData,
    removeUrl,
  } = useGalleryContext();
  const { colors } = useTheme();
  const pageUrl = usePanelPageUrl();
  const windowWidth = useExtensionWindowWidth();
  const [logsOpen, setLogsOpen] = useUiState('galleryLogsExpanded');
  const [optionsOpen, setOptionsOpen] = useUiState('galleryOptionsExpanded');
  const [panelWidth, setPanelWidth] = useUiState('panelWidth');
  const [groupNumbered, setGroupNumbered] = useUiState('galleryGroupNumbered');
  const [pageTitles, setPageTitles] = useUiState('galleryPageTitles');
  const [linkCheck, setLinkCheck] = useUiState('galleryLinkCheck');
  const [loadLazy, setLoadLazy] = useUiState('pageLoadLazy');
  const [embedMedia, setEmbedMedia] = useUiState('pageEmbedMedia');
  const [saveVideos] = useUiState('saveVideos');
  const [cleanCopy, setCleanCopy] = useUiState('pageCleanCopy');
  const [cleanCopyProxy, setCleanCopyProxy] = useUiState('cleanCopyProxy');

  // In its own window the OS controls the width. Start narrow and respond to the
  // window itself instead of carrying over an unrelated in-page panel width.
  const wide = (windowWidth ?? panelWidth) >= 500;

  const optionLabelStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    marginBottom: '6px',
    fontSize: '12px',
    cursor: 'pointer',
    color: colors.textSecondary,
  };
  const checkbox = (checked: boolean, onChange: (checked: boolean) => void) => (
    <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} style={{ width: '14px', height: '14px', cursor: 'pointer' }} />
  );

  return (
    <PanelShell
      icon="Gallery"
      title={`Gallery Collector · ${/^https?:/.test(pageUrl) ? new URL(pageUrl).hostname : 'no page'} · ${buildId}`}
      stats={<>
        {collectedUrls.length} found
        {filteredUrls.length !== collectedUrls.length && <> · {filteredUrls.length} shown</>}
      </>}
      actions={<>
        <ScanToggle onScan={quickScan} auto={autoScan} onToggleAuto={() => setAutoScan(!autoScan)} />
        <TextButton onClick={() => void saveNewest()} title="Save the newest batch (Ctrl+Space)">+new</TextButton>
        <PageActionsMenu />
        <Dropdown
          label="exp"
          title="Detected media: export, clear"
          items={[
            { heading: 'Export' },
            { label: 'Copy all (JSON)', onClick: copyAll },
            { label: 'Bookmarks (.html)', onClick: exportBookmarks },
            { heading: 'Clear' },
            { label: 'Clear detected', onClick: clearData },
          ]}
        />
      </>}
      menuItems={windowWidth === null ? [{ label: wide ? 'Narrow panel' : 'Wide panel', onClick: () => setPanelWidth(wide ? NARROW : WIDE) }] : []}
      side={<>
        <SavedFlyout />
        {optionsOpen && <Flyout title="Options" onClose={() => setOptionsOpen(false)}>
          <div style={{ ...SCROLL_FILL, padding: '8px 12px 6px' }}>
            <label style={optionLabelStyle}>
              {checkbox(options.preferFullSize, checked => setOptions({ ...options, preferFullSize: checked }))}
              Prefer full-size images
            </label>
            <label style={optionLabelStyle}>
              {checkbox(options.gifsOnly, checked => setOptions({ ...options, gifsOnly: checked }))}
              GIFs only
            </label>
            <label style={optionLabelStyle} title="Run the Python scripts in python/detectors on each scanned page (setup: python/README.md)">
              {checkbox(pythonDetectors, setPythonDetectors)}
              Python detectors
            </label>
            <div style={{ color: colors.textMuted, fontSize: 11, marginBottom: 8 }}>
              Off by default. When enabled, sends the full page HTML, including logged-in content, to local Python scripts.
            </div>
            <label style={optionLabelStyle} title="Collapse bursts of images whose names count up (frame_001, frame_002, ...) into one entry">
              {checkbox(groupNumbered, setGroupNumbered)}
              Group numbered sequences
            </label>
            <label style={optionLabelStyle} title="When you open the page a saved item links to, give the item the title that page has">
              {checkbox(pageTitles, setPageTitles)}
              Take titles from linked pages
            </label>
            <label style={optionLabelStyle} title="When a page shows a thumbnail of a saved picture, give the saved item the page it links to when it has none, or offer it beside its Link when it has another">
              {checkbox(linkCheck, setLinkCheck)}
              Check saved items' links
            </label>
            <div className="script-text" style={{ color: colors.hoverBg, fontSize: 28, margin: '14px 0 4px' }}>Saving pages</div>
            <label style={optionLabelStyle} title="Scroll to the end first, so lazy-loaded images and infinite-scroll galleries load">
              {checkbox(loadLazy, setLoadLazy)}
              Load everything before saving
            </label>
            <label style={optionLabelStyle} title="Embed the page's own video and audio files (up to 40 MB each) instead of linking them. Always on with Videos: video file">
              <input type="checkbox" checked={embedMedia || saveVideos === 'file'} disabled={saveVideos === 'file'} onChange={e => setEmbedMedia(e.target.checked)} style={{ width: '14px', height: '14px', cursor: 'pointer' }} />
              Embed the page's own video files
            </label>
            <div style={{ margin: '0 -12px 6px' }}><MediaChoicePickers /></div>
            <label style={optionLabelStyle} title="Fetch the page again the way Ladder does (no cookies, a crawler's headers, the site's paywall and banner elements removed) and save that">
              {checkbox(cleanCopy, setCleanCopy)}
              Clean copy (site rules)
            </label>
            <label style={{ ...optionLabelStyle, paddingLeft: 22 }} title="A CORS proxy the clean copy is fetched through (Corsfix style, e.g. https://proxy.corsfix.com/?), so the site sees the proxy's address instead of yours. The proxy sees which page you asked for.">
              via proxy
              <input className="field" type="url" value={cleanCopyProxy} disabled={!cleanCopy} placeholder="https://proxy.example/?"
                onChange={e => setCleanCopyProxy(e.target.value.trim())} aria-label="Clean copy proxy" style={{ flex: 1, fontSize: 12 }} />
            </label>
            <div className="script-text" style={{ color: colors.hoverBg, fontSize: 28, margin: '14px 0 4px' }}>yt-dlp</div>
            <YtDlpUpdate />
          </div>
        </Flyout>}
        {logsOpen && <Flyout title={`Logs (${logs.length})`} onClose={() => setLogsOpen(false)}><LogPanel logs={logs} /></Flyout>}
      </>}
      onClose={onClose}
    >
      <Toolbar>
        <SavedToggle />
        <FlyoutToggle open={logsOpen} onToggle={() => setLogsOpen(!logsOpen)} title="Logs">logs {logs.length}</FlyoutToggle>
        <FlyoutToggle open={optionsOpen} onToggle={() => setOptionsOpen(!optionsOpen)} title="Options">options</FlyoutToggle>
        <TextFilter />
        <ThisPageChip />
        <VideosOnlyChip />
        <select
          className={minSize > 0 ? 'control control--on' : 'control'}
          value={minSize}
          onChange={(e) => setMinSize(Number(e.target.value))}
          title={`Minimum size (longest side), of videos too. ${sizeHiddenCount} hidden.`}
        >
          {SIZE_FILTERS.map(({ minSize: value, label }) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
      </Toolbar>
      <PageActionStatus style={{ padding: '6px 12px', borderBottom: `1px solid ${colors.headerBorder}` }} />
      <GalleryMediaPreview
        urls={filteredUrls}
        page={page}
        found={collectedUrls.length}
        outside={outside}
        thumbnailSize={wide ? 'expanded' : 'normal'}
        onRemove={removeUrl}
        newest={newestUrls}
        groupNumbered={groupNumbered}
      />
    </PanelShell>
  );
};
