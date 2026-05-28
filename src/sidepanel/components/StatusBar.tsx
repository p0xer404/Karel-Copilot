import type { AutomationStatus } from '@/types';

/**
 * Status pill — monochrome by default, the signature red appears only on error
 * (and as a heartbeat dot while a step is in progress). Nothing of substance is
 * communicated by color alone; the label always names the phase.
 */
const STEP_TONE: Record<
  AutomationStatus['step'],
  { dot: string; ring: string }
> = {
  idle: { dot: 'bg-ink-400 dark:bg-ink-500', ring: '' },
  analyzing: { dot: 'bg-ink-900 dark:bg-ink-50', ring: '' },
  capturing: { dot: 'bg-ink-900 dark:bg-ink-50', ring: '' },
  ocr: { dot: 'bg-ink-900 dark:bg-ink-50', ring: '' },
  'awaiting-hint': { dot: 'bg-ink-900 dark:bg-ink-50', ring: '' },
  'uploading-hint': { dot: 'bg-ink-900 dark:bg-ink-50', ring: '' },
  'opening-gem': { dot: 'bg-ink-900 dark:bg-ink-50', ring: '' },
  'waiting-gem': { dot: 'bg-ink-900 dark:bg-ink-50', ring: '' },
  'injecting-prompt': { dot: 'bg-ink-900 dark:bg-ink-50', ring: '' },
  'uploading-images': { dot: 'bg-ink-900 dark:bg-ink-50', ring: '' },
  sending: { dot: 'bg-ink-900 dark:bg-ink-50', ring: '' },
  done: { dot: 'bg-ink-900 dark:bg-ink-50', ring: '' },
  error: {
    dot: 'bg-signal-500 shadow-[0_0_10px_rgba(255,59,48,0.7)]',
    ring: 'ring-1 ring-signal-500/30',
  },
};

export function StatusBar({ status }: { status: AutomationStatus }) {
  const pulsing =
    status.step !== 'idle' && status.step !== 'done' && status.step !== 'error';
  const tone = STEP_TONE[status.step];
  return (
    <div className={`glass px-3 py-2 flex items-center gap-3 ${tone.ring}`}>
      <span
        className={`inline-block h-1.5 w-1.5 rounded-full ${tone.dot} ${
          pulsing ? 'animate-pulse-dot' : ''
        }`}
      />
      <span
        className="font-dot uppercase tracking-dot text-[10px] text-ink-700 dark:text-ink-200 flex-1 truncate"
        title={status.message}
      >
        {status.message}
      </span>
      {status.progress > 0 && status.progress < 1 && (
        <div className="h-[3px] w-20 rounded-full overflow-hidden bg-black/10 dark:bg-white/10">
          <div
            className="h-full bg-ink-900 dark:bg-ink-50 transition-all duration-300"
            style={{ width: `${Math.round(status.progress * 100)}%` }}
          />
        </div>
      )}
    </div>
  );
}
