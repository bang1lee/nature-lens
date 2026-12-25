import { expect, test, type Page } from '@playwright/test';
import { openRecordDetails } from './capture-helpers';

type SensorFixture = { mode: 'reading' | 'denied' | 'pending'; starts: number; stops: number };

async function openNewObservation(page: Page) {
  await page.goto('/embed/');
  await page.getByRole('button', { name: /^사진으로 관찰하기/ }).click();
  await page.getByLabel('앨범 사진 선택').setInputFiles('public/icon-192.png');
  await openRecordDetails(page);
  await page.getByLabel('이름 선택').fill('조도 검사');
  await page.getByRole('button', { name: '내 기록에 저장', exact: true }).click();
  await page.getByRole('button', { name: '내 기록 보기' }).click();
}

test('a one-time sensor value is separate from photo estimation and stops on exit', async ({ page }) => {
  await page.addInitScript(() => {
    const fixture: SensorFixture = { mode: 'reading', starts: 0, stops: 0 };
    Object.assign(window, { __ambientLightFixture: fixture });
    class TestSensor extends EventTarget {
      illuminance: number | null = null;
      start() {
        fixture.starts++;
        if (fixture.mode === 'reading') {
          queueMicrotask(() => {
            this.illuminance = 0;
            this.dispatchEvent(new Event('reading'));
          });
        } else if (fixture.mode === 'denied') {
          queueMicrotask(() => {
            const event = Object.assign(new Event('error'), {
              error: new DOMException('denied', 'NotAllowedError'),
            });
            this.dispatchEvent(event);
          });
        }
      }
      stop() { fixture.stops++; }
    }
    Object.defineProperty(window, 'AmbientLightSensor', { configurable: true, value: TestSensor });
  });

  await openNewObservation(page);
  const measure = page.getByRole('button', { name: '주변 조도 한 번 읽기' });
  await expect(measure).toBeEnabled();
  await measure.click();
  await expect(page.getByRole('status').filter({ hasText: '현재 주변 조도: 0 lx' })).toBeVisible();
  await expect(page.getByLabel('사진 밝기 추정')).toHaveValue('');
  await expect.poll(() => page.evaluate(() => (window as unknown as { __ambientLightFixture: SensorFixture }).__ambientLightFixture.stops)).toBe(1);

  await page.evaluate(() => { (window as unknown as { __ambientLightFixture: SensorFixture }).__ambientLightFixture.mode = 'denied'; });
  await measure.click();
  await expect(page.getByRole('status').filter({ hasText: '센서 사용이 허용되지 않았어요' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __ambientLightFixture: SensorFixture }).__ambientLightFixture.stops)).toBe(2);

  await page.evaluate(() => { (window as unknown as { __ambientLightFixture: SensorFixture }).__ambientLightFixture.mode = 'pending'; });
  await measure.click();
  await expect(page.getByRole('status').filter({ hasText: '주변 조도를 읽고 있어요' })).toBeVisible();
  await page.getByRole('button', { name: '목록으로' }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __ambientLightFixture: SensorFixture }).__ambientLightFixture.stops)).toBe(3);
  await page.getByRole('button', { name: '조도 검사 기록 열기' }).click();
  await expect(page.getByText('버튼을 누르면 기기 센서로 현재 주변 조도를 한 번 읽어요.')).toBeVisible();
  await expect(page.getByText('현재 주변 조도: 0 lx', { exact: false })).toHaveCount(0);
  await expect(page.getByLabel('사진 밝기 추정')).toHaveValue('');
});

test('unsupported browsers explain the fallback and can still estimate photo brightness', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'AmbientLightSensor', { configurable: true, value: undefined });
  });
  await openNewObservation(page);
  await expect(page.getByRole('status').filter({ hasText: '주변 조도 센서를 사용할 수 없어요' })).toBeVisible();
  await expect(page.getByRole('button', { name: '주변 조도 한 번 읽기' })).toBeDisabled();
  await page.getByRole('button', { name: '사진으로 추정하기' }).click();
  await expect(page.getByLabel('사진 밝기 추정')).not.toHaveValue('');
});
