import { describe, expect, it, vi } from 'vitest';
import { isWakingError, sleep, wakeIdentificationServer, withWakeRetry } from '../src/lib/lens/identify-retry';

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
});
