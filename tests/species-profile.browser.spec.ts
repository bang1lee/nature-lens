import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test.use({ viewport: { width: 390, height: 844 } });

function guestSession() {
  const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const expires = Math.floor(Date.now() / 1000) + 3600;
  const jwt = `${Buffer.from('{"alg":"none"}').toString('base64url')}.${Buffer.from(JSON.stringify({ sub: id, exp: expires })).toString('base64url')}.test`;
  return { access_token: jwt, refresh_token: 'refresh', expires_in: 3600, expires_at: expires, token_type: 'bearer', user: { id, is_anonymous: true, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() } };
}

test('field result displays the sourced profile for the exact candidate', async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('https://mock.supabase.co/**', (route) =>
    route.fulfill({ json: new URL(route.request().url()).pathname === '/auth/v1/signup' ? guestSession() : [] }),
  );
  await page.route('**/capabilities', (route) => route.fulfill({ json: { groups: ['plant'], policyUrl: 'https://example.org/privacy' } }));
  await page.route('**/identify', (route) => route.fulfill({ json: { state: 'candidates', provider: 'plantnet', modelVersion: 'mock', candidates: [{ scientificName: 'Pinus densiflora', commonName: '소나무', score: 0.95 }], needsHumanReview: true } }));

  await page.goto('/mobile/');
  await page.getByRole('button', { name: '촬영', exact: true }).click();
  await page.getByLabel('앨범 사진 선택').setInputFiles('public/icon-192.png');
  await page.getByRole('button', { name: '인물과 개인정보가 없는 사진이며, 사진을 식별 서비스에 보내 분석하는 데 동의합니다', exact: true }).click();
  await page.getByRole('button', { name: '가입 없이 바로 확인하기' }).click();

  await page.getByLabel('소나무의 특징과 출처 보기').click();
  const profile = page.getByLabel('후보 종 이야기');
  await expect(profile.getByText('바늘잎 두 개가 한 묶음')).toBeVisible();
  await expect(profile.getByText('종의 자연 분포를 넓게 나타낸 것으로, 이 관찰의 위치가 아니에요.')).toBeVisible();
  await profile.getByText('기본 정보 출처').focus();
  await page.keyboard.press('Enter');
  await expect(profile.getByRole('link', { name: /Pinus densiflora의 자생 범위/ })).toBeVisible();
  await profile.screenshot({ path: testInfo.outputPath('field-profile.png') });
  expect((await new AxeBuilder({ page }).include('.nl-species-profile').analyze()).violations).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

test('public detail navigation shows supported and missing profiles without observation locations', async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('https://mock.supabase.co/**', (route) => {
    const url = new URL(route.request().url());
    const selected = url.searchParams.get('scientific_name')?.replace(/^eq\./, '') ?? '';
    const names = selected ? [selected] : ['Acer palmatum', 'Pinus thunbergii'];
    return route.fulfill({ json: names.map((scientific_name) => ({ scientific_name, observations: 2 })) });
  });

  await page.goto('/species/?name=Acer%20palmatum');
  await page.getByRole('navigation', { name: '종 상세 목차' }).getByRole('link', { name: '특징과 기르는 환경' }).click();
  await expect(page).toHaveURL(/#species-profile$/);
  const profile = page.locator('#species-profile');
  await expect(profile.getByText('붉은색~자주색')).toBeVisible();
  await expect(profile.getByText('종의 자연 분포를 넓게 나타낸 것으로, 이 관찰의 위치가 아니에요.')).toBeVisible();
  await expect(page.getByText('개인의 사진·메모와 위치는 이 페이지에 표시하지 않아요.', { exact: false })).toBeVisible();
  await profile.getByText('기본 정보 출처').focus();
  await page.keyboard.press('Enter');
  await expect(profile.getByRole('link', { name: /Acer palmatum의 자생 범위/ })).toBeVisible();
  await profile.screenshot({ path: testInfo.outputPath('public-profile.png') });
  expect((await new AxeBuilder({ page }).include('#species-profile').analyze()).violations).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await page.goto('/species/?name=Pinus%20thunbergii');
  await expect(page.locator('#species-profile')).toContainText('아직 출처를 확인한 특징·자생 범위·기르기 정보가 없어요');
  await expect(page.locator('#species-profile')).not.toContainText('바늘잎 두 개가 한 묶음');
  expect(errors).toEqual([]);
});
