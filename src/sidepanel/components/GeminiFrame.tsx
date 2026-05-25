import { forwardRef } from 'react';
import type { Strings } from '@/i18n';

interface Props {
  src: string;
  t: Strings;
  onLoad?: () => void;
  onOpenInTab?: () => void;
  onReload?: () => void;
  lastError?: string | null;
}

/**
 * Hosts the AI assistant page inside the side panel via an iframe.
 */
export const GeminiFrame = forwardRef<HTMLIFrameElement, Props>(function GeminiFrame(
  { src, t, onLoad, onOpenInTab, onReload, lastError },
  ref,
) {
  return (
    <div className="flex-1 min-h-0 flex flex-col card overflow-hidden">
      <div className="px-2 py-1 border-b border-gray-200 dark:border-ink-700/60 flex items-center justify-end gap-1 text-[11px] text-gray-500 dark:text-ink-300">
        {onReload && (
          <button onClick={onReload} className="btn-ghost px-2 py-0.5" title={t.iframeReload}>
            ↻
          </button>
        )}
        {onOpenInTab && (
          <button
            onClick={onOpenInTab}
            className="btn-ghost px-2 py-0.5"
            title={t.iframeOpenInTab}
          >
            ⧉
          </button>
        )}
      </div>
      {lastError && (
        <div className="px-3 py-2 text-[11px] bg-rose-50 text-rose-700 border-b border-rose-200 dark:bg-rose-500/10 dark:text-rose-300 dark:border-rose-500/30">
          {lastError}
        </div>
      )}
      <iframe
        ref={ref}
        title="AI assistant"
        src={src}
        onLoad={onLoad}
        className="flex-1 w-full bg-white"
        allow="clipboard-read; clipboard-write; storage-access"
      />
    </div>
  );
});
