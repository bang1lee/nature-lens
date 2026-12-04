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

function resolveClientIp(request, peerIp, trustProxy) {
  if (trustProxy) {
    const cf = request.headers.get('cf-connecting-ip')?.trim();
    if (cf) return cf;
    const xff = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
    if (xff) return xff;
  }
  return peerIp || '127.0.0.1';
}

function clientRateKey(request, peerIp, trustProxy, prefix) {
  return `${prefix}:${resolveClientIp(request, peerIp, trustProxy)}`;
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
  const trustProxy = config.trustProxy === true;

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
        }),
      );
    }

    if (path === '/lens/session/guest' && method === 'POST') {
      if (!vault || !guestNameAuthEnabled) return send(403, { error: 'guest-auth-disabled' });
      if (!checkWindowRate(clientRateKey(request, peerIp, trustProxy, 'guest-session'), 20)) {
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
        return send(
          200,
          vault.issueGuestNameSession(parsed.data.displayName, {
            claimOwnerId: parsed.data.claimOwnerId,
            claimCode: parsed.data.claimCode,
          }),
        );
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
      if (!checkWindowRate(clientRateKey(request, peerIp, trustProxy, 'identify'), 30)) {
        return send(429, { error: 'rate-limited' });
      }
      const parsedBody = await readBoundedJson(request, send);
      if (parsedBody.errorResponse) return parsedBody.errorResponse;
      const parsed = lensIdentifyRequestSchema.safeParse(parsedBody.raw);
      if (!parsed.success) return send(400, { error: 'invalid-request' });

      const actor = await resolveActor(request, { vault, authenticate, guestNameAuthEnabled });
      const usePlantNet = Boolean(config.enabled && config.keys?.plant && !config.demoIdentify);

      if (usePlantNet) {
        const rateKey = actor ? actor.id : clientRateKey(request, peerIp, trustProxy, 'anon-identify');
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
      const geminiKey = config.geminiKey && consumeDailyGeminiBudget() ? config.geminiKey : '';
      const guide = top
        ? await generateSpeciesGuide({
            scientificName: top.scientificName,
            commonName: top.commonName,
            geminiKey,
            cacheStore: vault,
            fetcher: geminiFetcher,
            allowCommonNameForPrompt: true,
          })
        : null;

      return send(200, lensIdentifyResponseSchema.parse({ ...identifyResult, guide }));
    }

    if (path === '/lens/species-guide' && method === 'POST') {
      if (!checkWindowRate(clientRateKey(request, peerIp, trustProxy, 'species-guide'), 40)) {
        return send(429, { error: 'rate-limited' });
      }
      const parsedBody = await readBoundedJson(request, send);
      if (parsedBody.errorResponse) return parsedBody.errorResponse;
      const parsed = speciesGuideRequestSchema.safeParse(parsedBody.raw);
      if (!parsed.success) return send(400, { error: 'invalid-request' });
      const geminiKey = config.geminiKey && consumeDailyGeminiBudget() ? config.geminiKey : '';
      const guide = await generateSpeciesGuide({
        scientificName: parsed.data.scientificName,
        commonName: parsed.data.commonName || '',
        geminiKey,
        cacheStore: vault,
        fetcher: geminiFetcher,
        allowCommonNameForPrompt: false,
      });
      return send(200, { guide });
    }

    if (path === '/lens/species-ask' && method === 'POST') {
      if (!checkWindowRate(clientRateKey(request, peerIp, trustProxy, 'species-ask'), 30)) {
        return send(429, { error: 'rate-limited' });
      }
      const parsedBody = await readBoundedJson(request, send);
      if (parsedBody.errorResponse) return parsedBody.errorResponse;
      const parsed = speciesAskRequestSchema.safeParse(parsedBody.raw);
      if (!parsed.success) return send(400, { error: 'invalid-request' });
      const geminiKey = config.geminiKey && consumeDailyGeminiBudget() ? config.geminiKey : '';
      const result = await answerSpeciesQuestion({
        scientificName: parsed.data.scientificName,
        commonName: parsed.data.commonName || '',
        question: parsed.data.question,
        geminiKey,
        cacheStore: vault,
        fetcher: geminiFetcher,
      });
      return send(200, result);
    }

    if (!vault) return send(503, { error: 'vault-not-configured' });

    const actor = await resolveActor(request, { vault, authenticate, guestNameAuthEnabled });
    if (!actor) return send(401, { error: 'login-required' });

    if (path === '/lens/vault' && method === 'GET') {
      return send(200, { items: vault.listObservations(actor.id) });
    }

    if (path === '/lens/vault' && method === 'POST') {
      if (!checkWindowRate(clientRateKey(request, peerIp, trustProxy, `vault-write:${actor.id}`), 30)) {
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
        if (!checkWindowRate(clientRateKey(request, peerIp, trustProxy, `vault-write:${actor.id}`), 40)) {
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
