import { describe, expect, it, vi } from 'vitest';
import jpeg from 'jpeg-js';
import { createIdentifyGateway, gatewayPath } from '../supabase/functions/identify-gateway/handler.ts';
import { inspectJpeg, sanitizePhoto, stripJpegMetadata } from '../supabase/functions/identify-gateway/photo.ts';
import { identificationGatewayHeaders, parseIdentificationEndpoint } from '../src/lib/ai/client';

const origin = 'https://nature-lens-mvp.pages.dev';
const config = {
  enabled: true,
  origins: [origin],
  keys: { plant: 'plant-key', insect: '' },
  policyUrl: 'https://nature-lens-mvp.pages.dev/identification-policy.html',
  discoveryEnabled: true,
  supabaseUrl: 'https://example.supabase.co',
  supabasePublishableKey: 'sb_publishable_test_abcdefghijklmnop',
  supabaseServiceRoleKey: 'service-role-test',
};
const member = { id: 'user-1', isAnonymous: false };
const photo = 'data:image/jpeg;base64,YQ==';
const body = {
  requestId: '00000000-0000-4000-8000-000000000000',
  observationId: 'record',
  photo,
  taxonGroup: 'plant' as const,
  transmissionConsent: true as const,
  noPeople: true as const,
};

function request(path: string, init: RequestInit = {}) {
  return new Request(`https://example.supabase.co/functions/v1/identify-gateway${path}`, {
    ...init,
    headers: { Origin: origin, ...(init.headers || {}) },
  });
}

function jpegDataUrl(width = 8, height = 8) {
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 40; data[i + 1] = 120; data[i + 2] = 40; data[i + 3] = 255;
  }
  const encoded = jpeg.encode({ data, width, height }, 85).data;
  let binary = '';
  for (const byte of encoded) binary += String.fromCharCode(byte);
  return `data:image/jpeg;base64,${btoa(binary)}`;
}

describe('identify-gateway path and contract', () => {
  it('strips the Supabase function prefix so the frontend can keep /identify', () => {
    expect(gatewayPath('https://example.supabase.co/functions/v1/identify-gateway/identify')).toBe('/identify');
    expect(gatewayPath('https://example.supabase.co/functions/v1/identify-gateway/capabilities')).toBe('/capabilities');
    expect(parseIdentificationEndpoint('https://ivmbwbmxebbseowgqcjc.supabase.co/functions/v1/identify-gateway'))
      .toBe('https://ivmbwbmxebbseowgqcjc.supabase.co/functions/v1/identify-gateway');
  });

  it('answers health without an Origin header', async () => {
    const run = createIdentifyGateway(config, { authenticate: async () => member, reserve: async () => 'ok' });
    const response = await run(new Request('https://example.supabase.co/functions/v1/identify-gateway/health'));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'ok' });
  });

  it('returns the same capabilities and discovery flags the live app reads', async () => {
    const run = createIdentifyGateway(config, { authenticate: async () => member, reserve: async () => 'ok' });
    expect(await (await run(request('/capabilities'))).json()).toEqual({
      groups: ['plant'],
      policyUrl: config.policyUrl,
    });
    expect(await (await run(request('/discovery-capabilities'))).json()).toEqual({ discovery: true });
  });

  it('rejects missing login and reserves quota before the provider', async () => {
    const provider = vi.fn(async () => ({
      state: 'uncertain' as const, provider: 'plantnet' as const, modelVersion: 'v1', candidates: [], needsHumanReview: true as const,
    }));
    const reserve = vi.fn(async () => 'ok');
    const run = createIdentifyGateway(config, {
      authenticate: async () => member,
      reserve,
      sanitize: async () => new Uint8Array([1, 2, 3]),
      provider,
      discoveryAction: async () => ({ ok: true }),
    });
    const denied = await run(request('/identify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }));
    expect(denied.status).toBe(401);
    expect(provider).not.toHaveBeenCalled();

    const ok = await run(request('/identify', {
      method: 'POST',
      headers: { Authorization: 'Bearer user-token', 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }));
    expect(ok.status).toBe(200);
    expect(reserve).toHaveBeenCalledWith('user-1', body.requestId);
    expect(provider).toHaveBeenCalledTimes(1);
  });

  it('keeps CORS preflight headers including the Supabase apikey', async () => {
    const run = createIdentifyGateway(config);
    const response = await run(request('/identify', { method: 'OPTIONS' }));
    expect(response.status).toBe(204);
    expect(response.headers.get('Access-Control-Allow-Headers')).toContain('apikey');
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe(origin);
  });
});

describe('identify-gateway photo sanitizer', () => {
  it('strips JPEG metadata and keeps a small upright photo as JPEG', async () => {
    const clean = await sanitizePhoto(jpegDataUrl());
    expect(clean[0]).toBe(0xff);
    expect(clean[1]).toBe(0xd8);
    const info = inspectJpeg(clean);
    expect(info.width).toBe(8);
    expect(info.orientation).toBe(1);
    expect(stripJpegMetadata(clean).length).toBeGreaterThan(20);
  });

  it('rejects a non-image payload', async () => {
    await expect(sanitizePhoto('data:image/jpeg;base64,YQ==')).rejects.toThrow('invalid-image');
  });
});

describe('frontend Supabase header switch', () => {
  it('adds the publishable key only for a Supabase function URL', () => {
    const previousUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const previousKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://ivmbwbmxebbseowgqcjc.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test_abcdefghijklmnop';
    try {
      expect(identificationGatewayHeaders('https://nature-lens-identify.onrender.com', { Authorization: 'Bearer t' }))
        .toEqual({ Authorization: 'Bearer t' });
      expect(identificationGatewayHeaders('https://ivmbwbmxebbseowgqcjc.supabase.co/functions/v1/identify-gateway'))
        .toEqual({ apikey: 'sb_publishable_test_abcdefghijklmnop' });
    } finally {
      process.env.NEXT_PUBLIC_SUPABASE_URL = previousUrl;
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = previousKey;
    }
  });
});
