import {expect, it} from 'vitest';
import {startOfflineGuard} from './e2e/offline-guard';

it('passes when nothing reached the local gateway', async () => {
  const guard = await startOfflineGuard(0);
  await expect(guard.stop()).resolves.toBeUndefined();
});

it('drops an unanswered request and names it at the end of the run', async () => {
  const guard = await startOfflineGuard(0);
  await expect(fetch(`http://127.0.0.1:${guard.port}/lens/capabilities`)).rejects.toThrow();
  await expect(guard.stop()).rejects.toThrow('GET /lens/capabilities');
});

it('says so when a real local gateway already holds the port', async () => {
  const guard = await startOfflineGuard(0);
  await expect(startOfflineGuard(guard.port)).rejects.toThrow('is in use');
  await guard.stop();
});
