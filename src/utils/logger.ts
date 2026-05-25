import type { LogEntry, LogLevel } from '@/types';

let counter = 0;

export function makeLog(
  source: LogEntry['source'],
  level: LogLevel,
  message: string,
  data?: unknown,
): LogEntry {
  return {
    id: `${Date.now()}-${counter++}`,
    ts: Date.now(),
    level,
    source,
    message,
    data,
  };
}

/** Send a log entry to the side panel (best-effort broadcast). */
export function emitLog(entry: LogEntry): void {
  // Mirror to devtools console for the source context.
  const fn =
    entry.level === 'error'
      ? console.error
      : entry.level === 'warn'
        ? console.warn
        : console.log;
  fn(`[karel-copilot:${entry.source}]`, entry.message, entry.data ?? '');

  try {
    chrome.runtime
      .sendMessage({ type: 'LOG', entry })
      .catch(() => {
        /* sidepanel may not be open */
      });
  } catch {
    /* runtime not available */
  }
}

export const log = {
  info: (source: LogEntry['source'], message: string, data?: unknown) =>
    emitLog(makeLog(source, 'info', message, data)),
  success: (source: LogEntry['source'], message: string, data?: unknown) =>
    emitLog(makeLog(source, 'success', message, data)),
  warn: (source: LogEntry['source'], message: string, data?: unknown) =>
    emitLog(makeLog(source, 'warn', message, data)),
  error: (source: LogEntry['source'], message: string, data?: unknown) =>
    emitLog(makeLog(source, 'error', message, data)),
  debug: (source: LogEntry['source'], message: string, data?: unknown) =>
    emitLog(makeLog(source, 'debug', message, data)),
};
