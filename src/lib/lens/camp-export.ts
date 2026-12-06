import { z } from 'zod';
import {
  containsForbiddenClaim as containsStudioForbiddenClaim,
  parseBackup,
  type Backup,
  type Observation,
} from '../domain';
import { preparePhoto } from '../image';
import { CampApiError, createCampCard, resolveCampPhotoUrl } from './camp-client';
import {
  campRestoreSourceSchema,
  campCardCreatePhotoSchema,
  campMissionSchema,
  campTemplateSchema,
  restoredCampCardId,
  containsPersonalContact,
  type CampBoardSummary,
  type CampCard,
} from './camp-contract';
import { containsForbiddenClaim } from './contract';
import type { ActiveLensSession } from './session';

export const PRESENTATION_SECONDS = 60;
export const MAX_CAMP_BACKUP_BYTES = 20 * 1024 * 1024;
export const MAX_STUDIO_BACKUP_BYTES = 45 * 1024 * 1024;
export const MAX_STUDIO_PHOTO_CHARS = 6_000_000;
export const MAX_IMPORT_CARDS_PER_RUN = 30;

const STUDIO_PHOTO_DATA_URL_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
const STATIC_PLANT_ASSET_RE = /^\/lens-plants\/[a-z0-9._-]+\.(jpg|jpeg|png|webp)$/i;

export const campBackupCommentSchema = z
  .object({
    id: campRestoreSourceSchema.shape.cardId.optional(),
    authorName: z.string().trim().min(1).max(24),
    text: z.string().trim().min(1).max(200),
    createdAt: z.iso.datetime().optional(),
  })
  .strict();

export const campBackupCardSchema = z
  .object({
    id: campRestoreSourceSchema.shape.cardId,
    authorName: z.string().trim().min(1).max(24),
    teamName: z.string().trim().min(1).max(32),
    missionId: z.string().trim().min(1).max(40),
    speciesKorean: z.string().trim().min(1).max(100),
    scientificName: z.string().trim().max(140),
    photoUrl: campCardCreatePhotoSchema,
    note: z.string().trim().min(1).max(240),
    oneWord: z.string().trim().max(24).default(''),
    pinned: z.boolean().default(false),
    reactions: z
      .object({
        sprout: z.number().int().min(0),
        eye: z.number().int().min(0),
        sparkle: z.number().int().min(0),
        heart: z.number().int().min(0),
      })
      .optional(),
    comments: z.array(campBackupCommentSchema).optional(),
    createdAt: z.iso.datetime(),
  })
  .strict();

export type CampBackupCard = z.infer<typeof campBackupCardSchema>;

export const campBoardBackupSchema = z
  .object({
    version: z.literal(1),
    exportedAt: z.iso.datetime(),
    board: z
      .object({
        classCode: campRestoreSourceSchema.shape.classCode,
        title: z.string().trim().min(1).max(80),
        location: z.string().trim().min(1).max(80),
        template: campTemplateSchema,
        teams: z.array(z.string().trim().min(1).max(32)).min(1).max(8),
        missions: z.array(campMissionSchema).min(1).max(8),
      })
      .strict(),
    cards: z.array(campBackupCardSchema).max(200),
  })
  .strict();

export type CampBoardBackup = z.infer<typeof campBoardBackupSchema>;

function assertSafeBackupText(fields: Array<string | undefined>) {
  for (const raw of fields) {
    const text = (raw || '').trim();
    if (!text) continue;
    if (containsForbiddenClaim(text)) {
      throw new Error('안전을 위해 식용·약용·독성 표현이 담긴 백업은 불러올 수 없어요.');
    }
    if (containsPersonalContact(text)) {
      throw new Error('전화번호·이메일 등 개인정보가 포함된 백업은 불러올 수 없어요.');
    }
  }
}

/** Filters visible cards for presentation or print, putting teacher-pinned items first and newest first. */
export function resolveSlideDeck(
  cards: readonly CampCard[],
  options?: { teamFilter?: string; missionFilter?: string },
): CampCard[] {
  const teamFilter = options?.teamFilter ?? 'all';
  const missionFilter = options?.missionFilter ?? 'all';

  return cards
    .filter((card) => {
      if (card.hidden) return false;
      if (teamFilter !== 'all' && card.teamName !== teamFilter) return false;
      if (missionFilter !== 'all' && card.missionId !== missionFilter) return false;
      return true;
    })
    .slice()
    .sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return b.createdAt.localeCompare(a.createdAt);
    });
}

/** Builds a validated JSON-serializable backup payload excluding hidden cards. */
export function buildCampBackupPayload(
  board: CampBoardSummary,
  cards: readonly CampCard[],
  options?: { now?: Date },
): CampBoardBackup {
  const exportedAt = (options?.now ?? new Date()).toISOString();
  const visible = resolveSlideDeck(cards);
  assertSafeBackupText([
    board.title,
    board.location,
    ...board.teams,
    ...board.missions.flatMap((m) => [m.id, m.title, m.prompt]),
  ]);
  for (const card of visible) {
    assertSafeBackupText([
      card.speciesKorean,
      card.scientificName,
      card.note,
      card.oneWord,
      card.teamName,
      card.missionId,
      card.authorName,
      ...card.comments.flatMap((c) => [c.authorName, c.text]),
    ]);
  }

  return campBoardBackupSchema.parse({
    version: 1,
    exportedAt,
    board: {
      classCode: board.classCode,
      title: board.title,
      location: board.location,
      template: board.template,
      teams: [...board.teams],
      missions: board.missions.map((m) => ({ ...m })),
    },
    cards: visible.map((card) => ({
      id: card.id,
      authorName: card.authorName,
      teamName: card.teamName,
      missionId: card.missionId,
      speciesKorean: card.speciesKorean,
      scientificName: card.scientificName,
      photoUrl: card.photoUrl,
      note: card.note.trim() || `${card.speciesKorean} 관찰`,
      oneWord: card.oneWord,
      pinned: card.pinned,
      reactions: { ...card.reactions },
      comments: card.comments.map((c) => ({
        id: c.id,
        authorName: c.authorName,
        text: c.text,
        createdAt: c.createdAt,
      })),
      createdAt: card.createdAt,
    })),
  });
}

export function serializeCampBackup(payload: CampBoardBackup): {
  blob: Blob;
  json: string;
  filename: string;
  cardCount: number;
} {
  const json = JSON.stringify(payload, null, 2);
  const bytes = new TextEncoder().encode(json).byteLength;
  if (bytes > MAX_CAMP_BACKUP_BYTES) {
    throw new Error('캠프 백업 파일 크기가 20MB 한도를 초과했어요.');
  }
  const blob = new Blob([json], { type: 'application/json' });
  const datePart = payload.exportedAt.slice(0, 10);
  return {
    blob,
    json,
    filename: `nature-lens-camp-${payload.board.classCode}-${datePart}.json`,
    cardCount: payload.cards.length,
  };
}

export function parseCampBackupJson(rawText: string): CampBoardBackup {
  if (new TextEncoder().encode(rawText).byteLength > MAX_CAMP_BACKUP_BYTES) {
    throw new Error('캠프 백업 파일은 20MB 이하만 불러올 수 있어요.');
  }
  let raw: unknown;
  try {
    raw = JSON.parse(rawText);
  } catch {
    throw new Error('올바른 JSON 형식의 캠프 백업 파일이 아니에요.');
  }

  const parsed = campBoardBackupSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error('캠프 보드 백업 구조와 맞지 않아요. 허용되지 않은 사진 주소나 필드를 확인해 주세요.');
  }

  const backup = parsed.data;
  assertSafeBackupText([
    backup.board.title,
    backup.board.location,
    ...backup.board.teams,
    ...backup.board.missions.flatMap((m) => [m.id, m.title, m.prompt]),
  ]);
  for (const card of backup.cards) {
    assertSafeBackupText([
      card.speciesKorean,
      card.scientificName,
      card.note,
      card.oneWord,
      card.teamName,
      card.missionId,
      card.authorName,
      ...(card.comments?.flatMap((c) => [c.authorName, c.text]) || []),
    ]);
  }
  return backup;
}

async function blobToSupportedImageDataUrl(blob: Blob): Promise<string> {
  const normalizedMime =
    blob.type === 'image/png' || blob.type === 'image/webp' ? blob.type : 'image/jpeg';

  if (typeof FileReader !== 'undefined') {
    const rawUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('사진을 백업 파일용 데이터로 바꾸지 못했어요.'));
      reader.readAsDataURL(blob);
    });
    return rawUrl.replace(/^data:[^,]+,/, `data:${normalizedMime};base64,`);
  }

  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `data:${normalizedMime};base64,${btoa(binary)}`;
}

/** Converts same-origin `/lens/camp/photo/:id` assets to portable Data URLs before exporting JSON. */
export async function prepareCampBackupPayloadWithPhotos(
  board: CampBoardSummary,
  cards: readonly CampCard[],
  endpoint: string | null,
  options?: { now?: Date },
): Promise<CampBoardBackup> {
  const visible = resolveSlideDeck(cards);
  const resolvedCards: CampCard[] = [];

  for (const card of visible) {
    if (!card.photoUrl.startsWith('/lens/camp/photo/')) {
      resolvedCards.push(card);
      continue;
    }
    if (!endpoint) {
      throw new Error('서버에 저장된 사진을 백업하려면 서버 연결이 필요해요.');
    }
    const endpointUrl = new URL(endpoint);
    const targetUrl = new URL(card.photoUrl, endpointUrl);
    if (targetUrl.origin !== endpointUrl.origin || !targetUrl.pathname.startsWith('/lens/camp/photo/')) {
      throw new Error('허용되지 않은 사진 경로예요.');
    }
    const res = await fetch(targetUrl.href, {
      method: 'GET',
      signal: AbortSignal.timeout(12_000),
      credentials: 'omit',
      cache: 'no-store',
    });
    if (!res.ok) {
      throw new Error(`${card.speciesKorean} 사진을 불러와 백업하지 못했어요.`);
    }
    const dataUrl = await blobToSupportedImageDataUrl(await res.blob());
    resolvedCards.push({ ...card, photoUrl: dataUrl });
  }

  return buildCampBackupPayload(board, resolvedCards, options);
}

export function downloadCampBackupFile(blob: Blob, filename: string) {
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function requireBackupPhotoProcessing() {
  if (
    typeof document === 'undefined' || typeof File === 'undefined' ||
    typeof createImageBitmap !== 'function' || !document.createElement('canvas').getContext('2d')
  ) {
    throw new Error('이 브라우저는 사진 위치정보 제거를 지원하지 않아요. 최신 브라우저에서 백업을 다시 불러와 주세요.');
  }
}

async function scrubBackupCardPhotoForImport(photoUrl: string): Promise<string> {
  if (!photoUrl.startsWith('data:image/')) return photoUrl;
  const blob = dataUrlToBlob(photoUrl);
  const mime = normalizeImageMime(blob.type);
  const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
  return preparePhoto(new File([blob], `camp-import.${ext}`, { type: mime }));
}

export async function importCampBackupCards(options: {
  endpoint: string | null;
  targetClassCode: string;
  existingCards: readonly CampCard[];
  backup: CampBoardBackup;
  session: ActiveLensSession;
}): Promise<{ imported: number; skipped: number }> {
  // Validate every source before a prior valid card can leave the browser.
  const sourceClass = campRestoreSourceSchema.shape.classCode.parse(options.backup.board.classCode);
  const sources = options.backup.cards.map((card) =>
    campRestoreSourceSchema.parse({ classCode: sourceClass, cardId: card.id }),
  );
  const existingIds = new Set(options.existingCards.map((card) => card.id));
  const pending = [];
  for (const [index, card] of options.backup.cards.entries()) {
    const source = sources[index];
    const targetId = await restoredCampCardId(options.targetClassCode, source);
    if ((source.classCode === options.targetClassCode && existingIds.has(source.cardId)) || existingIds.has(targetId)) {
      continue;
    }
    pending.push({ card, source });
    existingIds.add(targetId);
  }
  if (pending.some(({ card }) => card.photoUrl.startsWith('data:image/'))) requireBackupPhotoProcessing();
  let imported = 0;
  let skipped = options.backup.cards.length - pending.length;

  for (const { card, source } of pending) {
    if (imported >= MAX_IMPORT_CARDS_PER_RUN) {
      skipped += 1;
      continue;
    }
    const cleanPhoto = await scrubBackupCardPhotoForImport(card.photoUrl);
    try {
      await createCampCard(
        options.endpoint,
        options.targetClassCode,
        {
          photo: cleanPhoto,
          restoreSource: source,
          teamName: card.teamName,
          missionId: card.missionId,
          speciesKorean: card.speciesKorean,
          scientificName: card.scientificName || 'Plantae',
          note: card.note,
          oneWord: card.oneWord || '',
        },
        options.session,
      );
    } catch (error) {
      if ((error instanceof CampApiError && error.status === 409) ||
          (error instanceof Error && error.message === 'camp-card-already-restored')) {
        skipped += 1;
        continue;
      }
      throw error;
    }
    imported += 1;
  }

  return { imported, skipped };
}

export type StudioBackupBuildResult = {
  backup: Backup;
  collectionId: string;
  collectionName: string;
  includedCount: number;
  skippedHidden: number;
  skippedUnsafe: number;
};

function isUnsafeCampText(fields: Array<string | undefined>): boolean {
  for (const raw of fields) {
    const text = (raw || '').trim();
    if (!text) continue;
    if (containsForbiddenClaim(text) || containsStudioForbiddenClaim(text) || containsPersonalContact(text)) {
      return true;
    }
  }
  return false;
}

function assertSafeStudioBoardMetadata(board: CampBoardSummary) {
  for (const raw of [board.title, board.location]) {
    const text = (raw || '').trim();
    if (!text) continue;
    if (containsForbiddenClaim(text) || containsStudioForbiddenClaim(text)) {
      throw new Error('안전을 위해 식용·약용·독성 표현이 담긴 보드는 출판 작업실로 보낼 수 없어요.');
    }
    if (containsPersonalContact(text)) {
      throw new Error('개인정보가 포함된 보드는 출판 작업실로 보낼 수 없어요.');
    }
  }
}

function formatStudioCollectionName(board: CampBoardSummary): string {
  const suffix = ` (${board.classCode})`;
  const maxBase = Math.max(1, 80 - suffix.length);
  const baseTitle = (board.title.trim() || '자연캠프 기록').slice(0, maxBase);
  return `${baseTitle}${suffix}`;
}

function resolveIsoDate(iso: string, fallbackNow: Date): string {
  const candidate = iso.slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(candidate)) {
    const parsed = new Date(`${candidate}T00:00:00Z`);
    if (!Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === candidate) {
      return candidate;
    }
  }
  return fallbackNow.toISOString().slice(0, 10);
}

function dataUrlToBlob(dataUrl: string): Blob {
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!match) {
    throw new Error('지원하지 않는 사진 형식이에요.');
  }
  const binary = atob(match[2]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: match[1] });
}

function normalizeImageMime(rawMime: string): 'image/jpeg' | 'image/png' | 'image/webp' {
  if (rawMime === 'image/png' || rawMime === 'image/webp') return rawMime;
  return 'image/jpeg';
}

async function normalizeBlobForStudio(
  blob: Blob,
  prepare?: (file: File) => Promise<string>,
): Promise<string> {
  const mime = normalizeImageMime(blob.type);
  if (prepare && typeof File !== 'undefined') {
    const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
    const file = new File([blob], `camp-photo.${ext}`, { type: mime });
    const prepared = await prepare(file);
    if (STUDIO_PHOTO_DATA_URL_RE.test(prepared) && prepared.length <= MAX_STUDIO_PHOTO_CHARS) {
      return prepared;
    }
  }
  const dataUrl = await blobToSupportedImageDataUrl(new Blob([blob], { type: mime }));
  if (!STUDIO_PHOTO_DATA_URL_RE.test(dataUrl) || dataUrl.length > MAX_STUDIO_PHOTO_CHARS) {
    throw new Error('출판 작업실 사진 크기나 형식 제한을 벗어났어요.');
  }
  return dataUrl;
}

/** Converts visible, safe camp cards into a Studio Backup v1 draft collection validated by parseBackup. */
export function buildStudioBackupFromCamp(
  board: CampBoardSummary,
  cards: readonly CampCard[],
  options?: { now?: Date },
): StudioBackupBuildResult {
  assertSafeStudioBoardMetadata(board);

  const now = options?.now ?? new Date();
  const collectionId = `camp-${board.classCode.toLowerCase()}`.slice(0, 100);
  const collectionName = formatStudioCollectionName(board);
  const skippedHidden = cards.filter((c) => c.hidden).length;
  const visible = resolveSlideDeck(cards);
  const observations: Observation[] = [];
  const seenIds = new Set<string>();
  let skippedUnsafe = 0;

  for (const card of visible) {
    if (
      isUnsafeCampText([
        card.speciesKorean,
        card.scientificName,
        card.note,
        card.oneWord,
        card.teamName,
        card.authorName,
      ])
    ) {
      skippedUnsafe += 1;
      continue;
    }

    if (!STUDIO_PHOTO_DATA_URL_RE.test(card.photoUrl) || card.photoUrl.length > MAX_STUDIO_PHOTO_CHARS) {
      throw new Error('출판 작업실로 보내려면 사진을 먼저 변환해야 해요.');
    }

    const obsId = `camp-${board.classCode.toLowerCase()}-${card.id}`.slice(0, 100);
    if (seenIds.has(obsId) || observations.length >= 500) {
      continue;
    }
    seenIds.add(obsId);

    const mission = board.missions.find((m) => m.id === card.missionId);
    const header = `[${card.teamName.trim()}${mission ? ` · ${mission.title}` : ''}]`;
    const noteLines = [`${header} ${card.note.trim()}`];
    if (card.oneWord.trim()) {
      noteLines.push(`오늘의 한 단어: ${card.oneWord.trim()}`);
    }
    noteLines.push(`기록자(임시 이름): ${card.authorName.trim()}`);

    const createdMs = Date.parse(card.createdAt);
    const updatedAt = Number.isNaN(createdMs) ? now.toISOString() : new Date(createdMs).toISOString();

    observations.push({
      id: obsId,
      title: (card.speciesKorean.trim() || '자연 관찰').slice(0, 120),
      species: card.speciesKorean.trim().slice(0, 100),
      scientificName: (card.scientificName || '').trim().slice(0, 140),
      date: resolveIsoDate(card.createdAt, now),
      notes: noteLines.join('\n').slice(0, 4000),
      habitat: board.location.trim().slice(0, 150),
      protection: 'unknown',
      consent: false,
      noPeople: false,
      aiAssisted: true,
      status: 'draft',
      sessionId: collectionId,
      photo: card.photoUrl,
      demo: false,
      updatedAt,
      taxonGroup: 'plant',
    });
  }

  if (observations.length === 0) {
    throw new Error('출판 작업실로 보낼 수 있는 공개 관찰 카드가 없어요.');
  }

  const verified = parseBackup(
    JSON.stringify({
      version: 1,
      collections: [{ id: collectionId, name: collectionName }],
      observations,
    }),
  );

  return {
    backup: verified,
    collectionId,
    collectionName,
    includedCount: verified.observations.length,
    skippedHidden,
    skippedUnsafe,
  };
}

/** Resolves portable, EXIF-free Data URL photos for Studio Backup v1 without permitting unsafe URLs. */
export async function prepareStudioBackupFromCamp(
  board: CampBoardSummary,
  cards: readonly CampCard[],
  endpoint: string | null,
  options?: { now?: Date; prepare?: (file: File) => Promise<string>; fetchImpl?: typeof fetch },
): Promise<StudioBackupBuildResult> {
  assertSafeStudioBoardMetadata(board);

  const fetchFn = options?.fetchImpl ?? fetch;
  const skippedHidden = cards.filter((c) => c.hidden).length;
  const visible = resolveSlideDeck(cards);
  const safeConvertedCards: CampCard[] = [];
  let skippedUnsafe = 0;

  for (const card of visible) {
    if (
      isUnsafeCampText([
        card.speciesKorean,
        card.scientificName,
        card.note,
        card.oneWord,
        card.teamName,
        card.authorName,
      ])
    ) {
      skippedUnsafe += 1;
      continue;
    }

    if (STUDIO_PHOTO_DATA_URL_RE.test(card.photoUrl) && card.photoUrl.length <= MAX_STUDIO_PHOTO_CHARS) {
      const normalizedPhoto = options?.prepare
        ? await normalizeBlobForStudio(dataUrlToBlob(card.photoUrl), options.prepare)
        : card.photoUrl;
      safeConvertedCards.push({ ...card, photoUrl: normalizedPhoto });
      continue;
    }

    if (card.photoUrl.startsWith('/lens/camp/photo/')) {
      if (!endpoint) {
        throw new Error('서버에 저장된 사진을 출판 작업실로 보내려면 서버 연결이 필요해요.');
      }
      const endpointUrl = new URL(endpoint);
      const targetUrl = new URL(card.photoUrl, endpointUrl);
      if (targetUrl.origin !== endpointUrl.origin || !targetUrl.pathname.startsWith('/lens/camp/photo/')) {
        throw new Error('허용되지 않은 사진 경로예요.');
      }
      const res = await fetchFn(targetUrl.href, {
        method: 'GET',
        signal: AbortSignal.timeout(12_000),
        credentials: 'omit',
        cache: 'no-store',
      });
      if (!res.ok) {
        throw new Error(`${card.speciesKorean} 사진을 출판 작업실용으로 불러오지 못했어요.`);
      }
      const dataUrl = await normalizeBlobForStudio(await res.blob(), options?.prepare);
      safeConvertedCards.push({ ...card, photoUrl: dataUrl });
      continue;
    }

    if (STATIC_PLANT_ASSET_RE.test(card.photoUrl)) {
      const assetUrl = resolveCampPhotoUrl(card.photoUrl, endpoint);
      const res = await fetchFn(assetUrl, {
        method: 'GET',
        signal: AbortSignal.timeout(12_000),
        credentials: 'omit',
      });
      if (!res.ok) {
        throw new Error(`${card.speciesKorean} 도감 사진을 출판 작업실용으로 불러오지 못했어요.`);
      }
      const dataUrl = await normalizeBlobForStudio(await res.blob(), options?.prepare);
      safeConvertedCards.push({ ...card, photoUrl: dataUrl });
      continue;
    }

    throw new Error('허용되지 않은 사진 경로예요.');
  }

  const built = buildStudioBackupFromCamp(board, safeConvertedCards, options);
  return {
    ...built,
    skippedHidden,
    skippedUnsafe,
  };
}

export function serializeStudioBackup(
  backup: Backup,
  classCode: string,
  now = new Date(),
): { blob: Blob; json: string; filename: string; observationCount: number } {
  const json = JSON.stringify(backup, null, 2);
  const bytes = new TextEncoder().encode(json).byteLength;
  if (bytes > MAX_STUDIO_BACKUP_BYTES) {
    throw new Error('출판 작업실 내보내기 파일 크기가 45MB 한도를 초과했어요.');
  }
  return {
    blob: new Blob([json], { type: 'application/json' }),
    json,
    filename: `nature-lens-studio-camp-${classCode}-${now.toISOString().slice(0, 10)}.json`,
    observationCount: backup.observations.length,
  };
}
