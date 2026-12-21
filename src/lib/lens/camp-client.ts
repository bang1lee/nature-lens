import {
  campBoardResponseSchema,
  campCardSchema,
  normalizeCampCode,
  type CampBoardResponse,
  type CampCard,
  type CampReactionKey,
  type CampRestoreSource,
  type CampTemplateId,
} from './camp-contract';
import {
  addDemoCampComment,
  createDemoCampBoard,
  createDemoCampCard,
  deleteDemoCampCard,
  loadDemoCampBoard,
  moderateDemoCampCard,
  toggleDemoCampReaction,
} from './camp-demo-store';
import type { VaultRecord } from './contract';
import type { ActiveLensSession } from './session';

const base = process.env.NEXT_PUBLIC_BASE_PATH || '';

export class CampApiError extends Error {
  readonly status: number;
  readonly retryable: boolean;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'CampApiError';
    this.status = status;
    this.retryable = status === 0 || status === 408 || status === 502 || status === 503 || status === 504;
  }
}

export function isRetryableCampNetworkError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  if (err instanceof CampApiError) return err.retryable;
  if (err instanceof TypeError) return true;
  if (err && typeof err === 'object' && 'name' in err) {
    const name = String((err as { name?: unknown }).name || '');
    if (name === 'AbortError' || name === 'TimeoutError') return true;
  }
  return false;
}

async function readApiError(res: Response, fallback: string): Promise<string> {
  try {
    const data = (await res.json()) as { message?: string };
    if (typeof data?.message === 'string' && data.message.trim()) return data.message;
  } catch {
    // Non-JSON response.
  }
  return fallback;
}

export function resolveCampPhotoUrl(photoUrl: string, endpoint: string | null): string {
  if (photoUrl.startsWith('data:')) return photoUrl;
  if (photoUrl.startsWith('/lens-plants/')) return `${base}${photoUrl}`;
  if (photoUrl.startsWith('/lens/camp/photo/') && endpoint) return `${endpoint}${photoUrl}`;
  return photoUrl;
}

export async function vaultRecordToCampPhoto(
  record: VaultRecord,
  endpoint: string | null,
  token?: string,
): Promise<string> {
  if (record.photoUrl.startsWith('data:')) return record.photoUrl;
  if (record.photoUrl.startsWith('/lens/vault/photo/') && endpoint && token) {
    const endpointUrl = new URL(endpoint);
    const photoUrl = new URL(record.photoUrl, endpointUrl);
    if (photoUrl.origin !== endpointUrl.origin || !photoUrl.pathname.startsWith('/lens/vault/photo/')) {
      throw new Error('허용되지 않은 사진 경로예요.');
    }
    const res = await fetch(photoUrl.href, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(12_000),
      credentials: 'omit',
      cache: 'no-store',
    });
    if (!res.ok) throw new Error('보관함 사진을 불러오지 못했어요.');
    const blob = await res.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('보관함 사진을 변환하지 못했어요.'));
      reader.readAsDataURL(blob);
    });
  }
  throw new Error('보관함 사진을 캠프 보드로 가져올 수 없어요.');
}

export async function fetchCampBoard(
  endpoint: string | null,
  options: { classCode: string; token?: string; actorId?: string; teacherPin?: string },
): Promise<CampBoardResponse> {
  const code = normalizeCampCode(options.classCode);
  if (!endpoint) {
    return loadDemoCampBoard(code, options.actorId || '', Boolean(options.teacherPin), options.teacherPin || '');
  }

  const headers: Record<string, string> = {
    ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
  };

  let res: Response;
  if (options.teacherPin) {
    res = await fetch(`${endpoint}/lens/camp/boards/${encodeURIComponent(code)}/teacher-view`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ teacherPin: options.teacherPin }),
      signal: AbortSignal.timeout(10_000),
      credentials: 'omit',
      cache: 'no-store',
    });
  } else {
    res = await fetch(`${endpoint}/lens/camp/boards/${encodeURIComponent(code)}`, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(10_000),
      credentials: 'omit',
      cache: 'no-store',
    });
  }

  if (!res.ok) {
    throw new CampApiError(await readApiError(res, '캠프 보드를 불러오지 못했어요.'), res.status);
  }
  return campBoardResponseSchema.parse(await res.json());
}

export async function createCampBoard(
  endpoint: string | null,
  input: {
    classCode: string;
    title: string;
    location: string;
    template: CampTemplateId;
    teams?: string[];
    teacherPin: string;
  },
  session: ActiveLensSession,
): Promise<CampBoardResponse> {
  if (!endpoint) {
    return createDemoCampBoard(input, session.ownerId);
  }
  const res = await fetch(`${endpoint}/lens/camp/boards`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.token}`,
    },
    body: JSON.stringify(input),
    signal: AbortSignal.timeout(10_000),
    credentials: 'omit',
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new CampApiError(await readApiError(res, '새 캠프 방을 만들지 못했어요.'), res.status);
  }
  return campBoardResponseSchema.parse(await res.json());
}

export async function createCampCard(
  endpoint: string | null,
  classCode: string,
  input: {
    photo: string;
    restoreSource?: CampRestoreSource;
    teamName: string;
    missionId: string;
    speciesKorean: string;
    scientificName: string;
    note: string;
    oneWord: string;
  },
  session: ActiveLensSession,
): Promise<CampCard> {
  const code = normalizeCampCode(classCode);
  if (!endpoint) {
    return createDemoCampCard(code, input, { id: session.ownerId, displayName: session.displayName });
  }
  const res = await fetch(`${endpoint}/lens/camp/boards/${encodeURIComponent(code)}/cards`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.token}`,
    },
    body: JSON.stringify(input),
    signal: AbortSignal.timeout(15_000),
    credentials: 'omit',
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new CampApiError(await readApiError(res, '캠프 보드에 카드를 올리지 못했어요.'), res.status);
  }
  const data = (await res.json()) as { card: unknown };
  return campCardSchema.parse(data.card);
}

export async function toggleCampReaction(
  endpoint: string | null,
  cardId: string,
  reaction: CampReactionKey,
  session: ActiveLensSession,
): Promise<CampCard> {
  if (!endpoint) {
    return toggleDemoCampReaction(cardId, session.ownerId, reaction);
  }
  const res = await fetch(`${endpoint}/lens/camp/cards/${encodeURIComponent(cardId)}/react`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.token}`,
    },
    body: JSON.stringify({ reaction }),
    signal: AbortSignal.timeout(8_000),
    credentials: 'omit',
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new CampApiError(await readApiError(res, '공감 반응을 남기지 못했어요.'), res.status);
  }
  const data = (await res.json()) as { card: unknown };
  return campCardSchema.parse(data.card);
}

export async function addCampComment(
  endpoint: string | null,
  cardId: string,
  text: string,
  session: ActiveLensSession,
): Promise<CampCard> {
  if (!endpoint) {
    return addDemoCampComment(cardId, { id: session.ownerId, displayName: session.displayName }, text);
  }
  const res = await fetch(`${endpoint}/lens/camp/cards/${encodeURIComponent(cardId)}/comments`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.token}`,
    },
    body: JSON.stringify({ text }),
    signal: AbortSignal.timeout(8_000),
    credentials: 'omit',
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new CampApiError(await readApiError(res, '댓글을 남기지 못했어요.'), res.status);
  }
  const data = (await res.json()) as { card: unknown };
  return campCardSchema.parse(data.card);
}

export async function moderateCampCard(
  endpoint: string | null,
  cardId: string,
  input: { teacherPin: string; pinned?: boolean; hidden?: boolean },
  session: ActiveLensSession | null,
): Promise<CampCard> {
  if (!endpoint) {
    return moderateDemoCampCard(cardId, input, session?.ownerId || '');
  }
  const res = await fetch(`${endpoint}/lens/camp/cards/${encodeURIComponent(cardId)}/moderate`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      ...(session ? { Authorization: `Bearer ${session.token}` } : {}),
    },
    body: JSON.stringify(input),
    signal: AbortSignal.timeout(8_000),
    credentials: 'omit',
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new CampApiError(await readApiError(res, '선생님 관리를 적용하지 못했어요.'), res.status);
  }
  const data = (await res.json()) as { card: unknown };
  return campCardSchema.parse(data.card);
}

export async function deleteCampCard(
  endpoint: string | null,
  cardId: string,
  options: { teacherPin?: string },
  session: ActiveLensSession | null,
): Promise<void> {
  if (!endpoint) {
    await deleteDemoCampCard(cardId, { actorId: session?.ownerId, teacherPin: options.teacherPin });
    return;
  }
  const res = await fetch(`${endpoint}/lens/camp/cards/${encodeURIComponent(cardId)}/delete`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(session ? { Authorization: `Bearer ${session.token}` } : {}),
    },
    body: JSON.stringify(options.teacherPin ? { teacherPin: options.teacherPin } : {}),
    signal: AbortSignal.timeout(8_000),
    credentials: 'omit',
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new CampApiError(await readApiError(res, '카드를 삭제하지 못했어요.'), res.status);
  }
}
