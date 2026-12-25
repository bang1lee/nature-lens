import { isIP } from 'node:net';
import {
  guestNameRequestSchema,
  lensCapabilitiesSchema,
  lensIdentifyRequestSchema,
  lensIdentifyResponseSchema,
  speciesAskRequestSchema,
  speciesGuideRequestSchema,
  vaultCreateSchema,
  vaultPatchSchema,
} from '../src/lib/lens/contract.ts';
import {
  CAMP_CODE_RE,
  campBoardCreateSchema,
  campCardCreateSchema,
  campCommentCreateSchema,
  campDeleteRequestSchema,
  campModerateRequestSchema,
  campReactRequestSchema,
  campTeacherViewRequestSchema,
  normalizeCampCode,
  restoredCampCardId,
} from '../src/lib/lens/camp-contract.ts';
import {
  answerSpeciesQuestion,
  demoIdentifyFromPhoto,
  generateSpeciesGuide,
} from './species-guide.mjs';

const MAX_BODY_BYTES = 5_850_000;
const MAX_RATE_BUCKETS = 2000;
const MAX_DAILY_GEMINI_CALLS = 300;

const rateBuckets = new Map();
function checkWindowRate(key, maxPerMinute = 40) {
  const now = Date.now();
  const bucket = rateBuckets.get(key) || [];
  const fresh = bucket.filter((ts) => now - ts < 60_000);
  if (fresh.length >= maxPerMinute) return false;
  fresh.push(now);
  rateBuckets.set(key, fresh);
  if (rateBuckets.size > MAX_RATE_BUCKETS) {
    for (const [k, v] of rateBuckets) {
      if (v.every((ts) => now - ts >= 60_000)) rateBuckets.delete(k);
    }
    while (rateBuckets.size > MAX_RATE_BUCKETS) {
      const oldestKey = rateBuckets.keys().next().value;
      if (oldestKey === undefined) break;
      rateBuckets.delete(oldestKey);
    }
  }
  return true;
}

const dailyGeminiCounts = new Map();
function consumeDailyGeminiBudget() {
  const today = new Date().toISOString().slice(0, 10);
  const current = dailyGeminiCounts.get(today) || 0;
  if (current >= MAX_DAILY_GEMINI_CALLS) return false;
  dailyGeminiCounts.clear();
  dailyGeminiCounts.set(today, current + 1);
  return true;
}

const PIN_LOCK_WINDOW_MS = 15 * 60_000;
const MAX_PIN_FAILURES_PER_BOARD = 8;
const campPinFailures = new Map();

function checkBoardPinLock(rawCode) {
  const code = normalizeCampCode(rawCode);
  if (!code) return false;
  const now = Date.now();
  const timestamps = (campPinFailures.get(code) || []).filter((ts) => now - ts < PIN_LOCK_WINDOW_MS);
  if (timestamps.length === 0) {
    campPinFailures.delete(code);
    return false;
  }
  campPinFailures.set(code, timestamps);
  return timestamps.length >= MAX_PIN_FAILURES_PER_BOARD;
}

function recordBoardPinFailure(rawCode) {
  const code = normalizeCampCode(rawCode);
  if (!code) return;
  const now = Date.now();
  const timestamps = (campPinFailures.get(code) || []).filter((ts) => now - ts < PIN_LOCK_WINDOW_MS);
  timestamps.push(now);
  campPinFailures.set(code, timestamps);
  if (campPinFailures.size > MAX_RATE_BUCKETS) {
    for (const [k, v] of campPinFailures) {
      if (v.every((ts) => now - ts >= PIN_LOCK_WINDOW_MS)) campPinFailures.delete(k);
    }
    while (campPinFailures.size > MAX_RATE_BUCKETS) {
      const oldestKey = campPinFailures.keys().next().value;
      if (oldestKey === undefined) break;
      campPinFailures.delete(oldestKey);
    }
  }
}

function clearBoardPinFailures(rawCode) {
  const code = normalizeCampCode(rawCode);
  if (!code) return;
  campPinFailures.delete(code);
}

function resolveClientIp(request, peerIp, config) {
  if (config?.trustProxy === true) {
    const mode = config.trustProxyMode === 'cloudflare' ? 'cloudflare' : 'standard';
    if (mode === 'cloudflare') {
      const cf = request.headers.get('cf-connecting-ip')?.trim();
      if (cf && isIP(cf) !== 0) return cf;
    }
    const rawXff = request.headers.get('x-forwarded-for');
    if (rawXff) {
      const ips = rawXff
        .split(',')
        .map((part) => part.trim())
        .filter((part) => isIP(part) !== 0);
      if (ips.length > 0) {
        const hops = Number.isInteger(config.trustProxyHops) && config.trustProxyHops > 0 ? config.trustProxyHops : 1;
        return ips[Math.max(0, ips.length - hops)];
      }
    }
  }
  return peerIp || '127.0.0.1';
}

function clientRateKey(request, peerIp, config, prefix) {
  return `${prefix}:${resolveClientIp(request, peerIp, config)}`;
}

async function readBoundedJson(request, send) {
  if (!request.headers.get('content-type')?.startsWith('application/json')) {
    return { errorResponse: send(415, { error: 'invalid-format' }) };
  }
  try {
    const reader = request.body?.getReader();
    if (!reader) return { errorResponse: send(400, { error: 'invalid-request' }) };
    const chunks = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY_BYTES) {
        await reader.cancel();
        return { errorResponse: send(413, { error: 'image-too-large' }) };
      }
      chunks.push(value);
    }
    return { raw: JSON.parse(Buffer.concat(chunks).toString('utf8')) };
  } catch {
    return { errorResponse: send(400, { error: 'invalid-request' }) };
  }
}

async function resolveActor(request, { vault, authenticate, guestNameAuthEnabled }) {
  const auth = request.headers.get('authorization');
  if (!auth?.startsWith('Bearer ')) return null;
  const token = auth.slice(7).trim();
  if (!token) return null;
  if (token.startsWith('lens-guest.')) {
    if (!guestNameAuthEnabled || !vault) return null;
    return vault.verifyGuestNameToken(token);
  }
  try {
    const identity = await authenticate(token);
    if (
      !identity ||
      typeof identity.id !== 'string' ||
      !identity.id ||
      identity.id.startsWith('guest:') ||
      identity.isAnonymous === true
    ) {
      return null;
    }
    return { id: identity.id, isAnonymous: false, authType: 'supabase' };
  } catch {
    return null;
  }
}

export async function handleLensRequest({
  path,
  method,
  request,
  peerIp = '',
  corsHeaders,
  config,
  authenticate,
  ledger,
  sanitize,
  provider,
  vault,
  camp = undefined,
  geminiFetcher = fetch,
}) {
  const headers = {
    ...corsHeaders,
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
  };
  const send = (status, body) => new Response(JSON.stringify(body), { status, headers });
  const guestNameAuthEnabled = config.guestNameAuthEnabled === true;

  try {
    if (path === '/lens/capabilities' && method === 'GET') {
      return send(
        200,
        lensCapabilitiesSchema.parse({
          vault: Boolean(vault),
          guestNameAuth: Boolean(vault && guestNameAuthEnabled),
          gemini: Boolean(config.geminiKey),
          plantnet: Boolean(config.enabled && config.keys?.plant),
          demoIdentify: Boolean(config.demoIdentify),
          campPreview: true,
          campBoard: Boolean(camp),
        }),
      );
    }

    if (path === '/lens/session/guest' && method === 'POST') {
      if (!vault || !guestNameAuthEnabled) return send(403, { error: 'guest-auth-disabled' });
      if (!checkWindowRate(clientRateKey(request, peerIp, config, 'guest-session'), 20)) {
        return send(429, { error: 'rate-limited' });
      }
      const parsedBody = await readBoundedJson(request, send);
      if (parsedBody.errorResponse) return parsedBody.errorResponse;
      const parsed = guestNameRequestSchema.safeParse(parsedBody.raw);
      if (!parsed.success) {
        return send(400, {
          error: 'invalid-display-name',
          message: parsed.error.issues[0]?.message || '이름을 다시 확인해 주세요.',
        });
      }
      try {
        const issued =
          typeof vault.issueGuestNameSessionAsync === 'function'
            ? await vault.issueGuestNameSessionAsync(parsed.data.displayName, {
                claimOwnerId: parsed.data.claimOwnerId,
                claimCode: parsed.data.claimCode,
              })
            : vault.issueGuestNameSession(parsed.data.displayName, {
                claimOwnerId: parsed.data.claimOwnerId,
                claimCode: parsed.data.claimCode,
              });
        return send(200, issued);
      } catch (err) {
        if (err instanceof Error && err.message === 'guest-claim-denied') {
          return send(403, { error: 'guest-claim-denied', message: '이어가기 코드나 이름이 일치하지 않아요.' });
        }
        throw err;
      }
    }

    if (path === '/lens/session/guest/revoke' && method === 'POST') {
      if (!vault || !guestNameAuthEnabled) return send(403, { error: 'guest-auth-disabled' });
      const actor = await resolveActor(request, { vault, authenticate, guestNameAuthEnabled });
      if (!actor || actor.authType !== 'guest-name') return send(401, { error: 'login-required' });
      vault.revokeGuestTokens(actor.id);
      return send(200, { revoked: true });
    }

    if (path === '/lens/identify' && method === 'POST') {
      if (!checkWindowRate(clientRateKey(request, peerIp, config, 'identify'), 30)) {
        return send(429, { error: 'rate-limited' });
      }
      const parsedBody = await readBoundedJson(request, send);
      if (parsedBody.errorResponse) return parsedBody.errorResponse;
      const parsed = lensIdentifyRequestSchema.safeParse(parsedBody.raw);
      if (!parsed.success) return send(400, { error: 'invalid-request' });

      const actor = await resolveActor(request, { vault, authenticate, guestNameAuthEnabled });
      const usePlantNet = Boolean(config.enabled && config.keys?.plant && !config.demoIdentify);

      if (usePlantNet) {
        const rateKey = actor ? actor.id : clientRateKey(request, peerIp, config, 'anon-identify');
        try {
          const reserved = await ledger.reserve(rateKey, crypto.randomUUID());
          if (reserved !== 'ok') return send(reserved === 'duplicate' ? 409 : 429, { error: reserved });
        } catch {
          return send(503, { error: 'temporarily-unavailable' });
        }
      } else if (!config.demoIdentify) {
        return send(503, { error: 'not-configured' });
      }

      let jpeg;
      try {
        jpeg = await sanitize(parsed.data.photo);
      } catch {
        return send(400, { error: 'invalid-image' });
      }

      let identifyResult;
      if (usePlantNet) {
        try {
          const live = await provider('plant', jpeg, config.keys);
          identifyResult = {
            state: live.state === 'candidates' ? 'candidates' : 'uncertain',
            provider: 'plantnet',
            candidates: live.candidates,
          };
        } catch {
          if (!config.demoIdentify) return send(502, { error: 'provider-unavailable' });
          identifyResult = demoIdentifyFromPhoto(jpeg, parsed.data.hintName);
        }
      } else {
        identifyResult = demoIdentifyFromPhoto(jpeg, parsed.data.hintName);
      }

      const top = identifyResult.candidates[0];
      const guide = top
        ? await generateSpeciesGuide({
            scientificName: top.scientificName,
            commonName: top.commonName,
            geminiKey: config.geminiKey || '',
            cacheStore: vault,
            fetcher: geminiFetcher,
            allowCommonNameForPrompt: true,
            consumeGeminiBudget: consumeDailyGeminiBudget,
          })
        : null;

      return send(200, lensIdentifyResponseSchema.parse({ ...identifyResult, guide }));
    }

    if (path === '/lens/species-guide' && method === 'POST') {
      if (!checkWindowRate(clientRateKey(request, peerIp, config, 'species-guide'), 40)) {
        return send(429, { error: 'rate-limited' });
      }
      const parsedBody = await readBoundedJson(request, send);
      if (parsedBody.errorResponse) return parsedBody.errorResponse;
      const parsed = speciesGuideRequestSchema.safeParse(parsedBody.raw);
      if (!parsed.success) return send(400, { error: 'invalid-request' });
      const guide = await generateSpeciesGuide({
        scientificName: parsed.data.scientificName,
        commonName: parsed.data.commonName || '',
        geminiKey: config.geminiKey || '',
        cacheStore: vault,
        fetcher: geminiFetcher,
        allowCommonNameForPrompt: false,
        consumeGeminiBudget: consumeDailyGeminiBudget,
      });
      return send(200, { guide });
    }

    if (path === '/lens/species-ask' && method === 'POST') {
      if (!checkWindowRate(clientRateKey(request, peerIp, config, 'species-ask'), 30)) {
        return send(429, { error: 'rate-limited' });
      }
      const parsedBody = await readBoundedJson(request, send);
      if (parsedBody.errorResponse) return parsedBody.errorResponse;
      const parsed = speciesAskRequestSchema.safeParse(parsedBody.raw);
      if (!parsed.success) return send(400, { error: 'invalid-request' });
      const result = await answerSpeciesQuestion({
        scientificName: parsed.data.scientificName,
        commonName: parsed.data.commonName || '',
        question: parsed.data.question,
        geminiKey: config.geminiKey || '',
        cacheStore: vault,
        fetcher: geminiFetcher,
        consumeGeminiBudget: consumeDailyGeminiBudget,
      });
      return send(200, result);
    }

    if (path.startsWith('/lens/camp/')) {
      if (!camp) return send(503, { error: 'camp-not-configured' });
      const optionalActor = vault
        ? await resolveActor(request, { vault, authenticate, guestNameAuthEnabled })
        : null;

      if (path.startsWith('/lens/camp/photo/') && method === 'GET') {
        const cardId = path.slice('/lens/camp/photo/'.length);
        const bytes = camp.readPhoto(cardId);
        if (!bytes) return send(404, { error: 'not-found' });
        return new Response(bytes, {
          status: 200,
          headers: {
            ...corsHeaders,
            'Content-Type': 'image/jpeg',
            'Cache-Control': 'private, no-store',
            'Cross-Origin-Resource-Policy': 'cross-origin',
            'X-Content-Type-Options': 'nosniff',
            'X-Frame-Options': 'DENY',
          },
        });
      }

      if (path === '/lens/camp/boards' && method === 'POST') {
        if (!optionalActor) return send(401, { error: 'login-required' });
        if (!checkWindowRate(clientRateKey(request, peerIp, config, `camp-board:${optionalActor.id}`), 12)) {
          return send(429, { error: 'rate-limited' });
        }
        const parsedBody = await readBoundedJson(request, send);
        if (parsedBody.errorResponse) return parsedBody.errorResponse;
        const parsed = campBoardCreateSchema.safeParse(parsedBody.raw);
        if (!parsed.success) {
          return send(400, {
            error: 'invalid-request',
            message: parsed.error.issues[0]?.message || '캠프 방 정보를 다시 확인해 주세요.',
          });
        }
        try {
          const data = camp.createBoard({
            ...parsed.data,
            creatorOwnerId: optionalActor.id,
          });
          return send(201, data);
        } catch (err) {
          if (err instanceof Error && err.message === 'class-code-taken') {
            return send(409, { error: 'class-code-taken', message: '이미 사용 중인 반 코드예요.' });
          }
          if (err instanceof Error && err.message === 'board-quota-exceeded') {
            return send(429, { error: 'board-quota-exceeded', message: '생성할 수 있는 캠프 방 한도에 도달했어요.' });
          }
          if (err instanceof Error && err.message === 'safety-claim-blocked') {
            return send(400, { error: 'safety-blocked', message: '식용·약용·독성 문구는 쓸 수 없어요.' });
          }
          if (err instanceof Error && err.message === 'personal-contact-blocked') {
            return send(400, { error: 'personal-contact-blocked', message: '전화번호·이메일 등 개인정보는 적을 수 없어요.' });
          }
          throw err;
        }
      }

      if (path.startsWith('/lens/camp/boards/')) {
        const rest = path.slice('/lens/camp/boards/'.length);
        const parts = rest.split('/').filter(Boolean);
        if (parts.length === 1 && method === 'GET') {
          // Boards are for participants: the code is the invite. Slow down code guessing.
          if (!checkWindowRate(clientRateKey(request, peerIp, config, 'camp-read'), 120)) {
            return send(429, { error: 'rate-limited', message: '잠시 후 다시 시도해 주세요.' });
          }
          const data = camp.getBoardWithCards(parts[0], optionalActor?.id || '', false);
          return data ? send(200, data) : send(404, { error: 'board-not-found', message: '등록된 반 코드를 찾지 못했어요.' });
        }
        if (parts.length === 2 && parts[1] === 'teacher-view' && method === 'POST') {
          if (!checkWindowRate(clientRateKey(request, peerIp, config, 'camp-teacher-pin'), 15)) {
            return send(429, { error: 'rate-limited' });
          }
          let decodedCode = '';
          try {
            decodedCode = decodeURIComponent(parts[0]).trim().toUpperCase();
          } catch {
            return send(400, { error: 'invalid-request' });
          }
          if (!CAMP_CODE_RE.test(decodedCode)) {
            return send(400, { error: 'invalid-request' });
          }
          const boardCode = normalizeCampCode(decodedCode);
          if (!CAMP_CODE_RE.test(boardCode)) {
            return send(400, { error: 'invalid-request' });
          }
          if (checkBoardPinLock(boardCode)) {
            return send(429, {
              error: 'teacher-pin-locked',
              message: '선생님 PIN 시도가 여러 번 실패해 잠시 잠겼어요. 15분 뒤 다시 시도해 주세요.',
            });
          }
          const parsedBody = await readBoundedJson(request, send);
          if (parsedBody.errorResponse) return parsedBody.errorResponse;
          const parsed = campTeacherViewRequestSchema.safeParse(parsedBody.raw);
          if (!parsed.success) return send(400, { error: 'invalid-request' });
          if (!camp.boardExists(boardCode)) {
            return send(403, { error: 'teacher-pin-denied', message: '선생님 PIN이 맞지 않아요.' });
          }
          const pinOk =
            typeof camp.verifyTeacherPinAsync === 'function'
              ? await camp.verifyTeacherPinAsync(boardCode, parsed.data.teacherPin)
              : camp.verifyTeacherPin(boardCode, parsed.data.teacherPin);
          if (!pinOk) {
            recordBoardPinFailure(boardCode);
            return send(403, { error: 'teacher-pin-denied', message: '선생님 PIN이 맞지 않아요.' });
          }
          clearBoardPinFailures(boardCode);
          const data = camp.getBoardWithCards(boardCode, optionalActor?.id || '', true);
          return data ? send(200, data) : send(404, { error: 'board-not-found' });
        }
        if (parts.length === 2 && parts[1] === 'cards' && method === 'POST') {
          if (!optionalActor) return send(401, { error: 'login-required' });
          if (!checkWindowRate(clientRateKey(request, peerIp, config, `camp-write:${optionalActor.id}`), 30)) {
            return send(429, { error: 'rate-limited' });
          }
          const parsedBody = await readBoundedJson(request, send);
          if (parsedBody.errorResponse) return parsedBody.errorResponse;
          const parsed = campCardCreateSchema.safeParse(parsedBody.raw);
          if (!parsed.success) {
            return send(400, {
              error: 'invalid-request',
              message: parsed.error.issues[0]?.message || '올릴 카드 내용을 다시 확인해 주세요.',
            });
          }

          let jpegBuffer = null;
          let presetPhotoPath = '';
          if (parsed.data.photo.startsWith('data:image/')) {
            try {
              jpegBuffer = await sanitize(parsed.data.photo);
            } catch {
              return send(400, { error: 'invalid-image' });
            }
          } else {
            presetPhotoPath = parsed.data.photo;
          }

          try {
            const card = camp.createCard({
              originalCardId: parsed.data.restoreSource?.classCode === normalizeCampCode(parts[0]) ? parsed.data.restoreSource.cardId : null,
              restoredId: parsed.data.restoreSource ? await restoredCampCardId(parts[0], parsed.data.restoreSource) : null,
              classCode: parts[0],
              actor: optionalActor,
              teamName: parsed.data.teamName,
              missionId: parsed.data.missionId,
              speciesKorean: parsed.data.speciesKorean,
              scientificName: parsed.data.scientificName,
              jpegBuffer,
              presetPhotoPath,
              note: parsed.data.note,
              oneWord: parsed.data.oneWord,
            });
            return send(201, { card });
          } catch (err) {
            if (err instanceof Error && err.message === 'board-not-found') {
              return send(404, { error: 'board-not-found', message: '해당 캠프 방을 찾을 수 없어요.' });
            }
            if (err instanceof Error && err.message === 'camp-card-already-restored') {
              return send(409, { error: err.message, message: '이미 불러온 카드예요.' });
            }
            if (err instanceof Error && err.message === 'quota-exceeded') {
              return send(429, { error: 'quota-exceeded', message: '이 캠프 방에 올릴 수 있는 카드 한도에 도달했어요.' });
            }
            if (err instanceof Error && err.message === 'storage-quota-exceeded') {
              return send(507, {
                error: 'storage-quota-exceeded',
                message: '서버 사진 저장 용량 한도에 도달했어요. 기존 사진을 정리해 주세요.',
              });
            }
            if (err instanceof Error && err.message === 'safety-claim-blocked') {
              return send(400, { error: 'safety-blocked', message: '안전을 위해 식용·약용·독성 표현은 올릴 수 없어요.' });
            }
            if (err instanceof Error && err.message === 'personal-contact-blocked') {
              return send(400, { error: 'personal-contact-blocked', message: '전화번호·이메일 등 개인정보는 올릴 수 없어요.' });
            }
            throw err;
          }
        }
      }

      if (path.startsWith('/lens/camp/cards/')) {
        const rest = path.slice('/lens/camp/cards/'.length);
        const parts = rest.split('/').filter(Boolean);
        if (parts.length === 2) {
          const [cardId, action] = parts;
          if (action === 'react' && method === 'POST') {
            if (!optionalActor) return send(401, { error: 'login-required' });
            if (!checkWindowRate(clientRateKey(request, peerIp, config, `camp-react:${optionalActor.id}`), 60)) {
              return send(429, { error: 'rate-limited' });
            }
            const parsedBody = await readBoundedJson(request, send);
            if (parsedBody.errorResponse) return parsedBody.errorResponse;
            const parsed = campReactRequestSchema.safeParse(parsedBody.raw);
            if (!parsed.success) return send(400, { error: 'invalid-request' });
            const card = camp.toggleReaction(cardId, optionalActor.id, parsed.data.reaction);
            return card ? send(200, { card }) : send(404, { error: 'not-found' });
          }

          if (action === 'comments' && method === 'POST') {
            if (!optionalActor) return send(401, { error: 'login-required' });
            if (!checkWindowRate(clientRateKey(request, peerIp, config, `camp-comment:${optionalActor.id}`), 40)) {
              return send(429, { error: 'rate-limited' });
            }
            const parsedBody = await readBoundedJson(request, send);
            if (parsedBody.errorResponse) return parsedBody.errorResponse;
            const parsed = campCommentCreateSchema.safeParse(parsedBody.raw);
            if (!parsed.success) return send(400, { error: 'invalid-request' });
            try {
              const card = camp.addComment(cardId, optionalActor, parsed.data.text);
              return card ? send(201, { card }) : send(404, { error: 'not-found' });
            } catch (err) {
              if (err instanceof Error && err.message === 'safety-claim-blocked') {
                return send(400, { error: 'safety-blocked', message: '안전을 위해 식용·약용·독성 표현은 쓸 수 없어요.' });
              }
              if (err instanceof Error && err.message === 'personal-contact-blocked') {
                return send(400, { error: 'personal-contact-blocked', message: '전화번호·이메일 등 개인정보는 적을 수 없어요.' });
              }
              if (err instanceof Error && err.message === 'comment-limit-reached') {
                return send(429, { error: 'comment-limit-reached', message: '이 카드에 남길 수 있는 댓글 한도에 도달했어요.' });
              }
              throw err;
            }
          }

          if (action === 'moderate' && method === 'PATCH') {
            if (!checkWindowRate(clientRateKey(request, peerIp, config, 'camp-teacher-pin'), 15)) {
              return send(429, { error: 'rate-limited' });
            }
            const parsedBody = await readBoundedJson(request, send);
            if (parsedBody.errorResponse) return parsedBody.errorResponse;
            const parsed = campModerateRequestSchema.safeParse(parsedBody.raw);
            if (!parsed.success) return send(400, { error: 'invalid-request' });
            const targetClassCode = camp.getCardClassCode?.(cardId) || '';
            if (!targetClassCode) return send(404, { error: 'not-found' });
            if (checkBoardPinLock(targetClassCode)) {
              return send(429, {
                error: 'teacher-pin-locked',
                message: '선생님 PIN 시도가 여러 번 실패해 잠시 잠겼어요. 15분 뒤 다시 시도해 주세요.',
              });
            }
            const pinOk =
              typeof camp.verifyTeacherPinAsync === 'function'
                ? await camp.verifyTeacherPinAsync(targetClassCode, parsed.data.teacherPin)
                : camp.verifyTeacherPin(targetClassCode, parsed.data.teacherPin);
            if (!pinOk) {
              recordBoardPinFailure(targetClassCode);
              return send(403, { error: 'teacher-pin-denied', message: '선생님 PIN이 맞지 않아요.' });
            }
            clearBoardPinFailures(targetClassCode);
            const card = camp.moderateCard(cardId, parsed.data, optionalActor?.id || '', { pinVerified: true });
            return card ? send(200, { card }) : send(404, { error: 'not-found' });
          }

          if (action === 'delete' && method === 'POST') {
            if (!checkWindowRate(clientRateKey(request, peerIp, config, 'camp-delete'), 30)) {
              return send(429, { error: 'rate-limited' });
            }
            const parsedBody = await readBoundedJson(request, send);
            if (parsedBody.errorResponse) return parsedBody.errorResponse;
            const parsed = campDeleteRequestSchema.safeParse(parsedBody.raw);
            if (!parsed.success) return send(400, { error: 'invalid-request' });
            if (!optionalActor && !parsed.data.teacherPin) {
              return send(401, { error: 'login-required' });
            }
            let pinVerified = false;
            if (parsed.data.teacherPin) {
              if (!checkWindowRate(clientRateKey(request, peerIp, config, 'camp-teacher-pin'), 15)) {
                return send(429, { error: 'rate-limited' });
              }
              const targetClassCode = camp.getCardClassCode?.(cardId) || '';
              if (!targetClassCode) return send(404, { error: 'not-found' });
              if (checkBoardPinLock(targetClassCode)) {
                return send(429, {
                  error: 'teacher-pin-locked',
                  message: '선생님 PIN 시도가 여러 번 실패해 잠시 잠겼어요. 15분 뒤 다시 시도해 주세요.',
                });
              }
              pinVerified =
                typeof camp.verifyTeacherPinAsync === 'function'
                  ? await camp.verifyTeacherPinAsync(targetClassCode, parsed.data.teacherPin)
                  : camp.verifyTeacherPin(targetClassCode, parsed.data.teacherPin);
              if (!pinVerified) {
                recordBoardPinFailure(targetClassCode);
              } else {
                clearBoardPinFailures(targetClassCode);
              }
            }
            try {
              const deleted = camp.deleteCard(cardId, {
                actorId: optionalActor?.id || '',
                teacherPin: parsed.data.teacherPin || '',
                pinVerified,
              });
              return deleted ? send(200, { deleted: true, id: cardId }) : send(404, { error: 'not-found' });
            } catch (err) {
              if (err instanceof Error && err.message === 'forbidden') {
                return send(403, { error: 'forbidden', message: '본인이 올린 카드거나 선생님 PIN이 필요해요.' });
              }
              throw err;
            }
          }
        }
      }

      return send(404, { error: 'not-found' });
    }

    if (!vault) return send(503, { error: 'vault-not-configured' });

    const actor = await resolveActor(request, { vault, authenticate, guestNameAuthEnabled });
    if (!actor) return send(401, { error: 'login-required' });

    if (path === '/lens/vault' && method === 'GET') {
      return send(200, { items: vault.listObservations(actor.id) });
    }

    if (path === '/lens/vault' && method === 'POST') {
      if (!checkWindowRate(clientRateKey(request, peerIp, config, `vault-write:${actor.id}`), 30)) {
        return send(429, { error: 'rate-limited' });
      }
      const parsedBody = await readBoundedJson(request, send);
      if (parsedBody.errorResponse) return parsedBody.errorResponse;
      const parsed = vaultCreateSchema.safeParse(parsedBody.raw);
      if (!parsed.success) return send(400, { error: 'invalid-request' });

      let jpeg;
      try {
        jpeg = await sanitize(parsed.data.photo);
      } catch {
        return send(400, { error: 'invalid-image' });
      }

      try {
        const record = vault.createObservation(actor.id, parsed.data, jpeg);
        return send(201, { record });
      } catch (error) {
        if (error instanceof Error && error.message === 'id-conflict') {
          return send(409, { error: 'duplicate' });
        }
        if (error instanceof Error && error.message === 'quota-exceeded') {
          return send(429, { error: 'quota-exceeded', message: '보관함 최대 저장 건수에 도달했어요.' });
        }
        if (error instanceof Error && error.message === 'storage-quota-exceeded') {
          return send(507, {
            error: 'storage-quota-exceeded',
            message: '서버 사진 저장 용량 한도에 도달했어요. 기존 기록을 정리해 주세요.',
          });
        }
        return send(500, { error: 'vault-write-failed' });
      }
    }

    if (path.startsWith('/lens/vault/photo/') && method === 'GET') {
      const id = path.slice('/lens/vault/photo/'.length);
      const bytes = vault.readPhoto(actor.id, id);
      if (!bytes) return send(404, { error: 'not-found' });
      return new Response(bytes, {
        status: 200,
        headers: {
          ...corsHeaders,
          'Content-Type': 'image/jpeg',
          'Cache-Control': 'private, no-store',
          'X-Content-Type-Options': 'nosniff',
          'X-Frame-Options': 'DENY',
        },
      });
    }

    if (path.startsWith('/lens/vault/')) {
      const id = path.slice('/lens/vault/'.length);
      if (!id || id.includes('/')) return send(404, { error: 'not-found' });

      if (method === 'GET') {
        const record = vault.getObservation(actor.id, id);
        return record ? send(200, { record }) : send(404, { error: 'not-found' });
      }
      if (method === 'PATCH') {
        if (!checkWindowRate(clientRateKey(request, peerIp, config, `vault-write:${actor.id}`), 40)) {
          return send(429, { error: 'rate-limited' });
        }
        const parsedBody = await readBoundedJson(request, send);
        if (parsedBody.errorResponse) return parsedBody.errorResponse;
        const parsed = vaultPatchSchema.safeParse(parsedBody.raw);
        if (!parsed.success) return send(400, { error: 'invalid-request' });
        const record = vault.updateObservation(actor.id, id, parsed.data);
        return record ? send(200, { record }) : send(404, { error: 'not-found' });
      }
      if (method === 'DELETE') {
        const deleted = vault.deleteObservation(actor.id, id);
        return deleted ? send(200, { deleted: true, id }) : send(404, { error: 'not-found' });
      }
    }

    return send(404, { error: 'not-found' });
  } catch {
    return send(500, { error: 'internal-error' });
  }
}
