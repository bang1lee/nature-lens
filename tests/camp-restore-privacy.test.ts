import 'fake-indexeddb/auto';
import { afterEach, expect, it, vi } from 'vitest';
import { campCardCreateSchema } from '../src/lib/lens/camp-contract';
import { createDemoCampBoard, loadDemoCampBoard } from '../src/lib/lens/camp-demo-store';
import { buildCampBackupPayload, importCampBackupCards, parseCampBackupJson } from '../src/lib/lens/camp-export';

const session = { mode: 'guest-name' as const, ownerId: 'guest:privacy', displayName: '탐험가', token: 'test' };
const validPost = { photo: '/lens-plants/pine.jpg', teamName: '솔잎', missionId: 'leaf-shape', speciesKorean: '소나무', note: '솔잎 관찰' };

async function sourceBackup() {
  const source = await loadDemoCampBoard('NL-KIDS-01', session.ownerId);
  return buildCampBackupPayload(source.board, source.cards);
}

afterEach(() => vi.unstubAllGlobals());

it('rejects private source keys in POST, backup parsing and import, before sending any card', async () => {
  const request = vi.fn();
  vi.stubGlobal('fetch', request);
  for (const source of [
    { classCode: '010-1234-5678', cardId: 'card-1' },
    { classCode: 'NL-KIDS-01', cardId: 'kid@example.com' },
    { classCode: 'NL-KIDS-01', cardId: 'card-０１０１２３４５６７８' },
  ]) {
    const backup = await sourceBackup();
    backup.board.classCode = source.classCode;
    backup.cards[backup.cards.length - 1].id = source.cardId;
    expect(campCardCreateSchema.safeParse({ ...validPost, restoreSource: source }).success).toBe(false);
    expect(() => parseCampBackupJson(JSON.stringify(backup))).toThrow();
    await expect(importCampBackupCards({
      endpoint: 'http://localhost', targetClassCode: 'PRIVACY', existingCards: [], backup, session,
    })).rejects.toThrow();
    expect(request).not.toHaveBeenCalled();
  }
});

it('accepts existing opaque IDs and UUIDs with a phone-like run of digits', async () => {
  const backup = await sourceBackup();
  for (const id of ['nfc-1', '11111111-1111-4111-8111-a01012345678']) {
    backup.cards[0].id = id;
    expect(campCardCreateSchema.safeParse({
      ...validPost, restoreSource: { classCode: backup.board.classCode, cardId: id },
    }).success).toBe(true);
    expect(parseCampBackupJson(JSON.stringify(backup)).cards[0].id).toBe(id);
  }
});

it('disables inline-photo imports before any writes when metadata cannot be stripped, while preset photos remain usable', async () => {
  const backup = await sourceBackup();
  const targetClassCode = 'PRIVACY-M3';
  await createDemoCampBoard({
    classCode: targetClassCode, title: '복원 검수', location: '숲길', template: 'children-play', teacherPin: '2468',
  }, session.ownerId);
  const options = { endpoint: null, targetClassCode, existingCards: [], backup, session };
  vi.stubGlobal('createImageBitmap', undefined);
  const last = backup.cards[backup.cards.length - 1];
  const preset = last.photoUrl;
  last.photoUrl = 'data:image/jpeg;base64,/9j/2Q==';
  await expect(importCampBackupCards(options)).rejects.toThrow('최신 브라우저');
  expect((await loadDemoCampBoard(targetClassCode, session.ownerId)).cards).toHaveLength(0);
  last.photoUrl = preset;
  expect((await importCampBackupCards(options)).imported).toBe(backup.cards.length);
});
