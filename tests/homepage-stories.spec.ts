import { expect, test } from '@playwright/test';

const url = 'https://mock.supabase.co/rest/v1/homepage_stories?**';
const pixel = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const base = {
  scientific_name: 'Acer palmatum', korean_name: '단풍나무', title: null, body: null, photo: null, sources: [],
  observed_on: null, published_at: '2026-12-26T00:00:00Z', visibility: 'public', hidden: false,
};
const rows = [
  { ...base, id: '11111111-1111-4111-8111-111111111111', kind: 'observation', photo: pixel, author_name: '숲친구', observed_on: '2026-11-02' },
  { ...base, id: '22222222-2222-4222-8222-222222222222', kind: 'post', title: '단풍은 왜 붉을까', body: '잎을 살펴보세요.', author_name: '뉴리프 연구팀', sources: [{ title: '식물 정보', url: 'https://example.org/acer' }] },
  { ...base, id: '33333333-3333-4333-8333-333333333333', kind: 'observation', photo: pixel, author_name: '내린기록', observed_on: '2026-11-03', hidden: true },
];

test('the homepage feed shows who confirmed or wrote each story and leaves hidden items out', async ({ page }) => {
  await page.route(url, async (route) => {
    const query = new URL(route.request().url()).searchParams;
    expect(query.get('select')).not.toMatch(/notes|owner|expert|region/);
    await route.fulfill({ json: rows });
  });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/embed/stories/');
  await expect(page.getByRole('article')).toHaveCount(2);
  await expect(page.getByRole('article').first()).toContainText('전문가 확인');
  await expect(page.getByRole('article').nth(1)).toContainText('연구팀 글');
  await expect(page.getByRole('link', { name: '식물 정보' })).toHaveAttribute('href', 'https://example.org/acer');
  await expect(page.getByText('내린기록')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('an empty feed and a failed feed are told apart, and a failure can be retried', async ({ page }) => {
  let failing = true;
  await page.route(url, (route) => route.fulfill(failing
    ? { status: 503, headers: { 'Retry-After': '0' }, json: { message: 'temporarily unavailable' } }
    : { json: [] }));
  await page.goto('/embed/stories/');
  await expect(page.getByText('이야기를 불러오지 못했어요.')).toBeVisible({ timeout: 15000 });
  failing = false;
  await page.getByRole('button', { name: '다시 불러오기' }).click();
  await expect(page.getByText('첫 이야기를 준비하고 있어요.')).toBeVisible();
});
