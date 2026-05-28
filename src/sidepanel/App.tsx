import { useCallback, useEffect, useState } from 'react';
import { GEM_URL } from '@/config';
import { sendMessage } from '@/messaging/messages';
import { buildPrompt } from '@/prompt/prompt-builder';
import { ocrScreenshots } from '@/ocr/ocr-service';
import {
  INTERNAL,
  type ExtractedPage,
  type ExtractedScreenshot,
  type HintData,
  type OcrResult,
} from '@/types';
import { DotMark } from './components/DotMark';
import { ExtractionSummary } from './components/ExtractionSummary';
import { GeminiFrame } from './components/GeminiFrame';
import { GlyphStrip } from './components/GlyphStrip';
import { LogsPanel } from './components/LogsPanel';
import { PromptPreview } from './components/PromptPreview';
import { ScreenshotPreview } from './components/ScreenshotPreview';
import { Settings } from './components/Settings';
import { StatusBar } from './components/StatusBar';
import { useExtensionState } from './hooks/useExtensionState';
import { useGeminiFrame } from './hooks/useGeminiFrame';
import { useLogs } from './hooks/useLogs';
import { useStrings } from './hooks/useStrings';
import { useTheme } from './hooks/useTheme';

export default function App() {
  const {
    settings,
    updateSettings,
    extraction,
    setExtraction,
    screenshots,
    setScreenshots,
    status,
    setStatus,
  } = useExtensionState();
  const { logs, log, clear } = useLogs();
  const t = useStrings(settings.locale);
  useTheme(settings.theme);
  const { iframeRef, sendToFrame, waitReady, reload, lastError, setLoadedOnce } =
    useGeminiFrame();
  const [showSettings, setShowSettings] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [previewPrompt, setPreviewPrompt] = useState<string>('');
  const [ocr] = useState<OcrResult | null>(null);

  const busy = status.step !== 'idle' && status.step !== 'done' && status.step !== 'error';
  const isError = status.step === 'error';

  const displayStatus =
    status.step === 'idle' && status.message === 'Ready.'
      ? { ...status, message: t.ready }
      : status;

  const buildFullPrompt = useCallback(
    async (
      ext: ExtractedPage,
      _shots: ExtractedScreenshot[],
      hint?: HintData | null,
    ): Promise<string> => {
      // OCR is intentionally off — Tesseract's CDN load is blocked by MV3 CSP
      // and OCR adds little on top of structured page text. Kept import path
      // so prompt-builder type stays the same.
      void ocrScreenshots;
      return buildPrompt({
        extraction: ext,
        ocr: null,
        hint: hint ?? null,
        maxChars: INTERNAL.maxPromptChars,
      });
    },
    [],
  );

  const runInFrame = useCallback(
    async (prompt: string, shots: ExtractedScreenshot[]) => {
      setStatus({ step: 'waiting-gem', message: t.waitingGem, progress: 0.7 });
      try {
        await waitReady(60_000);
      } catch (e) {
        const m = (e as Error).message;
        setStatus({ step: 'error', message: m, progress: 0, error: m });
        log('error', m);
        return;
      }

      setStatus({ step: 'injecting-prompt', message: t.injecting, progress: 0.85 });
      const res = await sendToFrame<{ sent: boolean }>('GEMINI_RUN', {
        prompt,
        screenshots: shots,
        autoSend: settings.autoSend,
      });
      if (res.ok) {
        setStatus({
          step: 'done',
          message: res.data.sent ? t.sent : t.staged,
          progress: 1,
        });
        log('success', t.autoSolveComplete);
        // The prompt + screenshots are now in Gemini. Clear our staging area
        // so the next exercise doesn't get the previous screenshot attached.
        if (res.data.sent) {
          setExtraction(null);
          setScreenshots([]);
          setPreviewPrompt('');
        }
      } else {
        setStatus({ step: 'error', message: res.error, progress: 0, error: res.error });
        log('error', `Send failed: ${res.error}`);
      }
    },
    [
      log,
      sendToFrame,
      setExtraction,
      setScreenshots,
      setStatus,
      settings.autoSend,
      waitReady,
      t.autoSolveComplete,
      t.injecting,
      t.sent,
      t.staged,
      t.waitingGem,
    ],
  );

  const onAutoSolve = useCallback(async () => {
    log('info', t.autoSolveStarted);
    // Always start from a clean slate. Any leftover screenshots or extraction
    // from a previous click belong to a different exercise and would get
    // re-attached otherwise.
    setExtraction(null);
    setScreenshots([]);
    setPreviewPrompt('');
    setStatus({ step: 'analyzing', message: t.analyzing, progress: 0.05 });

    const extRes = await sendMessage<ExtractedPage>({ type: 'ANALYZE_ACTIVE_TAB' });
    if (!extRes?.ok) {
      setStatus({
        step: 'error',
        message: extRes?.error ?? 'Analyze failed',
        progress: 0,
        error: extRes?.error,
      });
      return;
    }
    setExtraction(extRes.data);
    let shots: ExtractedScreenshot[] = [...extRes.data.screenshots];

    // Training mode: pause for the user to draw the path / mark beepers /
    // mark walls on the live Karel world, then ship that to Supabase. The
    // captured screenshot from this step is reused as the auto-solve shot,
    // and the annotations are also injected into the prompt so Gemini knows
    // what the colored marks mean.
    let hintForPrompt: HintData | null = null;
    if (settings.hintMode) {
      setStatus({ step: 'awaiting-hint', message: t.awaitingHint, progress: 0.15 });
      type HintResult = {
        hint: HintData | null;
        screenshot: ExtractedScreenshot | null;
        upload:
          | { status: 'uploaded'; sessionId: string; screenshotUrl: string }
          | { status: 'failed'; reason: string }
          | { status: 'skipped' };
      };
      const hintRes = await sendMessage<HintResult>({
        type: 'RUN_HINT_SESSION',
        extraction: extRes.data,
      });
      if (hintRes?.ok && hintRes.data.screenshot) {
        shots = mergeShots(shots, [hintRes.data.screenshot]);
        setScreenshots(shots);
      }
      if (hintRes?.ok) {
        hintForPrompt = hintRes.data.hint;
        const u = hintRes.data.upload;
        if (u.status === 'uploaded') log('success', t.hintUploaded);
        else if (u.status === 'failed') log('error', `Supabase: ${u.reason}`);
        else if (u.status === 'skipped' && !hintRes.data.hint)
          log('info', t.hintSkipped);
      } else if (hintRes && !hintRes.ok) {
        log('error', `Hint session failed: ${hintRes.error}`);
      }
    }

    if (shots.length === 0 || !settings.hintMode) {
      setStatus({ step: 'capturing', message: t.capturing, progress: 0.3 });
      const capRes = await sendMessage<ExtractedScreenshot>({ type: 'CAPTURE_VISIBLE_TAB' });
      if (capRes?.ok) shots = mergeShots(shots, [capRes.data]);
      setScreenshots(shots);
    }

    const prompt = await buildFullPrompt(extRes.data, shots, hintForPrompt);
    setPreviewPrompt(prompt);

    await runInFrame(prompt, shots);
  }, [
    buildFullPrompt,
    log,
    runInFrame,
    setExtraction,
    setScreenshots,
    setStatus,
    settings.hintMode,
    t.analyzing,
    t.autoSolveStarted,
    t.awaitingHint,
    t.capturing,
    t.hintSkipped,
    t.hintUploaded,
  ]);

  const onOpenGemInTab = useCallback(() => {
    void sendMessage({ type: 'OPEN_GEM' });
  }, []);

  // Listen for "Gemini response finished + code extracted" events from the
  // automation content script. When auto-apply is on, route the code to the
  // Karel tab so it lands in the page's editor automatically.
  useEffect(() => {
    const apply = async (code: string) => {
      if (!settings.autoApply) return;
      log('info', `Applying ${code.length} chars to Karel editor…`);
      const res = await sendMessage<{ kind: string }>({
        type: 'WRITE_CODE_TO_KAREL_PAGE',
        code,
      });
      if (res?.ok) {
        log('success', `Code pasted into editor (${(res.data as { kind?: string } | undefined)?.kind ?? 'editor'}).`);
      } else {
        log('error', `Auto-apply failed: ${res?.error ?? 'no response'}`);
      }
    };
    const onPostMessage = (e: MessageEvent) => {
      const m = e.data as { kind?: string; type?: string; code?: string };
      if (m?.kind === 'karel-copilot-event' && m.type === 'GEMINI_RESPONSE_READY' && m.code) {
        void apply(m.code);
      }
    };
    const onRuntimeMessage = (msg: unknown) => {
      const m = msg as { type?: string; code?: string };
      if (m?.type === 'GEMINI_RESPONSE_READY' && m.code) {
        void apply(m.code);
      }
    };
    window.addEventListener('message', onPostMessage);
    chrome.runtime.onMessage.addListener(onRuntimeMessage);
    return () => {
      window.removeEventListener('message', onPostMessage);
      chrome.runtime.onMessage.removeListener(onRuntimeMessage);
    };
  }, [log, settings.autoApply]);

  const glyphState: 'idle' | 'running' | 'done' | 'error' = isError
    ? 'error'
    : busy
    ? 'running'
    : status.step === 'done'
    ? 'done'
    : 'idle';

  return (
    <div className="relative corner-marks h-full flex flex-col text-ink-900 dark:text-ink-50">
      <span className="cm-tl" />
      <span className="cm-tr" />
      <span className="cm-bl" />
      <span className="cm-br" />

      {/* Tick rails on the outer edges — measurement marks like an engineering
          drawing. Pure decoration, but they sell the hardware metaphor. */}
      <div
        aria-hidden
        className="tick-rail pointer-events-none absolute left-[3px] top-12 bottom-12 w-[2px] text-ink-900 dark:text-ink-100"
      />
      <div
        aria-hidden
        className="tick-rail pointer-events-none absolute right-[3px] top-12 bottom-12 w-[2px] text-ink-900 dark:text-ink-100"
      />

      <header className="relative px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="relative">
            <DotMark size={34} />
          </div>
          <div className="leading-tight">
            <div className="flex items-center gap-2">
              <span className="font-dot uppercase tracking-dot text-[12px] font-medium text-ink-900 dark:text-ink-50">
                Karel
              </span>
              <span className="stamp">/ Copilot</span>
            </div>
            <div className="label-dot mt-0.5">{t.appSubtitle}</div>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={() => setShowDetails((v) => !v)}
            className={`btn-ghost px-2.5 py-1 font-dot uppercase tracking-dot text-[10px] ${
              showDetails ? 'text-signal-500 dark:text-signal-400' : ''
            }`}
            title={t.details}
          >
            {t.details}
          </button>
          <button
            onClick={() => setShowSettings(true)}
            className="btn-ghost h-8 w-8 p-0 text-base"
            title={t.settings}
            aria-label={t.settings}
          >
            ⚙
          </button>
        </div>
        <div className="absolute inset-x-4 bottom-0 hairline" />
      </header>

      <main className="flex-1 min-h-0 px-3 pt-3 pb-2 flex flex-col gap-3">
        <button
          onClick={onAutoSolve}
          disabled={busy}
          className={`btn-primary relative w-full h-14 px-4 overflow-hidden
                      ${busy ? 'scan-bar' : ''}`}
        >
          {/* Local dot field across the button face. */}
          <span
            aria-hidden
            className="absolute inset-0 dot-field text-white dark:text-ink-900"
          />
          {/* Inner corner marks on the button itself — hardware feel. */}
          <span
            aria-hidden
            className="pointer-events-none absolute top-1.5 left-1.5 h-1.5 w-1.5 border-t border-l border-current opacity-30"
          />
          <span
            aria-hidden
            className="pointer-events-none absolute top-1.5 right-1.5 h-1.5 w-1.5 border-t border-r border-current opacity-30"
          />
          <span
            aria-hidden
            className="pointer-events-none absolute bottom-1.5 left-1.5 h-1.5 w-1.5 border-b border-l border-current opacity-30"
          />
          <span
            aria-hidden
            className="pointer-events-none absolute bottom-1.5 right-1.5 h-1.5 w-1.5 border-b border-r border-current opacity-30"
          />
          <span className="relative flex items-center justify-center gap-3">
            <span
              aria-hidden
              className={`inline-block h-1.5 w-1.5 rounded-full bg-signal-500 shadow-[0_0_10px_rgba(255,59,48,0.9)] ${
                busy ? 'animate-pulse-dot' : ''
              }`}
            />
            <span className="font-dot uppercase tracking-dot text-[11px]">
              {t.autoSolve}
            </span>
            <span className="font-dot uppercase tracking-dot text-[9px] opacity-60">
              ▸ run
            </span>
          </span>
        </button>

        {/* Glyph strip — Nothing's light strip reference. Shown whenever
            something has happened, including idle-after-done. */}
        <div className="px-1 flex items-center justify-between gap-3">
          <GlyphStrip cells={14} progress={status.progress} state={glyphState} />
          <span className="stamp shrink-0">
            {glyphState === 'running'
              ? 'PROC'
              : glyphState === 'error'
              ? 'FAIL'
              : glyphState === 'done'
              ? 'OK'
              : 'STBY'}
            <span className="ml-1 text-ink-300 dark:text-ink-600">
              · {String(Math.round(status.progress * 100)).padStart(3, '0')}
            </span>
          </span>
        </div>

        {(busy || isError) && <StatusBar status={displayStatus} />}

        {showDetails && (
          <div className="space-y-2 animate-fade-in max-h-[40vh] overflow-y-auto pr-1">
            <ExtractionSummary extraction={extraction} t={t} />
            <ScreenshotPreview
              screenshots={screenshots}
              t={t}
              onRemove={(i) => setScreenshots((prev) => prev.filter((_, j) => j !== i))}
            />
            {ocr && ocr.text && (
              <div className="glass p-3 text-[11px] text-ink-700 dark:text-ink-200">
                <div className="label-dot mb-1.5">
                  OCR · {ocr.durationMs}ms
                </div>
                <pre className="font-mono whitespace-pre-wrap break-words max-h-32 overflow-y-auto">
                  {ocr.text.slice(0, 1200)}
                  {ocr.text.length > 1200 ? '…' : ''}
                </pre>
              </div>
            )}
            <PromptPreview prompt={previewPrompt} t={t} />
            <LogsPanel logs={logs} onClear={clear} t={t} />
          </div>
        )}

        <GeminiFrame
          ref={iframeRef}
          src={GEM_URL}
          t={t}
          onLoad={() => setLoadedOnce(true)}
          onReload={reload}
          onOpenInTab={onOpenGemInTab}
          lastError={lastError}
        />

        {/* Hardware stamp — version, build ID, status. The "engraved on the
            case" detail that ties everything together. */}
        <div className="px-1 flex items-center justify-between text-ink-400 dark:text-ink-500">
          <span className="stamp">v1.1.0 · A//01</span>
          <span className="stamp flex items-center gap-1.5">
            <span
              className={`inline-block h-1 w-1 rounded-full ${
                isError ? 'bg-signal-500' : 'bg-current'
              }`}
            />
            KAREL · BUILD-{glyphState.slice(0, 4).toUpperCase()}
          </span>
        </div>
      </main>

      {showSettings && (
        <Settings
          settings={settings}
          t={t}
          onChange={updateSettings}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
}

function mergeShots(
  a: ExtractedScreenshot[],
  b: ExtractedScreenshot[],
): ExtractedScreenshot[] {
  const seen = new Set(a.map((s) => s.dataUrl.slice(0, 256)));
  const out = [...a];
  for (const s of b) {
    const key = s.dataUrl.slice(0, 256);
    if (!seen.has(key)) {
      out.push(s);
      seen.add(key);
    }
  }
  return out.slice(-6);
}
