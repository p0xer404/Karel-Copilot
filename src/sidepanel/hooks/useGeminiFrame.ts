import { useCallback, useRef, useState } from 'react';

type FrameReply<T> = { ok: true; data: T } | { ok: false; error: string };

/**
 * Wraps the Gemini iframe living inside the side panel. Exposes a typed
 * postMessage RPC plus a readiness wait that polls until the iframe's content
 * script answers GEMINI_PING with `ready: true` (i.e. the chat input is
 * mounted).
 */
export function useGeminiFrame() {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [loadedOnce, setLoadedOnce] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);

  const sendToFrame = useCallback(
    async <T = unknown>(
      type: 'GEMINI_PING' | 'GEMINI_RUN',
      payload: unknown,
      timeoutMs = 180_000,
    ): Promise<FrameReply<T>> => {
      const win = iframeRef.current?.contentWindow;
      if (!win) return { ok: false, error: 'iframe is not mounted' };
      const requestId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;

      return new Promise((resolve) => {
        const listener = (e: MessageEvent) => {
          // Origin check — must come from inside the Gemini iframe.
          if (!/^https:\/\/(?:[a-z]+\.)?gemini\.google\.com$/.test(e.origin)) return;
          const m = e.data as {
            kind?: string;
            requestId?: string;
            ok?: boolean;
            data?: T;
            error?: string;
          };
          if (m?.kind !== 'karel-copilot-reply' || m.requestId !== requestId) return;
          window.removeEventListener('message', listener);
          clearTimeout(timer);
          resolve(
            m.ok
              ? { ok: true, data: m.data as T }
              : { ok: false, error: m.error ?? 'no error message' },
          );
        };
        window.addEventListener('message', listener);
        const timer = window.setTimeout(() => {
          window.removeEventListener('message', listener);
          resolve({ ok: false, error: `Iframe response timeout for ${type}` });
        }, timeoutMs);

        try {
          win.postMessage(
            { kind: 'karel-copilot', type, requestId, payload },
            'https://gemini.google.com',
          );
        } catch (e) {
          clearTimeout(timer);
          window.removeEventListener('message', listener);
          resolve({ ok: false, error: (e as Error).message });
        }
      });
    },
    [],
  );

  const waitReady = useCallback(
    async (timeoutMs = 60_000): Promise<void> => {
      const deadline = Date.now() + timeoutMs;
      let last = 'never answered';
      while (Date.now() < deadline) {
        const r = await sendToFrame<{ ready: boolean }>('GEMINI_PING', null, 3_000);
        if (r.ok && r.data?.ready) {
          setLastError(null);
          return;
        }
        last = r.ok ? 'input not mounted yet' : r.error;
        await new Promise((res) => setTimeout(res, 450));
      }
      const msg = `Gemini iframe not ready after ${timeoutMs}ms (${last})`;
      setLastError(msg);
      throw new Error(msg);
    },
    [sendToFrame],
  );

  const reload = useCallback(() => {
    const el = iframeRef.current;
    if (!el) return;
    // Force a fresh load by reassigning src.
    const cur = el.src;
    el.src = 'about:blank';
    requestAnimationFrame(() => {
      if (cur) el.src = cur;
    });
  }, []);

  return {
    iframeRef,
    sendToFrame,
    waitReady,
    reload,
    loadedOnce,
    setLoadedOnce,
    lastError,
  };
}
