import type {
  AutomationStatus,
  ExtensionSettings,
  ExtractedPage,
  ExtractedScreenshot,
  HintData,
  LogEntry,
} from '@/types';

/** Discriminated union of every cross-context message in the extension. */
export type Message =
  // Side panel -> background
  | { type: 'PING' }
  | { type: 'ANALYZE_ACTIVE_TAB' }
  | { type: 'CAPTURE_VISIBLE_TAB' }
  | { type: 'AUTO_SOLVE'; prompt?: string }
  | { type: 'RUN_HINT_SESSION'; extraction: ExtractedPage }
  | { type: 'SEND_TO_GEM'; prompt: string; screenshots: ExtractedScreenshot[] }
  | { type: 'OPEN_GEM' }
  | { type: 'GET_SETTINGS' }
  | { type: 'SET_SETTINGS'; settings: Partial<ExtensionSettings> }
  | { type: 'GET_LAST_EXTRACTION' }
  // Background -> page-analyzer content script
  | { type: 'EXTRACT_PAGE' }
  | { type: 'PREPARE_SCREENSHOT' }
  // Background -> hint-overlay content script
  | { type: 'OPEN_HINT_OVERLAY' }
  | { type: 'CLOSE_HINT_OVERLAY' }
  // Hint overlay -> background (when user confirms)
  | { type: 'HINT_RESULT'; hint: HintData | null }
  // Background -> Gemini automation content script
  | {
      type: 'GEMINI_RUN';
      prompt: string;
      screenshots: ExtractedScreenshot[];
      autoSend: boolean;
    }
  | { type: 'GEMINI_PING' }
  // Broadcasts (background -> sidepanel)
  | { type: 'STATUS_UPDATE'; status: AutomationStatus }
  | { type: 'LOG'; entry: LogEntry }
  | { type: 'EXTRACTION_UPDATE'; extraction: ExtractedPage }
  // Gemini automation -> sidepanel / background, fired once the assistant's
  // response has finished streaming and a code block has been extracted.
  | { type: 'GEMINI_RESPONSE_READY'; code: string }
  // Sidepanel -> background -> Karel-tab page-analyzer: paste this code into
  // the page's code editor.
  | { type: 'WRITE_CODE_TO_KAREL_PAGE'; code: string }
  | { type: 'WRITE_CODE_TO_EDITOR'; code: string };

export type MessageResponse<T = unknown> =
  | { ok: true; data: T }
  | { ok: false; error: string };

/** Type-safe sendMessage helper. Returns null if no listener responded. */
export async function sendMessage<T = unknown>(
  msg: Message,
): Promise<MessageResponse<T> | null> {
  try {
    const res = await chrome.runtime.sendMessage(msg);
    return (res ?? null) as MessageResponse<T> | null;
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** Send a message to a specific tab (used to reach content scripts). */
export async function sendTabMessage<T = unknown>(
  tabId: number,
  msg: Message,
): Promise<MessageResponse<T> | null> {
  try {
    const res = await chrome.tabs.sendMessage(tabId, msg);
    return (res ?? null) as MessageResponse<T> | null;
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** Listen for messages with full type safety. */
export function onMessage(
  handler: (
    msg: Message,
    sender: chrome.runtime.MessageSender,
    sendResponse: (res: MessageResponse<unknown>) => void,
  ) => boolean | void | Promise<void>,
): void {
  chrome.runtime.onMessage.addListener((rawMsg, sender, sendResponse) => {
    const msg = rawMsg as Message;
    const maybePromise = handler(msg, sender, sendResponse);
    // If handler returns a promise, keep the channel open and resolve it.
    if (maybePromise && typeof (maybePromise as Promise<void>).then === 'function') {
      (maybePromise as Promise<void>)
        .then(() => undefined)
        .catch((err: Error) => {
          try {
            sendResponse({ ok: false, error: err.message });
          } catch {
            /* channel already closed */
          }
        });
      return true;
    }
    return maybePromise === true;
  });
}
