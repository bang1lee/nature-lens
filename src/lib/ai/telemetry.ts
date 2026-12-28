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
    if (error.name === 'TimeoutError' || error.name === 'SlowServerError') {
      return { reason: 'timeout', outcome: 'timeout', message: FETCH_TIMEOUT_GUIDANCE_MESSAGE };
    }
    const status = 'status' in error && typeof (error as { status?: unknown }).status === 'number'
      ? (error as { status: number }).status
      : null;
    if (status === 401) {
      return {
        reason: 'unauthorized',
        outcome: 'unavailable',
        message: '식별 연결을 확인하지 못했어요. 다시 시도해 주세요.',
      };
    }
    if (status === 403) {
      return { reason: 'unauthorized', outcome: 'unavailable', message: error.message };
    }
    if (status === 429) {
      return { reason: 'quota', outcome: 'unavailable', message: error.message };
    }
    if (status === 503) {
      return { reason: 'not_configured', outcome: 'unavailable', message: error.message };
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

export type AttemptStage = 'auth' | 'prepare' | 'request';

export type AttemptTrackerCallbacks = {
  onBusyChange: (busy: boolean) => void;
  onSlow: () => void;
  onTimeout: () => void;
};

export type StartAttemptParams = {
  clickedAt: number;
  entryPath: AttemptTelemetry['entryPath'];
  mode: AttemptTelemetry['mode'];
  taxonGroup: AttemptTelemetry['taxonGroup'];
  hardTimeoutMs: number;
};

export type AttemptHandle = {
  signal: AbortSignal;
  isFlightValid: () => boolean;
  isCommitValid: () => boolean;
  advanceStage: (stage: 'prepare' | 'request') => void;
  markNetworkSettled: () => boolean;
  schedulePaint: (outcome: AttemptTelemetry['outcome'], reason?: string) => Promise<void>;
  failWithError: (
    error: unknown,
  ) => { classified: ClassifiedIdentificationError; paintDone: Promise<void> } | null;
  releaseLock: () => void;
  markCompleted: () => void;
  dispose: () => void;
};

export type AttemptTracker = {
  mount: () => void;
  unmount: () => void;
  handleRecordChanged: () => void;
  cancelActive: (reason: string) => boolean;
  flushPaint: (getTarget: () => HTMLElement | null) => void;
  beginAttempt: (params: StartAttemptParams) => AttemptHandle;
};

/** Records an immediate unavailable/offline telemetry entry when identification cannot start offline. */
export function recordOfflineAttemptTelemetry(params: {
  clickedAt: number;
  entryPath: AttemptTelemetry['entryPath'];
  mode: AttemptTelemetry['mode'];
  taxonGroup: AttemptTelemetry['taxonGroup'];
}): AttemptTelemetry {
  const elapsed = roundDurationMs(monotonicNow() - params.clickedAt);
  return recordAttemptTelemetry({
    attemptId: crypto.randomUUID(),
    entryPath: params.entryPath,
    mode: params.mode,
    taxonGroup: params.taxonGroup,
    outcome: 'unavailable',
    reason: 'offline',
    tabVisible: typeof document !== 'undefined' && document.visibilityState === 'visible',
    visibleInViewport: false,
    durations: {
      saveOrReadyMs: elapsed,
      authMs: 0,
      preparePhotoMs: 0,
      requestMs: 0,
      paintMs: 0,
      totalToVisibleMs: elapsed,
    },
  });
}

/**
 * Coordinates attempt generation guards, timers, stage durations, visible-paint
 * measurement, and cancellation safety across network settlement and local persistence.
 */
export function createAttemptTracker(callbacks: AttemptTrackerCallbacks): AttemptTracker {
  let mounted = true;
  let seq = 0;
  let activeAttempt: { cancel: (reason: string) => boolean } | null = null;
  let pendingPaint: {
    seq: number;
    paintStartedAt: number;
    finalize: (paint: VisiblePaintResult, visibleAt: number) => void;
    done: () => void;
  } | null = null;

  const discardPendingPaint = () => {
    pendingPaint?.done();
    pendingPaint = null;
  };

  const cancelActive = (reason: string): boolean => {
    discardPendingPaint();
    if (activeAttempt) {
      return activeAttempt.cancel(reason);
    }
    seq += 1;
    callbacks.onBusyChange(false);
    return false;
  };

  return {
    mount() {
      mounted = true;
    },
    unmount() {
      mounted = false;
      cancelActive('unmounted');
    },
    handleRecordChanged() {
      cancelActive('record_changed');
    },
    cancelActive,
    flushPaint(getTarget) {
      const pending = pendingPaint;
      if (!pending) return;
      pendingPaint = null;
      const { seq: targetSeq, paintStartedAt, finalize, done } = pending;
      void measureVisiblePaint(getTarget).then((paint) => {
        try {
          if (!mounted || seq !== targetSeq) return;
          const finishedAt = monotonicNow();
          finalize({ ...paint, paintMs: roundDurationMs(finishedAt - paintStartedAt) }, finishedAt);
        } finally {
          done();
        }
      });
    },
    beginAttempt(params) {
      discardPendingPaint();
      const attemptSeq = ++seq;
      const controller = new AbortController();
      const attemptId = crypto.randomUUID();
      const identifyStartedAt = monotonicNow();
      const saveOrReadyMs = roundDurationMs(identifyStartedAt - params.clickedAt);

      let authMs = 0;
      let preparePhotoMs = 0;
      let requestMs = 0;
      let stage: AttemptStage | 'done' = 'auth';
      let stageStartedAt = identifyStartedAt;
      let networkSettled = false;
      let completed = false;
      let lockReleased = false;
      let telemetryRecorded = false;
      let slowTimer: ReturnType<typeof setTimeout> | undefined;
      let hardTimer: ReturnType<typeof setTimeout> | undefined;

      const clearTimers = () => {
        if (slowTimer !== undefined) {
          clearTimeout(slowTimer);
          slowTimer = undefined;
        }
        if (hardTimer !== undefined) {
          clearTimeout(hardTimer);
          hardTimer = undefined;
        }
      };

      const finalizeStageDuration = () => {
        if (stage === 'done') return;
        const elapsed = roundDurationMs(monotonicNow() - stageStartedAt);
        if (stage === 'auth') authMs = elapsed;
        else if (stage === 'prepare') preparePhotoMs = elapsed;
        else if (stage === 'request') requestMs = elapsed;
        stage = 'done';
      };

      const isFlightValid = () =>
        mounted && seq === attemptSeq && !controller.signal.aborted && !networkSettled && !completed;

      const isCommitValid = () => mounted && seq === attemptSeq && !completed;

      const internal = {
        cancel(reason: string): boolean {
          if (completed) return false;
          completed = true;
          networkSettled = true;
          clearTimers();
          finalizeStageDuration();
          if (seq <= attemptSeq) seq = attemptSeq + 1;
          discardPendingPaint();
          controller.abort();
          releaseLock();
          const tabVisible = typeof document !== 'undefined' && document.visibilityState === 'visible';
          recordTerminal(
            'cancelled',
            reason,
            { visibleInViewport: false, tabVisible, paintMs: 0 },
            monotonicNow(),
          );
          return true;
        },
      };

      const releaseLock = () => {
        if (lockReleased) return;
        lockReleased = true;
        if (activeAttempt === internal) activeAttempt = null;
        callbacks.onBusyChange(false);
      };

      const recordTerminal = (
        outcome: AttemptTelemetry['outcome'],
        reason: string | undefined,
        paint: VisiblePaintResult,
        visibleAt: number,
      ) => {
        if (telemetryRecorded) return;
        telemetryRecorded = true;
        recordAttemptTelemetry({
          attemptId,
          entryPath: params.entryPath,
          mode: params.mode,
          taxonGroup: params.taxonGroup,
          outcome,
          ...(reason ? { reason } : {}),
          tabVisible: paint.tabVisible,
          visibleInViewport: paint.visibleInViewport,
          durations: {
            saveOrReadyMs,
            authMs,
            preparePhotoMs,
            requestMs,
            paintMs: paint.paintMs,
            totalToVisibleMs: roundDurationMs(visibleAt - params.clickedAt),
          },
        });
      };

      const schedulePaint = (
        targetSeq: number,
        outcome: AttemptTelemetry['outcome'],
        reason?: string,
      ): Promise<void> => {
        discardPendingPaint();
        let resolvePaint!: () => void;
        const paintDone = new Promise<void>((resolve) => {
          resolvePaint = resolve;
        });
        pendingPaint = {
          seq: targetSeq,
          paintStartedAt: monotonicNow(),
          finalize: (paint, visibleAt) => recordTerminal(outcome, reason, paint, visibleAt),
          done: resolvePaint,
        };
        return paintDone;
      };

      activeAttempt = internal;
      callbacks.onBusyChange(true);

      // The free identification host sleeps when idle; say so instead of looking stuck.
      slowTimer = setTimeout(() => {
        if (isFlightValid()) callbacks.onSlow();
      }, 8000);

      hardTimer = setTimeout(() => {
        if (!isFlightValid()) return;
        networkSettled = true;
        clearTimers();
        finalizeStageDuration();
        const postTimeoutSeq = ++seq;
        controller.abort();
        releaseLock();
        const paintDone = schedulePaint(postTimeoutSeq, 'timeout', 'timeout');
        callbacks.onTimeout();
        void paintDone.then(() => {
          completed = true;
        });
      }, Math.max(1, params.hardTimeoutMs));

      return {
        signal: controller.signal,
        isFlightValid,
        isCommitValid,
        advanceStage(nextStage) {
          finalizeStageDuration();
          stage = nextStage;
          stageStartedAt = monotonicNow();
        },
        markNetworkSettled() {
          if (!isFlightValid()) return false;
          networkSettled = true;
          clearTimers();
          finalizeStageDuration();
          return true;
        },
        schedulePaint(outcome, reason) {
          return schedulePaint(attemptSeq, outcome, reason);
        },
        failWithError(error) {
          if (!isFlightValid()) return null;
          networkSettled = true;
          clearTimers();
          finalizeStageDuration();
          const classified = classifyIdentificationError(error);
          releaseLock();
          const paintDone = schedulePaint(attemptSeq, classified.outcome, classified.reason);
          return { classified, paintDone };
        },
        releaseLock,
        markCompleted() {
          completed = true;
          clearTimers();
          releaseLock();
        },
        dispose() {
          clearTimers();
          if (seq === attemptSeq) {
            completed = true;
            releaseLock();
          }
        },
      };
    },
  };
}
