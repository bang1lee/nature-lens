import { expect, test } from '@playwright/test';

test('a visitor opens a reviewed species from the observation room and sees its withdrawal on reload', async ({ page }) => {
  let published = true;
  await page.route('https://mock.supabase.co/rest/v1/public_species_summary?**', async (route) => {
    const query = new URL(route.request().url()).searchParams;
    expect(query.get('select')).toBe('scientific_name,observations');
    if (query.has('scientific_name')) expect(query.get('scientific_name')).toBe('eq.Acer palmatum');
    await route.fulfill({ json: published ? [{ scientific_name: 'Acer palmatum', observations: 2 }] : [] });
  });
  await page.goto('/mobile/');
  await page.getByRole('link', { name: '공개 종 목록 보기' }).click();
  await page.getByRole('link', { name: 'Acer palmatum' }).click();
  await expect(page.getByRole('heading', { name: /Acer palmatum/ })).toBeVisible();
  await page.getByRole('navigation', { name: '종 상세 목차' }).getByRole('link', { name: '특징과 기르는 환경' }).click();
  await expect(page).toHaveURL(/#species-profile$/);
  const profile = page.locator('#species-profile');
  await expect(profile.getByText('자생 범위', { exact: true })).toBeVisible();
  await profile.getByText('기본 정보 출처', { exact: true }).click();
  await expect(profile.getByRole('link').first()).toHaveAttribute('href', /^https:\/\//);
  published = false;
  await page.reload();
  await expect(page.getByText('공개된 확인 기록이 없거나 철회된 종이에요.', { exact: false })).toBeVisible();
  await expect(profile).toHaveCount(0);
});
