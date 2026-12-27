/** D3 pending: use GPS only to suggest the same tree on this device. */
import { readStartConsent } from './consent/start';
import { coarsePoint, publicGridSchema, type PublicGrid } from './location';
import type { Place } from './yearbook/same-tree';

export const LOCATION_CONSENT_KEY = 'nature-lens:location-consent';
export const LOCATION_CONSENT_VERSION = '2026-12-28';

export type LocationConsent = {
  version: string;
  at: string;
  granted: boolean;
};

export type ProtectionLevel = 'common' | 'protected' | 'unknown';

export type GeolocationLike = Pick<Geolocation, 'getCurrentPosition'>;

type KeyValue = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export class LocationConsentRequiredError extends Error {
  constructor() {
    super('관찰 위치를 쓰려면 먼저 위치 사용 동의가 필요해요.');
    this.name = 'LocationConsentRequiredError';
  }
}

/** True only when the person gave a valid, current-version location consent. */
export function hasLocationConsent(
  consent?: Partial<LocationConsent> | null,
): consent is LocationConsent {
  return (
    consent != null &&
    consent.granted === true &&
    consent.version === LOCATION_CONSENT_VERSION &&
    typeof consent.at === 'string' &&
    consent.at.length > 0
  );
}

/** Throw before any GPS read or location sharing unless consent is active. */
export function assertLocationConsent(
  consent?: Partial<LocationConsent> | null,
): asserts consent is LocationConsent {
  if (!hasLocationConsent(consent)) throw new LocationConsentRequiredError();
}

/** Read saved location consent, or null if absent, outdated, or corrupted. */
export function readLocationConsent(store: KeyValue | null | undefined): LocationConsent | null {
  try {
    const raw = store?.getItem(LOCATION_CONSENT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LocationConsent>;
    return hasLocationConsent(parsed) && readStartConsent(store)?.at === parsed.at
      ? { version: parsed.version, at: parsed.at, granted: true }
      : null;
  } catch {
    return null;
  }
}

/** Persist explicit user consent to use observation location. Call only on direct user action. */
export function saveLocationConsent(
  store: KeyValue | null | undefined,
  at: string,
): LocationConsent {
  const record: LocationConsent = {
    version: LOCATION_CONSENT_VERSION,
    at,
    granted: true,
  };
  try {
    store?.setItem(LOCATION_CONSENT_KEY, JSON.stringify(record));
  } catch {
    /* Without a saved record, capture skips GPS. */
  }
  return record;
}

/** Withdraw location consent so future captures neither read GPS nor prepare shared grids. */
export function withdrawLocationConsent(store: KeyValue | null | undefined): void {
  try {
    store?.removeItem(LOCATION_CONSENT_KEY);
  } catch {
    /* ignore storage errors on withdrawal */
  }
}

export function isValidPlace(place: Place | null | undefined): place is Place {
  return (
    place != null &&
    typeof place.lat === 'number' &&
    typeof place.lon === 'number' &&
    Number.isFinite(place.lat) &&
    Number.isFinite(place.lon) &&
    place.lat >= -90 &&
    place.lat <= 90 &&
    place.lon >= -180 &&
    place.lon <= 180
  );
}

/**
 * Request one device GPS fix only when explicit location consent is active.
 * Rejects with LocationConsentRequiredError before touching geolocation otherwise.
 */
export function locateOnceWithConsent(
  consent: Partial<LocationConsent> | null | undefined,
  options?: {
    timeoutMs?: number;
    geolocation?: GeolocationLike | null;
    signal?: AbortSignal;
  },
): Promise<Place | null> {
  if (!hasLocationConsent(consent)) {
    return Promise.reject(new LocationConsentRequiredError());
  }
  const signal = options?.signal;
  if (signal?.aborted) return Promise.resolve(null);
  const geo =
    options?.geolocation !== undefined
      ? options.geolocation
      : typeof navigator !== 'undefined'
        ? navigator.geolocation
        : null;
  if (!geo) return Promise.resolve(null);

  const timeoutMs = options?.timeoutMs ?? 8000;
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value: Place | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      resolve(value);
    };
    const onAbort = () => finish(null);
    const timer = setTimeout(() => finish(null), timeoutMs + 500);
    signal?.addEventListener('abort', onAbort, { once: true });
    try {
      geo.getCurrentPosition(
        (p) => {
          const candidate: Place = {
            lat: p.coords.latitude,
            lon: p.coords.longitude,
            accuracyM: Number.isFinite(p.coords.accuracy) ? p.coords.accuracy : undefined,
          };
          finish(isValidPlace(candidate) ? candidate : null);
        },
        () => finish(null),
        { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 0 },
      );
    } catch {
      finish(null);
    }
  });
}

// 국립생태원 멸종위기 야생생물 종 검색 (참조 기준일 2026-12-28).
// https://www.nie.re.kr/nie/pgm/edSpecies/list.do?menuNo=200133
// 예: 광릉요강꽃 https://www.nie.re.kr/nie/pgm/edSpecies/view.do?menuNo=200133&speciesSn=177
// 보호 표식·희귀종·이명도 포함하는 보수적 차단 예시이며 법정 목록 전체가 아니다.
const PROTECTED_KEYWORDS = [
  '보호종',
  '법정보호종',
  '멸종위기',
  '희귀식물',
  '천연기념물',
  'endangered',
  'protected species',
] as const;

const PROTECTED_KOREAN_LONG = [
  '광릉요강꽃',
  '복주머니란',
  '털복주머니란',
  '나도풍란',
  '대흥란',
  '지네발란',
  '탐라란',
  '금새우난초',
  '죽백란',
  '제주고사리삼',
  '가시연꽃',
  '매화마름',
  '조름나물',
  '삼백초',
  '미선나무',
  '망개나무',
  '섬개야광나무',
  '단양쑥부쟁이',
  '칠보치마',
  '노랑붓꽃',
  '대청부채',
  '기생꽃',
  '끈끈이귀개',
  '자주땅귀개',
  '갯봄맞이꽃',
  '산작약',
  '백부자',
  '세뿔투구꽃',
  '솔나리',
  '날개하늘나리',
  '연잎꿩의다리',
  '분홍장구채',
  '왕제비꽃',
  '구상나무',
  '반달가슴곰',
  '하늘다람쥐',
  '금개구리',
  '맹꽁이',
  '수원청개구리',
  '저어새',
  '두루미',
  '팔색조',
  '수리부엉이',
  '장수하늘소',
  '꼬마잠자리',
  '붉은점모시나비',
] as const;

// Two-syllable Korean species names matched on Hangul boundaries to avoid false positives.
const PROTECTED_KOREAN_SHORT = ['한란', '풍란', '석곡', '순채', '수달', '산양', '담비', '삵'] as const;

const PROTECTED_SCIENTIFIC = [
  'cypripedium japonicum',
  'cypripedium macranthos',
  'cypripedium guttatum',
  'cymbidium kanran',
  'neofinetia falcata',
  'vanda falcata',
  'sedirea japonica',
  'phalaenopsis japonica',
  'cymbidium macrorhizon',
  'dendrobium moniliforme',
  'pelatantheria scolopendrifolia',
  'gastrochilus japonicus',
  'calanthe striata',
  'cymbidium lancifolium',
  'mankyua chejuense',
  'euryale ferox',
  'ranunculus kazusensis',
  'brasenia schreberi',
  'menyanthes trifoliata',
  'saururus chinensis',
  'abeliophyllum distichum',
  'berchemia berchemiifolia',
  'cotoneaster wilsonii',
  'aster altaicus',
  'metanarthecium luteoviride',
  'iris koreana',
  'iris dichotoma',
  'trientalis europaea',
  'drosera peltata',
  'utricularia yakusimensis',
  'lysimachia maritima',
  'paeonia obovata',
  'aconitum coreanum',
  'aconitum austrokoreense',
  'lilium cernuum',
  'lilium dauricum',
  'thalictrum coreanum',
  'silene capitata',
  'viola websteri',
  'abies koreana',
  'lutra lutra',
  'naemorhedus caudatus',
  'ursus thibetanus',
  'pteromys volans',
  'martes flavigula',
  'prionailurus bengalensis',
  'pelophylax chosenicus',
  'kaloula borealis',
  'dryophytes suweonensis',
  'platalea minor',
  'grus japonensis',
  'pitta nympha',
  'bubo bubo',
  'callipogon relictus',
  'nannophya pygmaea',
  'parnassius bremeri',
] as const;

const SHORT_NAME_PATTERNS = PROTECTED_KOREAN_SHORT.map(
  (name) => new RegExp(`(?<![가-힣])${name}(?:$|\\s|[0-9().,·\\-_/]|[이가은는을를의에와과도만](?:$|\\s))`),
);

const SCIENTIFIC_PATTERNS = PROTECTED_SCIENTIFIC.map(
  (name) => new RegExp(`\\b${name.replace(/\s+/g, '\\s+')}\\b`, 'i'),
);

export type SpeciesProtectionInput =
  | string
  | {
      name?: string;
      scientificName?: string;
      hint?: string;
      protection?: ProtectionLevel;
    };

/** True when the observation subject is marked or recognized as a protected species. */
export function isProtectedSpecies(input: SpeciesProtectionInput | null | undefined): boolean {
  if (!input) return false;
  if (typeof input !== 'string' && input.protection === 'protected') return true;
  const combined = (
    typeof input === 'string'
      ? input
      : [input.name, input.scientificName, input.hint].filter(Boolean).join(' ')
  )
    .normalize('NFKC')
    .replace(/\p{Cf}/gu, '')
    .trim();
  if (!combined) return false;
  const lower = combined.toLowerCase();
  if (PROTECTED_KEYWORDS.some((kw) => lower.includes(kw))) return true;
  if (PROTECTED_KOREAN_LONG.some((name) => combined.includes(name))) return true;
  if (SHORT_NAME_PATTERNS.some((re) => re.test(combined))) return true;
  if (SCIENTIFIC_PATTERNS.some((re) => re.test(lower))) return true;
  return false;
}

/** Round precise coordinates to the 0.1-degree public grid (~10 km), or null if invalid. */
export function toSharedGrid(place: Place | null | undefined): PublicGrid | null {
  if (!isValidPlace(place)) return null;
  const grid = coarsePoint(place.lat, place.lon);
  return publicGridSchema.parse({
    latitude: grid.latitude === 0 ? 0 : grid.latitude,
    longitude: grid.longitude === 0 ? 0 : grid.longitude,
  });
}

export type SharedLocationInput = {
  consent: Partial<LocationConsent> | null | undefined;
  place: Place | null | undefined;
  name?: string;
  scientificName?: string;
  hint?: string;
  protection?: ProtectionLevel;
};

// No grid, including for common species with a current consent.
export function prepareSharedLocation(input: SharedLocationInput) {
  const reason = !hasLocationConsent(input.consent) ? 'no-consent'
    : input.protection === 'unknown' || isProtectedSpecies(input) ? 'protected'
    : 'local-only';
  return { included: false, grid: null, gridLabel: null, reason } as const;
}

export type PhotoFix = { ticket: number; place: Place; consentAt: string };

/** Neither a late callback nor an old fix may be reused for a replacement photo. */
export function placeForPhoto(fix: PhotoFix | null, ticket: number, consent: LocationConsent | null) {
  return fix && fix.ticket === ticket && hasLocationConsent(consent) && fix.consentAt === consent.at
    ? fix.place : null;
}
