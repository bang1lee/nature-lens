import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createGateway } from '../server/gateway.mjs';
import { QuotaLedger } from '../server/quota.mjs';
import { LensVaultStore } from '../server/vault-store.mjs';

const tempDirs: string[] = [];
function makeDir() {
  const dir = mkdtempSync(path.join(tmpdir(), 'nl2-gw-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length) {
    const d = tempDirs.pop();
    if (d) rmSync(d, { recursive: true, force: true });
  }
});

async function makeDataUrl(format: 'jpeg' | 'webp' = 'jpeg') {
  const img = sharp({
    create: { width: 64, height: 64, channels: 3, background: { r: 20, g: 160, b: 80 } },
  });
  const buf = format === 'webp' ? await img.webp({ quality: 82 }).toBuffer() : await img.jpeg({ quality: 82 }).toBuffer();
  return `data:image/${format};base64,${buf.toString('base64')}`;
}

describe('Lens V2 gateway routes (/lens/*)', () => {
  it('enforces opt-in guestNameAuth, supports WebP, blocks PATCH/DELETE IDOR and anonymous Supabase JWTs', async () => {
    const ledger = new QuotaLedger(':memory:');
    const vault = new LensVaultStore(makeDir(), { guestSecret: 'gateway-test-secret-0123456789abcdef' });
    const origin = 'http://127.0.0.1:3155';

    // Disabled opt-in must reject /lens/session/guest with 403
    const gwDisabledGuest = createGateway(
      {
        enabled: true,
        origins: [origin],
        keys: { plant: 'secret' },
        policyUrl: 'https://example.org/policy',
        demoIdentify: true,
        guestNameAuthEnabled: false,
      },
      { authenticate: async () => null, ledger, vault },
    );
    expect(
      (
        await gwDisabledGuest(
          new Request('http://gw.test/lens/session/guest', {
            method: 'POST',
            headers: { Origin: origin, 'Content-Type': 'application/json' },
            body: JSON.stringify({ displayName: '민지' }),
          }),
        )
      ).status,
    ).toBe(403);

    const gw = createGateway(
      {
        enabled: true,
        origins: [origin],
        keys: { plant: 'secret-plantnet-key' },
        policyUrl: 'https://example.org/policy',
        geminiKey: 'secret-gemini-key',
        demoIdentify: true,
        guestNameAuthEnabled: true,
      },
      {
        authenticate: async (token: string) => {
          if (token === 'anon-supa') return { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', isAnonymous: true };
          return null;
        },
        ledger,
        vault,
        geminiFetcher: vi.fn() as unknown as typeof fetch,
      },
    );

    try {
      const cap = await gw(new Request('http://gw.test/lens/capabilities', { headers: { Origin: origin } }));
      expect(cap.status).toBe(200);
      expect(cap.headers.get('x-content-type-options')).toBe('nosniff');
      expect(cap.headers.get('x-frame-options')).toBe('DENY');
      const capText = await cap.text();
      expect(capText).not.toContain('secret');
      expect(JSON.parse(capText)).toMatchObject({
        vault: true,
        guestNameAuth: true,
        gemini: true,
        demoIdentify: true,
      });

      const webpPhoto = await makeDataUrl('webp');
      const idRes = await gw(
        new Request('http://gw.test/lens/identify', {
          method: 'POST',
          headers: { Origin: origin, 'Content-Type': 'application/json' },
          body: JSON.stringify({ photo: webpPhoto, hintName: 'maple.webp' }),
        }),
      );
      expect(idRes.status).toBe(200);
      const idJson = await idRes.json();
      expect(idJson.candidates[0].scientificName).toBe('Acer palmatum');

      // Anonymous Supabase JWT must be rejected from private vault
      expect(
        (
          await gw(
            new Request('http://gw.test/lens/vault', {
              headers: { Origin: origin, Authorization: 'Bearer anon-supa' },
            }),
          )
        ).status,
      ).toBe(401);

      // Oversized payload blocked with 413
      expect(
        (
          await gw(
            new Request('http://gw.test/lens/identify', {
              method: 'POST',
              headers: { Origin: origin, 'Content-Type': 'application/json' },
              body: JSON.stringify({ photo: 'x'.repeat(5_860_000) }),
            }),
          )
        ).status,
      ).toBe(413);

      const userA = await (
        await gw(
          new Request('http://gw.test/lens/session/guest', {
            method: 'POST',
            headers: { Origin: origin, 'Content-Type': 'application/json' },
            body: JSON.stringify({ displayName: '민지' }),
          }),
        )
      ).json();
      const userB = await (
        await gw(
          new Request('http://gw.test/lens/session/guest', {
            method: 'POST',
            headers: { Origin: origin, 'Content-Type': 'application/json' },
            body: JSON.stringify({ displayName: '민지' }),
          }),
        )
      ).json();
      expect(userA.ownerId).not.toBe(userB.ownerId);

      const createdRes = await gw(
        new Request('http://gw.test/lens/vault', {
          method: 'POST',
          headers: {
            Origin: origin,
            'Content-Type': 'application/json',
            Authorization: `Bearer ${userA.token}`,
          },
          body: JSON.stringify({
            photo: webpPhoto,
            speciesKorean: '단풍나무',
            scientificName: 'Acer palmatum',
            confidence: 0.91,
            candidates: idJson.candidates,
            guide: idJson.guide,
            notes: '숲길 입구',
          }),
        }),
      );
      expect(createdRes.status).toBe(201);
      const { record } = await createdRes.json();

      // PATCH IDOR & DELETE IDOR denied for userB
      expect(
        (
          await gw(
            new Request(`http://gw.test/lens/vault/${record.id}`, {
              method: 'PATCH',
              headers: {
                Origin: origin,
                'Content-Type': 'application/json',
                Authorization: `Bearer ${userB.token}`,
              },
              body: JSON.stringify({ notes: 'tamper' }),
            }),
          )
        ).status,
      ).toBe(404);
      expect(
        (
          await gw(
            new Request(`http://gw.test/lens/vault/${record.id}`, {
              method: 'DELETE',
              headers: { Origin: origin, Authorization: `Bearer ${userB.token}` },
            }),
          )
        ).status,
      ).toBe(404);

      const getA = await gw(
        new Request(`http://gw.test/lens/vault/${record.id}`, {
          headers: { Origin: origin, Authorization: `Bearer ${userA.token}` },
        }),
      );
      expect((await getA.json()).record.notes).toBe('숲길 입구');

      // species-guide & species-ask checks
      const guideRes = await gw(
        new Request('http://gw.test/lens/species-guide', {
          method: 'POST',
          headers: { Origin: origin, 'Content-Type': 'application/json' },
          body: JSON.stringify({ scientificName: 'Ginkgo biloba' }),
        }),
      );
      expect((await guideRes.json()).guide.koreanName).toBe('은행나무');

      const askRes = await gw(
        new Request('http://gw.test/lens/species-ask', {
          method: 'POST',
          headers: { Origin: origin, 'Content-Type': 'application/json' },
          body: JSON.stringify({ scientificName: 'Acer palmatum', question: '먹어도 되나요?' }),
        }),
      );
      expect((await askRes.json()).blockedBySafety).toBe(true);
    } finally {
      ledger.close();
      vault.close();
    }
  });

  it('ignores spoofed proxy IP headers unless trustProxy is true and supports /lens/session/guest/revoke', async () => {
    const ledger = new QuotaLedger(':memory:');
    const vault = new LensVaultStore(makeDir(), { guestSecret: 'gateway-test-secret-0123456789abcdef' });
    const origin = 'http://127.0.0.1:3155';
    const baseCfg = {
      enabled: true,
      origins: [origin],
      keys: { plant: 'secret' },
      policyUrl: 'https://example.org/policy',
      demoIdentify: true,
      guestNameAuthEnabled: true,
    };

    try {
      const gwDirect = createGateway(baseCfg, { authenticate: async () => null, ledger, vault });
      // Spoof a different X-Real-IP / X-Forwarded-For on every request while sharing the same peerIp
      for (let i = 0; i < 20; i += 1) {
        const res = await gwDirect(
          new Request('http://gw.test/lens/session/guest', {
            method: 'POST',
            headers: {
              Origin: origin,
              'Content-Type': 'application/json',
              'X-Real-IP': `10.10.0.${i + 1}`,
              'X-Forwarded-For': `10.20.0.${i + 1}`,
            },
            body: JSON.stringify({ displayName: `탐험가${i}` }),
          }),
          { peerIp: '198.51.100.77' },
        );
        expect(res.status).toBe(200);
      }

      const blockedDirect = await gwDirect(
        new Request('http://gw.test/lens/session/guest', {
          method: 'POST',
          headers: {
            Origin: origin,
            'Content-Type': 'application/json',
            'X-Real-IP': '10.99.99.99',
          },
          body: JSON.stringify({ displayName: '차단대상' }),
        }),
        { peerIp: '198.51.100.77' },
      );
      expect(blockedDirect.status).toBe(429);

      // When trustProxy is explicitly enabled ('standard' mode), CF-Connecting-IP is ignored and rightmost XFF IP is used
      const gwTrusted = createGateway(
        { ...baseCfg, trustProxy: true },
        { authenticate: async () => null, ledger, vault },
      );
      const issuedRes = await gwTrusted(
        new Request('http://gw.test/lens/session/guest', {
          method: 'POST',
          headers: {
            Origin: origin,
            'Content-Type': 'application/json',
            'CF-Connecting-IP': '203.0.113.1',
            'X-Forwarded-For': '203.0.113.2, 198.51.100.88',
          },
          body: JSON.stringify({ displayName: '프록시손님' }),
        }),
        { peerIp: '198.51.100.77' },
      );
      expect(issuedRes.status).toBe(200);
      const { token } = await issuedRes.json();

      // Revoke guest session via API and confirm /lens/vault rejects the old token
      const revokeRes = await gwTrusted(
        new Request('http://gw.test/lens/session/guest/revoke', {
          method: 'POST',
          headers: { Origin: origin, Authorization: `Bearer ${token}` },
        }),
        { peerIp: '127.0.0.1' },
      );
      expect(revokeRes.status).toBe(200);
      expect((await revokeRes.json()).revoked).toBe(true);

      const vaultAfterRevoke = await gwTrusted(
        new Request('http://gw.test/lens/vault', {
          headers: { Origin: origin, Authorization: `Bearer ${token}` },
        }),
        { peerIp: '127.0.0.1' },
      );
      expect(vaultAfterRevoke.status).toBe(401);
    } finally {
      ledger.close();
      vault.close();
    }
  });
});
