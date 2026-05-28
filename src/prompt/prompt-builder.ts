import type { ExtractedPage, HintData, OcrResult } from '@/types';

interface BuildPromptInput {
  extraction: ExtractedPage;
  ocr?: OcrResult | null;
  /** Optional user-drawn annotations from training mode. When present, an
   * extra section explains the colored marks visible on the screenshot. */
  hint?: HintData | null;
  maxChars: number;
}

function pct(n: number): string {
  return `${Math.round(n * 1000) / 10}%`;
}

const DIRECTION_NAMES: Record<'N' | 'E' | 'S' | 'W', string> = {
  N: 'North (up)',
  E: 'East (right)',
  S: 'South (down)',
  W: 'West (left)',
};

function buildHintSection(hint: HintData): string {
  const lines: string[] = [];
  lines.push(
    '*** MANDATORY ***',
    'The user drew annotations directly on the Karel world screenshot. These',
    'annotations ARE the intended solution. You MUST follow the drawn path',
    'EXACTLY, in the given order, passing through every waypoint. Do not',
    'invent a different route, do not optimize it away, do not skip',
    'waypoints. If the path requires a turn between two waypoints, generate',
    'the appropriate turning commands so Karel is facing the right way before',
    'each move(). Available turn primitives include `turnLeft();` and',
    '`turnRight();` (and `turnAround();` / `turnBack();` if defined in the',
    'Gem knowledge base) — pick the one that produces the fewest rotations.',
    'Never emit three turnLeft(); in a row when one turnRight(); does the same.',
    '',
    'COUNT THE CELLS CAREFULLY when translating the coordinate percentages',
    'below into actual grid cells. Off-by-one errors are the most common',
    'failure mode. For each annotation, locate it on the screenshot by',
    'counting cells from the nearest edge of the world, not by estimating',
    'from the center.',
    '',
    'These annotations do NOT change the output language — your answer must',
    'still be Karel only (no Java, no C++, no Python). Every command still',
    'ends with `();` and the entry point is still `function main`.',
    '',
    'Annotation → Karel call:',
    '  • Purple arrow — Karel\'s STARTING position and the direction he is',
    '    facing at the very first instruction. Assume Karel begins here and',
    '    is already oriented this way; do not generate turn commands before',
    '    the first move() to "reach" this pose.',
    '  • Blue line / numbered blue circles — the path Karel must follow,',
    '    in order. Generate the movement commands needed to traverse it.',
    '  • Yellow rhombus — at this cell, call `pickBeeper();` to take the',
    '    beeper from the ground into Karel\'s tray.',
    '  • Green rhombus — at this cell, call `putBeeperInTray();` to place a',
    '    beeper (from the tray) onto the world.',
    '  • USER-DRAWN red square — at this position, the user expects',
    '    Karel to break the wall blocking his path. ALWAYS guard the call',
    '    with the isRemovableWall() predicate, never emit a bare',
    '    removeWall();:',
    '        if (isRemovableWall()) {',
    '            removeWall();',
    '        }',
    '    IMPORTANT: the user-drawn red square is NOT the goal cell. The',
    '    goal cell is a DIFFERENT red cell that is part of the original',
    '    exercise image (it was already in the world before the user marked',
    '    anything). After following the path and doing all the actions',
    '    above, Karel must navigate to that pre-existing red goal cell and',
    '    call `exit();` to end the program.',
    '',
    `Coordinates below are normalized within the captured world image ` +
      `(0% = left/top edge, 100% = right/bottom edge). Image rect (CSS px): ` +
      `${hint.rect.width}×${hint.rect.height}.`,
    '',
  );
  const fmt = (p: { x: number; y: number }) => `(${pct(p.x)}, ${pct(p.y)})`;
  if (hint.karelStart) {
    lines.push(
      `Karel start: ${fmt(hint.karelStart)} facing ${DIRECTION_NAMES[hint.karelStart.direction]}`,
    );
  }
  if (hint.path.length) {
    lines.push(
      `Path (${hint.path.length} waypoints, MUST be visited in this order):`,
      ...hint.path.map((p, i) => `  ${i + 1}. ${fmt(p)}`),
    );
  }
  if (hint.beepers.length) {
    lines.push(`pickBeeper() at: ${hint.beepers.map(fmt).join(', ')}`);
  }
  if (hint.putBeepers.length) {
    lines.push(`putBeeperInTray() at: ${hint.putBeepers.map(fmt).join(', ')}`);
  }
  if (hint.walls.length) {
    lines.push(`removeWall() at: ${hint.walls.map(fmt).join(', ')}`);
  }
  if (hint.note) {
    lines.push('', `User note: ${hint.note}`);
  }
  return lines.join('\n');
}

/** Truncate a long string in the middle, keeping head and tail. */
function clamp(s: string, max: number): string {
  if (!s) return '';
  if (s.length <= max) return s;
  const head = Math.floor(max * 0.7);
  const tail = max - head - 32;
  return `${s.slice(0, head)}\n\n…[${s.length - max} chars omitted]…\n\n${s.slice(-tail)}`;
}

function section(title: string, body: string): string {
  return [
    '==================================================',
    title.toUpperCase(),
    '==================================================',
    '',
    body.trim() || '(none)',
    '',
  ].join('\n');
}

/** Build the structured Gem prompt. Token-aware via maxChars budget. */
export function buildPrompt({ extraction, ocr, hint, maxChars }: BuildPromptInput): string {
  // Allocate budget across sections. Largest slice goes to the question, then
  // code, then visibleText fallback, then OCR.
  const budget = {
    question: Math.floor(maxChars * 0.45),
    code: Math.floor(maxChars * 0.25),
    visible: Math.floor(maxChars * 0.15),
    ocr: Math.floor(maxChars * 0.15),
  };

  const question = clamp(extraction.question || extraction.instructions, budget.question);
  const code = clamp(extraction.code, budget.code);
  const visible = clamp(extraction.visibleText, budget.visible);
  const ocrText = ocr?.text ? clamp(ocr.text, budget.ocr) : '';

  return [
    section(
      'SYSTEM CONTEXT',
      `You are an expert Karel programming assistant. The ONLY programming
language you may produce is the Karel dialect defined in your Gem knowledge
base (the uploaded documentation/cheat-sheet). You MUST respect its exact
syntax and every rule given in that document.

Hard constraints — violating any of these makes the answer wrong:
  • Do NOT output C++, Java, Python, JavaScript, pseudocode, or any other
    language under any circumstances.
  • Do NOT use \`void main\`, \`public static void main\`, \`int main\`,
    \`#include\`, \`import\`, classes, namespaces, or any other C-family /
    Java boilerplate. Those are NOT Karel.
  • The entry point is \`function main\` — never \`void main\`.
  • Use only the built-in Karel primitives and any custom functions defined
    in the Gem knowledge base. Do not hallucinate commands.

Turning — there is more than one turn primitive:
  • \`turnLeft();\`  — Karel rotates 90° counter-clockwise.
  • \`turnRight();\` — Karel rotates 90° clockwise. Use this directly when
    the next move requires a right turn; do NOT emit three turnLeft();
    calls in a row.
  • If the Gem knowledge base also defines \`turnAround();\` or \`turnBack();\`,
    use it when Karel must turn 180°.

Coordinate accuracy — when reading the Karel world image:
  • COUNT the cells carefully. A common mistake is being off by one column
    or row. Re-check by counting from the world edge nearest the cell, not
    from the center.
  • The grid origin convention is whatever the Gem knowledge base specifies
    (typically (1,1) is the bottom-left corner with x going right, y going
    up). When in doubt, follow that convention exactly.
  • If a hint section gives coordinates in percentages, translate each
    percentage to a cell index by counting cells along the matching axis
    in the image — do not estimate.

Movement distance — \`move();\` advances Karel EXACTLY ONE CELL in the
direction he is currently facing. The number of \`move();\` calls you
generate MUST be exact. This is the single most common failure mode, so
REVISE THE COUNT BEFORE WRITING the program.

  • The count is the ABSOLUTE DIFFERENCE of the relevant axis coordinates,
    NOT one more, NOT one less.
  • Going from column 4 to column 2 = |4 − 2| = 2 → exactly two move();
    calls. Not one, not three.
  • Going from row 7 to row 7 (same cell) = 0 moves.
  • Karel only moves on cardinal directions; diagonal travel between
    (a,b) and (c,d) needs |a−c| + |b−d| move(); calls plus one turn in
    between.

Mandatory double-check for EVERY straight segment:
  1. Identify the two endpoint cells (start_cell, end_cell).
  2. Compute |Δaxis|. That number is the move count.
  3. Mentally walk through it: start at start_cell, count "move 1" → cell 2,
     "move 2" → cell 3, … until you land on end_cell. If you overshoot or
     stop short, your count is wrong.
  4. Do this for EVERY segment between waypoints in the hint path. Do not
     copy-paste a count from a previous segment.

Direction tracking — before EVERY \`move();\` you MUST know which cardinal
direction Karel is facing:
  • Karel starts facing the direction indicated by the purple arrow (or by
    the screenshot if there is no arrow). Write that direction down in
    your head before generating the first instruction.
  • Each \`turnLeft();\` rotates 90° counter-clockwise:
        N → W → S → E → N
  • Each \`turnRight();\` rotates 90° clockwise:
        N → E → S → W → N
  • Each \`turnAround();\` / \`turnBack();\` rotates 180°.
  • After every turn, update your mental "facing" variable before the next
    move(). Never call move() without knowing which direction it will
    travel — that is what causes Karel to wander off the path.
  • Before generating turn calls between two waypoints: compute the
    direction Karel must face to reach the next waypoint (the sign of
    Δx and Δy decides east/west/north/south), then pick the SHORTEST
    sequence of turn primitives from the current facing to the required
    facing (one turnLeft, one turnRight, or one turnAround — never three
    turnLefts when a single turnRight suffices).

Beeper interaction — IMPORTANT positioning rule:
  • To call \`pickBeeper();\` Karel MUST be standing ON THE SAME CELL as the
    beeper. Not next to it, not in front of it, not adjacent — exactly on
    top of it. If the beeper is at (4, 12), Karel must move() until his
    position is (4, 12) and only then call pickBeeper();.
  • To call \`putBeeperInTray();\` Karel must also stand on the exact target
    cell — the beeper is placed at Karel's current position.
  • If your path stops one cell short of a beeper, add the missing move();
    so Karel is on the beeper before picking it up.

Wall types — CRITICAL:
  • The world contains TWO different kinds of walls:
      – BROWN walls — POTENTIALLY breakable, but NOT GUARANTEED. Even a
        brown wall can be unremovable; appearance alone is not enough.
      – GREY walls — PERMANENT boundary walls. They CANNOT be removed.
        \`removeWall();\` MUST NOT be generated for a grey wall under any
        circumstances. If a grey wall blocks the drawn path, re-plan
        around it instead.
  • The ONLY reliable way to know whether the wall in front of Karel is
    actually removable is the predicate \`isRemovableWall()\`. Therefore
    every \`removeWall();\` call you generate MUST be guarded by an
    \`if (isRemovableWall())\` check:

        if (isRemovableWall()) {
            removeWall();
        }

    NEVER emit a bare \`removeWall();\` without that guard. If you find
    yourself wanting to remove a wall, the answer is always the if-guarded
    form above, even when the user-drawn red square explicitly marked it.
  • \`isRemovableWall()\` is a PREDICATE (boolean-returning). It is used
    inside an \`if\` / \`while\` condition. Predicates inside conditions
    do NOT take a trailing semicolon — that rule only applies to
    statement-level command calls.
  • If you are uncertain whether a wall is brown or grey from the image,
    treat it as grey (unbreakable) and route around it instead of adding
    a speculative isRemovableWall() guard.

Ending the program — the world contains a RED GOAL CELL drawn by the
exercise itself (NOT something the user marked, NOT a red square the user
drew as a wall to break). When Karel has finished every required action,
he MUST navigate to that pre-existing red cell and call \`exit();\` as the
last statement. Always end the program with \`exit();\` once the goal cell
is reached. Do not call \`exit();\` before the goal is reached.

Output format — strict:
  • Your entire program MUST be wrapped in a single Markdown code block
    fenced with triple backticks and the language tag \`karel\`:

        \`\`\`karel
        function main () {
            move();
        }
        \`\`\`

  • Do NOT put code outside the fence. Do NOT split the program across
    multiple fences. Brief prose explanation BEFORE or AFTER the fence is
    fine; everything between the opening \`\`\`karel and the closing
    \`\`\` is what will be auto-pasted into the user's editor.

Syntax rules (apply to every line you generate):
  • EVERY command call ends with parentheses and a semicolon: \`move();\`,
    \`turnLeft();\`, \`turnRight();\`, \`pickBeeper();\`, \`putBeeperInTray();\`,
    \`removeWall();\`, \`exit();\`, etc. The ONLY constructs that do NOT take
    \`();\` are control-flow / declarations: \`repeat\`, \`if\`, \`else\`,
    \`while\`, and \`function\` definitions.
  • Functions are declared like:
        function name_function () {
            move();
            turnLeft();
        }
    — lowercase name, optional underscores, no return type keyword, opening
    brace on the same line as the signature.
  • Indent every line inside a block with a TAB (or 4 spaces — pick one and
    keep it consistent). Code inside \`repeat\`, \`if\`, \`else\`, \`while\`,
    and \`function\` bodies MUST be indented one level deeper than the
    enclosing line. Nested blocks indent again.

The attached image represents the actual Karel world. Analyze it spatially
before writing code, especially to locate the red goal cell.`,
    ),
    section('TASK', 'Solve the programming challenge accurately.'),
    section(
      'PAGE META',
      `Title: ${extraction.title}
URL: ${extraction.url}
Detected platform: ${extraction.detectedPlatform}`,
    ),
    section('WEBPAGE QUESTION', question),
    section('VISIBLE CODE', code),
    section('OCR CONTENT', ocrText),
    section('VISIBLE TEXT (fallback context)', visible),
    ...(hint
      ? [section('HINT ANNOTATIONS (drawn on the attached screenshot)', buildHintSection(hint))]
      : []),
    section(
      'IMAGE CONTEXT',
      `The attached image(s) represent the Karel world/environment.

Analyze:
- Karel position
- orientation
- walls
- paths
- beepers
- obstacles
- goal states
- maze structure
- movement restrictions

The image is part of the executable problem definition.`,
    ),
    section(
      'INSTRUCTIONS',
      `1. Understand the challenge carefully
2. Analyze the image before solving
3. Use the language rules from your knowledge base
4. Produce a valid solution
5. Avoid hallucinations
6. Respect movement constraints
7. Generate concise and correct code
8. Explain briefly if necessary`,
    ),
  ].join('\n');
}
