import { useEffect, useRef } from 'react';
import type { Strings } from '@/i18n';
import type { LogEntry } from '@/types';

/**
 * Log levels. The error level is the only one that gets the signature red — every
 * other level stays monochrome. Industrial, honest, no traffic-light noise.
 */
const LEVEL_TONE: Record<LogEntry['level'], { text: string; glyph: string }> = {
  info:    { text: 'text-ink-700 dark:text-ink-200',   glyph: '·' },
  success: { text: 'text-ink-900 dark:text-ink-50',    glyph: '+' },
  warn:    { text: 'text-ink-600 dark:text-ink-300',   glyph: '!' },
  error:   { text: 'text-signal-500 dark:text-signal-400', glyph: 'x' },
  debug:   { text: 'text-ink-400 dark:text-ink-400',   glyph: '~' },
};

function ts(t: number): string {
  const d = new Date(t);
  return d.toTimeString().slice(0, 8);
}

export function LogsPanel({
  logs,
  onClear,
  t,
}: {
  logs: LogEntry[];
  onClear: () => void;
  t: Strings;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.scrollTo({ top: ref.current.scrollHeight, behavior: 'smooth' });
  }, [logs.length]);

  return (
    <div className="glass flex flex-col min-h-0 flex-1 overflow-hidden">
      <div className="flex items-center justify-between px-3 py-2">
        <span className="label-dot">{t.logsTitle}</span>
        <button
          onClick={onClear}
          className="label-dot hover:text-ink-900 dark:hover:text-ink-50 transition-colors"
        >
          {t.clear}
        </button>
      </div>
      <div className="hairline mx-3" />
      <div
        ref={ref}
        className="overflow-y-auto px-3 py-2 font-mono text-[10.5px] flex-1 space-y-0.5"
      >
        {logs.length === 0 ? (
          <div className="label-dot py-1">{t.noActivity}</div>
        ) : (
          logs.map((entry) => {
            const tone = LEVEL_TONE[entry.level];
            return (
              <div key={entry.id} className="flex gap-2 animate-fade-in items-baseline">
                <span className="text-ink-400 dark:text-ink-500 shrink-0">
                  {ts(entry.ts)}
                </span>
                <span className={`shrink-0 w-2 text-center ${tone.text}`}>
                  {tone.glyph}
                </span>
                <span className="text-ink-400 dark:text-ink-500 shrink-0 uppercase text-[9px] tracking-wider">
                  {entry.source}
                </span>
                <span className={`flex-1 ${tone.text}`}>{entry.message}</span>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
