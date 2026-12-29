import { z } from 'zod';
import { identificationRequestSchema, identificationResultSchema } from '../../../src/lib/ai/contract.ts';
import { identifyWithProvider } from './providers.ts';
import { sanitizePhoto } from './photo.ts';

const discoverySubmission = identificationRequestSchema.extend({
  taxonGroup: z.literal('plant'),
  prediction: z.string().trim().min(1).max(140),
  reason: z.string().max(1000),
});
const discoveryAction = z.object({ id: z.uuid(), early: z.boolean().optional() }).strict();

export type IdentifyConfig = {
  enabled: boolean;
  origins: string[];
  keys: { plant: string; insect: string };
  policyUrl: string;
  discoveryEnabled: boolean;
  supabaseUrl: string;
  supabasePublishableKey: string;
  supabaseServiceRoleKey: string;
};

export type IdentifyDeps = {
  authenticate?: (token: string) => Promise<{ id: string; isAnonymous: boolean } | null>;
  reserve?: (user: string, requestId: string) => Promise<string>;
  discoveryAction?: (user: string, action: string, data: unknown) => Promise<Record<string, unknown>>;
  sanitize?: (photo: string) => Promise<Uint8Array>;
  provider?: typeof identifyWithProvider;
  fetcher?: typeof fetch;
};

export function gatewayPath(url: string, functionName = 'identify-gateway'): string {
  const pathname = new URL(url).pathname.replace(/\/+$/, '') || '/';
  const needle = `/${functionName}`;
  const index = pathname.lastIndexOf(needle);
  if (index >= 0) {
    const rest = pathname.slice(index + needle.length);
    return rest || '/';
  }
  return pathname;
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await crypto.subtle.digest('SHA-256', copy);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function readJsonBody(request: Request, send: (status: number, body: unknown) => Response) {
  const reader = request.body?.getReader();
  if (!reader) return { error: send(400, { error: 'invalid-request' }) };
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 5_650_000) {
      await reader.cancel();
      return { error: send(413, { error: 'image-too-large' }) };
    }
    chunks.push(value);
  }
  const joined = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    joined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return { raw: JSON.parse(new TextDecoder().decode(joined)) };
  } catch {
    return { error: send(400, { error: 'invalid-request' }) };
  }
}

export function createIdentifyGateway(config: IdentifyConfig, deps: IdentifyDeps = {}) {
  const fetcher = deps.fetcher ?? fetch;
  const sanitize = deps.sanitize ?? sanitizePhoto;
  const provider = deps.provider ?? identifyWithProvider;

  const authenticate = deps.authenticate ?? (async (token: string) => {
    if (!token || !config.supabaseUrl || !config.supabasePublishableKey) return null;
    const response = await fetcher(`${config.supabaseUrl.replace(/\/+$/, '')}/auth/v1/user`, {
      headers: { Authorization: `Bearer ${token}`, apikey: config.supabasePublishableKey },
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return null;
    const user = await response.json();
    if (!user || typeof user.id !== 'string' || !user.id || typeof user.is_anonymous !== 'boolean') return null;
    return { id: user.id, isAnonymous: user.is_anonymous };
  });

  const reserve = deps.reserve ?? (async (user: string, requestId: string) => {
    const response = await fetcher(`${config.supabaseUrl.replace(/\/+$/, '')}/rest/v1/rpc/reserve_identification`, {
      method: 'POST',
      headers: {
        apikey: config.supabaseServiceRoleKey,
        Authorization: `Bearer ${config.supabaseServiceRoleKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ p_user_id: user, p_request_id: requestId }),
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new Error('quota-unavailable');
    const result = await response.json();
    if (!['ok', 'duplicate', 'quota'].includes(result)) throw new Error('quota-unavailable');
    return result as string;
  });

  const discoveryAction = deps.discoveryAction ?? (async (user: string, action: string, data: unknown) => {
    const response = await fetcher(`${config.supabaseUrl.replace(/\/+$/, '')}/rest/v1/rpc/discovery_action`, {
      method: 'POST',
      headers: {
        apikey: config.supabaseServiceRoleKey,
        Authorization: `Bearer ${config.supabaseServiceRoleKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ p_user: user, p_action: action, p_data: data }),
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new Error('discovery-unavailable');
    return await response.json() as Record<string, unknown>;
  });

  return async (request: Request) => {
    const path = gatewayPath(request.url);
    if (path === '/health' && request.method === 'GET') {
      return new Response(JSON.stringify({ status: 'ok' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      });
    }

    const origin = request.headers.get('origin');
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      Vary: 'Origin',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
    };
    const send = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers });
    if (!origin || !config.origins.includes(origin)) return send(403, { error: 'origin-denied' });
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Authorization, Content-Type, apikey, x-client-info';
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });

    const policyOK = typeof config.policyUrl === 'string' && config.policyUrl.startsWith('https://');
    const available = Boolean(config.enabled && policyOK);
    const groups = available ? [...(config.keys.plant ? ['plant'] : []), ...(config.keys.insect ? ['insect'] : [])] : [];
    const discoveryOn = Boolean(config.discoveryEnabled && available && groups.includes('plant'));

    if (path === '/discovery-capabilities' && request.method === 'GET') return send(200, { discovery: discoveryOn });
    if (path === '/capabilities' && request.method === 'GET') return send(200, { groups, policyUrl: policyOK ? config.policyUrl : null });
    if ((path !== '/identify' && !path.startsWith('/discovery/')) || request.method !== 'POST') return send(404, { error: 'not-found' });
    if (!available) return send(503, { error: 'not-configured' });

    const token = request.headers.get('authorization');
    if (!token?.startsWith('Bearer ')) return send(401, { error: 'login-required' });
    let identity: { id: string; isAnonymous: boolean } | null;
    try { identity = await authenticate(token.slice(7)); } catch { return send(401, { error: 'login-required' }); }
    if (!identity || typeof identity.id !== 'string' || !identity.id || typeof identity.isAnonymous !== 'boolean') {
      return send(401, { error: 'login-required' });
    }
    if (identity.isAnonymous && path.startsWith('/discovery/')) return send(401, { error: 'login-required' });
    const user = identity.id;
    if (!request.headers.get('content-type')?.startsWith('application/json')) return send(415, { error: 'invalid-format' });

    const body = await readJsonBody(request, send);
    if ('error' in body && body.error) return body.error;
    const raw = body.raw;

    if (path.startsWith('/discovery/')) {
      if (!discoveryOn) return send(503, { error: 'not-configured' });
      try {
        return await handleDiscovery(path, raw, user, { reserve, discoveryAction, sanitize, provider, keys: config.keys, send });
      } catch {
        return send(503, { error: 'temporarily-unavailable' });
      }
    }

    const parsed = identificationRequestSchema.safeParse(raw);
    if (!parsed.success) return send(400, { error: 'invalid-request' });
    const data = parsed.data;
    if (!groups.includes(data.taxonGroup)) return send(503, { error: 'not-configured' });

    let reserved: string;
    try { reserved = await reserve(user, data.requestId); } catch { return send(503, { error: 'temporarily-unavailable' }); }
    if (reserved !== 'ok') return send(reserved === 'duplicate' ? 409 : 429, { error: reserved });

    let jpegBytes: Uint8Array;
    try { jpegBytes = await sanitize(data.photo); } catch { return send(400, { error: 'invalid-image' }); }
    if (discoveryOn) {
      try {
        await discoveryAction(user, 'seen', { hash: await sha256Hex(jpegBytes), observationId: data.observationId });
      } catch {
        return send(503, { error: 'temporarily-unavailable' });
      }
    }
    try {
      return send(200, identificationResultSchema.parse(await provider(data.taxonGroup, jpegBytes, config.keys, fetcher)));
    } catch {
      return send(502, { error: 'provider-unavailable' });
    }
  };
}

async function handleDiscovery(
  path: string,
  raw: unknown,
  user: string,
  ctx: {
    reserve: (user: string, requestId: string) => Promise<string>;
    discoveryAction: (user: string, action: string, data: unknown) => Promise<Record<string, unknown>>;
    sanitize: (photo: string) => Promise<Uint8Array>;
    provider: typeof identifyWithProvider;
    keys: { plant: string; insect: string };
    send: (status: number, body: unknown) => Response;
  },
) {
  if (path !== '/discovery/submit') {
    const parsed = discoveryAction.safeParse(raw);
    if (!parsed.success || !['/discovery/read', '/discovery/reveal'].includes(path)) return ctx.send(400, { error: 'invalid-request' });
    const result = await ctx.discoveryAction(user, path.endsWith('/read') ? 'read' : 'reveal', parsed.data);
    const error = typeof result.error === 'string' ? result.error : '';
    return ctx.send(error === 'not-found' ? 404 : error ? 409 : 200, result);
  }
  const parsed = discoverySubmission.safeParse(raw);
  if (!parsed.success) return ctx.send(400, { error: 'invalid-request' });
  const data = parsed.data;
  const reserved = await ctx.reserve(user, data.requestId);
  if (reserved !== 'ok') return ctx.send(reserved === 'duplicate' ? 409 : 429, { error: reserved });
  let jpegBytes: Uint8Array;
  try { jpegBytes = await ctx.sanitize(data.photo); } catch { return ctx.send(400, { error: 'invalid-image' }); }
  const round = await ctx.discoveryAction(user, 'begin', {
    hash: await sha256Hex(jpegBytes),
    observationId: data.observationId,
    prediction: data.prediction,
    reason: data.reason,
  });
  if (!round.fresh) return ctx.send(200, round);
  try {
    const result = identificationResultSchema.parse(await ctx.provider('plant', jpegBytes, ctx.keys));
    return ctx.send(200, await ctx.discoveryAction(user, 'complete', { id: round.id, result }));
  } catch {
    await ctx.discoveryAction(user, 'fail', { id: round.id });
    return ctx.send(502, { error: 'provider-unavailable', id: round.id });
  }
}

export function configFromEnv(env: Record<string, string | undefined>): IdentifyConfig {
  const origins = (env.IDENTIFY_ALLOWED_ORIGINS || '').split(',').map((x) => x.trim()).filter(Boolean);
  return {
    enabled: env.IDENTIFY_ENABLED === 'true' && Boolean(env.SUPABASE_URL && (env.SUPABASE_ANON_KEY || env.SUPABASE_PUBLISHABLE_KEY)),
    origins,
    keys: { plant: env.PLANTNET_API_KEY || '', insect: env.KINDWISE_INSECT_API_KEY || '' },
    policyUrl: env.IDENTIFY_POLICY_URL || '',
    discoveryEnabled: env.DISCOVERY_ENABLED === 'true',
    supabaseUrl: env.SUPABASE_URL || '',
    supabasePublishableKey: env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY || '',
    supabaseServiceRoleKey: env.SUPABASE_SERVICE_ROLE_KEY || '',
  };
}
