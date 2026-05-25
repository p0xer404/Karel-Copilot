import type { AutomationStatus } from '@/types';

const STEP_COLOR: Record<AutomationStatus['step'], string> = {
  idle: 'bg-gray-400 dark:bg-ink-500',
  analyzing: 'bg-blue-500',
  capturing: 'bg-blue-500',
  ocr: 'bg-blue-500',
  'opening-gem': 'bg-violet-500',
  'waiting-gem': 'bg-violet-500',
  'injecting-prompt': 'bg-violet-500',
  'uploading-images': 'bg-violet-500',
  sending: 'bg-violet-500',
  done: 'bg-emerald-500',
  error: 'bg-rose-500',
};

export function StatusBar({ status }: { status: AutomationStatus }) {
  const pulsing = status.step !== 'idle' && status.step !== 'done' && status.step !== 'error';
  return (
    <div className="card px-3 py-2 flex items-center gap-2">
      <span
        className={`inline-block h-2 w-2 rounded-full ${STEP_COLOR[status.step]} ${
          pulsing ? 'animate-pulse' : ''
        }`}
      />
      <span
        className="text-xs text-gray-700 dark:text-ink-100 flex-1 truncate"
        title={status.message}
      >
        {status.message}
      </span>
      {status.progress > 0 && status.progress < 1 && (
        <div className="h-1 w-16 bg-gray-200 dark:bg-ink-700 rounded-full overflow-hidden">
          <div
            className="h-full bg-accent-500 transition-all duration-200"
            style={{ width: `${Math.round(status.progress * 100)}%` }}
          />
        </div>
      )}
    </div>
  );
}
