import { describe, expect, it, vi } from 'vitest';
import { formatIdentifyError, isWakingError, sleep, wakeIdentificationServer, withWakeRetry } from '../src/lib/lens/identify-retry';
import { IdentificationHttpError, requestIdentification, SlowServerError } from '../src/lib/ai/client';
import { classifyIdentificationError } from '../src/lib/ai/telemetry';

describe('identify cold-start retry', () => {
  it('retries a sleeping server and then succeeds', async () => {
    const attempt = vi.fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValue('ok');
    const waking = vi.fn();
    await expect(withWakeRetry(attempt, new AbortController().signal, waking, [1, 1, 1])).resolves.toBe('ok');
    expect(attempt).toHaveBeenCalledTimes(3);
    expect(waking).toHaveBeenCalledTimes(2);
    expect(waking).toHaveBeenNthCalledWith(1, 1, 1);
  });

  it('gives up after the last delay', async () => {
    const attempt = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(withWakeRetry(attempt, new AbortController().signal, () => {}, [1, 1])).rejects.toBeInstanceOf(TypeError);
    expect(attempt).toHaveBeenCalledTimes(3);
  });

  it('does not retry real answers such as a quota or consent error', async () => {
    const attempt = vi.fn().mockRejectedValue(new Error('한도에 도달했어요'));
    await expect(withWakeRetry(attempt, new AbortController().signal, () => {}, [1])).rejects.toThrow('한도');
    expect(attempt).toHaveBeenCalledTimes(1);
  });

  it('stops waiting when the person cancels', async () => {
    const ctl = new AbortController();
    const done = sleep(10_000, ctl.signal);
    ctl.abort();
    await expect(done).rejects.toBeTruthy();
    expect(isWakingError(new TypeError('x'))).toBe(true);
  });

  it('wakes only the health path, without credentials', () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(null));
    wakeIdentificationServer(fetcher as unknown as typeof fetch, 'https://id.example.org');
    expect(fetcher).toHaveBeenCalledWith('https://id.example.org/health', expect.objectContaining({ mode: 'no-cors', credentials: 'omit' }));
  });

  it('treats the identify request deadline as a sleeping server and retries (12-27 live finding)', async () => {
    const attempt = vi.fn().mockRejectedValueOnce(new SlowServerError()).mockResolvedValue('ok');
    const waking = vi.fn();
    await expect(withWakeRetry(attempt, new AbortController().signal, waking, [1], { slowAfterMs: 0 })).resolves.toBe('ok');
    expect(waking).toHaveBeenCalledWith(1, 1);
    // another step's deadline (sign-in) is not the server sleeping
    expect(isWakingError(new DOMException('Request timed out', 'TimeoutError'))).toBe(false);
  });

  it('turns a held identify request into SlowServerError at the deadline', async () => {
    vi.useFakeTimers();
    try {
      const fetcher = vi.fn((_u: string, init: RequestInit) => new Promise<Response>((_r, reject) => {
        init.signal?.addEventListener('abort', () => reject(init.signal?.reason));
      }));
      const run = requestIdentification('https://id.example.org', 't', { requestId: '00000000-0000-4000-8000-000000000000', observationId: 'obs-1', taxonGroup: 'plant', photo: 'data:image/jpeg;base64,AAAA', transmissionConsent: true, noPeople: true }, new AbortController().signal, fetcher as unknown as typeof fetch);
      const caught = run.catch((e) => e);
      await vi.advanceTimersByTimeAsync(25_000);
      expect(await caught).toBeInstanceOf(SlowServerError);
    } finally {
      vi.useRealTimers();
    }
  });

  it('never retries a cancel by the person', async () => {
    const cancel = new DOMException('Request cancelled', 'AbortError');
    const attempt = vi.fn().mockRejectedValue(cancel);
    await expect(withWakeRetry(attempt, new AbortController().signal, () => {}, [1], { slowAfterMs: 0 })).rejects.toBe(cancel);
    expect(attempt).toHaveBeenCalledTimes(1);
    expect(isWakingError(cancel)).toBe(false);
  });

  it('shows the countdown while a slow first attempt is still pending', async () => {
    vi.useFakeTimers();
    try {
      let finish!: (v: string) => void;
      const attempt = vi.fn(() => new Promise<string>((r) => { finish = r; }));
      const waking = vi.fn();
      const run = withWakeRetry(attempt, new AbortController().signal, waking, [1], { slowAfterMs: 6_000, slowEstimateMs: 50_000 });
      await vi.advanceTimersByTimeAsync(5_999);
      expect(waking).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(waking).toHaveBeenCalledWith(0, 50_000);
      finish('ok');
      await expect(run).resolves.toBe('ok');
    } finally {
      vi.useRealTimers();
    }
  });

  it('never treats HTTP 403 origin-denied as a waking server and returns access-denied guidance', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: 'origin-denied' }), { status: 403 }));
    const waking = vi.fn();
    const payload = {
      requestId: '00000000-0000-4000-8000-000000000001',
      observationId: 'obs-403',
      taxonGroup: 'plant',
      photo: 'data:image/jpeg;base64,AAAA',
      transmissionConsent: true,
      noPeople: true,
    };
    const caught = await withWakeRetry(
      () => requestIdentification('https://id.example.org', 't', payload, new AbortController().signal, fetcher as unknown as typeof fetch),
      new AbortController().signal,
      waking,
      [1, 1],
      { slowAfterMs: 0 },
    ).catch((e) => e);

    expect(caught).toBeInstanceOf(IdentificationHttpError);
    expect((caught as IdentificationHttpError).status).toBe(403);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(waking).not.toHaveBeenCalled();
    expect(isWakingError(caught)).toBe(false);
    const guidance = formatIdentifyError(caught);
    expect(guidance).toContain('허용되지 않았어요');
    expect(guidance).not.toContain('깨우는 중');
    expect(classifyIdentificationError(caught)).toMatchObject({ reason: 'unauthorized', outcome: 'unavailable' });
  });

  it('never treats HTTP 429 rate/quota limit as a waking server and returns limit guidance', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: 'quota-exceeded' }), { status: 429 }));
    const waking = vi.fn();
    const payload = {
      requestId: '00000000-0000-4000-8000-000000000002',
      observationId: 'obs-429',
      taxonGroup: 'plant',
      photo: 'data:image/jpeg;base64,AAAA',
      transmissionConsent: true,
      noPeople: true,
    };
    const caught = await withWakeRetry(
      () => requestIdentification('https://id.example.org', 't', payload, new AbortController().signal, fetcher as unknown as typeof fetch),
      new AbortController().signal,
      waking,
      [1, 1],
      { slowAfterMs: 0 },
    ).catch((e) => e);

    expect(caught).toBeInstanceOf(IdentificationHttpError);
    expect((caught as IdentificationHttpError).status).toBe(429);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(waking).not.toHaveBeenCalled();
    expect(isWakingError(caught)).toBe(false);
    const guidance = formatIdentifyError(caught);
    expect(guidance).toContain('한도');
    expect(guidance).not.toContain('깨우는 중');
    expect(classifyIdentificationError(caught)).toMatchObject({ reason: 'quota', outcome: 'unavailable' });
  });

  it('never retries generic 403/429 status errors or offline TypeErrors and explains unallowed-origin TypeError fallbacks', () => {
    const err403 = Object.assign(new Error(''), { status: 403 });
    const err429 = Object.assign(new Error(''), { status: 429 });
    expect(isWakingError(err403)).toBe(false);
    expect(isWakingError(err429)).toBe(false);
    expect(formatIdentifyError(err403)).toContain('허용되지 않았어요');
    expect(formatIdentifyError(err429)).toContain('한도');

    const networkErr = new TypeError('Failed to fetch');
    expect(formatIdentifyError(networkErr)).toContain('허용되지 않았거나');

    const originalNavigator = globalThis.navigator;
    Object.defineProperty(globalThis, 'navigator', { value: { onLine: false }, configurable: true });
    try {
      expect(isWakingError(networkErr)).toBe(false);
      expect(formatIdentifyError(networkErr)).toContain('인터넷 연결이 끊겨');
    } finally {
      Object.defineProperty(globalThis, 'navigator', { value: originalNavigator, configurable: true });
    }
  });
});
