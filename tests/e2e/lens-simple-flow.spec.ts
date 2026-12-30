import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { noLocalGateway } from './offline-guard';

test.beforeEach(({ page }) => noLocalGateway(page));

test('shows a single top warning badge only for toxic plants and keeps mobile layout clean', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/lens/');

  // Toxic plant (Monstera deliciosa) displays one top icon warning above the hero title.
  await page.getByRole('button', { name: /몬스테라/ }).click();
  const heading = page.getByRole('heading', { level: 1, name: '몬스테라' });
  await expect(heading).toBeVisible();
  const warning = page.getByTestId('toxic-plant-warning');
  await expect(warning).toBeVisible();
  await expect(warning).toHaveText('만지거나 먹으면 위험');
  await expect(warning.locator('svg')).toHaveCount(1);
  const [warnBox, headingBox] = await Promise.all([warning.boundingBox(), heading.boundingBox()]);
  expect(warnBox && headingBox && warnBox.y < headingBox.y).toBe(true);
  await expect(page.getByText(/접촉·섭취 주의:/)).toBeVisible();

  // Verify no horizontal overflow at 320px/360px and no WCAG 2.0 AA violations.
  for (const width of [320, 360]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  const audit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(audit.violations.flatMap((v) => v.nodes.map((n) => [v.id, n.target, n.failureSummary]))).toEqual([]);

  // Non-toxic plant (Acer palmatum) shows no toxic warning.
  await page.getByRole('button', { name: '돌아가기' }).click();
  await page.getByRole('button', { name: /단풍나무/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: '단풍나무' })).toBeVisible();
  await expect(page.getByTestId('toxic-plant-warning')).toHaveCount(0);
  await expect(page.getByText('만지거나 먹으면 위험')).toHaveCount(0);
});

test('sample capture and curated guides match exact toxic species only', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/lens/');

  // Camera quick sample for toxic Monstera shows the top warning.
  await page.getByRole('button', { name: '사진 찍고 바로 알아보기' }).click();
  await page.getByRole('button', { name: '몬스테라 샘플' }).click();
  await expect(page.getByRole('heading', { level: 1, name: '몬스테라' })).toBeVisible();
  await expect(page.getByTestId('toxic-plant-warning')).toHaveText('만지거나 먹으면 위험');

  // Camera quick sample for non-toxic Dandelion hides the warning.
  await page.getByRole('button', { name: '돌아가기' }).click();
  await page.getByRole('button', { name: '사진 찍고 바로 알아보기' }).click();
  await page.getByRole('button', { name: '민들레 샘플' }).click();
  await expect(page.getByRole('heading', { level: 1, name: '민들레' })).toBeVisible();
  await expect(page.getByTestId('toxic-plant-warning')).toHaveCount(0);

  // Curated guides: toxic Epipremnum aureum warns; non-toxic Rhododendron mucronulatum does not.
  await page.goto('/lens/?tab=guides');
  await page.getByRole('button', { name: /스킨답서스/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: '스킨답서스' })).toBeVisible();
  await expect(page.getByTestId('toxic-plant-warning')).toHaveText('만지거나 먹으면 위험');

  await page.getByRole('button', { name: '돌아가기' }).click();
  await page.getByRole('button', { name: /진달래/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: '진달래' })).toBeVisible();
  await expect(page.getByTestId('toxic-plant-warning')).toHaveCount(0);
});
