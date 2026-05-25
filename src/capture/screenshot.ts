import type { ExtractedScreenshot } from '@/types';

/**
 * Capture the full visible viewport of the given tab's window as PNG.
 */
export async function captureVisibleTabPng(
  windowId: number,
): Promise<ExtractedScreenshot> {
  const dataUrl = await chrome.tabs.captureVisibleTab(windowId, { format: 'png' });
  const dims = await getImageDimensions(dataUrl).catch(() => ({ width: 0, height: 0 }));
  return {
    dataUrl,
    source: 'visible-tab',
    width: dims.width,
    height: dims.height,
    capturedAt: Date.now(),
    label: 'visible-tab',
  };
}

export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
  /** devicePixelRatio at the time the rect was measured. */
  dpr: number;
}

/**
 * Capture the visible viewport and crop to the given CSS-pixel rect (the rect
 * comes from the content script, so we multiply by its dpr).
 */
export async function captureCroppedTabPng(
  windowId: number,
  rect: CropRect,
  label = 'cropped',
): Promise<ExtractedScreenshot> {
  const fullDataUrl = await chrome.tabs.captureVisibleTab(windowId, { format: 'png' });
  const blob = await (await fetch(fullDataUrl)).blob();
  const bmp = await createImageBitmap(blob);

  const dpr = rect.dpr || 1;
  // Pad slightly so a 1-px rounding error doesn't shave the canvas border off.
  const pad = 2;
  const sx = clamp(Math.floor(rect.x * dpr) - pad, 0, bmp.width - 1);
  const sy = clamp(Math.floor(rect.y * dpr) - pad, 0, bmp.height - 1);
  const sw = clamp(Math.ceil(rect.width * dpr) + pad * 2, 1, bmp.width - sx);
  const sh = clamp(Math.ceil(rect.height * dpr) + pad * 2, 1, bmp.height - sy);

  const off = new OffscreenCanvas(sw, sh);
  const ctx = off.getContext('2d');
  if (!ctx) {
    bmp.close();
    throw new Error('OffscreenCanvas 2D context unavailable');
  }
  ctx.drawImage(bmp, sx, sy, sw, sh, 0, 0, sw, sh);
  bmp.close();
  const outBlob = await off.convertToBlob({ type: 'image/png' });
  const dataUrl = await blobToDataUrl(outBlob);

  return {
    dataUrl,
    source: 'cropped',
    width: sw,
    height: sh,
    capturedAt: Date.now(),
    label,
  };
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

async function getImageDimensions(
  dataUrl: string,
): Promise<{ width: number; height: number }> {
  const blob = await (await fetch(dataUrl)).blob();
  const bmp = await createImageBitmap(blob);
  const dims = { width: bmp.width, height: bmp.height };
  bmp.close();
  return dims;
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  // Service workers no longer ship FileReader in some Chrome builds — use the
  // ArrayBuffer path which is always available.
  const buf = await blob.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let binary = '';
  // Chunked to avoid hitting the argument-count limit on very large blobs.
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(
      null,
      bytes.subarray(i, i + chunk) as unknown as number[],
    );
  }
  return `data:${blob.type || 'image/png'};base64,${btoa(binary)}`;
}
