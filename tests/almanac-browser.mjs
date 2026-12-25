// npm run build:yearbook first. Synthetic records only, in disposable profiles.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium, webkit, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import sharp from 'sharp';
import { localBook } from './almanac-local.mjs';

const mode = process.env.NL_BOOK_WEBKIT === '1' ? 'webkit' : 'chromium';
const browser = await (mode === 'webkit' ? webkit : chromium).launch({ headless: true });
const local = await localBook({ assets: true });
const base = local.base;
const group = '계절 검수 ' + crypto.randomUUID().slice(0, 6);
const image = await sharp({ create: { width: 480, height: 360, channels: 3, background: '#679566' } })
  .withExif({ IFD0: { ImageDescription: 'private fixture' } })
  .png()
  .toBuffer();
const errors = [];
const profiles = [];
const btn = (page, name) => page.getByRole('button', { name, exact: typeof name === 'string' });
const click = (page, name) => btn(page, name).click();
const label = (page, name) => page.getByLabel(name, { exact: typeof name === 'string' });
const dialog = (page) => page.locator('dialog[open]');
const api = async (page) =>
  page.evaluate(async () => (await fetch('/api/book', { cache: 'no-store' })).json());
await mkdir('test-results', { recursive: true });

async function person(width) {
  const context = await browser.newContext({
    viewport: { width, height: 830 },
    locale: 'ko-KR',
    timezoneId: 'Asia/Seoul',
    hasTouch: true,
  });
  const page = await context.newPage();
  profiles.push(page);
  page.setDefaultTimeout(15000);
  page.on('pageerror', (e) => errors.push(e.name));
  return page;
}
async function inspect(page, name, axe = true) {
  const fits = await page.evaluate(() =>
    [document.documentElement, ...document.querySelectorAll('dialog[open], .yb-dialog-inner')].every(
      (node) => node.scrollWidth <= node.clientWidth + 1,
    ),
  );
  assert.ok(fits, 'horizontal overflow at ' + name);
  if (axe && mode === 'chromium') {
    const check = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    assert.deepEqual(
      check.violations.map((v) => [
        v.id,
        v.nodes.slice(0, 3).map((node) => [node.target, node.failureSummary]),
      ]),
      [],
      name + ' accessibility',
    );
  }
}
async function add(page, date, note, first = false) {
  await click(page, first ? '첫 관찰 남기기' : '관찰 남기기');
  const input = label(page, '관찰 사진 파일');
  await input.setInputFiles({ name: 'synthetic.png', mimeType: 'image/png', buffer: image });
  await page.getByAltText('저장할 사진 미리보기').waitFor();
  if (first) {
    await input.setInputFiles({ name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('invalid') });
    await dialog(page).getByRole('alert').waitFor();
    await expect(page.getByAltText('저장할 사진 미리보기')).toBeVisible();
    await label(page, '대상 이름').fill('비공개 화단');
  }
  await label(page, '관찰 날짜').fill(date);
  await page.getByRole('combobox', { name: '관찰한 모습' }).selectOption('꽃');
  await label(page, '한 줄 관찰').fill(note);
  await label(page, /다음 관찰자에게 질문/).fill('다음 주에는 어떤 변화가 보이나요?');
  await click(page, '내 기기에 저장');
  await page.getByRole('heading', { name: '내 기기에 저장했어요' }).waitFor();
}
async function share(page, { monthly, annual }) {
  await click(page, '모임에 공유하기');
  const send = btn(page, '이 사진과 글 모임에 보내기');
  await expect(send).toBeDisabled();
  await expect(btn(page, '월간 도감에 수록 허용')).toHaveAttribute('aria-pressed', 'false');
  await expect(btn(page, '한 해 도감에 수록 허용')).toHaveAttribute('aria-pressed', 'false');
  await click(page, /내가 찍은 사진이며/);
  if (monthly) await click(page, '월간 도감에 수록 허용');
  if (annual) await click(page, '한 해 도감에 수록 허용');
  await inspect(page, 'sharing');
  await send.click();
  await dialog(page).waitFor({ state: 'hidden' });
  await page.locator('.yb-entry').first().waitFor();
}
async function paper(page, count, filename) {
  await page.evaluate(() => {
    window.print = () => {
      const photos = [...document.querySelectorAll('.yb-paper img')];
      window.__printed =
        document.documentElement.classList.contains('yb-print') &&
        photos.every((i) => i.complete && i.naturalWidth > 0)
          ? photos.length
          : 0;
    };
  });
  await click(page, '인쇄 · PDF 저장');
  await page.waitForFunction((n) => window.__printed === n, count);
  // Capture the actual expanded print DOM, before afterprint restores the reader's page size.
  try {
    await expect(page.locator('html.yb-print .yb-paper article')).toHaveCount(count);
    if (mode === 'chromium') {
      const file = await page.pdf({
        format: 'A4',
        preferCSSPageSize: true,
        printBackground: true,
        path: 'test-results/' + filename + '.pdf',
      });
      assert.ok((file.toString('latin1').match(/\/Type \/Page\b/g) || []).length >= Math.ceil(count / 8));
    }
  } finally {
    await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
    await expect(page.locator('html.yb-print')).toHaveCount(0);
  }
}
let owner, guest, visitor;
try {
  owner = await person(1280);
  guest = await person(360);
  visitor = await person(320);
  await owner.goto(base + '/');
  await btn(owner, '모임 만들기').waitFor();
  await inspect(owner, 'intro');
  await visitor.goto(base + '/');
  await btn(visitor, '첫 관찰 남기기').waitFor();
  await inspect(visitor, '320px');
  await visitor.setViewportSize({ width: 390, height: 844 });
  await inspect(visitor, '390px');
  await visitor.setViewportSize({ width: 320, height: 830 });
  // Safari on macOS uses Option + Tab to include links in its keyboard order.
  await visitor.keyboard.press(mode === 'webkit' ? 'Alt+Tab' : 'Tab');
  await expect(visitor.locator('.skip-link')).toBeFocused();
  await click(visitor, '겨울');
  await expect(visitor.locator('.yb-frame img')).toHaveAttribute('alt', /겨울/);
  await click(visitor, '사용법');
  await inspect(visitor, 'help');
  await visitor.keyboard.press('Escape');
  await expect(dialog(visitor)).toHaveCount(0);
  console.log('PASS welcome, compact size, keyboard and seasons');
  await click(owner, '모임 만들기');
  await label(owner, '모임 이름').fill(group);
  await label(owner, '내 별명').fill('솔이');
  await label(owner, '첫 관찰 대상').fill('벚나무 2호');
  await inspect(owner, 'create');
  await click(owner, '만들고 초대 링크 받기');
  const invite = await label(owner, '초대 링크').inputValue();
  assert.ok(invite.startsWith(base + '/#join='));
  await click(owner, '모임으로 돌아가기');
  {
    await add(visitor, '2025-01-06', '작은 꽃이 보였어요.', true);
    await visitor.goto(invite);
    await expect(dialog(visitor).getByRole('heading')).toHaveText('내 기기에 저장했어요');
    await click(visitor, '나만 보기 유지');
    await expect(dialog(visitor).getByRole('heading', { level: 2 })).toHaveText('초대받은 모임');
    await label(visitor, '내 별명').waitFor();
    await click(dialog(visitor), '닫기');
    assert.equal((await api(visitor)).active, null);
    console.log('PASS same-tab invitation waits for the private draft; failed replacement keeps the photo');
  }
  await inspect(owner, 'empty group');
  await guest.goto(invite);
  await label(guest, '내 별명').fill('여울');
  assert.ok(!guest.url().includes('#'));
  await click(guest, '모임에 참여하기');
  await dialog(guest).waitFor({ state: 'hidden' });
  await expect(guest.locator('h1')).toHaveText(group);
  await expect(btn(guest, '초대하기')).toHaveCount(0);
  assert.equal((await api(owner)).active.members.length, 2);
  console.log('PASS invite, mobile join, separate browser membership');
  const posted = [];
  guest.on('request', (req) => {
    if (req.method() === 'POST' && req.url() === base + '/api/book') posted.push(req.postDataJSON().action);
  });
  await add(guest, '2026-04-12', '아래쪽 가지에 꽃이 피었어요.');
  assert.deepEqual(posted, []);
  assert.equal((await api(owner)).active.entries.length, 0);
  await share(guest, { monthly: true, annual: false });
  assert.deepEqual(posted, ['post']);
  const snapshot = (await api(owner)).active;
  assert.equal(snapshot.entries.length, 1);
  const shared = '/api/book/photo/' + snapshot.entries[0].id;
  const picture = await owner.request.get(base + shared);
  assert.equal(picture.status(), 200);
  assert.ok(!(await picture.body()).includes('Exif'));
  assert.equal((await visitor.request.get(base + shared)).status(), 404);
  await click(owner, '모임 새로고침');
  await expect(owner.locator('.yb-months button').nth(3)).toContainText('1장');
  await owner.locator('.yb-months button').nth(3).click();
  await expect(owner.locator('.yb-entry')).toContainText('여울');
  await add(owner, '2026-04-11', '윗가지에는 꽃봉오리가 보여요.');
  await share(owner, { monthly: true, annual: true });
  await expect(owner.locator('.yb-entry')).toHaveCount(2);
  await expect(owner.locator('.yb-tools')).toContainText('1주 관찰 · 사진 2장 · 2명 참여');
  assert.ok((await owner.locator('.yb-gap').count()) > 0);
  await inspect(owner, 'shared journal');
  console.log('PASS explicit share, metadata removal, two observers, weekly gaps');
  await click(owner, '공동 도감');
  await expect(owner.locator('.yb-paper article')).toHaveCount(1);
  await expect(owner.locator('.yb-paper')).not.toContainText('아래쪽');
  await owner.getByRole('combobox', { name: '도감 종류' }).selectOption('04');
  await expect(owner.locator('.yb-paper article')).toHaveCount(2);
  await inspect(owner, 'issue');
  await paper(owner, 2, 'annual-april');
  await owner.getByRole('combobox', { name: '도감 종류' }).selectOption('');
  await paper(owner, 1, 'annual-year');
  await guest.locator('.yb-entry').first().click();
  await click(guest, '한 해 도감에 수록 허용');
  await click(guest, '수록 설정 저장');
  await dialog(guest).waitFor({ state: 'hidden' });
  await click(owner, '모임 새로고침');
  await expect(owner.locator('.yb-paper article')).toHaveCount(2);
  await guest.locator('.yb-entry').first().click();
  await click(guest, '한 해 도감에 수록 허용');
  await click(guest, '수록 설정 저장');
  await dialog(guest).waitFor({ state: 'hidden' });
  await owner.evaluate(() => {
    window.__printed = 0;
  });
  await click(owner, '인쇄 · PDF 저장');
  await expect(owner.locator('.yb-paper article')).toHaveCount(1);
  assert.equal(await owner.evaluate(() => window.__printed), 0, 'do not print stale permission');
  console.log('PASS independent editions, PDF and last-minute consent check');
  await guest.locator('.yb-entry').first().click();
  await click(guest, '공유 철회');
  await click(guest, '모임에서 삭제');
  await dialog(guest).waitFor({ state: 'hidden' });
  assert.equal((await owner.request.get(base + shared)).status(), 404);
  await click(guest, '내 기록');
  await expect(guest.locator('.yb-entry')).toHaveCount(1);
  await inspect(guest, 'private journal');
  await guest.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 30000 });
  assert.equal(
    await guest.evaluate(async () => {
      for (const name of await caches.keys())
        if ((await (await caches.open(name)).keys()).some((r) => new URL(r.url).pathname.startsWith('/api/')))
          return true;
      return false;
    }),
    false,
    'do not store group media in app cache',
  );
  if (mode === 'chromium') {
    await guest.context().setOffline(true);
    try {
      await guest.reload({ waitUntil: 'domcontentloaded' });
      await expect(guest.locator('.yb-entry')).toHaveCount(1);
      await expect(btn(guest, '모임 관리')).toHaveCount(0);
      await click(guest, '내 도감');
      await paper(guest, 1, 'annual-private');
    } finally {
      await guest.context().setOffline(false);
    }
    await btn(guest, '모임 관리').waitFor();
  }
  await click(guest, '공동 도감');
  await expect(guest.locator('.yb-paper article')).toHaveCount(1);
  await inspect(guest, 'mobile yearbook');
  await expect(guest.locator('.yb-toast')).toHaveCount(0);
  for (const width of [320, 360, 390]) {
    await guest.setViewportSize({ width, height: 830 });
    await inspect(guest, 'edition at ' + width, false);
    const readable = await label(guest, '도감 종류').evaluate((select) => {
      const style = getComputedStyle(select);
      const text = document.createElement('canvas').getContext('2d');
      text.font = [style.fontWeight, style.fontSize, style.fontFamily].join(' ');
      const width = text.measureText(select.selectedOptions[0].textContent).width;
      return (
        select.clientWidth >= width + parseFloat(style.paddingLeft) + parseFloat(style.paddingRight) + 24
      );
    });
    assert.ok(readable, 'allow room for the full edition title and native arrow at ' + width);
  }
  await label(guest, '도감 범위').selectOption('mine');
  await expect(guest.locator('.yb-paper')).toContainText('비공개 개인용');
  await expect(guest.locator('.yb-paper')).toContainText('아래쪽');
  await expect(guest.locator('.yb-paper')).not.toContainText('윗가지');
  await label(guest, '도감 범위').selectOption('group');
  await expect(guest.locator('.yb-paper')).toContainText('윗가지');
  console.log('PASS withdrawal, personal copy, service worker, reconnect');
  await click(owner, '모임 관리');
  await click(owner, '모임 삭제');
  await click(owner, '모임 삭제');
  await dialog(owner).waitFor({ state: 'hidden' });
  assert.equal((await api(owner)).active, null);
  assert.equal((await api(guest)).active, null);
  if (mode === 'chromium') {
    // Clone the one synthetic private record inside this disposable browser only.
    await visitor.evaluate(async () => {
      const open = indexedDB.open('nature-lens-yearbook-v1');
      await new Promise((ok, fail) => {
        open.onsuccess = ok;
        open.onerror = fail;
      });
      const db = open.result;
      const t = db.transaction(['notebook', 'images'], 'readwrite');
      const entries = t.objectStore('notebook'),
        images = t.objectStore('images');
      const read = entries.getAll();
      read.onsuccess = () => {
        const row = read.result[0];
        const image = images.get(row.id);
        image.onsuccess = () => {
          for (let week = 1; week < 52; week++) {
            const id = crypto.randomUUID();
            const date = new Date(Date.UTC(2025, 0, 6 + week * 7)).toISOString().slice(0, 10);
            entries.add({ ...row, date, id });
            images.add(image.result, id);
          }
        };
      };
      await new Promise((ok, fail) => {
        t.oncomplete = ok;
        t.onabort = fail;
      });
      db.close();
    });
    await visitor.reload();
    await click(visitor, '내 도감');
    await expect(visitor.locator('.yb-index li')).toHaveCount(12);
    await expect(visitor.locator('.yb-paper article')).toHaveCount(24);
    await expect(visitor.locator('.yb-paper header')).toContainText('52주 관찰 · 사진 52장');
    await paper(visitor, 52, 'annual-52');
    console.log('PASS 52 weekly local records including 28 photos beyond the initial page');
  }
  assert.deepEqual(errors, []);
  console.log('PASS shared group deleted, no page errors (' + mode + ')');
} catch (e) {
  console.error(
    'Failed',
    String(e)
      .replace(/[a-f0-9]{40,}/g, '[redacted]')
      .slice(0, 1200),
  );
  for (const p of profiles)
    console.error(
      (
        await p
          .locator('h1,dialog h2,[role=alert]')
          .allTextContents()
          .catch(() => [])
      )
        .join(' ')
        .slice(0, 100),
    );
  process.exitCode = 1;
} finally {
  await browser.close();
  await local.close();
}
