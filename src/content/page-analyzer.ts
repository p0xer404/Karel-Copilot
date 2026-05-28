/**
 * Content script: extracts a structured problem statement from the active page.
 * Runs on every page (document_idle). Listens for an EXTRACT_PAGE message and
 * returns a typed ExtractedPage payload.
 *
 * Also handles PREPARE_SCREENSHOT — per-platform DOM gymnastics that get the
 * Karel world / map onto the visible viewport so the background can capture it.
 */
import type {
  DetectedPlatform,
  ExtractedImage,
  ExtractedPage,
} from '@/types';
import { isVisible, squashWs, visibleLength, visibleText } from '@/utils/dom';

function detectPlatform(): DetectedPlatform {
  const host = location.hostname;
  const href = location.href.toLowerCase();
  if (/codelearn\./.test(host)) return 'codelearn';
  if (/leetcode\./.test(host)) return 'leetcode';
  if (/hackerrank\./.test(host)) return 'hackerrank';
  if (/codeforces\./.test(host)) return 'codeforces';
  if (/codingame\./.test(host)) return 'codingame';
  if (/codewars\./.test(host)) return 'codewars';
  if (/atcoder\./.test(host)) return 'atcoder';
  if (/stepik\./.test(host)) return 'stepik';
  if (/edx\./.test(host)) return 'edx';
  if (/coursera\./.test(host)) return 'coursera';
  if (
    /karel|reeborg|cs106|stanford\.edu\/karel/.test(href) ||
    document.querySelector('canvas[id*="karel" i], #karel, .karel-world')
  ) {
    return 'karel';
  }
  if (document.querySelector('.monaco-editor, .CodeMirror, .ace_editor, [data-mode-id]')) {
    return 'generic-ide';
  }
  return 'unknown';
}

// --- Per-platform "where is the question" selector list. Tried before the
// heuristic scorer — if any of these match a non-trivial element we use it
// verbatim instead of guessing.
const PLATFORM_QUESTION_SELECTORS: Partial<Record<DetectedPlatform, string[]>> = {
  codelearn: ['#enunciat'],
  leetcode: ['[data-cy="question-content"]', 'div.description__24sA', '.question-content'],
  hackerrank: ['.problem-statement', '.challenge-body-html'],
  codeforces: ['.problem-statement'],
  codewars: ['.markdown.description', '#description'],
  atcoder: ['.lang-en', '#task-statement'],
  stepik: ['.step-text'],
};

function pickPlatformQuestion(platform: DetectedPlatform): Element | null {
  const list = PLATFORM_QUESTION_SELECTORS[platform];
  if (!list) return null;
  for (const sel of list) {
    const el = document.querySelector(sel);
    if (el && visibleLength(el) > 30) return el;
  }
  return null;
}

/** Score how likely an element contains the problem statement. */
function scoreQuestionEl(el: Element): number {
  const text = visibleText(el);
  const len = text.length;
  if (len < 80 || len > 12000) return 0;
  let score = Math.min(len / 200, 25);
  const haystack = (
    el.className?.toString?.() +
    ' ' +
    el.id +
    ' ' +
    (el.getAttribute('data-cy') ?? '')
  ).toLowerCase();
  if (
    /problem|statement|description|content|question|prompt|task|exercise|instructions|enunciat|enunciado/.test(
      haystack,
    )
  )
    score += 15;
  if (/karel|beeper|maze|wall|grid|world/.test(text.toLowerCase())) score += 8;
  if (/example|input|output|sample/.test(text.toLowerCase())) score += 4;
  const linkRatio =
    el.querySelectorAll('a').length /
    Math.max(1, el.querySelectorAll('p,div,li,span').length);
  if (linkRatio > 0.5) score -= 10;
  return score;
}

function pickBestQuestionHeuristic(): { el: Element | null; score: number } {
  const candidates = Array.from(
    document.querySelectorAll<HTMLElement>(
      'article, main, [role="main"], .problem, .problem-statement, .problem-content, [class*="description" i], [class*="statement" i], [class*="instructions" i], [class*="content" i], section, .markdown, .prose',
    ),
  );
  let best: Element | null = null;
  let bestScore = 0;
  for (const el of candidates) {
    if (!isVisible(el)) continue;
    const s = scoreQuestionEl(el);
    if (s > bestScore) {
      bestScore = s;
      best = el;
    }
  }
  return { el: best, score: bestScore };
}

function extractCode(): { code: string; score: number } {
  const blocks: string[] = [];
  document.querySelectorAll<HTMLElement>('.monaco-editor').forEach((m) => {
    const lines = m.querySelectorAll<HTMLElement>('.view-line');
    if (lines.length) blocks.push(Array.from(lines).map((l) => l.innerText).join('\n'));
  });
  document.querySelectorAll<HTMLElement>('.CodeMirror, .cm-editor').forEach((cm) => {
    const lines = cm.querySelectorAll<HTMLElement>(
      '.CodeMirror-line, .cm-line, .CodeMirror-code > div',
    );
    if (lines.length) blocks.push(Array.from(lines).map((l) => l.innerText).join('\n'));
  });
  document.querySelectorAll<HTMLElement>('.ace_editor').forEach((ace) => {
    const lines = ace.querySelectorAll<HTMLElement>('.ace_line');
    if (lines.length) blocks.push(Array.from(lines).map((l) => l.innerText).join('\n'));
  });
  document.querySelectorAll<HTMLTextAreaElement>('textarea').forEach((ta) => {
    const v = ta.value || '';
    if (v.trim().length > 0 && v.length < 50000) blocks.push(v);
  });
  document.querySelectorAll<HTMLElement>('pre code, pre').forEach((pc) => {
    const t = pc.innerText;
    if (t && t.length > 12 && t.length < 50000) blocks.push(t);
  });
  document
    .querySelectorAll<HTMLElement>(
      '[contenteditable="true"][data-language], .code-editor[contenteditable="true"]',
    )
    .forEach((ce) => {
      const t = ce.innerText;
      if (t && t.length > 12) blocks.push(t);
    });
  const seen = new Set<string>();
  const unique = blocks.filter((b) => {
    const key = b.trim();
    if (seen.has(key) || !key) return false;
    seen.add(key);
    return true;
  });
  unique.sort((a, b) => b.length - a.length);
  const code = unique.slice(0, 4).join('\n\n/* ---- */\n\n');
  return { code: squashWs(code), score: code.length };
}

function extractImages(): ExtractedImage[] {
  const out: ExtractedImage[] = [];
  document.querySelectorAll<HTMLImageElement>('img').forEach((img) => {
    if (!img.src) return;
    if (!isVisible(img)) return;
    if ((img.naturalWidth || img.width) < 40) return;
    out.push({
      src: img.src,
      alt: img.alt || undefined,
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
    });
  });
  document
    .querySelectorAll<HTMLElement>('[style*="background-image"]')
    .forEach((el) => {
      if (!isVisible(el)) return;
      const bg = (el.style.backgroundImage || '').match(/url\(["']?([^"')]+)["']?\)/);
      if (!bg) return;
      out.push({ src: bg[1], width: el.clientWidth, height: el.clientHeight });
    });
  return out.slice(0, 12);
}

function tryReadCanvases(skip: boolean): string[] {
  // On codelearn the canvas lives in a hidden tab — toDataURL would either
  // throw (tainted) or return a blank image. We rely on captureVisibleTab
  // after PREPARE_SCREENSHOT instead.
  if (skip) return [];
  const out: string[] = [];
  document.querySelectorAll<HTMLCanvasElement>('canvas').forEach((c) => {
    if (!isVisible(c)) return;
    if (c.width < 40 || c.height < 40) return;
    try {
      const url = c.toDataURL('image/png');
      if (url.length > 200) out.push(url);
    } catch {
      /* tainted — skip */
    }
  });
  return out.slice(0, 4);
}

function extract(): ExtractedPage {
  const platform = detectPlatform();

  // Question: hard-coded per-platform selector first, then heuristic.
  let questionEl = pickPlatformQuestion(platform);
  let questionScore = questionEl ? Math.max(50, visibleLength(questionEl) / 10) : 0;
  if (!questionEl) {
    const heur = pickBestQuestionHeuristic();
    questionEl = heur.el;
    questionScore = heur.score;
  }
  const question = questionEl ? visibleText(questionEl) : '';

  const { code, score: codeScore } = extractCode();
  const images = extractImages();
  const canvasDataUrls = tryReadCanvases(platform === 'codelearn');
  const bodyText = visibleText(document.body);

  const screenshots = canvasDataUrls.map((dataUrl, i) => ({
    dataUrl,
    source: 'canvas' as const,
    width: 0,
    height: 0,
    capturedAt: Date.now(),
    label: `canvas-${i + 1}`,
  }));

  let instructions = '';
  const insEl = document.querySelector<HTMLElement>(
    '[class*="instruction" i], [data-testid*="instruction" i]',
  );
  if (insEl && visibleLength(insEl) > 30) instructions = visibleText(insEl);

  return {
    title: document.title,
    url: location.href,
    detectedPlatform: platform,
    question: question || bodyText.slice(0, 4000),
    instructions,
    code,
    visibleText: bodyText.slice(0, 16000),
    images,
    screenshots,
    diagnostics: {
      questionScore,
      codeScore,
      imageCount: images.length,
      canvasCount: document.querySelectorAll('canvas').length,
    },
  };
}

// ---------------------------------------------------------------------------
// PREPARE_SCREENSHOT — switch the page to the correct tab (per platform) and
// return the on-screen rectangle of the element we want captured.
// ---------------------------------------------------------------------------

interface ScreenshotTarget {
  /** CSS-pixel rect of the element to crop to. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** devicePixelRatio at capture time. */
  dpr: number;
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function waitUntilVisible(el: Element, timeoutMs = 2000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (isVisible(el)) return;
    await sleep(40);
  }
}

async function prepareCodelearn(): Promise<ScreenshotTarget | null> {
  // Bootstrap-style tabs: click the Zona de treball trigger.
  const trigger =
    document.querySelector<HTMLAnchorElement>('#treball_tab a') ??
    document.querySelector<HTMLAnchorElement>('a[href$="#treball"]') ??
    document.querySelector<HTMLAnchorElement>('a[data-toggle="tab"][href*="treball"]');
  if (trigger) trigger.click();

  const pane = document.querySelector<HTMLElement>('#treball');
  if (pane) await waitUntilVisible(pane);

  // Prefer the wrapper (includes coordinate rulers) over the bare canvas.
  const target =
    document.querySelector<HTMLElement>('#ref_canvas_container') ??
    document.querySelector<HTMLElement>('#canvas');
  if (!target) return null;

  target.scrollIntoView({ block: 'center', inline: 'center' });
  // Let layout settle + give the Karel renderer a tick to paint.
  await sleep(200);

  const r = target.getBoundingClientRect();
  if (r.width < 10 || r.height < 10) return null;
  return {
    x: Math.max(0, r.left),
    y: Math.max(0, r.top),
    width: r.width,
    height: r.height,
    dpr: window.devicePixelRatio || 1,
  };
}

async function prepareScreenshot(): Promise<ScreenshotTarget | null> {
  const platform = detectPlatform();
  if (platform === 'codelearn') return prepareCodelearn();
  // Generic fallback: scroll the question or main canvas into view.
  const canvas = document.querySelector<HTMLCanvasElement>(
    'canvas[id*="karel" i], canvas#canvas, canvas',
  );
  if (canvas && isVisible(canvas)) {
    canvas.scrollIntoView({ block: 'center', inline: 'center' });
    await sleep(150);
    const r = canvas.getBoundingClientRect();
    return {
      x: Math.max(0, r.left),
      y: Math.max(0, r.top),
      width: r.width,
      height: r.height,
      dpr: window.devicePixelRatio || 1,
    };
  }
  return null;
}

// ---------------------------------------------------------------------------
// WRITE_CODE_TO_EDITOR — paste the AI's solution into the page's code editor.
// Handles Monaco, CodeMirror 5/6, Ace, plain <textarea>, and contenteditable.
// ---------------------------------------------------------------------------

function findCodeEditor(): {
  el: HTMLElement;
  kind: 'monaco' | 'codemirror' | 'ace' | 'textarea' | 'contenteditable';
} | null {
  // Monaco wrapper (VS Code editor): focus the .inputarea, then paste.
  const monaco = document.querySelector<HTMLElement>('.monaco-editor');
  if (monaco) {
    const inputArea = monaco.querySelector<HTMLTextAreaElement>('textarea.inputarea');
    if (inputArea) return { el: inputArea, kind: 'monaco' };
  }
  // CodeMirror 6.
  const cm6 = document.querySelector<HTMLElement>('.cm-editor .cm-content');
  if (cm6) return { el: cm6, kind: 'codemirror' };
  // CodeMirror 5.
  const cm5 = document.querySelector<HTMLElement>('.CodeMirror');
  if (cm5) {
    const ta = cm5.querySelector<HTMLTextAreaElement>('textarea');
    if (ta) return { el: ta, kind: 'codemirror' };
  }
  // Ace editor.
  const ace = document.querySelector<HTMLElement>('.ace_editor');
  if (ace) {
    const ta = ace.querySelector<HTMLTextAreaElement>('.ace_text-input');
    if (ta) return { el: ta, kind: 'ace' };
  }
  // Plain textarea — prefer the one that already contains some user code,
  // or the largest visible textarea otherwise.
  const textareas = Array.from(
    document.querySelectorAll<HTMLTextAreaElement>('textarea'),
  ).filter((t) => isVisible(t));
  if (textareas.length > 0) {
    const best = textareas.sort((a, b) => {
      const ra = a.getBoundingClientRect();
      const rb = b.getBoundingClientRect();
      return rb.width * rb.height - ra.width * ra.height;
    })[0];
    return { el: best, kind: 'textarea' };
  }
  // Generic contenteditable code area.
  const ce = document.querySelector<HTMLElement>(
    '[contenteditable="true"][data-language], .code-editor[contenteditable="true"]',
  );
  if (ce) return { el: ce, kind: 'contenteditable' };
  return null;
}

const sleepMs = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * Per-character delay schedule — fast on whitespace, slower on letters, with
 * an occasional micro-pause so the cadence looks human rather than robotic.
 */
function typingDelayFor(ch: string, i: number): number {
  if (ch === '\n') return 30;
  if (ch === ' ' || ch === '\t') return 4;
  // Roughly 1 in 25 chars gets a tiny pause to break up the metronome.
  if (i % 25 === 0) return 18;
  return 8;
}

function clearTextarea(ta: HTMLTextAreaElement): void {
  ta.focus();
  ta.select();
  const setter = Object.getOwnPropertyDescriptor(
    window.HTMLTextAreaElement.prototype,
    'value',
  )?.set;
  setter?.call(ta, '');
  ta.dispatchEvent(new Event('input', { bubbles: true }));
}

function appendToTextarea(ta: HTMLTextAreaElement, ch: string): void {
  const setter = Object.getOwnPropertyDescriptor(
    window.HTMLTextAreaElement.prototype,
    'value',
  )?.set;
  setter?.call(ta, ta.value + ch);
  ta.dispatchEvent(
    new InputEvent('input', { bubbles: true, data: ch, inputType: 'insertText' }),
  );
}

/**
 * Type one character into the focused element. Uses execCommand('insertText')
 * which is what real keystrokes resolve to internally — Monaco, CodeMirror,
 * Ace and contenteditable all honor it. Falls back to a beforeinput/input
 * pair if execCommand is unavailable.
 */
function typeOneChar(el: HTMLElement, ch: string): void {
  let inserted = false;
  try {
    inserted = document.execCommand('insertText', false, ch);
  } catch {
    inserted = false;
  }
  if (inserted) return;
  el.dispatchEvent(
    new InputEvent('beforeinput', {
      bubbles: true,
      cancelable: true,
      data: ch,
      inputType: 'insertText',
    }),
  );
  el.dispatchEvent(
    new InputEvent('input', {
      bubbles: true,
      data: ch,
      inputType: 'insertText',
    }),
  );
}

/** Select-all + delete for editors that respond to keyboard shortcuts. */
async function clearViaSelectAll(el: HTMLElement): Promise<void> {
  el.focus();
  el.click();
  await sleepMs(40);
  try {
    document.execCommand('selectAll');
  } catch {
    /* ignore */
  }
  await sleepMs(20);
  // Two attempts: execCommand('delete') for contenteditable, then a Backspace
  // key event for editors that intercept the shortcut path.
  try {
    document.execCommand('delete');
  } catch {
    /* ignore */
  }
  await sleepMs(20);
  el.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'Backspace',
      code: 'Backspace',
      keyCode: 8,
      which: 8,
      bubbles: true,
      cancelable: true,
    }),
  );
  el.dispatchEvent(
    new KeyboardEvent('keyup', {
      key: 'Backspace',
      code: 'Backspace',
      keyCode: 8,
      which: 8,
      bubbles: true,
      cancelable: true,
    }),
  );
}

async function writeCodeToEditor(code: string): Promise<{ kind: string }> {
  const found = findCodeEditor();
  if (!found) throw new Error('No code editor found on this page');
  const { el, kind } = found;

  el.focus();
  el.click();
  await sleepMs(40);

  // Step 1 — clear existing content so we don't append onto a stale buffer.
  if (kind === 'textarea' || el.tagName === 'TEXTAREA') {
    clearTextarea(el as HTMLTextAreaElement);
  } else {
    await clearViaSelectAll(el);
  }
  await sleepMs(40);

  // Step 2 — type each character with a human-ish cadence.
  for (let i = 0; i < code.length; i++) {
    const ch = code[i];
    if (kind === 'textarea' || el.tagName === 'TEXTAREA') {
      appendToTextarea(el as HTMLTextAreaElement, ch);
    } else {
      typeOneChar(el, ch);
    }
    await sleepMs(typingDelayFor(ch, i));
  }

  // Step 3 — final input event so frameworks (React/Angular/Vue) controlling
  // the editor see a settled value.
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  return { kind };
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === 'EXTRACT_PAGE') {
    try {
      sendResponse({ ok: true, data: extract() });
    } catch (e) {
      sendResponse({ ok: false, error: (e as Error).message });
    }
    return true;
  }
  if (msg?.type === 'PREPARE_SCREENSHOT') {
    prepareScreenshot()
      .then((target) => sendResponse({ ok: true, data: target }))
      .catch((e) => sendResponse({ ok: false, error: (e as Error).message }));
    return true;
  }
  if (msg?.type === 'WRITE_CODE_TO_EDITOR') {
    writeCodeToEditor((msg as { code: string }).code)
      .then((data) => sendResponse({ ok: true, data }))
      .catch((e) => sendResponse({ ok: false, error: (e as Error).message }));
    return true;
  }
  return false;
});
