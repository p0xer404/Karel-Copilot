import { useCallback, useState } from 'react';
import { GEM_URL } from '@/config';
import { sendMessage } from '@/messaging/messages';
import { buildPrompt } from '@/prompt/prompt-builder';
import { ocrScreenshots } from '@/ocr/ocr-service';
import { INTERNAL, type ExtractedPage, type ExtractedScreenshot, type OcrResult } from '@/types';
import { ExtractionSummary } from './components/ExtractionSummary';
import { GeminiFrame } from './components/GeminiFrame';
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
    async (ext: ExtractedPage, _shots: ExtractedScreenshot[]): Promise<string> => {
      // OCR is intentionally off — Tesseract's CDN load is blocked by MV3 CSP
      // and OCR adds little on top of structured page text. Kept import path
      // so prompt-builder type stays the same.
      void ocrScreenshots;
      return buildPrompt({
        extraction: ext,
        ocr: null,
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

    setStatus({ step: 'capturing', message: t.capturing, progress: 0.2 });
    const capRes = await sendMessage<ExtractedScreenshot>({ type: 'CAPTURE_VISIBLE_TAB' });
    if (capRes?.ok) shots = mergeShots(shots, [capRes.data]);
    setScreenshots(shots);

    const prompt = await buildFullPrompt(extRes.data, shots);
    setPreviewPrompt(prompt);

    await runInFrame(prompt, shots);
  }, [
    buildFullPrompt,
    log,
    runInFrame,
    setExtraction,
    setScreenshots,
    setStatus,
    t.analyzing,
    t.autoSolveStarted,
    t.capturing,
  ]);

  const onOpenGemInTab = useCallback(() => {
    void sendMessage({ type: 'OPEN_GEM' });
  }, []);

  return (
    <div className="h-full flex flex-col bg-gray-50 dark:bg-ink-950">
      <header className="px-3 py-2.5 border-b border-gray-200 dark:border-ink-800/80 bg-white/70 dark:bg-ink-900/40 backdrop-blur flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="relative h-7 w-7 rounded-lg bg-gradient-to-br from-accent-400 to-accent-600 flex items-center justify-center text-white text-[13px] font-bold shadow-lg shadow-accent-500/30">
            K
          </div>
          <div className="leading-tight">
            <div className="text-sm font-semibold tracking-tight">Karel Copilot</div>
            <div className="text-[10px] text-gray-500 dark:text-ink-400">{t.appSubtitle}</div>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={() => setShowDetails((v) => !v)}
            className={`btn-ghost px-2 py-1 text-[11px] ${
              showDetails ? 'text-accent-600 dark:text-accent-400' : ''
            }`}
            title={t.details}
          >
            {t.details}
          </button>
          <button
            onClick={() => setShowSettings(true)}
            className="btn-ghost px-2 py-1 text-sm"
            title={t.settings}
            aria-label={t.settings}
          >
            ⚙
          </button>
        </div>
      </header>

      <main className="flex-1 min-h-0 px-3 pt-3 pb-3 flex flex-col gap-3">
        <button
          onClick={onAutoSolve}
          disabled={busy}
          className="relative w-full h-12 rounded-xl font-medium text-white
                     bg-gradient-to-br from-accent-500 to-accent-600
                     hover:from-accent-400 hover:to-accent-500
                     shadow-lg shadow-accent-500/25
                     transition-all duration-200
                     disabled:opacity-60 disabled:cursor-not-allowed
                     focus:outline-none focus:ring-2 focus:ring-accent-400/50"
        >
          <span className="flex items-center justify-center gap-2">
            <span className="text-base">✨</span>
            <span>{t.autoSolve}</span>
          </span>
        </button>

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
              <div className="card p-3 text-[11px] text-gray-700 dark:text-ink-200">
                <div className="text-xs uppercase tracking-wider text-gray-500 dark:text-ink-300 mb-1">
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
