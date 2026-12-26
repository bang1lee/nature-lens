import {expect,test} from '@playwright/test';
import {noLocalGateway} from './offline-guard';

test.beforeEach(({page}) => noLocalGateway(page));

// Y4: re-photograph the same subject with the last photo over the live camera.
test.use({
  launchOptions: {args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream']},
  permissions: ['camera'],
});

test('the second observation of a subject can line up with the last photo', async ({page, browserName}) => {
  test.skip(browserName !== 'chromium', 'fake camera flags are Chromium only');
  await page.setViewportSize({width: 390, height: 844});
  await page.goto('/lens/?tab=yearbook');
  await page.getByRole('button', {name: '첫 관찰 남기기', exact: true}).click();
  await page.getByLabel('관찰 사진 파일').setInputFiles('public/icon-192.png');
  await expect(page.getByAltText('저장할 사진 미리보기')).toBeVisible();
  await page.getByLabel('대상 이름').fill('시험용 벚나무');
  await page.getByLabel('관찰 날짜').fill('2026-12-20');
  await page.getByLabel('한 줄 관찰').fill('겨울눈이 단단해요');
  await page.getByRole('button', {name: '내 기기에 저장', exact: true}).click();
  await expect(page.getByRole('heading', {name: '내 기기에 저장했어요'})).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', {name: '관찰 남기기', exact: true}).click();
  const align = page.getByRole('button', {name: '지난 사진에 맞춰 찍기'});
  await expect(align).toBeVisible();
  await align.click();
  await expect(page.getByRole('region', {name: '지난 사진에 맞춰 찍기'})).toBeVisible();
  const shoot = page.getByRole('button', {name: '이 구도로 찍기'});
  await expect(shoot).toBeEnabled({timeout: 10_000});
  await shoot.click();
  // On failure the last value shows any alert text, which names the cause.
  await expect.poll(async () => ({
    preview: await page.getByAltText('저장할 사진 미리보기').count(),
    alerts: await page.getByRole('alert').allInnerTexts(),
  }), {timeout: 15_000}).toMatchObject({preview: 1});
  await expect(page.getByRole('region', {name: '지난 사진에 맞춰 찍기'})).toHaveCount(0);
});
