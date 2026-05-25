import type { Strings } from '@/i18n';
import type { ExtractedScreenshot } from '@/types';

export function ScreenshotPreview({
  screenshots,
  t,
  onRemove,
}: {
  screenshots: ExtractedScreenshot[];
  t: Strings;
  onRemove?: (i: number) => void;
}) {
  if (screenshots.length === 0) return null;
  return (
    <div className="card p-2">
      <div className="text-xs uppercase tracking-wider text-gray-500 dark:text-ink-300 px-1 pb-2">
        {t.screenshotsTitle} ({screenshots.length})
      </div>
      <div className="grid grid-cols-2 gap-2">
        {screenshots.map((s, i) => (
          <div
            key={`${s.capturedAt}-${i}`}
            className="relative group rounded-lg overflow-hidden border border-gray-200 dark:border-ink-700/80 bg-gray-50 dark:bg-ink-900"
          >
            <img
              src={s.dataUrl}
              alt={s.label ?? `screenshot ${i + 1}`}
              className="w-full h-24 object-cover"
            />
            <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/70 to-transparent px-2 py-1 text-[10px] text-white">
              {s.label ?? s.source}
            </div>
            {onRemove && (
              <button
                onClick={() => onRemove(i)}
                className="absolute top-1 right-1 opacity-0 group-hover:opacity-100 transition-opacity rounded-md bg-black/60 text-white px-1.5 py-0.5 text-[10px] hover:bg-rose-500/80"
              >
                ✕
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
