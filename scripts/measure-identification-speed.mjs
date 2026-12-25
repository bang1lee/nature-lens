// Isolated local A/B identification speed runner & statistical cohort summary.
//
//   npm run build
//   npm run measure:speed -- --root out --baseline-root .research/app-baseline/out --output /tmp/nature-lens-speed-ab.json --repeats 3
//
// All non-local requests are either fulfilled in memory with synthetic mock responses
// or aborted ('blockedbyclient') so zero external network requests are sent.
// Verification tier: Local Mock Verification (synthetic photo & mocked gateway; NOT live provider p95).
import { createServer } from 'node:http';
import { existsSync, realpathSync } from 'node:fs';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';

/**
 * @typedef {'candidates' | 'abstain' | 'unavailable' | 'timeout' | 'cancelled'} SpeedOutcome
 */

/**
 * @typedef {{
 *   saveOrReadyMs: number;
 *   authMs: number;
 *   preparePhotoMs: number;
 *   requestMs: number;
 *   paintMs: number;
 *   totalToVisibleMs: number;
 * }} TelemetryDurations
 */

/**
 * @typedef {{
 *   attemptId?: string;
 *   entryPath?: 'quick_capture' | 'saved_record';
 *   mode?: 'external' | 'local';
 *   taxonGroup?: 'plant' | 'insect';
 *   outcome: SpeedOutcome;
 *   reason?: string;
 *   tabVisible?: boolean;
 *   visibleInViewport?: boolean;
 *   durations: TelemetryDurations;
 * }} AttemptTelemetrySnapshot
 */

/**
 * @typedef {{
 *   scenario: string;
 *   buildLabel: 'candidate' | 'baseline' | string;
 *   repeat?: number;
 *   order?: string;
 *   outcome: SpeedOutcome;
 *   reason?: string;
 *   externalElapsedMs: number;
 *   wallClockElapsedMs?: number;
 *   note?: string;
 *   telemetry?: AttemptTelemetrySnapshot | null;
 * }} SpeedSample
 */

/**
 * @typedef {{
 *   root: string;
 *   baselineRoot: string | null;
 *   output: string;
 *   repeats: number;
 *   scenarios: string[];
 * }} SpeedCliOptions
 */

const WARM_PROFILE = Object.freeze({
  id: 'warm-120ms',
  label: 'Warm gateway 120ms (3 candidates)',
  delayMs: 120,
  kind: 'candidates',
});
const SLOW_MOBILE_PROFILE = Object.freeze({
  id: 'slow-mobile-900ms',
  label: 'Slow mobile 900ms (3 candidates)',
  delayMs: 900,
  kind: 'candidates',
});
const SERVER_COLD_PROFILE = Object.freeze({
  id: 'server-cold-2500ms',
  label: 'Server cold start 2500ms (3 candidates)',
  delayMs: 2500,
  kind: 'candidates',
});
const ERROR_429_PROFILE = Object.freeze({
  id: 'error-429',
  label: 'HTTP 429 quota error (60ms)',
  delayMs: 60,
  kind: 'error-429',
});
const TIMEOUT_30S_PROFILE = Object.freeze({
  id: 'timeout-auto',
  label: 'Unresponsive gateway -> 30s auto-termination (clock jump)',
  delayMs: null,
  kind: 'timeout-auto',
});

export const SCENARIO_PROFILES = Object.freeze({
  'warm-120ms': WARM_PROFILE,
  warm: WARM_PROFILE,
  'slow-mobile-900ms': SLOW_MOBILE_PROFILE,
  'slow-mobile': SLOW_MOBILE_PROFILE,
  'server-cold-2500ms': SERVER_COLD_PROFILE,
  'server-cold': SERVER_COLD_PROFILE,
  'error-429': ERROR_429_PROFILE,
  'timeout-auto': TIMEOUT_30S_PROFILE,
  'timeout-30s': TIMEOUT_30S_PROFILE,
});

export const DEFAULT_SCENARIOS = Object.freeze([
  'warm-120ms',
  'slow-mobile-900ms',
  'server-cold-2500ms',
  'error-429',
  'timeout-auto',
]);

const VALID_OUTCOMES = new Set(['candidates', 'abstain', 'unavailable', 'timeout', 'cancelled']);

const MIME_TYPES = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.ico': 'image/x-icon',
});

const CORS_HEADERS = Object.freeze({
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET,POST,PATCH,OPTIONS',
});

const MOCK_CANDIDATE_PAYLOAD = Object.freeze({
  state: 'candidates',
  provider: 'plantnet',
  modelVersion: 'mock-speed-runner',
  needsHumanReview: true,
  candidates: [
    { scientificName: 'Pinus densiflora', commonName: '소나무', score: 0.85 },
    { scientificName: 'Pinus koraiensis', commonName: '잣나무', score: 0.74 },
    { scientificName: 'Pinus thunbergii', commonName: '곰솔', score: 0.62 },
  ],
});

const UNCONFIGURED_TEXT = '이 배포에는 온라인 식별 연결이 설정되지 않았어요';
const RECOMMENDED_BUILD_COMMAND =
  'NEXT_PUBLIC_IDENTIFY_URL=http://127.0.0.1:8787 NEXT_PUBLIC_SUPABASE_URL=https://mock.supabase.co NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_test_abcdefghijklmnop NEXT_PUBLIC_TAXON_INFO=off npm run build';

function roundMs(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Parses CLI arguments for the isolated speed A/B measurement runner.
 * @param {string[]} [argv]
 * @returns {SpeedCliOptions}
 */
export function parseSpeedCliArgs(argv = process.argv.slice(2)) {
  if (!Array.isArray(argv)) {
    throw new TypeError('argv must be an array of strings');
  }
  /** @type {SpeedCliOptions} */
  const options = {
    root: 'out',
    baselineRoot: null,
    output: '/tmp/nature-lens-speed-ab.json',
    repeats: 3,
    scenarios: [...DEFAULT_SCENARIOS],
  };

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (typeof token !== 'string' || !token.startsWith('--')) {
      throw new Error(`Unexpected argument: ${String(token)}`);
    }

    const eqIndex = token.indexOf('=');
    const key = (eqIndex === -1 ? token.slice(2) : token.slice(2, eqIndex)).trim();
    let value;
    if (eqIndex !== -1) {
      value = token.slice(eqIndex + 1);
    } else {
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) {
        throw new Error(`Missing value for option --${key}`);
      }
      value = next;
      i += 1;
    }

    if (typeof value !== 'string' || value.trim() === '') {
      throw new Error(`Option --${key} requires a non-empty value`);
    }

    if (key === 'root') {
      options.root = value.trim();
    } else if (key === 'baseline-root') {
      options.baselineRoot = value.trim();
    } else if (key === 'output') {
      options.output = value.trim();
    } else if (key === 'repeats') {
      const num = Number(value);
      if (!Number.isInteger(num) || num < 1) {
        throw new Error(`--repeats must be a positive integer, received: ${value}`);
      }
      options.repeats = num;
    } else if (key === 'scenarios') {
      const parsed = value
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);
      if (parsed.length === 0) {
        throw new Error('--scenarios must include at least one scenario name');
      }
      for (const scenario of parsed) {
        if (!Object.prototype.hasOwnProperty.call(SCENARIO_PROFILES, scenario)) {
          throw new Error(
            `Unknown scenario "${scenario}". Valid scenarios: ${Object.keys(SCENARIO_PROFILES).join(', ')}`,
          );
        }
      }
      options.scenarios = [...new Set(parsed)];
    } else {
      throw new Error(`Unknown option: --${key}`);
    }
  }

  return options;
}

/**
 * Computes nearest-rank percentile on finite numeric values. Returns null when empty.
 * @param {Array<number | null | undefined>} values
 * @param {number} percentile
 * @returns {number | null}
 */
export function nearestRankPercentile(values, percentile) {
  if (!Array.isArray(values)) {
    throw new TypeError('values must be an array');
  }
  if (typeof percentile !== 'number' || !Number.isFinite(percentile) || percentile <= 0 || percentile > 100) {
    throw new RangeError(`percentile must be in (0, 100], received: ${String(percentile)}`);
  }
  const sorted = values
    .filter((value) => typeof value === 'number' && Number.isFinite(value))
    .sort((a, b) => a - b);

  const n = sorted.length;
  if (n === 0) return null;
  const index = Math.min(n - 1, Math.max(0, Math.ceil((percentile / 100) * n) - 1));
  return sorted[index];
}

function summarizeBucket(samples) {
  const candidateSamples = [];
  const abstainSamples = [];
  let unavailableCount = 0;
  let timeoutCount = 0;
  let cancelledCount = 0;
  let backgroundTabCount = 0;
  let offscreenCount = 0;
  let excludedNonVisibleCount = 0;

  for (const sample of samples) {
    if (!sample || typeof sample !== 'object') {
      throw new TypeError('Each sample must be an object');
    }
    if (!VALID_OUTCOMES.has(sample.outcome)) {
      throw new Error(`Invalid sample outcome: ${String(sample.outcome)}`);
    }
    const isBackgroundTab = Boolean(sample.telemetry && sample.telemetry.tabVisible === false);
    const isOffscreen = Boolean(
      sample.telemetry &&
        sample.telemetry.tabVisible !== false &&
        sample.telemetry.visibleInViewport === false,
    );
    if (isBackgroundTab) {
      backgroundTabCount += 1;
    }
    if (sample.outcome === 'candidates') {
      if (isBackgroundTab || isOffscreen) {
        if (isOffscreen) offscreenCount += 1;
        excludedNonVisibleCount += 1;
      } else {
        candidateSamples.push(sample);
      }
    } else if (sample.outcome === 'abstain') {
      if (isBackgroundTab || isOffscreen) {
        if (isOffscreen) offscreenCount += 1;
        excludedNonVisibleCount += 1;
      } else {
        abstainSamples.push(sample);
      }
    } else if (sample.outcome === 'unavailable') {
      unavailableCount += 1;
    } else if (sample.outcome === 'timeout') {
      timeoutCount += 1;
    } else if (sample.outcome === 'cancelled') {
      cancelledCount += 1;
    }
  }

  const total = samples.length;
  const validClicks = total - cancelledCount;
  const visibleDenominator = Math.max(0, validClicks - excludedNonVisibleCount);

  const candidateExternalValues = candidateSamples
    .map((sample) => sample.externalElapsedMs)
    .filter((value) => typeof value === 'number' && Number.isFinite(value));
  const candidateTelemetryTotals = candidateSamples
    .map((sample) => sample.telemetry?.durations?.totalToVisibleMs)
    .filter((value) => typeof value === 'number' && Number.isFinite(value));

  const stageMedian = (stageKey) =>
    nearestRankPercentile(
      candidateSamples.map((sample) => sample.telemetry?.durations?.[stageKey]),
      50,
    );

  const within12sCount = [...candidateSamples, ...abstainSamples].filter(
    (sample) =>
      typeof sample.externalElapsedMs === 'number' &&
      Number.isFinite(sample.externalElapsedMs) &&
      sample.externalElapsedMs <= 12_000,
  ).length;

  return {
    total,
    validClicks,
    candidates: {
      count: candidateSamples.length,
      p50ExternalMs: nearestRankPercentile(candidateExternalValues, 50),
      p95ExternalMs: nearestRankPercentile(candidateExternalValues, 95),
      minExternalMs: candidateExternalValues.length ? Math.min(...candidateExternalValues) : null,
      maxExternalMs: candidateExternalValues.length ? Math.max(...candidateExternalValues) : null,
      p50TelemetryMs: nearestRankPercentile(candidateTelemetryTotals, 50),
      p95TelemetryMs: nearestRankPercentile(candidateTelemetryTotals, 95),
      durations: {
        saveOrReadyMs: stageMedian('saveOrReadyMs'),
        authMs: stageMedian('authMs'),
        preparePhotoMs: stageMedian('preparePhotoMs'),
        requestMs: stageMedian('requestMs'),
        paintMs: stageMedian('paintMs'),
      },
    },
    abstainCount: abstainSamples.length,
    unavailableCount,
    timeoutCount,
    cancelledCount,
    backgroundTabCount,
    offscreenCount,
    technicalErrorRate: validClicks > 0 ? (unavailableCount + timeoutCount) / validClicks : 0,
    within12sRate: visibleDenominator > 0 ? within12sCount / visibleDenominator : 0,
  };
}

/**
 * Summarizes speed samples overall and per scenario with strict denominator separation.
 * @param {SpeedSample[]} samples
 */
export function summarizeSamples(samples) {
  if (!Array.isArray(samples)) {
    throw new TypeError('samples must be an array');
  }

  /** @type {Record<string, SpeedSample[]>} */
  const grouped = {};
  for (const sample of samples) {
    const key = sample.scenario || 'unknown';
    if (!grouped[key]) grouped[key] = [];
    grouped[key].push(sample);
  }

  /** @type {Record<string, ReturnType<typeof summarizeBucket>>} */
  const byScenario = {};
  for (const [scenario, list] of Object.entries(grouped)) {
    byScenario[scenario] = summarizeBucket(list);
  }

  return {
    ...summarizeBucket(samples),
    byScenario,
  };
}

function diffNullableNumber(candidateVal, baselineVal) {
  if (
    typeof candidateVal === 'number' &&
    Number.isFinite(candidateVal) &&
    typeof baselineVal === 'number' &&
    Number.isFinite(baselineVal)
  ) {
    return roundMs(candidateVal - baselineVal);
  }
  return null;
}

/**
 * @typedef {{
 *   validClicks: number;
 *   candidateCount: number;
 *   p50ExternalMs: number | null;
 *   p95ExternalMs: number | null;
 *   p50TelemetryMs: number | null;
 *   durations: {
 *     saveOrReadyMs: number | null;
 *     authMs: number | null;
 *     preparePhotoMs: number | null;
 *     requestMs: number | null;
 *     paintMs: number | null;
 *   };
 *   abstainCount: number;
 *   unavailableCount: number;
 *   timeoutCount: number;
 *   cancelledCount: number;
 *   technicalErrorRate: number;
 *   within12sRate: number;
 * }} CompactCohortBucket
 */

/**
 * @typedef {{
 *   candidate: CompactCohortBucket | null;
 *   baseline: CompactCohortBucket | null;
 *   deltaP50ExternalMs: number | null;
 *   deltaP95ExternalMs: number | null;
 *   deltaTechnicalErrorRate: number | null;
 *   deltaWithin12sRate: number | null;
 * }} ScenarioComparison
 */

/**
 * @param {ReturnType<typeof summarizeBucket> | null} bucket
 * @returns {CompactCohortBucket | null}
 */
function compactBucket(bucket) {
  if (!bucket) return null;
  return {
    validClicks: bucket.validClicks,
    candidateCount: bucket.candidates.count,
    p50ExternalMs: bucket.candidates.p50ExternalMs,
    p95ExternalMs: bucket.candidates.p95ExternalMs,
    p50TelemetryMs: bucket.candidates.p50TelemetryMs,
    durations: bucket.candidates.durations,
    abstainCount: bucket.abstainCount,
    unavailableCount: bucket.unavailableCount,
    timeoutCount: bucket.timeoutCount,
    cancelledCount: bucket.cancelledCount,
    backgroundTabCount: bucket.backgroundTabCount,
    offscreenCount: bucket.offscreenCount,
    technicalErrorRate: bucket.technicalErrorRate,
    within12sRate: bucket.within12sRate,
  };
}

/**
 * Compares candidate and optional baseline cohort summaries per scenario and overall.
 * @param {ReturnType<typeof summarizeSamples>} candidateSummary
 * @param {ReturnType<typeof summarizeSamples> | null | undefined} baselineSummary
 */
export function compareSpeedCohorts(candidateSummary, baselineSummary) {
  const hasBaseline = Boolean(baselineSummary);
  const scenarioKeys = new Set([
    ...Object.keys(candidateSummary?.byScenario ?? {}),
    ...Object.keys(baselineSummary?.byScenario ?? {}),
  ]);

  /** @type {Record<string, ScenarioComparison>} */
  const scenarios = {};
  for (const scenario of scenarioKeys) {
    const cand = candidateSummary?.byScenario?.[scenario] ?? null;
    const base = baselineSummary?.byScenario?.[scenario] ?? null;
    scenarios[scenario] = {
      candidate: compactBucket(cand),
      baseline: compactBucket(base),
      deltaP50ExternalMs: diffNullableNumber(cand?.candidates?.p50ExternalMs, base?.candidates?.p50ExternalMs),
      deltaP95ExternalMs: diffNullableNumber(cand?.candidates?.p95ExternalMs, base?.candidates?.p95ExternalMs),
      deltaTechnicalErrorRate:
        cand && base ? cand.technicalErrorRate - base.technicalErrorRate : null,
      deltaWithin12sRate: cand && base ? cand.within12sRate - base.within12sRate : null,
    };
  }

  return {
    hasBaseline,
    scenarios,
    overall: {
      candidateP50ExternalMs: candidateSummary?.candidates?.p50ExternalMs ?? null,
      baselineP50ExternalMs: baselineSummary?.candidates?.p50ExternalMs ?? null,
      deltaP50ExternalMs: diffNullableNumber(
        candidateSummary?.candidates?.p50ExternalMs,
        baselineSummary?.candidates?.p50ExternalMs,
      ),
      candidateP95ExternalMs: candidateSummary?.candidates?.p95ExternalMs ?? null,
      baselineP95ExternalMs: baselineSummary?.candidates?.p95ExternalMs ?? null,
      deltaP95ExternalMs: diffNullableNumber(
        candidateSummary?.candidates?.p95ExternalMs,
        baselineSummary?.candidates?.p95ExternalMs,
      ),
      candidateTechnicalErrorRate: candidateSummary?.technicalErrorRate ?? null,
      baselineTechnicalErrorRate: baselineSummary?.technicalErrorRate ?? null,
      deltaTechnicalErrorRate: baselineSummary
        ? (candidateSummary?.technicalErrorRate ?? 0) - baselineSummary.technicalErrorRate
        : null,
      candidateWithin12sRate: candidateSummary?.within12sRate ?? null,
      baselineWithin12sRate: baselineSummary?.within12sRate ?? null,
      deltaWithin12sRate: baselineSummary
        ? (candidateSummary?.within12sRate ?? 0) - baselineSummary.within12sRate
        : null,
    },
  };
}

function makeMockGuestSession() {
  const userId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const expires = Math.floor(Date.now() / 1000) + 3600;
  const header = Buffer.from('{"alg":"none"}').toString('base64url');
  const payload = Buffer.from(JSON.stringify({ sub: userId, exp: expires })).toString('base64url');
  return {
    access_token: `${header}.${payload}.mock`,
    refresh_token: 'mock-refresh',
    expires_in: 3600,
    expires_at: expires,
    token_type: 'bearer',
    user: {
      id: userId,
      is_anonymous: true,
      aud: 'authenticated',
      role: 'authenticated',
      app_metadata: {},
      user_metadata: {},
      created_at: new Date().toISOString(),
    },
  };
}

async function startStaticServer(rootDir) {
  const resolvedRoot = path.resolve(rootDir);
  if (!existsSync(resolvedRoot) || !existsSync(path.join(resolvedRoot, 'mobile', 'index.html'))) {
    throw new Error(
      `Static export directory is invalid or missing /mobile/index.html: ${resolvedRoot}. Run build first (${RECOMMENDED_BUILD_COMMAND}).`,
    );
  }

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://127.0.0.1');
      const requested = decodeURIComponent(url.pathname);
      if (requested.includes('\0')) {
        res.writeHead(403).end();
        return;
      }
      let file = path.resolve(resolvedRoot, `.${requested}`);
      if (file !== resolvedRoot && !file.startsWith(`${resolvedRoot}${path.sep}`)) {
        res.writeHead(403).end();
        return;
      }
      const info = await stat(file);
      if (info.isDirectory()) {
        file = path.join(file, 'index.html');
      }
      const data = await readFile(file);
      const ext = path.extname(file).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': 'no-store',
        'Content-Length': data.length,
      });
      res.end(data);
    } catch {
      res.writeHead(404).end('Not found');
    }
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('Failed to bind local static HTTP server');
  }

  return {
    root: resolvedRoot,
    origin: `http://127.0.0.1:${address.port}`,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}

function isMockedAuthOrIdentifyUrl(url) {
  if (url.pathname === '/auth/v1/signup') return true;
  if (url.pathname.endsWith('/capabilities')) return true;
  if (url.pathname.endsWith('/identify')) return true;
  if (url.hostname === 'supabase.co' || url.hostname.endsWith('.supabase.co')) return true;
  return false;
}

/**
 * Tracks Playwright requests so any unmocked external request that escapes route abort
 * is counted in counters.externalRequestsSent, while blocked ones stay at 0.
 * @param {{ origin: string; counters: { externalRequestsSent: number; blockedExternalCount: number; blockedOrigins: Record<string, number> } }} params
 */
export function createExternalRequestMonitor({ origin, counters }) {
  const abortedRequests = new WeakSet();
  const mockedRequests = new WeakSet();

  const classify = (rawUrl) => {
    let url;
    try {
      url = new URL(rawUrl);
    } catch {
      return { kind: 'external-unmocked', origin: 'invalid-url' };
    }
    if (url.protocol === 'data:' || url.protocol === 'blob:' || url.protocol === 'about:') {
      return { kind: 'internal', origin: url.origin };
    }
    if (url.origin === origin) {
      return { kind: 'internal', origin: url.origin };
    }
    if (isMockedAuthOrIdentifyUrl(url)) {
      return { kind: 'mocked', origin: url.origin };
    }
    return { kind: 'external-unmocked', origin: url.origin };
  };

  const trackIfLeaked = (request) => {
    if (abortedRequests.has(request) || mockedRequests.has(request)) return;
    if (classify(request.url()).kind === 'external-unmocked') {
      counters.externalRequestsSent += 1;
    }
  };

  return {
    classify,
    markBlocked(request, originKey) {
      abortedRequests.add(request);
      counters.blockedExternalCount += 1;
      counters.blockedOrigins[originKey] = (counters.blockedOrigins[originKey] || 0) + 1;
    },
    unmarkBlocked(request) {
      abortedRequests.delete(request);
    },
    markMocked(request) {
      mockedRequests.add(request);
    },
    onRequestFinished(request) {
      trackIfLeaked(request);
    },
    onRequestFailed(request) {
      const errorText = request.failure?.()?.errorText || '';
      if (errorText === 'net::ERR_BLOCKED_BY_CLIENT' && abortedRequests.has(request)) return;
      trackIfLeaked(request);
    },
  };
}

function createUnconfiguredError(buildLabel, buildRoot) {
  return new Error(
    `[${buildLabel}] 정적 빌드(${buildRoot})에 온라인 식별 연결(NEXT_PUBLIC_IDENTIFY_URL / NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)이 설정되지 않았습니다. 아래 환경변수로 다시 빌드한 뒤 실행하세요:\n  ${RECOMMENDED_BUILD_COMMAND}`,
  );
}

async function pollLatestTelemetry(page, timeoutMs = 1000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() <= deadline) {
    const entries = await page
      .evaluate(() => (Array.isArray(window.__natureLensSpeedTelemetry) ? window.__natureLensSpeedTelemetry : []))
      .catch(() => []);
    if (entries.length > 0) {
      return entries[entries.length - 1];
    }
    await sleep(25);
  }
  return null;
}

async function runSingleScenario({
  browser,
  origin,
  buildRoot,
  buildLabel,
  scenario,
  repeat,
  order,
  photoPath,
  counters,
}) {
  const profile = SCENARIO_PROFILES[scenario];
  if (!profile) {
    throw new Error(`Unsupported scenario: ${scenario}`);
  }

  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
    serviceWorkers: 'block',
    locale: 'ko-KR',
  });

  const pendingCleanup = [];
  const guestSession = makeMockGuestSession();
  const networkMonitor = createExternalRequestMonitor({ origin, counters });

  context.on('requestfinished', (request) => networkMonitor.onRequestFinished(request));
  context.on('requestfailed', (request) => networkMonitor.onRequestFailed(request));

  await context.route('**/*', async (route) => {
    const request = route.request();
    const info = networkMonitor.classify(request.url());

    if (info.kind === 'internal') {
      await route.continue().catch(() => {});
      return;
    }

    if (info.kind === 'external-unmocked') {
      networkMonitor.markBlocked(request, info.origin);
      try {
        await route.abort('blockedbyclient');
      } catch {
        networkMonitor.unmarkBlocked(request);
      }
      return;
    }

    networkMonitor.markMocked(request);
    const url = new URL(request.url());

    if (request.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: CORS_HEADERS }).catch(() => {});
      return;
    }

    if (url.pathname === '/auth/v1/signup') {
      await route
        .fulfill({
          status: 200,
          headers: CORS_HEADERS,
          contentType: 'application/json',
          body: JSON.stringify(guestSession),
        })
        .catch(() => {});
      return;
    }

    if (url.pathname === '/auth/v1/user') {
      await route
        .fulfill({
          status: 200,
          headers: CORS_HEADERS,
          contentType: 'application/json',
          body: JSON.stringify(guestSession.user),
        })
        .catch(() => {});
      return;
    }

    if (url.pathname.endsWith('/capabilities')) {
      await route
        .fulfill({
          status: 200,
          headers: CORS_HEADERS,
          contentType: 'application/json',
          body: JSON.stringify({
            groups: ['plant', 'insect'],
            policyUrl: 'https://example.org/privacy',
          }),
        })
        .catch(() => {});
      return;
    }

    if (url.pathname.endsWith('/identify')) {
      if (profile.kind === 'candidates') {
        await sleep(profile.delayMs);
        await route
          .fulfill({
            status: 200,
            headers: CORS_HEADERS,
            contentType: 'application/json',
            body: JSON.stringify(MOCK_CANDIDATE_PAYLOAD),
          })
          .catch(() => {});
        return;
      }

      if (profile.kind === 'error-429') {
        await sleep(profile.delayMs);
        await route
          .fulfill({
            status: 429,
            headers: CORS_HEADERS,
            contentType: 'application/json',
            body: JSON.stringify({ error: 'quota' }),
          })
          .catch(() => {});
        return;
      }

      if (profile.kind === 'timeout-auto') {
        await new Promise((resolve) => {
          pendingCleanup.push(async () => {
            await route.abort('aborted').catch(() => {});
            resolve();
          });
        });
        return;
      }
    }

    // Any remaining mocked *.supabase.co auth/rest read/write endpoints
    await route
      .fulfill({
        status: 200,
        headers: CORS_HEADERS,
        contentType: 'application/json',
        body: JSON.stringify([]),
      })
      .catch(() => {});
  });

  const page = await context.newPage();

  try {
    if (profile.kind === 'timeout-auto') {
      await page.clock.install();
    }

    await page.goto(`${origin}/mobile/`, { waitUntil: 'load' });
    await page.getByRole('button', { name: '촬영', exact: true }).click();
    await page.getByLabel('앨범 사진 선택').setInputFiles(photoPath);

    const consentButton = page.getByRole('button', { name: '인물과 개인정보가 없는 사진이며, 사진을 식별 서비스에 보내 분석하는 데 동의합니다', exact: true });
    await consentButton.waitFor({ state: 'visible', timeout: 10_000 });
    await consentButton.click();

    const startButton = page.getByRole('button', { name: '가입 없이 바로 확인하기' });
    await startButton.waitFor({ state: 'visible', timeout: 10_000 });
    if (await startButton.isDisabled()) {
      throw createUnconfiguredError(buildLabel, buildRoot);
    }

    const unconfiguredBanner = page.getByText(UNCONFIGURED_TEXT, { exact: false });

    if (profile.kind === 'timeout-auto') {
      const pageStartMs = await page.evaluate(() => performance.now());
      const wallT0 = performance.now();
      await startButton.click();

      const cancelButton = page.getByRole('button', { name: '대기 취소' });
      for (let step = 0; step < 40; step += 1) {
        if (await unconfiguredBanner.isVisible().catch(() => false)) {
          throw createUnconfiguredError(buildLabel, buildRoot);
        }
        if (await cancelButton.isVisible().catch(() => false)) {
          break;
        }
        await page.clock.runFor(50);
      }

      if (await unconfiguredBanner.isVisible().catch(() => false)) {
        throw createUnconfiguredError(buildLabel, buildRoot);
      }

      const timeoutUi = page
        .getByText(/지금은 식별을 사용할 수 없어요|응답 시간이 길어|응답이 늦어 요청을 중단했어요/)
        .first();

      // Advance first to 25.5s to detect 25s fetch timeout in baseline builds, then to >30.5s.
      await page.clock.runFor(25_500);
      await page.clock.runFor(200);

      let reached25s = await timeoutUi.isVisible().catch(() => false);
      if (!reached25s) {
        await page.clock.runFor(5_000);
        await page.clock.runFor(200);
      }

      const terminated = await timeoutUi.isVisible().catch(() => false);
      let telemetry = null;
      if (terminated) {
        for (let attempt = 0; attempt < 5; attempt += 1) {
          telemetry = await page
            .evaluate(() => {
              const list = window.__natureLensSpeedTelemetry;
              return Array.isArray(list) && list.length > 0 ? list[list.length - 1] : null;
            })
            .catch(() => null);
          if (telemetry) break;
          await page.clock.runFor(50);
        }
      }

      const pageEndMs = await page.evaluate(() => performance.now());
      const virtualElapsedMs = roundMs(pageEndMs - pageStartMs);
      const wallClockElapsedMs = roundMs(performance.now() - wallT0);

      if (terminated) {
        return {
          scenario,
          buildLabel,
          repeat,
          order,
          outcome: 'timeout',
          reason: reached25s ? 'fetch_timeout_25s' : 'timeout',
          externalElapsedMs: virtualElapsedMs,
          wallClockElapsedMs,
          telemetry,
        };
      }

      return {
        scenario,
        buildLabel,
        repeat,
        order,
        outcome: 'unavailable',
        reason: 'timeout_not_terminated_under_clock_30500ms',
        externalElapsedMs: virtualElapsedMs,
        wallClockElapsedMs,
        note: '30,500ms 가상 시계 점프 후에도 자동 종결 UI에 도달하지 않음 (JS 30s hardTimeout 미구현 또는 AbortSignal.timeout 미연동)',
        telemetry,
      };
    }

    // Standard non-clock scenarios: candidates or error-429
    const targetLocator =
      profile.kind === 'error-429'
        ? page
            .getByText(
              /오늘의 이름 찾기 한도에 도달했어요|현재 이용 한도에 도달했어요|지금은 식별을 사용할 수 없어요/,
            )
            .first()
        : page.getByRole('button', { name: /이름을 미확정 초안에 반영/ }).first();

    const t0 = performance.now();
    await startButton.click();

    let completed = false;
    const targetPromise = targetLocator.waitFor({ state: 'visible', timeout: 15_000 }).then(() => {
      completed = true;
    });
    const unconfiguredPromise = unconfiguredBanner
      .waitFor({ state: 'visible', timeout: 15_000 })
      .then(() => {
        if (!completed) {
          throw createUnconfiguredError(buildLabel, buildRoot);
        }
      })
      .catch((error) => {
        if (completed) return;
        if (error instanceof Error && error.message.includes('정적 빌드')) throw error;
      });

    await Promise.race([targetPromise, unconfiguredPromise]);
    if (!completed) {
      await targetPromise;
    }
    const t1 = performance.now();
    const externalElapsedMs = roundMs(t1 - t0);

    const telemetry = await pollLatestTelemetry(page, 1000);

    return {
      scenario,
      buildLabel,
      repeat,
      order,
      outcome: profile.kind === 'error-429' ? 'unavailable' : 'candidates',
      ...(profile.kind === 'error-429' ? { reason: 'quota' } : {}),
      externalElapsedMs,
      telemetry,
    };
  } finally {
    while (pendingCleanup.length > 0) {
      const fn = pendingCleanup.pop();
      await fn();
    }
    await context.close().catch(() => {});
  }
}

/**
 * Executes the isolated A/B speed measurement against static build root(s).
 * @param {SpeedCliOptions} options
 */
export async function runSpeedMeasurement(options) {
  const scriptDir = path.dirname(fileURLToPath(import.meta.url));
  const projectRoot = path.resolve(scriptDir, '..');
  const photoPath = path.join(projectRoot, 'public', 'icon-192.png');
  if (!existsSync(photoPath)) {
    throw new Error(`Synthetic fixture photo not found: ${photoPath}`);
  }

  const candidateServer = await startStaticServer(options.root);
  const baselineServer = options.baselineRoot ? await startStaticServer(options.baselineRoot) : null;

  const counters = {
    externalRequestsSent: 0,
    blockedExternalCount: 0,
    blockedOrigins: /** @type {Record<string, number>} */ ({}),
  };

  /** @type {SpeedSample[]} */
  const candidateSamples = [];
  /** @type {SpeedSample[]} */
  const baselineSamples = [];

  let browser;
  try {
    browser = await chromium.launch({
      headless: true,
      ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
        ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH }
        : {}),
    });

    for (const scenario of options.scenarios) {
      for (let repeatIndex = 0; repeatIndex < options.repeats; repeatIndex += 1) {
        const repeat = repeatIndex + 1;
        if (!baselineServer) {
          const sample = await runSingleScenario({
            browser,
            origin: candidateServer.origin,
            buildRoot: candidateServer.root,
            buildLabel: 'candidate',
            scenario,
            repeat,
            order: 'A-only',
            photoPath,
            counters,
          });
          candidateSamples.push(sample);
        } else if (repeatIndex % 2 === 0) {
          // A/B
          const cand = await runSingleScenario({
            browser,
            origin: candidateServer.origin,
            buildRoot: candidateServer.root,
            buildLabel: 'candidate',
            scenario,
            repeat,
            order: 'A/B',
            photoPath,
            counters,
          });
          candidateSamples.push(cand);

          const base = await runSingleScenario({
            browser,
            origin: baselineServer.origin,
            buildRoot: baselineServer.root,
            buildLabel: 'baseline',
            scenario,
            repeat,
            order: 'A/B',
            photoPath,
            counters,
          });
          baselineSamples.push(base);
        } else {
          // B/A
          const base = await runSingleScenario({
            browser,
            origin: baselineServer.origin,
            buildRoot: baselineServer.root,
            buildLabel: 'baseline',
            scenario,
            repeat,
            order: 'B/A',
            photoPath,
            counters,
          });
          baselineSamples.push(base);

          const cand = await runSingleScenario({
            browser,
            origin: candidateServer.origin,
            buildRoot: candidateServer.root,
            buildLabel: 'candidate',
            scenario,
            repeat,
            order: 'B/A',
            photoPath,
            counters,
          });
          candidateSamples.push(cand);
        }
      }
    }

    const candidateSummary = summarizeSamples(candidateSamples);
    const baselineSummary = baselineServer ? summarizeSamples(baselineSamples) : null;
    const comparison = compareSpeedCohorts(candidateSummary, baselineSummary);

    const report = {
      generatedAt: new Date().toISOString(),
      options: {
        root: candidateServer.root,
        baselineRoot: baselineServer ? baselineServer.root : null,
        output: path.resolve(options.output),
        repeats: options.repeats,
        scenarios: options.scenarios,
      },
      methodology: {
        verificationTier:
          'Local Mock Verification (synthetic photo & mocked gateway; NOT live provider p95)',
        externalRequestsSent: counters.externalRequestsSent,
        blockedExternalCount: counters.blockedExternalCount,
        blockedOrigins: counters.blockedOrigins,
        browser: 'Chromium headless',
        browserVersion: browser.version(),
        viewport: { width: 390, height: 844 },
        locale: 'ko-KR',
        serviceWorkers: 'blocked',
        fixture: 'public/icon-192.png (synthetic local upload; zero external bytes sent)',
        measurementDifference:
          'baseline(5128e78)은 Playwright 외부 클릭→버튼/상태 가시 시각만 측정하며 window.__natureLensSpeedTelemetry가 없는 반면, candidate 빌드는 외부 시각 + 내부 단조 시계 단계 분해(window.__natureLensSpeedTelemetry)를 이중 수집함.',
      },
      samples: {
        candidate: candidateSamples,
        baseline: baselineServer ? baselineSamples : [],
      },
      summaries: {
        candidate: candidateSummary,
        baseline: baselineSummary,
      },
      comparison,
    };

    const resolvedOutput = path.resolve(options.output);
    await mkdir(path.dirname(resolvedOutput), { recursive: true });
    await writeFile(resolvedOutput, JSON.stringify(report, null, 2));

    return report;
  } finally {
    if (browser) await browser.close().catch(() => {});
    await candidateServer.close();
    if (baselineServer) await baselineServer.close();
  }
}

async function main() {
  const options = parseSpeedCliArgs(process.argv.slice(2));
  const report = await runSpeedMeasurement(options);
  const formatMs = (value) => (typeof value === 'number' && Number.isFinite(value) ? `${value}ms` : 'n/a');
  console.log(`Speed A/B report written to: ${report.options.output}`);
  console.log(`Verification tier: ${report.methodology.verificationTier}`);
  console.log(`External requests sent: ${report.methodology.externalRequestsSent}`);
  for (const [scenario, row] of Object.entries(report.comparison.scenarios)) {
    const cP50 = formatMs(row.candidate?.p50ExternalMs);
    const bP50 = formatMs(row.baseline?.p50ExternalMs);
    const delta = formatMs(row.deltaP50ExternalMs);
    console.log(
      `- ${scenario}: candidate p50=${cP50}, baseline p50=${bP50}, delta=${delta}`,
    );
  }
}

function isExecutedDirectly() {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return import.meta.url === pathToFileURL(realpathSync(entry)).href;
  } catch {
    return import.meta.url === pathToFileURL(path.resolve(entry)).href;
  }
}

if (isExecutedDirectly()) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.stack || error.message : String(error));
    process.exitCode = 1;
  });
}
