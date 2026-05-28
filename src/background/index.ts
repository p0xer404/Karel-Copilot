/**
 * Background service worker.
 *
 * Responsibilities:
 *  - Enable + open the side panel on action click.
 *  - Route messages between the side panel and content scripts.
 *  - Capture screenshots (requires service-worker context).
 *  - Drive the end-to-end auto-solve workflow.
 */
import type {
  AutomationStatus,
  ExtractedPage,
  ExtractedScreenshot,
  HintData,
} from '@/types';
import { uploadHintSession } from '@/automation/supabase-upload';
import { GEM_URL } from '@/config';
import { INTERNAL } from '@/types';
import { onMessage } from '@/messaging/messages';
import {
  captureCroppedTabPng,
  captureVisibleTabPng,
  type CropRect,
} from '@/capture/screenshot';
import {
  getLastExtraction,
  getSettings,
  setLastExtraction,
  setSettings,
} from '@/storage/storage';
import { sleep, waitFor } from '@/utils/async';
import { log } from '@/utils/logger';

// --- Side panel wiring ------------------------------------------------------

chrome.runtime.onInstalled.addListener(async () => {
  try {
    await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
  } catch (e) {
    console.warn('sidePanel.setPanelBehavior failed', e);
  }
});

chrome.action?.onClicked.addListener(async (tab) => {
  if (!tab.windowId) return;
  try {
    await chrome.sidePanel.open({ windowId: tab.windowId });
  } catch (e) {
    console.warn('sidePanel.open failed', e);
  }
});

// --- Helpers ----------------------------------------------------------------

function broadcastStatus(status: AutomationStatus): void {
  chrome.runtime.sendMessage({ type: 'STATUS_UPDATE', status }).catch(() => undefined);
}

async function getActiveContentTab(): Promise<chrome.tabs.Tab> {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!tab?.id) throw new Error('No active tab');
  if (
    tab.url?.startsWith('chrome://') ||
    tab.url?.startsWith('chrome-extension://') ||
    tab.url?.startsWith('edge://')
  ) {
    throw new Error('This tab is a privileged page; content scripts cannot run here.');
  }
  return tab;
}

/**
 * Pull the content-script file list out of the live manifest. crxjs hashes the
 * filenames at build time, so we read them at runtime instead of hardcoding.
 * Both `matches` and `js` filenames are exposed; we select an entry by
 * supplying a predicate over its file list (more specific than matches alone
 * since several entries can share `<all_urls>`).
 */
function getContentScriptFiles(
  predicate: (cs: { matches: string[]; js: string[] }) => boolean,
): string[] {
  const m = chrome.runtime.getManifest();
  const entries = (m.content_scripts ?? []) as chrome.runtime.ManifestV3['content_scripts'];
  for (const cs of entries ?? []) {
    if (!cs.js || !cs.matches) continue;
    if (predicate({ matches: cs.matches, js: cs.js })) return cs.js;
  }
  return [];
}

const NO_RECEIVER_RE = /Receiving end does not exist|Could not establish connection/i;

/**
 * Send a message to a tab's content script. If it fails because the script
 * isn't loaded (tab was opened before the extension was installed/reloaded),
 * inject the content script and poll until the listener registers.
 *
 * crxjs ships a tiny "loader" that asynchronously dynamic-imports the real
 * chunk, so the listener isn't ready the instant executeScript resolves —
 * we have to keep retrying for a couple seconds.
 */
async function sendToContentWithRetry<T = unknown>(
  tabId: number,
  msg: { type: string; [k: string]: unknown },
  scriptFiles: string[],
): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  type Res = { ok: true; data: T } | { ok: false; error: string };
  const trySend = async (): Promise<Res> => {
    const res = (await chrome.tabs.sendMessage(tabId, msg)) as Res | undefined;
    return res ?? { ok: false as const, error: 'no response' };
  };

  // First attempt — fast path, script is already loaded.
  try {
    return await trySend();
  } catch (e) {
    const errMsg = (e as Error).message ?? String(e);
    if (!NO_RECEIVER_RE.test(errMsg)) return { ok: false, error: errMsg };
  }

  // Inject the content script.
  if (scriptFiles.length === 0) {
    return {
      ok: false,
      error:
        'Content script not loaded and no matching files in manifest. Reload the tab and try again.',
    };
  }
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: scriptFiles });
  } catch (injErr) {
    return {
      ok: false,
      error: `Cannot inject content script: ${(injErr as Error).message}. Reload the tab and try again.`,
    };
  }

  // Poll for up to ~4s. The crxjs loader's dynamic import resolves on the
  // microtask queue, but there's no synchronous signal we can wait on.
  const deadline = Date.now() + 4000;
  let lastErr = 'no response';
  await sleep(120); // initial nudge so the first poll has a chance
  while (Date.now() < deadline) {
    try {
      return await trySend();
    } catch (e) {
      lastErr = (e as Error).message ?? String(e);
      if (!NO_RECEIVER_RE.test(lastErr)) return { ok: false, error: lastErr };
    }
    await sleep(180);
  }
  return {
    ok: false,
    error: `Content script unreachable after re-inject (${lastErr}). Reload the tab and try again.`,
  };
}

function pageAnalyzerFiles(): string[] {
  return getContentScriptFiles((cs) => cs.js.some((f) => /page-analyzer/.test(f)));
}

function hintOverlayFiles(): string[] {
  return getContentScriptFiles((cs) => cs.js.some((f) => /hint-overlay/.test(f)));
}

function geminiAutomationFiles(): string[] {
  return getContentScriptFiles((cs) => cs.matches.some((u) => /gemini\.google\.com/.test(u)));
}

/**
 * Ask the page-analyzer to put the page in "screenshot-ready" state (e.g.
 * activate the Karel-world tab) and return the crop rect of the relevant
 * element. Then capture — cropped if we got a rect, full viewport otherwise.
 */
async function captureKarelWorld(tab: chrome.tabs.Tab) {
  if (tab.id === undefined || tab.windowId === undefined) {
    throw new Error('No active tab');
  }
  let rect: CropRect | null = null;
  const prep = await sendToContentWithRetry<CropRect | null>(
    tab.id,
    { type: 'PREPARE_SCREENSHOT' },
    pageAnalyzerFiles(),
  );
  if (prep.ok && prep.data) rect = prep.data;
  if (rect) {
    return captureCroppedTabPng(tab.windowId, rect, 'karel-world');
  }
  return captureVisibleTabPng(tab.windowId);
}

/** Last tab we successfully analyzed — used by WRITE_CODE_TO_KAREL_PAGE so we
 * can route Gemini's answer back to the right page even after the user has
 * switched tabs. Persisted across service-worker restarts via chrome.storage
 * .local because the SW unloads aggressively between events. */
const LAST_KAREL_TAB_KEY = 'karel-copilot.lastKarelTabId';

async function setLastKarelTabId(id: number | null): Promise<void> {
  await chrome.storage.local.set({ [LAST_KAREL_TAB_KEY]: id });
}

async function getLastKarelTabId(): Promise<number | null> {
  const out = await chrome.storage.local.get(LAST_KAREL_TAB_KEY);
  const v = out?.[LAST_KAREL_TAB_KEY];
  return typeof v === 'number' ? v : null;
}

async function extractActiveTab(): Promise<{ extraction: ExtractedPage; tab: chrome.tabs.Tab }> {
  const tab = await getActiveContentTab();
  const res = await sendToContentWithRetry<ExtractedPage>(
    tab.id!,
    { type: 'EXTRACT_PAGE' },
    pageAnalyzerFiles(),
  );
  if (!res.ok) throw new Error(res.error);
  await setLastExtraction(res.data);
  if (tab.id !== undefined) await setLastKarelTabId(tab.id);
  chrome.runtime
    .sendMessage({ type: 'EXTRACTION_UPDATE', extraction: res.data })
    .catch(() => undefined);
  return { extraction: res.data, tab };
}

// --- Assistant tab management (used only by the "Open in a tab" escape hatch)

async function findAssistantTab(): Promise<chrome.tabs.Tab | null> {
  const tabs = await chrome.tabs.query({ url: 'https://gemini.google.com/*' });
  if (tabs.length === 0) return null;
  const match = tabs.find((t) => t.url?.startsWith(GEM_URL));
  return match ?? tabs[0];
}

async function openAssistantTab(): Promise<chrome.tabs.Tab> {
  const existing = await findAssistantTab();
  let tab: chrome.tabs.Tab;
  if (existing?.id) {
    if (!existing.url?.startsWith(GEM_URL)) {
      await chrome.tabs.update(existing.id, { url: GEM_URL, active: true });
    } else {
      await chrome.tabs.update(existing.id, { active: true });
    }
    if (existing.windowId) await chrome.windows.update(existing.windowId, { focused: true });
    tab = await chrome.tabs.get(existing.id);
  } else {
    tab = await chrome.tabs.create({ url: GEM_URL, active: true });
  }
  if (tab.windowId !== undefined) {
    try {
      await chrome.sidePanel.open({ windowId: tab.windowId });
    } catch {
      /* sidePanel may already be open or unavailable on this Chrome */
    }
  }
  return tab;
}

async function waitForGeminiReady(tabId: number): Promise<void> {
  await waitFor(
    async () => {
      const t = await chrome.tabs.get(tabId);
      return t.status === 'complete' ? t : null;
    },
    { timeoutMs: 45000, intervalMs: 300, label: 'gemini tab load' },
  );
  let injected = false;
  await waitFor(
    async () => {
      try {
        const res = (await chrome.tabs.sendMessage(tabId, { type: 'GEMINI_PING' })) as
          | { ok: true; data: { ready: boolean } }
          | undefined;
        return res?.ok && res.data?.ready ? true : null;
      } catch (e) {
        // Tab existed before the extension reloaded — inject once and keep polling.
        if (!injected) {
          injected = true;
          const files = geminiAutomationFiles();
          if (files.length) {
            await chrome.scripting
              .executeScript({ target: { tabId }, files })
              .catch(() => undefined);
          }
        }
        return null;
      }
    },
    { timeoutMs: 30000, intervalMs: 400, label: 'gemini chat ready' },
  );
}

// --- Hint session (training-mode handshake) --------------------------------

interface HintSessionResult {
  hint: HintData | null;
  screenshot: ExtractedScreenshot | null;
  upload:
    | { status: 'uploaded'; sessionId: string; screenshotUrl: string }
    | { status: 'failed'; reason: string }
    | { status: 'skipped' };
}

async function runHintSession(extraction: ExtractedPage): Promise<HintSessionResult> {
  const settings = await getSettings();
  if (!settings.hintMode) {
    return { hint: null, screenshot: null, upload: { status: 'skipped' } };
  }
  const tab = await getActiveContentTab();
  if (tab.id === undefined) throw new Error('No active tab id');

  // Make sure the Karel canvas is visible before showing the overlay.
  await sendToContentWithRetry<CropRect | null>(
    tab.id,
    { type: 'PREPARE_SCREENSHOT' },
    pageAnalyzerFiles(),
  );

  broadcastStatus({
    step: 'awaiting-hint',
    message: 'Waiting for drawn path…',
    progress: 0.18,
  });
  const hres = await sendToContentWithRetry<HintData | null>(
    tab.id,
    { type: 'OPEN_HINT_OVERLAY' },
    hintOverlayFiles(),
  );
  const hint = hres.ok ? hres.data : null;
  if (!hint) {
    return { hint: null, screenshot: null, upload: { status: 'skipped' } };
  }

  // On Confirm the overlay drops its toolbar / scrim / legend but keeps the
  // drawn annotations on screen. Wait a paint frame, capture (so the
  // screenshot includes the path / beepers / walls), then tell the overlay
  // to tear the rest down.
  await sleep(80);
  const shot = await captureKarelWorld(tab);
  await chrome.tabs
    .sendMessage(tab.id, { type: 'CLOSE_HINT_OVERLAY' })
    .catch(() => undefined);

  broadcastStatus({
    step: 'uploading-hint',
    message: 'Uploading training data…',
    progress: 0.28,
  });
  const upload = await uploadHintSession({
    screenshotDataUrl: shot.dataUrl,
    code: extraction.code,
    hint,
    pageUrl: extraction.url,
    platform: extraction.detectedPlatform,
    questionExcerpt: extraction.question.slice(0, 2000),
  });

  let uploadStatus: HintSessionResult['upload'];
  if (upload.ok) {
    log.success('background', 'Hint uploaded to Supabase', { sessionId: upload.sessionId });
    uploadStatus = {
      status: 'uploaded',
      sessionId: upload.sessionId,
      screenshotUrl: upload.screenshotUrl,
    };
  } else {
    const reason =
      upload.reason === 'exception'
        ? upload.error
        : `${upload.reason} (HTTP ${upload.status}) ${upload.body?.slice(0, 200) ?? ''}`.trim();
    log.error('background', 'Supabase upload failed', upload);
    uploadStatus = { status: 'failed', reason };
  }
  return { hint, screenshot: shot, upload: uploadStatus };
}

// --- Full auto-solve workflow ----------------------------------------------

async function autoSolve(
  promptOverride?: string,
  preComputed?: { prompt: string; screenshots: ExtractedScreenshot[] },
): Promise<void> {
  const settings = await getSettings();
  try {
    let prompt = promptOverride ?? preComputed?.prompt ?? '';
    let screenshots: ExtractedScreenshot[] = preComputed?.screenshots ?? [];

    if (!preComputed) {
      broadcastStatus({ step: 'analyzing', message: 'Analyzing page…', progress: 0.1 });
      const { extraction, tab } = await extractActiveTab();
      log.info('background', 'Page extracted', extraction.diagnostics);

      // Hint / training mode: pause and let the user mark up the Karel world
      // *before* we capture the screenshot, so the captured image is clean.
      let hint: HintData | null = null;
      if (settings.hintMode && tab.id !== undefined) {
        broadcastStatus({
          step: 'awaiting-hint',
          message: 'Waiting for drawn path…',
          progress: 0.2,
        });
        // Make sure the Karel canvas is visible before showing the overlay.
        await sendToContentWithRetry<CropRect | null>(
          tab.id,
          { type: 'PREPARE_SCREENSHOT' },
          pageAnalyzerFiles(),
        );
        const hres = await sendToContentWithRetry<HintData | null>(
          tab.id,
          { type: 'OPEN_HINT_OVERLAY' },
          hintOverlayFiles(),
        );
        hint = hres.ok ? hres.data : null;
        if (!hint) {
          log.info('background', 'Hint mode skipped by user');
        } else {
          // Annotations stay on screen after Confirm; give the page a frame
          // to drop the toolbar / scrim so they don't end up in the shot.
          await sleep(80);
        }
      }

      broadcastStatus({ step: 'capturing', message: 'Capturing Karel world…', progress: 0.3 });
      const shot = await captureKarelWorld(tab);
      if (settings.hintMode && hint && tab.id !== undefined) {
        await chrome.tabs
          .sendMessage(tab.id, { type: 'CLOSE_HINT_OVERLAY' })
          .catch(() => undefined);
      }
      screenshots = [...extraction.screenshots, shot];

      if (settings.hintMode && hint) {
        broadcastStatus({
          step: 'uploading-hint',
          message: 'Uploading training data…',
          progress: 0.4,
        });
        const upload = await uploadHintSession({
          screenshotDataUrl: shot.dataUrl,
          code: extraction.code,
          hint,
          pageUrl: extraction.url,
          platform: extraction.detectedPlatform,
          questionExcerpt: extraction.question.slice(0, 2000),
        });
        if (upload.ok) {
          log.success('background', 'Hint uploaded to Supabase', {
            sessionId: upload.sessionId,
          });
        } else {
          log.error('background', 'Supabase upload failed', upload);
        }
      }

      if (!prompt) {
        const { buildPrompt } = await import('@/prompt/prompt-builder');
        prompt = buildPrompt({
          extraction,
          ocr: null,
          hint,
          maxChars: INTERNAL.maxPromptChars,
        });
      }
    }

    broadcastStatus({ step: 'opening-gem', message: 'Opening assistant…', progress: 0.55 });
    const assistantTab = await openAssistantTab();
    if (!assistantTab.id) throw new Error('Could not open assistant tab');

    broadcastStatus({ step: 'waiting-gem', message: 'Waiting for assistant…', progress: 0.65 });
    await waitForGeminiReady(assistantTab.id);

    broadcastStatus({
      step: 'injecting-prompt',
      message: 'Injecting prompt + uploading screenshots…',
      progress: 0.8,
    });

    const res = await sendToContentWithRetry<{ sent: boolean }>(
      assistantTab.id,
      { type: 'GEMINI_RUN', prompt, screenshots, autoSend: settings.autoSend },
      geminiAutomationFiles(),
    );
    if (!res.ok) throw new Error(res.error);

    broadcastStatus({
      step: 'done',
      message: res.data.sent ? 'Sent.' : 'Prompt staged (not sent).',
      progress: 1,
    });
    log.success('background', 'Auto-solve complete', { sent: res.data.sent });
  } catch (e) {
    const err = (e as Error).message;
    log.error('background', 'Auto-solve failed', err);
    broadcastStatus({ step: 'error', message: err, progress: 0, error: err });
    await sleep(100);
  }
}

// --- Message router ---------------------------------------------------------

onMessage((msg, _sender, sendResponse) => {
  switch (msg.type) {
    case 'PING':
      sendResponse({ ok: true, data: 'pong' });
      return false;

    case 'GET_SETTINGS':
      getSettings()
        .then((s) => sendResponse({ ok: true, data: s }))
        .catch((e) => sendResponse({ ok: false, error: (e as Error).message }));
      return true;

    case 'SET_SETTINGS':
      setSettings(msg.settings)
        .then((s) => sendResponse({ ok: true, data: s }))
        .catch((e) => sendResponse({ ok: false, error: (e as Error).message }));
      return true;

    case 'GET_LAST_EXTRACTION':
      getLastExtraction()
        .then((d) => sendResponse({ ok: true, data: d }))
        .catch((e) => sendResponse({ ok: false, error: (e as Error).message }));
      return true;

    case 'ANALYZE_ACTIVE_TAB':
      extractActiveTab()
        .then(({ extraction }) => sendResponse({ ok: true, data: extraction }))
        .catch((e) => sendResponse({ ok: false, error: (e as Error).message }));
      return true;

    case 'CAPTURE_VISIBLE_TAB':
      (async () => {
        const tab = await getActiveContentTab();
        return captureKarelWorld(tab);
      })()
        .then((shot) => sendResponse({ ok: true, data: shot }))
        .catch((e) => sendResponse({ ok: false, error: (e as Error).message }));
      return true;

    case 'OPEN_GEM':
      (async () => {
        return openAssistantTab();
      })()
        .then((tab) => sendResponse({ ok: true, data: { id: tab.id, url: tab.url } }))
        .catch((e) => sendResponse({ ok: false, error: (e as Error).message }));
      return true;

    case 'SEND_TO_GEM':
      autoSolve(undefined, { prompt: msg.prompt, screenshots: msg.screenshots })
        .then(() => sendResponse({ ok: true, data: null }))
        .catch((e) => sendResponse({ ok: false, error: (e as Error).message }));
      return true;

    case 'AUTO_SOLVE':
      autoSolve(msg.prompt)
        .then(() => sendResponse({ ok: true, data: null }))
        .catch((e) => sendResponse({ ok: false, error: (e as Error).message }));
      return true;

    case 'RUN_HINT_SESSION':
      runHintSession(msg.extraction)
        .then((data) => sendResponse({ ok: true, data }))
        .catch((e) => sendResponse({ ok: false, error: (e as Error).message }));
      return true;

    case 'WRITE_CODE_TO_KAREL_PAGE':
      (async () => {
        const tabId = await getLastKarelTabId();
        if (tabId === null) {
          throw new Error('No remembered Karel tab — run Auto Solve first.');
        }
        return sendToContentWithRetry<{ kind: string }>(
          tabId,
          { type: 'WRITE_CODE_TO_EDITOR', code: msg.code },
          pageAnalyzerFiles(),
        );
      })()
        .then((res) => sendResponse(res))
        .catch((e) => sendResponse({ ok: false, error: (e as Error).message }));
      return true;

    default:
      return false;
  }
});

log.info('background', 'Service worker started');
