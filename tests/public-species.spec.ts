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
  await page.getByRole('link', { name: '현장 도감과 공개 종 보기' }).click();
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

test('a transient public query failure can be retried without confusing the field guide with observations', async ({ page }) => {
  let requests = 0;
  let failing = true;
  await page.route('https://mock.supabase.co/rest/v1/public_species_summary?**', async (route) => {
    requests += 1;
    expect(new URL(route.request().url()).searchParams.get('select')).toBe('scientific_name,observations');
    await route.fulfill(failing
      ? { status: 503, headers: { 'Retry-After': '0' }, json: { message: 'temporarily unavailable' } }
      : { json: [{ scientific_name: 'Acer palmatum', observations: 2 }] });
  });
  await page.goto('/species/');
  await expect(page.getByText('공개 관찰 목록을 불러오지 못했어요.', { exact: false })).toBeVisible({ timeout: 15000 });
  await expect(page.getByRole('region', { name: '연결 없이도 살펴볼 수 있어요' })).toContainText('단풍나무');
  const requestsBeforeRetry = requests;
  failing = false;
  await page.getByRole('button', { name: '다시 불러오기' }).click();
  await expect(page.getByRole('link', { name: 'Acer palmatum' })).toBeVisible();
  expect(requests).toBe(requestsBeforeRetry + 1);
});

test('an empty successful public query is distinct from an unconfigured service', async ({ page }) => {
  await page.route('https://mock.supabase.co/rest/v1/public_species_summary?**', (route) => route.fulfill({ json: [] }));
  await page.goto('/species/');
  await expect(page.getByText('아직 공개된 전문가 확인 기록이 없어요.')).toBeVisible();
  await expect(page.getByText('공개 관찰을 연결할 서버 설정이 준비되지 않았어요.')).toHaveCount(0);
});
