import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test.use({ viewport: { width: 390, height: 844 } });

test('the unconfigured visitor can read the three local profiles and keep reading offline', async ({ page, context }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/mobile/');
  await page.getByRole('link', { name: '현장 도감과 공개 종 보기' }).click();
  await expect(page).toHaveURL(/\/species\/$/);

  const guide = page.getByRole('region', { name: '연결 없이도 살펴볼 수 있어요' });
  await expect(guide).toContainText('전문가 검수 전');
  await expect(page.getByText('공개 관찰을 연결할 서버 설정이 준비되지 않았어요.')).toBeVisible();
  await expect(page.getByText('아직 공개된 전문가 확인 기록이 없어요.')).toHaveCount(0);
  const profiles = [
    ['단풍나무', '붉은색~자주색'],
    ['소나무', '바늘잎 두 개가 한 묶음'],
    ['무궁화', '흰색·분홍색·보라색 등'],
  ];
  for (const [name, fact] of profiles) {
    const entry = guide.locator('.field-guide-entry').filter({ hasText: name });
    await entry.locator('summary').first().click();
    await expect(entry.getByText(fact)).toBeVisible();
    await entry.getByText('기본 정보 출처').click();
    await expect(entry.getByRole('link', { name: /자생 범위/ })).toHaveAttribute('href', /^https:\/\//);
  }
  expect((await new AxeBuilder({ page }).include('#main').analyze()).violations).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await context.setOffline(true);
  const pine = guide.locator('.field-guide-entry').filter({ hasText: '소나무' });
  await pine.locator('summary').first().click();
  await pine.locator('summary').first().click();
  await expect(pine.getByText('바늘잎 두 개가 한 묶음')).toBeVisible();
  expect(errors).toEqual([]);
  await context.setOffline(false);
  await page.goto('/species/?name=Acer%20palmatum');
  await expect(page.getByText('공개 관찰을 연결할 서버 설정이 준비되지 않았어요.')).toBeVisible();
  await page.getByRole('link', { name: '현장 도감과 종 목록 보기' }).click();
  await expect(page.getByRole('region', { name: '연결 없이도 살펴볼 수 있어요' })).toBeVisible();
});
