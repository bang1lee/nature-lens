// Repeatable, offline Chromium comparison of a *built* static export.
//
//   npm run build
//   node scripts/reference-quality.mjs --root out --output /tmp/naturelens-qa-before
//   # Build the other version, then run again with another --output directory.
//
// Options: --root <static-export-dir> (default: out), --output <directory>
// (default: /tmp/naturelens-reference-quality-<timestamp>), --samples <odd number>
// (default: 5). PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH can select a local browser.
// The HTTP server binds localhost only; every browser request to another origin is
// aborted. No account, real photo, identification service or public data is used.
// The result view is a clearly synthetic decision inserted into an isolated
// browser's IndexedDB after a real upload/save interaction. Public-species data
// needs a separately configured fixture build; this run records its offline state.
//
// report.json, screenshots and raw timing samples are written outside the repo.
// Timings are unthrottled local lab observations, not field or mobile-device
// Core Web Vitals. Bytes are uncompressed and cannot predict CDN transfer sizes.
// Exit 1 if a critical interaction, route, overflow or serious/critical axe check
// fails; all findings are written even on failure.
import {createServer} from 'node:http';
import {createHash} from 'node:crypto';
import {readFile, readdir, stat, mkdir, writeFile} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {chromium} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const options = {root: 'out', output: path.join(os.tmpdir(), `naturelens-reference-quality-${new Date().toISOString().replace(/[:.]/g, '-')}`), samples: 5};
for (let i = 2; i < process.argv.length; i += 2) {
  const key = process.argv[i]?.replace(/^--/, '');
  if (!['root', 'output', 'samples'].includes(key) || !process.argv[i + 1]) throw new Error(`Unknown or incomplete option: ${process.argv[i]}`);
  options[key] = key === 'samples' ? Number(process.argv[i + 1]) : process.argv[i + 1];
}
if (!Number.isInteger(options.samples) || options.samples < 1 || options.samples % 2 !== 1) throw new Error('--samples must be a positive odd integer');
options.root = path.resolve(options.root);
options.output = path.resolve(options.output);
const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
await mkdir(options.output, {recursive: true});
const screenshotDir = path.join(options.output, 'screenshots');
await mkdir(screenshotDir, {recursive: true});

const mime = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.webmanifest':'application/manifest+json','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml','.woff2':'font/woff2','.txt':'text/plain; charset=utf-8'};
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', 'http://localhost');
    const requested = decodeURIComponent(url.pathname);
    let file = path.resolve(options.root, `.${requested}`);
    if (file !== options.root && !file.startsWith(`${options.root}${path.sep}`)) { res.writeHead(403).end(); return; }
    const info = await stat(file);
    if (info.isDirectory()) file = path.join(file, 'index.html');
    const data = await readFile(file);
    res.writeHead(200, {'Content-Type': mime[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store', 'Content-Length': data.length});
    res.end(data);
  } catch { res.writeHead(404).end('Not found'); }
});
await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
const origin = `http://127.0.0.1:${server.address().port}`;
const report = {
  generatedAt: new Date().toISOString(), root: options.root,
  methodology: {origin, network: 'All non-test-origin requests aborted; service workers disabled.', browser: 'Chromium headless', viewportHeight: 844, deviceScaleFactor: 1, viewportMode: '320/390 use mobile viewport and touch, 768 uses desktop viewport; default Chromium user agent', throttling: 'none', cache: 'fresh context per timing sample', timingSamplesPerRoute: options.samples, timingNote: 'DOMContentLoaded, load, paint and LCP are local lab samples, not field Core Web Vitals.', accessibility: 'axe-core wcag2a, wcag2aa, wcag21aa; automated checks only', fixture: 'public/icon-192.png uploaded locally; two synthetic candidate records seeded into isolated IndexedDB. No photo sent.'},
  files: {}, timing: {}, screens: [], interactions: [], blockedExternal: {}, consoleErrors: [], pageErrors: [], httpErrors: [], failures: [],
};

async function sizeTree(directory) {
  const entries = await readdir(directory, {withFileTypes: true});
  let bytes = 0; let count = 0;
  for (const entry of entries) {
    const name = path.join(directory, entry.name);
    if (entry.isDirectory()) { const child = await sizeTree(name); bytes += child.bytes; count += child.count; }
    else if (entry.isFile()) { bytes += (await stat(name)).size; count++; }
  }
  return {bytes, count};
}
async function hash(file) { return createHash('sha256').update(await readFile(file)).digest('hex'); }
const routes = [
  {name:'mobile', url:'/mobile/'}, {name:'embed', url:'/embed/'},
  {name:'demo-tree', url:'/plants/demo-tree-001/'}, {name:'species', url:'/species/'},
];
const median = values => { const sorted = values.filter(Number.isFinite).sort((a,b) => a-b); return sorted.length ? sorted[Math.floor(sorted.length / 2)] : null; };
function recordFailure(message) { report.failures.push(message); }

let browser;
async function contextFor(width) {
  const context = await browser.newContext({viewport:{width, height:844}, deviceScaleFactor:1, isMobile:width <= 390, hasTouch:width <= 390, serviceWorkers:'block', locale:'ko-KR'});
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === origin) return route.continue();
    // Count origins only: avoid recording query strings, identifiers or tokens.
    report.blockedExternal[url.origin] = (report.blockedExternal[url.origin] || 0) + 1;
    return route.abort('blockedbyclient');
  });
  await context.addInitScript(() => {
    window.__qa = {lcp: null, cls: 0};
    try { new PerformanceObserver(list => { for (const entry of list.getEntries()) window.__qa.lcp = entry.startTime; }).observe({type:'largest-contentful-paint', buffered:true}); } catch {}
    try { new PerformanceObserver(list => { for (const entry of list.getEntries()) if (!entry.hadRecentInput) window.__qa.cls += entry.value; }).observe({type:'layout-shift', buffered:true}); } catch {}
  });
  context.on('page', page => {
    page.on('console', msg => { if (msg.type() === 'error' && !msg.text().includes('ERR_BLOCKED_BY_CLIENT')) report.consoleErrors.push({screen:page.url().split('?')[0], text:msg.text().slice(0, 300)}); });
    page.on('pageerror', error => report.pageErrors.push({screen:page.url().split('?')[0], text:error.message}));
    page.on('response', response => { if (response.url().startsWith(origin) && response.status() >= 400) report.httpErrors.push({url:new URL(response.url()).pathname, status:response.status()}); });
  });
  return context;
}
async function settled(page) { await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(250); }
async function screen(page, name, width) {
  await settled(page);
  const geometry = await page.evaluate(() => {
    const candidates = [...document.querySelectorAll('button, a, input, select, textarea, summary')].flatMap(element => {
      const closed = element.closest('details:not([open])');
      if (closed && closed.querySelector(':scope > summary') !== element) return [];
      // A checkbox/radio inside a label has the label's larger clickable target.
      const hitTarget = element.matches('input') ? (element.closest('label') || element) : element;
      const rect = hitTarget.getBoundingClientRect(); const css = getComputedStyle(element);
      if (!rect.width || !rect.height || css.visibility === 'hidden' || css.display === 'none') return [];
      return [{tag:element.tagName.toLowerCase(), label:(element.getAttribute('aria-label') || element.textContent || element.getAttribute('placeholder') || '').trim().replace(/\s+/g, ' ').slice(0, 90), width:Math.round(rect.width), height:Math.round(rect.height)}];
    });
    return {viewport:innerWidth, documentWidth:document.documentElement.scrollWidth, bodyWidth:document.body.scrollWidth, primaryHeading:document.querySelector('h1')?.textContent?.trim() ?? null, statusMessages:[...document.querySelectorAll('[role="status"]')].map(el=>el.textContent.trim()).filter(Boolean).slice(0,5), smallTargets:candidates.filter(item => item.width < 44 || item.height < 44).slice(0, 20)};
  });
  const axe = await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();
  const violations = axe.violations.map(v => ({id:v.id, impact:v.impact, help:v.help, count:v.nodes.length, nodes:v.nodes.slice(0,5).map(n => ({target:n.target, summary:n.failureSummary}))}));
  const screenshot = path.join(screenshotDir, `${name}-${width}.png`);
  await page.screenshot({path:screenshot, fullPage:true});
  report.screens.push({name, width, geometry, violations, screenshot});
  if (geometry.documentWidth > geometry.viewport || geometry.bodyWidth > geometry.viewport) recordFailure(`${name} ${width}px: horizontal page overflow`);
  const severe = violations.filter(v => ['serious','critical'].includes(v.impact));
  if (severe.length) recordFailure(`${name} ${width}px: ${severe.length} serious/critical axe violation types`);
}
async function timing(route) {
  const samples = [];
  for (let i = 0; i < options.samples; i++) {
    const context = await contextFor(390); const page = await context.newPage();
    try {
      const response = await page.goto(`${origin}${route.url}`, {waitUntil:'load'});
      if (response?.status() !== 200) recordFailure(`${route.url}: HTTP ${response?.status()}`);
      await page.waitForTimeout(1000);
      samples.push(await page.evaluate(() => {
        const navigation = performance.getEntriesByType('navigation')[0];
        const resources = performance.getEntriesByType('resource');
        const paint = performance.getEntriesByType('paint');
        return {domContentLoaded:navigation.domContentLoadedEventEnd, load:navigation.loadEventEnd, fcp:paint.find(p => p.name === 'first-contentful-paint')?.startTime ?? null, lcp:window.__qa.lcp, cls:window.__qa.cls, resourceCount:resources.length, encodedBytes:resources.reduce((n,r) => n + r.encodedBodySize, 0)};
      }));
    } finally { await context.close(); }
  }
  const names = ['domContentLoaded','load','fcp','lcp','cls','resourceCount','encodedBytes'];
  report.timing[route.name] = {samples, median:Object.fromEntries(names.map(name => [name, median(samples.map(s => s[name]))]))};
}
async function interaction(width) {
  const context = await contextFor(width); const page = await context.newPage();
  const check = (name, passed, detail='') => { report.interactions.push({width, name, passed:Boolean(passed), detail}); if (!passed) recordFailure(`${width}px ${name}: ${detail}`); };
  try {
    await page.goto(`${origin}/mobile/`, {waitUntil:'load'});
    await page.getByRole('button',{name:'촬영',exact:true}).tap();
    await page.getByRole('button',{name:'사진 선택'}).waitFor({state:'visible'});
    check('camera choice', await page.getByRole('button',{name:'사진 선택'}).isVisible());
    await page.getByLabel('앨범 사진 선택').setInputFiles(path.join(projectRoot, 'public/icon-192.png'));
    await page.getByRole('heading',{name:'어떻게 알아볼까요?'}).waitFor();
    check('upload stays local and consent gates identify', await page.getByRole('button',{name:'가입 없이 바로 확인하기'}).isDisabled());
    await screen(page,'photo-review',width);
    await page.getByRole('button',{name:'내 기록에 저장',exact:true}).tap();
    await page.getByRole('button',{name:'내 기록 보기',exact:true}).waitFor();
    check('photo saved without login', await page.getByText('이 기기에 보관했어요').isVisible());
    await page.getByRole('button',{name:'내 기록 보기',exact:true}).tap();
    await page.getByRole('heading',{name:'오늘 만난 자연'}).waitFor();
    check('saved record opens', true);
    // Only the result decision is synthesized. The preceding photo/save is real.
    const seeded = await page.evaluate(async () => {
      const db = await new Promise((resolve,reject) => { const req=indexedDB.open('nature-lens-v1',2); req.onsuccess=()=>resolve(req.result); req.onerror=()=>reject(req.error); });
      return await new Promise((resolve,reject) => {
        const tx=db.transaction('observations','readwrite'); const store=tx.objectStore('observations'); const get=store.getAll();
        get.onsuccess=() => {
          const record=get.result[0]; if (!record) { reject(new Error('No saved record')); return; }
          record.aiIdentification={analyzedAt:'2026-11-01T00:00:00.000Z',elapsedMs:123,decision:{state:'candidates',needsHumanReview:true,provenance:{provider:'합성 QA',modelVersion:'fixture-v1',policyVersion:'fixture'},candidates:[{scientificName:'Pinus densiflora',koreanName:'소나무',taxonId:null,rank:'species',score:.78,scoreMeaning:'uncalibrated'},{scientificName:'Pinus thunbergii',koreanName:'곰솔',taxonId:null,rank:'species',score:.61,scoreMeaning:'uncalibrated'}]}};
          store.put(record);
        };
        tx.oncomplete=()=>{db.close();resolve(true);}; tx.onerror=()=>reject(tx.error);
      });
    });
    check('synthetic candidate fixture seeded', seeded);
    await page.reload({waitUntil:'load'});
    await page.getByRole('button',{name:'내 기록',exact:true}).tap();
    await page.getByRole('button',{name:'오늘 만난 자연 기록 열기'}).tap();
    const resultRegion = page.getByRole('region',{name:'식별 결과'});
    await resultRegion.waitFor();
    check('candidate result opens', await page.getByText('소나무',{exact:true}).first().isVisible());
    await screen(page,'candidate',width);
    const alternative = page.getByText('곰솔',{exact:true}).first();
    let revealTaps = 0;
    if (!(await alternative.isVisible())) {
      await page.getByText('다른 후보 보기',{exact:true}).tap();
      revealTaps++;
    }
    const regionBox = await resultRegion.boundingBox();
    const alternativeBox = await alternative.boundingBox();
    const alternativeBottom = regionBox && alternativeBox ? Math.round(alternativeBox.y + alternativeBox.height - regionBox.y) : null;
    check('alternative candidate visible', await alternative.isVisible(), `additional taps to reveal: ${revealTaps}; candidate name bottom from result top: ${alternativeBottom}px; viewport height: 844px`);
    const choices = resultRegion.getByRole('button', { name: /이름을 미확정 초안에 반영$/ });
    const bounds = await choices.evaluateAll(nodes => nodes.map(node => {
      const rect = node.getBoundingClientRect();
      return { name: node.getAttribute('aria-label'), left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
    }));
    (report.candidateChoices ??= []).push({
      width, viewportHeight: page.viewportSize().height, revealTaps,
      controls: bounds.map(b => ({ ...b, top: Math.round(b.top - regionBox.y), bottom: Math.round(b.bottom - regionBox.y) })),
    });
    await screen(page,'candidate-expanded',width);
    await page.getByRole('button',{name:'곰솔 이름을 미확정 초안에 반영'}).tap();
    await page.waitForFunction(() => new Promise((resolve,reject) => {const q=indexedDB.open('nature-lens-v1',2);q.onerror=()=>reject(q.error);q.onsuccess=()=>{const db=q.result,r=db.transaction('observations').objectStore('observations').getAll();r.onsuccess=()=>{db.close();resolve(r.result[0]?.species==='곰솔'&&r.result[0]?.aiAssisted===true);};};}), null, {timeout:5000});
    check('alternative candidate applies to unconfirmed record', true);
  } catch (error) { check('flow completed', false, String(error.message).slice(0,500)); }
  finally { await context.close(); }
}

try {
  report.files.total = await sizeTree(options.root);
  report.files.staticAssets = await sizeTree(path.join(options.root,'_next','static'));
  for (const route of routes) {
    const file = path.join(options.root, route.url, 'index.html');
    report.files[route.name] = {bytes:(await stat(file)).size, sha256:await hash(file)};
  }
  browser = await chromium.launch({headless:true, ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ? {executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH} : {})});
  report.methodology.browserVersion = browser.version();
  for (const route of routes) { console.log(`Timing ${route.url} (${options.samples} samples)`); await timing(route); }
  for (const width of [320,390,768]) {
    for (const route of routes) {
      const context=await contextFor(width); const page=await context.newPage();
      try { await page.goto(`${origin}${route.url}`, {waitUntil:'load'}); await screen(page,route.name,width); }
      catch (error) { recordFailure(`${route.name} ${width}px inspection failed: ${error.message}`); }
      finally { await context.close(); }
    }
  }
  for (const width of [320,390]) { console.log(`Interaction ${width}px`); await interaction(width); }
} catch (error) { recordFailure(`Harness error: ${error.stack || error.message}`); }
finally {
  if (browser) await browser.close();
  await new Promise(resolve => server.close(resolve));
  if (report.pageErrors.length) recordFailure(`${report.pageErrors.length} uncaught page errors (see report)`);
  if (report.httpErrors.length) recordFailure(`${report.httpErrors.length} local HTTP errors (see report)`);
  await writeFile(path.join(options.output,'report.json'), JSON.stringify(report,null,2));
  console.log(`Report: ${path.join(options.output,'report.json')}`);
  console.log(`Failures: ${report.failures.length}`);
  for (const failure of report.failures) console.log(`- ${failure}`);
}
if (report.failures.length) process.exitCode=1;
