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

/**
 * A failure that means "the server is asleep or still waking":
 * - a bare network TypeError (the waking server answers without CORS headers), or
 * - our own per-request deadline (TimeoutError), because a sleeping server often holds
 *   the request open past the deadline instead of failing fast (seen live 12-27).
 * A cancel by the person (AbortError) is never a waking error.
 */
export function isWakingError(error: unknown): boolean {
  if (error instanceof TypeError) return true;
  return typeof DOMException !== 'undefined' && error instanceof DOMException && error.name === 'TimeoutError';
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

export interface WakeRetryOptions {
  /** If the first attempt has not answered by then, show the countdown already. */
  slowAfterMs?: number;
  /** How long the countdown says to wait while the first attempt is still pending. */
  slowEstimateMs?: number;
}

/**
 * Run `attempt`; on a waking error wait and try again, up to the given delays.
 * `onWaking(n, waitMs)` is told before each wait so the screen can show a countdown,
 * and once with n = 0 when the first attempt is slow, so the person never stares at
 * a silent spinner while the server wakes.
 */
export async function withWakeRetry<T>(
  attempt: () => Promise<T>,
  signal: AbortSignal,
  onWaking: (retry: number, waitMs: number) => void,
  delays: readonly number[] = WAKE_RETRY_DELAYS_MS,
  { slowAfterMs = 6_000, slowEstimateMs = 50_000 }: WakeRetryOptions = {},
): Promise<T> {
  for (let i = 0; ; i++) {
    const slowTimer = i === 0 && slowAfterMs > 0 ? setTimeout(() => { if (!signal.aborted) onWaking(0, slowEstimateMs); }, slowAfterMs) : null;
    try {
      return await attempt();
    } catch (error) {
      if (!isWakingError(error) || i >= delays.length || signal.aborted) throw error;
      onWaking(i + 1, delays[i]);
      await sleep(delays[i], signal);
    } finally {
      if (slowTimer) clearTimeout(slowTimer);
    }
  }
}
