import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';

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

async function photoSample(image: Locator) {
  return image.evaluate(async (img: HTMLImageElement) => {
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 8;
    const context = canvas.getContext('2d')!;
    context.drawImage(img, 0, 0, 8, 8);
    return Array.from(context.getImageData(0, 0, 8, 8).data);
  });
}

function meanPixelDifference(a: number[], b: number[]) {
  return a.reduce((total, component, i) => total + Math.abs(component - b[i]), 0) / a.length;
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
  test.setTimeout(180_000);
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

  // Check 25-species Guide tab, fieldTags filter, & spotlight read-only guide CTA (including placeholder species with no borrowed photo!)
  await page.getByRole('button', { name: '도감', exact: true }).click();
  await expect(page.getByRole('heading', { name: '한국 식물 도감' })).toBeVisible();
  await expect(page.getByRole('button', { name: '전체 25종' })).toBeVisible();
  expect(await page.locator('.nl2-spotlight-thumb.is-placeholder').count()).toBeGreaterThanOrEqual(15);

  await page.getByRole('button', { name: '해안·갯벌', exact: true }).click();
  await page.getByRole('button', { name: /칠면초/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: '칠면초' })).toBeVisible();
  await page.getByRole('button', { name: '돌아가기' }).click();
  await page.getByRole('button', { name: '전체 25종' }).click();

  await page.getByRole('button', { name: /무궁화/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: '무궁화' })).toBeVisible();
  await expect(page.locator('.nl2-hero-card img')).toHaveCount(0);
  await expect(page.locator('.nl2-hero-photo.nl2-img-fallback')).toBeVisible();
  await expect(page.getByRole('button', { name: '사진 찍기' })).toBeVisible();
  await page.getByRole('button', { name: '돌아가기' }).click();

  await page.getByRole('button', { name: '실내 화분', exact: true }).click();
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

  // M5: AI Basic Act Article 31 disclosure badges & safety notice visible
  await expect(page.locator('.nl2-guide-meta-badges').getByText('AI 안내 참고')).toBeVisible();
  await expect(page.getByText(/인공지능 기본법 제31조/)).toBeVisible();

  await auditScreen(page, 'result-deepdive');
  await snap(page, '03-result-deepdive.png');

  // Ask question on Maple, then switch draft candidate to 은행나무 & confirm Q&A history resets!
  await page.getByRole('button', { name: /당단풍나무를 사진으로 어떻게 구별/ }).click();
  await expect(page.locator('.nl2-qa-thread').getByText(/잎 갈래가 9~11개로 더 많고/)).toBeVisible({
    timeout: 10_000,
  });

  await page.getByRole('button', { name: /은행나무/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: '은행나무' })).toBeVisible();
  // Maple Q&A history must not bleed into Ginkgo view
  await expect(page.locator('.nl2-qa-thread').getByText(/잎 갈래가 9~11개로 더 많고/)).toHaveCount(0);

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

  // 4. Camp Padlet board E2E + accessibility check
  await page.getByRole('button', { name: '캠프' }).click();
  await expect(page.getByRole('heading', { name: '뉴리프 자연캠프 학급 보드' })).toBeVisible();
  expect(await page.locator('.nl2-camp input[type="checkbox"]').count()).toBe(0);

  const green07Btn = page.getByRole('button', { name: 'GREEN-07' });
  await green07Btn.click();
  await expect(green07Btn).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('heading', { name: 'GREEN-07 실시간 공유 보드' })).toBeVisible({ timeout: 10_000 });

  await page.getByRole('button', { name: 'NL-KIDS-01' }).click();
  await expect(page.getByRole('heading', { name: 'NL-KIDS-01 실시간 공유 보드' })).toBeVisible({ timeout: 10_000 });

  // Compose & publish a new camp card
  await page.getByRole('button', { name: '카드 올리기' }).click();
  await page.getByLabel('캠프 사진 고르기').setInputFiles('public/lens-plants/pine.jpg');
  await expect(page.getByAltText('올릴 식물 사진 미리보기')).toBeVisible();
  await expect(page.getByLabel('식물 또는 발견 이름')).toHaveValue('');
  await page.getByLabel('식물 또는 발견 이름').fill('소나무');
  await page.getByLabel('모둠 선택', { exact: true }).selectOption('1조 소나무');
  await page.getByLabel('오감 미션', { exact: true }).selectOption('forest-scent');
  await page.getByLabel('왜 찍었나요? 관찰 한 줄 소감').fill('오흥리 숲길에서 솔방울과 두 가닥 솔잎을 찾았어요.');
  await page.getByLabel('오늘의 한 단어').fill('#솔향기');
  await page.getByRole('button', { name: '친구들과 나누기' }).click();

  const myCard = page
    .locator('.nl2-padlet-card')
    .filter({ hasText: '오흥리 숲길에서 솔방울과 두 가닥 솔잎을 찾았어요.' });
  await expect(myCard).toBeVisible({ timeout: 10_000 });
  await expect
    .poll(
      () =>
        myCard
          .locator('.nl2-padlet-card-media img')
          .evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 100),
      { timeout: 10_000 },
    )
    .toBe(true);

  // React & comment on the newly posted camp card
  const sproutBtn = myCard.getByRole('button', { name: /멋져요/ });
  await sproutBtn.click();
  await expect(sproutBtn).toHaveAttribute('aria-pressed', 'true');

  await myCard.getByRole('button', { name: /친구 한마디/ }).click();
  await myCard.getByLabel(/카드에 댓글 남기기/).fill('솔향기 진짜 좋았겠어요!');
  await myCard.getByRole('button', { name: '댓글 보내기' }).click();
  await expect(myCard.getByText('솔향기 진짜 좋았겠어요!')).toBeVisible({ timeout: 10_000 });

  // Activate teacher mode with preset PIN (2026) and pin the card
  await page.getByRole('button', { name: '선생님 관리' }).click();
  await page.getByLabel(/선생님 PIN 입력/).fill('2026');
  await page.getByRole('button', { name: '선생님 모드 켜기' }).click();
  await expect(page.getByRole('button', { name: '선생님 모드 켜짐' })).toBeVisible({ timeout: 10_000 });

  await myCard.getByRole('button', { name: '맨 위 고정' }).click();
  await expect(myCard.getByText('선생님 추천')).toBeVisible({ timeout: 10_000 });

  await auditScreen(page, 'camp-padlet-board');
  await snap(page, '06-camp.png');

  // Switch to team column view and verify QR invite modal
  await page.getByRole('button', { name: '모둠별' }).click();
  await expect(page.locator('.nl2-team-group').filter({ hasText: '1조 소나무' })).toBeVisible();

  await page.getByRole('button', { name: 'QR 초대' }).click();
  await expect(page.getByRole('heading', { name: 'NL-KIDS-01 QR 초대장' })).toBeVisible();
  await page.getByRole('button', { name: 'QR 초대 창 닫기' }).click();

  // M2: Kids large-text & sticker mode toggle + WCAG + 360px overflow
  const kidsModeBtn = page.getByRole('button', { name: '큰 글씨' });
  await kidsModeBtn.click();
  await expect(page.getByRole('button', { name: '큰 글씨 켜짐' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.nl2-camp.is-kids-mode')).toBeVisible();
  await auditScreen(page, 'camp-kids-mode');
  await measureOverflow(page, 'camp-kids-360', 360, 780);
  await measureOverflow(page, 'camp-kids-390', 390, 844);

  // M2: Optional 15-minute focus timer start / pause / reset
  await page.getByRole('button', { name: '15분 시작' }).click();
  await expect(page.getByRole('button', { name: '일시정지' })).toBeVisible();
  await page.getByRole('button', { name: '다시 15분' }).click();
  await expect(page.getByRole('button', { name: '15분 시작' })).toBeVisible();

  // M2: 1-tap sticker slot pre-fills compose team & mission
  await page.getByRole('button', { name: '1조 소나무 흙과 나무껍질 미션 바로 올리기' }).click();
  await expect(page.getByLabel('모둠 선택', { exact: true })).toHaveValue('1조 소나무');
  await expect(page.getByLabel('오감 미션', { exact: true })).toHaveValue('bark-soil');
  await page.getByRole('button', { name: '작성 창 닫기' }).click();

  // Two distinct participant photos may have exactly the same public caption.
  const sharedNote = '오흥리 숲길에서 솔방울과 두 가닥 솔잎을 찾았어요.';
  await page.getByRole('button', { name: '카드 올리기' }).click();
  await page.getByLabel('캠프 사진 고르기').setInputFiles('public/lens-plants/maple.jpg');
  await expect(page.getByAltText('올릴 식물 사진 미리보기')).toBeVisible();
  await expect(page.getByLabel('식물 또는 발견 이름')).toHaveValue('');
  await page.getByLabel('식물 또는 발견 이름').fill('소나무');
  await page.getByLabel('모둠 선택', { exact: true }).selectOption('1조 소나무');
  await page.getByLabel('오감 미션', { exact: true }).selectOption('forest-scent');
  await page.getByLabel('왜 찍었나요? 관찰 한 줄 소감').fill(sharedNote);
  await page.getByLabel('오늘의 한 단어').fill('#솔향기');
  await page.getByRole('button', { name: '친구들과 나누기' }).click();
  const twins = page.locator('.nl2-padlet-card').filter({ hasText: sharedNote });
  await expect(twins).toHaveCount(2);
  const originals = await Promise.all((await twins.locator('.nl2-padlet-card-media img').all()).map(photoSample));
  expect(meanPixelDifference(originals[0], originals[1])).toBeGreaterThan(5);

  const withheld = page.locator('.nl2-padlet-card').filter({ hasText: '#봄빛나무' });
  const hiddenNote = await withheld.locator('.nl2-padlet-note').innerText();
  await withheld.getByRole('button', { name: '숨기기' }).click();
  await expect(withheld.getByText('숨겨짐')).toBeVisible();
  const publicCount = await page.locator('.nl2-padlet-card:not(.is-hidden)').count();

  // M3: Fullscreen 1-minute presentation slideshow + keyboard arrows + WCAG + album PDF/JSON export
  await page.getByRole('button', { name: '1분 발표', exact: true }).click();
  const presentDialog = page.getByRole('dialog', { name: '1분 발표 모드' });
  await expect(presentDialog).toBeVisible();
  await auditScreen(page, 'camp-presentation-mode');
  await presentDialog.getByRole('button', { name: '1분 시작' }).click();
  await expect(presentDialog.getByRole('button', { name: '일시정지' })).toBeVisible();
  await expect(presentDialog.getByLabel('발표 남은 시간', { exact: true })).not.toHaveText('01:00', {
    timeout: 3_000,
  });
  await presentDialog.getByRole('button', { name: '일시정지' }).click();
  await expect(presentDialog.getByRole('button', { name: '계속' })).toBeVisible();
  await presentDialog.getByRole('button', { name: '다시 1분' }).click();
  await expect(presentDialog.getByLabel('발표 남은 시간', { exact: true })).toHaveText('01:00');
  await expect(presentDialog.getByRole('button', { name: '1분 시작' })).toBeVisible();
  await presentDialog.getByRole('button', { name: '1분 시작' }).click();
  await expect(presentDialog.getByLabel('발표 남은 시간', { exact: true })).toHaveText('00:00', { timeout: 65_000 });
  await expect(presentDialog.getByRole('status').filter({ hasText: '1분 발표 시간이 끝났어요' })).toBeVisible();
  for (let index = 0; index < publicCount; index++) {
    await expect(presentDialog.locator('.nl2-present-counter')).toHaveText(`${index + 1} / ${publicCount}`);
    await expect(presentDialog.locator('.nl2-present-note')).not.toHaveText(hiddenNote);
    if (index + 1 < publicCount) await page.keyboard.press('ArrowRight');
  }
  for (let index = 1; index < publicCount; index++) await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowRight');
  await expect(presentDialog.locator('.nl2-present-counter')).toHaveText(/^2 \/ \d+$/);
  await page.keyboard.press('ArrowLeft');
  await expect(presentDialog.locator('.nl2-present-counter')).toHaveText(/^1 \/ \d+$/);
  await presentDialog.getByRole('button', { name: '발표 닫기' }).click();

  const backupFilePath = path.join(tmpdir(), `nl2-camp-backup-${Date.now()}.json`);
  try {
    await page.getByRole('button', { name: '도감 · 백업', exact: true }).click();
    const albumDialog = page.getByRole('dialog', { name: '캠프 도감 · 사진집' });
    await expect(albumDialog).toBeVisible();
    await auditScreen(page, 'camp-album-modal');
    await measureOverflow(page, 'camp-album-360', 360, 780);
    await measureOverflow(page, 'camp-album-390', 390, 844);

    await expect(albumDialog.locator('.nl2-album-entry')).toHaveCount(publicCount);
    await expect(albumDialog.getByText(hiddenNote, { exact: true })).toHaveCount(0);
    const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
    const pageBoxes = Array.from(pdf.toString('latin1').matchAll(/\/MediaBox\s*\[0 0 ([\d.]+) ([\d.]+)\]/g));
    expect(pageBoxes.length).toBeGreaterThan(1);
    for (const [, width, height] of pageBoxes) {
      expect(Math.abs(Number(width) - 595.28)).toBeLessThan(2);
      expect(Math.abs(Number(height) - 841.89)).toBeLessThan(2);
    }
    if (roundDir) writeFileSync(path.join(roundDir, 'camp-album.pdf'), pdf);
    const downloadPromise = page.waitForEvent('download');
    await albumDialog.getByRole('button', { name: 'JSON 백업 저장' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/^nature-lens-camp-NL-KIDS-01-\d{4}-\d{2}-\d{2}\.json$/);
    await download.saveAs(backupFilePath);
    const exportedJson = JSON.parse(readFileSync(backupFilePath, 'utf8'));
    expect(exportedJson.cards).toHaveLength(publicCount);
    expect(exportedJson.cards.map((c: { note: string }) => c.note)).not.toContain(hiddenNote);
    const exportedTwins = exportedJson.cards.filter((c: { note: string }) => c.note === sharedNote);
    expect(exportedTwins).toHaveLength(2);
    expect(exportedTwins.every((c: { photoUrl: string }) => c.photoUrl.startsWith('data:image/'))).toBe(true);
    await albumDialog.getByRole('button', { name: '도감·앨범 닫기' }).click();

    // M2: 2-step create room wizard -> custom teams + auto QR invite
    await page.getByRole('button', { name: '방 만들기' }).click();
    const wizardDialog = page.getByRole('dialog', { name: '새 캠프 보드 만들기' });
    await expect(wizardDialog).toBeVisible();
    await wizardDialog.getByRole('button', { name: /현장형 탐사 캠프/ }).click();
    await wizardDialog.getByLabel(/반 코드/).fill('FIELD-M2');
    await wizardDialog.getByLabel('캠프 방 이름').fill('안성 오흥리 M2 현장반');
    await wizardDialog.getByRole('button', { name: '다음: 모둠·PIN 설정' }).click();

    await wizardDialog.getByRole('button', { name: '3개 모둠' }).click();
    await wizardDialog.getByLabel(/모둠 이름 직접 정하기/).fill('숲길조, 계곡조, 들풀조');
    await wizardDialog.getByLabel(/선생님 관리 PIN/).fill('5678');
    await wizardDialog.getByRole('button', { name: '방 만들고 QR 열기' }).click();

    await expect(page.getByRole('heading', { name: 'FIELD-M2 QR 초대장' })).toBeVisible({ timeout: 10_000 });
    await page.getByRole('button', { name: 'QR 초대 창 닫기' }).click();

    await expect(page.getByRole('heading', { name: 'FIELD-M2 실시간 공유 보드' })).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole('group', { name: '모둠 필터' }).getByRole('button', { name: '숲길조' })).toBeVisible();
    await expect(page.getByRole('button', { name: '선생님 모드 켜짐' })).toBeVisible();

    // M3: Import exported JSON backup into newly created FIELD-M2 camp room
    await page.getByRole('button', { name: '도감 · 백업', exact: true }).click();
    const restoreDialog = page.getByRole('dialog', { name: '캠프 도감 · 사진집' });
    await expect(restoreDialog).toBeVisible();
    await expect(restoreDialog.locator('.nl2-album-entry')).toHaveCount(0);
    await restoreDialog.getByLabel('캠프 JSON 백업 파일 선택').setInputFiles(backupFilePath);
    await expect(page.getByText(/백업에서 \d+장을 새로 불러왔어요/)).toBeVisible({ timeout: 15_000 });
    await expect(restoreDialog.locator('.nl2-album-entry')).toHaveCount(publicCount);
    await restoreDialog.getByLabel('캠프 JSON 백업 파일 선택').setInputFiles(backupFilePath);
    await expect(page.getByText(`이미 모두 들어 있는 카드예요 (${publicCount}장 건너뜀).`)).toBeVisible();
    await expect(restoreDialog.locator('.nl2-album-entry')).toHaveCount(publicCount);
    const restoredImages = restoreDialog.locator('.nl2-album-entry').filter({ hasText: sharedNote }).locator('img');
    await expect(restoredImages).toHaveCount(2);
    const restoredSamples = await Promise.all((await restoredImages.all()).map(photoSample));
    for (const original of originals) {
      // Metadata scrubbing can recompress JPEGs. Compare decoded thumbnail pixels.
      expect(Math.min(...restoredSamples.map((sample) => meanPixelDifference(original, sample)))).toBeLessThan(4);
    }
    await restoreDialog.getByRole('button', { name: '도감·앨범 닫기' }).click();
    await expect(
      page.locator('.nl2-padlet-card').filter({ hasText: '별 모양처럼 7갈래로 쫙 뻗은 잎을 찾았어요!' }),
    ).toBeVisible({ timeout: 10_000 });

    // M4: Offline pending queue in shaded field areas + online auto-sync
    await page.context().setOffline(true);
    try {
      await expect(page.getByText(/산·갯벌 음영지역\(오프라인\)이에요/)).toBeVisible({ timeout: 5_000 });
      await page.getByRole('button', { name: '카드 올리기' }).click();
      await page.getByLabel('캠프 사진 고르기').setInputFiles('public/lens-plants/maple.jpg');
      await expect(page.getByAltText('올릴 식물 사진 미리보기')).toBeVisible();
      await expect(page.getByLabel('식물 또는 발견 이름')).toHaveValue('');
      await page.getByLabel('식물 또는 발견 이름').fill('단풍나무');
      await page.getByLabel('왜 찍었나요? 관찰 한 줄 소감').fill('안성 뒷산 음영지역에서 오프라인 기록 테스트');
      await page.getByLabel('오늘의 한 단어').fill('#오프라인테스트');
      await page.getByRole('button', { name: '오프라인 임시 보관하기' }).click();

      const pendingTray = page.getByRole('region', { name: '오프라인 전송 대기 목록' });
      await expect(pendingTray).toBeVisible({ timeout: 10_000 });
      await expect(pendingTray.getByText('전송 대기 1장')).toBeVisible();
      await auditScreen(page, 'camp-offline-queue');
      await measureOverflow(page, 'camp-offline-360', 360, 780);
    } finally {
      await page.context().setOffline(false);
    }

    await expect(page.getByRole('region', { name: '오프라인 전송 대기 목록' })).toHaveCount(0, { timeout: 15_000 });
    await expect(
      page.locator('.nl2-padlet-card').filter({ hasText: '안성 뒷산 음영지역에서 오프라인 기록 테스트' }),
    ).toBeVisible({ timeout: 15_000 });

    expect(await page.locator('.nl2-camp input[type="checkbox"]').count()).toBe(0);

    // M6: Skip link, keyboard Escape modal focus return, and 44px+ touch targets on 360px / 390px
    await expect(page.locator('.nl2-skip-link')).toHaveAttribute('href', '#main');

    await page.setViewportSize({ width: 360, height: 780 });
    await page.waitForTimeout(100);
    const touchTargetHeights = await page.evaluate(() => {
      const nodes = Array.from(
        document.querySelectorAll<HTMLElement>(
          '.nl2-camp-join-tools button, .nl2-layout-switch button, .nl2-reaction-btn, .nl2-mod-btn, .nl2-comment-toggle',
        ),
      ).filter((el) => el.getClientRects().length > 0);
      return nodes.map((el) => ({
        text: (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 32),
        height: Math.round(el.getBoundingClientRect().height * 10) / 10,
      }));
    });
    expect(touchTargetHeights.length).toBeGreaterThan(5);
    for (const item of touchTargetHeights) {
      expect(item.height, `Touch target < 44px: ${item.text}`).toBeGreaterThanOrEqual(43.5);
    }

    await measureOverflow(page, 'camp-360', 360, 780);
    await measureOverflow(page, 'camp-m2-1280', 1280, 820);
    await measureOverflow(page, 'camp-390', 390, 844);

    const albumTrigger = page.getByRole('button', { name: '도감 · 백업', exact: true });
    await albumTrigger.click();
    await expect(page.getByRole('dialog', { name: '캠프 도감 · 사진집' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: '캠프 도감 · 사진집' })).toHaveCount(0);
    await expect(albumTrigger).toBeFocused();

    // M6: Camp-to-Studio export JSON + 1-tap restore into `/` Studio & Book compilation
    const studioBackupPath = path.join(tmpdir(), `nl2-studio-camp-${Date.now()}.json`);
    try {
      await albumTrigger.click();
      const studioBridgeDialog = page.getByRole('dialog', { name: '캠프 도감 · 사진집' });
      await expect(studioBridgeDialog).toBeVisible();

      const studioDlPromise = page.waitForEvent('download');
      await studioBridgeDialog.getByRole('button', { name: '출판 작업실 JSON 저장' }).click();
      const studioDl = await studioDlPromise;
      expect(studioDl.suggestedFilename()).toMatch(/^nature-lens-studio-camp-FIELD-M2-\d{4}-\d{2}-\d{2}\.json$/);
      await studioDl.saveAs(studioBackupPath);
      const studioJson = JSON.parse(readFileSync(studioBackupPath, 'utf8'));
      expect(studioJson.version).toBe(1);
      expect(studioJson.collections).toHaveLength(1);
      expect(studioJson.observations.length).toBeGreaterThanOrEqual(4);
      expect(
        studioJson.observations.every(
          (obs: { status: string; consent: boolean; noPeople: boolean; photo: string }) =>
            obs.status === 'draft' &&
            obs.consent === false &&
            obs.noPeople === false &&
            obs.photo.startsWith('data:image/'),
        ),
      ).toBe(true);

      await studioBridgeDialog.getByRole('button', { name: '출판 작업실로 보내기' }).click();
      await expect(
        studioBridgeDialog.getByText(/출판 작업실\(\/\)에 \d+건을 초안 컬렉션/),
      ).toBeVisible({ timeout: 15_000 });

      await studioBridgeDialog.getByRole('link', { name: '출판 작업실 열기' }).click();
      await expect(page.getByRole('heading', { name: /가까이 볼수록/ })).toBeVisible({ timeout: 15_000 });
      await expect(page.locator('.observation-card').first()).toBeVisible({ timeout: 10_000 });

      // Verify FIELD-M2 collection arrived as draft, review one card, and compile into Studio Book
      await page.getByLabel('컬렉션 필터').selectOption('camp-field-m2');
      await page.locator('.observation-card .card-open').first().click();
      await page.getByRole('button', { name: '사진과 기록의 출판 권한·동의를 확인했습니다.' }).click();
      await page.getByRole('button', { name: '사진에 인물과 개인정보가 없습니다.' }).click();
      await page.getByRole('button', { name: '검수 완료로 저장' }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);

      await page.getByRole('button', { name: '기록집 만들기' }).click();
      await expect(page.locator('.book-page')).toHaveCount(1, { timeout: 10_000 });
    } finally {
      rmSync(studioBackupPath, { force: true });
    }
  } finally {
    rmSync(backupFilePath, { force: true });
  }
  expect(pageErrors).toEqual([]);
});
