import type { Strings } from '@/i18n';
import type { ExtractedPage } from '@/types';

export function ExtractionSummary({
  extraction,
  t,
}: {
  extraction: ExtractedPage | null;
  t: Strings;
}) {
  if (!extraction) {
    return (
      <div className="glass p-3 text-[11px] text-ink-600 dark:text-ink-300">
        <span className="label-dot mr-2">— idle</span>
        {t.noAnalysisYet}{' '}
        <span className="text-ink-900 dark:text-ink-50">{t.noAnalysisCta}</span>
      </div>
    );
  }
  const d = extraction.diagnostics;
  return (
    <div className="glass p-3 space-y-2.5">
      <div className="flex items-center gap-1.5 flex-wrap">
        <span className="chip chip-signal">{extraction.detectedPlatform}</span>
        <span className="chip">
          {extraction.images.length} · {t.imagesCount}
        </span>
        <span className="chip">
          {d.canvasCount} · {t.canvasCount}
        </span>
        <span className="chip">
          {extraction.code.length.toLocaleString()} · {t.codeChars}
        </span>
        <span className="chip">
          {extraction.question.length.toLocaleString()} · {t.questionChars}
        </span>
      </div>
      <div
        className="text-[12px] font-medium text-ink-900 dark:text-ink-50 line-clamp-1"
        title={extraction.title}
      >
        {extraction.title}
      </div>
      <div
        className="font-mono text-[10px] text-ink-500 dark:text-ink-400 line-clamp-1"
        title={extraction.url}
      >
        {extraction.url}
      </div>
      {extraction.question && (
        <div className="text-[11px] leading-relaxed text-ink-700 dark:text-ink-200 line-clamp-3">
          {extraction.question.slice(0, 320)}
          {extraction.question.length > 320 ? '…' : ''}
        </div>
      )}
    </div>
  );
}
