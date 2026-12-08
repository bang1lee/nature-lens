import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { createCampCard, isRetryableCampNetworkError } from './camp-client';
import {
  CAMP_CODE_RE,
  campCardCreateSchema,
  containsPersonalContact,
  normalizeCampCode,
  type CampCard,
} from './camp-contract';
import { containsForbiddenClaim } from './contract';
import type { ActiveLensSession } from './session';

export const OFFLINE_QUEUE_DB_NAME = 'nature-lens-v2-camp-offline-queue';
export const OFFLINE_QUEUE_DB_VERSION = 1;
export const PENDING_STORE = 'pending_cards';
export const MAX_PENDING_CARDS_PER_BOARD = 20;
export const MAX_PENDING_CARDS_TOTAL = 50;
export const QUEUE_SYNC_CHANNEL = 'nature-lens-camp-offline-queue-sync';

export type CampCardDraftInput = {
  photo: string;
  teamName: string;
  missionId: string;
  speciesKorean: string;
  scientificName: string;
  note: string;
  oneWord: string;
};

export type PendingCampCard = CampCardDraftInput & {
  id: string;
  classCode: string;
  ownerId: string;
  authorName: string;
  dedupKey: string;
  queuedAt: string;
  attempts: number;
  lastError?: string;
  permanentError?: boolean;
};

interface OfflineQueueDbSchema extends DBSchema {
  pending_cards: {
    key: string;
    value: PendingCampCard;
    indexes: {
      'by-board': string;
      'by-dedup': string;
    };
  };
}

const inFlightFlushes = new Map<string, Promise<FlushPendingCampResult>>();

export function makeExistingCardMatchKey(card: {
  teamName: string;
  missionId: string;
  speciesKorean: string;
  note: string;
  oneWord?: string;
}): string {
  return [
    card.teamName.normalize('NFC').trim(),
    card.missionId.normalize('NFC').trim(),
    card.speciesKorean.normalize('NFC').trim(),
    card.note.normalize('NFC').trim(),
    (card.oneWord || '').normalize('NFC').trim(),
  ].join('|');
}

export function makePendingCampDedupKey(input: {
  classCode: string;
  ownerId: string;
  teamName: string;
  missionId: string;
  speciesKorean: string;
  note: string;
  oneWord?: string;
}): string {
  return [
    normalizeCampCode(input.classCode),
    input.ownerId.trim(),
    makeExistingCardMatchKey(input),
  ].join('|');
}

export function assertSafeCampDraftFields(fields: Array<string | undefined>): void {
  for (const raw of fields) {
    const text = (raw || '').trim();
    if (!text) continue;
    if (containsForbiddenClaim(text)) {
      throw new Error('안전을 위해 식용·약용·독성 표현은 쓸 수 없어요.');
    }
    if (containsPersonalContact(text)) {
      throw new Error('전화번호·이메일 등 개인정보는 적을 수 없어요.');
    }
  }
}

function notifyPendingQueueSync(classCode: string) {
  if (typeof BroadcastChannel === 'undefined') return;
  try {
    const ch = new BroadcastChannel(QUEUE_SYNC_CHANNEL);
    ch.postMessage({ classCode, ts: Date.now() });
    ch.close();
  } catch {
    // Ignore BroadcastChannel restriction in isolated contexts.
  }
}

export function subscribePendingCampQueue(onChange: (classCode: string) => void): () => void {
  if (typeof BroadcastChannel === 'undefined') return () => {};
  try {
    const ch = new BroadcastChannel(QUEUE_SYNC_CHANNEL);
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

async function openOfflineQueueDb(): Promise<IDBPDatabase<OfflineQueueDbSchema>> {
  return openDB<OfflineQueueDbSchema>(OFFLINE_QUEUE_DB_NAME, OFFLINE_QUEUE_DB_VERSION, {
    upgrade(db) {
      if (!db.objectStoreNames.contains(PENDING_STORE)) {
        const store = db.createObjectStore(PENDING_STORE, { keyPath: 'id' });
        store.createIndex('by-board', 'classCode', { unique: false });
        store.createIndex('by-dedup', 'dedupKey', { unique: true });
      }
    },
  });
}

/** Stores a camp card draft in IndexedDB when offline or on transient network failure. */
export async function enqueuePendingCampCard(
  rawCode: string,
  input: CampCardDraftInput,
  session: ActiveLensSession,
): Promise<PendingCampCard> {
  const classCode = normalizeCampCode(rawCode);
  if (!CAMP_CODE_RE.test(classCode)) {
    throw new Error('반 코드는 영문·숫자·하이픈 4~16자로 입력해 주세요.');
  }

  const parsed = campCardCreateSchema.parse(input);
  assertSafeCampDraftFields([
    session.displayName,
    parsed.teamName,
    parsed.missionId,
    parsed.speciesKorean,
    parsed.scientificName,
    parsed.note,
    parsed.oneWord,
  ]);

  const dedupKey = makePendingCampDedupKey({
    classCode,
    ownerId: session.ownerId,
    teamName: parsed.teamName,
    missionId: parsed.missionId,
    speciesKorean: parsed.speciesKorean,
    note: parsed.note,
    oneWord: parsed.oneWord,
  });

  const db = await openOfflineQueueDb();
  try {
    const existingDup = await db.getFromIndex(PENDING_STORE, 'by-dedup', dedupKey);
    if (existingDup) return existingDup;

    const allPending = await db.getAll(PENDING_STORE);
    if (allPending.length >= MAX_PENDING_CARDS_TOTAL) {
      throw new Error(`오프라인 대기열이 가득 찼어요(최대 ${MAX_PENDING_CARDS_TOTAL}장). 온라인 연결 후 먼저 동기화해 주세요.`);
    }
    const boardCount = allPending.filter((item) => item.classCode === classCode).length;
    if (boardCount >= MAX_PENDING_CARDS_PER_BOARD) {
      throw new Error(`이 반의 오프라인 대기 카드가 ${MAX_PENDING_CARDS_PER_BOARD}장을 넘었어요. 먼저 동기화해 주세요.`);
    }

    const record: PendingCampCard = {
      id: crypto.randomUUID(),
      classCode,
      ownerId: session.ownerId,
      authorName: session.displayName,
      teamName: parsed.teamName.normalize('NFC'),
      missionId: parsed.missionId.normalize('NFC'),
      speciesKorean: parsed.speciesKorean.normalize('NFC'),
      scientificName: (parsed.scientificName || 'Plantae').normalize('NFC'),
      photo: parsed.photo,
      note: parsed.note.normalize('NFC'),
      oneWord: parsed.oneWord.normalize('NFC'),
      dedupKey,
      queuedAt: new Date().toISOString(),
      attempts: 0,
    };

    await db.put(PENDING_STORE, record);
    notifyPendingQueueSync(classCode);
    return record;
  } finally {
    db.close();
  }
}

export async function listPendingCampCards(rawCode: string, ownerId?: string): Promise<PendingCampCard[]> {
  const classCode = normalizeCampCode(rawCode);
  if (!CAMP_CODE_RE.test(classCode)) return [];

  const db = await openOfflineQueueDb();
  try {
    const items = await db.getAllFromIndex(PENDING_STORE, 'by-board', classCode);
    return items
      .filter((item) => (!ownerId ? true : item.ownerId === ownerId))
      .sort((a, b) => a.queuedAt.localeCompare(b.queuedAt));
  } finally {
    db.close();
  }
}

export async function removePendingCampCard(id: string, ownerId?: string): Promise<boolean> {
  const db = await openOfflineQueueDb();
  try {
    const existing = await db.get(PENDING_STORE, id);
    if (!existing) return false;
    if (ownerId && existing.ownerId !== ownerId) {
      throw new Error('본인이 임시 보관한 대기 카드만 취소할 수 있어요.');
    }
    await db.delete(PENDING_STORE, id);
    notifyPendingQueueSync(existing.classCode);
    return true;
  } finally {
    db.close();
  }
}

export type FlushPendingCampResult = {
  uploaded: number;
  skippedDuplicates: number;
  remaining: number;
  failed: number;
  uploadedCards: CampCard[];
};

async function runFlushPendingCampCards(options: {
  endpoint: string | null;
  classCode: string;
  session: ActiveLensSession;
  existingCards?: readonly CampCard[];
  createCardImpl?: typeof createCampCard;
  includePermanent?: boolean;
}): Promise<FlushPendingCampResult> {
  const classCode = normalizeCampCode(options.classCode);
  const queue = await listPendingCampCards(classCode, options.session.ownerId);
  const runnable = options.includePermanent ? queue : queue.filter((item) => !item.permanentError);
  if (runnable.length === 0) {
    return { uploaded: 0, skippedDuplicates: 0, remaining: queue.length, failed: 0, uploadedCards: [] };
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { uploaded: 0, skippedDuplicates: 0, remaining: queue.length, failed: 0, uploadedCards: [] };
  }

  const createImpl = options.createCardImpl ?? createCampCard;
  const existingKeys = new Set((options.existingCards || []).map((c) => makeExistingCardMatchKey(c)));
  const uploadedCards: CampCard[] = [];
  let uploaded = 0;
  let skippedDuplicates = 0;
  let failed = 0;

  for (const item of runnable) {
    const matchKey = makeExistingCardMatchKey(item);
    if (existingKeys.has(matchKey)) {
      await removePendingCampCard(item.id, options.session.ownerId);
      skippedDuplicates += 1;
      continue;
    }

    try {
      const created = await createImpl(
        options.endpoint,
        classCode,
        {
          photo: item.photo,
          teamName: item.teamName,
          missionId: item.missionId,
          speciesKorean: item.speciesKorean,
          scientificName: item.scientificName,
          note: item.note,
          oneWord: item.oneWord,
        },
        options.session,
      );
      await removePendingCampCard(item.id, options.session.ownerId);
      existingKeys.add(matchKey);
      uploadedCards.push(created);
      uploaded += 1;
    } catch (err) {
      const retryable = isRetryableCampNetworkError(err);
      const errorMessage = err instanceof Error ? err.message : '업로드 중 문제가 생겼어요.';
      const db = await openOfflineQueueDb();
      try {
        const latest = await db.get(PENDING_STORE, item.id);
        if (latest) {
          await db.put(PENDING_STORE, {
            ...latest,
            attempts: latest.attempts + 1,
            lastError: errorMessage,
            ...(retryable ? {} : { permanentError: true }),
          });
        }
      } finally {
        db.close();
      }
      notifyPendingQueueSync(classCode);

      if (retryable) {
        break;
      }
      failed += 1;
    }
  }

  const remaining = (await listPendingCampCards(classCode, options.session.ownerId)).length;
  return { uploaded, skippedDuplicates, remaining, failed, uploadedCards };
}

/** Flushes queued offline camp cards sequentially with a per-board/owner lock to prevent duplicates. */
export function flushPendingCampCards(options: {
  endpoint: string | null;
  classCode: string;
  session: ActiveLensSession;
  existingCards?: readonly CampCard[];
  createCardImpl?: typeof createCampCard;
  includePermanent?: boolean;
}): Promise<FlushPendingCampResult> {
  const lockKey = `${normalizeCampCode(options.classCode)}:${options.session.ownerId}`;
  const existing = inFlightFlushes.get(lockKey);
  if (existing) return existing;

  const task = runFlushPendingCampCards(options).finally(() => {
    inFlightFlushes.delete(lockKey);
  });
  inFlightFlushes.set(lockKey, task);
  return task;
}
