import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { containsForbiddenClaim } from './contract';
import {
  CAMP_CODE_RE,
  CAMP_MISSIONS,
  CAMP_REACTION_KEYS,
  DEFAULT_CAMP_TEAMS,
  PRESET_CAMP_BOARDS,
  campBoardResponseSchema,
  campBoardSummarySchema,
  campCardCreateSchema,
  campCardSchema,
  containsPersonalContact,
  normalizeCampCode,
  restoredCampCardId,
  type CampRestoreSource,
  type CampBoardResponse,
  type CampBoardSummary,
  type CampCard,
  type CampReactionKey,
  type CampTemplateId,
} from './camp-contract';

const DEMO_CAMP_DB_NAME = 'nature-lens-v2-camp-boards';
const DEMO_CAMP_DB_VERSION = 1;
const BOARD_STORE = 'boards';
const CARD_STORE = 'cards';
const SYNC_CHANNEL_NAME = 'nature-lens-camp-sync';

type StoredDemoBoard = CampBoardSummary & {
  teacherPin: string;
};

type StoredDemoCard = Omit<CampCard, 'reactions' | 'myReactions'> & {
  reactionActors: Record<CampReactionKey, string[]>;
};

interface CampDemoDbSchema extends DBSchema {
  boards: {
    key: string;
    value: StoredDemoBoard;
  };
  cards: {
    key: string;
    value: StoredDemoCard;
    indexes: {
      'by-board': string;
    };
  };
}

function assertSafeCampFields(fields: string[]) {
  for (const field of fields) {
    if (!field) continue;
    if (containsForbiddenClaim(field)) {
      throw new Error('안전을 위해 식용·약용·독성 표현은 쓸 수 없어요.');
    }
    if (containsPersonalContact(field)) {
      throw new Error('전화번호·이메일 등 개인정보는 적을 수 없어요.');
    }
  }
}

function notifyCampSync(classCode: string) {
  if (typeof BroadcastChannel === 'undefined') return;
  try {
    const ch = new BroadcastChannel(SYNC_CHANNEL_NAME);
    ch.postMessage({ classCode, ts: Date.now() });
    ch.close();
  } catch {
    // Ignore BroadcastChannel restriction in isolated contexts.
  }
}

export function subscribeDemoCampSync(onChange: (classCode: string) => void): () => void {
  if (typeof BroadcastChannel === 'undefined') return () => {};
  try {
    const ch = new BroadcastChannel(SYNC_CHANNEL_NAME);
    ch.onmessage = (event: MessageEvent<{ classCode?: string }>) => {
      if (event.data?.classCode) onChange(event.data.classCode);
    };
    return () => {
      try {
        ch.close();
      } catch {
        // Ignore close error.
      }
    };
  } catch {
    return () => {};
  }
}

function toPublicCard(stored: StoredDemoCard, actorId = ''): CampCard {
  const reactions: Record<CampReactionKey, number> = {
    sprout: stored.reactionActors.sprout?.length || 0,
    eye: stored.reactionActors.eye?.length || 0,
    sparkle: stored.reactionActors.sparkle?.length || 0,
    heart: stored.reactionActors.heart?.length || 0,
  };
  const myReactions = actorId
    ? CAMP_REACTION_KEYS.filter((k) => stored.reactionActors[k]?.includes(actorId))
    : [];
  const { reactionActors: _actors, ...rest } = stored;
  return campCardSchema.parse({
    ...rest,
    reactions,
    myReactions,
    storageMode: 'browser-demo',
  });
}

function toBoardSummary(board: StoredDemoBoard): CampBoardSummary {
  const { teacherPin: _pin, ...rest } = board;
  return campBoardSummarySchema.parse(rest);
}

async function openCampDemoDb(): Promise<IDBPDatabase<CampDemoDbSchema>> {
  const db = await openDB<CampDemoDbSchema>(DEMO_CAMP_DB_NAME, DEMO_CAMP_DB_VERSION, {
    upgrade(upgradeDb) {
      if (!upgradeDb.objectStoreNames.contains(BOARD_STORE)) {
        upgradeDb.createObjectStore(BOARD_STORE, { keyPath: 'classCode' });
      }
      if (!upgradeDb.objectStoreNames.contains(CARD_STORE)) {
        const cards = upgradeDb.createObjectStore(CARD_STORE, { keyPath: 'id' });
        cards.createIndex('by-board', 'classCode', { unique: false });
      }
    },
  });

  // Seed preset boards idempotently on first DB open (only for missing preset codes).
  const existingBoards = await db.getAll(BOARD_STORE);
  const existingCodes = new Set(existingBoards.map((b) => b.classCode));
  const missingPresets = PRESET_CAMP_BOARDS.filter((p) => !existingCodes.has(p.classCode));
  if (missingPresets.length > 0) {
    const now = new Date().toISOString();
    const tx = db.transaction([BOARD_STORE, CARD_STORE], 'readwrite');
    const boardStore = tx.objectStore(BOARD_STORE);
    const cardStore = tx.objectStore(CARD_STORE);

    for (const preset of missingPresets) {
      await boardStore.put({
        classCode: preset.classCode,
        title: preset.title,
        location: preset.location,
        template: preset.template,
        teams: [...preset.teams],
        missions: [...preset.missions],
        demoTeacherPinHint: preset.demoTeacherPinHint,
        teacherPin: preset.teacherPin,
        createdAt: now,
        updatedAt: now,
      });

      for (const seed of preset.cards) {
        const reactionActors: Record<CampReactionKey, string[]> = {
          sprout: Array.from({ length: seed.reactions.sprout }, (_, i) => `preset:fan-sprout-${i + 1}`),
          eye: Array.from({ length: seed.reactions.eye }, (_, i) => `preset:fan-eye-${i + 1}`),
          sparkle: Array.from({ length: seed.reactions.sparkle }, (_, i) => `preset:fan-sparkle-${i + 1}`),
          heart: Array.from({ length: seed.reactions.heart }, (_, i) => `preset:fan-heart-${i + 1}`),
        };
        await cardStore.put({
          id: seed.id,
          classCode: preset.classCode,
          authorOwnerId: seed.authorOwnerId,
          authorName: seed.authorName,
          teamName: seed.teamName,
          missionId: seed.missionId,
          speciesKorean: seed.speciesKorean,
          scientificName: seed.scientificName,
          photoUrl: seed.photoUrl,
          note: seed.note,
          oneWord: seed.oneWord,
          pinned: seed.pinned,
          hidden: false,
          comments: [...seed.comments],
          storageMode: 'browser-demo',
          reactionActors,
          createdAt: seed.createdAt,
          updatedAt: seed.createdAt,
        });
      }
    }
    await tx.done;
  }

  return db;
}

export async function loadDemoCampBoard(
  rawCode: string,
  actorId = '',
  includeHidden = false,
  teacherPin = '',
): Promise<CampBoardResponse> {
  const classCode = normalizeCampCode(rawCode);
  if (!CAMP_CODE_RE.test(classCode)) {
    throw new Error('반 코드는 영문·숫자·하이픈 4~16자로 입력해 주세요.');
  }
  const db = await openCampDemoDb();
  try {
    const board = await db.get(BOARD_STORE, classCode);
    if (!board) {
      throw new Error('등록된 반 코드를 찾지 못했어요.');
    }
    if (includeHidden && board.teacherPin !== String(teacherPin || '').trim()) {
      throw new Error('선생님 PIN이 맞지 않아요.');
    }
    const allCards = await db.getAllFromIndex(CARD_STORE, 'by-board', classCode);
    const filtered = allCards
      .filter((c) => (includeHidden ? true : !c.hidden))
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return b.createdAt.localeCompare(a.createdAt);
      })
      .map((c) => toPublicCard(c, actorId));

    return campBoardResponseSchema.parse({
      board: toBoardSummary(board),
      cards: filtered,
    });
  } finally {
    db.close();
  }
}

export async function verifyDemoTeacherPin(rawCode: string, pin: string): Promise<boolean> {
  const classCode = normalizeCampCode(rawCode);
  const db = await openCampDemoDb();
  try {
    const board = await db.get(BOARD_STORE, classCode);
    return Boolean(board && board.teacherPin === String(pin || '').trim());
  } finally {
    db.close();
  }
}

export async function createDemoCampBoard(
  input: {
    classCode: string;
    title: string;
    location?: string;
    template?: CampTemplateId;
    teams?: string[];
    teacherPin: string;
  },
  actorId = '',
): Promise<CampBoardResponse> {
  const classCode = normalizeCampCode(input.classCode);
  if (!CAMP_CODE_RE.test(classCode)) {
    throw new Error('반 코드는 영문·숫자·하이픈(-) 4~16자로 입력해 주세요.');
  }
  assertSafeCampFields([input.title, input.location || '', ...(input.teams || [])]);

  const db = await openCampDemoDb();
  try {
    const existing = await db.get(BOARD_STORE, classCode);
    if (existing) {
      throw new Error('이미 사용 중인 반 코드예요.');
    }
    const now = new Date().toISOString();
    const board: StoredDemoBoard = {
      classCode,
      title: input.title.trim(),
      location: (input.location || '안성 오흥리 · 자연학습장').trim(),
      template: input.template || 'children-play',
      teams: input.teams?.length ? input.teams : [...DEFAULT_CAMP_TEAMS],
      missions: [...CAMP_MISSIONS],
      teacherPin: input.teacherPin.trim(),
      createdAt: now,
      updatedAt: now,
    };
    await db.put(BOARD_STORE, board);
    notifyCampSync(classCode);
    return campBoardResponseSchema.parse({
      board: toBoardSummary(board),
      cards: [],
    });
  } finally {
    db.close();
  }
}

export async function createDemoCampCard(
  rawCode: string,
  input: {
    photo: string;
    restoreSource?: CampRestoreSource;
    teamName: string;
    missionId: string;
    speciesKorean: string;
    scientificName?: string;
    note: string;
    oneWord?: string;
  },
  actor: { id: string; displayName: string },
): Promise<CampCard> {
  const classCode = normalizeCampCode(rawCode);
  const parsed = campCardCreateSchema.parse({
    ...input,
    scientificName: input.scientificName || 'Plantae',
    oneWord: input.oneWord || '',
  });
  assertSafeCampFields([
    actor.displayName,
    parsed.speciesKorean,
    parsed.scientificName,
    parsed.note,
    parsed.oneWord,
    parsed.teamName,
    parsed.missionId,
  ]);

  const now = new Date().toISOString();
  const card: StoredDemoCard = {
    id: parsed.restoreSource ? await restoredCampCardId(classCode, parsed.restoreSource) : crypto.randomUUID(),
    classCode,
    authorOwnerId: actor.id,
    authorName: actor.displayName.normalize('NFC').trim(),
    teamName: parsed.teamName.normalize('NFC'),
    missionId: parsed.missionId.normalize('NFC'),
    speciesKorean: parsed.speciesKorean.normalize('NFC'),
    scientificName: (parsed.scientificName || 'Plantae').normalize('NFC'),
    photoUrl: parsed.photo,
    note: parsed.note.normalize('NFC'),
    oneWord: parsed.oneWord.normalize('NFC'),
    pinned: false,
    hidden: false,
    comments: [],
    storageMode: 'browser-demo',
    reactionActors: { sprout: [], eye: [], sparkle: [], heart: [] },
    createdAt: now,
    updatedAt: now,
  };
  const publicCard = toPublicCard(card, actor.id);

  const db = await openCampDemoDb();
  try {
    const board = await db.get(BOARD_STORE, classCode);
    if (!board) throw new Error('등록된 반 코드를 찾지 못했어요.');
    const tx = db.transaction(CARD_STORE, 'readwrite');
    try {
      if (parsed.restoreSource?.classCode === classCode) {
        const original = await tx.store.get(parsed.restoreSource.cardId);
        if (original?.classCode === classCode) throw new Error('camp-card-already-restored');
      }
      await tx.store.add(card);
      await tx.done;
    } catch (error) {
      await tx.done.catch(() => {});

      if (parsed.restoreSource && error instanceof Error && error.name === 'ConstraintError') {
        throw new Error('camp-card-already-restored');
      }
      throw error;
    }
    notifyCampSync(classCode);
    return publicCard;
  } finally {
    db.close();
  }
}

export async function toggleDemoCampReaction(
  cardId: string,
  actorId: string,
  reaction: CampReactionKey,
): Promise<CampCard> {
  const db = await openCampDemoDb();
  try {
    const card = await db.get(CARD_STORE, cardId);
    if (!card || card.hidden) throw new Error('해당 카드를 찾을 수 없어요.');
    const list = card.reactionActors[reaction] || [];
    const exists = list.includes(actorId);
    card.reactionActors[reaction] = exists ? list.filter((id) => id !== actorId) : [...list, actorId];
    card.updatedAt = new Date().toISOString();
    await db.put(CARD_STORE, card);
    notifyCampSync(card.classCode);
    return toPublicCard(card, actorId);
  } finally {
    db.close();
  }
}

export async function addDemoCampComment(
  cardId: string,
  actor: { id: string; displayName: string },
  text: string,
): Promise<CampCard> {
  const trimmed = text.trim();
  if (!trimmed) throw new Error('댓글 내용을 입력해 주세요.');
  assertSafeCampFields([trimmed, actor.displayName]);

  const db = await openCampDemoDb();
  try {
    const card = await db.get(CARD_STORE, cardId);
    if (!card || card.hidden) throw new Error('해당 카드를 찾을 수 없어요.');
    const now = new Date().toISOString();
    card.comments = [
      ...card.comments,
      {
        id: crypto.randomUUID(),
        authorOwnerId: actor.id,
        authorName: actor.displayName.normalize('NFC').trim(),
        text: trimmed,
        createdAt: now,
      },
    ];
    card.updatedAt = now;
    await db.put(CARD_STORE, card);
    notifyCampSync(card.classCode);
    return toPublicCard(card, actor.id);
  } finally {
    db.close();
  }
}

export async function moderateDemoCampCard(
  cardId: string,
  input: { teacherPin: string; pinned?: boolean; hidden?: boolean },
  actorId = '',
): Promise<CampCard> {
  const db = await openCampDemoDb();
  try {
    const card = await db.get(CARD_STORE, cardId);
    if (!card) throw new Error('해당 카드를 찾을 수 없어요.');
    const board = await db.get(BOARD_STORE, card.classCode);
    if (!board || board.teacherPin !== input.teacherPin.trim()) {
      throw new Error('선생님 PIN이 맞지 않아요.');
    }
    if (input.pinned !== undefined) card.pinned = input.pinned;
    if (input.hidden !== undefined) card.hidden = input.hidden;
    card.updatedAt = new Date().toISOString();
    await db.put(CARD_STORE, card);
    notifyCampSync(card.classCode);
    return toPublicCard(card, actorId);
  } finally {
    db.close();
  }
}

export async function deleteDemoCampCard(
  cardId: string,
  options: { actorId?: string; teacherPin?: string },
): Promise<void> {
  const db = await openCampDemoDb();
  try {
    const card = await db.get(CARD_STORE, cardId);
    if (!card) throw new Error('해당 카드를 찾을 수 없어요.');
    const board = await db.get(BOARD_STORE, card.classCode);
    const isOwner = Boolean(options.actorId && card.authorOwnerId === options.actorId);
    const isTeacher = Boolean(options.teacherPin && board && board.teacherPin === options.teacherPin.trim());
    if (!isOwner && !isTeacher) {
      throw new Error('본인이 올린 카드거나 선생님 PIN이 필요해요.');
    }
    await db.delete(CARD_STORE, cardId);
    notifyCampSync(card.classCode);
  } finally {
    db.close();
  }
}
