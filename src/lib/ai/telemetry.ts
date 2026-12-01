import { z } from 'zod';

const MAX_TELEMETRY_RECORDS = 50;

export const DEFAULT_HARD_TIMEOUT_MS = 30_000;

export const TIMEOUT_GUIDANCE_MESSAGE =
  '30초가 지나 연결을 자동으로 마쳤어요. 사진과 초안은 그대로 보존했고 이름을 직접 적어 수동 저장할 수 있어요. 이미 전송된 요청이 있다면 다시 시도할 때 중복 처리될 수 있으니 필요할 때만 다시 식별하기에서 직접 다시 시도해 주세요.';

export const FETCH_TIMEOUT_GUIDANCE_MESSAGE =
  '응답 시간이 길어 연결을 자동으로 마쳤어요. 사진과 초안은 그대로 보존했고 이름을 직접 적어 수동 저장할 수 있어요. 이미 전송된 요청이 있다면 다시 시도할 때 중복 처리될 수 있으니 필요할 때만 다시 식별하기에서 직접 다시 시도해 주세요.';

export type ClassifiedIdentificationError = {
  reason: 'timeout' | 'unauthorized' | 'quota' | 'not_configured' | 'invalid_response' | 'network';
  outcome: 'timeout' | 'unavailable';
  message: string;
};

export function classifyIdentificationError(error: unknown): ClassifiedIdentificationError {
  if (error instanceof Error) {
    if (error.name === 'TimeoutError') {
      return { reason: 'timeout', outcome: 'timeout', message: FETCH_TIMEOUT_GUIDANCE_MESSAGE };
    }
    if (error.message.includes('로그인')) {
      return {
        reason: 'unauthorized',
        outcome: 'unavailable',
        message: '식별 연결을 확인하지 못했어요. 다시 시도해 주세요.',
      };
    }
    if (error.message.includes('한도')) {
      return { reason: 'quota', outcome: 'unavailable', message: error.message };
    }
    if (error.message.includes('준비되지')) {
      return { reason: 'not_configured', outcome: 'unavailable', message: error.message };
    }
    if (error.name === 'ZodError') {
      return { reason: 'invalid_response', outcome: 'unavailable', message: error.message };
    }
    return { reason: 'network', outcome: 'unavailable', message: error.message };
  }
  return { reason: 'network', outcome: 'unavailable', message: '연결하지 못했어요.' };
}

const nonNegativeDuration = z.number().finite().nonnegative();

export const attemptDurationsSchema = z
  .object({
    saveOrReadyMs: nonNegativeDuration,
    authMs: nonNegativeDuration,
    preparePhotoMs: nonNegativeDuration,
    requestMs: nonNegativeDuration,
    paintMs: nonNegativeDuration,
    totalToVisibleMs: nonNegativeDuration,
  })
  .strict();

export const attemptTelemetrySchema = z
  .object({
    attemptId: z.uuid(),
    entryPath: z.enum(['quick_capture', 'saved_record']),
    mode: z.enum(['external', 'local']),
    taxonGroup: z.enum(['plant', 'insect']),
    outcome: z.enum(['candidates', 'abstain', 'unavailable', 'cancelled', 'timeout']),
    reason: z.string().trim().min(1).max(120).optional(),
    tabVisible: z.boolean(),
    visibleInViewport: z.boolean(),
    durations: attemptDurationsSchema,
  })
  .strict();

export type AttemptTelemetry = z.infer<typeof attemptTelemetrySchema>;

export type VisiblePaintResult = {
  visibleInViewport: boolean;
  tabVisible: boolean;
  paintMs: number;
};

declare global {
  interface Window {
    __natureLensSpeedTelemetry?: AttemptTelemetry[];
  }
}

const telemetryBuffer: AttemptTelemetry[] = [];

export function monotonicNow(): number {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

export function roundDurationMs(ms: number): number {
  if (!Number.isFinite(ms) || ms <= 0) return 0;
  return Math.round(ms * 100) / 100;
}

function cloneEntry(entry: AttemptTelemetry): AttemptTelemetry {
  return {
    ...entry,
    durations: { ...entry.durations },
  };
}

function syncWindowSnapshot(): void {
  if (typeof window !== 'undefined') {
    window.__natureLensSpeedTelemetry = telemetryBuffer.map(cloneEntry);
  }
}

function waitNextFrame(): Promise<void> {
  if (typeof requestAnimationFrame !== 'function') {
    return Promise.resolve();
  }
  if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
      resolve();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState !== 'visible') {
        finish();
      }
    };
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', onVisibilityChange);
    }
    requestAnimationFrame(() => finish());
  });
}

/** Waits for two animation frames after React updates, then inspects tab and viewport visibility. */
export async function measureVisiblePaint(
  getTarget: () => HTMLElement | null,
): Promise<VisiblePaintResult> {
  const startedAt = monotonicNow();
  await waitNextFrame();
  await waitNextFrame();
  const paintMs = roundDurationMs(monotonicNow() - startedAt);
  const tabVisible = typeof document !== 'undefined' && document.visibilityState === 'visible';
  const target = getTarget();
  let visibleInViewport = false;

  if (tabVisible && target && typeof window !== 'undefined') {
    const rect = target.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    visibleInViewport =
      viewportWidth > 0 &&
      viewportHeight > 0 &&
      rect.width > 0 &&
      rect.height > 0 &&
      rect.bottom > 0 &&
      rect.right > 0 &&
      rect.top < viewportHeight &&
      rect.left < viewportWidth;
  }

  return { visibleInViewport, tabVisible, paintMs };
}

/** Validates and stores an attempt telemetry sample in the 50-entry ring buffer without PII. */
export function recordAttemptTelemetry(entry: AttemptTelemetry): AttemptTelemetry {
  const parsed = attemptTelemetrySchema.parse(entry);
  const stored = cloneEntry(parsed);
  telemetryBuffer.push(stored);
  if (telemetryBuffer.length > MAX_TELEMETRY_RECORDS) {
    telemetryBuffer.splice(0, telemetryBuffer.length - MAX_TELEMETRY_RECORDS);
  }
  syncWindowSnapshot();
  return cloneEntry(stored);
}

export function getSpeedTelemetrySnapshot(): AttemptTelemetry[] {
  return telemetryBuffer.map(cloneEntry);
}

export function clearSpeedTelemetry(): void {
  telemetryBuffer.length = 0;
  syncWindowSnapshot();
}

if (typeof window !== 'undefined' && !Array.isArray(window.__natureLensSpeedTelemetry)) {
  window.__natureLensSpeedTelemetry = [];
}
