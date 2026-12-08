// Production static export only. No account, service, or real photo is used.
//   node tests/mvp-offline.mjs
//   TEST_BASE_PATH=/nature-lens node tests/mvp-offline.mjs
// NATURE_LENS_DIST_DIR can select an existing static export.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium, expect } from '@playwright/test';
import sharp from 'sharp';

const root = path.resolve(process.env.NATURE_LENS_DIST_DIR || 'out');
const base = (process.env.TEST_BASE_PATH || '').replace(/\/$/, '');
const title = '오프라인 합성 잎';
const note = '연결 없이 남긴 초록 잎 메모';
const contentTypes = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript',
  '.css': 'text/css', '.json': 'application/json', '.txt': 'text/plain',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff': 'font/woff',
  '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json',
};
const serverRequests = [];
const server = createServer(async (request, response) => {
  try {
    const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    serverRequests.push({ method: request.method, path: pathname });
    if (!['GET', 'HEAD'].includes(request.method) || !pathname.startsWith(`${base}/`)) throw new Error('Blocked');
    let requested = pathname.slice(base.length);
    if (requested.endsWith('/')) requested += 'index.html';
    const file = path.resolve(root, `.${requested}`);
    if (!file.startsWith(root + path.sep)) throw new Error('Outside export');
    const content = await readFile(file);
    response.writeHead(200, { 'Content-Type': contentTypes[path.extname(file)] || 'application/octet-stream' });
    response.end(request.method === 'HEAD' ? undefined : content);
  } catch {
    response.writeHead(404).end('Not found');
  }
});
async function startServer(port = 0) {
  await new Promise((resolve, reject) => {
    const onError = error => reject(error);
    server.once('error', onError);
    server.listen(port, '127.0.0.1', () => { server.off('error', onError); resolve(); });
  });
}
async function stopServer() {
  if (server.listening) await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
}
await startServer();
const port = server.address().port;
const origin = `http://127.0.0.1:${port}`;
const mobileUrl = `${origin}${base}/mobile/`;
const blocked = [];
const pageErrors = [];
let browser;
let context;
let profileDir;
const launchOptions = {
  headless: true,
  args: ['--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1'],
};

async function guardContext(context) {
  // Service workers only handle same-origin GETs. Block every other browser request,
  // including API calls, before it can reach a network endpoint.
  await context.route('**/*', route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === origin && ['GET', 'HEAD'].includes(request.method()) && !url.pathname.startsWith(`${base}/api/`) && url.pathname !== `${base}/api`) return route.continue();
    blocked.push(`${request.method()} ${url.origin}${url.pathname}`);
    return route.abort();
  });
  const watchPage = page => page.on('pageerror', error => pageErrors.push(error.message));
  context.pages().forEach(watchPage);
  context.on('page', watchPage);
  return context;
}

async function boot(page) {
  await page.goto(mobileUrl, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('main[data-ready="true"]')).toBeVisible();
  // A bounded wait also reports an installation failure instead of hanging on
  // navigator.serviceWorker.ready when any precache request fails.
  await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated', null, { timeout: 15000 });
  const workerUrl = await page.evaluate(() => navigator.serviceWorker.controller.scriptURL);
  assert.equal(workerUrl, `${origin}${base}/sw.js`, 'The installed worker must belong to the tested export and base path');
  return page.evaluate(async url => {
    const names = await caches.keys();
    const matching = await Promise.all(names.map(async name => {
      const cache = await caches.open(name);
      return { name, hasMobile: Boolean(await cache.match(url)), entries: (await cache.keys()).length };
    }));
    return matching.filter(cache => cache.hasMobile);
  }, mobileUrl);
}

async function openAndCheckRecord(page, expectedPhoto, restored = false) {
  await page.getByRole('button', { name: '내 기록', exact: true }).click();
  await page.getByRole('button', { name: `${title} 기록 열기`, exact: true }).click();
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
  await expect(page.locator('.m-detail-notes')).toHaveText(note);
  const photo = page.locator('img.m-detail-photo');
  await expect(photo).toBeVisible();
  await expect.poll(() => photo.evaluate(image => image.complete && image.naturalWidth > 0)).toBe(true);
  const actualPhoto = await photo.getAttribute('src');
  assert.ok(actualPhoto?.startsWith('data:image/'), 'The stored photo must be a local image');
  if (!restored) {
    const digest = value => createHash('sha256').update(value).digest('hex');
    assert.equal(digest(actualPhoto), digest(expectedPhoto), 'The saved image bytes must persist after reopening');
    return 0;
  }
  // Restore deliberately sanitizes and re-encodes images, so compare decoded
  // pixels instead of demanding byte equality across JPEG encodings.
  const pixels = async data => sharp(Buffer.from(data.split(',')[1], 'base64')).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const [actual, expected] = await Promise.all([pixels(actualPhoto), pixels(expectedPhoto)]);
  assert.deepEqual(actual.info, expected.info, 'Restored photo dimensions and channels must match');
  const meanPixelDifference = actual.data.reduce((sum, value, index) => sum + Math.abs(value - expected.data[index]), 0) / actual.data.length;
  assert.ok(meanPixelDifference < 3, `Restored photo pixels must match the saved image (mean difference ${meanPixelDifference})`);
  return meanPixelDifference;
}

try {
  // A deterministic raster fixture made locally; it contains no real user photo.
  const syntheticPhoto = await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="240" height="180"><rect width="240" height="180" fill="#ded9bb"/><path d="M24 156 Q120 135 196 35" stroke="#354d2c" stroke-width="7" fill="none"/><ellipse cx="109" cy="93" rx="67" ry="29" fill="#60994c" transform="rotate(-28 109 93)"/><path d="M53 128 Q117 104 166 65" stroke="#d4df92" stroke-width="2" fill="none"/></svg>')).png().toBuffer();
  profileDir = await mkdtemp(path.join(tmpdir(), 'nature-lens-offline-'));
  const openPersistentContext = async () => guardContext(await chromium.launchPersistentContext(profileDir, {
    ...launchOptions, viewport: { width: 390, height: 844 }, acceptDownloads: true,
  }));
  context = await openPersistentContext();
  let page = context.pages()[0] || await context.newPage();
  const cachesWithMobile = await boot(page);
  assert.ok(cachesWithMobile.some(cache => cache.name.startsWith('nature-lens-shell-')), 'The active offline shell must include /mobile/ before disconnecting');

  // Chromium can update a service worker even when the page's network is
  // emulated offline. Closing the listener makes the disconnection real.
  await stopServer();
  await context.setOffline(true);
  const serverCountBeforeOffline = serverRequests.length;
  assert.equal(await page.evaluate(() => navigator.onLine), false);
  const reload = await page.reload({ waitUntil: 'domcontentloaded' });
  assert.ok(reload?.ok() && reload.fromServiceWorker(), 'Offline reload must come from the service worker');
  await expect(page.locator('main[data-ready="true"]')).toBeVisible();
  await page.getByRole('button', { name: '촬영', exact: true }).click();
  await page.getByLabel('앨범 사진 선택').setInputFiles({ name: 'synthetic-leaf.png', mimeType: 'image/png', buffer: syntheticPhoto });
  await expect(page.getByRole('heading', { name: '어떻게 알아볼까요?' })).toBeVisible();
  await page.locator('.m-extra-fields summary').click();
  await page.getByLabel('이름 선택').fill(title);
  await page.getByLabel('한 줄 메모').fill(note);
  await page.getByRole('button', { name: '내 기록에 저장', exact: true }).click();
  await expect(page.getByRole('heading', { name: '발견 하나가 쌓였어요' })).toBeVisible();
  const savedPhoto = await page.getByRole('img', { name: '저장된 관찰 사진' }).getAttribute('src');
  assert.ok(savedPhoto?.startsWith('data:image/'), 'Saved photo must be stored in the browser');
  // Close the browser itself, then reopen the same profile while still
  // disconnected. This checks persisted IndexedDB and service-worker cache.
  await context.close();
  context = await openPersistentContext();
  await context.setOffline(true);
  page = context.pages()[0] || await context.newPage();
  const reopened = await page.goto(mobileUrl, { waitUntil: 'domcontentloaded' });
  assert.ok(reopened?.ok() && reopened.fromServiceWorker(), 'Offline reopened /mobile/ must come from the service worker');
  await expect(page.locator('main[data-ready="true"]')).toBeVisible();
  assert.equal(await page.evaluate(() => navigator.onLine), false);
  await openAndCheckRecord(page, savedPhoto);
  await page.getByRole('button', { name: '설정', exact: true }).click();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: '전체 백업 내려받기', exact: true }).click();
  const download = await downloadPromise;
  const backupPath = await download.path();
  assert.ok(backupPath, 'Offline backup must be available as a local download');
  const backupBytes = (await readFile(backupPath)).length;
  assert.deepEqual(serverRequests.slice(serverCountBeforeOffline), [], 'The offline save, reopen and backup must not reach the server');

  // A fresh browser context has its own empty IndexedDB and service-worker cache.
  await startServer(port);
  browser = await chromium.launch(launchOptions);
  const restoredContext = await guardContext(await browser.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true }));
  const restoredPage = await restoredContext.newPage();
  await boot(restoredPage);
  await restoredPage.getByRole('button', { name: '내 기록', exact: true }).click();
  await expect(restoredPage.getByRole('button', { name: `${title} 기록 열기`, exact: true })).toHaveCount(0);
  await stopServer();
  await restoredContext.setOffline(true);
  const serverCountBeforeRestore = serverRequests.length;
  const restoreReload = await restoredPage.reload({ waitUntil: 'domcontentloaded' });
  assert.ok(restoreReload?.ok() && restoreReload.fromServiceWorker(), 'Restore context must reload offline via the service worker');
  await expect(restoredPage.locator('main[data-ready="true"]')).toBeVisible();
  await restoredPage.getByRole('button', { name: '설정', exact: true }).click();
  await restoredPage.getByLabel('모바일 백업 파일').setInputFiles(backupPath);
  const backupPanel = restoredPage.locator('.m-settings-note').filter({ has: restoredPage.getByRole('heading', { name: '기록을 안전하게 보관하기', exact: true }) });
  await expect(backupPanel.getByRole('status')).toContainText('1건을 초안으로 복원');
  const restoredMeanPixelDifference = await openAndCheckRecord(restoredPage, savedPhoto, true);
  assert.deepEqual(serverRequests.slice(serverCountBeforeRestore), [], 'The offline restore must not reach the server');
  assert.deepEqual(pageErrors, [], 'No uncaught application errors');
  console.log(JSON.stringify({
    result: 'PASS', route: `${base}/mobile/`, export: root,
    workerSha256: createHash('sha256').update(await readFile(path.join(root, 'sw.js'))).digest('hex'),
    htmlSha256: createHash('sha256').update(await readFile(path.join(root, 'mobile/index.html'))).digest('hex'),
    precache: cachesWithMobile, syntheticPngBytes: syntheticPhoto.length, backupBytes, restoredMeanPixelDifference,
    offlineServerRequests: 0, blockedNonlocalOrWriteRequests: blocked.length, blockedRequests: blocked,
    sequence: 'online bootstrap → offline reload → photo/name/note save → browser restart → offline reopen → backup → clean context bootstrap → offline restore',
  }, null, 2));
  await restoredContext.close();
  await context.close();
  context = undefined;
} catch (error) {
  console.error('Offline journey failed:', error);
  throw error;
} finally {
  if (context) await context.close();
  if (browser) await browser.close();
  await stopServer();
  if (profileDir) await rm(profileDir, { recursive: true, force: true });
}
