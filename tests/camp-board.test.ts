import 'fake-indexeddb/auto';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { afterEach, describe, expect, it } from 'vitest';
import {
  CAMP_CODE_RE,
  CAMP_MISSIONS,
  CAMP_SESSION_MINUTES,
  CAMP_TEAM_NAME_POOL,
  CAMP_TEMPLATES,
  PRESET_CAMP_BOARDS,
  buildCampTeamNames,
  containsPersonalContact,
  generateSuggestedCampCode,
  normalizeCampCode,
  type CampCard,
} from '../src/lib/lens/camp-contract';
import { computeCampMissionProgress } from '../src/lib/lens/camp-progress';
import {
  buildCampBackupPayload,
  buildStudioBackupFromCamp,
  importCampBackupCards,
  parseCampBackupJson,
  prepareStudioBackupFromCamp,
  PRESENTATION_SECONDS,
  resolveSlideDeck,
  serializeCampBackup,
  serializeStudioBackup,
} from '../src/lib/lens/camp-export';
import { parseBackup } from '../src/lib/domain';
import { readLibrary, restoreLibrary } from '../src/lib/storage';
import { CampApiError, isRetryableCampNetworkError } from '../src/lib/lens/camp-client';
import {
  enqueuePendingCampCard,
  flushPendingCampCards,
  listPendingCampCards,
  removePendingCampCard,
} from '../src/lib/lens/camp-offline-queue';
import {
  addDemoCampComment,
  createDemoCampBoard,
  createDemoCampCard,
  deleteDemoCampCard,
  loadDemoCampBoard,
  moderateDemoCampCard,
  toggleDemoCampReaction,
  verifyDemoTeacherPin,
} from '../src/lib/lens/camp-demo-store';
import { createGateway } from '../server/gateway.mjs';
import { sanitizePhoto } from '../server/photo.mjs';
import { LensCampStore } from '../server/camp-store.mjs';
import { QuotaLedger } from '../server/quota.mjs';
import { LensVaultStore } from '../server/vault-store.mjs';

const tempDirs: string[] = [];
function makeDir() {
  const d = mkdtempSync(path.join(tmpdir(), 'nl2-camp-test-'));
  tempDirs.push(d);
  return d;
}

afterEach(() => {
  while (tempDirs.length) {
    const d = tempDirs.pop();
    if (d) rmSync(d, { recursive: true, force: true });
  }
});

async function makeExifLadenJpegDataUrl() {
  const buf = await sharp({
    create: { width: 80, height: 80, channels: 3, background: { r: 24, g: 150, b: 78 } },
  })
    .withMetadata({
      exif: {
        IFD0: { ImageDescription: 'Secret-GPS-Camp-Test', Make: 'PhoneTest' },
      },
    })
    .jpeg({ quality: 82 })
    .toBuffer();
  return `data:image/jpeg;base64,${buf.toString('base64')}`;
}

describe('camp-contract & minor privacy guards', () => {
  it('normalizes class codes and detects personal contact info (phone/email/id) while allowing botanical text', () => {
    expect(normalizeCampCode('  nl-kids-01!! ')).toBe('NL-KIDS-01');
    expect(containsPersonalContact('연락처 010-1234-5678로 문자 주세요')).toBe(true);
    expect(containsPersonalContact('메일은 kid@example.com 입니다')).toBe(true);
    expect(containsPersonalContact('02-345-6789 사무실')).toBe(true);
    expect(containsPersonalContact('단풍나무 잎 갈래 7개와 2026-06-07 자연캠프 기록')).toBe(false);
    expect(PRESET_CAMP_BOARDS.map((b) => b.classCode)).toEqual(['NL-KIDS-01', 'NL-FIELD-01', 'GREEN-07']);
  });
});

describe('camp-demo-store IndexedDB Padlet engine', () => {
  it('seeds preset camp boards, creates rooms/cards, toggles reactions, adds comments, moderates and deletes securely', async () => {
    const initial = await loadDemoCampBoard('NL-KIDS-01', 'guest:a');
    expect(initial.board.title).toContain('초등');
    expect(initial.cards.length).toBeGreaterThanOrEqual(3);

    const createdRoom = await createDemoCampBoard(
      {
        classCode: 'FOREST-99',
        title: '안성 오흥리 주말 가족반',
        location: '오흥리 생태터',
        template: 'field-expedition',
        teacherPin: '4820',
      },
      'guest:teacher',
    );
    expect(createdRoom.board.classCode).toBe('FOREST-99');
    expect(await verifyDemoTeacherPin('FOREST-99', '4820')).toBe(true);
    expect(await verifyDemoTeacherPin('FOREST-99', '0000')).toBe(false);

    const photo = await makeExifLadenJpegDataUrl();
    const card = await createDemoCampCard(
      'FOREST-99',
      {
        photo,
        teamName: '1조 소나무',
        missionId: 'leaf-shape',
        speciesKorean: '단풍나무',
        scientificName: 'Acer palmatum',
        note: '나뭇잎이 손바닥 모양이에요',
        oneWord: '#손바닥잎',
      },
      { id: 'guest:kid-1', displayName: '하늘' },
    );

    // Toggle reaction on & off
    const reacted = await toggleDemoCampReaction(card.id, 'guest:kid-2', 'sprout');
    expect(reacted.reactions.sprout).toBe(1);
    expect(reacted.myReactions).toEqual(['sprout']);
    const unreacted = await toggleDemoCampReaction(card.id, 'guest:kid-2', 'sprout');
    expect(unreacted.reactions.sprout).toBe(0);

    // Comment blocks unsafe/personal text
    await expect(addDemoCampComment(card.id, { id: 'guest:kid-2', displayName: '바다' }, '먹어도 되나요?')).rejects.toThrow();
    await expect(
      addDemoCampComment(card.id, { id: 'guest:kid-2', displayName: '바다' }, '전화번호 010-9876-5432'),
    ).rejects.toThrow();

    const commented = await addDemoCampComment(card.id, { id: 'guest:kid-2', displayName: '바다' }, '색이 정말 곱네요!');
    expect(commented.comments).toHaveLength(1);

    // Wrong teacher PIN cannot moderate; right PIN can pin & hide
    await expect(moderateDemoCampCard(card.id, { teacherPin: '9999', pinned: true })).rejects.toThrow();
    const pinned = await moderateDemoCampCard(card.id, { teacherPin: '4820', pinned: true, hidden: true });
    expect(pinned.pinned).toBe(true);
    expect(pinned.hidden).toBe(true);

    // Public load hides hidden card, teacher load reveals it
    expect((await loadDemoCampBoard('FOREST-99', 'guest:kid-2', false)).cards).toHaveLength(0);
    expect((await loadDemoCampBoard('FOREST-99', 'guest:teacher', true, '4820')).cards).toHaveLength(1);

    // Non-owner without PIN cannot delete
    await expect(deleteDemoCampCard(card.id, { actorId: 'guest:kid-2' })).rejects.toThrow();
    await deleteDemoCampCard(card.id, { actorId: 'guest:kid-1' });
    expect((await loadDemoCampBoard('FOREST-99', 'guest:teacher', true, '4820')).cards).toHaveLength(0);
  });
});

describe('Server gateway /lens/camp/* routes (SQLite + EXIF scrub + RBAC)', () => {
  it('supports camp board reads, EXIF-stripped photo posts, reactions, comments, and strict teacher PIN moderation/deletion', async () => {
    const dir = makeDir();
    const ledger = new QuotaLedger(':memory:');
    const vault = new LensVaultStore(dir, { guestSecret: 'camp-gateway-secret-0123456789abcdef' });
    const camp = new LensCampStore(dir);
    const origin = 'http://127.0.0.1:3155';

    const gw = createGateway(
      {
        enabled: true,
        origins: [origin],
        keys: { plant: 'secret' },
        policyUrl: 'https://example.org/policy',
        demoIdentify: true,
        guestNameAuthEnabled: true,
      },
      { authenticate: async () => null, ledger, vault, camp },
    );

    try {
      const capRes = await gw(new Request('http://gw.test/lens/capabilities', { headers: { Origin: origin } }));
      expect((await capRes.json()).campBoard).toBe(true);

      const boardRes = await gw(
        new Request('http://gw.test/lens/camp/boards/NL-KIDS-01', { headers: { Origin: origin } }),
      );
      expect(boardRes.status).toBe(200);
      const boardJson = await boardRes.json();
      expect(boardJson.board.classCode).toBe('NL-KIDS-01');
      expect(boardJson.cards.length).toBeGreaterThanOrEqual(3);

      const kidA = await (
        await gw(
          new Request('http://gw.test/lens/session/guest', {
            method: 'POST',
            headers: { Origin: origin, 'Content-Type': 'application/json' },
            body: JSON.stringify({ displayName: '별이' }),
          }),
        )
      ).json();
      const kidB = await (
        await gw(
          new Request('http://gw.test/lens/session/guest', {
            method: 'POST',
            headers: { Origin: origin, 'Content-Type': 'application/json' },
            body: JSON.stringify({ displayName: '솔이' }),
          }),
        )
      ).json();

      // Upload card with EXIF metadata -> gateway sanitize strips EXIF before storing on disk
      const exifPhoto = await makeExifLadenJpegDataUrl();
      const postRes = await gw(
        new Request('http://gw.test/lens/camp/boards/NL-KIDS-01/cards', {
          method: 'POST',
          headers: {
            Origin: origin,
            'Content-Type': 'application/json',
            Authorization: `Bearer ${kidA.token}`,
          },
          body: JSON.stringify({
            photo: exifPhoto,
            teamName: '1조 소나무',
            missionId: 'forest-scent',
            speciesKorean: '소나무',
            scientificName: 'Pinus densiflora',
            note: '두 가닥 솔잎이 나란히 있어요.',
            oneWord: '#솔내음',
          }),
        }),
      );
      expect(postRes.status).toBe(201);
      const { card } = await postRes.json();
      expect(card.photoUrl).toMatch(/^\/lens\/camp\/photo\/[0-9a-f-]+$/);

      // Verify stored photo exists and EXIF stripped!
      const photoRes = await gw(
        new Request(`http://gw.test${card.photoUrl}`, { headers: { Origin: origin } }),
      );
      expect(photoRes.status).toBe(200);
      const storedBytes = Buffer.from(await photoRes.arrayBuffer());
      const meta = await sharp(storedBytes).metadata();
      expect(meta.exif).toBeUndefined();

      // Reject forbidden safety wording & personal contact in card & comments
      const unsafeCard = await gw(
        new Request('http://gw.test/lens/camp/boards/NL-KIDS-01/cards', {
          method: 'POST',
          headers: {
            Origin: origin,
            'Content-Type': 'application/json',
            Authorization: `Bearer ${kidA.token}`,
          },
          body: JSON.stringify({
            photo: '/lens-plants/maple.jpg',
            teamName: '1조 소나무',
            missionId: 'leaf-shape',
            speciesKorean: '단풍나무',
            scientificName: 'Acer palmatum',
            note: '끓여 마시면 약효가 좋아요',
            oneWord: '#위험',
          }),
        }),
      );
      expect(unsafeCard.status).toBe(400);

      // React + comment by kidB
      const reactRes = await gw(
        new Request(`http://gw.test/lens/camp/cards/${card.id}/react`, {
          method: 'POST',
          headers: {
            Origin: origin,
            'Content-Type': 'application/json',
            Authorization: `Bearer ${kidB.token}`,
          },
          body: JSON.stringify({ reaction: 'heart' }),
        }),
      );
      expect(reactRes.status).toBe(200);
      expect((await reactRes.json()).card.reactions.heart).toBe(1);

      const badComment = await gw(
        new Request(`http://gw.test/lens/camp/cards/${card.id}/comments`, {
          method: 'POST',
          headers: {
            Origin: origin,
            'Content-Type': 'application/json',
            Authorization: `Bearer ${kidB.token}`,
          },
          body: JSON.stringify({ text: '문의 test@example.com' }),
        }),
      );
      expect(badComment.status).toBe(400);

      // Other student cannot delete kidA's card
      const forbiddenDel = await gw(
        new Request(`http://gw.test/lens/camp/cards/${card.id}/delete`, {
          method: 'POST',
          headers: {
            Origin: origin,
            'Content-Type': 'application/json',
            Authorization: `Bearer ${kidB.token}`,
          },
          body: JSON.stringify({}),
        }),
      );
      expect(forbiddenDel.status).toBe(403);

      // Wrong PIN moderation rejected with 403; correct preset PIN (2026) succeeds
      const badMod = await gw(
        new Request(`http://gw.test/lens/camp/cards/${card.id}/moderate`, {
          method: 'PATCH',
          headers: { Origin: origin, 'Content-Type': 'application/json' },
          body: JSON.stringify({ teacherPin: '9999', pinned: true }),
        }),
      );
      expect(badMod.status).toBe(403);

      const goodMod = await gw(
        new Request(`http://gw.test/lens/camp/cards/${card.id}/moderate`, {
          method: 'PATCH',
          headers: { Origin: origin, 'Content-Type': 'application/json' },
          body: JSON.stringify({ teacherPin: '2026', pinned: true }),
        }),
      );
      expect(goodMod.status).toBe(200);
      expect((await goodMod.json()).card.pinned).toBe(true);

      // Delete with teacher PIN deletes DB row AND photo file
      const teacherDel = await gw(
        new Request(`http://gw.test/lens/camp/cards/${card.id}/delete`, {
          method: 'POST',
          headers: { Origin: origin, 'Content-Type': 'application/json' },
          body: JSON.stringify({ teacherPin: '2026' }),
        }),
      );
      expect(teacherDel.status).toBe(200);

      const photoAfterDel = await gw(
        new Request(`http://gw.test${card.photoUrl}`, { headers: { Origin: origin } }),
      );
      expect(photoAfterDel.status).toBe(404);

      // Custom teams creation & safety/privacy validation via gateway POST /lens/camp/boards
      const customBoardRes = await gw(
        new Request('http://gw.test/lens/camp/boards', {
          method: 'POST',
          headers: {
            Origin: origin,
            'Content-Type': 'application/json',
            Authorization: `Bearer ${kidA.token}`,
          },
          body: JSON.stringify({
            classCode: 'FIELD-CUSTOM-1',
            title: '오흥리 M2 맞춤 모둠방',
            location: '안성 오흥리 숲길',
            template: 'field-expedition',
            teams: ['숲길 1반', '물길 2반', '하늘 3반'],
            teacherPin: '4820',
          }),
        }),
      );
      expect(customBoardRes.status).toBe(201);
      const customBoardJson = await customBoardRes.json();
      expect(customBoardJson.board.teams).toEqual(['숲길 1반', '물길 2반', '하늘 3반']);

      const unsafeTeamBoardRes = await gw(
        new Request('http://gw.test/lens/camp/boards', {
          method: 'POST',
          headers: {
            Origin: origin,
            'Content-Type': 'application/json',
            Authorization: `Bearer ${kidA.token}`,
          },
          body: JSON.stringify({
            classCode: 'BAD-TEAM-01',
            title: '금지 팀명 테스트',
            location: '안성 오흥리',
            template: 'children-play',
            teams: ['010-1234-5678 연락팀'],
            teacherPin: '4820',
          }),
        }),
      );
      expect(unsafeTeamBoardRes.status).toBe(400);

      const claimTeamBoardRes = await gw(
        new Request('http://gw.test/lens/camp/boards', {
          method: 'POST',
          headers: {
            Origin: origin,
            'Content-Type': 'application/json',
            Authorization: `Bearer ${kidA.token}`,
          },
          body: JSON.stringify({
            classCode: 'BAD-TEAM-02',
            title: '금지 문구 팀명 테스트',
            location: '안성 오흥리',
            template: 'children-play',
            teams: ['식용 가능 탐색반'],
            teacherPin: '4820',
          }),
        }),
      );
      expect(claimTeamBoardRes.status).toBe(400);
    } finally {
      ledger.close();
      vault.close();
      camp.close();
    }
  });
});

function makeMockCard(overrides: Partial<CampCard>): CampCard {
  return {
    id: 'card-1',
    classCode: 'NL-KIDS-01',
    authorOwnerId: 'guest:kid-1',
    authorName: '하늘',
    teamName: '1조 소나무',
    missionId: 'leaf-shape',
    speciesKorean: '단풍나무',
    scientificName: 'Acer palmatum',
    photoUrl: '/lens-plants/maple.jpg',
    note: '잎이 멋져요',
    oneWord: '#단풍',
    reactions: { sprout: 0, eye: 0, sparkle: 0, heart: 0 },
    myReactions: [],
    pinned: false,
    hidden: false,
    comments: [],
    storageMode: 'browser-demo',
    createdAt: '2026-06-07T01:00:00.000Z',
    updatedAt: '2026-06-07T01:00:00.000Z',
    ...overrides,
  };
}

describe('M2 camp team builders, templates, and mission progress dashboard', () => {
  it('exposes 15-minute session metadata and builds clamped or custom NFC camp team names', () => {
    expect(CAMP_SESSION_MINUTES).toBe(15);
    expect(CAMP_TEAM_NAME_POOL).toHaveLength(8);
    expect(CAMP_TEMPLATES['children-play'].recommendedTeamCount).toBe(5);
    expect(CAMP_TEMPLATES['children-play'].guideSteps).toHaveLength(3);
    expect(CAMP_TEMPLATES['field-expedition'].recommendedTeamCount).toBe(4);
    expect(CAMP_TEMPLATES['field-expedition'].codePrefix).toBe('FIELD');

    expect(buildCampTeamNames(3)).toEqual(['1조 소나무', '2조 단풍', '3조 민들레']);
    expect(buildCampTeamNames(1)).toEqual(['1조 소나무', '2조 단풍']);
    expect(buildCampTeamNames(12)).toHaveLength(8);

    const nfd = '소나무조';
    expect(buildCampTeamNames(4, ` 별조, 달조\n별조 , ${nfd} `)).toEqual(['별조', '달조', '소나무조']);

    const manyCsv = Array.from({ length: 10 }, (_, i) => `모둠${i + 1}`).join(', ');
    expect(buildCampTeamNames(5, manyCsv)).toHaveLength(8);

    const kidsCode = generateSuggestedCampCode('children-play', 'summer-camp-1');
    const fieldCode = generateSuggestedCampCode('field-expedition', 'forest-walk');
    expect(kidsCode).toMatch(/^KIDS-[A-Z0-9]{6}$/);
    expect(fieldCode).toMatch(/^FIELD-[A-Z0-9]{6}$/);
    expect(generateSuggestedCampCode('children-play')).toMatch(/^KIDS-[A-HJ-NP-Z2-9]{6}$/);
    expect(CAMP_CODE_RE.test(kidsCode)).toBe(true);
    expect(CAMP_CODE_RE.test(fieldCode)).toBe(true);
  });

  it('computes team × 5-sense sticker dashboard accurately while excluding hidden cards', () => {
    const teams = ['1조 소나무', '2조 단풍'];
    const cards: CampCard[] = [
      makeMockCard({ id: 'c1', teamName: '1조 소나무', missionId: 'leaf-shape', speciesKorean: '단풍나무', createdAt: '2026-06-07T01:00:00.000Z' }),
      makeMockCard({ id: 'c2', teamName: '1조 소나무', missionId: 'leaf-shape', speciesKorean: '은행나무', createdAt: '2026-06-07T02:00:00.000Z' }),
      makeMockCard({ id: 'c3', teamName: '1조 소나무', missionId: 'forest-scent', speciesKorean: '소나무' }),
      makeMockCard({ id: 'c4', teamName: '1조 소나무', missionId: 'nature-sound', speciesKorean: '민들레' }),
      makeMockCard({ id: 'c5', teamName: '1조 소나무', missionId: 'bark-soil', speciesKorean: '참나무' }),
      makeMockCard({ id: 'c6', teamName: '1조 소나무', missionId: 'coast-water', speciesKorean: '갈대' }),
      // Hidden card in 2조 must NOT count toward dashboard progress
      makeMockCard({ id: 'c7', teamName: '2조 단풍', missionId: 'leaf-shape', speciesKorean: '숨긴식물', hidden: true }),
      makeMockCard({ id: 'c8', teamName: '2조 단풍', missionId: 'forest-scent', speciesKorean: '산딸기' }),
    ];

    const summary = computeCampMissionProgress(teams, CAMP_MISSIONS, cards);
    expect(summary.totalCards).toBe(7);
    expect(summary.totalSlots).toBe(10);
    expect(summary.completedSlots).toBe(6);
    expect(summary.completionPercent).toBe(60);
    expect(summary.completedMissionIds).toEqual([
      'leaf-shape',
      'forest-scent',
      'nature-sound',
      'bark-soil',
      'coast-water',
    ]);
    expect(summary.remainingMissionIds).toEqual([]);
    expect(summary.recommendedMissionId).toBe('nature-sound');

    const partial = computeCampMissionProgress(
      teams,
      CAMP_MISSIONS,
      cards.filter((c) => c.missionId !== 'coast-water'),
    );
    expect(partial.remainingMissionIds).toEqual(['coast-water']);
    expect(partial.recommendedMissionId).toBe('coast-water');

    const row1 = summary.rows[0];
    expect(row1.teamName).toBe('1조 소나무');
    expect(row1.completedCount).toBe(5);
    expect(row1.totalCards).toBe(6);
    expect(row1.allDone).toBe(true);
    expect(row1.nextMissionId).toBeNull();
    expect(row1.cells[0]).toEqual({
      missionId: 'leaf-shape',
      count: 2,
      completed: true,
      latestSpecies: '은행나무',
    });

    const row2 = summary.rows[1];
    expect(row2.teamName).toBe('2조 단풍');
    expect(row2.completedCount).toBe(1);
    expect(row2.totalCards).toBe(1);
    expect(row2.allDone).toBe(false);
    expect(row2.nextMissionId).toBe('leaf-shape');
    expect(row2.cells[0]).toEqual({
      missionId: 'leaf-shape',
      count: 0,
      completed: false,
      latestSpecies: null,
    });
  });

  it('supports custom team creation and rejects unsafe or PII team names in camp-demo-store', async () => {
    const custom = await createDemoCampBoard(
      {
        classCode: 'CUSTOM-M2',
        title: '어린이 3모둠 체험방',
        location: '안성 오흥리',
        template: 'children-play',
        teams: ['숲길 1반', '물길 2반', '하늘 3반'],
        teacherPin: '2468',
      },
      'guest:teacher',
    );
    expect(custom.board.teams).toEqual(['숲길 1반', '물길 2반', '하늘 3반']);

    await expect(
      createDemoCampBoard({
        classCode: 'CUSTOM-PII',
        title: '개인정보 팀 테스트',
        teams: ['연락 010-1234-5678'],
        teacherPin: '2468',
      }),
    ).rejects.toThrow();

    await expect(
      createDemoCampBoard({
        classCode: 'CUSTOM-SAFE',
        title: '안전 필터 팀 테스트',
        teams: ['식용 가능 반'],
        teacherPin: '2468',
      }),
    ).rejects.toThrow();
  });
});

describe('M3 camp presentation deck, backup export/validation, and idempotent restore', () => {
  it('rolls back both the row and photo if a restored card cannot be returned, then accepts a retry', async () => {
    const dir = makeDir();
    const camp = new LensCampStore(dir);
    try {
      const restoredId = crypto.randomUUID();
      const jpegBuffer = await sharp({ create: { width: 8, height: 8, channels: 3, background: 'green' } }).jpeg().toBuffer();
      const input = {
        restoredId,
        classCode: 'NL-KIDS-01',
        actor: { id: 'guest:participant', displayName: '탐험가' },
        teamName: '소나무', missionId: 'leaf-shape', speciesKorean: '소나무', scientificName: 'Pinus densiflora',
        note: '숲 사진', jpegBuffer,
      };
      // An invalid response field must not leave a committed ID with a missing photo.
      expect(() => camp.createCard({ ...input, speciesKorean: '' })).toThrow();
      expect(readdirSync(path.join(dir, 'camp-photos'))).not.toContain(`${restoredId}.jpg`);
      expect(camp.createCard(input).id).toBe(restoredId);
      expect(camp.readPhoto(restoredId)).toEqual(jpegBuffer);
    } finally {
      camp.close();
    }
  });

  it('builds presentation slide deck excluding hidden cards and sorting pinned-first newest-first', () => {
    expect(PRESENTATION_SECONDS).toBe(60);
    const cards: CampCard[] = [
      makeMockCard({ id: 's1', pinned: false, createdAt: '2026-06-07T01:00:00.000Z', teamName: '1조 소나무', missionId: 'leaf-shape' }),
      makeMockCard({ id: 's2', pinned: true, createdAt: '2026-06-07T00:30:00.000Z', teamName: '2조 단풍', missionId: 'forest-scent' }),
      makeMockCard({ id: 's3', pinned: false, createdAt: '2026-06-07T03:00:00.000Z', teamName: '1조 소나무', missionId: 'forest-scent' }),
      makeMockCard({ id: 's4', hidden: true, pinned: true, createdAt: '2026-06-07T04:00:00.000Z', teamName: '1조 소나무', missionId: 'leaf-shape' }),
    ];

    expect(resolveSlideDeck(cards).map((c) => c.id)).toEqual(['s2', 's3', 's1']);
    expect(resolveSlideDeck(cards, { teamFilter: '1조 소나무', missionFilter: 'all' }).map((c) => c.id)).toEqual([
      's3',
      's1',
    ]);
    expect(resolveSlideDeck(cards, { teamFilter: 'all', missionFilter: 'forest-scent' }).map((c) => c.id)).toEqual([
      's2',
      's3',
    ]);
  });

  it('serializes and parses camp board JSON backups while blocking unsafe claims, PII, and dangerous photo URIs', async () => {
    const initial = await loadDemoCampBoard('NL-KIDS-01', 'guest:presenter');
    const hiddenInjected: CampCard[] = [
      ...initial.cards,
      makeMockCard({ id: 'hidden-card', hidden: true, note: '숨겨진 카드는 백업에서 제외돼요' }),
    ];

    const payload = buildCampBackupPayload(initial.board, hiddenInjected, {
      now: new Date('2026-06-07T06:00:00.000Z'),
    });
    expect(payload.cards.some((c) => c.id === 'hidden-card')).toBe(false);
    expect(payload.cards.length).toBe(initial.cards.length);

    const serialized = serializeCampBackup(payload);
    expect(serialized.filename).toBe('nature-lens-camp-NL-KIDS-01-2026-06-07.json');
    const roundtripped = parseCampBackupJson(serialized.json);
    expect(roundtripped.board.classCode).toBe('NL-KIDS-01');
    expect(roundtripped.cards).toHaveLength(initial.cards.length);

    // Block forbidden medical/edible claim
    const claimTampered = structuredClone(payload);
    claimTampered.cards[0].note = '끓여 먹으면 좋아요';
    expect(() => parseCampBackupJson(JSON.stringify(claimTampered))).toThrow(/식용·약용·독성/);

    // Block personal contact info (phone / email)
    const phoneTampered = structuredClone(payload);
    phoneTampered.cards[0].note = '전화번호 010-1234-5678로 연락 주세요';
    expect(() => parseCampBackupJson(JSON.stringify(phoneTampered))).toThrow(/개인정보/);

    const emailTampered = structuredClone(payload);
    emailTampered.cards[0].note = '문의는 kid@example.com 입니다';
    expect(() => parseCampBackupJson(JSON.stringify(emailTampered))).toThrow(/개인정보/);

    // Block SVG data URI, external HTTP URL, and javascript URI
    for (const dangerousUrl of [
      'data:image/svg+xml;base64,PHN2Zz4=',
      'https://evil.example/a.jpg',
      'javascript:alert(1)',
    ]) {
      const photoTampered = JSON.parse(serialized.json);
      photoTampered.cards[0].photoUrl = dangerousUrl;
      expect(() => parseCampBackupJson(JSON.stringify(photoTampered))).toThrow();
    }
  });

  it('imports backup cards into demo board idempotently without duplicating existing entries', async () => {
    const source = await loadDemoCampBoard('NL-KIDS-01', 'guest:teacher');
    const payload = buildCampBackupPayload(source.board, source.cards);
    const twin = { ...payload.cards[0], id: crypto.randomUUID(), photoUrl: '/lens-plants/pine.jpg' };
    payload.cards.push(twin);


    await createDemoCampBoard(
      {
        classCode: 'RESTORE-M3',
        title: '복원 테스트 방',
        location: '안성 오흥리',
        template: 'field-expedition',
        teacherPin: '1234',
      },
      'guest:teacher',
    );

    const session = {
      mode: 'guest-name' as const,
      ownerId: 'guest:restorer',
      displayName: '복원교사',
      token: 'demo-token',
    };

    const prefix = await importCampBackupCards({
      endpoint: null, targetClassCode: 'RESTORE-M3', existingCards: [], session,
      backup: { ...payload, cards: payload.cards.slice(0, 1) },
    });
    expect(prefix).toEqual({ imported: 1, skipped: 0 });

    const first = await importCampBackupCards({
      endpoint: null,
      targetClassCode: 'RESTORE-M3',
      existingCards: [],
      backup: payload,
      session,
    });
    expect(first).toEqual({ imported: payload.cards.length - 1, skipped: 1 });

    const afterFirst = await loadDemoCampBoard('RESTORE-M3', session.ownerId);
    expect(afterFirst.cards).toHaveLength(payload.cards.length);

    const second = await importCampBackupCards({
      endpoint: null,
      targetClassCode: 'RESTORE-M3',
      existingCards: afterFirst.cards,
      backup: payload,
      session,
    });
    expect(second.imported).toBe(0);
    expect(second.skipped).toBe(payload.cards.length);

    // A retry may have an incomplete response from the last run. The store protects
    // the committed prefix even when the caller has no cards loaded.
    const retry = await importCampBackupCards({
      endpoint: null, targetClassCode: 'RESTORE-M3', existingCards: [], backup: payload, session,
    });
    expect(retry).toEqual({ imported: 0, skipped: payload.cards.length });
    const updated = await loadDemoCampBoard('RESTORE-M3', session.ownerId);
    expect(updated.cards.filter((card) => card.note === twin.note).map((card) => card.photoUrl).sort())
      .toEqual([payload.cards[0].photoUrl, twin.photoUrl].sort());
  });
});

describe('M4 offline pendingSync queue for forest/tidal shadow zones', () => {
  it('queues valid drafts offline, blocks unsafe/PII drafts immediately, deduplicates idempotently, and flushes safely when back online', async () => {
    expect(isRetryableCampNetworkError(new CampApiError('bad input', 400))).toBe(false);
    expect(isRetryableCampNetworkError(new CampApiError('unavailable', 503))).toBe(true);
    expect(isRetryableCampNetworkError(new TypeError('Failed to fetch'))).toBe(true);

    await createDemoCampBoard(
      {
        classCode: 'SHADOW-M4',
        title: '안성 금수원 뒷산 음영 테스트',
        location: '금수원 뒷산',
        template: 'field-expedition',
        teacherPin: '2026',
      },
      'guest:teacher',
    );

    const session = {
      mode: 'guest-name' as const,
      ownerId: 'guest:hiker-1',
      displayName: '산길탐험',
      token: 'demo-token',
    };

    // Unsafe claim & PII must be blocked BEFORE queuing
    await expect(
      enqueuePendingCampCard(
        'SHADOW-M4',
        {
          photo: '/lens-plants/maple.jpg',
          teamName: '1조 소나무',
          missionId: 'leaf-shape',
          speciesKorean: '단풍나무',
          scientificName: 'Acer palmatum',
          note: '끓여 마시면 좋대요',
          oneWord: '#금지',
        },
        session,
      ),
    ).rejects.toThrow(/식용·약용·독성/);

    await expect(
      enqueuePendingCampCard(
        'SHADOW-M4',
        {
          photo: '/lens-plants/maple.jpg',
          teamName: '1조 소나무',
          missionId: 'leaf-shape',
          speciesKorean: '단풍나무',
          scientificName: 'Acer palmatum',
          note: '연락처 010-2222-3333',
          oneWord: '#개인정보',
        },
        session,
      ),
    ).rejects.toThrow(/개인정보/);

    const draft = {
      photo: '/lens-plants/maple.jpg',
      teamName: '1조 소나무',
      missionId: 'leaf-shape',
      speciesKorean: '굴참나무',
      scientificName: 'Quercus variabilis',
      note: '금수원 뒷산 음영지역에서 두꺼운 코르크 껍질을 찾았어요.',
      oneWord: '#코르크나무',
    };

    const queued = await enqueuePendingCampCard('SHADOW-M4', draft, session);
    // Identical redraft returns existing queued record without creating duplicate
    const queuedDup = await enqueuePendingCampCard('SHADOW-M4', draft, session);
    expect(queuedDup.id).toBe(queued.id);

    const pendingList = await listPendingCampCards('SHADOW-M4', session.ownerId);
    expect(pendingList).toHaveLength(1);

    // Transient network outage keeps item queued and records attempt + lastError
    const outageFlush = await flushPendingCampCards({
      endpoint: 'https://api.example.test',
      classCode: 'SHADOW-M4',
      session,
      createCardImpl: async () => {
        throw new TypeError('Failed to fetch');
      },
    });
    expect(outageFlush.uploaded).toBe(0);
    expect(outageFlush.remaining).toBe(1);
    const afterOutage = await listPendingCampCards('SHADOW-M4', session.ownerId);
    expect(afterOutage[0]?.attempts).toBe(1);
    expect(afterOutage[0]?.lastError).toContain('Failed to fetch');

    // Concurrent online flush invokes upload only once (in-flight lock)
    const [resA, resB] = await Promise.all([
      flushPendingCampCards({ endpoint: null, classCode: 'SHADOW-M4', session }),
      flushPendingCampCards({ endpoint: null, classCode: 'SHADOW-M4', session }),
    ]);
    expect(resA).toBe(resB);
    expect(resA.uploaded).toBe(1);
    expect(resA.remaining).toBe(0);

    const boardAfterSync = await loadDemoCampBoard('SHADOW-M4', session.ownerId);
    expect(boardAfterSync.cards).toHaveLength(1);
    expect(boardAfterSync.cards[0]?.speciesKorean).toBe('굴참나무');

    // Existing-card deduplication clears already uploaded pending entries without duplicating
    const alreadyExistsPending = await enqueuePendingCampCard('SHADOW-M4', draft, session);
    expect(alreadyExistsPending.id).toBeTruthy();
    const dedupFlush = await flushPendingCampCards({
      endpoint: null,
      classCode: 'SHADOW-M4',
      session,
      existingCards: boardAfterSync.cards,
    });
    expect(dedupFlush.uploaded).toBe(0);
    expect(dedupFlush.skippedDuplicates).toBe(1);
    expect(dedupFlush.remaining).toBe(0);
    expect((await loadDemoCampBoard('SHADOW-M4', session.ownerId)).cards).toHaveLength(1);

    // Manual removal removes queued item cleanly
    const removable = await enqueuePendingCampCard(
      'SHADOW-M4',
      {
        photo: '/lens-plants/pine.jpg',
        teamName: '2조 단풍',
        missionId: 'forest-scent',
        speciesKorean: '곰솔 (해송)',
        scientificName: 'Pinus thunbergii',
        note: '취소 테스트용 임시 카드',
        oneWord: '#취소',
      },
      session,
    );
    expect(await removePendingCampCard(removable.id, session.ownerId)).toBe(true);
    expect(await listPendingCampCards('SHADOW-M4', session.ownerId)).toHaveLength(0);
  });
});

describe('M5 security P2 hardening: obfuscated claims, board limits, and disk byte ceiling', () => {
  it('blocks obfuscated derivative safety claims and enforces 507 storage / 429 board ceilings on gateway', async () => {
    const dir = makeDir();
    const ledger = new QuotaLedger(':memory:');
    const vault = new LensVaultStore(dir, { guestSecret: 'm5-hardening-secret-0123456789abcdef' });
    const exifPhoto = await makeExifLadenJpegDataUrl();
    const sanitizedBytes = (await sanitizePhoto(exifPhoto)).byteLength;
    // Preset seeding inserts 3 preset boards; allow only 1 additional board and 1 uploaded photo
    const camp = new LensCampStore(dir, { maxTotalPhotoBytes: sanitizedBytes + 10, maxBoards: 4 });
    const origin = 'http://127.0.0.1:3155';

    const gw = createGateway(
      {
        enabled: true,
        origins: [origin],
        keys: { plant: 'secret' },
        policyUrl: 'https://example.org/policy',
        demoIdentify: true,
        guestNameAuthEnabled: true,
      },
      { authenticate: async () => null, ledger, vault, camp },
    );

    try {
      const user = await (
        await gw(
          new Request('http://gw.test/lens/session/guest', {
            method: 'POST',
            headers: { Origin: origin, 'Content-Type': 'application/json' },
            body: JSON.stringify({ displayName: '보안감사' }),
          }),
        )
      ).json();

      // Obfuscated derivative English word must be blocked (400)
      const obfuscatedCard = await gw(
        new Request('http://gw.test/lens/camp/boards/NL-KIDS-01/cards', {
          method: 'POST',
          headers: {
            Origin: origin,
            'Content-Type': 'application/json',
            Authorization: `Bearer ${user.token}`,
          },
          body: JSON.stringify({
            photo: '/lens-plants/maple.jpg',
            teamName: '1조 소나무',
            missionId: 'leaf-shape',
            speciesKorean: '단풍나무',
            scientificName: 'Acer palmatum',
            note: 'Watch out for t.o.x.i.c.i.t.y and e-d-i-b-i-l-i-t-y',
            oneWord: '#안전차단',
          }),
        }),
      );
      expect(obfuscatedCard.status).toBe(400);

      // First file upload succeeds within 3000 byte ceiling, second exceeds and returns 507
      const uploadOne = await gw(
        new Request('http://gw.test/lens/camp/boards/NL-KIDS-01/cards', {
          method: 'POST',
          headers: {
            Origin: origin,
            'Content-Type': 'application/json',
            Authorization: `Bearer ${user.token}`,
          },
          body: JSON.stringify({
            photo: exifPhoto,
            teamName: '1조 소나무',
            missionId: 'leaf-shape',
            speciesKorean: '소나무',
            scientificName: 'Pinus densiflora',
            note: '용량 1번 업로드',
            oneWord: '#첫번째',
          }),
        }),
      );
      expect(uploadOne.status).toBe(201);
      const firstBytes = camp.getStorageUsage().totalBytes;
      expect(firstBytes).toBeGreaterThan(0);

      // Re-instantiate or adjust tight cap below 2x photo size isn't needed if firstBytes * 2 > sanitizedBytes + 120
      const uploadTwo = await gw(
        new Request('http://gw.test/lens/camp/boards/NL-KIDS-01/cards', {
          method: 'POST',
          headers: {
            Origin: origin,
            'Content-Type': 'application/json',
            Authorization: `Bearer ${user.token}`,
          },
          body: JSON.stringify({
            photo: exifPhoto,
            teamName: '2조 단풍',
            missionId: 'forest-scent',
            speciesKorean: '단풍나무',
            scientificName: 'Acer palmatum',
            note: '용량 2번 초과 업로드',
            oneWord: '#용량초과',
          }),
        }),
      );
      expect(uploadTwo.status).toBe(507);

      // Creating 4th board succeeds, 5th exceeds maxBoards (4) and returns 429
      const boardOk = await gw(
        new Request('http://gw.test/lens/camp/boards', {
          method: 'POST',
          headers: {
            Origin: origin,
            'Content-Type': 'application/json',
            Authorization: `Bearer ${user.token}`,
          },
          body: JSON.stringify({
            classCode: 'CAP-OK-04',
            title: '4번째 허용 방',
            location: '안성 오흥리',
            template: 'children-play',
            teacherPin: '1234',
          }),
        }),
      );
      expect(boardOk.status).toBe(201);

      const boardBlocked = await gw(
        new Request('http://gw.test/lens/camp/boards', {
          method: 'POST',
          headers: {
            Origin: origin,
            'Content-Type': 'application/json',
            Authorization: `Bearer ${user.token}`,
          },
          body: JSON.stringify({
            classCode: 'CAP-NO-05',
            title: '5번째 초과 방',
            location: '안성 오흥리',
            template: 'children-play',
            teacherPin: '1234',
          }),
        }),
      );
      expect(boardBlocked.status).toBe(429);
    } finally {
      ledger.close();
      vault.close();
      camp.close();
    }
  });
});

describe('M6 camp-to-studio safe export and library bridge', () => {
  it('converts visible camp cards into a Studio Backup v1 draft collection passing parseBackup and respects 80-char collection names', async () => {
    const initial = await loadDemoCampBoard('NL-KIDS-01', 'guest:m6');
    const tinyJpegDataUrl = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA==';
    const dataUrlCards: CampCard[] = initial.cards.map((card, idx) => ({
      ...card,
      photoUrl: tinyJpegDataUrl,
      oneWord: idx === 0 ? '#첫발견' : card.oneWord,
    }));

    const longBoard = {
      ...initial.board,
      title: '아주긴자연캠프방제목'.repeat(10), // > 80 chars
    };
    expect(longBoard.title.length).toBeGreaterThan(80);

    const built = buildStudioBackupFromCamp(longBoard, dataUrlCards, {
      now: new Date('2026-06-07T08:00:00.000Z'),
    });

    expect(built.collectionId).toBe('camp-nl-kids-01');
    expect(built.collectionName.length).toBeLessThanOrEqual(80);
    expect(built.collectionName.endsWith('(NL-KIDS-01)')).toBe(true);
    expect(built.includedCount).toBe(dataUrlCards.length);
    expect(built.skippedHidden).toBe(0);
    expect(built.skippedUnsafe).toBe(0);

    const verified = parseBackup(JSON.stringify(built.backup));
    expect(verified.collections).toEqual([
      { id: 'camp-nl-kids-01', name: built.collectionName },
    ]);
    expect(verified.observations).toHaveLength(dataUrlCards.length);

    const firstObs = verified.observations[0];
    expect(firstObs.id.startsWith('camp-nl-kids-01-')).toBe(true);
    expect(firstObs.status).toBe('draft');
    expect(firstObs.consent).toBe(false);
    expect(firstObs.noPeople).toBe(false);
    expect(firstObs.aiAssisted).toBe(true);
    expect(firstObs.sessionId).toBe('camp-nl-kids-01');
    expect(firstObs.taxonGroup).toBe('plant');
    expect(firstObs.habitat).toBe(longBoard.location);
    expect(firstObs.notes).toContain('오늘의 한 단어');
    expect(firstObs.notes).toContain('기록자(임시 이름)');
  });

  it('filters out hidden cards, unsafe claims (including obfuscated words), and PII, and rejects dangerous photo URIs or unsafe board metadata', async () => {
    const initial = await loadDemoCampBoard('NL-KIDS-01', 'guest:m6');
    const tinyJpegDataUrl = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA==';

    const mixedCards: CampCard[] = [
      makeMockCard({
        id: 'safe-1',
        teamName: '1조 소나무',
        missionId: 'leaf-shape',
        speciesKorean: '단풍나무',
        photoUrl: tinyJpegDataUrl,
        note: '별 모양 잎맥이 선명해요.',
      }),
      makeMockCard({
        id: 'hidden-1',
        hidden: true,
        photoUrl: tinyJpegDataUrl,
        note: '숨김 카드는 출판 작업실로 가면 안 돼요.',
      }),
      makeMockCard({
        id: 'unsafe-obf',
        photoUrl: tinyJpegDataUrl,
        note: 'Check t.o.x.i.c.i.t.y carefully',
      }),
      makeMockCard({
        id: 'unsafe-ko',
        photoUrl: tinyJpegDataUrl,
        note: '잎을 달여서 먹어도 된다고 했어요',
      }),
      makeMockCard({
        id: 'unsafe-pii',
        photoUrl: tinyJpegDataUrl,
        note: '연락처 010-9876-5432 나 test@example.com 으로 주세요',
      }),
    ];

    const built = buildStudioBackupFromCamp(initial.board, mixedCards, {
      now: new Date('2026-06-07T08:00:00.000Z'),
    });

    expect(built.includedCount).toBe(1);
    expect(built.skippedHidden).toBe(1);
    expect(built.skippedUnsafe).toBe(3);
    expect(built.backup.observations.map((o) => o.id)).toEqual(['camp-nl-kids-01-safe-1']);

    // Board metadata with PII or forbidden claim throws
    expect(() =>
      buildStudioBackupFromCamp(
        { ...initial.board, title: '문의 010-1234-5678 캠프' },
        [mixedCards[0]],
      ),
    ).toThrow(/안전|개인정보/);
    expect(() =>
      buildStudioBackupFromCamp(
        { ...initial.board, location: '약용 효능 테스트 숲' },
        [mixedCards[0]],
      ),
    ).toThrow(/안전|식용|개인정보/);

    // Disallowed photo URIs rejected in both prepareStudioBackupFromCamp and buildStudioBackupFromCamp
    for (const badUrl of [
      'https://evil.test/plant.jpg',
      'data:image/svg+xml;base64,PHN2Zz4=',
      '/lens-plants/../secret.png',
    ]) {
      const badCard = makeMockCard({ id: 'bad-url', photoUrl: badUrl, note: '정상 관찰 메모' });
      expect(() => buildStudioBackupFromCamp(initial.board, [badCard])).toThrow();
      await expect(
        prepareStudioBackupFromCamp(initial.board, [badCard], 'http://gw.test'),
      ).rejects.toThrow(/허용되지 않은 사진 경로/);
    }
  });

  it('converts static and server camp photos to portable Data URLs, serializes Studio JSON, and restores idempotently into Studio IndexedDB', async () => {
    const initial = await loadDemoCampBoard('NL-KIDS-01', 'guest:m6');
    const fakeBytes = Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]);
    const fetchedUrls: string[] = [];

    const mockFetch: typeof fetch = async (input) => {
      fetchedUrls.push(String(input));
      return new Response(fakeBytes, {
        status: 200,
        headers: { 'Content-Type': 'image/jpeg' },
      });
    };

    const reencodedDataUrl = 'data:image/jpeg;base64,/9j/2wBDAA==';
    const prepareCalls: string[] = [];
    const mockPrepare = async (file: File) => {
      prepareCalls.push(`${file.name}:${file.type}:${file.size}`);
      return reencodedDataUrl;
    };

    const mixedCards: CampCard[] = [
      makeMockCard({
        id: 'srv-1',
        photoUrl: '/lens/camp/photo/obs-photo-1',
        speciesKorean: '소나무',
        note: '솔방울이 송진 냄새를 풍겨요.',
      }),
      makeMockCard({
        id: 'static-2',
        photoUrl: '/lens-plants/maple.jpg',
        speciesKorean: '단풍나무',
        note: '붉은빛 일곱 갈래 잎을 찍었어요.',
      }),
      makeMockCard({
        id: 'hidden-3',
        hidden: true,
        photoUrl: '/lens-plants/pine.jpg',
        note: '숨긴 카드는 제외돼야 해요.',
      }),
    ];

    const prepared = await prepareStudioBackupFromCamp(
      initial.board,
      mixedCards,
      'https://camp.example.org',
      {
        now: new Date('2026-06-07T09:00:00.000Z'),
        fetchImpl: mockFetch,
        prepare: mockPrepare,
      },
    );

    expect(fetchedUrls).toEqual([
      'https://camp.example.org/lens/camp/photo/obs-photo-1',
      '/lens-plants/maple.jpg',
    ]);
    expect(prepareCalls).toHaveLength(2);
    expect(prepared.includedCount).toBe(2);
    expect(prepared.skippedHidden).toBe(1);
    expect(prepared.backup.observations.every((obs) => obs.photo === reencodedDataUrl)).toBe(true);

    const serialized = serializeStudioBackup(
      prepared.backup,
      initial.board.classCode,
      new Date('2026-06-07T09:00:00.000Z'),
    );
    expect(serialized.filename).toBe('nature-lens-studio-camp-NL-KIDS-01-2026-06-07.json');
    expect(serialized.observationCount).toBe(2);
    expect(parseBackup(serialized.json).observations).toHaveLength(2);

    // Idempotent restore into Studio storage (fake-indexeddb)
    const firstAdded = await restoreLibrary(prepared.backup);
    expect(firstAdded).toBe(2);
    const secondAdded = await restoreLibrary(prepared.backup);
    expect(secondAdded).toBe(0);

    const library = await readLibrary();
    const campObs = library.observations.filter((o) => o.sessionId === 'camp-nl-kids-01');
    expect(campObs).toHaveLength(2);
    expect(campObs.every((o) => o.status === 'draft' && o.consent === false && o.noPeople === false)).toBe(true);
  });

  it('M8 security & queue hardening: hides hidden photo, blocks PII displayName, locks brute-force PIN, skips permanent queue errors, normalizes NFC import dedup', async () => {
    const dir = makeDir();
    const ledger = new QuotaLedger(':memory:');
    const vault = new LensVaultStore(dir, { guestSecret: 'm8-camp-sec-secret-0123456789abcdef' });
    const camp = new LensCampStore(dir);
    const origin = 'http://127.0.0.1:3155';
    const dataPhoto = await makeExifLadenJpegDataUrl();

    try {
      const gw = createGateway(
        {
          enabled: true,
          origins: [origin],
          keys: { plant: 'dummy' },
          policyUrl: 'https://example.org/policy',
          demoIdentify: true,
          guestNameAuthEnabled: true,
        },
        { authenticate: async () => null, ledger, vault, camp, sanitize: sanitizePhoto },
      );

      // 1) Guest displayName with PII or safety claim rejected at issuance (400)
      for (const badName of ['민준010-1234-5678', 'kid@school.kr', '먹어도되는풀']) {
        const res = await gw(
          new Request('http://gw.test/lens/session/guest', {
            method: 'POST',
            headers: { Origin: origin, 'Content-Type': 'application/json' },
            body: JSON.stringify({ displayName: badName }),
          }),
        );
        expect(res.status).toBe(400);
      }

      const validUser = await (
        await gw(
          new Request('http://gw.test/lens/session/guest', {
            method: 'POST',
            headers: { Origin: origin, 'Content-Type': 'application/json' },
            body: JSON.stringify({ displayName: '오흥리탐험가' }),
          }),
        )
      ).json();

      // 2) Hidden card photo blocked (404) & visible photo serves CORP + no-store
      const postedRes = await gw(
        new Request('http://gw.test/lens/camp/boards/NL-KIDS-01/cards', {
          method: 'POST',
          headers: {
            Origin: origin,
            'Content-Type': 'application/json',
            Authorization: `Bearer ${validUser.token}`,
          },
          body: JSON.stringify({
            photo: dataPhoto,
            teamName: '1조 소나무',
            missionId: 'leaf-shape',
            speciesKorean: '소나무',
            scientificName: 'Pinus densiflora',
            note: '공개 사진 테스트 카드',
            oneWord: '#솔잎',
          }),
        }),
      );
      expect(postedRes.status).toBe(201);
      const { card } = await postedRes.json();

      const visiblePhoto = await gw(new Request(`http://gw.test${card.photoUrl}`, { headers: { Origin: origin } }));
      expect(visiblePhoto.status).toBe(200);
      expect(visiblePhoto.headers.get('cross-origin-resource-policy')).toBe('cross-origin');
      expect(visiblePhoto.headers.get('cache-control')).toBe('private, no-store');

      const hideRes = await gw(
        new Request(`http://gw.test/lens/camp/cards/${card.id}/moderate`, {
          method: 'PATCH',
          headers: { Origin: origin, 'Content-Type': 'application/json' },
          body: JSON.stringify({ teacherPin: '2026', hidden: true }),
        }),
      );
      expect(hideRes.status).toBe(200);

      const hiddenPhoto = await gw(new Request(`http://gw.test${card.photoUrl}`, { headers: { Origin: origin } }));
      expect(hiddenPhoto.status).toBe(404);

      // 3) Store-level displayName PII guard on card & comment
      expect(() =>
        camp.createCard({
          classCode: 'NL-KIDS-01',
          actor: { id: 'guest:bad', displayName: '연락01099998888' },
          teamName: '1조 소나무',
          missionId: 'leaf-shape',
          speciesKorean: '소나무',
          scientificName: 'Pinus densiflora',
          presetPhotoPath: '/lens-plants/pine.jpg',
          note: '이름 사각지대 차단 테스트',
        }),
      ).toThrow('personal-contact-blocked');

      // 4) Board-scoped brute-force lock after 8 wrong teacher PINs
      for (let i = 0; i < 8; i += 1) {
        const wrongPin = await gw(
          new Request('http://gw.test/lens/camp/boards/GREEN-07/teacher-view', {
            method: 'POST',
            headers: {
              Origin: origin,
              'Content-Type': 'application/json',
              'X-Forwarded-For': `198.51.100.${i + 1}`,
            },
            body: JSON.stringify({ teacherPin: '9999' }),
          }),
          { peerIp: `198.51.100.${i + 1}` },
        );
        expect(wrongPin.status).toBe(403);
      }
      const lockedRes = await gw(
        new Request('http://gw.test/lens/camp/boards/GREEN-07/teacher-view', {
          method: 'POST',
          headers: {
            Origin: origin,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ teacherPin: '2026' }),
        }),
        { peerIp: '198.51.100.250' },
      );
      expect(lockedRes.status).toBe(429);
      expect((await lockedRes.json()).error).toBe('teacher-pin-locked');

      for (const malformedCode of ['GREEN-07_', 'GREEN-07!', 'GREEN-07.']) {
        const invalidRes = await gw(
          new Request(`http://gw.test/lens/camp/boards/${encodeURIComponent(malformedCode)}/teacher-view`, {
            method: 'POST',
            headers: {
              Origin: origin,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ teacherPin: '2026' }),
          }),
          { peerIp: '198.51.100.251' },
        );
        expect(invalidRes.status).toBe(400);
        expect((await invalidRes.json()).error).toBe('invalid-request');
      }

      for (const normalizedVariant of ['green-07', 'GREEN-07%20']) {
        const stillLockedRes = await gw(
          new Request(`http://gw.test/lens/camp/boards/${normalizedVariant}/teacher-view`, {
            method: 'POST',
            headers: {
              Origin: origin,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ teacherPin: '2026' }),
          }),
          { peerIp: '198.51.100.252' },
        );
        expect(stillLockedRes.status).toBe(429);
        expect((await stillLockedRes.json()).error).toBe('teacher-pin-locked');
      }

      for (let i = 0; i < 9; i += 1) {
        const missingBoardRes = await gw(
          new Request('http://gw.test/lens/camp/boards/NO-SUCH-99/teacher-view', {
            method: 'POST',
            headers: {
              Origin: origin,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ teacherPin: '9999' }),
          }),
          { peerIp: `198.51.100.${180 + i}` },
        );
        expect(missingBoardRes.status).toBe(403);
        expect((await missingBoardRes.json()).error).toBe('teacher-pin-denied');
      }

      // 5) Offline queue marks 4xx as permanentError and skips auto-retry until includePermanent: true
      const permItem = await enqueuePendingCampCard(
        'NL-FIELD-01',
        {
          photo: '/lens-plants/maple.jpg',
          teamName: '2조 참나무',
          missionId: 'leaf-shape',
          speciesKorean: '단풍나무',
          scientificName: 'Acer palmatum',
          note: '영구 오류 분리 테스트',
          oneWord: '#단풍',
        },
        validUser,
      );
      const mockFail400 = async () => {
        throw new CampApiError('입력 검증 오류', 400);
      };
      const firstFlush = await flushPendingCampCards({
        endpoint: null,
        classCode: 'NL-FIELD-01',
        session: validUser,
        createCardImpl: mockFail400,
      });
      expect(firstFlush.failed).toBe(1);
      const queuedAfter = await listPendingCampCards('NL-FIELD-01', validUser.ownerId);
      expect(queuedAfter.find((q) => q.id === permItem.id)?.permanentError).toBe(true);

      let calledInAuto = 0;
      await flushPendingCampCards({
        endpoint: null,
        classCode: 'NL-FIELD-01',
        session: validUser,
        createCardImpl: async () => {
          calledInAuto += 1;
          return (await mockFail400()) as never;
        },
      });
      expect(calledInAuto).toBe(0);

      let calledInManual = 0;
      await flushPendingCampCards({
        endpoint: null,
        classCode: 'NL-FIELD-01',
        session: validUser,
        includePermanent: true,
        createCardImpl: async () => {
          calledInManual += 1;
          throw new CampApiError('여전히 오류', 400);
        },
      });
      expect(calledInManual).toBe(1);

      // 6) NFD vs NFC normalization idempotency in backup import
      const board = await loadDemoCampBoard('NL-KIDS-01', validUser.ownerId);
      const nfdNote = '사과나무\u1100\u1161'.normalize('NFD');
      const existingNfc = makeMockCard({
        id: 'nfc-1',
        teamName: '1조 소나무'.normalize('NFC'),
        missionId: 'leaf-shape',
        speciesKorean: '소나무'.normalize('NFC'),
        note: nfdNote.normalize('NFC'),
        oneWord: '#한글정규화'.normalize('NFC'),
      });
      const backupNfd = parseCampBackupJson(
        JSON.stringify(
          buildCampBackupPayload(board.board, [
            {
              ...existingNfc,
              teamName: existingNfc.teamName.normalize('NFD'),
              speciesKorean: existingNfc.speciesKorean.normalize('NFD'),
              note: nfdNote,
              oneWord: existingNfc.oneWord.normalize('NFD'),
            },
          ]),
        ),
      );
      const deduped = await importCampBackupCards({
        endpoint: null,
        targetClassCode: 'NL-KIDS-01',
        existingCards: [existingNfc],
        backup: backupNfd,
        session: validUser,
      });
      expect(deduped).toEqual({ imported: 0, skipped: 1 });
    } finally {
      ledger.close();
      vault.close();
      camp.close();
    }
  });
});
