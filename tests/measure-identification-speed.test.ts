import { describe, expect, it } from 'vitest';
import {
  compareSpeedCohorts,
  nearestRankPercentile,
  parseSpeedCliArgs,
  summarizeSamples,
  type SpeedSample,
} from '../scripts/measure-identification-speed.mjs';

function makeTelemetry(overrides: {
  saveOrReadyMs?: number;
  authMs?: number;
  preparePhotoMs?: number;
  requestMs?: number;
  paintMs?: number;
  totalToVisibleMs?: number;
  outcome?: 'candidates' | 'abstain' | 'unavailable' | 'cancelled' | 'timeout';
} = {}) {
  const saveOrReadyMs = overrides.saveOrReadyMs ?? 15;
  const authMs = overrides.authMs ?? 30;
  const preparePhotoMs = overrides.preparePhotoMs ?? 20;
  const requestMs = overrides.requestMs ?? 120;
  const paintMs = overrides.paintMs ?? 25;
  const totalToVisibleMs =
    overrides.totalToVisibleMs ??
    saveOrReadyMs + authMs + preparePhotoMs + requestMs + paintMs;
  return {
    attemptId: '11111111-1111-4111-8111-111111111111',
    entryPath: 'quick_capture' as const,
    mode: 'external' as const,
    taxonGroup: 'plant' as const,
    outcome: overrides.outcome ?? ('candidates' as const),
    tabVisible: true,
    visibleInViewport: true,
    durations: {
      saveOrReadyMs,
      authMs,
      preparePhotoMs,
      requestMs,
      paintMs,
      totalToVisibleMs,
    },
  };
}

describe('parseSpeedCliArgs', () => {
  it('returns default options when argv is empty', () => {
    expect(parseSpeedCliArgs([])).toEqual({
      root: 'out',
      baselineRoot: null,
      output: '/tmp/nature-lens-speed-ab.json',
      repeats: 3,
      scenarios: [
        'warm-120ms',
        'slow-mobile-900ms',
        'server-cold-2500ms',
        'error-429',
        'timeout-auto',
      ],
    });
  });

  it('parses all supported options including --flag=value and comma-separated scenarios', () => {
    expect(
      parseSpeedCliArgs([
        '--root',
        '.research/mvp-integration/out',
        '--baseline-root=.research/app-baseline/out',
        '--output',
        '/tmp/custom-speed.json',
        '--repeats',
        '5',
        '--scenarios',
        'warm-120ms, error-429,timeout-auto',
      ]),
    ).toEqual({
      root: '.research/mvp-integration/out',
      baselineRoot: '.research/app-baseline/out',
      output: '/tmp/custom-speed.json',
      repeats: 5,
      scenarios: ['warm-120ms', 'error-429', 'timeout-auto'],
    });
  });

  it('throws explicit errors on missing values, invalid repeats, unknown options, or unknown scenarios', () => {
    expect(() => parseSpeedCliArgs(['--root'])).toThrow();
    expect(() => parseSpeedCliArgs(['--root', '--repeats', '2'])).toThrow();
    expect(() => parseSpeedCliArgs(['--repeats', '0'])).toThrow();
    expect(() => parseSpeedCliArgs(['--repeats', '-2'])).toThrow();
    expect(() => parseSpeedCliArgs(['--repeats', '1.5'])).toThrow();
    expect(() => parseSpeedCliArgs(['--repeats', 'abc'])).toThrow();
    expect(() => parseSpeedCliArgs(['--unknown', 'value'])).toThrow();
    expect(() => parseSpeedCliArgs(['positional'])).toThrow();
    expect(() => parseSpeedCliArgs(['--scenarios', ''])).toThrow();
    expect(() => parseSpeedCliArgs(['--scenarios', 'warm-120ms,not-a-scenario'])).toThrow();
  });
});

describe('nearestRankPercentile', () => {
  it('returns null for empty or non-finite-only arrays', () => {
    expect(nearestRankPercentile([], 50)).toBeNull();
    expect(nearestRankPercentile([Number.NaN, Number.POSITIVE_INFINITY, -Infinity], 95)).toBeNull();
  });

  it('computes exact nearest-rank percentiles on unsorted arrays', () => {
    expect(nearestRankPercentile([42], 50)).toBe(42);
    expect(nearestRankPercentile([42], 95)).toBe(42);
    expect(nearestRankPercentile([400, 100, 300, 200], 50)).toBe(200);
    expect(nearestRankPercentile([400, 100, 300, 200], 95)).toBe(400);

    const oneToTwenty = Array.from({ length: 20 }, (_, idx) => 20 - idx);
    expect(nearestRankPercentile(oneToTwenty, 50)).toBe(10);
    expect(nearestRankPercentile(oneToTwenty, 95)).toBe(19);
  });

  it('throws on invalid percentile values', () => {
    expect(() => nearestRankPercentile([10, 20], 0)).toThrow();
    expect(() => nearestRankPercentile([10, 20], -10)).toThrow();
    expect(() => nearestRankPercentile([10, 20], 101)).toThrow();
    expect(() => nearestRankPercentile([10, 20], Number.NaN)).toThrow();
  });
});

describe('summarizeSamples', () => {
  it('strictly separates candidates, abstain, unavailable, timeout, and cancelled denominators', () => {
    const samples: SpeedSample[] = [
      {
        scenario: 'warm-120ms',
        buildLabel: 'candidate',
        outcome: 'candidates',
        externalElapsedMs: 250,
        telemetry: makeTelemetry({
          saveOrReadyMs: 10,
          authMs: 20,
          preparePhotoMs: 15,
          requestMs: 120,
          paintMs: 25,
          totalToVisibleMs: 190,
        }),
      },
      {
        scenario: 'slow-mobile-900ms',
        buildLabel: 'candidate',
        outcome: 'candidates',
        externalElapsedMs: 1100,
        telemetry: makeTelemetry({
          saveOrReadyMs: 20,
          authMs: 40,
          preparePhotoMs: 30,
          requestMs: 900,
          paintMs: 40,
          totalToVisibleMs: 1030,
        }),
      },
      {
        scenario: 'server-cold-2500ms',
        buildLabel: 'candidate',
        outcome: 'candidates',
        externalElapsedMs: 13_500, // > 12s candidate: excluded from within12s numerator, included in candidates latency
        telemetry: makeTelemetry({
          saveOrReadyMs: 30,
          authMs: 60,
          preparePhotoMs: 45,
          requestMs: 13_200,
          paintMs: 55,
          totalToVisibleMs: 13_390,
        }),
      },
      {
        scenario: 'warm-120ms',
        buildLabel: 'candidate',
        outcome: 'abstain',
        externalElapsedMs: 300, // <= 12s abstain: included in within12s numerator, excluded from error & candidate latency
        telemetry: makeTelemetry({ outcome: 'abstain', totalToVisibleMs: 280 }),
      },
      {
        scenario: 'error-429',
        buildLabel: 'candidate',
        outcome: 'unavailable',
        externalElapsedMs: 100, // fast error: must NOT enter candidate latency or within12s numerator
        telemetry: makeTelemetry({ outcome: 'unavailable', totalToVisibleMs: 95 }),
      },
      {
        scenario: 'timeout-auto',
        buildLabel: 'candidate',
        outcome: 'timeout',
        externalElapsedMs: 30_050,
        telemetry: makeTelemetry({ outcome: 'timeout', totalToVisibleMs: 30_020 }),
      },
      {
        scenario: 'warm-120ms',
        buildLabel: 'candidate',
        outcome: 'cancelled',
        externalElapsedMs: 400, // cancelled: excluded from validClicks denominator
        telemetry: makeTelemetry({ outcome: 'cancelled', totalToVisibleMs: 380 }),
      },
    ];

    const summary = summarizeSamples(samples);

    expect(summary.total).toBe(7);
    expect(summary.cancelledCount).toBe(1);
    expect(summary.validClicks).toBe(6);
    expect(summary.abstainCount).toBe(1);
    expect(summary.unavailableCount).toBe(1);
    expect(summary.timeoutCount).toBe(1);

    // Only the 3 candidate successes contribute to latency percentiles & stage medians.
    expect(summary.candidates).toEqual({
      count: 3,
      p50ExternalMs: 1100,
      p95ExternalMs: 13_500,
      minExternalMs: 250,
      maxExternalMs: 13_500,
      p50TelemetryMs: 1030,
      p95TelemetryMs: 13_390,
      durations: {
        saveOrReadyMs: 20,
        authMs: 40,
        preparePhotoMs: 30,
        requestMs: 900,
        paintMs: 40,
      },
    });

    // technicalErrorRate = (1 unavailable + 1 timeout) / 6 validClicks
    expect(summary.technicalErrorRate).toBeCloseTo(2 / 6, 6);
    // within12sRate = (2 candidates <= 12s + 1 abstain <= 12s) / 6 validClicks
    expect(summary.within12sRate).toBeCloseTo(3 / 6, 6);

    // Per-scenario breakdown preserves strict separation.
    expect(summary.byScenario['warm-120ms'].validClicks).toBe(2);
    expect(summary.byScenario['warm-120ms'].cancelledCount).toBe(1);
    expect(summary.byScenario['warm-120ms'].candidates.count).toBe(1);
    expect(summary.byScenario['warm-120ms'].candidates.p50ExternalMs).toBe(250);
    expect(summary.byScenario['warm-120ms'].abstainCount).toBe(1);
    expect(summary.byScenario['warm-120ms'].within12sRate).toBe(1);

    expect(summary.byScenario['error-429'].candidates.count).toBe(0);
    expect(summary.byScenario['error-429'].candidates.p50ExternalMs).toBeNull();
    expect(summary.byScenario['error-429'].abstainCount).toBe(0);
    expect(summary.byScenario['error-429'].unavailableCount).toBe(1);
    expect(summary.byScenario['error-429'].technicalErrorRate).toBe(1);
    expect(summary.byScenario['error-429'].within12sRate).toBe(0);
  });

  it('handles empty or all-cancelled sample lists safely', () => {
    const empty = summarizeSamples([]);
    expect(empty.validClicks).toBe(0);
    expect(empty.candidates.count).toBe(0);
    expect(empty.candidates.p50ExternalMs).toBeNull();
    expect(empty.technicalErrorRate).toBe(0);
    expect(empty.within12sRate).toBe(0);

    const allCancelled = summarizeSamples([
      {
        scenario: 'warm-120ms',
        buildLabel: 'baseline',
        outcome: 'cancelled',
        externalElapsedMs: 120,
      },
    ]);
    expect(allCancelled.total).toBe(1);
    expect(allCancelled.validClicks).toBe(0);
    expect(allCancelled.cancelledCount).toBe(1);
    expect(allCancelled.technicalErrorRate).toBe(0);
    expect(allCancelled.within12sRate).toBe(0);
  });
});

describe('compareSpeedCohorts', () => {
  it('computes per-scenario p50/p95 differences (candidate - baseline) and overall deltas', () => {
    const candidateSummary = summarizeSamples([
      {
        scenario: 'warm-120ms',
        buildLabel: 'candidate',
        outcome: 'candidates',
        externalElapsedMs: 240,
        telemetry: makeTelemetry({ totalToVisibleMs: 210 }),
      },
      {
        scenario: 'slow-mobile-900ms',
        buildLabel: 'candidate',
        outcome: 'candidates',
        externalElapsedMs: 1120,
        telemetry: makeTelemetry({ requestMs: 900, totalToVisibleMs: 1050 }),
      },
      {
        scenario: 'error-429',
        buildLabel: 'candidate',
        outcome: 'unavailable',
        externalElapsedMs: 95,
      },
    ]);

    const baselineSummary = summarizeSamples([
      {
        scenario: 'warm-120ms',
        buildLabel: 'baseline',
        outcome: 'candidates',
        externalElapsedMs: 310,
      },
      {
        scenario: 'slow-mobile-900ms',
        buildLabel: 'baseline',
        outcome: 'candidates',
        externalElapsedMs: 1020,
      },
      {
        scenario: 'error-429',
        buildLabel: 'baseline',
        outcome: 'unavailable',
        externalElapsedMs: 110,
      },
    ]);

    const comparison = compareSpeedCohorts(candidateSummary, baselineSummary);
    expect(comparison.hasBaseline).toBe(true);
    expect(comparison.scenarios['warm-120ms'].deltaP50ExternalMs).toBe(-70);
    expect(comparison.scenarios['slow-mobile-900ms'].deltaP50ExternalMs).toBe(100);
    expect(comparison.scenarios['error-429'].deltaP50ExternalMs).toBeNull();
    expect(comparison.overall.deltaP50ExternalMs).toBe(-70);
    expect(comparison.overall.deltaP95ExternalMs).toBe(100);
    expect(comparison.overall.deltaTechnicalErrorRate).toBe(0);
  });

  it('supports candidate-only reports when baselineSummary is null', () => {
    const candidateSummary = summarizeSamples([
      {
        scenario: 'warm-120ms',
        buildLabel: 'candidate',
        outcome: 'candidates',
        externalElapsedMs: 200,
      },
    ]);

    const comparison = compareSpeedCohorts(candidateSummary, null);
    expect(comparison.hasBaseline).toBe(false);
    expect(comparison.scenarios['warm-120ms'].baseline).toBeNull();
    expect(comparison.scenarios['warm-120ms'].deltaP50ExternalMs).toBeNull();
    expect(comparison.overall.baselineP50ExternalMs).toBeNull();
    expect(comparison.overall.deltaP50ExternalMs).toBeNull();
  });
});
