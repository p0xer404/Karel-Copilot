/**
 * Renders the "K" identity mark as a dot constellation — the Nothing NDot
 * treatment. Discrete circular dots in a 5×7 grid, scalable, with a single red
 * registration dot in the top-right corner.
 */
const K_5x7 = [
  [1, 0, 0, 0, 1],
  [1, 0, 0, 1, 0],
  [1, 0, 1, 0, 0],
  [1, 1, 0, 0, 0],
  [1, 0, 1, 0, 0],
  [1, 0, 0, 1, 0],
  [1, 0, 0, 0, 1],
];

export function DotMark({ size = 36 }: { size?: number }) {
  const cols = 5;
  const rows = 7;
  // Cell pitch sized so the glyph occupies ~75% of the box; remaining 25% is
  // breathing room for the registration dot and frame.
  const cell = (size * 0.72) / rows;
  const radius = cell * 0.32;
  const glyphW = cell * cols;
  const glyphH = cell * rows;
  const ox = (size - glyphW) / 2;
  const oy = (size - glyphH) / 2;
  const regR = size * 0.05;

  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      width={size}
      height={size}
      className="block"
      aria-hidden
    >
      <defs>
        <radialGradient id="dot-shine" cx="0.35" cy="0.3" r="0.7">
          <stop offset="0%" stopColor="white" stopOpacity="0.9" />
          <stop offset="100%" stopColor="white" stopOpacity="0.55" />
        </radialGradient>
      </defs>
      {K_5x7.map((row, y) =>
        row.map((on, x) =>
          on ? (
            <circle
              key={`${x}-${y}`}
              cx={ox + x * cell + cell / 2}
              cy={oy + y * cell + cell / 2}
              r={radius}
              fill="url(#dot-shine)"
            />
          ) : null,
        ),
      )}
      <circle
        cx={size - size * 0.18}
        cy={size * 0.18}
        r={regR}
        fill="#ff3b30"
      />
    </svg>
  );
}
