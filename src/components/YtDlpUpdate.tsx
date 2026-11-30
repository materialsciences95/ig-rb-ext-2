import { useState } from 'react';
import { useTheme } from '../context/ThemeContext';
import { TextButton } from './Button';

/**
 * Updates yt-dlp through the Python host: sites change often, and an old yt-dlp is
 * the commonest reason it finds nothing. Each step shows under logs.
 */
export function YtDlpUpdate() {
  const { colors } = useTheme();
  const [status, setStatus] = useState('');
  const update = async () => {
    setStatus('updating…');
    const reply: { version?: string; error?: string } | undefined =
      await chrome.runtime.sendMessage({ channel: 'yt-dlp-update' }).catch(error => ({ error: String(error) }));
    setStatus(reply?.version ? `now ${reply.version}` : 'could not update: see logs');
  };
  return <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 6 }}>
    <TextButton onClick={() => void update()} title="Update yt-dlp, the way it was installed" disabled={status === 'updating…'}>update yt-dlp</TextButton>
    {status && <span className="pixel-text" style={{ color: colors.textMuted }}>{status}</span>}
  </div>;
}
