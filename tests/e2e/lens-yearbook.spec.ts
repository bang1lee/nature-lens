import {expect,test} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {noLocalGateway} from './offline-guard';

test.beforeEach(({page}) => noLocalGateway(page));

// Y2: 한 해 도감 opens inside Lens. Without a yearbook server on this address
// it keeps to personal records and never calls the group API (only a health probe).
test('Lens opens the yearbook, asks no group server, and returns', async ({page}) => {
  const groupCalls:string[] = [];
  // Only the same-address health probe may go out; no group API call.
  page.on('request', r => { const p = new URL(r.url()).pathname; if (p.startsWith('/api/book') && !/^\/api\/book\/health\/?$/.test(p)) groupCalls.push(r.url()); });
  await page.setViewportSize({width: 390, height: 844});
  await page.goto('/lens/');
  await page.getByRole('heading', {name: '한 해 도감'}).scrollIntoViewIfNeeded();
  await page.locator('.nl2-yearbook-entry').getByRole('button', {name: '열기'}).click();
  await expect(page.getByText('이 주소에서는 내 관찰과 개인 도감만 쓸 수 있어요.', {exact: false})).toBeVisible();
  await expect(page.getByRole('button', {name: '렌즈로'})).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const audit = await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa']).analyze();
  expect(audit.violations.flatMap(v => v.nodes.map(n => [v.id, n.target, n.failureSummary]))).toEqual([]);
  await page.getByRole('button', {name: '렌즈로'}).click();
  await expect(page.getByRole('heading', {name: /찍기만 하면/})).toBeVisible();
  expect(groupCalls).toEqual([]);
});

test('the yearbook tab can be opened by address', async ({page}) => {
  await page.goto('/lens/?tab=yearbook');
  await expect(page.getByRole('button', {name: '렌즈로'})).toBeVisible();
});
