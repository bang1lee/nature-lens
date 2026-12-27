import { describe, expect, it, vi } from 'vitest';
import { isWakingError, sleep, wakeIdentificationServer, withWakeRetry } from '../src/lib/lens/identify-retry';
import { requestIdentification, SlowServerError } from '../src/lib/ai/client';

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
});
