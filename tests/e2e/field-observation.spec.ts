import { expect, test } from '@playwright/test';
import { openRecordDetails } from './capture-helpers';

test('a visitor keeps separate angle photos, notes, corrected light and a seasonal wish after reopening', async ({
  page,
}) => {
  await page.goto('/embed/');
  await page.getByRole('button', { name: /^사진으로 관찰하기/ }).click();
  await page.getByLabel('앨범 사진 선택').setInputFiles('public/icon-192.png');
  await openRecordDetails(page);
  await page.getByLabel('이름 선택').fill('현장 검사');
  await page.getByRole('button', { name: '내 기록에 저장', exact: true }).click();
  await page.getByRole('button', { name: '내 기록 보기' }).click();

  await page.getByLabel('눈에 보이는 변화').fill('잎 뒷면에 작은 반점');
  await page
    .getByLabel('다른 각도 사진', { exact: true })
    .setInputFiles(['public/icon-192.png', 'public/icon-512.png']);
  await expect(page.getByRole('img', { name: '다른 각도 관찰 사진 2' })).toBeVisible();
  await page.getByRole('button', { name: '사진으로 추정하기' }).click();
  const light = page.getByLabel('사진 밝기 추정');
  await expect(light).not.toHaveValue('');
  await light.selectOption('partial');
  await page.getByRole('button', { name: '관찰 내용 저장' }).click();

  await page.reload();
  await page.getByRole('button', { name: '내 기록', exact: true }).click();
  await page.getByLabel('찾고 싶은 식물', { exact: true }).fill('진달래');
  await page.getByRole('button', { name: '미션 추가', exact: true }).click();
  await page.getByRole('button', { name: '관찰 기록 연결' }).click();
  await page.getByLabel('이 미션을 완료한 관찰').selectOption({ index: 1 });
  await expect(page.getByRole('button', { name: / · 진달래$/, pressed: true })).toHaveCount(1);
  await page.getByRole('button', { name: '연결한 기록 보기' }).click();
  await expect(page.getByLabel('눈에 보이는 변화')).toHaveValue('잎 뒷면에 작은 반점');
  await expect(light).toHaveValue('partial');
  await expect(page.getByRole('img', { name: /다른 각도 관찰 사진/ })).toHaveCount(2);
  await page.getByRole('button', { name: '사진 1 빼기' }).click();
  await page.getByRole('button', { name: '관찰 내용 저장' }).click();
  await page.reload();
  await page.getByRole('button', { name: '내 기록', exact: true }).click();
  await expect(page.getByRole('button', { name: / · 진달래$/, pressed: true })).toHaveCount(1);
  await page.getByRole('button', { name: '연결한 기록 보기' }).click();
  await expect(page.getByRole('img', { name: /다른 각도 관찰 사진/ })).toHaveCount(1);
});

test('the season calendar filters source-backed events by month and adds a mission only once', async ({ page }) => {
  await page.goto('/board/');
  // The server renders navigation before React attaches its click handlers.
  await expect(page.locator('.m-records')).toHaveAttribute('aria-busy', 'false');
  const journal = page.getByRole('button', { name: '저널', exact: true });
  await journal.click();
  await expect(journal).toHaveAttribute('aria-current', 'page');
  await page.getByRole('combobox', { name: '계절', exact: true }).selectOption('가을');
  const month = page.getByRole('combobox', { name: '관찰 시기', exact: true });
  await month.selectOption('11');
  const mission = page.getByRole('button', { name: '노간주나무 미션에 추가' });
  await mission.click();
  await expect(page.getByRole('button', { name: '노간주나무 추가됨' })).toBeDisabled();
  await expect(page.getByRole('button', { name: '가을 · 노간주나무', exact: true, pressed: false })).toHaveCount(1);
  await month.selectOption('9');
  await expect(page.getByRole('button', { name: '노간주나무 추가됨' })).toHaveCount(0);
  await page.getByRole('combobox', { name: '계절', exact: true }).selectOption('겨울');
  await month.selectOption('1');
  await expect(page.getByText('이 시기에 등록된 관찰 자료가 아직 없어요.', { exact: false })).toBeVisible();
});
