import { identificationEndpoint, IdentificationHttpError, SlowServerError } from '../ai/client';

/**
 * The free identification server sleeps when idle and takes ~30-60 s to wake.
 * While waking it answers without CORS headers, so the browser reports a bare
 * network TypeError. These helpers wake it early and retry a few times.
 */

function getHttpStatus(error: unknown): number | null {
  if (error instanceof IdentificationHttpError) return error.status;
  if (error && typeof error === 'object' && 'status' in error) {
    const status = (error as { status?: unknown }).status;
    if (typeof status === 'number' && Number.isFinite(status)) return status;
  }
  return null;
}

function isBrowserOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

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
 * - a bare network TypeError while online (the waking server answers without CORS headers), or
 * - the identification request's own deadline (SlowServerError), because a sleeping server
 *   often holds the request open past the deadline instead of failing fast (seen live 12-27).
 * Real HTTP responses (such as 403 origin-denied or 429 rate/quota limit), offline devices,
 * a cancel by the person, or another step's deadline such as sign-in are never waking errors.
 */
export function isWakingError(error: unknown): boolean {
  if (getHttpStatus(error) !== null) return false;
  if (error instanceof TypeError) return !isBrowserOffline();
  return error instanceof SlowServerError;
}

/** Map an identification failure to a concise Korean user message (never "waking" for 403/429). */
export function formatIdentifyError(error: unknown): string {
  const status = getHttpStatus(error);
  if (status === 403) {
    return error instanceof Error && error.message.trim()
      ? error.message
      : '이 주소에서는 식별 서버 접근이 허용되지 않았어요.';
  }
  if (status === 429) {
    return error instanceof Error && error.message.trim()
      ? error.message
      : '오늘의 이름 찾기 한도에 도달했어요. 잠시 뒤 다시 시도해 주세요.';
  }
  if (
    (error instanceof DOMException && error.name === 'TimeoutError') ||
    error instanceof SlowServerError ||
    (error instanceof Error && error.name === 'SlowServerError')
  ) {
    return '연결 시간이 초과됐어요. 사진은 그대로 두었으니 잠시 후 다시 시도해 주세요.';
  }
  if (error instanceof TypeError) {
    if (isBrowserOffline()) {
      return '인터넷 연결이 끊겨 있어요. 연결을 확인한 뒤 다시 시도해 주세요.';
    }
    return '식별 서버에 연결하지 못했어요. 이 주소의 접근이 허용되지 않았거나 서버가 아직 응답하지 않을 수 있어요.';
  }
  if (error instanceof Error && error.message.trim()) return error.message;
  return '식별 서버에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.';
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
