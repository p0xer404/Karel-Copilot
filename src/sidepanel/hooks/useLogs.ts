import { useCallback, useEffect, useState } from 'react';
import type { LogEntry } from '@/types';
import { makeLog } from '@/utils/logger';

const MAX_LOGS = 200;

export function useLogs() {
  const [logs, setLogs] = useState<LogEntry[]>([]);

  const push = useCallback((entry: LogEntry) => {
    setLogs((prev) => {
      const next = [...prev, entry];
      return next.length > MAX_LOGS ? next.slice(-MAX_LOGS) : next;
    });
  }, []);

  const log = useCallback(
    (level: LogEntry['level'], message: string, data?: unknown) => {
      push(makeLog('sidepanel', level, message, data));
    },
    [push],
  );

  const clear = useCallback(() => setLogs([]), []);

  useEffect(() => {
    const listener = (msg: unknown) => {
      const m = msg as { type?: string; entry?: LogEntry };
      if (m?.type === 'LOG' && m.entry) push(m.entry);
    };
    chrome.runtime.onMessage.addListener(listener);
    return () => chrome.runtime.onMessage.removeListener(listener);
  }, [push]);

  return { logs, log, clear };
}
