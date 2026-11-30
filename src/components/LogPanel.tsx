import React, { useRef, useEffect, useCallback, useState } from 'react';
import { useTheme } from '../context/ThemeContext';
import type { GuardEvent } from '../../packages/browser-guard/src/guardLog';
import { SCROLL_FILL } from './Layout';
import { TextButton } from './Button';

export interface LogEntry {
  id: number;
  timestamp: string;
  message: string;
  type: 'info' | 'success' | 'error' | 'warn' | 'network';
  /** A guard's event (lib/logs.ts): its kind, its facts, and the code that decided it. */
  guard?: Pick<GuardEvent, 'kind' | 'details' | 'code'>;
}

interface LogPanelProps {
  logs: LogEntry[];
}

const MONO = 'Monaco, Consolas, monospace';

export const LogPanel: React.FC<LogPanelProps> = ({ logs }) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const isNearBottom = useRef(true);
  const { colors } = useTheme();
  const [guardOnly, setGuardOnly] = useState(false);
  const shown = guardOnly ? logs.filter(log => log.guard) : logs;
  const guarded = logs.filter(log => log.guard).length;

  // Track if user is near bottom (within 50px)
  const handleScroll = useCallback(() => {
    if (!scrollRef.current) return;
    const { scrollTop, scrollHeight, clientHeight } = scrollRef.current;
    isNearBottom.current = scrollHeight - scrollTop - clientHeight < 50;
  }, []);

  useEffect(() => {
    // Only auto-scroll if user is near bottom
    if (scrollRef.current && isNearBottom.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [shown.length]);

  const getLogColor = (type: LogEntry['type']) => {
    switch (type) {
      case 'success': return colors.successColor;
      case 'error': return colors.dangerColor;
      case 'warn': return colors.warningColor;
      case 'network': return colors.infoColor;
      default: return colors.textSecondary;
    }
  };

  const getLogIcon = (log: LogEntry) => {
    if (log.guard) return '⛨';
    switch (log.type) {
      case 'success': return '✓';
      case 'error': return '✗';
      case 'warn': return '⚠';
      case 'network': return '↓';
      default: return '›';
    }
  };

  return (
    <div
      ref={scrollRef}
      onScroll={handleScroll}
      style={{
        ...SCROLL_FILL,
        padding: '8px 12px',
        background: colors.logsBg,
        fontFamily: MONO,
        fontSize: '11px',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'flex-end', paddingBottom: 4 }}>
        <TextButton onClick={() => setGuardOnly(!guardOnly)} pressed={guardOnly}
          title="Only privacy and security: the extension's own requests and what they kept from sites, what it refused, and made-up input from the page it ignored. Click a line for its details and code.">
          ⛨ guard {guarded}
        </TextButton>
      </div>
      {shown.length === 0 ? (
        <div style={{ color: colors.textMuted, textAlign: 'center', padding: '12px' }}>
          {guardOnly ? 'Nothing from the guards yet' : 'No logs yet'}
        </div>
      ) : (
        shown.map((log) => (
          <div key={log.id} style={{ padding: '4px 0', borderBottom: `1px solid ${colors.headerBorder}` }}>
            <div style={{ display: 'flex', gap: '8px' }}>
              <span style={{ color: getLogColor(log.type), flexShrink: 0 }}>
                {getLogIcon(log)}
              </span>
              <span style={{ color: colors.textMuted, flexShrink: 0 }}>
                {log.timestamp}
              </span>
              <span style={{ color: getLogColor(log.type), wordBreak: 'break-word' }}>
                {log.message}
              </span>
            </div>
            {log.guard && (log.guard.details || log.guard.code) && <GuardDetails guard={log.guard} />}
          </div>
        ))
      )}
    </div>
  );
};

/** A guard line's facts, and the code that decided it, read from the background when opened. */
function GuardDetails({ guard }: { guard: NonNullable<LogEntry['guard']> }) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState<string | null>(null);
  const showCode = async () => {
    const reply: { code?: string } | undefined = await chrome.runtime.sendMessage({ channel: 'guard-code', ...guard.code }).catch(() => undefined);
    setCode(reply?.code ?? 'The code could not be read.');
  };
  const block: React.CSSProperties = { margin: '4px 0 0 18px', padding: '4px 6px', background: colors.logsBg, whiteSpace: 'pre-wrap', wordBreak: 'break-word' };
  return <div>
    <TextButton onClick={() => setOpen(!open)} pressed={open} title="What it did, and the code that decided it" style={{ marginLeft: 18, fontSize: 10 }}>
      {open ? '▾' : '▸'} details
    </TextButton>
    {open && guard.details && <dl style={block}>
      {Object.entries(guard.details).map(([name, value]) => <div key={name} style={{ display: 'flex', gap: 6 }}>
        <dt style={{ color: colors.textMuted, flexShrink: 0 }}>{name}:</dt>
        <dd style={{ color: colors.textSecondary, margin: 0 }}>{value}</dd>
      </div>)}
    </dl>}
    {open && guard.code && (code === null
      ? <TextButton onClick={() => void showCode()} title={`Show ${guard.code.name} in ${guard.code.file}`} style={{ marginLeft: 18, fontSize: 10 }}>
        code: {guard.code.name} ({guard.code.file})
      </TextButton>
      : <pre aria-label={`${guard.code.name} in ${guard.code.file}`}
        style={{ ...block, maxHeight: 320, overflow: 'auto', whiteSpace: 'pre', fontFamily: MONO, color: colors.textPrimary }}>
        <span style={{ color: colors.textMuted }}>{`// ${guard.code.file}\n`}</span>{code}
      </pre>)}
  </div>;
}
