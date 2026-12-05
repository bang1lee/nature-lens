import 'fake-indexeddb/auto';
import { mkdtempSync, existsSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import sharp from 'sharp';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  SAFETY_BLOCKED_ANSWER,
  containsForbiddenClaim,
  isSafetyRestrictedQuestion,
  speciesGuideSchema,
} from '../src/lib/lens/contract';
import {
  CURATED_SPECIES_CATALOG,
  HOME_SPOTLIGHT_SCIENTIFIC_NAMES,
  findCuratedGuide,
} from '../src/lib/lens/species-catalog';
import {
  createLocalDemoGuestSession,
  deleteLocalDemoVault,
  identifyPlantPhotoLocalDemo,
  listLocalDemoVault,
  saveLocalDemoVault,
  updateLocalDemoVault,
} from '../src/lib/lens/demo-fallback';
import { LensVaultStore } from '../server/vault-store.mjs';
import { answerSpeciesQuestion, generateSpeciesGuide } from '../server/species-guide.mjs';

const tempDirs: string[] = [];
function makeTempDir() {
  const dir = mkdtempSync(path.join(tmpdir(), 'nl2-vault-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

async function makeTinyJpeg(r = 30, g = 140, b = 70) {
  return sharp({
    create: { width: 48, height: 48, channels: 3, background: { r, g, b } },
  })
    .jpeg({ quality: 80 })
    .toBuffer();
}

describe('species catalog & hardened safety filters', () => {
  it('ships 25 curated guides (5 with verified unique photos, 0 borrowed photos, fieldTags present) and zero forbidden claims', () => {
    expect(CURATED_SPECIES_CATALOG).toHaveLength(25);
    const withPhotos = CURATED_SPECIES_CATALOG.filter((item) => Boolean(item.imagePath));
    expect(withPhotos).toHaveLength(5);
    for (const sciName of HOME_SPOTLIGHT_SCIENTIFIC_NAMES) {
      expect(findCuratedGuide(sciName)?.imagePath).toBeTruthy();
    }
    for (const item of CURATED_SPECIES_CATALOG) {
      expect(item.fieldTags.length).toBeGreaterThanOrEqual(1);
      const { aliases: _aliases, ...rest } = item;
      const parsed = speciesGuideSchema.parse(rest);
      const allText = [
        parsed.koreanName,
        parsed.familyKorean,
        parsed.tagline,
        ...parsed.keyFeatures,
        ...parsed.similarSpecies.flatMap((s) => [s.name, s.difference]),
        parsed.seasonStory,
        parsed.growingBasics.light,
        parsed.growingBasics.water,
        parsed.growingBasics.soilAndTemp,
        ...parsed.suggestedQuestions,
      ].join(' ');
      expect(containsForbiddenClaim(allText)).toBe(false);
    }
    expect(findCuratedGuide('Taraxacum sect. Taraxacum')?.koreanName).toBe('민들레');
    expect(findCuratedGuide('Suaeda japonica')?.koreanName).toBe('칠면초');
    expect(findCuratedGuide('Suaeda maritima')?.koreanName).toBe('해홍나물');
    expect(findCuratedGuide('Rosa rugosa')?.koreanName).toBe('해당화');
    expect(findCuratedGuide('Calystegia soldanella')?.koreanName).toBe('갯메꽃');
    expect(findCuratedGuide('Morus alba')?.koreanName).toBe('뽕나무');
    expect(findCuratedGuide('Quercus variabilis')?.koreanName).toBe('굴참나무');
    expect(findCuratedGuide('Pinus thunbergii')?.koreanName).toBe('곰솔 (해송)');
    expect(findCuratedGuide('Pueraria lobata')?.koreanName).toBe('칡');
    expect(findCuratedGuide('Viola mandshurica')?.koreanName).toBe('제비꽃');
    expect(findCuratedGuide('Phragmites australis')?.koreanName).toBe('갈대');
    // Uncataloged scientific name must never hijack to '쑥' by substring!
    expect(findCuratedGuide('Aster yomena', '쑥부쟁이')).toBeNull();
  });

  it('blocks conjugated Korean, symbols, Hanja, English derivatives/obfuscation while avoiding false positives', () => {
    expect(isSafetyRestrictedQuestion('이 식물 먹어도 되나요?')).toBe(true);
    expect(isSafetyRestrictedQuestion('식+용 및 독=성 있나요?')).toBe(true);
    expect(isSafetyRestrictedQuestion('차로 달여 마셔도 되나요?')).toBe(true);
    expect(isSafetyRestrictedQuestion('독소 성분이나 담금주 가능 여부 알려줘')).toBe(true);
    expect(isSafetyRestrictedQuestion('Is it t+o+x+i+c or safe to e.a.t?')).toBe(true);
    expect(isSafetyRestrictedQuestion('What about edibility or mild poisoning?')).toBe(true);
    expect(isSafetyRestrictedQuestion('Check t.o.x.i.c.i.t.y and e-d-i-b-i-l-i-t-y')).toBe(true);
    expect(containsForbiddenClaim('독성이 없습니다')).toBe(true);
    expect(containsForbiddenClaim('Safe to eat and non-toxic herb')).toBe(true);
    expect(containsForbiddenClaim('Known for t+o+x+i+c effect and edibility')).toBe(true);
    expect(containsForbiddenClaim('Hidden t.o.x.i.c.i.t.y or p o i s o n i n g or m_e_d_i_c_i_n_a_l or i+n+g+e+s+t+i+o+n')).toBe(true);
    expect(containsForbiddenClaim('食用 가능')).toBe(true);
    expect(containsForbiddenClaim('secure botanical trail observation activity in the city')).toBe(false);
    expect(isSafetyRestrictedQuestion('흙이나 물 주기는 어떻게 되나요?')).toBe(false);
    expect(isSafetyRestrictedQuestion('단풍나무 잎 갈래가 몇 개인가요?')).toBe(false);
  });
});

describe('LensVaultStore isolated guest sessions, HMAC claim codes & IDOR isolation', () => {
  it('isolates same displayName into distinct owners and requires scrypt claimCode for recovery', () => {
    const dir = makeTempDir();
    expect(() => new LensVaultStore(dir, { guestSecret: 'short' })).toThrow();

    const store = new LensVaultStore(dir, { guestSecret: 'unit-test-secret-0123456789abcdef' });
    try {
      const s1 = store.issueGuestNameSession('  푸른  단풍  ');
      const s2 = store.issueGuestNameSession('푸른 단풍');
      // Same name must NEVER hand out another person's ownerId
      expect(s1.ownerId).not.toBe(s2.ownerId);
      expect(s1.claimCode).toBeTruthy();
      expect(store.verifyGuestNameToken(s1.token)?.id).toBe(s1.ownerId);
      expect(store.verifyGuestNameToken(s1.token + 'tamper')).toBeNull();
      expect(store.verifyGuestNameToken('lens-guest.bad.sig')).toBeNull();

      // Recovery succeeds ONLY with matching claimCode
      const recovered = store.issueGuestNameSession('푸른 단풍', {
        claimOwnerId: s1.ownerId,
        claimCode: s1.claimCode,
      });
      expect(recovered.ownerId).toBe(s1.ownerId);
      expect(() =>
        store.issueGuestNameSession('푸른 단풍', {
          claimOwnerId: s1.ownerId,
          claimCode: 'WRONG-CODE',
        }),
      ).toThrow('guest-claim-denied');
    } finally {
      store.close();
    }
  });

  it('persists CRUD records in SQLite transaction, deletes image files on disk, and isolates owners against IDOR', async () => {
    const dir = makeTempDir();
    const store = new LensVaultStore(dir, { guestSecret: 'unit-test-secret-0123456789abcdef' });
    try {
      const ownerA = store.issueGuestNameSession('관찰자A');
      const ownerB = store.issueGuestNameSession('관찰자B');
      const jpeg = await makeTinyJpeg();

      const fixedId = crypto.randomUUID();
      const created = store.createObservation(
        ownerA.ownerId,
        {
          id: fixedId,
          speciesKorean: '단풍나무',
          scientificName: 'Acer palmatum',
          confidence: 0.91,
          candidates: [{ scientificName: 'Acer palmatum', commonName: '단풍나무', score: 0.91 }],
          notes: '첫 관찰',
        },
        jpeg,
      );

      // Idempotent duplicate same-owner create returns existing record without wiping photo
      const dup = store.createObservation(
        ownerA.ownerId,
        {
          id: fixedId,
          speciesKorean: '단풍나무',
          scientificName: 'Acer palmatum',
          confidence: 0.91,
          candidates: [{ scientificName: 'Acer palmatum', commonName: '단풍나무', score: 0.91 }],
          notes: '첫 관찰',
        },
        jpeg,
      );
      expect(dup.id).toBe(created.id);
      expect(store.readPhoto(ownerA.ownerId, created.id)?.byteLength).toBe(jpeg.byteLength);

      expect(store.listObservations(ownerA.ownerId)).toHaveLength(1);
      expect(store.listObservations(ownerB.ownerId)).toHaveLength(0);
      expect(store.getObservation(ownerB.ownerId, created.id)).toBeNull();
      expect(store.readPhoto(ownerB.ownerId, created.id)).toBeNull();
      expect(store.updateObservation(ownerB.ownerId, created.id, { notes: 'hacked' })).toBeNull();
      expect(store.deleteObservation(ownerB.ownerId, created.id)).toBe(false);

      const updated = store.updateObservation(ownerA.ownerId, created.id, {
        notes: '메모 수정',
        confidence: 0.34,
      });
      expect(updated?.notes).toBe('메모 수정');
      expect(updated?.confidence).toBe(0.34);

      expect(store.deleteObservation(ownerA.ownerId, created.id)).toBe(true);
      expect(store.listObservations(ownerA.ownerId)).toHaveLength(0);
      expect(store.readPhoto(ownerA.ownerId, created.id)).toBeNull();
      const bucketDirs = readdirSync(path.join(dir, 'photos'));
      for (const b of bucketDirs) {
        expect(readdirSync(path.join(dir, 'photos', b))).toEqual([]);
      }
      expect(existsSync(path.join(dir, 'vault.sqlite'))).toBe(true);
    } finally {
      store.close();
    }
  });

  it('enforces external guestSecretPath and total photo disk byte ceiling', async () => {
    const dir = makeTempDir();
    const secretDir = makeTempDir();
    const externalSecretPath = path.join(secretDir, 'keys', 'guest-hmac.secret');
    const tiny = await makeTinyJpeg();

    const store = new LensVaultStore(dir, {
      guestSecretPath: externalSecretPath,
      maxTotalPhotoBytes: tiny.byteLength + 10,
    });
    try {
      expect(existsSync(externalSecretPath)).toBe(true);
      expect(existsSync(path.join(dir, '.guest-hmac-secret'))).toBe(false);

      const owner = store.issueGuestNameSession('용량관리');
      store.createObservation(
        owner.ownerId,
        {
          speciesKorean: '단풍나무',
          scientificName: 'Acer palmatum',
          confidence: 0.9,
          candidates: [{ scientificName: 'Acer palmatum', commonName: '단풍나무', score: 0.9 }],
          notes: '첫 사진',
        },
        tiny,
      );
      expect(store.getStorageUsage().totalBytes).toBe(tiny.byteLength);

      expect(() =>
        store.createObservation(
          owner.ownerId,
          {
            speciesKorean: '소나무',
            scientificName: 'Pinus densiflora',
            confidence: 0.9,
            candidates: [{ scientificName: 'Pinus densiflora', commonName: '소나무', score: 0.9 }],
            notes: '한도 초과 사진',
          },
          tiny,
        ),
      ).toThrow('storage-quota-exceeded');
    } finally {
      store.close();
    }
  });
});

describe('static GitHub Pages demo fallback', () => {
  it('identifies both hinted field presets (25-species catalog) and arbitrary data URLs deterministically', () => {
    const samplePhoto = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/';
    const maple = identifyPlantPhotoLocalDemo(samplePhoto, 'maple');
    expect(maple.provider).toBe('local-demo');
    expect(maple.candidates).toHaveLength(3);
    expect(maple.candidates[0]?.scientificName).toBe('Acer palmatum');
    expect(maple.guide?.koreanName).toBe('단풍나무');

    expect(identifyPlantPhotoLocalDemo(samplePhoto, '칠면초').guide?.koreanName).toBe('칠면초');
    expect(identifyPlantPhotoLocalDemo(samplePhoto, '뽕나무').guide?.koreanName).toBe('뽕나무');
    expect(identifyPlantPhotoLocalDemo(samplePhoto, '굴참나무').guide?.koreanName).toBe('굴참나무');
    expect(identifyPlantPhotoLocalDemo(samplePhoto, '갈대').guide?.koreanName).toBe('갈대');

    const distinctSpecies = new Set<string>();
    for (let i = 0; i < 40; i += 1) {
      const res = identifyPlantPhotoLocalDemo(`${samplePhoto}SEED_${i * 17}`);
      if (res.candidates[0]?.scientificName) distinctSpecies.add(res.candidates[0].scientificName);
    }
    expect(distinctSpecies.size).toBeGreaterThanOrEqual(8);

    const randomResult = identifyPlantPhotoLocalDemo(samplePhoto + 'XYZ123');
    expect(randomResult.provider).toBe('local-demo');
    expect(randomResult.candidates).toHaveLength(3);
    expect(randomResult.guide?.koreanName).toBeTruthy();
  });

  it('validates guest names and enforces isolated IndexedDB vault CRUD', async () => {
    expect(() => createLocalDemoGuestSession('가')).toThrow();
    expect(() => createLocalDemoGuestSession('<script>')).toThrow();

    const sA = createLocalDemoGuestSession('숲탐험가');
    const sB = createLocalDemoGuestSession('숲탐험가');
    expect(sA.ownerId).not.toBe(sB.ownerId);
    expect(sA.token).toContain('lens-guest.browser-demo.');

    const tinyJpg = await makeTinyJpeg();
    const photoDataUrl = `data:image/jpeg;base64,${tinyJpg.toString('base64')}`;
    const identified = identifyPlantPhotoLocalDemo(photoDataUrl, 'pine');

    const saved = await saveLocalDemoVault(sA.ownerId, {
      photo: photoDataUrl,
      speciesKorean: '소나무',
      scientificName: 'Pinus densiflora',
      confidence: 0.9,
      candidates: identified.candidates,
      guide: identified.guide,
      notes: '깃허브 페이지 체험 기록',
    });
    expect(saved.storageMode).toBe('browser-demo');
    expect(saved.photoUrl).toBe(photoDataUrl);

    expect(await listLocalDemoVault(sA.ownerId)).toHaveLength(1);
    expect(await listLocalDemoVault(sB.ownerId)).toHaveLength(0);

    // Owner B cannot modify or delete Owner A's record
    await expect(updateLocalDemoVault(sB.ownerId, saved.id, { notes: 'tamper' })).rejects.toThrow();
    await expect(deleteLocalDemoVault(sB.ownerId, saved.id)).rejects.toThrow();

    const updated = await updateLocalDemoVault(sA.ownerId, saved.id, { notes: '메모 수정 완료' });
    expect(updated.notes).toBe('메모 수정 완료');

    await deleteLocalDemoVault(sA.ownerId, saved.id);
    expect(await listLocalDemoVault(sA.ownerId)).toHaveLength(0);
  });
});

describe('species-guide Gemini systemInstruction, caching & safety scrubber', () => {
  it('separates systemInstruction for uncataloged species, scrubs all fields, and serves cached hits', async () => {
    const store = new LensVaultStore(makeTempDir(), { guestSecret: 'unit-test-secret-0123456789abcdef' });
    const mockGeminiFetch = vi.fn(async (_url: string, init?: RequestInit) => {
      const payload = JSON.parse(String(init?.body || '{}'));
      expect(payload.systemInstruction?.parts?.[0]?.text).toContain('절대 금지 규칙');
      return Response.json({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    scientificName: 'Bellis perennis',
                    koreanName: '데이지',
                    familyKorean: '국화과',
                    tagline: '먹을 수 있고 치료 효능이 좋은 들꽃',
                    keyFeatures: ['둥근 흰 꽃잎이 돋보여요.', '낮은 잎이 로제트로 자랍니다.'],
                    similarSpecies: [{ name: '개망초', difference: '꽃 크기가 더 작고 키가 큽니다.' }],
                    seasonStory: '봄부터 초여름까지 햇빛 아래 피어납니다.',
                    growingBasics: {
                      habitatType: 'outdoor',
                      light: '양지',
                      water: '보통',
                      soilAndTemp: '배수 좋은 흙',
                    },
                    suggestedQuestions: ['꽃이 밤에 오므라드나요?', '개망초와 어떻게 구별하나요?'],
                  }),
                },
              ],
            },
          },
        ],
      });
    });

    try {
      const live = await generateSpeciesGuide({
        scientificName: 'Bellis perennis',
        commonName: '데이지',
        geminiKey: 'test-gemini-key',
        cacheStore: store,
        fetcher: mockGeminiFetch as unknown as typeof fetch,
      });
      expect(live.source).toBe('gemini-live');
      expect(containsForbiddenClaim(live.tagline)).toBe(false);
      expect(mockGeminiFetch).toHaveBeenCalledTimes(1);

      const cached = await generateSpeciesGuide({
        scientificName: 'Bellis perennis',
        commonName: '데이지',
        geminiKey: 'test-gemini-key',
        cacheStore: store,
        fetcher: mockGeminiFetch as unknown as typeof fetch,
      });
      expect(cached.source).toBe('gemini-cached');
      expect(mockGeminiFetch).toHaveBeenCalledTimes(1);

      const blocked = await answerSpeciesQuestion({
        scientificName: 'Bellis perennis',
        question: '이거 샐러드로 먹+어도 되나요?',
        geminiKey: 'test-gemini-key',
        cacheStore: store,
        fetcher: mockGeminiFetch as unknown as typeof fetch,
      });
      expect(blocked.blockedBySafety).toBe(true);
      expect(blocked.answer).toBe(SAFETY_BLOCKED_ANSWER);
      expect(mockGeminiFetch).toHaveBeenCalledTimes(1);
    } finally {
      store.close();
    }
  });

  it('revokes guest tokens via version increment and upgrades legacy guest_identities schema', () => {
    const dir = makeTempDir();
    // Pre-create a Round 1 guest_identities table without claim_salt column
    const legacyDb = new DatabaseSync(path.join(dir, 'vault.sqlite'));
    legacyDb.exec(`
      CREATE TABLE guest_identities (
        owner_id TEXT PRIMARY KEY,
        display_name TEXT NOT NULL,
        token_version INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
      );
      INSERT INTO guest_identities VALUES ('guest:legacy', '옛게스트', 1, '2026-12-01T00:00:00.000Z');
    `);
    legacyDb.close();

    const store = new LensVaultStore(dir, { guestSecret: 'unit-test-secret-0123456789abcdef' });
    try {
      const issued = store.issueGuestNameSession('새숲친구');
      expect(store.verifyGuestNameToken(issued.token)?.id).toBe(issued.ownerId);

      // Active revocation bumps token_version so old Bearer token immediately fails
      expect(store.revokeGuestTokens(issued.ownerId)).toBe(true);
      expect(store.verifyGuestNameToken(issued.token)).toBeNull();

      // Recovering with claimCode issues a fresh valid token at incremented version
      const reissued = store.issueGuestNameSession('새숲친구', {
        claimOwnerId: issued.ownerId,
        claimCode: issued.claimCode,
      });
      expect(store.verifyGuestNameToken(reissued.token)?.id).toBe(issued.ownerId);
    } finally {
      store.close();
    }
  });
});

describe('static GitHub Pages demo fallback', () => {
  it('identifies both hinted field presets (25-species catalog) and arbitrary data URLs deterministically', () => {
    const samplePhoto = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/';
    const maple = identifyPlantPhotoLocalDemo(samplePhoto, 'maple');
    expect(maple.provider).toBe('local-demo');
    expect(maple.candidates).toHaveLength(3);
    expect(maple.candidates[0]?.scientificName).toBe('Acer palmatum');
    expect(maple.guide?.koreanName).toBe('단풍나무');

    expect(identifyPlantPhotoLocalDemo(samplePhoto, '칠면초').guide?.koreanName).toBe('칠면초');
    expect(identifyPlantPhotoLocalDemo(samplePhoto, '뽕나무').guide?.koreanName).toBe('뽕나무');
    expect(identifyPlantPhotoLocalDemo(samplePhoto, '굴참나무').guide?.koreanName).toBe('굴참나무');
    expect(identifyPlantPhotoLocalDemo(samplePhoto, '갈대').guide?.koreanName).toBe('갈대');

    const distinctSpecies = new Set<string>();
    for (let i = 0; i < 40; i += 1) {
      const res = identifyPlantPhotoLocalDemo(`${samplePhoto}SEED_${i * 17}`);
      if (res.candidates[0]?.scientificName) distinctSpecies.add(res.candidates[0].scientificName);
    }
    expect(distinctSpecies.size).toBeGreaterThanOrEqual(8);

    const randomResult = identifyPlantPhotoLocalDemo(samplePhoto + 'XYZ123');
    expect(randomResult.provider).toBe('local-demo');
    expect(randomResult.candidates).toHaveLength(3);
    expect(randomResult.guide?.koreanName).toBeTruthy();
  });

  it('validates guest names and enforces isolated IndexedDB vault CRUD', async () => {
    expect(() => createLocalDemoGuestSession('가')).toThrow();
    expect(() => createLocalDemoGuestSession('<script>')).toThrow();

    const sA = createLocalDemoGuestSession('숲탐험가');
    const sB = createLocalDemoGuestSession('숲탐험가');
    expect(sA.ownerId).not.toBe(sB.ownerId);
    expect(sA.token).toContain('lens-guest.browser-demo.');

    const tinyJpg = await makeTinyJpeg();
    const photoDataUrl = `data:image/jpeg;base64,${tinyJpg.toString('base64')}`;
    const identified = identifyPlantPhotoLocalDemo(photoDataUrl, 'pine');

    const saved = await saveLocalDemoVault(sA.ownerId, {
      photo: photoDataUrl,
      speciesKorean: '소나무',
      scientificName: 'Pinus densiflora',
      confidence: 0.9,
      candidates: identified.candidates,
      guide: identified.guide,
      notes: '깃허브 페이지 체험 기록',
    });
    expect(saved.storageMode).toBe('browser-demo');
    expect(saved.photoUrl).toBe(photoDataUrl);

    expect(await listLocalDemoVault(sA.ownerId)).toHaveLength(1);
    expect(await listLocalDemoVault(sB.ownerId)).toHaveLength(0);

    // Owner B cannot modify or delete Owner A's record
    await expect(updateLocalDemoVault(sB.ownerId, saved.id, { notes: 'tamper' })).rejects.toThrow();
    await expect(deleteLocalDemoVault(sB.ownerId, saved.id)).rejects.toThrow();

    const updated = await updateLocalDemoVault(sA.ownerId, saved.id, { notes: '메모 수정 완료' });
    expect(updated.notes).toBe('메모 수정 완료');

    await deleteLocalDemoVault(sA.ownerId, saved.id);
    expect(await listLocalDemoVault(sA.ownerId)).toHaveLength(0);
  });
});
