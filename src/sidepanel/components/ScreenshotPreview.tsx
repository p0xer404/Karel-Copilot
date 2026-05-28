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
    <div className="glass p-2.5">
      <div className="flex items-center justify-between px-1 pb-2">
        <span className="label-dot">
          {t.screenshotsTitle} · {screenshots.length}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {screenshots.map((s, i) => (
          <div
            key={`${s.capturedAt}-${i}`}
            className="relative group rounded-[10px] overflow-hidden glass-inset"
          >
            <img
              src={s.dataUrl}
              alt={s.label ?? `screenshot ${i + 1}`}
              className="w-full h-24 object-cover"
            />
            <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/80 to-transparent px-2 py-1 font-dot uppercase tracking-dot text-[9px] text-white">
              {s.label ?? s.source}
            </div>
            {onRemove && (
              <button
                onClick={() => onRemove(i)}
                className="absolute top-1 right-1 opacity-0 group-hover:opacity-100
                           transition-opacity rounded-md bg-black/70 text-white
                           px-1.5 py-0.5 text-[10px] hover:bg-signal-500/90
                           backdrop-blur"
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
