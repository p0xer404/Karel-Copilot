import type { ExtractedScreenshot, OcrResult } from '@/types';

/**
 * Lightweight wrapper around tesseract.js. Loaded on demand because the WASM
 * worker is ~10MB and we don't want to ship it in the background bundle.
 *
 * Runs inside the side panel context (has DOM + Web Workers).
 */
let workerPromise: Promise<import('tesseract.js').Worker> | null = null;

async function getWorker(lang: string) {
  if (workerPromise) return workerPromise;
  workerPromise = (async () => {
    const { createWorker } = await import('tesseract.js');
    return createWorker(lang);
  })();
  return workerPromise;
}

export async function ocrScreenshots(
  shots: ExtractedScreenshot[],
  lang = 'eng',
): Promise<OcrResult> {
  if (shots.length === 0) {
    return { text: '', confidence: 0, durationMs: 0 };
  }
  const t0 = performance.now();
  const worker = await getWorker(lang);

  const chunks: string[] = [];
  let confSum = 0;
  let confCount = 0;
  for (const s of shots) {
    try {
      const { data } = await worker.recognize(s.dataUrl);
      if (data?.text?.trim()) {
        chunks.push(`[${s.label ?? s.source}]\n${data.text.trim()}`);
      }
      if (typeof data?.confidence === 'number') {
        confSum += data.confidence;
        confCount++;
      }
    } catch (e) {
      console.warn('[ocr] recognize failed', e);
    }
  }

  return {
    text: chunks.join('\n\n').trim(),
    confidence: confCount ? confSum / confCount : 0,
    durationMs: Math.round(performance.now() - t0),
  };
}

export async function terminateOcr(): Promise<void> {
  if (!workerPromise) return;
  try {
    const w = await workerPromise;
    await w.terminate();
  } finally {
    workerPromise = null;
  }
}
