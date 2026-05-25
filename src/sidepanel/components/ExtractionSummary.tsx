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
      <div className="card p-3 text-xs text-gray-600 dark:text-ink-300">
        {t.noAnalysisYet}{' '}
        <span className="text-gray-900 dark:text-ink-100">{t.noAnalysisCta}</span>
      </div>
    );
  }
  const d = extraction.diagnostics;
  return (
    <div className="card p-3 space-y-2">
      <div className="flex items-center gap-2 flex-wrap">
        <span className="chip bg-accent-500/15 text-accent-600 dark:text-accent-400 border border-accent-500/30">
          {extraction.detectedPlatform}
        </span>
        <span className="chip bg-gray-100 text-gray-700 dark:bg-ink-700 dark:text-ink-100">
          {extraction.images.length} {t.imagesCount}
        </span>
        <span className="chip bg-gray-100 text-gray-700 dark:bg-ink-700 dark:text-ink-100">
          {d.canvasCount} {t.canvasCount}
        </span>
        <span className="chip bg-gray-100 text-gray-700 dark:bg-ink-700 dark:text-ink-100">
          {extraction.code.length.toLocaleString()} {t.codeChars}
        </span>
        <span className="chip bg-gray-100 text-gray-700 dark:bg-ink-700 dark:text-ink-100">
          {extraction.question.length.toLocaleString()} {t.questionChars}
        </span>
      </div>
      <div
        className="text-xs text-gray-900 dark:text-ink-100 line-clamp-1"
        title={extraction.title}
      >
        {extraction.title}
      </div>
      <div
        className="text-[11px] text-gray-500 dark:text-ink-300 line-clamp-1"
        title={extraction.url}
      >
        {extraction.url}
      </div>
      {extraction.question && (
        <div className="text-[11px] text-gray-700 dark:text-ink-200 line-clamp-3">
          {extraction.question.slice(0, 320)}
          {extraction.question.length > 320 ? '…' : ''}
        </div>
      )}
    </div>
  );
}
