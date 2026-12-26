import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { openRecordDetails } from './capture-helpers';
import {noLocalGateway} from './offline-guard';

test.beforeEach(({page}) => noLocalGateway(page));

const example = '함께 만드는 한 해 도감 · 예시 보기';

test('yearbook from the vault keeps all four sample weeks independent of private records', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/lens/?tab=vault');
  await page.getByRole('link', {name: example}).click();
  await expect(page).toHaveURL(/\/yearbook\/$/);
  await expect(page.getByRole('article')).toContainText('세 송이');
  await expect(page.getByRole('button', {name: /12일 주/})).toHaveAttribute('aria-pressed','true');
  const gap = page.getByRole('button', {name: /19일 주/});
  expect(await gap.evaluate(button => getComputedStyle(button).transitionDuration)).toBe('0s');
  // The week buttons are server-rendered, so a key press can land before React
  // attaches its handler (seen twice in CI on 12-26). Retry the press until the
  // button reports it is selected; the keyboard path itself is still what we test.
  await expect(async () => {
    await gap.press('Enter');
    await expect(gap).toHaveAttribute('aria-pressed', 'true', {timeout: 1000});
  }).toPass({timeout: 15000});
  await expect(page.getByRole('article')).toContainText('관찰 기록이 없어요');
  await page.getByRole('button', {name: /26일 주/}).click();
  await expect(page.getByRole('article')).toContainText('5월 3일에 올린 사진');
  await page.getByRole('button', {name: /5일 주/}).click();
  await expect(page.getByRole('article')).toContainText('두 갈래');
  for (const width of [320, 360, 390, 940]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  const audit = await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa']).analyze();
  expect(audit.violations.flatMap(v => v.nodes.map(n => [v.id,n.target,n.failureSummary]))).toEqual([]);
  await page.getByRole('link', {name: /식물 기록함/}).click();
  await expect(page.getByRole('link', {name: example})).toBeVisible();
});

test('mobile journal opens the real image only inside the private calendar', async ({page}) => {
  await page.setViewportSize({width: 360, height: 800});
  await page.goto('/mobile/');
  await page.getByRole('button', {name: '촬영', exact: true}).click();
  await page.getByLabel('앨범 사진 선택').setInputFiles('public/icon-192.png');
  await openRecordDetails(page);
  await page.getByLabel('관찰 날짜').fill('2026-04-15');
  await openRecordDetails(page);
  await page.getByLabel('이름 선택').fill('나만 보는 시범 나무');
  await page.getByRole('button', {name:'내 기록에 저장',exact:true}).click();
  await page.getByRole('button', {name:'홈으로',exact:true}).click();
  await page.getByRole('button', {name:'저널',exact:true}).click();
  await page.getByLabel('도감 월').fill('2026-07');
  await page.getByText('2026년 내 관찰 달력').click();
  await expect(page.getByText('2026년 중 1주 관찰 · 사진 1장')).toBeVisible();
  await expect(page.getByText('2026-04-13 시작 주')).toBeVisible();
  await expect(page.getByRole('img', {name:'나만 보는 시범 나무'})).toBeVisible();
  const audit = await new AxeBuilder({page}).include('.private-year').withTags(['wcag2a','wcag2aa']).analyze();
  expect(audit.violations.flatMap(v => v.nodes.map(n => [v.id,n.target,n.failureSummary]))).toEqual([]);
  await page.getByRole('button', {name:'5월 없음', exact:true}).click();
  await expect(page.getByText('이달에 남긴 사진이 없어요.')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('link',{name:example}).click();
  await expect(page.getByRole('main')).not.toContainText('나만 보는 시범 나무');
  await expect(page.locator('img[src^="data:"]')).toHaveCount(0);
});
