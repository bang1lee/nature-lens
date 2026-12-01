import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import {
  attemptTelemetrySchema,
  clearSpeedTelemetry,
  createAttemptTracker,
  getSpeedTelemetrySnapshot,
  measureVisiblePaint,
  recordAttemptTelemetry,
  type AttemptTelemetry,
} from '../src/lib/ai/telemetry';
import { identificationResultSchema } from '../src/lib/ai/contract';
import type { Observation } from '../src/lib/domain';

// --- Mock external side-effect modules for IdentificationPanel & QuickCapture unit tests ---
const mocks = vi.hoisted(() => ({
  getSupabase: vi.fn(),
  getOrCreateGuestSession: vi.fn(),
  checkIdentificationService: vi.fn(),
  requestIdentification: vi.fn(),
  requestLocalIdentification: vi.fn(),
  preparePhoto: vi.fn(),
  saveObservation: vi.fn(),
  readLibrary: vi.fn(),
}));

vi.mock('../src/lib/cloud/config', () => ({
  cloudConfig: { enabled: true, url: 'https://mock.supabase.co', key: 'sb_publishable_test_abcdefghijklmnop' },
}));
vi.mock('../src/lib/cloud/client', () => ({
  getSupabase: mocks.getSupabase,
}));
vi.mock('../src/lib/cloud/guest-session', () => ({
  getOrCreateGuestSession: mocks.getOrCreateGuestSession,
}));
vi.mock('../src/lib/ai/readiness', () => ({
  checkIdentificationService: mocks.checkIdentificationService,
}));
vi.mock('../src/lib/ai/client', () => ({
  identificationEndpoint: 'http://127.0.0.1:8787',
  requestIdentification: mocks.requestIdentification,
}));
vi.mock('../src/lib/ai/local-client', () => ({
  isLocalApp: () => false,
  localEndpoint: 'http://127.0.0.1:8788',
  localCapabilitySchema: { parse: (v: unknown) => v },
  requestLocalIdentification: mocks.requestLocalIdentification,
}));
vi.mock('../src/lib/image', () => ({
  preparePhoto: mocks.preparePhoto,
}));
vi.mock('../src/lib/storage', () => ({
  saveObservation: mocks.saveObservation,
  readLibrary: mocks.readLibrary,
}));
vi.mock('../src/components/mobile/DiscoveryPanel', () => ({
  default: () => React.createElement('div', { 'data-testid': 'mock-discovery' }),
}));
vi.mock('../src/components/mobile/ExpertRequest', () => ({
  default: () => React.createElement('div', { 'data-testid': 'mock-expert' }),
}));
vi.mock('../src/components/mobile/BetaPhotos', () => ({
  BetaPublish: () => React.createElement('div', { 'data-testid': 'mock-beta-publish' }),
}));
vi.mock('../src/components/mobile/WebCamera', () => ({
  default: ({ onCapture }: { onCapture: (photo: string) => void }) =>
    React.createElement(
      'button',
      { type: 'button', onClick: () => onCapture('data:image/jpeg;base64,Y2FtZXJh') },
      '모의 촬영',
    ),
}));

// --- Minimal Node DOM harness for React 19 createRoot ---
interface FakeElement {
  nodeType: number;
  tagName: string;
  nodeName: string;
  ownerDocument: FakeDocument;
  namespaceURI: string;
  style: Record<string, string>;
  children: FakeElement[];
  childNodes: FakeElement[];
  firstChild: FakeElement | null;
  lastChild: FakeElement | null;
  parentNode: FakeElement | null;
  nextSibling: FakeElement | null;
  previousSibling: FakeElement | null;
  textContent: string;
  nodeValue: string;
  checked: boolean;
  defaultChecked?: boolean;
  selected?: boolean;
  defaultSelected?: boolean;
  options: FakeElement[];
  disabled: boolean;
  value: string;
  type: string;
  _listeners: Map<string, Array<(ev: unknown) => void>>;
  _rect: { width: number; height: number; top: number; left: number; right: number; bottom: number };
  setAttribute: (k: string, v: string) => void;
  getAttribute: (k: string) => string | null;
  removeAttribute: (k: string) => void;
  hasAttribute: (k: string) => boolean;
  appendChild: (c: FakeElement) => FakeElement;
  insertBefore: (c: FakeElement, ref: FakeElement | null) => FakeElement;
  removeChild: (c: FakeElement) => FakeElement;
  addEventListener: (t: string, fn: (ev: unknown) => void) => void;
  removeEventListener: (t: string, fn: (ev: unknown) => void) => void;
  dispatchEvent: (e: Record<string, unknown>) => boolean;
  focus: () => void;
  scrollIntoView: () => void;
  getBoundingClientRect: () => { width: number; height: number; top: number; left: number; right: number; bottom: number };
  matches: (selector: string) => boolean;
}

interface FakeDocument {
  nodeType: number;
  visibilityState: 'visible' | 'hidden';
  activeElement: FakeElement | null;
  documentElement: FakeElement;
  defaultView: unknown;
  HTMLIFrameElement: unknown;
  createElement: (tag: string) => FakeElement;
  createElementNS: (_ns: string, tag: string) => FakeElement;
  createTextNode: (t: string) => FakeElement;
  createComment: () => FakeElement;
  addEventListener: () => void;
  removeEventListener: () => void;
}

function createFakeDom(initialRect = { width: 320, height: 180, top: 60, left: 20, right: 340, bottom: 240 }) {
  const win: Record<string, unknown> = {
    innerWidth: 390,
    innerHeight: 844,
    addEventListener() {},
    removeEventListener() {},
    scrollTo() {},
    location: { hostname: 'example.com' },
    HTMLIFrameElement: function HTMLIFrameElement() {},
    HTMLElement: function HTMLElement() {},
  };

  function makeNode(tag: string, doc: FakeDocument): FakeElement {
    const listeners = new Map<string, Array<(ev: unknown) => void>>();
    const children: FakeElement[] = [];
    const attrs = new Map<string, string>();
    const node: FakeElement = {
      nodeType: tag === '#text' ? 3 : tag === '#comment' ? 8 : 1,
      tagName: tag.toUpperCase(),
      nodeName: tag.toUpperCase(),
      ownerDocument: doc,
      namespaceURI: 'http://www.w3.org/1999/xhtml',
      style: {},
      children,
      childNodes: children,
      get firstChild() {
        return children[0] ?? null;
      },
      get lastChild() {
        return children[children.length - 1] ?? null;
      },
      parentNode: null,
      get nextSibling() {
        if (!node.parentNode) return null;
        const idx = node.parentNode.children.indexOf(node);
        return node.parentNode.children[idx + 1] ?? null;
      },
      get previousSibling() {
        if (!node.parentNode) return null;
        const idx = node.parentNode.children.indexOf(node);
        return node.parentNode.children[idx - 1] ?? null;
      },
      get textContent() {
        return node.nodeType === 3 ? node.nodeValue : children.map((c) => c.textContent).join('');
      },
      set textContent(v: string) {
        children.length = 0;
        if (v !== '') {
          const t = doc.createTextNode(String(v));
          t.parentNode = node;
          children.push(t);
        }
      },
      nodeValue: '',
      checked: false,
      defaultChecked: false,
      selected: false,
      defaultSelected: false,
      get options() {
        return children;
      },
      disabled: false,
      value: '',
      type: '',
      _listeners: listeners,
      _rect: { ...initialRect },
      setAttribute(k, v) {
        attrs.set(k, String(v));
        if (k === 'disabled') node.disabled = true;
      },
      getAttribute(k) {
        return attrs.get(k) ?? null;
      },
      removeAttribute(k) {
        attrs.delete(k);
        if (k === 'disabled') node.disabled = false;
      },
      hasAttribute(k) {
        return attrs.has(k);
      },
      appendChild(c) {
        c.parentNode = node;
        children.push(c);
        return c;
      },
      insertBefore(c, ref) {
        c.parentNode = node;
        const idx = ref ? children.indexOf(ref) : -1;
        if (idx >= 0) children.splice(idx, 0, c);
        else children.push(c);
        return c;
      },
      removeChild(c) {
        const idx = children.indexOf(c);
        if (idx >= 0) children.splice(idx, 1);
        c.parentNode = null;
        return c;
      },
      addEventListener(t, fn) {
        const list = listeners.get(t) ?? [];
        list.push(fn);
        listeners.set(t, list);
      },
      removeEventListener(t, fn) {
        const list = listeners.get(t);
        if (list) listeners.set(t, list.filter((x) => x !== fn));
      },
      dispatchEvent(e) {
        const event: Record<string, unknown> = {
          ...e,
          target: node,
          preventDefault() {},
          stopPropagation() {
            this._stopped = true;
          },
        };
        let cur: FakeElement | null = node;
        while (cur && !event._stopped) {
          event.currentTarget = cur;
          for (const fn of [...(cur._listeners.get(String(e.type)) ?? [])]) {
            fn(event);
          }
          cur = cur.parentNode;
        }
        return true;
      },
      focus() {
        doc.activeElement = node;
      },
      scrollIntoView() {},
      getBoundingClientRect() {
        return { ...node._rect };
      },
      matches() {
        return false;
      },
    };
    return node;
  }

  const doc: FakeDocument = {
    nodeType: 9,
    visibilityState: 'visible',
    activeElement: null,
    documentElement: null as unknown as FakeElement,
    defaultView: win,
    HTMLIFrameElement: win.HTMLIFrameElement,
    createElement(tag) {
      return makeNode(tag, doc);
    },
    createElementNS(_ns, tag) {
      return makeNode(tag, doc);
    },
    createTextNode(t) {
      const n = makeNode('#text', doc);
      n.nodeValue = String(t);
      return n;
    },
    createComment() {
      return makeNode('#comment', doc);
    },
    addEventListener() {},
    removeEventListener() {},
  };
  doc.documentElement = makeNode('html', doc);
  const container = doc.createElement('div');
  doc.documentElement.appendChild(container);
  return { win, doc, container };
}

function findNodes(root: FakeElement, predicate: (el: FakeElement) => boolean): FakeElement[] {
  const found: FakeElement[] = [];
  if (predicate(root)) found.push(root);
  for (const child of root.children) {
    found.push(...findNodes(child, predicate));
  }
  return found;
}

function findButtonByText(root: FakeElement, label: string): FakeElement {
  const buttons = findNodes(
    root,
    (el) => el.tagName === 'BUTTON' && el.textContent.includes(label),
  );
  if (!buttons.length) {
    throw new Error(`Button containing "${label}" not found in: ${root.textContent}`);
  }
  return buttons[0];
}

function findCheckboxes(root: FakeElement): FakeElement[] {
  return findNodes(
    root,
    (el) => el.tagName === 'INPUT' && (el.type === 'checkbox' || el.getAttribute('type') === 'checkbox'),
  );
}

function makeTelemetry(overrides: Partial<AttemptTelemetry> = {}): AttemptTelemetry {
  return {
    attemptId: '11111111-1111-4111-8111-111111111111',
    entryPath: 'quick_capture',
    mode: 'external',
    taxonGroup: 'plant',
    outcome: 'candidates',
    tabVisible: true,
    visibleInViewport: true,
    durations: {
      saveOrReadyMs: 12,
      authMs: 45,
      preparePhotoMs: 18,
      requestMs: 120,
      paintMs: 32,
      totalToVisibleMs: 227,
    },
    ...overrides,
  };
}

function makeObservation(overrides: Partial<Observation> = {}): Observation {
  return {
    id: 'obs-1',
    title: '오늘 만난 자연',
    species: '',
    scientificName: '',
    date: '2026-12-01',
    notes: '공원에서 촬영',
    habitat: '',
    protection: 'unknown',
    consent: false,
    noPeople: false,
    aiAssisted: false,
    status: 'draft',
    sessionId: null,
    photo: 'data:image/jpeg;base64,ZmFrZXBob3Rv',
    demo: false,
    updatedAt: '2026-12-01T00:00:00.000Z',
    taxonGroup: 'plant',
    ...overrides,
  };
}

describe('attemptTelemetrySchema and PII guard', () => {
  it('accepts valid telemetry across entry paths, modes, groups, and outcomes', () => {
    const validCases: AttemptTelemetry[] = [
      makeTelemetry(),
      makeTelemetry({
        attemptId: '22222222-2222-4222-8222-222222222222',
        entryPath: 'saved_record',
        mode: 'local',
        taxonGroup: 'insect',
        outcome: 'abstain',
        reason: 'provider_no_match',
      }),
      makeTelemetry({ outcome: 'unavailable', reason: 'quota', visibleInViewport: false }),
      makeTelemetry({ outcome: 'cancelled', reason: 'user_cancelled', visibleInViewport: false }),
      makeTelemetry({ outcome: 'timeout', reason: 'timeout', visibleInViewport: false }),
    ];

    for (const item of validCases) {
      expect(attemptTelemetrySchema.parse(item)).toEqual(item);
    }
  });

  it('rejects PII and unknown keys via .strict() on root and durations', () => {
    const forbiddenFields: Record<string, unknown>[] = [
      { photo: 'data:image/jpeg;base64,abc' },
      { photoData: 'abc' },
      { latitude: 37.5 },
      { longitude: 127.0 },
      { coords: { lat: 37.5, lng: 127.0 } },
      { token: 'jwt-secret' },
      { access_token: 'jwt-secret' },
      { fileName: 'secret.jpg' },
      { filename: 'secret.jpg' },
      { requestBody: '{}' },
      { body: '{}' },
      { notes: '우리 집 앞 공원' },
      { memo: '개인 메모' },
    ];

    for (const extra of forbiddenFields) {
      const candidate = { ...makeTelemetry(), ...extra };
      expect(attemptTelemetrySchema.safeParse(candidate).success).toBe(false);
    }

    const withExtraDuration = {
      ...makeTelemetry(),
      durations: { ...makeTelemetry().durations, extraMs: 10 },
    };
    expect(attemptTelemetrySchema.safeParse(withExtraDuration).success).toBe(false);
  });

  it('rejects negative or non-finite durations and invalid enum/uuid values', () => {
    expect(
      attemptTelemetrySchema.safeParse({
        ...makeTelemetry(),
        attemptId: 'not-a-uuid',
      }).success,
    ).toBe(false);

    expect(
      attemptTelemetrySchema.safeParse({
        ...makeTelemetry(),
        durations: { ...makeTelemetry().durations, requestMs: -1 },
      }).success,
    ).toBe(false);

    expect(
      attemptTelemetrySchema.safeParse({
        ...makeTelemetry(),
        durations: { ...makeTelemetry().durations, paintMs: Number.NaN },
      }).success,
    ).toBe(false);
  });
});

describe('speed telemetry store and window snapshot', () => {
  const originalWindow = globalThis.window;

  beforeEach(() => {
    clearSpeedTelemetry();
    vi.stubGlobal('window', { innerWidth: 390, innerHeight: 844 });
  });

  afterEach(() => {
    clearSpeedTelemetry();
    if (originalWindow === undefined) {
      vi.unstubAllGlobals();
    } else {
      vi.stubGlobal('window', originalWindow);
    }
  });

  it('retains only the latest 50 attempts and mirrors snapshot onto window.__natureLensSpeedTelemetry', () => {
    for (let i = 0; i < 55; i += 1) {
      const hex = i.toString(16).padStart(12, '0');
      recordAttemptTelemetry(
        makeTelemetry({
          attemptId: `00000000-0000-4000-8000-${hex}`,
          durations: {
            saveOrReadyMs: i,
            authMs: 1,
            preparePhotoMs: 2,
            requestMs: 3,
            paintMs: 4,
            totalToVisibleMs: i + 10,
          },
        }),
      );
    }

    const snapshot = getSpeedTelemetrySnapshot();
    expect(snapshot).toHaveLength(50);
    expect(snapshot[0]?.durations.saveOrReadyMs).toBe(5);
    expect(snapshot[49]?.durations.saveOrReadyMs).toBe(54);
    expect(window.__natureLensSpeedTelemetry).toEqual(snapshot);

    snapshot[0].durations.saveOrReadyMs = 9999;
    expect(getSpeedTelemetrySnapshot()[0]?.durations.saveOrReadyMs).toBe(5);

    clearSpeedTelemetry();
    expect(getSpeedTelemetrySnapshot()).toEqual([]);
    expect(window.__natureLensSpeedTelemetry).toEqual([]);
  });

  it('refuses to record objects containing forbidden PII fields', () => {
    expect(() =>
      recordAttemptTelemetry({
        ...makeTelemetry(),
        photo: 'data:image/jpeg;base64,secret',
      } as unknown as AttemptTelemetry),
    ).toThrow();
    expect(getSpeedTelemetrySnapshot()).toEqual([]);
  });
});

describe('measureVisiblePaint', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('waits for double requestAnimationFrame and reports visibleInViewport when inside viewport', async () => {
    let rafCount = 0;
    let tick = 100;
    vi.stubGlobal('performance', { now: () => tick });
    vi.stubGlobal('window', { innerWidth: 390, innerHeight: 844 });
    vi.stubGlobal('document', { visibilityState: 'visible' });
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      rafCount += 1;
      tick += 16;
      queueMicrotask(() => cb(tick));
      return rafCount;
    });

    const target = {
      getBoundingClientRect: () => ({
        width: 320,
        height: 180,
        top: 120,
        left: 20,
        right: 340,
        bottom: 300,
      }),
    } as unknown as HTMLElement;

    const result = await measureVisiblePaint(() => (rafCount >= 2 ? target : null));
    expect(rafCount).toBe(2);
    expect(result.tabVisible).toBe(true);
    expect(result.visibleInViewport).toBe(true);
    expect(result.paintMs).toBe(32);
  });

  it('marks visibleInViewport false when target is outside viewport or zero-sized or null', async () => {
    vi.stubGlobal('window', { innerWidth: 390, innerHeight: 844 });
    vi.stubGlobal('document', { visibilityState: 'visible' });
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      queueMicrotask(() => cb(0));
      return 1;
    });

    const offscreen = {
      getBoundingClientRect: () => ({
        width: 300,
        height: 100,
        top: 900,
        left: 0,
        right: 300,
        bottom: 1000,
      }),
    } as unknown as HTMLElement;
    expect(await measureVisiblePaint(() => offscreen)).toMatchObject({
      tabVisible: true,
      visibleInViewport: false,
    });

    const zeroSized = {
      getBoundingClientRect: () => ({
        width: 0,
        height: 100,
        top: 10,
        left: 10,
        right: 10,
        bottom: 110,
      }),
    } as unknown as HTMLElement;
    expect(await measureVisiblePaint(() => zeroSized)).toMatchObject({
      tabVisible: true,
      visibleInViewport: false,
    });

    expect(await measureVisiblePaint(() => null)).toMatchObject({
      tabVisible: true,
      visibleInViewport: false,
    });
  });

  it('separates background tab completions without hanging on paused requestAnimationFrame', async () => {
    vi.stubGlobal('window', { innerWidth: 390, innerHeight: 844 });
    vi.stubGlobal('document', { visibilityState: 'hidden' });
    const neverCalledRaf = vi.fn();
    vi.stubGlobal('requestAnimationFrame', neverCalledRaf);

    const visibleRect = {
      getBoundingClientRect: () => ({
        width: 320,
        height: 180,
        top: 100,
        left: 20,
        right: 340,
        bottom: 280,
      }),
    } as unknown as HTMLElement;

    const result = await measureVisiblePaint(() => visibleRect);
    expect(result.tabVisible).toBe(false);
    expect(result.visibleInViewport).toBe(false);
    expect(result.paintMs).toBeGreaterThanOrEqual(0);
    expect(neverCalledRaf).not.toHaveBeenCalled();
  });

  it('safely falls back when requestAnimationFrame is unavailable', async () => {
    vi.stubGlobal('window', { innerWidth: 390, innerHeight: 844 });
    vi.stubGlobal('document', { visibilityState: 'visible' });
    vi.stubGlobal('requestAnimationFrame', undefined);

    const target = {
      getBoundingClientRect: () => ({
        width: 200,
        height: 100,
        top: 50,
        left: 10,
        right: 210,
        bottom: 150,
      }),
    } as unknown as HTMLElement;

    const result = await measureVisiblePaint(() => target);
    expect(result.tabVisible).toBe(true);
    expect(result.visibleInViewport).toBe(true);
    expect(result.paintMs).toBeGreaterThanOrEqual(0);
  });
});

describe('IdentificationPanel telemetry, hard timeout, and generation guard', () => {
  let root: Root | null = null;
  let container!: FakeElement;
  let doc!: FakeDocument;

  beforeEach(() => {
    clearSpeedTelemetry();
    const dom = createFakeDom();
    doc = dom.doc;
    container = dom.container;
    vi.stubGlobal('window', dom.win);
    vi.stubGlobal('document', dom.doc);
    vi.stubGlobal('navigator', { onLine: true });
    vi.stubGlobal('HTMLElement', dom.win.HTMLElement);
    vi.stubGlobal('HTMLIFrameElement', dom.win.HTMLIFrameElement);
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('File', class FakeFile {});
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      setTimeout(() => cb(performance.now()), 0);
      return 1;
    });

    mocks.getSupabase.mockReset().mockResolvedValue({ id: 'mock-supabase' });
    mocks.getOrCreateGuestSession
      .mockReset()
      .mockResolvedValue({ client: {}, session: { access_token: 'guest-jwt' } });
    mocks.checkIdentificationService
      .mockReset()
      .mockResolvedValue({
        state: 'ready',
        groups: ['plant', 'insect'],
        policyUrl: 'https://example.org/privacy',
      });
    mocks.preparePhoto.mockReset().mockResolvedValue('data:image/jpeg;base64,cHJlcGFyZWQ=');
    mocks.saveObservation.mockReset().mockImplementation(async (rec: Observation) => ({
      ...rec,
      updatedAt: '2026-12-01T00:00:05.000Z',
    }));
    mocks.readLibrary.mockReset();
    mocks.requestIdentification.mockReset();
    mocks.requestLocalIdentification.mockReset();
  });

  afterEach(async () => {
    if (root) {
      await act(async () => {
        root?.unmount();
      });
      root = null;
    }
    clearSpeedTelemetry();
    vi.unstubAllGlobals();
  });

  it('auto-terminates at hardTimeoutMs (40ms), preserves photo/draft, records timeout telemetry, and forbids auto-retry', async () => {
    const IdentificationPanel = (await import('../src/components/mobile/IdentificationPanel')).default;
    let resolveLate!: (v: unknown) => void;
    let aborted = false;
    mocks.requestIdentification.mockImplementation(
      (_ep: string, _tok: string, _inp: unknown, signal: AbortSignal) =>
        new Promise((resolve) => {
          signal.addEventListener('abort', () => {
            aborted = true;
          });
          resolveLate = resolve;
        }),
    );

    const onApplied = vi.fn();
    const record = makeObservation();
    let pending = true;
    const startIntent = {
      isPending: () => pending,
      cancel: () => {
        pending = false;
      },
      consume: () => {
        if (!pending) return false;
        pending = false;
        return true;
      },
      startedAt: performance.now() - 25,
      entryPath: 'quick_capture' as const,
    };

    root = createRoot(container as unknown as HTMLElement);
    await act(async () => {
      root!.render(
        React.createElement(IdentificationPanel, {
          record,
          onApplied,
          startIntent,
          hardTimeoutMs: 40,
        }),
      );
    });

    await act(async () => {
      await new Promise((r) => setTimeout(r, 70));
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });

    expect(aborted).toBe(true);
    expect(container.textContent).toContain('지금은 식별을 사용할 수 없어요');
    expect(container.textContent).toContain('응답이 늦어 요청을 중단했어요');
    expect(container.textContent).toContain('보존');
    expect(container.textContent).toContain('중복');
    expect(container.textContent).toContain('다시 식별하기');
    expect(record.photo).toBe('data:image/jpeg;base64,ZmFrZXBob3Rv');
    expect(mocks.saveObservation).not.toHaveBeenCalled();
    expect(onApplied).not.toHaveBeenCalled();

    const snapshot = getSpeedTelemetrySnapshot();
    expect(snapshot).toHaveLength(1);
    expect(snapshot[0]).toMatchObject({
      entryPath: 'quick_capture',
      mode: 'external',
      taxonGroup: 'plant',
      outcome: 'timeout',
      reason: 'timeout',
      tabVisible: true,
      visibleInViewport: true,
    });
    expect(snapshot[0].durations.saveOrReadyMs).toBeGreaterThanOrEqual(15);

    // Must not auto-retry and must ignore late resolution after timeout.
    await act(async () => {
      resolveLate({
        state: 'candidates',
        provider: 'plantnet',
        modelVersion: 'mock',
        candidates: [{ scientificName: 'Acer palmatum', commonName: '단풍나무', score: 0.9 }],
        needsHumanReview: true,
      });
      await new Promise((r) => setTimeout(r, 60));
    });
    expect(mocks.requestIdentification).toHaveBeenCalledTimes(1);
    expect(container.textContent).not.toContain('단풍나무');
    expect(mocks.saveObservation).not.toHaveBeenCalled();
    expect(onApplied).not.toHaveBeenCalled();
  });

  it('ignores late response after manual cancellation without overwriting UI or storage', async () => {
    const IdentificationPanel = (await import('../src/components/mobile/IdentificationPanel')).default;
    let resolveLate!: (v: unknown) => void;
    mocks.requestIdentification.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveLate = resolve;
        }),
    );

    const onApplied = vi.fn();
    const record = makeObservation();
    root = createRoot(container as unknown as HTMLElement);
    await act(async () => {
      root!.render(
        React.createElement(IdentificationPanel, {
          record,
          onApplied,
          hardTimeoutMs: 5000,
        }),
      );
    });

    const checkboxes = findCheckboxes(container);
    expect(checkboxes).toHaveLength(2);
    await act(async () => {
      for (const cb of checkboxes) {
        cb.checked = true;
        cb.dispatchEvent({ type: 'click', bubbles: true });
      }
    });

    const startBtn = findButtonByText(container, '이름 후보 찾기');
    await act(async () => {
      startBtn.dispatchEvent({ type: 'click', bubbles: true });
      await new Promise((r) => setTimeout(r, 15));
    });

    const cancelBtn = findButtonByText(container, '대기 취소');
    await act(async () => {
      cancelBtn.dispatchEvent({ type: 'click', bubbles: true });
      await new Promise((r) => setTimeout(r, 10));
    });

    expect(container.textContent).toContain('대기를 취소했어요');
    expect(getSpeedTelemetrySnapshot()).toHaveLength(1);
    expect(getSpeedTelemetrySnapshot()[0]).toMatchObject({
      entryPath: 'saved_record',
      outcome: 'cancelled',
      reason: 'user_cancelled',
    });

    await act(async () => {
      resolveLate({
        state: 'candidates',
        provider: 'plantnet',
        modelVersion: 'mock',
        candidates: [{ scientificName: 'Acer palmatum', commonName: '단풍나무', score: 0.92 }],
        needsHumanReview: true,
      });
      await new Promise((r) => setTimeout(r, 30));
    });

    expect(container.textContent).not.toContain('단풍나무');
    expect(mocks.saveObservation).not.toHaveBeenCalled();
    expect(onApplied).not.toHaveBeenCalled();
    expect(getSpeedTelemetrySnapshot()).toHaveLength(1);
  });

  it('ignores late response when record.id or record.photo changes mid-flight', async () => {
    const IdentificationPanel = (await import('../src/components/mobile/IdentificationPanel')).default;
    let resolveLate!: (v: unknown) => void;
    mocks.requestIdentification.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveLate = resolve;
        }),
    );

    const onApplied = vi.fn();
    const record1 = makeObservation({ id: 'obs-1', photo: 'data:image/jpeg;base64,MQ==' });
    const record2 = makeObservation({ id: 'obs-2', photo: 'data:image/jpeg;base64,Mg==' });

    root = createRoot(container as unknown as HTMLElement);
    await act(async () => {
      root!.render(React.createElement(IdentificationPanel, { record: record1, onApplied }));
    });

    for (const cb of findCheckboxes(container)) {
      await act(async () => {
        cb.checked = true;
        cb.dispatchEvent({ type: 'click', bubbles: true });
      });
    }
    await act(async () => {
      findButtonByText(container, '이름 후보 찾기').dispatchEvent({ type: 'click', bubbles: true });
      await new Promise((r) => setTimeout(r, 10));
    });

    await act(async () => {
      root!.render(React.createElement(IdentificationPanel, { record: record2, onApplied }));
    });

    await act(async () => {
      resolveLate({
        state: 'candidates',
        provider: 'plantnet',
        modelVersion: 'mock',
        candidates: [{ scientificName: 'Pinus densiflora', commonName: '소나무', score: 0.88 }],
        needsHumanReview: true,
      });
      await new Promise((r) => setTimeout(r, 30));
    });

    expect(container.textContent).not.toContain('소나무');
    expect(mocks.saveObservation).not.toHaveBeenCalled();
    expect(onApplied).not.toHaveBeenCalled();
    expect(getSpeedTelemetrySnapshot().some((t) => t.outcome === 'cancelled' && t.reason === 'record_changed')).toBe(true);
  });

  it('records stage durations and visible paint for quick_capture candidates and separates quota into unavailable', async () => {
    const IdentificationPanel = (await import('../src/components/mobile/IdentificationPanel')).default;
    const savedUpdated = makeObservation({
      updatedAt: '2026-12-01T00:00:05.000Z',
      aiIdentification: {
        decision: {
          state: 'candidates',
          needsHumanReview: true,
          provenance: { provider: 'plantnet', modelVersion: 'mock', policyVersion: 'gateway-adapter-v1' },
          candidates: [
            {
              scientificName: 'Taraxacum officinale',
              koreanName: null,
              taxonId: null,
              rank: 'unknown',
              displayName: '민들레',
              score: 0.95,
              scoreMeaning: 'uncalibrated',
            },
          ],
        },
        analyzedAt: '2026-12-01T00:00:05.000Z',
        elapsedMs: 10,
      },
    });
    mocks.readLibrary.mockResolvedValue({ observations: [savedUpdated], collections: [] });
    mocks.requestIdentification
      .mockResolvedValueOnce({
        state: 'candidates',
        provider: 'plantnet',
        modelVersion: 'mock',
        candidates: [{ scientificName: 'Taraxacum officinale', commonName: '민들레', score: 0.95 }],
        needsHumanReview: true,
      })
      .mockRejectedValueOnce(new Error('오늘의 이름 찾기 한도에 도달했어요. 수동 기록은 계속할 수 있어요.'));

    const onApplied = vi.fn();
    let pending = true;
    const startIntent = {
      isPending: () => pending,
      cancel: () => {
        pending = false;
      },
      consume: () => {
        if (!pending) return false;
        pending = false;
        return true;
      },
      startedAt: performance.now() - 30,
      entryPath: 'quick_capture' as const,
    };

    root = createRoot(container as unknown as HTMLElement);
    await act(async () => {
      root!.render(
        React.createElement(IdentificationPanel, {
          record: makeObservation(),
          onApplied,
          startIntent,
        }),
      );
      await new Promise((r) => setTimeout(r, 20));
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });

    expect(container.textContent).toContain('민들레');
    expect(onApplied).toHaveBeenCalledTimes(1);
    const first = getSpeedTelemetrySnapshot()[0];
    expect(first).toMatchObject({
      entryPath: 'quick_capture',
      mode: 'external',
      taxonGroup: 'plant',
      outcome: 'candidates',
      tabVisible: true,
      visibleInViewport: true,
    });
    expect(first.durations.saveOrReadyMs).toBeGreaterThanOrEqual(20);
    expect(first.durations.totalToVisibleMs).toBeGreaterThanOrEqual(first.durations.saveOrReadyMs);
    expect(window.__natureLensSpeedTelemetry).toEqual(getSpeedTelemetrySnapshot());

    // Now test 429 quota error on saved_record retry path: must record unavailable/quota, never abstain.
    doc.visibilityState = 'hidden';
    await act(async () => {
      findButtonByText(container, '이름 후보 찾기').dispatchEvent({ type: 'click', bubbles: true });
      await new Promise((r) => setTimeout(r, 20));
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });

    const snapshot = getSpeedTelemetrySnapshot();
    expect(snapshot).toHaveLength(2);
    expect(snapshot[1]).toMatchObject({
      entryPath: 'saved_record',
      outcome: 'unavailable',
      reason: 'quota',
      tabVisible: false,
      visibleInViewport: false,
    });
    expect(container.textContent).toContain('한도');
  });

  it('ignores late response after component unmount and records cancelled(unmounted)', async () => {
    const IdentificationPanel = (await import('../src/components/mobile/IdentificationPanel')).default;
    let resolveLate!: (v: unknown) => void;
    mocks.requestIdentification.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveLate = resolve;
        }),
    );

    const onApplied = vi.fn();
    root = createRoot(container as unknown as HTMLElement);
    await act(async () => {
      root!.render(React.createElement(IdentificationPanel, { record: makeObservation(), onApplied }));
    });
    for (const cb of findCheckboxes(container)) {
      await act(async () => {
        cb.checked = true;
        cb.dispatchEvent({ type: 'click', bubbles: true });
      });
    }
    await act(async () => {
      findButtonByText(container, '이름 후보 찾기').dispatchEvent({ type: 'click', bubbles: true });
      await new Promise((r) => setTimeout(r, 10));
    });

    await act(async () => {
      root!.unmount();
    });
    root = null;

    await act(async () => {
      resolveLate({
        state: 'candidates',
        provider: 'plantnet',
        modelVersion: 'mock',
        candidates: [{ scientificName: 'Pinus densiflora', commonName: '소나무', score: 0.9 }],
        needsHumanReview: true,
      });
      await new Promise((r) => setTimeout(r, 30));
    });

    expect(mocks.saveObservation).not.toHaveBeenCalled();
    expect(onApplied).not.toHaveBeenCalled();
    expect(getSpeedTelemetrySnapshot()).toHaveLength(1);
    expect(getSpeedTelemetrySnapshot()[0]).toMatchObject({
      outcome: 'cancelled',
      reason: 'unmounted',
    });
  });

  it('QuickCapture captures clickedAt before saveObservation and forwards quick_capture startIntent', async () => {
    const QuickCapture = (await import('../src/components/mobile/QuickCapture')).default;
    mocks.saveObservation.mockImplementation(async (rec: Observation) => {
      await new Promise((r) => setTimeout(r, 25));
      return { ...rec, updatedAt: '2026-12-01T00:00:05.000Z' };
    });
    mocks.readLibrary.mockImplementation(async () => ({
      observations: [
        makeObservation({
          updatedAt: '2026-12-01T00:00:05.000Z',
          aiIdentification: {
            decision: {
              state: 'candidates',
              needsHumanReview: true,
              provenance: { provider: 'plantnet', modelVersion: 'mock', policyVersion: 'gateway-adapter-v1' },
              candidates: [
                {
                  scientificName: 'Taraxacum officinale',
                  koreanName: null,
                  taxonId: null,
                  rank: 'unknown',
                  displayName: '민들레',
                  score: 0.95,
                  scoreMeaning: 'uncalibrated',
                },
              ],
            },
            analyzedAt: '2026-12-01T00:00:05.000Z',
            elapsedMs: 10,
          },
        }),
      ],
      collections: [],
    }));
    mocks.requestIdentification.mockResolvedValue({
      state: 'candidates',
      provider: 'plantnet',
      modelVersion: 'mock',
      candidates: [{ scientificName: 'Taraxacum officinale', commonName: '민들레', score: 0.95 }],
      needsHumanReview: true,
    });

    root = createRoot(container as unknown as HTMLElement);
    await act(async () => {
      root!.render(
        React.createElement(QuickCapture, {
          onClose: vi.fn(),
          onSaved: vi.fn(),
        }),
      );
    });

    await act(async () => {
      findButtonByText(container, '모의 촬영').dispatchEvent({ type: 'click', bubbles: true });
    });
    for (const cb of findCheckboxes(container)) {
      await act(async () => {
        cb.checked = true;
        cb.dispatchEvent({ type: 'click', bubbles: true });
      });
    }
    await act(async () => {
      findButtonByText(container, '가입 없이 바로 확인하기').dispatchEvent({
        type: 'click',
        bubbles: true,
      });
      await new Promise((r) => setTimeout(r, 60));
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 60));
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });

    const snapshot = getSpeedTelemetrySnapshot();
    expect(snapshot).toHaveLength(1);
    expect(snapshot[0]).toMatchObject({
      entryPath: 'quick_capture',
      outcome: 'candidates',
    });
    expect(snapshot[0].durations.saveOrReadyMs).toBeGreaterThanOrEqual(20);
  });

  it('cancels an attempt cleanly even after network settlement while saveObservation is pending and blocks late onApplied', async () => {
    const IdentificationPanel = (await import('../src/components/mobile/IdentificationPanel')).default;
    let resolveSave!: (v: Observation) => void;
    mocks.saveObservation.mockImplementation(
      () =>
        new Promise<Observation>((resolve) => {
          resolveSave = resolve;
        }),
    );
    const savedUpdated = makeObservation({
      updatedAt: '2026-12-01T00:00:05.000Z',
      aiIdentification: {
        decision: {
          state: 'candidates',
          needsHumanReview: true,
          provenance: { provider: 'plantnet', modelVersion: 'mock', policyVersion: 'gateway-adapter-v1' },
          candidates: [
            {
              scientificName: 'Acer palmatum',
              koreanName: null,
              taxonId: null,
              rank: 'unknown',
              displayName: '단풍나무',
              score: 0.91,
              scoreMeaning: 'uncalibrated',
            },
          ],
        },
        analyzedAt: '2026-12-01T00:00:05.000Z',
        elapsedMs: 12,
      },
    });
    mocks.readLibrary.mockResolvedValue({ observations: [savedUpdated], collections: [] });
    mocks.requestIdentification.mockResolvedValue({
      state: 'candidates',
      provider: 'plantnet',
      modelVersion: 'mock',
      candidates: [{ scientificName: 'Acer palmatum', commonName: '단풍나무', score: 0.91 }],
      needsHumanReview: true,
    });

    const onApplied = vi.fn();
    const onBusyChange = vi.fn();
    const record = makeObservation();
    root = createRoot(container as unknown as HTMLElement);
    await act(async () => {
      root!.render(
        React.createElement(IdentificationPanel, {
          record,
          onApplied,
          onBusyChange,
          hardTimeoutMs: 5000,
        }),
      );
    });

    for (const cb of findCheckboxes(container)) {
      await act(async () => {
        cb.checked = true;
        cb.dispatchEvent({ type: 'click', bubbles: true });
      });
    }

    await act(async () => {
      findButtonByText(container, '이름 후보 찾기').dispatchEvent({ type: 'click', bubbles: true });
      await new Promise((r) => setTimeout(r, 20));
    });

    // At this point requestIdentification resolved and saveObservation is in flight.
    expect(mocks.saveObservation).toHaveBeenCalledTimes(1);
    const cancelBtn = findButtonByText(container, '대기 취소');
    await act(async () => {
      cancelBtn.dispatchEvent({ type: 'click', bubbles: true });
      await new Promise((r) => setTimeout(r, 10));
    });

    // UI lock must release immediately and cancelled telemetry must be recorded.
    expect(onBusyChange).toHaveBeenLastCalledWith(false);
    expect(findNodes(container, (el) => el.tagName === 'BUTTON' && el.textContent.includes('대기 취소'))).toHaveLength(0);
    expect(container.textContent).toContain('대기를 취소했어요');
    expect(getSpeedTelemetrySnapshot()).toHaveLength(1);
    expect(getSpeedTelemetrySnapshot()[0]).toMatchObject({
      entryPath: 'saved_record',
      outcome: 'cancelled',
      reason: 'user_cancelled',
    });

    // Late resolution of saveObservation/readLibrary must NOT apply results or overwrite UI.
    await act(async () => {
      resolveSave(savedUpdated);
      await new Promise((r) => setTimeout(r, 40));
    });

    expect(onApplied).not.toHaveBeenCalled();
    expect(container.textContent).not.toContain('단풍나무');
    expect(getSpeedTelemetrySnapshot()).toHaveLength(1);
  });

  it('cancels an attempt when record.photo changes while saveObservation is pending', async () => {
    const IdentificationPanel = (await import('../src/components/mobile/IdentificationPanel')).default;
    let resolveSave!: (v: Observation) => void;
    mocks.saveObservation.mockImplementation(
      () =>
        new Promise<Observation>((resolve) => {
          resolveSave = resolve;
        }),
    );
    const savedUpdated = makeObservation({ id: 'obs-1', photo: 'data:image/jpeg;base64,MQ==' });
    mocks.readLibrary.mockResolvedValue({ observations: [savedUpdated], collections: [] });
    mocks.requestIdentification.mockResolvedValue({
      state: 'candidates',
      provider: 'plantnet',
      modelVersion: 'mock',
      candidates: [{ scientificName: 'Pinus densiflora', commonName: '소나무', score: 0.89 }],
      needsHumanReview: true,
    });

    const onApplied = vi.fn();
    const record1 = makeObservation({ id: 'obs-1', photo: 'data:image/jpeg;base64,MQ==' });
    const record2 = makeObservation({ id: 'obs-1', photo: 'data:image/jpeg;base64,Mg==' });

    root = createRoot(container as unknown as HTMLElement);
    await act(async () => {
      root!.render(React.createElement(IdentificationPanel, { record: record1, onApplied }));
    });
    for (const cb of findCheckboxes(container)) {
      await act(async () => {
        cb.checked = true;
        cb.dispatchEvent({ type: 'click', bubbles: true });
      });
    }
    await act(async () => {
      findButtonByText(container, '이름 후보 찾기').dispatchEvent({ type: 'click', bubbles: true });
      await new Promise((r) => setTimeout(r, 20));
    });

    expect(mocks.saveObservation).toHaveBeenCalledTimes(1);
    await act(async () => {
      root!.render(React.createElement(IdentificationPanel, { record: record2, onApplied }));
    });

    await act(async () => {
      resolveSave(savedUpdated);
      await new Promise((r) => setTimeout(r, 40));
    });

    expect(onApplied).not.toHaveBeenCalled();
    expect(container.textContent).not.toContain('소나무');
    expect(getSpeedTelemetrySnapshot()).toHaveLength(1);
    expect(getSpeedTelemetrySnapshot()[0]).toMatchObject({
      outcome: 'cancelled',
      reason: 'record_changed',
    });
  });

  it('classifies 401 unauthorized and ZodError invalid_response as unavailable without abstain while preserving photo', async () => {
    const IdentificationPanel = (await import('../src/components/mobile/IdentificationPanel')).default;
    let zodFailure: unknown;
    try {
      identificationResultSchema.parse({ state: 'candidates', candidates: [] });
    } catch (err) {
      zodFailure = err;
    }

    mocks.requestIdentification
      .mockRejectedValueOnce(new Error('설정에서 로그인한 뒤 다시 시도해 주세요.'))
      .mockRejectedValueOnce(zodFailure);

    const record = makeObservation();
    const onApplied = vi.fn();
    root = createRoot(container as unknown as HTMLElement);
    await act(async () => {
      root!.render(React.createElement(IdentificationPanel, { record, onApplied }));
    });

    for (const cb of findCheckboxes(container)) {
      await act(async () => {
        cb.checked = true;
        cb.dispatchEvent({ type: 'click', bubbles: true });
      });
    }

    // 401 unauthorized
    await act(async () => {
      findButtonByText(container, '이름 후보 찾기').dispatchEvent({ type: 'click', bubbles: true });
      await new Promise((r) => setTimeout(r, 25));
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 25));
    });

    expect(container.textContent).toContain('지금은 식별을 사용할 수 없어요');
    expect(container.textContent).toContain('로그인이 필요하거나 세션이 만료됐어요.');
    expect(container.textContent).not.toContain('다른 각도 사진이 필요해요');
    expect(record.photo).toBe('data:image/jpeg;base64,ZmFrZXBob3Rv');

    // ZodError invalid_response
    await act(async () => {
      findButtonByText(container, '이름 후보 찾기').dispatchEvent({ type: 'click', bubbles: true });
      await new Promise((r) => setTimeout(r, 25));
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 25));
    });

    expect(container.textContent).toContain('지금은 식별을 사용할 수 없어요');
    expect(container.textContent).toContain('응답 형식을 확인하지 못했어요.');
    expect(container.textContent).not.toContain('다른 각도 사진이 필요해요');
    expect(mocks.saveObservation).not.toHaveBeenCalled();
    expect(onApplied).not.toHaveBeenCalled();

    const snapshot = getSpeedTelemetrySnapshot();
    expect(snapshot).toHaveLength(2);
    expect(snapshot[0]).toMatchObject({
      entryPath: 'saved_record',
      outcome: 'unavailable',
      reason: 'unauthorized',
    });
    expect(snapshot[1]).toMatchObject({
      entryPath: 'saved_record',
      outcome: 'unavailable',
      reason: 'invalid_response',
    });
  });

  it('forwards demo={record.demo} to DecisionResult so demo mode renders zero action buttons', async () => {
    const IdentificationPanel = (await import('../src/components/mobile/IdentificationPanel')).default;
    const demoRecord = makeObservation({
      demo: true,
      aiIdentification: {
        decision: {
          state: 'candidates',
          needsHumanReview: true,
          provenance: { provider: '화면 시연', modelVersion: 'mock-v1', policyVersion: 'demo' },
          candidates: [
            {
              scientificName: 'Pinus densiflora',
              koreanName: '소나무',
              taxonId: null,
              rank: 'species',
              score: 0.78,
              scoreMeaning: 'uncalibrated',
            },
          ],
        },
        analyzedAt: '2026-12-01T00:00:00.000Z',
        elapsedMs: 10,
      },
    });

    root = createRoot(container as unknown as HTMLElement);
    await act(async () => {
      root!.render(
        React.createElement(IdentificationPanel, {
          record: demoRecord,
          onApplied: vi.fn(),
        }),
      );
    });

    expect(container.textContent).toContain('화면 시연 · 실제 분석 아님');
    expect(container.textContent).toContain('시연 결과는 저장하거나 기록에 적용할 수 없어요.');
    const applyButtons = findNodes(
      container,
      (el) => el.tagName === 'BUTTON' && el.textContent.includes('미확정 초안에 반영'),
    );
    expect(applyButtons).toHaveLength(0);
  });

  it('createAttemptTracker separates network settlement from completion so cancelActive works until completed', () => {
    const onBusyChange = vi.fn();
    const onSlow = vi.fn();
    const onTimeout = vi.fn();
    const tracker = createAttemptTracker({ onBusyChange, onSlow, onTimeout });
    tracker.mount();

    const attempt = tracker.beginAttempt({
      clickedAt: 0,
      entryPath: 'saved_record',
      mode: 'external',
      taxonGroup: 'plant',
      hardTimeoutMs: 5000,
    });
    expect(onBusyChange).toHaveBeenCalledWith(true);
    expect(attempt.markNetworkSettled()).toBe(true);
    expect(attempt.isFlightValid()).toBe(false);
    expect(attempt.isCommitValid()).toBe(true);

    // Even after network settlement, cancellation must succeed until markCompleted().
    expect(tracker.cancelActive('user_cancelled')).toBe(true);
    expect(attempt.isCommitValid()).toBe(false);
    expect(onBusyChange).toHaveBeenLastCalledWith(false);
    expect(getSpeedTelemetrySnapshot()).toHaveLength(1);
    expect(getSpeedTelemetrySnapshot()[0]).toMatchObject({
      outcome: 'cancelled',
      reason: 'user_cancelled',
    });
  });
});
