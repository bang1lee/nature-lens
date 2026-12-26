import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { evaluatePreflight } from '../scripts/identify-preflight.mjs';
import { LensCampStore } from '../server/camp-store.mjs';
import { createGateway } from '../server/gateway.mjs';
import { QuotaLedger } from '../server/quota.mjs';
import { LensVaultStore } from '../server/vault-store.mjs';
import { resolveLensEndpoint } from '../src/lib/lens/client';

const ROOT = path.resolve(import.meta.dirname, '..');
const tempDirs: string[] = [];

function makeTempDir(prefix = 'nl2-ops-'): string {
  const dir = mkdtempSync(path.join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function makeValidProdEnv(overrides: Record<string, string | undefined> = {}): Record<string, string | undefined> {
  const base: Record<string, string | undefined> = {
    IDENTIFY_ENABLED: 'true',
    SUPABASE_URL: 'https://demo-project.supabase.co',
    SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_demo_public_key_value',
    SUPABASE_SERVICE_ROLE_KEY: 'dummy-service-role-xyz',
    PLANTNET_API_KEY: 'dummy-plantnet-secret-xyz',
    GEMINI_API_KEY: 'dummy-gemini-key-xyz',
    IDENTIFY_POLICY_URL: 'https://bang1lee.github.io/nature-lens/identification-policy.html',
    IDENTIFY_ALLOWED_ORIGINS: 'https://bang1lee.github.io',
    IDENTIFY_LEDGER_BACKEND: 'supabase',
    NEXT_PUBLIC_IDENTIFY_URL: 'https://api.newleaf.example',
    NEXT_PUBLIC_LENS_API_URL: 'https://api.newleaf.example',
    NEXT_PUBLIC_SUPABASE_URL: 'https://demo-project.supabase.co',
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_demo_public_key_value',
    NEXT_PUBLIC_BASE_PATH: '/nature-lens',
    NEWLEAF_EMBED_ORIGIN: 'https://newleaf.or.kr',
    LENS_VAULT_DIR: '/var/lib/nature-lens/vault',
    LENS_DEMO_IDENTIFY: 'false',
    LENS_GUEST_AUTH_ENABLED: 'true',
    LENS_GUEST_AUTH_SECRET: 'dummy-guest-hmac-secret-0123456789abcdef',
    LENS_MAX_VAULT_BYTES: '536870912',
    LENS_MAX_CAMP_BYTES: '536870912',
    LENS_MAX_CAMP_BOARDS: '500',
    TRUST_PROXY: 'true',
    IP_HASH_SECRET: 'dummy-ip-hash-secret-0123456789abcdef',
    TRANSFER_ACTIVE_LIMIT: '32',
    TRANSFER_CREATE_LIMIT: '64',
    TRANSFER_IP_CREATE_LIMIT: '6',
    TRANSFER_IP_FAILURE_LIMIT: '20',
  };
  const merged = { ...base, ...overrides };
  for (const [key, value] of Object.entries(merged)) {
    if (value === undefined) delete merged[key];
  }
  return merged;
}

afterEach(() => {
  vi.unstubAllEnvs();
  while (tempDirs.length) {
    const d = tempDirs.pop();
    if (d) rmSync(d, { recursive: true, force: true });
  }
});

describe('M7 실서비스 프리플라이트 및 운영 정합성 검증', () => {
  it('evaluatePreflight: 빈 환경변수를 fail-closed 판정하고 10개 코어+lens+pages 체크명을 유지한다', () => {
    const res = evaluatePreflight({}, { rootDir: ROOT });
    expect(res.ready).toBe(false);
    expect(res.coreReady).toBe(false);
    expect(res.lensReady).toBe(false);
    expect(res.workerReady).toBe(false);
    expect(res.allTargetsReady).toBe(false);

    const names = res.checks.map((c: { name: string }) => c.name);
    expect(names).toEqual(
      expect.arrayContaining([
        'server-enabled',
        'supabase-url',
        'supabase-key',
        'provider-key',
        'policy-url',
        'allowed-origins',
        'web-gateway-url',
        'web-auth-url',
        'web-auth-key',
        'persistent-ledger',
        'lens-web-endpoint',
        'lens-vault-dir',
        'lens-demo-disabled',
        'lens-guest-auth-config',
        'lens-storage-quotas',
        'lens-trust-proxy',
        'lens-supabase-rls-migrations',
        'lens-ai-guide-key',
        'pages-base-path',
        'pages-embed-origin',
        'pages-no-secret-in-public',
      ]),
    );
  });

  it('evaluatePreflight: 완전한 유효 운영 환경에서는 모든 타겟이 ready이며 출력에 비밀 키를 절대 포함하지 않는다', () => {
    const env = makeValidProdEnv();
    const res = evaluatePreflight(env, { rootDir: ROOT });

    expect(res.ready).toBe(true);
    expect(res.coreReady).toBe(true);
    expect(res.lensReady).toBe(true);
    expect(res.pagesReady).toBe(true);
    expect(res.workerReady).toBe(true);
    expect(res.allTargetsReady).toBe(true);

    const serialized = JSON.stringify(res);
    for (const secret of [
      'dummy-plantnet-secret-xyz',
      'dummy-service-role-xyz',
      'dummy-guest-hmac-secret-0123456789abcdef',
      'dummy-ip-hash-secret-0123456789abcdef',
      'dummy-gemini-key-xyz',
    ]) {
      expect(serialized).not.toContain(secret);
    }
  });

  it('evaluatePreflight: 실서비스 위험 설정과 운영 함정을 항목별로 정확히 차단한다', () => {
    const findCheck = (res: ReturnType<typeof evaluatePreflight>, name: string) =>
      res.checks.find((c: { name: string }) => c.name === name);

    // 1) 실서비스에서 LENS_DEMO_IDENTIFY=true 차단
    const demoOn = evaluatePreflight(makeValidProdEnv({ LENS_DEMO_IDENTIFY: 'true' }), { rootDir: ROOT });
    expect(demoOn.lensReady).toBe(false);
    expect(demoOn.ready).toBe(false);
    expect(findCheck(demoOn, 'lens-demo-disabled')?.status).toBe('missing-or-invalid');

    // 2) 게스트 인증 활성화 시 시크릿 누락 / 31자 시크릿 / vault 내부 경로 차단
    const missingGuestSecret = evaluatePreflight(
      makeValidProdEnv({ LENS_GUEST_AUTH_SECRET: undefined }),
      { rootDir: ROOT },
    );
    expect(missingGuestSecret.lensReady).toBe(false);
    expect(findCheck(missingGuestSecret, 'lens-guest-auth-config')?.status).toBe('missing-or-invalid');

    const shortGuestSecret = evaluatePreflight(
      makeValidProdEnv({ LENS_GUEST_AUTH_SECRET: 'x'.repeat(31) }),
      { rootDir: ROOT },
    );
    expect(findCheck(shortGuestSecret, 'lens-guest-auth-config')?.status).toBe('missing-or-invalid');

    const insideVaultSecretPath = evaluatePreflight(
      makeValidProdEnv({
        LENS_GUEST_AUTH_SECRET: undefined,
        LENS_GUEST_SECRET_PATH: '/var/lib/nature-lens/vault/.secret',
      }),
      { rootDir: ROOT },
    );
    expect(findCheck(insideVaultSecretPath, 'lens-guest-auth-config')?.status).toBe('missing-or-invalid');

    // 외부 절대 경로 LENS_GUEST_SECRET_PATH는 허용
    const outsideSecretPath = evaluatePreflight(
      makeValidProdEnv({
        LENS_GUEST_AUTH_SECRET: undefined,
        LENS_GUEST_SECRET_PATH: '/run/secrets/nature-lens-guest-hmac',
      }),
      { rootDir: ROOT },
    );
    expect(outsideSecretPath.lensReady).toBe(true);
    expect(findCheck(outsideSecretPath, 'lens-guest-auth-config')?.status).toBe('configured');

    // LENS_GUEST_AUTH_ENABLED=false여도 짧은 시크릿은 vault-store 기동 크래시 방지를 위해 차단
    const disabledWithShortSecret = evaluatePreflight(
      makeValidProdEnv({ LENS_GUEST_AUTH_ENABLED: 'false', LENS_GUEST_AUTH_SECRET: 'too-short' }),
      { rootDir: ROOT },
    );
    expect(findCheck(disabledWithShortSecret, 'lens-guest-auth-config')?.status).toBe('missing-or-invalid');

    // 3) TRUST_PROXY 엄격 boolean 검증
    for (const badTrust of ['1', 'yes', 'TRUE']) {
      const res = evaluatePreflight(makeValidProdEnv({ TRUST_PROXY: badTrust }), { rootDir: ROOT });
      expect(findCheck(res, 'lens-trust-proxy')?.status).toBe('missing-or-invalid');
    }
    const unsetTrust = evaluatePreflight(makeValidProdEnv({ TRUST_PROXY: undefined }), { rootDir: ROOT });
    expect(findCheck(unsetTrust, 'lens-trust-proxy')?.status).toBe('default');

    // 4) 저장 용량 및 보드 상한 검증
    for (const overrides of [
      { LENS_MAX_VAULT_BYTES: '0' },
      { LENS_MAX_CAMP_BYTES: '500' },
      { LENS_MAX_CAMP_BOARDS: '-1' },
      { LENS_MAX_CAMP_BOARDS: 'abc' },
    ]) {
      const res = evaluatePreflight(makeValidProdEnv(overrides), { rootDir: ROOT });
      expect(findCheck(res, 'lens-storage-quotas')?.status).toBe('missing-or-invalid');
    }

    // 5) NEXT_PUBLIC_LENS_API_URL이 http:// 이면 NEXT_PUBLIC_IDENTIFY_URL이 HTTPS여도 실패
    const insecureLensApi = evaluatePreflight(
      makeValidProdEnv({ NEXT_PUBLIC_LENS_API_URL: 'http://insecure.example' }),
      { rootDir: ROOT },
    );
    expect(findCheck(insecureLensApi, 'lens-web-endpoint')?.status).toBe('missing-or-invalid');

    // 6) IDENTIFY_ALLOWED_ORIGINS trailing slash / wildcard / trailing comma / http 차단
    for (const badOriginList of [
      'https://bang1lee.github.io/',
      'https://*.github.io',
      'https://bang1lee.github.io,',
      'http://bang1lee.github.io',
    ]) {
      const res = evaluatePreflight(makeValidProdEnv({ IDENTIFY_ALLOWED_ORIGINS: badOriginList }), { rootDir: ROOT });
      expect(findCheck(res, 'allowed-origins')?.status).toBe('missing-or-invalid');
    }

    // 7) NEXT_PUBLIC_* 비밀 유출 차단 (SUPABASE_PUBLISHABLE_KEY에 secret/service_role 오설정도 차단)
    const leakedSecret = evaluatePreflight(
      makeValidProdEnv({ NEXT_PUBLIC_PLANTNET_API_KEY: 'oops-leaked' }),
      { rootDir: ROOT },
    );
    expect(leakedSecret.pagesReady).toBe(false);
    expect(findCheck(leakedSecret, 'pages-no-secret-in-public')?.status).toBe('missing-or-invalid');

    const leakedServiceKey = evaluatePreflight(
      makeValidProdEnv({
        SUPABASE_PUBLISHABLE_KEY: 'sb_secret_leaked_key_0123456789',
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_secret_leaked_key_0123456789',
      }),
      { rootDir: ROOT },
    );
    expect(leakedServiceKey.pagesReady).toBe(false);
    expect(findCheck(leakedServiceKey, 'pages-no-secret-in-public')?.status).toBe('missing-or-invalid');
    expect(findCheck(leakedServiceKey, 'web-auth-key')?.status).toBe('missing-or-invalid');

    // --scope=lens 단독 실행 시 lens-plant-provider-key 누락 차단
    const lensMissingPlantKey = evaluatePreflight(
      makeValidProdEnv({ PLANTNET_API_KEY: undefined }),
      { rootDir: ROOT, scope: 'lens' },
    );
    expect(lensMissingPlantKey.lensReady).toBe(false);
    expect(findCheck(lensMissingPlantKey, 'lens-plant-provider-key')?.status).toBe('missing-or-invalid');

    // 8) NEXT_PUBLIC_BASE_PATH 검증
    for (const badBase of ['nature-lens', '/nature-lens/']) {
      const res = evaluatePreflight(makeValidProdEnv({ NEXT_PUBLIC_BASE_PATH: badBase }), { rootDir: ROOT });
      expect(findCheck(res, 'pages-base-path')?.status).toBe('missing-or-invalid');
    }
    const emptyBase = evaluatePreflight(makeValidProdEnv({ NEXT_PUBLIC_BASE_PATH: '' }), { rootDir: ROOT });
    expect(findCheck(emptyBase, 'pages-base-path')?.status).toBe('default');

    // 9) NEWLEAF_EMBED_ORIGIN 검증
    for (const badEmbed of ['https://*.newleaf.or.kr', 'https://newleaf.or.kr/embed']) {
      const res = evaluatePreflight(makeValidProdEnv({ NEWLEAF_EMBED_ORIGIN: badEmbed }), { rootDir: ROOT });
      expect(findCheck(res, 'pages-embed-origin')?.status).toBe('missing-or-invalid');
    }
    const localEmbed = evaluatePreflight(makeValidProdEnv({ NEWLEAF_EMBED_ORIGIN: 'http://127.0.0.1:3000' }), {
      rootDir: ROOT,
    });
    expect(findCheck(localEmbed, 'pages-embed-origin')?.status).toBe('configured');

    // 10) Worker 스코프 검증
    for (const overrides of [
      { IP_HASH_SECRET: 'short' },
      { IP_HASH_SECRET: ' '.repeat(40) },
      { TRANSFER_ACTIVE_LIMIT: '0' },
    ]) {
      const res = evaluatePreflight(makeValidProdEnv(overrides), { rootDir: ROOT, scope: 'worker' });
      expect(res.ready).toBe(false);
      expect(res.workerReady).toBe(false);
    }

    // 11) GEMINI_API_KEY 미설정은 선택 항목(optional-unset)이며 lensReady를 막지 않음
    const noGemini = evaluatePreflight(makeValidProdEnv({ GEMINI_API_KEY: undefined }), { rootDir: ROOT });
    expect(noGemini.lensReady).toBe(true);
    expect(findCheck(noGemini, 'lens-ai-guide-key')?.status).toBe('optional-unset');
  });

  it('CLI 실행(--scope=pages, --scope=invalid)이 기대 JSON과 종료코드를 반환한다', () => {
    const pagesRaw = execFileSync(process.execPath, ['scripts/identify-preflight.mjs', '--scope=pages'], {
      cwd: ROOT,
      env: { PATH: process.env.PATH, NODE_ENV: process.env.NODE_ENV || 'test' },
      encoding: 'utf8',
    });
    const parsed = JSON.parse(pagesRaw);
    expect(parsed.scope).toBe('pages');
    expect(parsed.ready).toBe(true);

    let invalidExitCode = 0;
    try {
      execFileSync(process.execPath, ['scripts/identify-preflight.mjs', '--scope=invalid'], {
        cwd: ROOT,
        env: { PATH: process.env.PATH, NODE_ENV: process.env.NODE_ENV || 'test' },
        stdio: 'pipe',
      });
    } catch (err: unknown) {
      invalidExitCode = (err as { status?: number }).status ?? 0;
    }
    expect(invalidExitCode).toBe(2);
  });

  it('Node Gateway (/lens/*, /lens/camp/*)가 CORS, 허용 오리진, 비활성/미구성 fail-closed를 보장한다', async () => {
    const dir = makeTempDir('nl2-cors-');
    const ledger = new QuotaLedger(':memory:');
    const vault = new LensVaultStore(dir, { guestSecret: 'gateway-cors-test-secret-0123456789abcdef' });
    const camp = new LensCampStore(dir);
    const allowedOrigin = 'https://bang1lee.github.io';
    const provider = vi.fn();

    try {
      const gw = createGateway(
        {
          enabled: true,
          origins: [allowedOrigin],
          keys: { plant: 'dummy-key' },
          policyUrl: 'https://bang1lee.github.io/nature-lens/identification-policy.html',
          demoIdentify: true,
          guestNameAuthEnabled: true,
        },
        { authenticate: async () => null, ledger, vault, camp, provider },
      );

      // 허용 오리진 preflight + GET
      const optRes = await gw(
        new Request('http://gw.test/lens/camp/boards/NL-KIDS-01', {
          method: 'OPTIONS',
          headers: { Origin: allowedOrigin },
        }),
      );
      expect(optRes.status).toBe(204);
      expect(optRes.headers.get('access-control-allow-origin')).toBe(allowedOrigin);
      expect(optRes.headers.get('vary')).toBe('Origin');

      for (const pathname of ['/lens/capabilities', '/lens/camp/boards/NL-KIDS-01']) {
        const okRes = await gw(new Request(`http://gw.test${pathname}`, { headers: { Origin: allowedOrigin } }));
        expect(okRes.status).toBe(200);
        expect(okRes.headers.get('access-control-allow-origin')).toBe(allowedOrigin);
        expect(okRes.headers.get('vary')).toBe('Origin');
        expect(okRes.headers.get('x-content-type-options')).toBe('nosniff');
        expect(okRes.headers.get('x-frame-options')).toBe('DENY');
      }

      // 미허용 오리진 및 Origin 헤더 없음 차단
      for (const badOrigin of [
        'https://bang1lee.github.io.evil.test',
        'http://bang1lee.github.io',
        'null',
        undefined,
      ]) {
        for (const [pathname, method] of [
          ['/lens/camp/boards/NL-KIDS-01', 'OPTIONS'],
          ['/lens/capabilities', 'GET'],
          ['/lens/camp/boards/NL-KIDS-01', 'GET'],
          ['/lens/identify', 'POST'],
        ] as const) {
          const headers = badOrigin ? { Origin: badOrigin } : undefined;
          const res = await gw(new Request(`http://gw.test${pathname}`, { method, headers }));
          expect(res.status).toBe(403);
          expect(await res.json()).toEqual({ error: 'origin-denied' });
          expect(res.headers.get('access-control-allow-origin')).toBeNull();
        }
      }

      // enabled: false && demoIdentify: false -> 503 not-configured (provider 미호출)
      const gwDisabled = createGateway(
        {
          enabled: false,
          origins: [allowedOrigin],
          keys: { plant: 'dummy-key' },
          policyUrl: 'https://bang1lee.github.io/nature-lens/identification-policy.html',
          demoIdentify: false,
          guestNameAuthEnabled: false,
        },
        { authenticate: async () => null, ledger, vault, camp, provider },
      );
      const idDisabled = await gwDisabled(
        new Request('http://gw.test/lens/identify', {
          method: 'POST',
          headers: { Origin: allowedOrigin, 'Content-Type': 'application/json' },
          body: JSON.stringify({ photo: 'data:image/jpeg;base64,YQ==' }),
        }),
      );
      expect(idDisabled.status).toBe(503);
      expect(await idDisabled.json()).toEqual({ error: 'not-configured' });
      expect(provider).not.toHaveBeenCalled();

      // camp: undefined -> campBoard: false, /lens/camp/boards/... -> 503 camp-not-configured
      const gwNoCamp = createGateway(
        {
          enabled: true,
          origins: [allowedOrigin],
          keys: { plant: 'dummy-key' },
          policyUrl: 'https://bang1lee.github.io/nature-lens/identification-policy.html',
          demoIdentify: true,
          guestNameAuthEnabled: true,
        },
        { authenticate: async () => null, ledger, vault, camp: undefined, provider },
      );
      const capNoCamp = await gwNoCamp(
        new Request('http://gw.test/lens/capabilities', { headers: { Origin: allowedOrigin } }),
      );
      expect(capNoCamp.status).toBe(200);
      expect((await capNoCamp.json()).campBoard).toBe(false);

      const boardNoCamp = await gwNoCamp(
        new Request('http://gw.test/lens/camp/boards/NL-KIDS-01', { headers: { Origin: allowedOrigin } }),
      );
      expect(boardNoCamp.status).toBe(503);
      expect(await boardNoCamp.json()).toEqual({ error: 'camp-not-configured' });
    } finally {
      ledger.close();
      vault.close();
      camp.close();
    }
  });

  it('resolveLensEndpoint(): 우선순위와 HTTPS·자격증명·쿼리/해시 거부를 보장한다', () => {
    vi.stubEnv('NEXT_PUBLIC_LENS_API_URL', 'https://lens.newleaf.example/');
    vi.stubEnv('NEXT_PUBLIC_IDENTIFY_URL', 'https://identify.newleaf.example');
    expect(resolveLensEndpoint()).toBe('https://lens.newleaf.example');

    vi.stubEnv('NEXT_PUBLIC_LENS_API_URL', '');
    expect(resolveLensEndpoint()).toBe('https://identify.newleaf.example');

    for (const invalidUrl of [
      'https://u:p@api.example',
      'https://api.example?token=1',
      'https://api.example#frag',
      'http://api.example',
    ]) {
      vi.stubEnv('NEXT_PUBLIC_LENS_API_URL', invalidUrl);
      vi.stubEnv('NEXT_PUBLIC_IDENTIFY_URL', '');
      expect(resolveLensEndpoint()).toBeNull();
    }
  });

  it('Static Pages 및 Worker 설정·보안 헤더·embed 헤더 생성 스크립트 정합성이 일치한다', () => {
    const wranglerMain = JSON.parse(readFileSync(path.join(ROOT, 'wrangler.jsonc'), 'utf8'));
    expect(wranglerMain.assets?.directory).toBe('./out');
    expect(wranglerMain.assets?.run_worker_first).toContain('/api/*');
    expect(wranglerMain.assets?.html_handling).toBe('force-trailing-slash');

    const wranglerQa = JSON.parse(readFileSync(path.join(ROOT, 'wrangler.qa.jsonc'), 'utf8'));
    expect(wranglerQa.assets?.directory).toBe('./out');
    expect(wranglerQa.assets?.run_worker_first).toBeUndefined();
    expect(wranglerQa.d1_databases).toBeUndefined();

    const pagesWrangler = JSON.parse(readFileSync(path.join(ROOT, 'deploy/pages/wrangler.jsonc'), 'utf8'));
    expect(pagesWrangler.pages_build_output_dir).toBe('../../out');

    const headersText = readFileSync(path.join(ROOT, 'public/_headers'), 'utf8');
    expect(headersText).toContain('X-Content-Type-Options: nosniff');
    expect(headersText).toContain('X-Frame-Options: DENY');
    expect(headersText).toContain('Permissions-Policy:');

    expect(existsSync(path.join(ROOT, 'supabase/migrations/20261204000000_private_vault_and_camp_schema.sql'))).toBe(
      true,
    );
    expect(existsSync(path.join(ROOT, 'supabase/migrations/20261206000000_camp_padlet_rls.sql'))).toBe(true);

    // scripts/build-embed-headers.mjs 임시 디렉토리 드라이런
    const distDir = makeTempDir('nl2-embed-dist-');
    execFileSync(process.execPath, ['scripts/build-embed-headers.mjs'], {
      cwd: ROOT,
      env: {
        PATH: process.env.PATH,
        NODE_ENV: process.env.NODE_ENV || 'test',
        NATURE_LENS_DIST_DIR: distDir,
        NEXT_PUBLIC_BASE_PATH: '/nature-lens',
        NEWLEAF_EMBED_ORIGIN: 'https://newleaf.or.kr',
      },
    });
    const generatedHeaders = readFileSync(path.join(distDir, '_headers'), 'utf8');
    expect(generatedHeaders).toContain('/nature-lens/embed/\n  Content-Security-Policy: frame-ancestors https://newleaf.or.kr\n  ! X-Frame-Options');
    expect(generatedHeaders).toContain('/nature-lens/embed/stories/\n  Content-Security-Policy: frame-ancestors https://newleaf.or.kr\n  ! X-Frame-Options');
    expect(generatedHeaders).toContain('Content-Security-Policy: frame-ancestors https://newleaf.or.kr');

    for (const badEmbedOrigin of ['https://*.newleaf.or.kr', 'http://evil.example']) {
      let exitCode = 0;
      try {
        execFileSync(process.execPath, ['scripts/build-embed-headers.mjs'], {
          cwd: ROOT,
          env: {
            PATH: process.env.PATH,
            NODE_ENV: process.env.NODE_ENV || 'test',
            NATURE_LENS_DIST_DIR: distDir,
            NEWLEAF_EMBED_ORIGIN: badEmbedOrigin,
          },
          stdio: 'pipe',
        });
      } catch (err: unknown) {
        exitCode = (err as { status?: number }).status ?? 1;
      }
      expect(exitCode).not.toBe(0);
    }
  });
});
