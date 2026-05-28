/**
 * Horizontal dot strip — the Glyph Interface reference. Cells light up
 * progressively to communicate `progress` (0–1), and the trailing live cell
 * pulses while running. On error/done the strip stays static.
 */
export function GlyphStrip({
  cells = 12,
  progress,
  state,
}: {
  cells?: number;
  progress: number;
  state: 'idle' | 'running' | 'done' | 'error';
}) {
  const filled = Math.max(0, Math.min(cells, Math.round(progress * cells)));
  const liveIndex = state === 'running' ? filled : -1;
  const color =
    state === 'error'
      ? 'text-signal-500'
      : 'text-ink-900 dark:text-ink-50';
  return (
    <div className={`glyph-strip ${color}`} aria-hidden>
      {Array.from({ length: cells }).map((_, i) => {
        const on = i < filled;
        const live = i === liveIndex;
        const sig = state === 'error' && on;
        const cls = ['glyph-cell'];
        if (on) cls.push('on');
        if (live) cls.push('live');
        if (sig) cls.push('sig');
        return <span key={i} className={cls.join(' ')} />;
      })}
    </div>
  );
}
