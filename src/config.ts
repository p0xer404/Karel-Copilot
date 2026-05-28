/** Hardcoded assistant endpoint. Edit here, rebuild, redeploy. */
export const GEM_URL = 'https://gemini.google.com/gem/ba7a5956e057';

/**
 * Hardcoded Supabase project that receives the training-mode payload
 * (screenshot + path + beepers + walls + final code). Uses the new-style
 * "publishable" key — it acts like the anon role for RLS purposes but is
 * what Supabase routes through their newer key system. Storage uploads
 * worked with the legacy anon JWT but PostgREST kept returning HTTP 401,
 * which usually means the project has legacy JWT auth off for the data API.
 * Rotate this key here and rebuild if you ever need to revoke.
 */
export const SUPABASE = {
  url: 'https://fwkxiitjycuuayccthdt.supabase.co',
  anonKey: 'sb_publishable_CheWyNSnl4eu1fS0an9A9A_-I4w0VsE',
  bucket: 'karel-screenshots',
  table: 'karel_hints',
} as const;
