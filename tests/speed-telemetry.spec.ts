import { test, expect, type Page } from '@playwright/test';

const userId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

function session(anonymous = true, id = userId) {
  const expires = Math.floor(Date.now() / 1000) + 3600;
  const jwt = `${Buffer.from('{"alg":"none"}').toString('base64url')}.${Buffer.from(
    JSON.stringify({ sub: id, exp: expires }),
  ).toString('base64url')}.test`;
  return {
    access_token: jwt,
    refresh_token: 'refresh',
    expires_in: 3600,
    expires_at: expires,
    token_type: 'bearer',
    user: {
      id,
      is_anonymous: anonymous,
      aud: 'authenticated',
      role: 'authenticated',
      app_metadata: {},
      user_metadata: {},
      created_at: new Date().toISOString(),
    },
  };
}

async function readObservations(page: Page) {
  return page.evaluate(
    () =>
      new Promise<any[]>((resolve, reject) => {
        const open = indexedDB.open('nature-lens-v1', 2);
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction('observations');
          const all = tx.objectStore('observations').getAll();
          all.onsuccess = () => resolve(all.result);
          tx.oncomplete = () => db.close();
        };
      }),
  );
}

async function readSpeedTelemetry(page: Page) {
  return page.evaluate(() => window.__natureLensSpeedTelemetry ?? []);
}

async function selectSamplePhoto(page: Page) {
  await page.goto('/mobile/');
  await page.getByRole('button', { name: '촬영', exact: true }).click();
  await page.getByLabel('앨범 사진 선택').setInputFiles('public/icon-192.png');
}

async function startGuestIdentification(page: Page) {
  await page
    .getByRole('button', { name: '인물과 개인정보가 없는 사진이며, 사진을 식별 서비스에 보내 분석하는 데 동의합니다', exact: true }).click();
  await page.getByRole('button', { name: '가입 없이 바로 확인하기' }).click();
}

async function saveDraftAndOpenDetail(page: Page) {
  await selectSamplePhoto(page);
  await page.getByRole('button', { name: '내 기록에 저장' }).click();
  await page.getByRole('button', { name: '내 기록 보기', exact: true }).click();
}

test('records visible candidate paint telemetry across quick_capture and saved_record without PII', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const guest = session();
  await page.route('https://mock.supabase.co/**', (route) => {
    if (new URL(route.request().url()).pathname === '/auth/v1/signup') {
      return route.fulfill({ json: guest });
    }
    return route.fulfill({ json: [] });
  });
  await page.route('**/capabilities', async (route) => {
    await new Promise((r) => setTimeout(r, 80));
    await route.fulfill({
      json: { groups: ['plant', 'insect'], policyUrl: 'https://example.org/privacy' },
    });
  });
  await page.route('**/identify', (route) =>
    route.fulfill({
      json: {
        state: 'candidates',
        provider: 'plantnet',
        modelVersion: 'mock',
        candidates: [
          { scientificName: 'Taraxacum officinale', commonName: '민들레', score: 0.95 },
        ],
        needsHumanReview: true,
      },
    }),
  );

  // Path 1: quick_capture
  await selectSamplePhoto(page);
  await startGuestIdentification(page);
  await expect(page.getByRole('button', { name: '민들레 이름을 미확정 초안에 반영' })).toBeVisible();

  await expect.poll(async () => (await readSpeedTelemetry(page)).length).toBe(1);
  const firstBatch = await readSpeedTelemetry(page);
  expect(firstBatch[0]).toMatchObject({
    entryPath: 'quick_capture',
    mode: 'external',
    taxonGroup: 'plant',
    outcome: 'candidates',
    tabVisible: true,
    visibleInViewport: true,
  });
  expect(firstBatch[0].durations.saveOrReadyMs).toBeGreaterThan(0);
  expect(firstBatch[0].durations.totalToVisibleMs).toBeGreaterThanOrEqual(
    firstBatch[0].durations.saveOrReadyMs,
  );

  // Path 2: saved_record
  await page.getByRole('button', { name: '내 기록 보기', exact: true }).click();
  await page.getByText('다시 식별하기', { exact: true }).click();
  await page.getByRole('button', { name: '인물과 개인정보가 없는 사진입니다', exact: true }).click();
  await page.getByRole('button', { name: '사진 전송과 처리 안내에 동의합니다', exact: true }).click();
  await page.getByRole('button', { name: '이름 후보 찾기', exact: true }).click();
  await expect(page.getByRole('button', { name: '민들레 이름을 미확정 초안에 반영' })).toBeVisible();

  await expect.poll(async () => (await readSpeedTelemetry(page)).length).toBe(2);
  const telemetry = await readSpeedTelemetry(page);
  expect(telemetry[1]).toMatchObject({
    entryPath: 'saved_record',
    mode: 'external',
    taxonGroup: 'plant',
    outcome: 'candidates',
    tabVisible: true,
    visibleInViewport: true,
  });

  // Verify no PII or forbidden fields are present anywhere in telemetry snapshot.
  const serialized = JSON.stringify(telemetry);
  expect(serialized).not.toContain('data:image');
  expect(serialized).not.toContain(guest.access_token);
  for (const item of telemetry) {
    expect(Object.keys(item).sort()).toEqual(
      ['attemptId', 'durations', 'entryPath', 'mode', 'outcome', 'tabVisible', 'taxonGroup', 'visibleInViewport'].sort(),
    );
    expect(Object.keys(item.durations).sort()).toEqual(
      ['authMs', 'paintMs', 'preparePhotoMs', 'requestMs', 'saveOrReadyMs', 'totalToVisibleMs'].sort(),
    );
  }
});

test('preserves photo and allows manual saving on readiness failure and offline state', async ({
  page,
}) => {
  let identifyCalls = 0;
  let capabilitiesStatus = 503;
  await page.route('https://mock.supabase.co/**', (route) => {
    if (new URL(route.request().url()).pathname === '/auth/v1/signup') {
      return route.fulfill({ json: session() });
    }
    return route.fulfill({ json: [] });
  });
  await page.route('**/capabilities', (route) =>
    capabilitiesStatus === 503
      ? route.fulfill({ status: 503, json: {} })
      : route.fulfill({
          json: { groups: ['plant'], policyUrl: 'https://example.org/privacy' },
        }),
  );
  await page.route('**/identify', (route) => {
    identifyCalls += 1;
    return route.abort();
  });

  // Readiness failure preserves saved photo without calling /identify.
  await saveDraftAndOpenDetail(page);
  await expect(page.getByRole('button', { name: '식별 연결 다시 확인' })).toBeVisible();
  await expect(page.getByRole('button', { name: '이름 후보 찾기', exact: true })).toBeDisabled();
  expect(identifyCalls).toBe(0);
  let stored = await readObservations(page);
  expect(stored).toHaveLength(1);
  expect(stored[0].photo).toMatch(/^data:image/);

  // Recover readiness, then trigger offline before clicking identify.
  capabilitiesStatus = 200;
  await page.getByRole('button', { name: '식별 연결 다시 확인' }).click();
  await page.getByRole('button', { name: '인물과 개인정보가 없는 사진입니다', exact: true }).click();
  await page.getByRole('button', { name: '사진 전송과 처리 안내에 동의합니다', exact: true }).click();

  await page.context().setOffline(true);
  await page.getByRole('button', { name: '이름 후보 찾기', exact: true }).click();
  await expect(page.getByText('오프라인이에요. 연결 후 다시 시도해 주세요.')).toBeVisible();
  expect(identifyCalls).toBe(0);

  await page.context().setOffline(false);
  stored = await readObservations(page);
  expect(stored).toHaveLength(1);
  expect(stored[0].photo).toMatch(/^data:image/);

  const telemetry = await readSpeedTelemetry(page);
  expect(telemetry).toHaveLength(1);
  expect(telemetry[0]).toMatchObject({
    entryPath: 'saved_record',
    outcome: 'unavailable',
    reason: 'offline',
  });
});

test('treats 429 quota error as unavailable (never abstain) and keeps manual name saving working', async ({
  page,
}) => {
  await page.route('https://mock.supabase.co/**', (route) => {
    if (new URL(route.request().url()).pathname === '/auth/v1/signup') {
      return route.fulfill({ json: session() });
    }
    return route.fulfill({ json: [] });
  });
  await page.route('**/capabilities', (route) =>
    route.fulfill({
      json: { groups: ['plant'], policyUrl: 'https://example.org/privacy' },
    }),
  );
  await page.route('**/identify', (route) =>
    route.fulfill({ status: 429, json: { error: 'quota' } }),
  );

  await saveDraftAndOpenDetail(page);
  await page.getByRole('button', { name: '인물과 개인정보가 없는 사진입니다', exact: true }).click();
  await page.getByRole('button', { name: '사진 전송과 처리 안내에 동의합니다', exact: true }).click();
  await page.getByRole('button', { name: '이름 후보 찾기', exact: true }).click();

  const result = page.getByRole('region', { name: '식별 결과' });
  await expect(result.getByRole('heading', { name: '지금은 식별을 사용할 수 없어요' })).toBeVisible();
  await expect(result.getByText('현재 이용 한도에 도달했어요.')).toBeVisible();
  await expect(page.getByRole('heading', { name: '다른 각도 사진이 필요해요' })).toHaveCount(0);

  await expect.poll(async () => (await readSpeedTelemetry(page)).length).toBe(1);
  expect((await readSpeedTelemetry(page))[0]).toMatchObject({
    entryPath: 'saved_record',
    outcome: 'unavailable',
    reason: 'quota',
  });

  // Manual saving remains available with photo preserved.
  await result.getByText('이름 직접 수정하기', { exact: true }).click();
  await result.getByLabel('직접 기록할 이름').fill('민들레 수동 기록');
  await result.getByRole('button', { name: '직접 쓴 이름으로 기록하기' }).click();
  await expect.poll(async () => (await readObservations(page))[0]?.species).toBe('민들레 수동 기록');
  expect((await readObservations(page))[0]?.photo).toMatch(/^data:image/);
});

test('ignores late response arriving after cancellation without overwriting UI or storage', async ({
  page,
}) => {
  let releaseIdentify!: () => void;
  const identifyGate = new Promise<void>((resolve) => {
    releaseIdentify = resolve;
  });

  await page.route('https://mock.supabase.co/**', (route) => {
    if (new URL(route.request().url()).pathname === '/auth/v1/signup') {
      return route.fulfill({ json: session() });
    }
    return route.fulfill({ json: [] });
  });
  await page.route('**/capabilities', (route) =>
    route.fulfill({
      json: { groups: ['plant'], policyUrl: 'https://example.org/privacy' },
    }),
  );
  await page.route('**/identify', async (route) => {
    await identifyGate;
    await route
      .fulfill({
        json: {
          state: 'candidates',
          provider: 'plantnet',
          modelVersion: 'mock',
          candidates: [{ scientificName: 'Acer palmatum', commonName: '단풍나무', score: 0.92 }],
          needsHumanReview: true,
        },
      })
      .catch(() => {});
  });

  try {
    await saveDraftAndOpenDetail(page);
    await page.getByRole('button', { name: '인물과 개인정보가 없는 사진입니다', exact: true }).click();
    await page.getByRole('button', { name: '사진 전송과 처리 안내에 동의합니다', exact: true }).click();
    await page.getByRole('button', { name: '이름 후보 찾기', exact: true }).click();

    await page.getByRole('button', { name: '대기 취소' }).click();
    await expect(page.getByText('대기를 취소했어요.', { exact: false })).toBeVisible();

    releaseIdentify();
    await page.waitForTimeout(300);

    await expect(page.getByRole('button', { name: /단풍나무/ })).toHaveCount(0);
    await expect(page.getByText('단풍나무')).toHaveCount(0);
    const stored = await readObservations(page);
    expect(stored[0].aiIdentification).toBeUndefined();
    expect(stored[0].species).toBe('');

    const telemetry = await readSpeedTelemetry(page);
    expect(telemetry).toHaveLength(1);
    expect(telemetry[0]).toMatchObject({
      entryPath: 'saved_record',
      outcome: 'cancelled',
      reason: 'user_cancelled',
    });
  } finally {
    releaseIdentify();
  }
});

test('auto-terminates at 30,000ms under page.clock, preserves photo, and supports explicit retry', async ({
  page,
}) => {
  await page.clock.install();

  let signups = 0;
  let identifications = 0;
  let delayFirstSignup = true;
  let releaseSignup!: () => void;
  const signupGate = new Promise<void>((resolve) => {
    releaseSignup = resolve;
  });
  await page.route('https://mock.supabase.co/**', async (route) => {
    if (new URL(route.request().url()).pathname === '/auth/v1/signup') {
      signups += 1;
      if (delayFirstSignup && signups === 1) {
        await signupGate;
        await route.fulfill({ json: session() }).catch(() => {});
        return;
      }
      await route.fulfill({ json: session() });
      return;
    }
    await route.fulfill({ json: [] });
  });
  await page.route('**/capabilities', (route) =>
    route.fulfill({
      json: { groups: ['plant'], policyUrl: 'https://example.org/privacy' },
    }),
  );
  await page.route('**/identify', async (route) => {
    identifications += 1;
    await route.fulfill({
      json: {
        state: 'candidates',
        provider: 'plantnet',
        modelVersion: 'mock',
        candidates: [{ scientificName: 'Taraxacum officinale', commonName: '민들레', score: 0.95 }],
        needsHumanReview: true,
      },
    });
  });

  try {
    await saveDraftAndOpenDetail(page);
    await page.getByRole('button', { name: '인물과 개인정보가 없는 사진입니다', exact: true }).click();
    await page.getByRole('button', { name: '사진 전송과 처리 안내에 동의합니다', exact: true }).click();
    await page.getByRole('button', { name: '이름 후보 찾기', exact: true }).click();

    await expect(page.getByRole('button', { name: '대기 취소' })).toBeVisible();
    await page.clock.runFor(29_000);
    await expect(page.getByRole('button', { name: '대기 취소' })).toBeVisible();
    await expect(page.getByRole('heading', { name: '지금은 식별을 사용할 수 없어요' })).toHaveCount(0);

    await page.clock.runFor(1_500);
    await page.clock.runFor(200);

    const result = page.getByRole('region', { name: '식별 결과' });
    await expect(result.getByRole('heading', { name: '지금은 식별을 사용할 수 없어요' })).toBeVisible();
    await expect(result.getByText('응답이 늦어 요청을 중단했어요.')).toBeVisible();
    await expect(page.getByText('사진과 초안은 그대로 보존', { exact: false })).toBeVisible();
    await expect(page.getByText('중복 처리될 수 있으니', { exact: false })).toBeVisible();

    await expect.poll(async () => (await readSpeedTelemetry(page)).length).toBe(1);
    expect((await readSpeedTelemetry(page))[0]).toMatchObject({
      entryPath: 'saved_record',
      outcome: 'timeout',
      reason: 'timeout',
      tabVisible: true,
      visibleInViewport: true,
    });

    // Release delayed signup after 30s timeout and confirm no auto-retry or state overwrite occurs.
    releaseSignup();
    await page.clock.runFor(3_000);
    expect(signups).toBe(1);
    expect(identifications).toBe(0);
    expect((await readObservations(page))[0]?.photo).toMatch(/^data:image/);

    // Explicit retry succeeds without losing the photo.
    delayFirstSignup = false;
    await page.getByText('다시 식별하기', { exact: true }).click();
    await page.getByRole('button', { name: '이름 후보 찾기', exact: true }).click();
    await page.clock.runFor(200);

    await expect(page.getByRole('button', { name: '민들레 이름을 미확정 초안에 반영' })).toBeVisible();
    expect(identifications).toBe(1);
    await expect.poll(async () => (await readSpeedTelemetry(page)).length).toBe(2);
    expect((await readSpeedTelemetry(page))[1]).toMatchObject({
      entryPath: 'saved_record',
      outcome: 'candidates',
    });
  } finally {
    releaseSignup();
  }
});

test('treats 401 unauthorized and malformed 200 JSON (invalid_response) as unavailable without abstain while preserving photo', async ({
  page,
}) => {
  let attempt = 0;
  await page.route('https://mock.supabase.co/**', (route) => {
    if (new URL(route.request().url()).pathname === '/auth/v1/signup') {
      return route.fulfill({ json: session() });
    }
    return route.fulfill({ json: [] });
  });
  await page.route('**/capabilities', (route) =>
    route.fulfill({
      json: { groups: ['plant'], policyUrl: 'https://example.org/privacy' },
    }),
  );
  await page.route('**/identify', (route) => {
    attempt += 1;
    if (attempt === 1) {
      return route.fulfill({ status: 401, json: { error: 'unauthorized' } });
    }
    return route.fulfill({ status: 200, json: { state: 'candidates', candidates: [] } });
  });

  await saveDraftAndOpenDetail(page);
  await page.getByRole('button', { name: '인물과 개인정보가 없는 사진입니다', exact: true }).click();
  await page.getByRole('button', { name: '사진 전송과 처리 안내에 동의합니다', exact: true }).click();
  await page.getByRole('button', { name: '이름 후보 찾기', exact: true }).click();

  const result = page.getByRole('region', { name: '식별 결과' });
  await expect(result.getByRole('heading', { name: '지금은 식별을 사용할 수 없어요' })).toBeVisible();
  await expect(result.getByText('로그인이 필요하거나 세션이 만료됐어요.')).toBeVisible();
  await expect(page.getByRole('heading', { name: '다른 각도 사진이 필요해요' })).toHaveCount(0);
  await expect.poll(async () => (await readSpeedTelemetry(page)).length).toBe(1);
  expect((await readSpeedTelemetry(page))[0]).toMatchObject({
    entryPath: 'saved_record',
    outcome: 'unavailable',
    reason: 'unauthorized',
  });

  // Second attempt returns malformed JSON (ZodError -> invalid_response).
  await page.getByText('다시 식별하기', { exact: true }).click();
  await page.getByRole('button', { name: '이름 후보 찾기', exact: true }).click();

  await expect(result.getByText('응답 형식을 확인하지 못했어요.')).toBeVisible();
  await expect(page.getByRole('heading', { name: '다른 각도 사진이 필요해요' })).toHaveCount(0);
  await expect.poll(async () => (await readSpeedTelemetry(page)).length).toBe(2);
  expect((await readSpeedTelemetry(page))[1]).toMatchObject({
    entryPath: 'saved_record',
    outcome: 'unavailable',
    reason: 'invalid_response',
  });

  const stored = await readObservations(page);
  expect(stored).toHaveLength(1);
  expect(stored[0].photo).toMatch(/^data:image/);

  await result.getByText('이름 직접 수정하기', { exact: true }).click();
  await result.getByLabel('직접 기록할 이름').fill('수동 저장 확인');
  await result.getByRole('button', { name: '직접 쓴 이름으로 기록하기' }).click();
  await expect.poll(async () => (await readObservations(page))[0]?.species).toBe('수동 저장 확인');
});

test('blocks late response after replacing with a new photo without overwriting new UI or IndexedDB', async ({
  page,
}) => {
  let callCount = 0;
  let firstIdentifyStarted!: () => void;
  const firstStarted = new Promise<void>((resolve) => {
    firstIdentifyStarted = resolve;
  });
  let releaseFirstIdentify!: () => void;
  const firstIdentifyGate = new Promise<void>((resolve) => {
    releaseFirstIdentify = resolve;
  });

  await page.route('https://mock.supabase.co/**', (route) => {
    if (new URL(route.request().url()).pathname === '/auth/v1/signup') {
      return route.fulfill({ json: session() });
    }
    return route.fulfill({ json: [] });
  });
  await page.route('**/capabilities', (route) =>
    route.fulfill({
      json: { groups: ['plant'], policyUrl: 'https://example.org/privacy' },
    }),
  );
  await page.route('**/identify', async (route) => {
    callCount += 1;
    if (callCount === 1) {
      firstIdentifyStarted();
      await firstIdentifyGate;
      await route
        .fulfill({
          json: {
            state: 'candidates',
            provider: 'plantnet',
            modelVersion: 'mock',
            candidates: [{ scientificName: 'Acer palmatum', commonName: '단풍나무', score: 0.94 }],
            needsHumanReview: true,
          },
        })
        .catch(() => {});
      return;
    }
    await route.fulfill({
      json: {
        state: 'candidates',
        provider: 'plantnet',
        modelVersion: 'mock',
        candidates: [{ scientificName: 'Taraxacum officinale', commonName: '민들레', score: 0.91 }],
        needsHumanReview: true,
      },
    });
  });

  try {
    await saveDraftAndOpenDetail(page);
    await page.getByRole('button', { name: '인물과 개인정보가 없는 사진입니다', exact: true }).click();
    await page.getByRole('button', { name: '사진 전송과 처리 안내에 동의합니다', exact: true }).click();
    await page.getByRole('button', { name: '이름 후보 찾기', exact: true }).click();
    await firstStarted;

    await page.getByRole('button', { name: '대기 취소' }).click();
    await expect(page.getByText('대기를 취소했어요.', { exact: false })).toBeVisible();

    // Navigate back and replace with a different photo in a new capture flow.
    await page.getByRole('button', { name: '목록으로' }).click();
    await page.getByRole('button', { name: '촬영', exact: true }).click();
    await page.getByLabel('앨범 사진 선택').setInputFiles('public/icon-512.png');
    await startGuestIdentification(page);
    await expect(page.getByRole('button', { name: '민들레 이름을 미확정 초안에 반영' })).toBeVisible();

    // Release the stale first request and verify zero overwrite in UI or IndexedDB.
    releaseFirstIdentify();
    await page.waitForTimeout(300);

    await expect(page.getByText('단풍나무')).toHaveCount(0);
    await expect(page.getByRole('button', { name: '민들레 이름을 미확정 초안에 반영' })).toBeVisible();
    const stored = await readObservations(page);
    expect(stored).toHaveLength(2);
    expect(JSON.stringify(stored)).not.toContain('Acer palmatum');
    expect(JSON.stringify(stored)).not.toContain('단풍나무');

    const telemetry = await readSpeedTelemetry(page);
    expect(telemetry).toHaveLength(2);
    expect(telemetry[0]).toMatchObject({
      entryPath: 'saved_record',
      outcome: 'cancelled',
      reason: 'user_cancelled',
    });
    expect(telemetry[1]).toMatchObject({
      entryPath: 'quick_capture',
      outcome: 'candidates',
    });
  } finally {
    releaseFirstIdentify();
  }
});
