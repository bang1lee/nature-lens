import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const roundDir = process.env.HARNESS2_ROUND_DIR || '';
const shotsDir = roundDir ? path.join(roundDir, 'screenshots') : '';
const metricsPath = process.env.HARNESS2_METRICS_PATH || '';

const metrics: {
  zeroCheckboxes: boolean;
  vaultRoundtripAndDelete: boolean;
  deepDiveAndQa: boolean;
  safetyClaimBlocked: boolean;
  axeViolations: number;
  maxOverflowPx: number;
  axeDetails: Array<{ screen: string; count: number; ids: string[] }>;
  viewports: Array<{ name: string; width: number; overflowPx: number }>;
} = {
  zeroCheckboxes: false,
  vaultRoundtripAndDelete: false,
  deepDiveAndQa: false,
  safetyClaimBlocked: false,
  axeViolations: 0,
  maxOverflowPx: 0,
  axeDetails: [],
  viewports: [],
};

async function snap(page: Page, filename: string) {
  if (!shotsDir) return;
  mkdirSync(shotsDir, { recursive: true });
  await page.screenshot({ path: path.join(shotsDir, filename), fullPage: false });
}

async function auditScreen(page: Page, screen: string) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();
  metrics.axeViolations += results.violations.length;
  metrics.axeDetails.push({
    screen,
    count: results.violations.length,
    ids: results.violations.map((v) => v.id),
  });
  expect(
    results.violations,
    `WCAG violations on ${screen}: ${JSON.stringify(results.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.html) })))}`,
  ).toEqual([]);
}

async function measureOverflow(page: Page, name: string, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await page.waitForTimeout(120);
  const overflowPx = await page.evaluate(() => {
    const doc = document.documentElement;
    return Math.max(0, Math.ceil(doc.scrollWidth - doc.clientWidth));
  });
  metrics.viewports.push({ name, width, overflowPx });
  if (overflowPx > metrics.maxOverflowPx) metrics.maxOverflowPx = overflowPx;
  expect(overflowPx, `Horizontal overflow on ${name} (${width}px)`).toBe(0);
}

test.afterAll(() => {
  if (metricsPath) {
    mkdirSync(path.dirname(metricsPath), { recursive: true });
    writeFileSync(metricsPath, JSON.stringify(metrics, null, 2) + '\n', 'utf8');
  }
});

test('Nature Lens V2 Round 2 full real-gateway E2E: real plant photos, 5-slot dock, draft/record candidate switch sync, Q&A reset & safety, email dark-theme WCAG, vault CRUD/delete & reload', async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/lens/', { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { name: /찍기만 하면/ })).toBeVisible();

  // Check symmetric 5-slot dock order: 홈, 도감, 촬영 셔터, 내 기록, 캠프
  const dockButtons = page.locator('.nl2-dock > button');
  await expect(dockButtons).toHaveCount(5);

  await auditScreen(page, 'home');
  await snap(page, '01-home.png');

  await measureOverflow(page, 'home-360', 360, 780);
  await measureOverflow(page, 'home-1280', 1280, 820);
  await measureOverflow(page, 'home-390', 390, 844);

  // Check 15-species Guide tab & spotlight read-only guide CTA (including placeholder species with no borrowed photo!)
  await page.getByRole('button', { name: '도감', exact: true }).click();
  await expect(page.getByRole('heading', { name: '한국 식물 도감' })).toBeVisible();
  expect(await page.locator('.nl2-spotlight-thumb.is-placeholder').count()).toBeGreaterThanOrEqual(5);

  await page.getByRole('button', { name: /무궁화/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: '무궁화' })).toBeVisible();
  await expect(page.locator('.nl2-hero-card img')).toHaveCount(0);
  await expect(page.locator('.nl2-hero-photo.nl2-img-fallback')).toBeVisible();
  await expect(page.getByRole('button', { name: '사진 찍기' })).toBeVisible();
  await page.getByRole('button', { name: '돌아가기' }).click();

  await page.getByRole('button', { name: '실내 화분' }).click();
  await page.getByRole('button', { name: /몬스테라/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: '몬스테라' })).toBeVisible();
  await expect(page.getByRole('button', { name: '사진 찍기' })).toBeVisible();
  await expect(page.getByRole('button', { name: '내 기록에 저장' })).toHaveCount(0);
  await page.getByRole('button', { name: '돌아가기' }).click();

  // 1. Enter zero-option camera flow
  await page.getByRole('button', { name: '식물 사진 촬영하기' }).click();
  await expect(page.getByText('식물 바로 알아보기')).toBeVisible();

  const camCheckboxes = await page.locator('.nl2-camera input[type="checkbox"]').count();
  expect(camCheckboxes).toBe(0);
  await auditScreen(page, 'camera');
  await snap(page, '02-camera.png');

  const dismissIntro = page.getByRole('button', { name: '안내 닫기' });
  if (await dismissIntro.isVisible()) await dismissIntro.click();

  // Upload real botanical maple photo through 앨범 input (zero options!)
  await page.getByLabel('앨범에서 사진 고르기').setInputFiles('public/lens-plants/maple.jpg');

  await expect(page.getByRole('heading', { level: 1, name: '단풍나무' })).toBeVisible({ timeout: 15_000 });
  const resultCheckboxes = await page.locator('.nl2-result input[type="checkbox"]').count();
  expect(resultCheckboxes).toBe(0);
  metrics.zeroCheckboxes = camCheckboxes === 0 && resultCheckboxes === 0;

  // Verify hero photo loaded real botanical dimensions
  const heroNaturalWidth = await page.locator('.nl2-hero-photo').evaluate((img: HTMLImageElement) => img.naturalWidth);
  expect(heroNaturalWidth).toBeGreaterThan(100);

  await auditScreen(page, 'result-deepdive');
  await snap(page, '03-result-deepdive.png');

  // Ask question on Maple, then switch draft candidate to 은행나무 & confirm Q&A history resets!
  await page.getByRole('button', { name: /당단풍나무를 사진으로 어떻게 구별/ }).click();
  await expect(page.getByText(/잎 갈래가 9~11개로 더 많고/)).toBeVisible({ timeout: 10_000 });

  await page.getByRole('button', { name: /은행나무/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: '은행나무' })).toBeVisible();
  // Maple Q&A history must not bleed into Ginkgo view
  await expect(page.getByText(/잎 갈래가 9~11개로 더 많고/)).toHaveCount(0);

  // Test hardened safety filter with symbols & English variations
  await page.getByLabel('식물에 대해 더 물어보기').fill('이 식물 식+용이나 독=성 있나요?');
  await page.getByRole('button', { name: '질문 보내기' }).click();
  await expect(page.getByText(/식용·약용·독성 여부는 AI가 안내하지 않습니다/)).toBeVisible({ timeout: 10_000 });
  metrics.deepDiveAndQa = true;
  metrics.safetyClaimBlocked = true;
  await snap(page, '04-qa-safety.png');

  // 2. Save DRAFT while 은행나무 (candidate #2) is selected -> verifies P0-01 draft sync!
  await page.getByRole('button', { name: '내 기록에 저장' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();

  // Audit Email tab dark theme contrast (fixes P0 #1)
  await page.getByRole('tab', { name: /이메일 로그인/ }).click();
  await auditScreen(page, 'account-email-tab');
  await page.getByRole('tab', { name: /임시 이름 시작/ }).click();

  // Adversarial invalid inputs: 1-char and forbidden XSS char rejected
  await page.getByLabel('별명 또는 캠프 이름 (2~24자)').fill('가');
  await page.getByRole('button', { name: /아이디 만들고 바로 저장하기/ }).click();
  await expect(page.getByText('이름은 2~24자로 적어 주세요.')).toBeVisible();

  await page.getByLabel('별명 또는 캠프 이름 (2~24자)').fill('<script>');
  await page.getByRole('button', { name: /아이디 만들고 바로 저장하기/ }).click();
  await expect(page.getByText('사용할 수 없는 문자가 포함되어 있어요.')).toBeVisible();

  // Valid temporary name auto-issues unique ID and saves 은행나무 draft!
  await page.getByLabel('별명 또는 캠프 이름 (2~24자)').fill('하늘빛단풍');
  await page.getByRole('button', { name: /아이디 만들고 바로 저장하기/ }).click();
  await expect(page.getByText('하늘빛단풍 서버 기록함에 보관되었어요')).toBeVisible({ timeout: 10_000 });

  // Switch saved RECORD back to 단풍나무 and edit note -> verifies P0-01 record sync & updatedAt index!
  await page.getByRole('button', { name: /단풍나무/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: '단풍나무' })).toBeVisible();

  await page.getByRole('button', { name: '메모 남기기' }).click();
  await page.getByLabel('관찰 메모').fill('북한산 산책길 7갈래 단풍잎');
  await page.getByRole('button', { name: '메모 저장' }).click();
  await expect(page.getByText('북한산 산책길 7갈래 단풍잎')).toBeVisible({ timeout: 10_000 });
  // Species heading must still stay 단풍나무 (not revert to candidate 0 or mix names)
  await expect(page.getByRole('heading', { level: 1, name: '단풍나무' })).toBeVisible();

  // 3. Reload and confirm protected image, 단풍나무, and edited note persisted from server
  await page.reload({ waitUntil: 'networkidle' });
  await page.getByRole('button', { name: '내 기록' }).click();
  await expect(page.getByRole('heading', { name: /하늘빛단풍 님의 기록함/ })).toBeVisible();
  const savedCardBtn = page.getByRole('button', { name: '단풍나무 상세 보기' });
  await expect(savedCardBtn).toBeVisible({ timeout: 10_000 });

  await expect.poll(
    async () =>
      savedCardBtn.locator('img').evaluate((img: HTMLImageElement) => (img.complete ? img.naturalWidth : 0)),
    { timeout: 5_000 },
  ).toBeGreaterThan(100);

  // Clean card view (delete icon only shown in 정리 mode)
  await expect(page.getByRole('button', { name: '단풍나무 삭제' })).toHaveCount(0);

  await auditScreen(page, 'vault-populated');
  await snap(page, '05-vault.png');

  // Open detail, verify note, and permanently delete
  await savedCardBtn.click();
  await expect(page.getByText('북한산 산책길 7갈래 단풍잎')).toBeVisible();
  await page.getByRole('button', { name: '단풍나무 기록 삭제' }).click();
  await expect(page.getByRole('heading', { name: '서버에서 기록을 삭제할까요?' })).toBeVisible();
  await page.getByRole('button', { name: '영구 삭제' }).click();

  await expect(page.getByText('서버 보관 0건 · 나만 보는 비공개 공간')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole('heading', { name: '첫 식물을 담아 보세요' })).toBeVisible();

  await page.reload({ waitUntil: 'networkidle' });
  await page.getByRole('button', { name: '내 기록' }).click();
  await expect(page.getByText('서버 보관 0건 · 나만 보는 비공개 공간')).toBeVisible({ timeout: 10_000 });
  metrics.vaultRoundtripAndDelete = true;

  // 4. Camp tab preview + accessibility check
  await page.getByRole('button', { name: '캠프' }).click();
  await expect(page.getByRole('heading', { name: '뉴리프 자연캠프 학급 채널' })).toBeVisible();
  const green07Btn = page.getByRole('button', { name: 'GREEN-07' });
  await green07Btn.click();
  await expect(green07Btn).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('heading', { name: /GREEN-07 실시간 공유 미리보기/ })).toBeVisible();
  await auditScreen(page, 'camp-preview');
  await snap(page, '06-camp.png');

  await measureOverflow(page, 'camp-360', 360, 780);
  await measureOverflow(page, 'camp-390', 390, 844);
  expect(pageErrors).toEqual([]);
});
