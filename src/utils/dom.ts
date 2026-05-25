/** Collapse whitespace and trim. */
export function squashWs(s: string): string {
  return s.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').replace(/[ \t]{2,}/g, ' ').trim();
}

/** Strip HTML to plain text (safe — uses DOMParser, no script execution). */
export function htmlToText(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('script,style,noscript').forEach((n) => n.remove());
  return squashWs(doc.body?.innerText ?? '');
}

/** Visible-only text contained within an element. */
export function visibleText(el: Element | null): string {
  if (!el) return '';
  const html = (el as HTMLElement).innerText ?? el.textContent ?? '';
  return squashWs(html);
}

export function isVisible(el: Element): boolean {
  const rect = (el as HTMLElement).getBoundingClientRect?.();
  if (!rect) return false;
  if (rect.width === 0 || rect.height === 0) return false;
  const style = getComputedStyle(el as HTMLElement);
  return style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0';
}

/** Naive but useful: characters of visible text in an element. */
export function visibleLength(el: Element): number {
  return visibleText(el).length;
}

/** Convert a Blob to a base64 data URL. */
export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(fr.result as string);
    fr.onerror = () => reject(fr.error ?? new Error('FileReader failed'));
    fr.readAsDataURL(blob);
  });
}

/** Convert a data URL into a File for drag/drop or input simulation. */
export function dataUrlToFile(dataUrl: string, filename: string): File {
  const [meta, b64] = dataUrl.split(',');
  const mime = /data:([^;]+);/.exec(meta)?.[1] ?? 'application/octet-stream';
  const bytes = atob(b64);
  const len = bytes.length;
  const buf = new Uint8Array(len);
  for (let i = 0; i < len; i++) buf[i] = bytes.charCodeAt(i);
  return new File([buf], filename, { type: mime });
}
