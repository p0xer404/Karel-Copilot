/**
 * Content script for https://gemini.google.com/*
 *
 * Drives the chat UI: inject prompt text, upload image attachments, click send.
 * Resilient to small DOM changes — uses ranked selector candidates,
 * MutationObserver-based waits, and falls back to the page-level <input
 * type="file"> when the file picker menu shape changes.
 *
 * Every step is logged back to the side panel so the user can see what's
 * happening even when focus has moved to this tab.
 */
import type { ExtractedScreenshot, LogEntry, LogLevel } from '@/types';
import { sleep, waitFor, waitForSelector, withRetry } from '@/utils/async';
import { dataUrlToFile } from '@/utils/dom';

// ---------------------------------------------------------------------------
// Logging — emit through the same LOG message bus the side panel listens to.
// ---------------------------------------------------------------------------
let logCounter = 0;
function emit(level: LogLevel, message: string, data?: unknown): void {
  const entry: LogEntry = {
    id: `${Date.now()}-${logCounter++}`,
    ts: Date.now(),
    level,
    source: 'automation',
    message,
    data,
  };
  const fn =
    level === 'error' ? console.error : level === 'warn' ? console.warn : console.log;
  fn(`[karel-copilot:automation]`, message, data ?? '');
  try {
    chrome.runtime.sendMessage({ type: 'LOG', entry }).catch(() => undefined);
  } catch {
    /* runtime gone */
  }
}

// ---------------------------------------------------------------------------
// Selectors — kept as ranked candidate lists so a single DOM rename doesn't
// break the whole flow.
// ---------------------------------------------------------------------------
const INPUT_SELECTORS = [
  'rich-textarea .ql-editor[contenteditable="true"]',
  'rich-textarea div[contenteditable="true"]',
  'rich-textarea [contenteditable="true"]',
  '.ql-editor[contenteditable="true"]',
  'div[contenteditable="true"][role="textbox"]',
  'div[contenteditable="true"][aria-label*="prompt" i]',
  'div[contenteditable="true"][aria-label*="message" i]',
  'div[contenteditable="true"]',
  'textarea[aria-label*="prompt" i]',
  'textarea',
];

const SEND_SELECTORS = [
  'button.send-button',
  'send-button button',
  'button[aria-label*="send message" i]',
  'button[aria-label*="enviar mensaje" i]',
  'button[aria-label*="envia el missatge" i]',
  'button[aria-label*="send" i]',
  'button[aria-label*="enviar" i]',
  'button[aria-label*="envia" i]',
  'button[mat-icon-button][aria-label*="send" i]',
  '[data-test-id*="send" i] button',
];

/** Labels that look like a send button but are actually "stop generating". */
const STOP_LABEL_RE = /stop|atura|detén|deten|pausa|cancel·la|cancelar/i;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function pickFirstVisible<E extends HTMLElement = HTMLElement>(
  selectors: string[],
): E | null {
  for (const sel of selectors) {
    const list = document.querySelectorAll<E>(sel);
    for (const el of Array.from(list)) {
      if (el.isConnected && el.offsetParent !== null) return el;
    }
  }
  return null;
}

function findInput(): HTMLElement | null {
  return pickFirstVisible<HTMLElement>(INPUT_SELECTORS);
}

function isClickable(el: HTMLButtonElement): boolean {
  if (!el.isConnected) return false;
  if (el.disabled) return false;
  if (el.getAttribute('aria-disabled') === 'true') return false;
  const label = (el.getAttribute('aria-label') ?? el.textContent ?? '').trim();
  if (STOP_LABEL_RE.test(label)) return false;
  const r = el.getBoundingClientRect();
  if (r.width < 4 || r.height < 4) return false;
  return true;
}

function findSend(): HTMLButtonElement | null {
  for (const sel of SEND_SELECTORS) {
    const list = document.querySelectorAll<HTMLButtonElement>(sel);
    for (const el of Array.from(list)) {
      if (isClickable(el)) return el;
    }
  }
  return null;
}

/** Diagnostics: dump every button that loosely matches "send" for log inspection. */
function diagnoseSendCandidates(): string {
  const out: string[] = [];
  document
    .querySelectorAll<HTMLButtonElement>('button, send-button')
    .forEach((el) => {
      const label = el.getAttribute('aria-label') ?? el.textContent?.trim() ?? '';
      if (!/send|enviar|envia/i.test(label)) return;
      const r = el.getBoundingClientRect();
      out.push(
        `${el.tagName.toLowerCase()}[aria-label="${label.slice(0, 40)}"] disabled=${el.disabled} aria-disabled=${el.getAttribute('aria-disabled')} size=${Math.round(r.width)}x${Math.round(r.height)}`,
      );
    });
  return out.slice(0, 6).join(' | ') || '(no matches)';
}

async function focusInput(): Promise<HTMLElement> {
  const input = await waitForSelector<HTMLElement>(INPUT_SELECTORS, { timeoutMs: 30000 });
  input.scrollIntoView({ block: 'center' });
  input.focus();
  input.click();
  return input;
}

/** Programmatically set text inside the rich-textarea / textarea. */
async function typeIntoInput(text: string): Promise<void> {
  const input = await focusInput();
  emit('info', `Found input (${input.tagName.toLowerCase()})`);

  if (input.tagName.toLowerCase() === 'textarea') {
    const ta = input as unknown as HTMLTextAreaElement;
    const setter = Object.getOwnPropertyDescriptor(
      window.HTMLTextAreaElement.prototype,
      'value',
    )?.set;
    setter?.call(ta, text);
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    return;
  }

  // contenteditable path. Gemini's rich-textarea responds to a paste event
  // most reliably. We also write the text directly as a belt-and-braces
  // fallback for builds that re-render on every input.
  const sel = window.getSelection();
  const range = document.createRange();
  range.selectNodeContents(input);
  sel?.removeAllRanges();
  sel?.addRange(range);
  try {
    document.execCommand('delete');
  } catch {
    /* deprecated but still works */
  }

  const dt = new DataTransfer();
  dt.setData('text/plain', text);
  input.dispatchEvent(
    new ClipboardEvent('paste', {
      bubbles: true,
      cancelable: true,
      clipboardData: dt,
    }),
  );

  await sleep(40);
  const present = (input.innerText || input.textContent || '').includes(text.slice(0, 32));
  if (!present) {
    emit('warn', 'Paste-based injection seems empty; falling back to innerText');
    input.innerText = text;
    input.dispatchEvent(new InputEvent('input', { bubbles: true, data: text }));
    await sleep(40);
  }
}

const ATTACHMENT_SELECTORS = [
  '[data-test-id="file-upload-card"]',
  '.file-preview-container',
  '[aria-label*="attached" i]',
  '[aria-label*="adjunto" i]',
  '[aria-label*="adjunt" i]',
  'img[src^="blob:"]',
];

const UPLOADING_SELECTORS = [
  '[aria-label*="uploading" i]',
  '[aria-label*="subiendo" i]',
  '[aria-label*="pujant" i]',
  '.uploading',
];

function countAttachments(): number {
  let n = 0;
  for (const sel of ATTACHMENT_SELECTORS) n += document.querySelectorAll(sel).length;
  return n;
}

/**
 * Only counts "upload" indicators inside an attachment card. Generic
 * progressbars elsewhere in the Gemini UI (e.g. "thinking" spinners on
 * existing turns) would otherwise block us forever.
 */
function isUploadingNow(): boolean {
  // Bare upload-labelled elements are unambiguous.
  for (const sel of UPLOADING_SELECTORS) {
    if (document.querySelector(sel)) return true;
  }
  // Any progressbar / spinner scoped to an attachment card means "still uploading".
  const cards = document.querySelectorAll<HTMLElement>(
    '[data-test-id="file-upload-card"], .file-preview-container, [aria-label*="attached" i], [aria-label*="adjunt" i]',
  );
  for (const card of Array.from(cards)) {
    if (card.querySelector('[role="progressbar"], mat-progress-bar, mat-spinner, mat-progress-spinner')) {
      return true;
    }
  }
  return false;
}

/**
 * After a paste, wait until the upload is truly settled:
 *   1. Attachment count reached the expected number.
 *   2. No upload spinner / progress bar visible.
 *   3. Attachment count has been stable for a beat (no late additions).
 *   4. Small final buffer so Gemini's internal "message-to-send" state catches up
 *      before we click send.
 */
async function waitForUploadStable(expectedCount: number): Promise<void> {
  await waitFor(() => (countAttachments() >= expectedCount ? true : null), {
    timeoutMs: 30000,
    intervalMs: 100,
    label: `${expectedCount} attachment(s)`,
  });

  await waitFor(() => (isUploadingNow() ? null : true), {
    timeoutMs: 60000,
    intervalMs: 150,
    label: 'upload spinner gone',
  }).catch(() => {
    emit('warn', 'No clear "upload finished" signal — falling back to time-based wait.');
  });

  // Count must be stable for ~500ms — long enough to catch a late
  // remove/re-add by Gemini's renderer, short enough not to drag.
  let lastCount = countAttachments();
  let stableSince = Date.now();
  await waitFor(
    () => {
      const n = countAttachments();
      if (n !== lastCount) {
        lastCount = n;
        stableSince = Date.now();
        return null;
      }
      return Date.now() - stableSince > 500 ? true : null;
    },
    { timeoutMs: 8000, intervalMs: 80, label: 'attachment count stable' },
  ).catch(() => undefined);

  await sleep(200);
}

/**
 * Paste images into the chat input — exactly what the user does manually with
 * Ctrl+V. This is far more reliable than navigating Gemini's file-picker menu,
 * which varies across builds and locales.
 *
 * We construct a synthetic `paste` ClipboardEvent carrying the image File in
 * its DataTransfer. Gemini's rich-textarea listens for this and converts the
 * file into a chat attachment.
 */
async function pasteImagesIntoInput(shots: ExtractedScreenshot[]): Promise<void> {
  if (shots.length === 0) return;
  emit('info', `Pasting ${shots.length} screenshot(s) into chat input…`);
  const input = await focusInput();
  const baseline = countAttachments();

  for (let i = 0; i < shots.length; i++) {
    const shot = shots[i];
    const file = dataUrlToFile(shot.dataUrl, `karel-${i + 1}-${shot.source}.png`);
    const dt = new DataTransfer();
    dt.items.add(file);
    const evt = new ClipboardEvent('paste', {
      bubbles: true,
      cancelable: true,
      clipboardData: dt,
    });
    input.focus();
    const accepted = input.dispatchEvent(evt);
    emit('info', `Dispatched paste #${i + 1} (default ${accepted ? 'allowed' : 'prevented'})`);

    // Wait for the attachment count to grow.
    const expected = baseline + i + 1;
    try {
      await waitFor(() => (countAttachments() >= expected ? true : null), {
        timeoutMs: 15000,
        intervalMs: 250,
        label: `attachment ${expected}`,
      });
    } catch (e) {
      // Last-resort fallback: synthesize the paste on the rich-textarea
      // ancestor too — some Gemini builds wire the listener there.
      const rta = input.closest('rich-textarea') as HTMLElement | null;
      if (rta) {
        const evt2 = new ClipboardEvent('paste', {
          bubbles: true,
          cancelable: true,
          clipboardData: dt,
        });
        rta.dispatchEvent(evt2);
        await waitFor(() => (countAttachments() >= expected ? true : null), {
          timeoutMs: 10000,
          intervalMs: 250,
          label: `attachment ${expected} (retry on rich-textarea)`,
        }).catch(() => {
          throw e;
        });
      } else {
        throw e;
      }
    }
  }

  await waitForUploadStable(baseline + shots.length);
  emit('success', `${shots.length} screenshot(s) attached and upload settled.`);
}

function realClick(el: HTMLElement): void {
  // Some Angular Material handlers ignore plain .click() — simulate the full
  // pointer/mouse sequence as a real user would generate.
  const opts = { bubbles: true, cancelable: true, composed: true };
  try {
    el.dispatchEvent(new PointerEvent('pointerdown', { ...opts, pointerType: 'mouse' }));
  } catch {
    el.dispatchEvent(new MouseEvent('mousedown', opts));
  }
  el.dispatchEvent(new MouseEvent('mousedown', opts));
  try {
    el.dispatchEvent(new PointerEvent('pointerup', { ...opts, pointerType: 'mouse' }));
  } catch {
    el.dispatchEvent(new MouseEvent('mouseup', opts));
  }
  el.dispatchEvent(new MouseEvent('mouseup', opts));
  el.dispatchEvent(new MouseEvent('click', opts));
  el.click();
}

async function pressEnterInInput(): Promise<void> {
  const input = findInput();
  if (!input) throw new Error('No input found for Enter-key fallback');
  input.focus();
  const opts: KeyboardEventInit = {
    key: 'Enter',
    code: 'Enter',
    keyCode: 13,
    which: 13,
    bubbles: true,
    cancelable: true,
    composed: true,
  };
  input.dispatchEvent(new KeyboardEvent('keydown', opts));
  input.dispatchEvent(new KeyboardEvent('keypress', opts));
  input.dispatchEvent(new KeyboardEvent('keyup', opts));
}

async function clickSend(): Promise<void> {
  let btn: HTMLButtonElement | null = null;
  try {
    btn = await waitFor(() => findSend(), {
      timeoutMs: 20000,
      label: 'send button',
      intervalMs: 200,
    });
  } catch (e) {
    emit('warn', `findSend timed out — candidates seen: ${diagnoseSendCandidates()}`);
    emit('info', 'Falling back to Enter-key send.');
    await pressEnterInInput();
    return;
  }
  emit(
    'info',
    `Clicking send: ${btn.getAttribute('aria-label') ?? btn.textContent ?? '(no label)'}`,
  );
  realClick(btn);

  // If the send didn't actually fire (button still in same state), retry via Enter.
  await sleep(180);
  const stillThere = btn.isConnected && isClickable(btn);
  if (stillThere) {
    emit('warn', 'Send button still clickable after click — attempting Enter-key fallback.');
    await pressEnterInInput();
  }
}

interface RunPayload {
  prompt: string;
  screenshots: ExtractedScreenshot[];
  autoSend: boolean;
}

// ---------------------------------------------------------------------------
// Response watcher — once `autoSend` has fired, wait for Gemini to stop
// streaming and grab the largest code block from the final assistant turn.
// ---------------------------------------------------------------------------

const RESPONSE_CONTAINER_SELECTORS = [
  'model-response',
  'message-content',
  '[data-test-id*="response"]',
  '[data-test-id*="turn"]',
  '[data-test-id*="conversation"]',
  '.response-container',
  '.model-response-text',
  '.conversation-turn',
  '.markdown',
];

/**
 * Selectors for code blocks inside a Gemini response. Tried in order from
 * most specific to most generic.
 */
const CODE_BLOCK_SELECTORS = [
  'code-block code',
  'code-block .code',
  '[data-test-id*="code"] code',
  '.code-block code',
  '.code-block',
  'pre code',
  'pre',
  'code',
];

/**
 * The send button reverts from "stop" → "send" once the model has stopped
 * streaming. We use that transition as the completion signal. Returns true
 * if a transition was observed, false on timeout.
 */
async function waitForResponseComplete(timeoutMs = 180000): Promise<boolean> {
  // Step 1 — confirm streaming has actually started. The button briefly stays
  // in "send" mode right after a click; if we sample too early we'd think
  // it's already done.
  const streamingStartedAt = Date.now();
  await waitFor(
    () => {
      // Streaming = no clickable send button (it's now a stop button).
      return findSend() ? null : true;
    },
    { timeoutMs: 6000, intervalMs: 150, label: 'streaming started' },
  ).catch(() => undefined);
  // If we never saw "stop" mode, response may already be done — that's OK.
  emit('debug', `Stream start detected after ${Date.now() - streamingStartedAt}ms`);

  // Step 2 — wait for stop → send transition. Require the send button to be
  // present + clickable for ~700ms continuously so we don't pick up a brief
  // flicker between turns.
  let stableSince = 0;
  try {
    await waitFor(
      () => {
        const btn = findSend();
        if (!btn) {
          stableSince = 0;
          return null;
        }
        if (stableSince === 0) stableSince = Date.now();
        return Date.now() - stableSince > 700 ? true : null;
      },
      { timeoutMs, intervalMs: 200, label: 'stream finished' },
    );
    return true;
  } catch {
    emit('warn', 'Stream completion not detected before timeout.');
    return false;
  }
}

function getLastResponseEl(): HTMLElement | null {
  for (const sel of RESPONSE_CONTAINER_SELECTORS) {
    const list = document.querySelectorAll<HTMLElement>(sel);
    if (list.length > 0) return list[list.length - 1];
  }
  return null;
}

function pickLongestText(els: HTMLElement[]): string {
  let best = '';
  for (const el of els) {
    // Strip the "Copy code" / language-label decorations Gemini stamps on
    // top of code blocks before measuring — they live in sibling spans.
    const t = el.innerText || el.textContent || '';
    if (t.length > best.length) best = t;
  }
  return best.trim();
}

/**
 * Heuristic: pull a Karel-looking program out of free-form prose. Scans for
 * the first `function <name> (...)` declaration, then captures up to the
 * matching outermost `}`. Survives the case where the Gem renders code
 * inline as plain text (no <code>, no ``` fence).
 */
function extractKarelByPattern(text: string): string | null {
  // Require the full signature `function name(args) {` so we don't grab
  // prose like "the function main does X".
  const startMatch = text.search(/\bfunction\s+\w+\s*\([^)]*\)\s*\{/);
  if (startMatch < 0) return null;
  let depth = 0;
  let lastClose = -1;
  let started = false;
  for (let i = startMatch; i < text.length; i++) {
    const ch = text[i];
    if (ch === '{') {
      depth++;
      started = true;
    } else if (ch === '}') {
      depth--;
      if (started && depth === 0) lastClose = i;
      if (depth < 0) break;
    }
  }
  if (lastClose < 0) return null;
  const candidate = text.slice(startMatch, lastClose + 1).trim();
  return candidate.length >= 20 ? candidate : null;
}

/** Pull the largest code block out of the most recent assistant turn.
 *  Tries structured selectors first, then markdown ``` fences, then a
 *  free-form `function …() { … }` pattern match on the response text. */
function extractCodeFromResponse(): string | null {
  const containers: HTMLElement[] = [];
  const last = getLastResponseEl();
  if (last) containers.push(last);
  containers.push(document.body);

  for (const container of containers) {
    // 1. Structured DOM code blocks.
    for (const sel of CODE_BLOCK_SELECTORS) {
      const list = Array.from(container.querySelectorAll<HTMLElement>(sel));
      if (list.length === 0) continue;
      const best = pickLongestText(list);
      // Filter out tiny inline `code` references like `move()` (< 40 chars).
      if (best.length >= 40) return best;
    }
    // 2. Markdown fences in plain text.
    const text = container.innerText || '';
    const matches = [...text.matchAll(/```[\w-]*\s*\n([\s\S]*?)```/g)];
    if (matches.length > 0) {
      let bestFence = '';
      for (const m of matches) {
        if (m[1].length > bestFence.length) bestFence = m[1];
      }
      bestFence = bestFence.trim();
      if (bestFence.length >= 20) return bestFence;
    }
    // 3. Free-form pattern match — Gem sometimes inlines code without any
    // markdown decoration whatsoever.
    const byPattern = extractKarelByPattern(text);
    if (byPattern) return byPattern;
  }

  // Diagnostics so the next failure tells us what was on the page.
  const last2 = getLastResponseEl();
  const codeCount = last2?.querySelectorAll('code, pre, code-block').length ?? 0;
  const preview = (last2?.innerText ?? '').slice(0, 200);
  emit(
    'warn',
    `extractCode: 0 usable blocks (code/pre/code-block tags=${codeCount}). preview="${preview.replace(/\s+/g, ' ')}"`,
  );
  return null;
}

function broadcastResponseReady(code: string): void {
  emit('success', `Response complete (${code.length} chars of code extracted).`);
  // Send through chrome.runtime so the side panel / background hear it.
  try {
    chrome.runtime
      .sendMessage({ type: 'GEMINI_RESPONSE_READY', code })
      .catch(() => undefined);
  } catch {
    /* runtime closed */
  }
  // Also post to the parent window when we're embedded in the side panel
  // iframe — that's the only channel the side panel has.
  try {
    window.parent?.postMessage(
      { kind: 'karel-copilot-event', type: 'GEMINI_RESPONSE_READY', code },
      '*',
    );
  } catch {
    /* postMessage may throw on cross-origin */
  }
}

/**
 * If the extracted code arrived as one long line (Gem inlining without any
 * formatting), split it across lines and indent. Karel statements end with
 * `;`, blocks open with `{` and close with `}`.
 */
function prettifyKarel(code: string): string {
  if (code.includes('\n')) return code;
  const out: string[] = [];
  let depth = 0;
  let line = '';
  const indent = () => '\t'.repeat(Math.max(0, depth));
  for (let i = 0; i < code.length; i++) {
    const ch = code[i];
    if (ch === '{') {
      line += ch;
      out.push(indent() + line.trim());
      line = '';
      depth++;
    } else if (ch === '}') {
      if (line.trim()) {
        out.push(indent() + line.trim());
        line = '';
      }
      depth = Math.max(0, depth - 1);
      out.push(indent() + '}');
    } else if (ch === ';') {
      line += ch;
      out.push(indent() + line.trim());
      line = '';
    } else {
      line += ch;
    }
  }
  if (line.trim()) out.push(indent() + line.trim());
  return out.join('\n');
}

async function watchForResponseAndApply(): Promise<void> {
  const ok = await waitForResponseComplete();
  if (!ok) return;
  // Wait a final beat so any post-stream DOM rewrites (citations, "copy"
  // buttons, etc.) settle before we read.
  await sleep(400);
  let code = extractCodeFromResponse();
  if (!code) {
    emit('warn', 'Response complete but no code block found.');
    return;
  }
  code = prettifyKarel(code);
  broadcastResponseReady(code);
}

async function run(payload: RunPayload): Promise<{ sent: boolean }> {
  emit('info', `GEMINI_RUN received (prompt ${payload.prompt.length} chars, ${payload.screenshots.length} image(s), autoSend=${payload.autoSend})`);
  await waitForSelector(INPUT_SELECTORS, { timeoutMs: 30000 });
  emit('info', 'Chat input is mounted.');

  // Order matters: type the text first (this clears + writes into the
  // contenteditable), THEN paste the screenshot(s). That way images become
  // attachments alongside an already-populated prompt and the typing step
  // doesn't accidentally clear an image inserted inline.
  await withRetry(() => typeIntoInput(payload.prompt), {
    tries: 2,
    label: 'inject prompt',
  });
  emit('success', 'Prompt injected.');

  if (payload.screenshots.length > 0) {
    await withRetry(() => pasteImagesIntoInput(payload.screenshots), {
      tries: 2,
      label: 'paste screenshots',
    });
  }

  if (!payload.autoSend) {
    emit('info', 'autoSend disabled — leaving the prompt for you to review.');
    return { sent: false };
  }

  // Final guard: if an upload spinner is still visible, wait it out before
  // sending. Without this, clicking too early causes Gemini to send the text
  // alone and orphan the image into the next message.
  if (isUploadingNow()) {
    emit('info', 'Upload still in progress — waiting before send.');
    await waitFor(() => (isUploadingNow() ? null : true), {
      timeoutMs: 60000,
      intervalMs: 150,
      label: 'upload spinner gone (pre-send)',
    }).catch(() => undefined);
  }
  await sleep(200);
  await withRetry(() => clickSend(), { tries: 3, label: 'click send' });
  emit('success', 'Send clicked.');

  // Fire-and-forget: watch for the response to complete in the background.
  // We don't await so the original GEMINI_RUN promise still resolves quickly
  // (the side panel updates its UI to "Sent" without blocking on response).
  void watchForResponseAndApply().catch((e) =>
    emit('warn', `response watcher failed: ${(e as Error).message}`),
  );
  return { sent: true };
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === 'GEMINI_PING') {
    sendResponse({ ok: true, data: { ready: !!findInput() } });
    return true;
  }
  if (msg?.type !== 'GEMINI_RUN') return false;
  run(msg as RunPayload)
    .then((data) => sendResponse({ ok: true, data }))
    .catch((err: unknown) => {
      const m =
        err instanceof Error ? err.message : typeof err === 'string' ? err : JSON.stringify(err);
      emit('error', `GEMINI_RUN failed: ${m}`);
      sendResponse({ ok: false, error: m || 'unknown error' });
    });
  return true;
});

// ---------------------------------------------------------------------------
// postMessage bridge — used when this script is running inside an iframe
// embedded in the extension's side panel. The sidepanel has no tabId for us,
// so chrome.tabs.sendMessage can't reach the iframe; postMessage is the only
// channel.
// ---------------------------------------------------------------------------
const EXTENSION_ORIGIN = chrome.runtime.getURL('').replace(/\/$/, '');

interface FrameRequest {
  kind: 'karel-copilot';
  type: 'GEMINI_PING' | 'GEMINI_RUN';
  requestId: string;
  payload?: unknown;
}

window.addEventListener('message', async (event) => {
  if (event.origin !== EXTENSION_ORIGIN) return;
  const data = event.data as FrameRequest | undefined;
  if (!data || data.kind !== 'karel-copilot') return;

  let response: { ok: true; data: unknown } | { ok: false; error: string };
  try {
    if (data.type === 'GEMINI_PING') {
      response = { ok: true, data: { ready: !!findInput() } };
    } else if (data.type === 'GEMINI_RUN') {
      response = { ok: true, data: await run(data.payload as RunPayload) };
    } else {
      response = { ok: false, error: `unknown frame request type: ${(data as { type: string }).type}` };
    }
  } catch (err) {
    const m =
      err instanceof Error ? err.message : typeof err === 'string' ? err : JSON.stringify(err);
    emit('error', `frame ${data.type} failed: ${m}`);
    response = { ok: false, error: m || 'unknown error' };
  }

  (event.source as Window | null)?.postMessage(
    { kind: 'karel-copilot-reply', requestId: data.requestId, ...response },
    event.origin,
  );
});

emit('debug', `Gemini automation loaded (top=${window.top === window.self}, origin=${location.origin}).`);
