import { parseIdentificationEndpoint } from '../ai/client';
import { cloudConfig } from '../cloud/config';
import {
  SAFETY_BLOCKED_ANSWER,
  guestSessionSchema,
  isSafetyRestrictedQuestion,
  lensCapabilitiesSchema,
  lensIdentifyResponseSchema,
  speciesAskResponseSchema,
  speciesGuideSchema,
  vaultRecordSchema,
  type GuestSession,
  type LensCapabilities,
  type LensIdentifyResponse,
  type SpeciesAskResponse,
  type SpeciesGuide,
  type VaultRecord,
} from './contract';
import { findCuratedGuide } from './species-catalog';

export class LensHttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function resolveLensEndpoint(): string | null {
  const configured = parseIdentificationEndpoint(process.env.NEXT_PUBLIC_LENS_API_URL);
  if (configured) return configured;

  const mobileOnly = parseIdentificationEndpoint(process.env.NEXT_PUBLIC_IDENTIFY_URL);
  // The mobile gateway supports plant identification, not necessarily the separate Lens vault API.
  if (mobileOnly && cloudConfig.enabled) return null;
  if (mobileOnly) return mobileOnly;

  if (typeof window !== 'undefined') {
    const host = window.location.hostname;
    if (host === '127.0.0.1' || host === 'localhost') {
      return 'http://127.0.0.1:8787';
    }
  }
  return null;
}

const HTTP_ERRORS: Record<number, string> = {
  400: '입력 내용이나 사진 형식을 다시 확인해 주세요.',
  401: '연결이 만료되었거나 로그인이 필요해요. 이름을 다시 등록해 주세요.',
  403: '접근 권한이 없거나 허용되지 않은 요청이에요.',
  404: '해당 기록을 찾을 수 없어요. 목록을 새로 불러올게요.',
  409: '이미 같은 요청이 처리되었어요.',
  413: '사진 용량이 너무 커요. 조금 더 작은 사진을 골라 주세요.',
  429: '요청이 너무 많거나 한도에 도달했어요. 잠시 후 다시 이용해 주세요.',
  502: '식별 서버 연결이 일시적으로 원활하지 않아요.',
  503: '서버 기능이 아직 준비되지 않았어요.',
};

async function readErrorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const body = (await response.json()) as { message?: string };
    if (typeof body?.message === 'string' && body.message.trim()) return body.message;
  } catch {
    // Non-JSON response body.
  }
  return HTTP_ERRORS[response.status] || fallback;
}

function toKoreanNetworkError(error: unknown, fallback: string): Error {
  if (error instanceof LensHttpError) return error;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return new Error('인터넷 연결이 끊겨 있어요. 연결을 확인한 뒤 다시 시도해 주세요.');
  }
  if (error instanceof DOMException && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
    return new Error('서버 응답 시간이 초과되었어요. 잠시 후 다시 시도해 주세요.');
  }
  if (error instanceof TypeError) {
    return new Error('서버에 연결할 수 없어요. 네트워크 상태나 테스트 서버 실행 여부를 확인해 주세요.');
  }
  if (error instanceof SyntaxError) {
    return new Error('서버 응답을 올바르게 읽지 못했어요. 잠시 후 다시 시도해 주세요.');
  }
  if (error instanceof Error && !/failed to fetch|load failed|networkerror|signal timed out/i.test(error.message)) {
    return error;
  }
  return new Error(fallback);
}

async function lensFetch(
  input: string,
  init: RequestInit,
  fallbackError: string,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('인터넷 연결이 끊겨 있어요. 연결을 확인한 뒤 다시 시도해 주세요.');
  }
  try {
    const res = await fetcher(input, init);
    if (!res.ok) {
      throw new LensHttpError(res.status, await readErrorMessage(res, fallbackError));
    }
    return res;
  } catch (error) {
    throw toKoreanNetworkError(error, fallbackError);
  }
}

export async function fetchLensCapabilities(
  endpoint: string,
  fetcher: typeof fetch = fetch,
): Promise<LensCapabilities> {
  const res = await lensFetch(
    `${endpoint}/lens/capabilities`,
    { method: 'GET', signal: AbortSignal.timeout(8_000), credentials: 'omit', cache: 'no-store' },
    '서버 상태를 확인하지 못했어요.',
    fetcher,
  );
  try {
    return lensCapabilitiesSchema.parse(await res.json());
  } catch (e) {
    throw toKoreanNetworkError(e, '서버 상태 형식을 읽지 못했어요.');
  }
}

export async function createGuestNameSession(
  endpoint: string,
  input: string | { displayName: string; claimOwnerId?: string; claimCode?: string },
  fetcher: typeof fetch = fetch,
): Promise<GuestSession> {
  const payload = typeof input === 'string' ? { displayName: input } : input;
  const res = await lensFetch(
    `${endpoint}/lens/session/guest`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10_000),
      credentials: 'omit',
      cache: 'no-store',
    },
    '임시 아이디를 만들지 못했어요.',
    fetcher,
  );
  try {
    return guestSessionSchema.parse(await res.json());
  } catch (e) {
    throw toKoreanNetworkError(e, '임시 아이디 응답을 읽지 못했어요.');
  }
}

export async function identifyPlantPhoto(
  endpoint: string,
  input: { photo: string; hintName?: string; token?: string },
  fetcher: typeof fetch = fetch,
): Promise<LensIdentifyResponse> {
  const res = await lensFetch(
    `${endpoint}/lens/identify`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(input.token ? { Authorization: `Bearer ${input.token}` } : {}),
      },
      body: JSON.stringify({
        photo: input.photo,
        ...(input.hintName ? { hintName: input.hintName } : {}),
      }),
      signal: AbortSignal.timeout(25_000),
      credentials: 'omit',
      cache: 'no-store',
    },
    '식물을 알아보지 못했어요. 다시 시도해 주세요.',
    fetcher,
  );
  try {
    return lensIdentifyResponseSchema.parse(await res.json());
  } catch (e) {
    throw toKoreanNetworkError(e, '식별 결과를 읽지 못했어요.');
  }
}

export async function fetchSpeciesGuide(
  endpoint: string | null,
  scientificName: string,
  commonName?: string,
  fetcher: typeof fetch = fetch,
): Promise<SpeciesGuide | null> {
  const local = findCuratedGuide(scientificName, commonName);
  if (local) {
    const { aliases: _aliases, ...rest } = local;
    return speciesGuideSchema.parse(rest);
  }
  if (!endpoint) return null;
  try {
    const res = await lensFetch(
      `${endpoint}/lens/species-guide`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scientificName, ...(commonName ? { commonName } : {}) }),
        signal: AbortSignal.timeout(15_000),
        credentials: 'omit',
        cache: 'no-store',
      },
      '도감 정보를 불러오지 못했어요.',
      fetcher,
    );
    const data = (await res.json()) as { guide?: unknown };
    return data.guide ? speciesGuideSchema.parse(data.guide) : null;
  } catch {
    return null;
  }
}

export function answerSpeciesQuestionLocal(guide: SpeciesGuide, question: string): SpeciesAskResponse {
  if (isSafetyRestrictedQuestion(question)) {
    return speciesAskResponseSchema.parse({
      answer: SAFETY_BLOCKED_ANSWER,
      source: 'safety-policy',
      blockedBySafety: true,
      followUpSuggestions: guide.suggestedQuestions.slice(0, 2),
    });
  }
  const q = question.normalize('NFC');
  let matched = '';
  if (/닮|비슷|차이|구별/.test(q) && guide.similarSpecies.length > 0) {
    matched = `${guide.koreanName}와(과) 닮은 식물의 구별 포인트예요.\n${guide.similarSpecies.map((s) => `• ${s.name}: ${s.difference}`).join('\n')}`;
  } else if (/빛|햇빛|물|키우|화분|흙|온도|환경/.test(q)) {
    const g = guide.growingBasics;
    matched = `${guide.koreanName}의 기본 생육 환경이에요.\n• 햇빛: ${g.light}\n• 물: ${g.water}\n• 흙과 온도: ${g.soilAndTemp}`;
  } else if (/계절|봄|여름|가을|겨울|언제|열매|꽃/.test(q)) {
    matched = `${guide.koreanName}의 계절 이야기예요.\n${guide.seasonStory}`;
  } else {
    matched = `${guide.koreanName}(${guide.scientificName})의 핵심 관찰 단서예요.\n• ${guide.keyFeatures.join('\n• ')}`;
  }
  return speciesAskResponseSchema.parse({
    answer: matched.slice(0, 1150),
    source: guide.source === 'curated-catalog' ? 'curated-match' : 'fallback',
    blockedBySafety: false,
    followUpSuggestions: guide.suggestedQuestions.slice(0, 3),
  });
}

export async function askSpeciesQuestion(
  endpoint: string | null,
  input: { scientificName: string; commonName?: string; question: string; guide?: SpeciesGuide | null },
  fetcher: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<SpeciesAskResponse> {
  if (isSafetyRestrictedQuestion(input.question)) {
    return speciesAskResponseSchema.parse({
      answer: SAFETY_BLOCKED_ANSWER,
      source: 'safety-policy',
      blockedBySafety: true,
      followUpSuggestions: [
        '비슷한 식물과 구별하는 잎·꽃 포인트가 있나요?',
        '어느 계절에 가장 잘 관찰되나요?',
      ],
    });
  }
  if (!endpoint || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    if (input.guide) return answerSpeciesQuestionLocal(input.guide, input.question);
    throw new Error('인터넷에 연결되어 있지 않아 실시간 답변을 가져올 수 없어요.');
  }
  try {
    const res = await lensFetch(
      `${endpoint}/lens/species-ask`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scientificName: input.scientificName,
          ...(input.commonName ? { commonName: input.commonName } : {}),
          question: input.question,
        }),
        signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(15_000)]) : AbortSignal.timeout(15_000),
        credentials: 'omit',
        cache: 'no-store',
      },
      '답변을 가져오지 못했어요.',
      fetcher,
    );
    return speciesAskResponseSchema.parse(await res.json());
  } catch (err) {
    if (input.guide && !(err instanceof DOMException && err.name === 'AbortError')) {
      return answerSpeciesQuestionLocal(input.guide, input.question);
    }
    throw toKoreanNetworkError(err, '답변을 가져오지 못했어요.');
  }
}

export async function listVaultRecords(
  endpoint: string,
  token: string,
  fetcher: typeof fetch = fetch,
): Promise<VaultRecord[]> {
  const res = await lensFetch(
    `${endpoint}/lens/vault`,
    {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10_000),
      credentials: 'omit',
      cache: 'no-store',
    },
    '서버 보관함을 불러오지 못했어요.',
    fetcher,
  );
  try {
    const data = (await res.json()) as { items?: unknown[] };
    return (data.items ?? []).map((item) => vaultRecordSchema.parse(item));
  } catch (e) {
    throw toKoreanNetworkError(e, '보관함 데이터를 읽지 못했어요.');
  }
}

export async function saveVaultObservation(
  endpoint: string,
  token: string,
  input: {
    id?: string;
    photo: string;
    speciesKorean: string;
    scientificName: string;
    confidence: number;
    candidates: LensIdentifyResponse['candidates'];
    guide?: SpeciesGuide | null;
    notes?: string;
    observedOn?: string;
  },
  fetcher: typeof fetch = fetch,
): Promise<VaultRecord> {
  const res = await lensFetch(
    `${endpoint}/lens/vault`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        ...(input.id ? { id: input.id } : {}),
        photo: input.photo,
        speciesKorean: input.speciesKorean,
        scientificName: input.scientificName,
        confidence: input.confidence,
        candidates: input.candidates,
        ...(input.guide ? { guide: input.guide } : {}),
        notes: input.notes ?? '',
        ...(input.observedOn ? { observedOn: input.observedOn } : {}),
      }),
      signal: AbortSignal.timeout(15_000),
      credentials: 'omit',
      cache: 'no-store',
    },
    '서버에 사진을 저장하지 못했어요.',
    fetcher,
  );
  try {
    const data = (await res.json()) as { record?: unknown };
    return vaultRecordSchema.parse(data.record);
  } catch (e) {
    throw toKoreanNetworkError(e, '저장 결과를 읽지 못했어요.');
  }
}

export async function updateVaultObservation(
  endpoint: string,
  token: string,
  id: string,
  patch: {
    speciesKorean?: string;
    scientificName?: string;
    confidence?: number;
    notes?: string;
    guide?: SpeciesGuide;
  },
  fetcher: typeof fetch = fetch,
): Promise<VaultRecord> {
  const res = await lensFetch(
    `${endpoint}/lens/vault/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(patch),
      signal: AbortSignal.timeout(10_000),
      credentials: 'omit',
      cache: 'no-store',
    },
    '기록을 수정하지 못했어요.',
    fetcher,
  );
  try {
    const data = (await res.json()) as { record?: unknown };
    return vaultRecordSchema.parse(data.record);
  } catch (e) {
    throw toKoreanNetworkError(e, '수정 결과를 읽지 못했어요.');
  }
}

export async function deleteVaultObservation(
  endpoint: string,
  token: string,
  id: string,
  fetcher: typeof fetch = fetch,
): Promise<void> {
  await lensFetch(
    `${endpoint}/lens/vault/${encodeURIComponent(id)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10_000),
      credentials: 'omit',
      cache: 'no-store',
    },
    '서버에서 삭제하지 못했어요.',
    fetcher,
  );
}

export async function fetchAuthorizedPhotoObjectUrl(
  endpoint: string,
  photoPath: string,
  token: string,
  signal?: AbortSignal,
  fetcher: typeof fetch = fetch,
): Promise<string> {
  // Never send Bearer token to third-party or arbitrary paths
  const endpointUrl = new URL(endpoint);
  const resolvedUrl = new URL(photoPath, endpointUrl);
  if (resolvedUrl.origin !== endpointUrl.origin || !resolvedUrl.pathname.startsWith('/lens/vault/photo/')) {
    throw new Error('허용되지 않은 사진 경로예요.');
  }
  const res = await lensFetch(
    resolvedUrl.href,
    {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(12_000)]) : AbortSignal.timeout(12_000),
      credentials: 'omit',
      cache: 'no-store',
    },
    '사진을 불러오지 못했어요.',
    fetcher,
  );
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

export async function revokeGuestSession(
  endpoint: string,
  token: string,
  fetcher: typeof fetch = fetch,
): Promise<void> {
  if (!token.startsWith('lens-guest.')) return;
  await lensFetch(
    `${endpoint}/lens/session/guest/revoke`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(5_000),
      credentials: 'omit',
      cache: 'no-store',
    },
    '게스트 세션 정리에 실패했어요.',
    fetcher,
  );
}
