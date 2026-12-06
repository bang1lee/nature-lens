// Run after a production build with cloud settings unset: node tests/field-guide-offline.mjs
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from '@playwright/test';

const root = path.resolve('out');
const server = createServer(async (request, response) => {
  try {
    let pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    if (pathname.endsWith('/')) pathname += 'index.html';
    const file = path.resolve(root, `.${pathname}`);
    if (!file.startsWith(`${root}${path.sep}`)) throw new Error('outside output');
    const content = await readFile(file);
    const types = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml' };
    response.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' });
    response.end(content);
  } catch {
    response.writeHead(404);
    response.end('Not found');
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await context.route('**/*', (route) => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`${origin}/species/`);
  await page.getByText('공개 관찰을 연결할 서버 설정이 준비되지 않았어요.').waitFor();
  await page.getByText('이 기기에서 오프라인으로 읽을 준비가 되었어요.', { exact: false }).waitFor({ timeout: 30000 });
  await context.setOffline(true);
  await page.reload();
  await page.getByText('이 기기에서 오프라인으로 읽을 준비가 되었어요.', { exact: false }).waitFor();
  const guide = page.getByRole('region', { name: '연결 없이도 살펴볼 수 있어요' });
  for (const [name, fact] of [
    ['단풍나무', '붉은색~자주색'],
    ['소나무', '바늘잎 두 개가 한 묶음'],
    ['무궁화', '흰색·분홍색·보라색 등'],
  ]) {
    const entry = guide.locator('.field-guide-entry').filter({ hasText: name });
    await entry.locator('summary').first().click();
    await entry.getByText(fact).waitFor();
    await entry.getByText('기본 정보 출처').click();
    assert.match(await entry.getByRole('link', { name: /자생 범위/ }).getAttribute('href'), /^https:\/\//);
  }
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.deepEqual(errors, []);
  console.log('PASS: direct visit without cloud, service-worker preparation, offline reload and all three sourced profiles at mobile width');
  await context.close();
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
