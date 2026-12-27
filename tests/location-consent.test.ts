import { describe, expect, it, vi } from 'vitest';
import { saveStartConsent, withdrawStartConsent } from '../src/lib/consent/start';
import {
  LOCATION_CONSENT_VERSION, LocationConsentRequiredError, locateOnceWithConsent,
  placeForPhoto, prepareSharedLocation, readLocationConsent, saveLocationConsent, toSharedGrid,
} from '../src/lib/location-consent';
import { autoPick } from '../src/lib/yearbook/subject-places';

const at = '2026-12-28T00:00:00Z';
const consent = { at, granted: true, version: LOCATION_CONSENT_VERSION };
const place = { lat: 37.25, lon: 127.25, accuracyM: 5 };

describe('local same-tree consent', () => {
  it.each([null, { ...consent, granted: false }, { ...consent, version: 'old' }])(
    'never calls GPS with absent, denied or outdated consent (%j)', async record => {
      const geolocation = { getCurrentPosition: vi.fn() };
      await expect(locateOnceWithConsent(record, { geolocation })).rejects.toBeInstanceOf(LocationConsentRequiredError);
      expect(geolocation.getCurrentPosition).not.toHaveBeenCalled();
    },
  );

  it('requires the matching first-use record, including after withdrawal', () => {
    const data = new Map<string, string>();
    const store = {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => data.set(key, value),
      removeItem: (key: string) => data.delete(key),
    };
    saveStartConsent(store, 'guardian', at);
    expect(readLocationConsent(store)).toBeNull();
    saveLocationConsent(store, at);
    expect(readLocationConsent(store)).toEqual(consent);
    withdrawStartConsent(store);
    expect(readLocationConsent(store)).toBeNull();
    saveStartConsent(store, 'self', '2026-12-29T00:00:00Z');
    expect(readLocationConsent(store)).toBeNull();
  });

  it('uses a fresh fix for a local match and never inherits it on another photo', async () => {
    const getCurrentPosition = vi.fn((ok: PositionCallback) => ok({
      coords: { latitude: place.lat, longitude: place.lon, accuracy: 5 },
    } as GeolocationPosition));
    const result = await locateOnceWithConsent(consent, { geolocation: { getCurrentPosition } });
    expect(getCurrentPosition).toHaveBeenCalledWith(expect.any(Function), expect.any(Function),
      expect.objectContaining({ maximumAge: 0 }));
    expect(result).toEqual(place);
    const fix = { ticket: 1, place: result!, consentAt: at };
    const here = placeForPhoto(fix, 1, consent);
    expect(autoPick(here, [{ id: 'oak', name: '참나무' }], { oak: { ...place, at } })?.id).toBe('oak');
    expect(placeForPhoto(fix, 2, consent)).toBeNull();
    expect(placeForPhoto(fix, 1, null)).toBeNull();
    expect(placeForPhoto(fix, 1, { ...consent, at: 'later' })).toBeNull();
  });

  it('discards a delayed fix after the photo is replaced', async () => {
    const controller = new AbortController();
    let respond!: PositionCallback;
    const pending = locateOnceWithConsent(consent, {
      signal: controller.signal, geolocation: { getCurrentPosition(ok) { respond = ok; } },
    });
    controller.abort();
    respond({ coords: { latitude: 37, longitude: 127, accuracy: 5 } } as GeolocationPosition);
    await expect(pending).resolves.toBeNull();
  });

  it.each(['광릉요강꽃', '수달', 'Cypripedium japonicum'])('excludes protected %s', name => {
    expect(prepareSharedLocation({ consent, place, name })).toMatchObject({
      included: false, grid: null, gridLabel: null, reason: 'protected',
    });
  });

  it('never offers even a common species grid for sharing while D3 is pending', () => {
    expect(prepareSharedLocation({ consent, place, protection: 'common' })).toEqual({
      included: false, grid: null, gridLabel: null, reason: 'local-only',
    });
  });

  it('rounds on either side of the tenth-degree boundary and rejects invalid fixes', () => {
    expect(toSharedGrid({ lat: 37.24999, lon: -127.24999 })).toEqual({ latitude: 37.2, longitude: -127.2 });
    expect(toSharedGrid({ lat: 37.25, lon: -127.25 })).toEqual({ latitude: 37.3, longitude: -127.3 });
    expect(toSharedGrid({ lat: 90, lon: -180 })).toEqual({ latitude: 90, longitude: -180 });
    expect(toSharedGrid({ lat: 90.01, lon: 0 })).toBeNull();
  });
});
