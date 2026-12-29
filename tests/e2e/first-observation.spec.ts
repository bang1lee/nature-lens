import { spawn, type ChildProcess } from 'node:child_process';
import { rmSync } from 'node:fs';
import { createServer } from 'node:net';
import path from 'node:path';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { noLocalGateway } from './offline-guard';

type FlowMetric = {
  scenario: string;
  taps: number;
  steps: string[];
  openToResultMs: number;
  tapToResultMs: number;
  feedbackMs: number | null;
};

const MOBILE_VIEWPORT = { width: 390, height: 844 };
const MOCK_IDENTIFY_URL = 'https://mock.identify.test';
const MOCK_SUPABASE_URL = 'https://mock.supabase.co';
const MOCK_SUPABASE_KEY = 'sb_publishable_test_abcdefghijklmnop';
const MOCK_LENS_API_URL = 'https://mock.lens.test';
const ONLINE_DIST_DIR = '.next-lens-mobile';

const MOCK_CANDIDATES = {
  state: 'candidates',
  provider: 'plantnet',
  modelVersion: 'baseline-fixture',
  needsHumanReview: true,
  candidates: [
    { scientificName: 'Monstera deliciosa', commonName: '몬스테라', score: 0.85 },
    { scientificName: 'Epipremnum aureum', commonName: '스킨답서스', score: 0.11 },
    { scientificName: 'Pinus densiflora', commonName: '소나무', score: 0.03 },
  ],
};

function makeMockGuestSession() {
  const expires = Math.floor(Date.now() / 1000) + 3600;
  const header = Buffer.from('{"alg":"none"}').toString('base64url');
  const payload = Buffer.from(JSON.stringify({ sub: 'baseline-guest', exp: expires })).toString('base64url');
  return {
    access_token: `${header}.${payload}.test`,
    refresh_token: 'baseline-refresh',
    expires_in: 3600,
    expires_at: expires,
    token_type: 'bearer',
    user: {
      id: 'baseline-guest',
      aud: 'authenticated',
      role: 'authenticated',
      is_anonymous: true,
      app_metadata: {},
      user_metadata: {},
      created_at: new Date().toISOString(),
    },
  };
}

function roundMs(value: number): number {
  return Math.round(value * 10) / 10;
}

function recordMetric(testInfo: TestInfo, metric: FlowMetric) {
  testInfo.annotations.push({
    type: 'ux-baseline',
    description: JSON.stringify(metric),
  });
  // Emit only non-PII numeric metrics and step labels for baseline capture.
  console.log(`[ux-baseline] ${JSON.stringify(metric)}`);
}

async function allocatePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        server.close(() => reject(new Error('Failed to allocate TCP port')));
        return;
      }
      const { port } = address;
      server.close(() => resolve(port));
    });
  });
}

async function waitForLensReady(url: string, child: ChildProcess, timeoutMs = 90_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let exited = false;
  let exitCode: number | null = null;
  child.once('exit', (code) => {
    exited = true;
    exitCode = code;
  });

  while (Date.now() < deadline) {
    if (exited) {
      throw new Error(`Online baseline dev server exited early with code ${String(exitCode)}`);
    }
    try {
      const res = await fetch(`${url}/lens/`, { signal: AbortSignal.timeout(3_000) });
      if (res.ok) return;
    } catch {
      // Server still booting or compiling /lens/.
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  throw new Error(`Timed out waiting for ${url}/lens/ after ${timeoutMs}ms`);
}

async function installMockLiveCamera(page: Page) {
  await page.addInitScript(() => {
    const createCanvasStream = (): MediaStream => {
      const canvas = document.createElement('canvas');
      canvas.width = 64;
      canvas.height = 64;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#2d6a4f';
        ctx.fillRect(0, 0, 64, 64);
        ctx.fillStyle = '#74c69d';
        ctx.beginPath();
        ctx.arc(32, 32, 18, 0, Math.PI * 2);
        ctx.fill();
      }
      if (typeof canvas.captureStream === 'function') {
        return canvas.captureStream(10);
      }
      return new MediaStream();
    };

    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: async () => createCanvasStream(),
      },
    });
  });
}

async function installDeniedCamera(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: async () => {
          const err = new DOMException('Permission denied', 'NotAllowedError');
          throw err;
        },
      },
    });
  });
}

async function setupMockGateway(
  page: Page,
  options: { identifyDelayMs?: number } = {},
): Promise<{ counts: { identify: number; signup: number } }> {
  const counts = { identify: 0, signup: 0 };
  const guest = makeMockGuestSession();
  const delayMs = options.identifyDelayMs ?? 0;

  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === '127.0.0.1' || url.hostname === 'localhost') {
      return route.continue();
    }
    return route.abort();
  });

  await page.route(`${MOCK_SUPABASE_URL}/**`, (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname === '/auth/v1/signup') {
      counts.signup += 1;
      return route.fulfill({ json: guest });
    }
    return route.fulfill({ json: {} });
  });

  await page.route(`${MOCK_LENS_API_URL}/**`, (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname === '/lens/capabilities') {
      return route.fulfill({ json: { demo: false, vault: true } });
    }
    if (pathname === '/lens/vault') {
      return route.fulfill({ json: { items: [] } });
    }
    return route.fulfill({ json: {} });
  });

  await page.route(`${MOCK_IDENTIFY_URL}/health`, (route) => route.fulfill({ status: 200, json: { ok: true } }));

  await page.route(`${MOCK_IDENTIFY_URL}/identify`, async (route) => {
    counts.identify += 1;
    if (delayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
    await route.fulfill({ json: MOCK_CANDIDATES }).catch(() => {});
  });

  return { counts };
}

test.describe('first observation baseline (offline/sample mode on default server)', () => {
  test.beforeEach(({ page }) => noLocalGateway(page));

  test('measures taps and elapsed time from /lens/ open to sample result', async ({ page }, testInfo) => {
    await page.setViewportSize(MOBILE_VIEWPORT);
    await page.goto('/lens/');
    await expect(page.getByRole('button', { name: '사진 찍고 바로 알아보기', exact: true })).toBeVisible();

    const steps: string[] = [];
    const openedAt = performance.now();

    steps.push('open-camera');
    await page.getByRole('button', { name: '사진 찍고 바로 알아보기', exact: true }).click();
    await expect(page.getByRole('button', { name: '단풍나무 샘플' })).toBeVisible();

    steps.push('pick-sample');
    const submittedAt = performance.now();
    await page.getByRole('button', { name: '단풍나무 샘플' }).click();

    await expect(page.getByRole('heading', { name: '단풍나무', exact: true })).toBeVisible();
    const resultAt = performance.now();

    await expect(page.getByText('샘플 결과예요', { exact: false })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    const metric: FlowMetric = {
      scenario: 'offline-sample',
      taps: steps.length,
      steps,
      openToResultMs: roundMs(resultAt - openedAt),
      tapToResultMs: roundMs(resultAt - submittedAt),
      feedbackMs: null,
    };
    recordMetric(testInfo, metric);

    expect(metric.taps).toBe(2);
    expect(metric.tapToResultMs).toBeLessThan(3_000);
  });
});

test.describe('first observation baseline (online mock gateway)', () => {
  test.describe.configure({ mode: 'serial' });

  let serverUrl = process.env.FIRST_OBS_ONLINE_URL ?? '';
  let serverProc: ChildProcess | null = null;
  let ownsServer = false;

  const stopServer = async () => {
    if (!ownsServer || !serverProc) return;
    const proc = serverProc;
    serverProc = null;
    if (proc.exitCode === null && !proc.killed) {
      proc.kill('SIGTERM');
      await new Promise<void>((resolve) => {
        const timer = setTimeout(() => {
          if (proc.exitCode === null) proc.kill('SIGKILL');
          resolve();
        }, 5_000);
        proc.once('exit', () => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
    try {
      rmSync(path.resolve(process.cwd(), ONLINE_DIST_DIR), { recursive: true, force: true });
    } catch {
      // Best-effort cleanup of isolated dev distDir.
    }
  };

  test.beforeEach(() => {
    test.setTimeout(60_000);
  });

  test.beforeAll(async () => {
    test.setTimeout(120_000);
    if (serverUrl) return;
    const port = await allocatePort();
    serverUrl = `http://127.0.0.1:${port}`;
    ownsServer = true;

    const nextBin = path.resolve(process.cwd(), 'node_modules/next/dist/bin/next');
    serverProc = spawn(process.execPath, [nextBin, 'dev', '--hostname', '127.0.0.1', '--port', String(port)], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        NATURE_LENS_DIST_DIR: ONLINE_DIST_DIR,
        NEXT_PUBLIC_TAXON_INFO: 'off',
        NEXT_PUBLIC_LENS_API_URL: MOCK_LENS_API_URL,
        NEXT_PUBLIC_IDENTIFY_URL: MOCK_IDENTIFY_URL,
        NEXT_PUBLIC_SUPABASE_URL: MOCK_SUPABASE_URL,
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: MOCK_SUPABASE_KEY,
      },
      stdio: 'ignore',
    });

    process.once('exit', () => {
      if (serverProc && serverProc.exitCode === null) serverProc.kill('SIGKILL');
    });

    await waitForLensReady(serverUrl, serverProc);
  });

  test.afterAll(async () => {
    await stopServer();
  });

  test('first-time visitor: /lens/ open -> live shutter -> first-use consent -> result (baseline 3 taps)', async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(MOBILE_VIEWPORT);
    await installMockLiveCamera(page);
    const { counts } = await setupMockGateway(page, { identifyDelayMs: 0 });

    await page.goto(`${serverUrl}/lens/`);
    await expect(page.getByRole('button', { name: '사진 찍고 바로 알아보기', exact: true })).toBeVisible();

    const steps: string[] = [];
    const openedAt = performance.now();

    // Tap 1: open camera screen from /lens/ home
    steps.push('open-camera');
    await page.getByRole('button', { name: '사진 찍고 바로 알아보기', exact: true }).click();
    const liveShutter = page.getByRole('button', { name: '지금 촬영해 미리 보기', exact: true });
    await expect(liveShutter).toBeVisible();
    await page.waitForFunction(() => {
      const video = document.querySelector('video');
      return Boolean(video && video.videoWidth > 0 && video.videoHeight > 0);
    });

    // Tap 2: capture frame from live camera
    steps.push('capture-live-frame');
    await liveShutter.click();
    await expect(page.getByAltText('확인할 식물 사진')).toBeVisible();
    const consentStart = page.getByRole('button', { name: '시작하고 식물 찾기 · 만 14세 이상', exact: true });
    await expect(consentStart).toBeVisible();

    // Consent-before-transmit invariant: nothing leaves the device before the consent tap.
    expect(counts.identify).toBe(0);
    expect(counts.signup).toBe(0);

    // Tap 3: one-time start consent + identify
    steps.push('consent-and-identify');
    const submittedAt = performance.now();
    await consentStart.click();

    await expect(page.getByRole('heading', { name: '몬스테라', exact: true })).toBeVisible();
    const resultAt = performance.now();

    expect(counts.identify).toBe(1);
    expect(counts.signup).toBe(1);
    expect(await page.evaluate(() => Boolean(localStorage.getItem('nature-lens:start-consent')))).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    const metric: FlowMetric = {
      scenario: 'first-visit-live-camera-0ms',
      taps: steps.length,
      steps,
      openToResultMs: roundMs(resultAt - openedAt),
      tapToResultMs: roundMs(resultAt - submittedAt),
      feedbackMs: null,
    };
    recordMetric(testInfo, metric);

    // Target: <= 3 taps for first-time visitors, < 3s result when server is awake.
    expect(metric.taps).toBe(3);
    expect(metric.tapToResultMs).toBeLessThan(3_000);
  });

  test('returning visitor: /lens/ open -> live shutter -> identify button -> result (baseline 3 taps vs target 1)', async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(MOBILE_VIEWPORT);
    await installMockLiveCamera(page);
    await page.addInitScript(() => {
      const now = Math.floor(Date.now() / 1000);
      const token = `${btoa('{"alg":"none"}')}.${btoa(JSON.stringify({ sub: 'returning-user', exp: now + 3600 }))}.test`;
      localStorage.setItem('nature-lens:v2-intro-seen', '1');
      localStorage.setItem(
        'nature-lens:start-consent',
        JSON.stringify({ version: '2026-12-26', at: new Date().toISOString(), who: 'self' }),
      );
      localStorage.setItem(
        'sb-mock-auth-token',
        JSON.stringify({
          access_token: token,
          refresh_token: 'returning-refresh',
          expires_at: now + 3600,
          token_type: 'bearer',
          user: {
            id: 'returning-user',
            aud: 'authenticated',
            role: 'authenticated',
            is_anonymous: false,
            app_metadata: {},
            user_metadata: {},
          },
        }),
      );
    });
    const { counts } = await setupMockGateway(page, { identifyDelayMs: 0 });

    await page.goto(`${serverUrl}/lens/`);
    await expect(page.getByRole('button', { name: '사진 찍고 바로 알아보기', exact: true })).toBeVisible();

    const steps: string[] = [];
    const openedAt = performance.now();

    // Tap 1: open camera screen from /lens/ home (+1 tap over returning target)
    steps.push('open-camera');
    await page.getByRole('button', { name: '사진 찍고 바로 알아보기', exact: true }).click();
    const liveShutter = page.getByRole('button', { name: '지금 촬영해 미리 보기', exact: true });
    await expect(liveShutter).toBeVisible();
    await page.waitForFunction(() => {
      const video = document.querySelector('video');
      return Boolean(video && video.videoWidth > 0 && video.videoHeight > 0);
    });

    // Tap 2: capture live frame
    steps.push('capture-live-frame');
    await liveShutter.click();
    await expect(page.getByAltText('확인할 식물 사진')).toBeVisible();
    const identifyBtn = page.getByRole('button', { name: '식물 이름 후보 찾기', exact: true });
    await expect(identifyBtn).toBeVisible();
    expect(counts.identify).toBe(0);

    // Tap 3: explicit identify button after preview (+1 tap over returning target)
    steps.push('submit-identify');
    const submittedAt = performance.now();
    await identifyBtn.click();

    await expect(page.getByRole('heading', { name: '몬스테라', exact: true })).toBeVisible();
    const resultAt = performance.now();

    expect(counts.identify).toBe(1);
    expect(counts.signup).toBe(0);

    const metric: FlowMetric = {
      scenario: 'returning-visit-live-camera-0ms',
      taps: steps.length,
      steps,
      openToResultMs: roundMs(resultAt - openedAt),
      tapToResultMs: roundMs(resultAt - submittedAt),
      feedbackMs: null,
    };
    recordMetric(testInfo, metric);

    // Guard against regressing above the measured baseline of 3 taps (target is 1 tap).
    expect(metric.taps).toBeLessThanOrEqual(3);
    expect(metric.tapToResultMs).toBeLessThan(3_000);
  });

  test('album upload path with warm 120ms gateway measures real plant photo prepare + identify time', async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(MOBILE_VIEWPORT);
    await installDeniedCamera(page);
    const { counts } = await setupMockGateway(page, { identifyDelayMs: 120 });

    await page.goto(`${serverUrl}/lens/`);
    await expect(page.getByRole('button', { name: '사진 찍고 바로 알아보기', exact: true })).toBeVisible();

    const steps: string[] = [];
    const openedAt = performance.now();

    // Tap 1: open camera screen
    steps.push('open-camera');
    await page.getByRole('button', { name: '사진 찍고 바로 알아보기', exact: true }).click();
    await expect(page.getByRole('button', { name: '앨범' })).toBeVisible();

    // Tap 2: choose photo from album (app UI tap; OS picker taps are external to DOM)
    steps.push('album-select-photo');
    await page.getByLabel('앨범에서 사진 고르기').setInputFiles('public/lens-plants/monstera.jpg');
    const consentStart = page.getByRole('button', { name: '시작하고 식물 찾기 · 만 14세 이상', exact: true });
    await expect(consentStart).toBeVisible();
    expect(counts.identify).toBe(0);

    // Tap 3: one-time start consent + identify
    steps.push('consent-and-identify');
    const submittedAt = performance.now();
    await consentStart.click();

    await expect(page.getByRole('heading', { name: '몬스테라', exact: true })).toBeVisible();
    const resultAt = performance.now();

    expect(counts.identify).toBe(1);
    expect(counts.signup).toBe(1);

    const metric: FlowMetric = {
      scenario: 'first-visit-album-warm-120ms',
      taps: steps.length,
      steps,
      openToResultMs: roundMs(resultAt - openedAt),
      tapToResultMs: roundMs(resultAt - submittedAt),
      feedbackMs: null,
    };
    recordMetric(testInfo, metric);

    expect(metric.taps).toBe(3);
    expect(metric.tapToResultMs).toBeGreaterThanOrEqual(110);
    expect(metric.tapToResultMs).toBeLessThan(3_000);
  });

  test('delayed/sleeping server shows progress indicator immediately and completes on reply', async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(MOBILE_VIEWPORT);
    await installMockLiveCamera(page);
    await page.addInitScript(() => {
      const now = Math.floor(Date.now() / 1000);
      const token = `${btoa('{"alg":"none"}')}.${btoa(JSON.stringify({ sub: 'sleep-check', exp: now + 3600 }))}.test`;
      localStorage.setItem('nature-lens:v2-intro-seen', '1');
      localStorage.setItem(
        'nature-lens:start-consent',
        JSON.stringify({ version: '2026-12-26', at: new Date().toISOString(), who: 'self' }),
      );
      localStorage.setItem(
        'sb-mock-auth-token',
        JSON.stringify({
          access_token: token,
          refresh_token: 'sleep-refresh',
          expires_at: now + 3600,
          token_type: 'bearer',
          user: {
            id: 'sleep-check',
            aud: 'authenticated',
            role: 'authenticated',
            is_anonymous: false,
            app_metadata: {},
            user_metadata: {},
          },
        }),
      );
    });
    const { counts } = await setupMockGateway(page, { identifyDelayMs: 900 });

    await page.goto(`${serverUrl}/lens/`);
    await expect(page.getByRole('button', { name: '사진 찍고 바로 알아보기', exact: true })).toBeVisible();

    const steps: string[] = [];
    const openedAt = performance.now();

    steps.push('open-camera');
    await page.getByRole('button', { name: '사진 찍고 바로 알아보기', exact: true }).click();
    const liveShutter = page.getByRole('button', { name: '지금 촬영해 미리 보기', exact: true });
    await expect(liveShutter).toBeVisible();
    await page.waitForFunction(() => {
      const video = document.querySelector('video');
      return Boolean(video && video.videoWidth > 0 && video.videoHeight > 0);
    });

    steps.push('capture-live-frame');
    await liveShutter.click();
    const identifyBtn = page.getByRole('button', { name: '식물 이름 후보 찾기', exact: true });
    await expect(identifyBtn).toBeVisible();

    steps.push('submit-identify');
    const submittedAt = performance.now();
    await identifyBtn.click();

    await expect(page.locator('.nl2-scan-overlay')).toBeVisible();
    const feedbackAt = performance.now();

    await expect(page.getByRole('heading', { name: '몬스테라', exact: true })).toBeVisible();
    const resultAt = performance.now();

    expect(counts.identify).toBe(1);

    const metric: FlowMetric = {
      scenario: 'returning-visit-delayed-900ms',
      taps: steps.length,
      steps,
      openToResultMs: roundMs(resultAt - openedAt),
      tapToResultMs: roundMs(resultAt - submittedAt),
      feedbackMs: roundMs(feedbackAt - submittedAt),
    };
    recordMetric(testInfo, metric);

    expect(metric.taps).toBeLessThanOrEqual(3);
    // Target: <= 300ms progress indicator with no blank wait (allow generous CI margin in assertion).
    expect(metric.feedbackMs).toBeLessThan(1_000);
    expect(metric.tapToResultMs).toBeGreaterThanOrEqual(850);
    expect(metric.tapToResultMs).toBeLessThan(3_000);
  });
});
