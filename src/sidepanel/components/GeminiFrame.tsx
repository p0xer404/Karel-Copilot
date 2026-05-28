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
 * Hosts the AI assistant page inside the side panel via an iframe. The chrome
 * around the iframe stays liquid-glass; the iframe itself is the content layer.
 */
export const GeminiFrame = forwardRef<HTMLIFrameElement, Props>(function GeminiFrame(
  { src, t, onLoad, onOpenInTab, onReload, lastError },
  ref,
) {
  return (
    <div className="flex-1 min-h-0 flex flex-col glass overflow-hidden">
      <div className="px-2 py-1.5 flex items-center justify-between">
        <span className="label-dot pl-1">assistant</span>
        <div className="flex items-center gap-0.5">
          {onReload && (
            <button
              onClick={onReload}
              className="btn-ghost h-6 w-6 p-0 text-sm"
              title={t.iframeReload}
            >
              ↻
            </button>
          )}
          {onOpenInTab && (
            <button
              onClick={onOpenInTab}
              className="btn-ghost h-6 w-6 p-0 text-sm"
              title={t.iframeOpenInTab}
            >
              ⧉
            </button>
          )}
        </div>
      </div>
      <div className="hairline mx-2" />
      {lastError && (
        <div
          className="px-3 py-2 font-dot uppercase tracking-dot text-[10px]
                     text-signal-600 dark:text-signal-400
                     bg-signal-500/[0.06] dark:bg-signal-500/[0.08]"
        >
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
