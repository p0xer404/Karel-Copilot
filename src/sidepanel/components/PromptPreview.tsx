import { useState } from 'react';
import type { Strings } from '@/i18n';

export function PromptPreview({ prompt, t }: { prompt: string; t: Strings }) {
  const [open, setOpen] = useState(false);
  if (!prompt) return null;
  return (
    <div className="card">
      <button
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between px-3 py-2 text-xs uppercase tracking-wider text-gray-500 hover:text-gray-900 dark:text-ink-300 dark:hover:text-ink-100"
      >
        <span>
          {t.promptPreviewTitle} · {prompt.length.toLocaleString()}
        </span>
        <span className="text-gray-400 dark:text-ink-400">{open ? '−' : '+'}</span>
      </button>
      {open && (
        <pre className="px-3 pb-3 text-[11px] font-mono whitespace-pre-wrap break-words text-gray-700 dark:text-ink-100 max-h-72 overflow-y-auto">
          {prompt}
        </pre>
      )}
    </div>
  );
}
