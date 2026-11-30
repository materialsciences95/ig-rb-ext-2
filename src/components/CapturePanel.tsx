import React from 'react';
import { useUiState } from '../lib/uiState';
import { useTheme } from '../context/ThemeContext';
import { useCaptureContext } from '../context/CaptureContext';
import { LogPanel } from './LogPanel';
import { MediaPreviewPanel } from './MediaPreviewPanel';
import { SavedFlyout, SavedToggle } from './SavedMediaPanel';
import { Dropdown } from './Dropdown';
import { Flyout, FlyoutToggle } from './Flyout';
import { PanelShell } from './PanelShell';
import { TextButton } from './Button';
import { Toolbar } from './Layout';
import { PageActionStatus, PageActionsMenu } from './PageActions';
import { TextFilter, ThisPageChip, VideosOnlyChip } from './FilterChips';

interface CapturePanelProps {
  onClose: () => void;
}

export const CapturePanel: React.FC<CapturePanelProps> = ({ onClose }) => {
  const {
    stats,
    logs,
    mediaItems,
    found,
    outside,
    isAutoNav,
    postCounter,
    buildId,
    scan,
    startAutoNav,
    stopAutoNav,
    copyToClipboard,
    downloadText,
    downloadBookmarks,
    clearData,
    removeMediaItem,
  } = useCaptureContext();
  const [logsOpen, setLogsOpen] = useUiState('captureLogsExpanded');
  const [autoDetect, setAutoDetect] = useUiState('captureAutoDetect');
  const [videosOnly] = useUiState('videosOnly');
  const { colors } = useTheme();

  return (
    <PanelShell
      icon="Capture"
      title={`IG Network Capture · Build ${buildId || 'N/A'}`}
      stats={<>
        {/* The media first: the header cuts the count short where it runs out of room. */}
        {stats.media} media · {stats.posts} posts
        {isAutoNav && <> · #{postCounter}</>}
      </>}
      actions={<>
        <TextButton onClick={scan} title="Scan now">scan</TextButton>
        {/* Two kinds of auto on Instagram: stepping through posts, and rescanning as the page adds media. */}
        <Dropdown label="auto" pressed={isAutoNav || autoDetect}
          title={`Auto: ${[isAutoNav && 'capturing post by post', autoDetect && 'detecting as the page adds media'].filter(Boolean).join(', ') || 'off'}`}
          items={[
            { label: 'Auto-capture', checked: isAutoNav, onClick: isAutoNav ? stopAutoNav : startAutoNav,
              title: isAutoNav ? 'Stop stepping through posts' : 'Step through posts from the one open, capturing each (its slides, video and sound)' },
            { label: 'Auto-detect', checked: autoDetect, onClick: () => setAutoDetect(!autoDetect),
              title: autoDetect ? 'Stop rescanning as the page adds media: only scan looks (videos that play are still caught)'
                : 'Rescan whenever the page adds media: posts scrolled to, slides swapped' },
          ]} />
        <PageActionsMenu />
        <Dropdown
          label="exp"
          title="Detected media: export, clear"
          items={[
            { heading: 'Export' },
            { label: 'Copy all (JSON)', onClick: copyToClipboard },
            { label: 'URLs (.txt)', onClick: downloadText },
            { label: 'Bookmarks (.html)', onClick: downloadBookmarks },
            { heading: 'Clear' },
            { label: 'Clear detected', onClick: clearData },
          ]}
        />
      </>}
      side={<>
        <SavedFlyout />
        {logsOpen && <Flyout title={`Logs (${logs.length})`} onClose={() => setLogsOpen(false)}><LogPanel logs={logs} /></Flyout>}
      </>}
      onClose={onClose}
    >
      <Toolbar>
        <SavedToggle />
        <FlyoutToggle open={logsOpen} onToggle={() => setLogsOpen(!logsOpen)} title="Logs">logs {logs.length}</FlyoutToggle>
        <TextFilter />
        <ThisPageChip />
        <VideosOnlyChip />
      </Toolbar>
      <PageActionStatus style={{ padding: '6px 12px', borderBottom: `1px solid ${colors.headerBorder}` }} />
      <MediaPreviewPanel items={mediaItems} found={found} outside={outside} onRemove={removeMediaItem} videosOnly={videosOnly} />
    </PanelShell>
  );
};
