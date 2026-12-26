import {expect,test} from '@playwright/test';
import board from '../fixtures/camp-board-nl-kids-01.json' with {type: 'json'};
import {noLocalGateway} from './offline-guard';

// On 127.0.0.1 the Lens points at a local camp server (:8787) that this suite does not start.
// Serve the NL-KIDS-01 demo board (generated from PRESET_CAMP_BOARDS) instead.
test.beforeEach(async ({page}) => {
  await noLocalGateway(page);
  await page.route('http://127.0.0.1:8787/lens/camp/boards/**', (route) => route.fulfill({json: board}));
});

// 큰 화면 채널: the 뉴리프 자연캠프 board on a TV or projector.
test('the camp board opens on a big screen and closes with Escape', async ({page}) => {
  await page.setViewportSize({width: 1280, height: 800});
  await page.goto('/lens/');
  await page.getByRole('button', {name: '뉴리프 자연캠프'}).click();
  await expect(page.getByRole('heading', {name: '뉴리프 자연캠프 학급 보드'})).toBeVisible();
  await page.getByRole('button', {name: 'NL-KIDS-01'}).click();
  await expect(page.getByRole('heading', {name: 'NL-KIDS-01 실시간 공유 보드'})).toBeVisible({timeout: 15_000});
  await page.getByRole('button', {name: '큰 화면으로 띄우기'}).click();
  const screen = page.getByRole('dialog', {name: /큰 화면/});
  await expect(screen).toBeVisible();
  await expect(screen.getByRole('button', {name: '자동 넘김 멈추기'})).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(screen).toHaveCount(0);
});

test('a big screen can be opened by address', async ({page}) => {
  await page.goto('/lens/?tab=camp&camp=NL-KIDS-01&screen=1');
  await expect(page.getByRole('dialog', {name: /큰 화면/})).toBeVisible({timeout: 15_000});
});
