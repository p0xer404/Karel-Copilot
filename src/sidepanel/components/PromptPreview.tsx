import { useState } from 'react';
import type { Strings } from '@/i18n';

export function PromptPreview({ prompt, t }: { prompt: string; t: Strings }) {
  const [open, setOpen] = useState(false);
  if (!prompt) return null;
  return (
    <div className="glass overflow-hidden">
      <button
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between px-3 py-2 label-dot
                   hover:text-ink-900 dark:hover:text-ink-50 transition-colors"
      >
        <span>
          {t.promptPreviewTitle} · {prompt.length.toLocaleString()}
        </span>
        <span className="text-ink-400 dark:text-ink-400 text-sm">
          {open ? '−' : '+'}
        </span>
      </button>
      {open && (
        <>
          <div className="hairline mx-3" />
          <pre className="px-3 py-3 text-[11px] font-mono whitespace-pre-wrap
                          break-words text-ink-700 dark:text-ink-100 max-h-72
                          overflow-y-auto">
            {prompt}
          </pre>
        </>
      )}
    </div>
  );
}
