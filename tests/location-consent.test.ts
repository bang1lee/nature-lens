// Plan Y5 & consent-before-transmit@1: location stays off without first-use
// consent, shared output uses coarse grid coordinates only, and protected
// species exclude coordinates completely.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { saveStartConsent, withdrawStartConsent } from '../src/lib/consent/start';
import { containsForbiddenClaim } from '../src/lib/domain';
import {
  formatGridLabel,
  hasLocationConsent,
  isProtectedSpecies,
  LOCATION_CONSENT_KEY,
  LOCATION_CONSENT_VERSION,
  locateOnceWithConsent,
  locationConsentFromRecord,
  LocationConsentRequiredError,
  prepareSharedLocation,
  PROTECTED_SPECIES_LIST,
  PROTECTED_SPECIES_SOURCE,
  readEffectiveLocationConsent,
  readLocationConsent,
  saveLocationConsent,
  toSharedGrid,
  withdrawLocationConsent,
  type GeolocationLike,
  type GeolocationPositionLike,
} from '../src/lib/location-consent';

const memory = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => {
      m.set(k, v);
    },
    removeItem: (k: string) => {
      m.delete(k);
    },
  };
};

describe('location consent storage and start-card pairing', () => {
  it('stays off by default and refuses missing or false consent', () => {
    const s = memory();
    expect(readLocationConsent(s)).toBeNull();
    expect(hasLocationConsent(readEffectiveLocationConsent(s))).toBe(false);
    for (const value of [undefined, null, {}, { location: false }]) {
      expect(hasLocationConsent(value as never)).toBe(false);
    }
    expect(hasLocationConsent({ location: true })).toBe(true);
  });

  it('requires both start consent and location consent to be active', () => {
    const s = memory();
    // Legacy start consent alone (before location notice) does not enable GPS.
    saveStartConsent(s, 'self', '2026-12-26T00:00:00.000Z');
    expect(hasLocationConsent(readEffectiveLocationConsent(s))).toBe(false);

    // Saving location consent from the start card activates it.
    saveLocationConsent(s, 'self', '2026-12-27T00:00:00.000Z');
    expect(readLocationConsent(s)).toEqual({
      version: LOCATION_CONSENT_VERSION,
      at: '2026-12-27T00:00:00.000Z',
      who: 'self',
    });
    expect(hasLocationConsent(locationConsentFromRecord(readLocationConsent(s)))).toBe(true);
    expect(hasLocationConsent(readEffectiveLocationConsent(s))).toBe(true);

    // Withdrawing start consent also revokes effective location consent.
    withdrawStartConsent(s);
    expect(hasLocationConsent(readEffectiveLocationConsent(s))).toBe(false);

    // Restoring start consent and withdrawing location consent also turns it off.
    saveStartConsent(s, 'guardian', '2026-12-27T00:00:00.000Z');
    expect(hasLocationConsent(readEffectiveLocationConsent(s))).toBe(true);
    withdrawLocationConsent(s);
    expect(readLocationConsent(s)).toBeNull();
    expect(hasLocationConsent(readEffectiveLocationConsent(s))).toBe(false);
  });

  it('ignores outdated, malformed, or invalid stored records', () => {
    const s = memory();
    s.setItem(LOCATION_CONSENT_KEY, JSON.stringify({ version: 'old', at: '2026-01-01', who: 'self' }));
    expect(readLocationConsent(s)).toBeNull();
    s.setItem(LOCATION_CONSENT_KEY, JSON.stringify({ version: LOCATION_CONSENT_VERSION, at: '', who: 'self' }));
    expect(readLocationConsent(s)).toBeNull();
    s.setItem(LOCATION_CONSENT_KEY, JSON.stringify({ version: LOCATION_CONSENT_VERSION, at: '2026-12-27', who: 'other' }));
    expect(readLocationConsent(s)).toBeNull();
    s.setItem(LOCATION_CONSENT_KEY, '{broken');
    expect(readLocationConsent(s)).toBeNull();
  });
});

describe('consent-gated geolocation reads', () => {
  it('never calls geolocation and rejects when consent is missing or false', async () => {
    const getCurrentPosition = vi.fn();
    const geo: GeolocationLike = { getCurrentPosition };
    for (const consent of [undefined, null, {}, { location: false }]) {
      await expect(locateOnceWithConsent(consent as never, { geolocation: geo })).rejects.toBeInstanceOf(
        LocationConsentRequiredError,
      );
    }
    expect(getCurrentPosition).not.toHaveBeenCalled();
  });

  it('reads coordinates once when consented and respects abort signals', async () => {
    const getCurrentPosition = vi.fn((ok: (pos: GeolocationPositionLike) => void) => {
      ok({ coords: { latitude: 37.5665, longitude: 126.978, accuracy: 12 } });
    });
    const place = await locateOnceWithConsent({ location: true }, { geolocation: { getCurrentPosition } });
    expect(place).toEqual({ lat: 37.5665, lon: 126.978, accuracyM: 12 });
    expect(getCurrentPosition).toHaveBeenCalledTimes(1);

    // Already aborted signal does not invoke geolocation.
    const preAborted = new AbortController();
    preAborted.abort();
    const skipped = vi.fn();
    await expect(
      locateOnceWithConsent({ location: true }, { signal: preAborted.signal, geolocation: { getCurrentPosition: skipped } }),
    ).resolves.toBeNull();
    expect(skipped).not.toHaveBeenCalled();

    // Mid-flight abort resolves null and ignores a late callback.
    const captured: { ok?: (pos: GeolocationPositionLike) => void } = {};
    const inflight = new AbortController();
    const pending = locateOnceWithConsent(
      { location: true },
      {
        signal: inflight.signal,
        geolocation: {
          getCurrentPosition: (ok) => {
            captured.ok = ok;
          },
        },
      },
    );
    inflight.abort();
    expect(await pending).toBeNull();
    expect(captured.ok).toBeTypeOf('function');
    captured.ok?.({ coords: { latitude: 37.5665, longitude: 126.978, accuracy: 12 } });
  });
});

describe('protected species catalog and public provenance', () => {
  it('documents a verifiable public source, reference date, and scope without forbidden claims', () => {
    expect(PROTECTED_SPECIES_SOURCE.url).toMatch(/^https:\/\//);
    expect(PROTECTED_SPECIES_SOURCE.asOf).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(PROTECTED_SPECIES_SOURCE.authority.length).toBeGreaterThan(0);
    expect(PROTECTED_SPECIES_SOURCE.document.length).toBeGreaterThan(0);
    expect(PROTECTED_SPECIES_SOURCE.scope.length).toBeGreaterThan(0);
    expect(containsForbiddenClaim(PROTECTED_SPECIES_SOURCE.scope)).toBe(false);
    expect(PROTECTED_SPECIES_LIST.length).toBeGreaterThanOrEqual(40);
    for (const item of PROTECTED_SPECIES_LIST) {
      expect(item.koreanName.length).toBeGreaterThan(0);
      expect(item.scientificName.length).toBeGreaterThan(0);
      expect(['I', 'II']).toContain(item.grade);
    }
  });

  it('matches protected species and explicit flags without false-positive substring collisions', () => {
    expect(isProtectedSpecies('광릉요강꽃')).toBe(true);
    expect(isProtectedSpecies('광릉요강꽃 1호')).toBe(true);
    expect(isProtectedSpecies('가시연꽃')).toBe(true);
    expect(isProtectedSpecies('수원청개구리')).toBe(true);
    expect(isProtectedSpecies('우리 하천 수달')).toBe(true);
    expect(isProtectedSpecies({ scientificName: 'Cypripedium japonicum' })).toBe(true);
    expect(isProtectedSpecies({ label: '알 수 없는 식물', protection: 'protected' })).toBe(true);
    expect(isProtectedSpecies('천연기념물 소나무')).toBe(true);
    expect(isProtectedSpecies('멸종위기 식물 관찰')).toBe(true);

    // Common species and Hangul substring traps must not match.
    expect(isProtectedSpecies('벚나무 2호')).toBe(false);
    expect(isProtectedSpecies('소나무')).toBe(false);
    expect(isProtectedSpecies('수달래')).toBe(false);
    expect(isProtectedSpecies('두루미천남성')).toBe(false);
    expect(isProtectedSpecies('두루미꽃')).toBe(false);
    expect(isProtectedSpecies('산양삼')).toBe(false);
    expect(isProtectedSpecies(null)).toBe(false);
  });
});

describe('shared location coarse grid and protected exclusion', () => {
  const seoul = { lat: 37.5665, lon: 126.978, accuracyM: 9 };

  it('excludes coordinates without consent, for protected species, or with invalid coordinates', () => {
    expect(prepareSharedLocation({ place: seoul, consent: { location: false }, species: '벚나무 2호' })).toEqual({
      status: 'excluded',
      reason: 'no-consent',
      grid: null,
    });
    expect(prepareSharedLocation({ place: seoul, consent: { location: true }, species: '광릉요강꽃' })).toEqual({
      status: 'excluded',
      reason: 'protected-species',
      grid: null,
    });
    expect(
      prepareSharedLocation({ place: seoul, consent: { location: true }, species: { protection: 'protected' } }),
    ).toEqual({
      status: 'excluded',
      reason: 'protected-species',
      grid: null,
    });
    expect(prepareSharedLocation({ place: null, consent: { location: true }, species: '벚나무 2호' })).toEqual({
      status: 'excluded',
      reason: 'no-place',
      grid: null,
    });
    expect(
      prepareSharedLocation({ place: { lat: 200, lon: 127 }, consent: { location: true }, species: '벚나무 2호' }),
    ).toEqual({
      status: 'excluded',
      reason: 'no-place',
      grid: null,
    });
  });

  it('converts common species coordinates to a 0.1-degree grid without precise coordinates', () => {
    const out = prepareSharedLocation({ place: seoul, consent: { location: true }, species: '벚나무 2호' });
    expect(out).toEqual({
      status: 'grid',
      grid: { latitude: 37.6, longitude: 127 },
      label: '37.6°N, 127.0°E',
    });
    expect('lat' in out).toBe(false);
    expect('accuracyM' in out).toBe(false);

    const southWest = toSharedGrid({ lat: -33.8688, lon: -70.6693 });
    expect(southWest).toEqual({ latitude: -33.9, longitude: -70.7 });
    expect(formatGridLabel(southWest)).toBe('33.9°S, 70.7°W');

    const zero = toSharedGrid({ lat: -0.01, lon: -0.01 });
    expect(Object.is(zero.latitude, 0)).toBe(true);
    expect(Object.is(zero.longitude, 0)).toBe(true);
    expect(formatGridLabel(zero)).toBe('0.0°N, 0.0°E');
  });
});

describe('UI wiring: one consent place and truthful share copy', () => {
  const cameraFlow = readFileSync(join(__dirname, '..', 'src', 'components', 'lens', 'CameraFlow.tsx'), 'utf8');
  const capture = readFileSync(join(__dirname, '..', 'src', 'components', 'almanac', 'Capture.tsx'), 'utf8');

  it('collects location consent in the CameraFlow start card and keeps Capture free of consent buttons', () => {
    expect(cameraFlow).toContain('saveLocationConsent');
    expect(cameraFlow).toContain('위치는 같은 나무 찾기에만 쓰고 보호종은 빼요');
    expect(capture).not.toContain('navigator.geolocation');
    expect(capture).toContain('locateOnceWithConsent');
    expect(capture).not.toContain('동의');
    expect(capture).toContain('위치 좌표는 보내지 않아요');
  });
});
