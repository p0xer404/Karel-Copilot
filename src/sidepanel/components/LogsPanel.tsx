import { useEffect, useRef } from 'react';
import type { Strings } from '@/i18n';
import type { LogEntry } from '@/types';

const LEVEL_COLOR: Record<LogEntry['level'], string> = {
  info: 'text-gray-700 dark:text-ink-200',
  success: 'text-emerald-600 dark:text-emerald-400',
  warn: 'text-amber-600 dark:text-amber-400',
  error: 'text-rose-600 dark:text-rose-400',
  debug: 'text-gray-500 dark:text-ink-300',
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
    <div className="card flex flex-col min-h-0 flex-1">
      <div className="flex items-center justify-between px-3 py-2 border-b border-gray-200 dark:border-ink-700/60">
        <div className="text-xs uppercase tracking-wider text-gray-500 dark:text-ink-300">
          {t.logsTitle}
        </div>
        <button
          onClick={onClear}
          className="text-xs text-gray-500 hover:text-gray-900 dark:text-ink-300 dark:hover:text-ink-100"
        >
          {t.clear}
        </button>
      </div>
      <div
        ref={ref}
        className="overflow-y-auto px-3 py-2 font-mono text-[11px] flex-1"
      >
        {logs.length === 0 ? (
          <div className="text-gray-400 dark:text-ink-400">{t.noActivity}</div>
        ) : (
          logs.map((entry) => (
            <div key={entry.id} className="flex gap-2 animate-fade-in">
              <span className="text-gray-400 dark:text-ink-400 shrink-0">{ts(entry.ts)}</span>
              <span className="text-gray-400 dark:text-ink-400 shrink-0">{entry.source}</span>
              <span className={`flex-1 ${LEVEL_COLOR[entry.level]}`}>{entry.message}</span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
