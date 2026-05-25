export const sleep = (ms: number): Promise<void> =>
  new Promise((r) => setTimeout(r, ms));

/** Wait for a predicate to return a truthy value, polling until timeout. */
export async function waitFor<T>(
  predicate: () => T | null | undefined,
  opts: { timeoutMs?: number; intervalMs?: number; label?: string } = {},
): Promise<T> {
  const { timeoutMs = 15000, intervalMs = 120, label = 'condition' } = opts;
  const deadline = Date.now() + timeoutMs;
  let last: T | null | undefined;
  while (Date.now() < deadline) {
    last = predicate();
    if (last) return last;
    await sleep(intervalMs);
  }
  throw new Error(`Timed out waiting for ${label} after ${timeoutMs}ms`);
}

/** Wait until a selector resolves in the DOM. */
export function waitForSelector<E extends Element = Element>(
  selectors: string | string[],
  opts: { timeoutMs?: number; root?: ParentNode } = {},
): Promise<E> {
  const list = Array.isArray(selectors) ? selectors : [selectors];
  const root = opts.root ?? document;
  return waitFor<E>(
    () => {
      for (const sel of list) {
        const found = root.querySelector(sel) as E | null;
        if (found) return found;
      }
      return null;
    },
    { timeoutMs: opts.timeoutMs ?? 15000, label: `selector ${list.join(' | ')}` },
  );
}

/** Run an async function with retry + exponential backoff. */
export async function withRetry<T>(
  fn: () => Promise<T>,
  opts: { tries?: number; baseMs?: number; factor?: number; label?: string } = {},
): Promise<T> {
  const { tries = 3, baseMs = 350, factor = 1.8, label = 'task' } = opts;
  let lastErr: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      return await fn();
    } catch (e) {
      lastErr = e;
      if (i < tries - 1) await sleep(baseMs * Math.pow(factor, i));
    }
  }
  throw new Error(
    `${label} failed after ${tries} tries: ${(lastErr as Error)?.message ?? lastErr}`,
  );
}
