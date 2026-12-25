import { spawn, type ChildProcess } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const userId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

let server: ChildProcess | null = null;
let baseUrl = '';

function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const address = srv.address();
      if (!address || typeof address === 'string') {
        srv.close(() => reject(new Error('Failed to allocate port')));
        return;
      }
      const { port } = address;
      srv.close((err) => (err ? reject(err) : resolve(port)));
    });
  });
}

async function waitForServer(url: string, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // Server still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error(`Timed out waiting for dev server at ${url}`);
}

function guestSession() {
  const expires = Math.floor(Date.now() / 1000) + 3600;
  const jwt = `${Buffer.from('{"alg":"none"}').toString('base64url')}.${Buffer.from(
    JSON.stringify({ sub: userId, exp: expires }),
  ).toString('base64url')}.test`;
  return {
    access_token: jwt,
    refresh_token: 'refresh',
    expires_in: 3600,
    expires_at: expires,
    token_type: 'bearer',
    user: {
      id: userId,
      is_anonymous: true,
      aud: 'authenticated',
      role: 'authenticated',
      app_metadata: {},
      user_metadata: {},
      created_at: new Date().toISOString(),
    },
  };
}

async function setupMockGateway(page: Page, candidates: unknown[]) {
  await page.route('https://mock.supabase.co/**', (route) =>
    new URL(route.request().url()).pathname === '/auth/v1/signup'
      ? route.fulfill({ json: guestSession() })
      : route.fulfill({ json: [] }),
  );
  await page.route('**/capabilities', (route) =>
    route.fulfill({ json: { groups: ['plant'], policyUrl: 'https://example.org/privacy' } }),
  );
  await page.route('**/identify', (route) =>
    route.fulfill({
      json: {
        state: 'candidates',
        provider: 'plantnet',
        modelVersion: 'mock',
        needsHumanReview: true,
        candidates,
      },
    }),
  );
}

async function captureAndIdentify(page: Page) {
  await page.goto(`${baseUrl}/mobile/`);
  await expect(page.locator('main[data-ready="true"]')).toBeVisible();
  await page.getByRole('button', { name: '촬영', exact: true }).click();
  await page.getByLabel('앨범 사진 선택').setInputFiles('public/icon-192.png');
  await page
    .getByRole('button', { name: '인물과 개인정보가 없는 사진이며, 사진을 식별 서비스에 보내 분석하는 데 동의합니다', exact: true }).click();
  await page.getByRole('button', { name: '가입 없이 바로 확인하기' }).click();
}

test.use({
  viewport: { width: 390, height: 844 },
  launchOptions: {
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined,
  },
});

test.beforeAll(async ({}, testInfo) => {
  testInfo.setTimeout(90_000);
  const port = await getFreePort();
  baseUrl = `http://127.0.0.1:${port}`;
  const nextBin = path.resolve('node_modules/.bin/next');
  server = spawn(
    nextBin,
    ['dev', '--webpack', '--hostname', '127.0.0.1', '--port', String(port)],
    {
      cwd: path.resolve('.'),
      env: {
        ...process.env,
        NEXT_PUBLIC_IDENTIFY_URL: 'http://127.0.0.1:8787',
        NEXT_PUBLIC_TAXON_INFO: 'off',
        NEXT_PUBLIC_SUPABASE_URL: 'https://mock.supabase.co',
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test_abcdefghijklmnop',
      },
      stdio: 'pipe',
    },
  );
  await waitForServer(`${baseUrl}/mobile/`);
});

test.afterAll(async () => {
  if (server && !server.killed) {
    server.kill('SIGTERM');
    await new Promise((resolve) => {
      const timer = setTimeout(() => {
        server?.kill('SIGKILL');
        resolve(undefined);
      }, 5000);
      server?.once('exit', () => {
        clearTimeout(timer);
        resolve(undefined);
      });
    });
  }
});

test('shows firstClue, keyboard-accessible 식물 더보기 with Kew 7-tier taxonomy and sources, and passes axe WCAG AA', async ({
  page,
}) => {
  await setupMockGateway(page, [
    { scientificName: 'Hibiscus syriacus', commonName: '무궁화', score: 0.89 },
    { scientificName: 'Acer palmatum', commonName: '단풍나무', score: 0.72 },
    { scientificName: 'Pinus densiflora', commonName: '소나무', score: 0.61 },
  ]);

  await captureAndIdentify(page);
  const result = page.getByRole('region', { name: '식별 결과' });

  await expect(result.getByText('잎은 흔히 세 갈래이고 가장자리에 톱니가 있어요.')).toBeVisible();
  await expect(result.getByText('마주 난 잎이 손바닥처럼 갈라져요.')).toHaveCount(0);
  await expect(result.getByText('초록색 바늘잎이 둘씩 한 묶음으로 자라요.')).toHaveCount(0);

  const mapleCard = result
    .locator('.nl-comparison-candidate')
    .filter({ has: page.getByRole('button', { name: '단풍나무 이름을 미확정 초안에 반영' }) });
  await mapleCard.getByLabel('단풍나무의 특징과 출처 보기').click();
  await mapleCard.locator('.nl-more-insights > summary').click();
  const mapleAppearance = mapleCard
    .locator('.nl-more-insights .nl-insight-category')
    .filter({ hasText: '생김새' });
  await mapleAppearance.locator('> summary').click();
  await expect(mapleAppearance).toContainText('날개 달린 열매');
  await expect(
    mapleAppearance.getByRole('link', { name: /NC State Extension/ }).first(),
  ).toHaveAttribute('href', 'https://plants.ces.ncsu.edu/plants/acer-palmatum/');

  const hibiscusCard = result
    .locator('.nl-comparison-candidate')
    .filter({ has: page.getByRole('button', { name: '무궁화 이름을 미확정 초안에 반영' }) });

  const evidenceSummary = hibiscusCard.getByLabel('무궁화의 특징과 출처 보기');
  await evidenceSummary.focus();
  await page.keyboard.press('Enter');

  const moreDetails = hibiscusCard.locator('.nl-more-insights');
  await moreDetails.locator('> summary').focus();
  await page.keyboard.press('Enter');

  const appearanceCategory = moreDetails
    .locator('.nl-insight-category')
    .filter({ hasText: '생김새' });
  await appearanceCategory.locator('> summary').focus();
  await page.keyboard.press('Enter');
  await expect(appearanceCategory.getByText('2.5~4m')).toBeVisible();
  await expect(appearanceCategory.getByText('RHS 재배 조건에서의 성숙 높이')).toBeVisible();
  await expect(
    appearanceCategory.getByRole('link', { name: /RHS/ }).first(),
  ).toHaveAttribute('href', 'https://www.rhs.org.uk/plants/40530/hibiscus-syriacus/details');

  const ecologyCategory = moreDetails
    .locator('.nl-insight-category')
    .filter({ hasText: '살아가는 법' });
  await ecologyCategory.locator('> summary').focus();
  await page.keyboard.press('Enter');
  await expect(ecologyCategory.getByText('10~20년', { exact: true })).toBeVisible();

  const taxonomyCategory = moreDetails
    .locator('.nl-insight-category')
    .filter({ hasText: '분류' });
  await taxonomyCategory.locator('> summary').focus();
  await page.keyboard.press('Enter');
  await expect(taxonomyCategory.locator('.nl-insight-taxonomy')).toContainText('무궁화속 → 아욱과');
  for (const taxon of [
    'Streptophyta',
    'Equisetopsida',
    'Magnoliidae',
    'Malvales',
    'Malvaceae',
    'Hibiscus',
    'Hibiscus syriacus',
  ]) {
    await expect(taxonomyCategory.getByText(taxon, { exact: true })).toBeVisible();
  }
  await expect(taxonomyCategory.getByRole('link', { name: /Kew POWO/ })).toHaveAttribute(
    'href',
    'https://powo.science.kew.org/taxon/560890-1',
  );

  await expect(
    moreDetails.getByText('꽃이 보이던 자리에 가을에는 무엇이 남았나요?'),
  ).toBeVisible();

  const audit = await new AxeBuilder({ page })
    .include('[role="region"][aria-label="식별 결과"]')
    .withTags(['wcag2a', 'wcag2aa'])
    .analyze();
  expect(audit.violations).toEqual([]);
});

test('keeps 320px viewport free of horizontal overflow and second candidate button within 844px', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await setupMockGateway(page, [
    { scientificName: 'Hibiscus syriacus', commonName: '무궁화', score: 0.85 },
    { scientificName: 'Pinus densiflora', commonName: '소나무', score: 0.72 },
  ]);

  await captureAndIdentify(page);
  const result = page.getByRole('region', { name: '식별 결과' });
  const first = result.getByRole('button', { name: '무궁화 이름을 미확정 초안에 반영' });
  const second = result.getByRole('button', { name: '소나무 이름을 미확정 초안에 반영' });
  await expect(first).toBeVisible();
  await expect(second).toBeVisible();

  await page.evaluate(() => document.fonts.ready);
  const top = (await result.boundingBox())!.y;
  const secondBox = (await second.boundingBox())!;
  expect(secondBox.y + secondBox.height - top).toBeLessThanOrEqual(844);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('saves observation prompt offline/across reload and preserves it on same-specimen reobservation without merging other specimens', async ({
  page,
}) => {
  await setupMockGateway(page, [
    { scientificName: 'Hibiscus syriacus', commonName: '무궁화', score: 0.91 },
  ]);

  await captureAndIdentify(page);
  await page.getByRole('button', { name: '무궁화 이름을 미확정 초안에 반영' }).click();
  await page.getByRole('button', { name: '내 기록 보기', exact: true }).click();

  const promptsSection = page.getByRole('region', { name: '다음 산책 관찰 질문' });
  await expect(
    promptsSection.getByText('꽃이 보이던 자리에 가을에는 무엇이 남았나요?'),
  ).toBeVisible();

  const savePromptButton = promptsSection.getByRole('button', { name: '이 관찰 질문 저장하기' });
  await savePromptButton.click();
  await expect(
    promptsSection.getByRole('button', { name: '저장한 관찰 질문에서 빼기' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(promptsSection.locator('.m-prompt-list')).toContainText(
    '꽃이 보이던 자리에 가을에는 무엇이 남았나요?',
  );

  // Return to the records list once online so lazy chunks are loaded, then switch offline.
  await page.getByRole('button', { name: '목록으로' }).click();
  await expect(page.getByRole('button', { name: /오늘 만난 자연 기록 열기/ }).first()).toBeVisible();

  await page.context().setOffline(true);
  expect(await page.evaluate(() => navigator.onLine)).toBe(false);

  await page.getByRole('button', { name: /오늘 만난 자연 기록 열기/ }).first().click();

  const offlinePrompts = page.getByRole('region', { name: '다음 산책 관찰 질문' });
  await expect(offlinePrompts.locator('.m-prompt-list')).toContainText(
    '꽃이 보이던 자리에 가을에는 무엇이 남았나요?',
  );

  // Verify offline species details still open cleanly from static catalog.
  await page.getByLabel('무궁화의 특징과 출처 보기').click();
  await page.locator('.nl-more-insights > summary').click();
  await expect(page.locator('.nl-more-insights')).toContainText('무궁화속 → 아욱과');

  // Re-observe the exact same specimen offline.
  await page.getByRole('button', { name: '같은 대상 다시 관찰하기' }).click();
  await page.getByLabel('앨범 사진 선택').setInputFiles('public/icon-192.png');
  await page.getByRole('button', { name: '지난번과 같은 개체를 관찰했습니다', exact: true }).click();
  await page.getByRole('button', { name: '내 기록에 저장', exact: true }).click();

  await expect(page.locator('.m-success')).toContainText('지난 관찰에서 남겨 둔 질문');
  await expect(page.locator('.m-success')).toContainText(
    '꽃이 보이던 자리에 가을에는 무엇이 남았나요?',
  );

  await page.getByRole('button', { name: '내 기록 보기', exact: true }).click();
  await expect(
    page
      .getByRole('region', { name: '다음 산책 관찰 질문' })
      .locator('.m-inherited-prompts'),
  ).toContainText('꽃이 보이던 자리에 가을에는 무엇이 남았나요?');

  const audit = await new AxeBuilder({ page })
    .include('.m-detail')
    .withTags(['wcag2a', 'wcag2aa'])
    .analyze();
  expect(audit.violations).toEqual([]);

  // Reconnect and reload to verify IndexedDB persistence across full page reloads.
  await page.context().setOffline(false);
  await page.reload();
  await expect(page.locator('main[data-ready="true"]')).toBeVisible();
  await page.getByRole('button', { name: '내 기록', exact: true }).click();
  await page.getByRole('button', { name: /오늘 만난 자연 기록 열기/ }).first().click();

  await expect(
    page
      .getByRole('region', { name: '다음 산책 관찰 질문' })
      .locator('.m-inherited-prompts'),
  ).toContainText('꽃이 보이던 자리에 가을에는 무엇이 남았나요?');
});

test('never exposes curated 3-species insights for unsupported species like Pinus thunbergii', async ({
  page,
}) => {
  await setupMockGateway(page, [
    { scientificName: 'Pinus thunbergii', commonName: '곰솔', score: 0.84 },
  ]);

  await captureAndIdentify(page);
  const result = page.getByRole('region', { name: '식별 결과' });
  await expect(result).not.toContainText('초록색 바늘잎이 둘씩 한 묶음으로 자라요.');
  await expect(result).not.toContainText('식물 더보기');

  await result.getByLabel('곰솔의 특징과 출처 보기').click();
  await expect(
    result.getByText('이 후보와 정확히 일치하는 비교 특징 자료가 아직 없어요.'),
  ).toBeVisible();
  await expect(result.locator('.nl-more-insights')).toHaveCount(0);
});
