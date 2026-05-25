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
} from '@/types';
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
 * matchPredicate selects which content_script entry we want (page-analyzer vs.
 * gemini-automation).
 */
function getContentScriptFiles(matchPredicate: (matches: string[]) => boolean): string[] {
  const m = chrome.runtime.getManifest();
  const entries = (m.content_scripts ?? []) as chrome.runtime.ManifestV3['content_scripts'];
  for (const cs of entries ?? []) {
    if (!cs.js || !cs.matches) continue;
    if (matchPredicate(cs.matches)) return cs.js;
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
  // All entries that match every URL — i.e. the page-analyzer, not the Gemini-only one.
  return getContentScriptFiles((m) => m.includes('<all_urls>'));
}

function geminiAutomationFiles(): string[] {
  return getContentScriptFiles((m) => m.some((u) => /gemini\.google\.com/.test(u)));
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

async function extractActiveTab(): Promise<{ extraction: ExtractedPage; tab: chrome.tabs.Tab }> {
  const tab = await getActiveContentTab();
  const res = await sendToContentWithRetry<ExtractedPage>(
    tab.id!,
    { type: 'EXTRACT_PAGE' },
    pageAnalyzerFiles(),
  );
  if (!res.ok) throw new Error(res.error);
  await setLastExtraction(res.data);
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

      broadcastStatus({ step: 'capturing', message: 'Capturing Karel world…', progress: 0.3 });
      const shot = await captureKarelWorld(tab);
      screenshots = [...extraction.screenshots, shot];

      if (!prompt) {
        const { buildPrompt } = await import('@/prompt/prompt-builder');
        prompt = buildPrompt({
          extraction,
          ocr: null,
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

    default:
      return false;
  }
});

log.info('background', 'Service worker started');
