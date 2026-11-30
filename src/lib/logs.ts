// A panel agent's log: its own lines, what the background says yt-dlp is doing, and the
// guard log (browser-guard's guardLog.ts): requests the extension made and what they kept
// from sites, what it refused, and the made-up input from the page it ignored.

import { useCallback, useEffect, useRef, useState } from 'react';
import { onGuardEvent } from '../../packages/browser-guard/src/guardLog';
import { fromOwnExtension } from '../../packages/browser-guard/src/senders';
import type { GuardEvent } from '../../packages/browser-guard/src/guardLog';
import { useYtDlpLog } from './ytDlp';
import type { LogEntry } from '../components/LogPanel';

export type AddLog = (message: string, type?: LogEntry['type'], guard?: LogEntry['guard']) => void;

const LOG_LIMIT = 100;
const GUARD_TYPES: Record<GuardEvent['kind'], LogEntry['type']> = { network: 'network', blocked: 'warn', ignored: 'warn', info: 'info' };

/** The last lines logged, and how to add one. */
export function useLogs(): [LogEntry[], AddLog] {
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const nextId = useRef(0);
  const addLog = useCallback<AddLog>((message, type = 'info', guard) => {
    const entry: LogEntry = { id: nextId.current++, timestamp: new Date().toLocaleTimeString(), message, type, ...guard ? { guard } : {} };
    setLogs(previous => [...previous, entry].slice(-LOG_LIMIT));
  }, []);
  useYtDlpLog(addLog);
  useGuardLog(addLog);
  return [logs, addLog];
}

/** Guard events from this page's scripts and from the background, as log lines. */
function useGuardLog(addLog: AddLog) {
  useEffect(() => {
    const add = ({ kind, message, details, code }: GuardEvent) => addLog(message, GUARD_TYPES[kind], { kind, details, code });
    const fromWorker = (message: { channel?: string; event?: GuardEvent }, sender: chrome.runtime.MessageSender) => {
      if (fromOwnExtension(sender) && message?.channel === 'guard-log' && message.event) add(message.event);
    };
    chrome.runtime.onMessage.addListener(fromWorker);
    const stop = onGuardEvent(add);
    return () => {
      stop();
      chrome.runtime.onMessage.removeListener(fromWorker);
    };
  }, [addLog]);
}
