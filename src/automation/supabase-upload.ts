/**
 * Supabase upload — ships the screenshot + annotated hint + final code to the
 * project defined in src/config.ts (creds are baked into the build) so the
 * data can be used for AI training.
 *
 * Two writes per session:
 *   1) PUT the PNG into `<bucket>/<sessionId>.png` via the Storage REST API.
 *   2) INSERT a row into `<table>` via PostgREST with the metadata.
 *
 * Auth is the project's anon key — the table + bucket must have RLS policies
 * that permit anonymous inserts / uploads (see README for the SQL).
 */
import { SUPABASE } from '@/config';
import type { HintData } from '@/types';

export interface UploadPayload {
  screenshotDataUrl: string;
  code: string;
  hint: HintData;
  pageUrl: string;
  platform: string;
  questionExcerpt: string;
}

export interface UploadResult {
  ok: true;
  sessionId: string;
  screenshotUrl: string;
  rowId?: string | number;
}

export type UploadError =
  | { ok: false; reason: 'storage-failed'; status: number; body: string }
  | { ok: false; reason: 'insert-failed'; status: number; body: string }
  | { ok: false; reason: 'exception'; error: string };

function dataUrlToBlob(dataUrl: string): { blob: Blob; mime: string } {
  const m = /^data:([^;]+);base64,(.+)$/.exec(dataUrl);
  if (!m) throw new Error('Not a base64 data URL');
  const mime = m[1];
  const bin = atob(m[2]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { blob: new Blob([bytes], { type: mime }), mime };
}

function newSessionId(): string {
  const ts = new Date().toISOString().replace(/[:.]/g, '-');
  const rand = Math.random().toString(36).slice(2, 8);
  return `${ts}-${rand}`;
}

export async function uploadHintSession(
  payload: UploadPayload,
): Promise<UploadResult | UploadError> {
  const base = SUPABASE.url.replace(/\/$/, '');
  const bucket = SUPABASE.bucket;
  const table = SUPABASE.table;
  const anonKey = SUPABASE.anonKey;
  const sessionId = newSessionId();
  const objectPath = `${sessionId}.png`;

  try {
    const { blob } = dataUrlToBlob(payload.screenshotDataUrl);

    const storageUrl = `${base}/storage/v1/object/${encodeURIComponent(bucket)}/${encodeURIComponent(objectPath)}`;
    const upRes = await fetch(storageUrl, {
      method: 'POST',
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${anonKey}`,
        'Content-Type': 'image/png',
        'x-upsert': 'true',
      },
      body: blob,
    });
    if (!upRes.ok) {
      return {
        ok: false,
        reason: 'storage-failed',
        status: upRes.status,
        body: await upRes.text().catch(() => ''),
      };
    }
    const screenshotUrl = `${base}/storage/v1/object/public/${encodeURIComponent(bucket)}/${encodeURIComponent(objectPath)}`;

    const row = {
      session_id: sessionId,
      page_url: payload.pageUrl,
      platform: payload.platform,
      question: payload.questionExcerpt,
      code: payload.code,
      screenshot_url: screenshotUrl,
      hint_mode: payload.hint.mode,
      karel_start: payload.hint.karelStart ?? null,
      path: payload.hint.path,
      beepers: payload.hint.beepers,
      put_beepers: payload.hint.putBeepers,
      walls: payload.hint.walls,
      rect: payload.hint.rect,
      note: payload.hint.note ?? null,
    };

    const tableUrl = `${base}/rest/v1/${encodeURIComponent(table)}`;
    const insRes = await fetch(tableUrl, {
      method: 'POST',
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${anonKey}`,
        'Content-Type': 'application/json',
        Prefer: 'return=representation',
      },
      body: JSON.stringify(row),
    });
    if (!insRes.ok) {
      return {
        ok: false,
        reason: 'insert-failed',
        status: insRes.status,
        body: await insRes.text().catch(() => ''),
      };
    }
    let rowId: string | number | undefined;
    try {
      const j = (await insRes.json()) as Array<{ id?: string | number }>;
      rowId = Array.isArray(j) && j[0] ? j[0].id : undefined;
    } catch {
      /* representation header may be ignored — non-fatal */
    }
    return { ok: true, sessionId, screenshotUrl, rowId };
  } catch (e) {
    return { ok: false, reason: 'exception', error: (e as Error).message };
  }
}
