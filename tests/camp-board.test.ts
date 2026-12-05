import 'fake-indexeddb/auto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { afterEach, describe, expect, it } from 'vitest';
import { containsPersonalContact, normalizeCampCode, PRESET_CAMP_BOARDS } from '../src/lib/lens/camp-contract';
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
    } finally {
      ledger.close();
      vault.close();
      camp.close();
    }
  });
});
