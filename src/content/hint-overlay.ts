/**
 * Hint-overlay content script.
 *
 * Loaded into every page (manifest-registered, like page-analyzer) but stays
 * dormant until the background sends OPEN_HINT_OVERLAY. Then it injects a
 * free-form annotation overlay positioned over the Karel world canvas: the
 * user marks a path (numbered waypoints), beepers to pick up, beepers to put
 * down (from the tray), and walls to break, then confirms. Resolves the
 * message with the HintData payload.
 */
import type { Direction, HintData, HintPoint, KarelStart } from '@/types';

type Tool = 'start' | 'path' | 'pick' | 'put' | 'wall' | 'erase';

const OVERLAY_HOST_ID = 'karel-copilot-hint-overlay';

function locateKarelCanvas(): HTMLElement | null {
  const candidates: (HTMLElement | null)[] = [
    document.querySelector<HTMLElement>('#ref_canvas_container'),
    document.querySelector<HTMLElement>('#canvas'),
    document.querySelector<HTMLElement>('canvas[id*="karel" i]'),
    document.querySelector<HTMLCanvasElement>('canvas#canvas'),
  ];
  for (const el of candidates) {
    if (el && el.getBoundingClientRect().width > 40) return el;
  }
  // Generic: largest visible canvas on the page.
  let best: HTMLCanvasElement | null = null;
  let bestArea = 0;
  for (const c of Array.from(document.querySelectorAll<HTMLCanvasElement>('canvas'))) {
    const r = c.getBoundingClientRect();
    const area = r.width * r.height;
    if (area > bestArea) {
      bestArea = area;
      best = c;
    }
  }
  return best;
}

interface OverlayState {
  tool: Tool;
  /** Direction the next placed Start arrow will point in. */
  startDir: Direction;
  /** Single Karel start arrow. null until placed. */
  karelStart: KarelStart | null;
  path: HintPoint[];
  pickBeepers: HintPoint[];
  putBeepers: HintPoint[];
  walls: HintPoint[];
  note: string;
}

function removeMatch(list: HintPoint[], target: HintPoint): boolean {
  const radius = 0.025;
  for (let i = 0; i < list.length; i++) {
    const dx = list[i].x - target.x;
    const dy = list[i].y - target.y;
    if (Math.abs(dx) < radius && Math.abs(dy) < radius) {
      list.splice(i, 1);
      return true;
    }
  }
  return false;
}

/**
 * Cleanup callback parked by confirmAndResolve. Fired by CLOSE_HINT_OVERLAY
 * after the background has taken its screenshot of the annotated world.
 */
let pendingCleanup: (() => void) | null = null;

async function runHintOverlay(): Promise<HintData | null> {
  const found = locateKarelCanvas();
  if (!found) {
    alert('Karel Copilot: could not find the Karel world on this page.');
    return null;
  }
  const target: HTMLElement = found;

  target.scrollIntoView({ block: 'center', inline: 'center' });
  // Give the page a tick to settle so getBoundingClientRect is final.
  await new Promise<void>((r) => setTimeout(r, 120));

  // Build a Shadow-DOM-hosted overlay so the host page's CSS can't affect it.
  document.getElementById(OVERLAY_HOST_ID)?.remove();
  const host = document.createElement('div');
  host.id = OVERLAY_HOST_ID;
  host.style.cssText = `
    position: fixed; inset: 0; z-index: 2147483647;
    pointer-events: auto; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  `;
  const root = host.attachShadow({ mode: 'open' });
  document.documentElement.appendChild(host);

  return new Promise<HintData | null>((resolve) => {
    const state: OverlayState = {
      tool: 'start',
      startDir: 'E',
      karelStart: null,
      path: [],
      pickBeepers: [],
      putBeepers: [],
      walls: [],
      note: '',
    };

    const rect = target.getBoundingClientRect();

    const style = document.createElement('style');
    style.textContent = `
      /* No blur, very faint tint — the Karel world MUST stay sharp so the
         user can see exactly which cells to mark. */
      .scrim { position:fixed; inset:0; background:rgba(0,0,0,0.08); pointer-events:none; }
      .toolbar {
        position:fixed; top:16px; left:50%; transform:translateX(-50%);
        background:#0c0c0eee; color:#fff; border-radius:14px;
        padding:10px 12px; display:flex; gap:8px; align-items:center;
        box-shadow:0 12px 40px rgba(0,0,0,0.45); font-size:12px;
        border:1px solid rgba(255,255,255,0.08); max-width:calc(100vw - 32px);
        flex-wrap:wrap;
      }
      .toolbar .title { font-weight:600; letter-spacing:0.06em; text-transform:uppercase; font-size:10px; opacity:0.7; margin-right:4px; }
      .toolbar button, .toolbar select, .toolbar input[type=number], .toolbar input[type=text] {
        background:#1a1a1d; color:#fff; border:1px solid rgba(255,255,255,0.12);
        border-radius:8px; padding:6px 10px; font-size:12px; cursor:pointer;
      }
      .toolbar button:hover { background:#26262a; }
      .toolbar button.active { background:#ff3b30; border-color:#ff3b30; color:#fff; }
      .toolbar input[type=number] { width:54px; cursor:text; }
      .toolbar input[type=text] { width:160px; cursor:text; }
      .toolbar .sep { width:1px; height:20px; background:rgba(255,255,255,0.1); margin:0 4px; }
      .toolbar .confirm { background:#34c759; border-color:#34c759; }
      .toolbar .skip { background:#1a1a1d; }
      .frame {
        position:fixed; pointer-events:auto; outline:2px dashed #ff3b30;
        outline-offset:2px; cursor:crosshair;
      }
      .frame.tool-erase { cursor:cell; }
      .frame canvas { position:absolute; inset:0; width:100%; height:100%; }
      .legend {
        position:fixed; bottom:16px; left:50%; transform:translateX(-50%);
        background:#0c0c0eee; color:#fff; padding:8px 14px; border-radius:12px;
        font-size:11px; display:flex; gap:14px; box-shadow:0 8px 24px rgba(0,0,0,0.4);
        border:1px solid rgba(255,255,255,0.08);
      }
      .swatch { display:inline-flex; align-items:center; gap:6px; }
      .swatch .dot { width:10px; height:10px; border-radius:999px; }
      .swatch.path .dot { background:#3478f6; }
      .swatch.pick .dot { background:#ffd60a; }
      .swatch.put  .dot { background:#34c759; }
      .swatch.wall .dot { background:#ff3b30; }
    `;
    root.appendChild(style);

    const scrim = document.createElement('div');
    scrim.className = 'scrim';
    root.appendChild(scrim);

    // Build the frame that sits on top of the Karel world.
    const frame = document.createElement('div');
    frame.className = 'frame';
    frame.style.left = `${rect.left}px`;
    frame.style.top = `${rect.top}px`;
    frame.style.width = `${rect.width}px`;
    frame.style.height = `${rect.height}px`;
    const canvas = document.createElement('canvas');
    frame.appendChild(canvas);
    root.appendChild(frame);

    // Toolbar.
    const tb = document.createElement('div');
    tb.className = 'toolbar';
    tb.innerHTML = `
      <span class="title">Karel · hint</span>
      <button data-tool="start" class="active">➤ Start</button>
      <span style="display:inline-flex;align-items:center;gap:2px;">
        <button data-dir="N" title="North">↑</button>
        <button data-dir="E" class="active" title="East">→</button>
        <button data-dir="S" title="South">↓</button>
        <button data-dir="W" title="West">←</button>
      </span>
      <span class="sep"></span>
      <button data-tool="path">● Path</button>
      <button data-tool="pick">◆ pickBeeper</button>
      <button data-tool="put">◇ putBeeperInTray</button>
      <button data-tool="wall">▮ removeWall</button>
      <button data-tool="erase">⌫ Erase</button>
      <span class="sep"></span>
      <input type="text" data-note placeholder="Note (optional)">
      <button data-clear>Clear</button>
      <button data-skip class="skip">Skip</button>
      <button data-confirm class="confirm">Confirm ✓</button>
    `;
    root.appendChild(tb);

    const legend = document.createElement('div');
    legend.className = 'legend';
    legend.innerHTML = `
      <span class="swatch start"><span class="dot" style="background:#af52de"></span>start</span>
      <span class="swatch path"><span class="dot"></span>path</span>
      <span class="swatch pick"><span class="dot"></span>pick</span>
      <span class="swatch put"><span class="dot"></span>put</span>
      <span class="swatch wall"><span class="dot"></span>wall</span>
      <span style="opacity:0.6;">click to add · Erase to remove</span>
    `;
    root.appendChild(legend);

    // --- Drawing -----------------------------------------------------------
    const ctx = canvas.getContext('2d')!;
    const dpr = window.devicePixelRatio || 1;
    function sizeCanvas() {
      const r = frame.getBoundingClientRect();
      canvas.width = Math.max(1, Math.floor(r.width * dpr));
      canvas.height = Math.max(1, Math.floor(r.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    sizeCanvas();

    function toNormalized(clientX: number, clientY: number): HintPoint {
      const r = frame.getBoundingClientRect();
      const nx = (clientX - r.left) / Math.max(1, r.width);
      const ny = (clientY - r.top) / Math.max(1, r.height);
      return { x: Math.min(1, Math.max(0, nx)), y: Math.min(1, Math.max(0, ny)) };
    }

    function toPx(p: HintPoint, w: number, h: number) {
      return { x: p.x * w, y: p.y * h };
    }

    function drawBeeperDiamond(
      p: HintPoint,
      w: number,
      h: number,
      fill: string,
      stroke?: string,
    ) {
      const xy = toPx(p, w, h);
      ctx.save();
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.moveTo(xy.x, xy.y - 9);
      ctx.lineTo(xy.x + 9, xy.y);
      ctx.lineTo(xy.x, xy.y + 9);
      ctx.lineTo(xy.x - 9, xy.y);
      ctx.closePath();
      ctx.fill();
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.restore();
    }

    function drawStartArrow(start: KarelStart, w: number, h: number) {
      const xy = toPx({ x: start.x, y: start.y }, w, h);
      const angle = { N: -Math.PI / 2, E: 0, S: Math.PI / 2, W: Math.PI }[start.direction];
      ctx.save();
      ctx.translate(xy.x, xy.y);
      ctx.rotate(angle);
      // Triangle pointing right (rotation aligns it to the desired direction).
      ctx.fillStyle = '#af52de';
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(14, 0);
      ctx.lineTo(-10, -10);
      ctx.lineTo(-6, 0);
      ctx.lineTo(-10, 10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    function redraw() {
      const r = frame.getBoundingClientRect();
      ctx.clearRect(0, 0, r.width, r.height);

      // Karel start arrow (single, drawn first so the path crosses on top).
      if (state.karelStart) drawStartArrow(state.karelStart, r.width, r.height);

      // Path line + numbered nodes.
      if (state.path.length > 0) {
        ctx.save();
        ctx.strokeStyle = '#3478f6';
        ctx.lineWidth = 3;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.beginPath();
        state.path.forEach((p, i) => {
          const xy = toPx(p, r.width, r.height);
          if (i === 0) ctx.moveTo(xy.x, xy.y);
          else ctx.lineTo(xy.x, xy.y);
        });
        ctx.stroke();
        state.path.forEach((p, i) => {
          const xy = toPx(p, r.width, r.height);
          ctx.fillStyle = '#3478f6';
          ctx.beginPath();
          ctx.arc(xy.x, xy.y, 8, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#fff';
          ctx.font = 'bold 10px system-ui';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(i + 1), xy.x, xy.y);
        });
        ctx.restore();
      }

      // Pick beepers (solid yellow diamond).
      state.pickBeepers.forEach((p) =>
        drawBeeperDiamond(p, r.width, r.height, '#ffd60a'),
      );
      // Put beepers (green diamond with darker outline).
      state.putBeepers.forEach((p) =>
        drawBeeperDiamond(p, r.width, r.height, '#34c759', '#1f7a3a'),
      );

      // Walls.
      ctx.save();
      ctx.fillStyle = 'rgba(255,59,48,0.75)';
      ctx.strokeStyle = '#ff3b30';
      ctx.lineWidth = 2;
      state.walls.forEach((p) => {
        const xy = toPx(p, r.width, r.height);
        const size = 12;
        ctx.fillRect(xy.x - size / 2, xy.y - size / 2, size, size);
        ctx.strokeRect(xy.x - size / 2, xy.y - size / 2, size, size);
      });
      ctx.restore();
    }

    // --- Interactions ------------------------------------------------------
    function setTool(next: Tool) {
      state.tool = next;
      tb.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach((b) => {
        b.classList.toggle('active', b.dataset.tool === next);
      });
      frame.classList.toggle('tool-erase', next === 'erase');
    }

    tb.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach((b) =>
      b.addEventListener('click', () => setTool((b.dataset.tool as Tool) ?? 'path')),
    );
    tb.querySelectorAll<HTMLButtonElement>('[data-dir]').forEach((b) =>
      b.addEventListener('click', () => {
        const dir = (b.dataset.dir as Direction) ?? 'E';
        state.startDir = dir;
        // Auto-switch to the Start tool so the next click places an arrow.
        setTool('start');
        tb.querySelectorAll<HTMLButtonElement>('[data-dir]').forEach((bb) =>
          bb.classList.toggle('active', bb.dataset.dir === dir),
        );
        // If a start arrow is already placed, just update its direction.
        if (state.karelStart) {
          state.karelStart = { ...state.karelStart, direction: dir };
          redraw();
        }
      }),
    );
    const noteInput = tb.querySelector<HTMLInputElement>('[data-note]')!;
    noteInput.addEventListener('input', () => {
      state.note = noteInput.value;
    });
    tb.querySelector<HTMLButtonElement>('[data-clear]')!.addEventListener('click', () => {
      state.karelStart = null;
      state.path = [];
      state.pickBeepers = [];
      state.putBeepers = [];
      state.walls = [];
      redraw();
    });

    function startArrowHit(point: HintPoint): boolean {
      if (!state.karelStart) return false;
      const dx = state.karelStart.x - point.x;
      const dy = state.karelStart.y - point.y;
      return Math.abs(dx) < 0.025 && Math.abs(dy) < 0.025;
    }

    frame.addEventListener('click', (e) => {
      const point = toNormalized(e.clientX, e.clientY);
      if (state.tool === 'erase') {
        if (startArrowHit(point)) {
          state.karelStart = null;
          redraw();
          return;
        }
        if (
          removeMatch(state.path, point) ||
          removeMatch(state.pickBeepers, point) ||
          removeMatch(state.putBeepers, point) ||
          removeMatch(state.walls, point)
        ) {
          redraw();
        }
        return;
      }
      if (state.tool === 'start') {
        // Place or move the single start arrow at the clicked position.
        state.karelStart = { x: point.x, y: point.y, direction: state.startDir };
      } else if (state.tool === 'path') {
        state.path.push(point);
      } else if (state.tool === 'pick') {
        state.pickBeepers.push(point);
      } else if (state.tool === 'put') {
        state.putBeepers.push(point);
      } else if (state.tool === 'wall') {
        state.walls.push(point);
      }
      redraw();
    });

    function cleanup() {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('keydown', onKey, true);
      host.remove();
    }

    function onResize() {
      const r2 = target.getBoundingClientRect();
      frame.style.left = `${r2.left}px`;
      frame.style.top = `${r2.top}px`;
      frame.style.width = `${r2.width}px`;
      frame.style.height = `${r2.height}px`;
      sizeCanvas();
      redraw();
    }
    function onScroll() {
      onResize();
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        cleanup();
        resolve(null);
      } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
        confirmAndResolve();
      }
    }
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('keydown', onKey, true);

    function confirmAndResolve() {
      const finalRect = target.getBoundingClientRect();
      const hint: HintData = {
        mode: 'free',
        karelStart: state.karelStart ?? undefined,
        path: state.path,
        beepers: state.pickBeepers,
        putBeepers: state.putBeepers,
        walls: state.walls,
        note: state.note.trim() || undefined,
        rect: {
          x: finalRect.left,
          y: finalRect.top,
          width: finalRect.width,
          height: finalRect.height,
        },
      };
      // Drop the UI chrome so the screenshot the background is about to take
      // captures ONLY the Karel world + the drawn annotations. Cleanup of the
      // remaining frame happens when the background sends CLOSE_HINT_OVERLAY.
      scrim.remove();
      tb.remove();
      legend.remove();
      frame.style.outline = 'none';
      pendingCleanup = cleanup;
      resolve(hint);
    }

    tb.querySelector<HTMLButtonElement>('[data-confirm]')!.addEventListener(
      'click',
      confirmAndResolve,
    );
    tb.querySelector<HTMLButtonElement>('[data-skip]')!.addEventListener('click', () => {
      cleanup();
      resolve(null);
    });

    redraw();
  });
}


// Single message listener so multiple inject attempts don't stack.
const KAREL_HINT_KEY = '__karelCopilotHintListener';
declare global {
  interface Window {
    __karelCopilotHintListener?: boolean;
  }
}
if (!window[KAREL_HINT_KEY]) {
  window[KAREL_HINT_KEY] = true;
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === 'OPEN_HINT_OVERLAY') {
      runHintOverlay()
        .then((hint) => sendResponse({ ok: true, data: hint }))
        .catch((e) => sendResponse({ ok: false, error: (e as Error).message }));
      return true;
    }
    if (msg?.type === 'CLOSE_HINT_OVERLAY') {
      pendingCleanup?.();
      pendingCleanup = null;
      sendResponse({ ok: true, data: null });
      return false;
    }
    return false;
  });
}
