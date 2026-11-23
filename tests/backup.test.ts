import 'fake-indexeddb/auto';
import { it, expect, vi } from 'vitest';
import { createBackup, restoreBackupFile, backupErrorMessage } from '../src/lib/backup';
import { saveObservation, readLibrary } from '../src/lib/storage';
import type { Observation } from '../src/lib/domain';

const photo = 'data:image/jpeg;base64,YQ==';
const base: Observation = { id: 'b1', title: '잎', species: '', scientificName: '', date: '2026-09-29', notes: '', habitat: '', protection: 'unknown', consent: true, noPeople: true, aiAssisted: false, status: 'reviewed', sessionId: null, photo, demo: false, updatedAt: '2026-09-29T00:00:00.000Z' };
const fileOf = (text: string) => new File([text], 'b.json', { type: 'application/json' });
const passthroughPrepare = async () => photo;

it('exports without private GPS and restores as drafts with re-encoded photos', async () => {
  await saveObservation(base, null, { latitude: 37.123456, longitude: 127.654321, accuracy: 5, capturedAt: '2026-09-29T00:00:00.000Z' });
  const { blob, observations } = await createBackup();
  const text = await blob.text();
  expect(observations).toBe(1);
  expect(text).not.toContain('37.123456');
  expect(text).not.toContain('accuracy');
  const seen: string[] = [];
  const added = await restoreBackupFile(fileOf(JSON.stringify({ version: 1, observations: [{ ...base, id: 'b2' }], collections: [] })), async f => { seen.push(f.type); return photo; });
  expect(added).toBe(1);
  expect(seen).toEqual(['image/jpeg']);
  const restored = (await readLibrary()).observations.find(o => o.id === 'b2')!;
  expect(restored.status).toBe('draft');
});

it('leaves the library untouched for invalid, oversized, tampered or failing-photo backups', async () => {
  const before = JSON.stringify((await readLibrary()).observations.map(o => o.id).sort());
  await expect(restoreBackupFile(fileOf('not json'), passthroughPrepare)).rejects.toThrow();
  await expect(restoreBackupFile(fileOf(JSON.stringify({ version: 1, observations: [{ ...base, id: 'x', extra: 1 }], collections: [] })), passthroughPrepare)).rejects.toThrow();
  await expect(restoreBackupFile(fileOf(JSON.stringify({ version: 1, observations: [{ ...base, id: 'y' }, { ...base, id: 'z' }], collections: [] })), async () => { throw new Error('사진을 읽을 수 없습니다.'); })).rejects.toThrow('사진');
  const big = Object.assign(fileOf('{}'), {}); Object.defineProperty(big, 'size', { value: 50 * 1024 * 1024 + 1 });
  await expect(restoreBackupFile(big, passthroughPrepare)).rejects.toThrow('50MB');
  expect(JSON.stringify((await readLibrary()).observations.map(o => o.id).sort())).toBe(before);
});

it('keeps duplicate ids and shows a safe message for schema errors', async () => {
  const again = await restoreBackupFile(fileOf(JSON.stringify({ version: 1, observations: [{ ...base, id: 'b2' }], collections: [] })), passthroughPrepare);
  expect(again).toBe(0);
  const schemaError = await restoreBackupFile(fileOf('{"version":2}'), passthroughPrepare).catch(e => e);
  expect(backupErrorMessage(schemaError)).toContain('올바른 Nature Lens 백업');
  expect(backupErrorMessage(new Error('한도 초과'))).toBe('한도 초과');
});

it('restores legacy and linked seasonal missions from files, preserves local progress on retry, and omits missions in transfer', async () => {
  const items = new Map<string, string>();
  vi.stubGlobal('window', {});
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => items.set(key, value),
  });
  const key = 'nature-lens-seasonal-wishes-v1';
  const missions = [
    { id: 'legacy', name: '봄꽃', season: '봄', done: false },
    { id: 'linked', name: '관찰한 잎', season: '가을', done: true, recordId: base.id },
  ];
  try {
    items.set(key, JSON.stringify(missions));
    const text = await (await createBackup()).blob.text();
    expect(JSON.parse(text).seasonalWishes).toEqual(missions);
    expect(JSON.parse(await (await createBackup(new Date(), 'transfer')).blob.text())).not.toHaveProperty('seasonalWishes');
    items.delete(key);
    await restoreBackupFile(fileOf(text), passthroughPrepare, 'transfer');
    expect(items.has(key)).toBe(false);
    await restoreBackupFile(fileOf(text), passthroughPrepare);
    expect(JSON.parse(items.get(key)!)).toEqual(missions);
    const edited = [{ ...missions[0], done: true }, missions[1]];
    items.set(key, JSON.stringify(edited));
    await restoreBackupFile(fileOf(text), passthroughPrepare);
    expect(JSON.parse(items.get(key)!)).toEqual(edited);
  } finally { vi.unstubAllGlobals(); }
});
