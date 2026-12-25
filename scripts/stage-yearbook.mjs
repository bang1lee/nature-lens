// Keep the collaborative app independent from the Pages artifact and the existing studio.
// A normal Pages build must never be deployed to the Worker by mistake.
import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const target = '.next-yearbook-public';
const pages = ['index.html', 'yearbook/index.html'];
const files = new Set([
  ...pages,
  'almanac.webmanifest',
  'icon.svg',
  'icon-192.png',
  'icon-512.png',
  'yearbook-cherry.svg',
  'community/moss.jpg',
  'lens-plants/cherry.jpg',
  'lens-plants/maple.jpg',
  'lens-plants/pine.jpg',
]);
for (const page of pages) {
  const html = await readFile(join('out', page), 'utf8');
  if (!html.includes('/almanac.webmanifest') || (page === 'index.html' && !html.includes('yb-shell')))
    throw Error('Expected yearbook HTML at the site root');
  // Static export uses full-document links. Only precache the two documents and their bundles.
  for (const [, file] of html.matchAll(/(?:src|href)="\/(_next\/static\/[A-Za-z0-9_./-]+)"/g)) {
    if (file.includes('..')) throw Error('Unexpected asset path');
    files.add(file);
  }
}
if (![...files].some((file) => file.endsWith('.js'))) throw Error('Missing client entry points');
try {
  const marker = await readFile(join(target, '.generated'), 'utf8');
  if (marker !== 'yearbook') throw Error('Unexpected output directory');
  await rm(target, { recursive: true });
} catch (e) {
  if (e.code !== 'ENOENT') throw e;
}
await mkdir(target);
await writeFile(join(target, '.generated'), 'yearbook');
for (const file of files) {
  await mkdir(dirname(join(target, file)), { recursive: true });
  await copyFile(join('out', file), join(target, file));
}
await writeFile(
  join(target, '404.html'),
  '<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>한 해 도감</title><main style="max-width:36rem;margin:14vh auto;padding:2rem;font-family:system-ui;color:#173d30"><h1>페이지를 찾을 수 없어요.</h1><p>초대받으셨다면 전달받은 주소 전체를 열어 주세요.</p><a href="/">네이처렌즈 한 해 도감으로 돌아가기</a></main></html>',
);
await writeFile(
  join(target, '_headers'),
  `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  Permissions-Policy: camera=(self), geolocation=(), microphone=()
  X-Frame-Options: DENY
  X-Robots-Tag: noindex, noarchive
  Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'
/sw.js
  Cache-Control: no-cache
`,
);
