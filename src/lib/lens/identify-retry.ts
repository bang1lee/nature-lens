import { identificationEndpoint } from '../ai/client';

/**
 * The free identification server sleeps when idle and takes ~30-60 s to wake.
 * While waking it answers without CORS headers, so the browser reports a bare
 * network TypeError. These helpers wake it early and retry a few times.
 */

/** Fire-and-forget wake-up. Hits only /health; sends no photo and no personal data. */
export function wakeIdentificationServer(fetcher: typeof fetch = fetch, endpoint: string | null = identificationEndpoint): void {
  if (!endpoint) return;
  try {
    void fetcher(`${endpoint}/health`, { mode: 'no-cors', cache: 'no-store', credentials: 'omit' }).catch(() => undefined);
  } catch {
    // Wake-up is best effort.
  }
}

/** A bare network failure (server asleep, waking or briefly unreachable). */
export function isWakingError(error: unknown): boolean {
  return error instanceof TypeError;
}

export const WAKE_RETRY_DELAYS_MS = [8_000, 15_000, 20_000] as const;

/** Resolve after `ms`, or reject at once if `signal` aborts. */
export function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason ?? new DOMException('Aborted', 'AbortError'));
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason ?? new DOMException('Aborted', 'AbortError'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Run `attempt`; on a waking error wait and try again, up to the given delays.
 * `onWaking(n, waitMs)` is told before each wait so the screen can show a countdown.
 */
export async function withWakeRetry<T>(
  attempt: () => Promise<T>,
  signal: AbortSignal,
  onWaking: (retry: number, waitMs: number) => void,
  delays: readonly number[] = WAKE_RETRY_DELAYS_MS,
): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await attempt();
    } catch (error) {
      if (!isWakingError(error) || i >= delays.length || signal.aborted) throw error;
      onWaking(i + 1, delays[i]);
      await sleep(delays[i], signal);
    }
  }
}
