/**
 * Observation GPS consent, coarse-grid conversion for shared copies, and
 * protected-species coordinate exclusion (Plan Y5, consent-before-transmit@1).
 *
 * Location consent is collected once in the first-use start card
 * (`src/components/lens/CameraFlow.tsx`) and paired with `StartConsent`.
 * Nothing defaults to true: without active consent, geolocation is never read
 * and shared helpers never emit coordinates.
 */
import { readStartConsent, type StartConsent, type StartConsentWho } from './consent/start';
import { coarsePoint, type PublicGrid } from './location';
import type { Place } from './yearbook/same-tree';

export const LOCATION_CONSENT_KEY = 'nature-lens:location-consent';
export const LOCATION_CONSENT_VERSION = '2026-12-27';

export type LocationConsentRecord = {
  version: string;
  at: string;
  who: StartConsentWho;
};

export type LocationAccessConsent = {
  /** The person agreed to use device location during the first-use start check. */
  location: boolean;
};

type KeyValue = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export class LocationConsentRequiredError extends Error {
  constructor() {
    super('위치 정보를 읽으려면 먼저 첫 사용 시작 안내에서 동의해 주세요.');
    this.name = 'LocationConsentRequiredError';
  }
}

/** True only when location consent is explicitly turned on. */
export function hasLocationConsent(
  consent?: Partial<LocationAccessConsent> | null,
): consent is LocationAccessConsent {
  return consent?.location === true;
}

/** Throw before touching geolocation unless location consent is active. */
export function assertLocationConsent(
  consent?: Partial<LocationAccessConsent> | null,
): asserts consent is LocationAccessConsent {
  if (!hasLocationConsent(consent)) throw new LocationConsentRequiredError();
}

/** Saved location consent record, or null if missing, unreadable, or outdated. */
export function readLocationConsent(store: KeyValue | null | undefined): LocationConsentRecord | null {
  try {
    const raw = store?.getItem(LOCATION_CONSENT_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<LocationConsentRecord> | null;
    if (
      v == null ||
      typeof v !== 'object' ||
      v.version !== LOCATION_CONSENT_VERSION ||
      typeof v.at !== 'string' ||
      v.at.length === 0 ||
      (v.who !== 'self' && v.who !== 'guardian')
    ) {
      return null;
    }
    return { version: v.version, at: v.at, who: v.who };
  } catch {
    return null;
  }
}

export function saveLocationConsent(
  store: KeyValue | null | undefined,
  who: StartConsentWho,
  at = new Date().toISOString(),
): LocationConsentRecord {
  const record: LocationConsentRecord = { version: LOCATION_CONSENT_VERSION, at, who };
  try {
    store?.setItem(LOCATION_CONSENT_KEY, JSON.stringify(record));
  } catch {
    /* private mode or storage full */
  }
  return record;
}

export function withdrawLocationConsent(store: KeyValue | null | undefined): void {
  try {
    store?.removeItem(LOCATION_CONSENT_KEY);
  } catch {
    /* nothing saved */
  }
}

/** Derive a boolean consent object from a stored location consent record. */
export function locationConsentFromRecord(record: LocationConsentRecord | null): LocationAccessConsent {
  return { location: Boolean(record) };
}

/** Location consent is active only while both first-use start consent and location consent stand. */
export function locationConsentFromStart(
  start: StartConsent | null,
  location: LocationConsentRecord | null,
): LocationAccessConsent {
  return { location: Boolean(start && location) };
}

export function readEffectiveLocationConsent(store: KeyValue | null | undefined): LocationAccessConsent {
  return locationConsentFromStart(readStartConsent(store), readLocationConsent(store));
}

export type GeolocationCoordsLike = {
  latitude: number;
  longitude: number;
  accuracy: number;
};

export type GeolocationPositionLike = {
  coords: GeolocationCoordsLike;
};

export type GeolocationLike = {
  getCurrentPosition: (
    success: (pos: GeolocationPositionLike) => void,
    error?: () => void,
    options?: PositionOptions,
  ) => void;
};

export type LocateOptions = {
  timeoutMs?: number;
  signal?: AbortSignal;
  geolocation?: GeolocationLike | null;
};

function isValidPlace(place: Place | null | undefined): place is Place {
  return (
    place != null &&
    Number.isFinite(place.lat) &&
    Number.isFinite(place.lon) &&
    Math.abs(place.lat) <= 90 &&
    Math.abs(place.lon) <= 180
  );
}

/**
 * Read one device location fix only after active consent.
 * Rejects with `LocationConsentRequiredError` when called without consent,
 * without touching `navigator.geolocation`.
 */
export async function locateOnceWithConsent(
  consent: Partial<LocationAccessConsent> | null | undefined,
  options: LocateOptions = {},
): Promise<Place | null> {
  assertLocationConsent(consent);
  const { timeoutMs = 8000, signal } = options;
  if (signal?.aborted) return null;
  const geo =
    options.geolocation !== undefined
      ? options.geolocation
      : typeof navigator === 'undefined'
        ? null
        : (navigator.geolocation ?? null);
  if (!geo) return null;

  return new Promise<Place | null>((resolve) => {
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
    geo.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lon = pos.coords.longitude;
        const accuracyM = pos.coords.accuracy;
        const place: Place =
          Number.isFinite(accuracyM) && accuracyM >= 0 ? { lat, lon, accuracyM } : { lat, lon };
        finish(isValidPlace(place) ? place : null);
      },
      () => finish(null),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 60_000 },
    );
  });
}

export type ProtectedSpeciesSource = {
  authority: string;
  document: string;
  url: string;
  /** Effective date of the public source schedule (YYYY-MM-DD). */
  asOf: string;
  /** Explicit scope of this in-app list. */
  scope: string;
};

export type ProtectedSpeciesEntry = {
  koreanName: string;
  scientificName: string;
  grade: 'I' | 'II';
  aliases?: readonly string[];
};

export const PROTECTED_SPECIES_SOURCE: ProtectedSpeciesSource = {
  authority: '환경부 · 국립생물자원관',
  document: '야생생물 보호 및 관리에 관한 법률 시행규칙 [별표 1] 멸종위기 야생생물 (환경부령 제1010호)',
  url: 'https://species.nibr.go.kr/endangeredspecies/rehome/exlist/exlist.jsp',
  asOf: '2022-12-09',
  scope:
    '대한민국 환경부 지정 멸종위기 야생생물 I·II급 중 야외 관찰 주요 식물·동물 발췌 목록(전체 282종 미수록; 보호종·멸종위기·천연기념물 표기 키워드 병행)',
};

export const PROTECTED_SPECIES_LIST: readonly ProtectedSpeciesEntry[] = [
  // 멸종위기 야생생물 I급 · 식물 (환경부령 제1010호, 2022-12-09 시행)
  { koreanName: '광릉요강꽃', scientificName: 'Cypripedium japonicum', grade: 'I' },
  { koreanName: '금자란', scientificName: 'Gastrochilus fuscopunctatus', grade: 'I' },
  { koreanName: '나도풍란', scientificName: 'Sedirea japonica', grade: 'I' },
  { koreanName: '만년콩', scientificName: 'Euchresta japonica', grade: 'I' },
  { koreanName: '암매', scientificName: 'Diapensia lapponica', grade: 'I' },
  { koreanName: '제주고사리삼', scientificName: 'Mankyua chejuense', grade: 'I' },
  { koreanName: '털복주머니란', scientificName: 'Cypripedium guttatum', grade: 'I' },
  { koreanName: '풍란', scientificName: 'Neofinetia falcata', grade: 'I' },
  { koreanName: '한란', scientificName: 'Cymbidium kanran', grade: 'I' },
  // 멸종위기 야생생물 II급 · 식물 (환경부령 제1010호, 2022-12-09 시행)
  { koreanName: '가시연', scientificName: 'Euryale ferox', grade: 'II', aliases: ['가시연꽃'] },
  { koreanName: '개가시나무', scientificName: 'Quercus gilva', grade: 'II' },
  { koreanName: '갯대추', scientificName: 'Paliurus ramosissimus', grade: 'II' },
  { koreanName: '노랑만병초', scientificName: 'Rhododendron aureum', grade: 'II' },
  { koreanName: '노랑붓꽃', scientificName: 'Iris koreana', grade: 'II' },
  { koreanName: '단양쑥부쟁이', scientificName: 'Aster altaicus var. uchiyamae', grade: 'II' },
  { koreanName: '대청부채', scientificName: 'Iris dichotoma', grade: 'II' },
  { koreanName: '대흥란', scientificName: 'Cymbidium macrorhizon', grade: 'II' },
  { koreanName: '독미나리', scientificName: 'Cicuta virosa', grade: 'II' },
  { koreanName: '매화마름', scientificName: 'Ranunculus trichophyllus var. kadzusensis', grade: 'II' },
  { koreanName: '물고사리', scientificName: 'Ceratopteris thalictroides', grade: 'II' },
  { koreanName: '백부자', scientificName: 'Aconitum coreanum', grade: 'II' },
  { koreanName: '복주머니란', scientificName: 'Cypripedium macranthos', grade: 'II' },
  { koreanName: '산작약', scientificName: 'Paeonia obovata', grade: 'II' },
  { koreanName: '삼백초', scientificName: 'Saururus chinensis', grade: 'II' },
  { koreanName: '선제비꽃', scientificName: 'Viola raddeana', grade: 'II' },
  { koreanName: '세뿔투구꽃', scientificName: 'Aconitum austrokoreense', grade: 'II' },
  { koreanName: '솔나리', scientificName: 'Lilium cernuum', grade: 'II' },
  { koreanName: '순채', scientificName: 'Brasenia schreberi', grade: 'II' },
  { koreanName: '연잎꿩의다리', scientificName: 'Thalictrum coreanum', grade: 'II' },
  { koreanName: '왕제비꽃', scientificName: 'Viola websteri', grade: 'II' },
  { koreanName: '으름난초', scientificName: 'Cyrtosia septentrionalis', grade: 'II' },
  { koreanName: '전주물꼬리풀', scientificName: 'Dysophylla yatabeana', grade: 'II' },
  { koreanName: '제비붓꽃', scientificName: 'Iris laevigata', grade: 'II' },
  { koreanName: '조름나물', scientificName: 'Menyanthes trifoliata', grade: 'II' },
  { koreanName: '죽백란', scientificName: 'Cymbidium lancifolium', grade: 'II' },
  { koreanName: '지네발란', scientificName: 'Pelatantheria scolopendrifolia', grade: 'II' },
  { koreanName: '진노랑상사화', scientificName: 'Lycoris chinensis var. sinuata', grade: 'II' },
  { koreanName: '층층둥굴레', scientificName: 'Polygonatum stenophyllum', grade: 'II' },
  { koreanName: '칠보치마', scientificName: 'Metanarthecium luteoviride', grade: 'II' },
  { koreanName: '파초일엽', scientificName: 'Asplenium antiquum', grade: 'II' },
  { koreanName: '한라송이풀', scientificName: 'Pedicularis hallaisanensis', grade: 'II' },
  { koreanName: '해오라비난초', scientificName: 'Habenaria radiata', grade: 'II' },
  // 멸종위기 야생생물 I·II급 · 동물 (환경부령 제1010호, 2022-12-09 시행)
  { koreanName: '두루미', scientificName: 'Grus japonensis', grade: 'I' },
  { koreanName: '반달가슴곰', scientificName: 'Ursus thibetanus', grade: 'I' },
  { koreanName: '붉은점모시나비', scientificName: 'Parnassius bremeri', grade: 'I' },
  { koreanName: '산양', scientificName: 'Naemorhedus caudatus', grade: 'I' },
  { koreanName: '수달', scientificName: 'Lutra lutra', grade: 'I' },
  { koreanName: '수원청개구리', scientificName: 'Dryophytes suweonensis', grade: 'I' },
  { koreanName: '장수하늘소', scientificName: 'Callipogon relictus', grade: 'I' },
  { koreanName: '저어새', scientificName: 'Platalea minor', grade: 'I' },
  { koreanName: '황새', scientificName: 'Ciconia boyciana', grade: 'I' },
  { koreanName: '구렁이', scientificName: 'Elaphe schrenckii', grade: 'II' },
  { koreanName: '금개구리', scientificName: 'Pelophylax chosenicus', grade: 'II' },
  { koreanName: '꼬마잠자리', scientificName: 'Nannophya koreana', grade: 'II' },
  { koreanName: '남생이', scientificName: 'Mauremys reevesii', grade: 'II' },
  { koreanName: '담비', scientificName: 'Martes flavigula', grade: 'II' },
  { koreanName: '두점박이사슴벌레', scientificName: 'Prosopocoilus astacoides', grade: 'II' },
  { koreanName: '맹꽁이', scientificName: 'Kaloula borealis', grade: 'II' },
  { koreanName: '물수리', scientificName: 'Pandion haliaetus', grade: 'II' },
  { koreanName: '삵', scientificName: 'Prionailurus bengalensis', grade: 'II' },
  { koreanName: '수리부엉이', scientificName: 'Bubo bubo', grade: 'II' },
  { koreanName: '애기뿔소똥구리', scientificName: 'Copris tripartitus', grade: 'II' },
  { koreanName: '팔색조', scientificName: 'Pitta nympha', grade: 'II' },
  { koreanName: '하늘다람쥐', scientificName: 'Pteromys volans', grade: 'II' },
];

const PROTECTION_KEYWORDS = /보호종|멸종위기|천연기념물|희귀식물|\b(?:endangered|protected)\b/i;

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const KOREAN_SPECIES_PATTERNS = PROTECTED_SPECIES_LIST.flatMap((entry) => [
  entry.koreanName,
  ...(entry.aliases ?? []),
]).map((name) => new RegExp(`(?<![가-힣])${escapeRegex(name.normalize('NFC'))}(?![가-힣])`));

const SCIENTIFIC_SPECIES_PATTERNS = PROTECTED_SPECIES_LIST.map(
  (entry) =>
    new RegExp(
      `(?<![a-z])${escapeRegex(entry.scientificName.trim().toLowerCase().replace(/\s+/g, ' '))}(?![a-z])`,
    ),
);

export type ProtectedSpeciesInput =
  | string
  | {
      label?: string | null;
      scientificName?: string | null;
      protection?: 'unknown' | 'protected' | 'common';
    }
  | null
  | undefined;

export function isProtectedSpecies(input: ProtectedSpeciesInput): boolean {
  if (!input) return false;
  if (typeof input === 'object' && input.protection === 'protected') return true;
  const raw =
    typeof input === 'string'
      ? input
      : [input.label ?? '', input.scientificName ?? ''].filter(Boolean).join(' ');
  const normalized = raw.normalize('NFC').trim().replace(/\s+/g, ' ');
  if (!normalized) return false;
  if (PROTECTION_KEYWORDS.test(normalized)) return true;
  if (KOREAN_SPECIES_PATTERNS.some((pattern) => pattern.test(normalized))) return true;
  const lower = normalized.toLowerCase();
  return SCIENTIFIC_SPECIES_PATTERNS.some((pattern) => pattern.test(lower));
}

/** Convert a precise coordinate pair to a coarse 0.1-degree grid cell (about 10 km). */
export function toSharedGrid(place: Place): PublicGrid {
  const lat = Number(place.lat.toFixed(1)) || 0;
  const lon = Number(place.lon.toFixed(1)) || 0;
  return coarsePoint(lat, lon);
}

export function formatGridLabel(grid: PublicGrid): string {
  const latDir = grid.latitude < 0 ? 'S' : 'N';
  const lonDir = grid.longitude < 0 ? 'W' : 'E';
  return `${Math.abs(grid.latitude).toFixed(1)}°${latDir}, ${Math.abs(grid.longitude).toFixed(1)}°${lonDir}`;
}

export type SharedLocationResult =
  | { status: 'excluded'; reason: 'no-consent' | 'protected-species' | 'no-place'; grid: null }
  | { status: 'grid'; grid: PublicGrid; label: string };

/**
 * Prepare a location for shared output:
 * - No active consent -> excluded
 * - Protected species -> excluded
 * - Common species with consent -> coarse 0.1° grid only (precise coordinates dropped)
 */
export function prepareSharedLocation(input: {
  place: Place | null | undefined;
  consent?: Partial<LocationAccessConsent> | null;
  species?: ProtectedSpeciesInput;
}): SharedLocationResult {
  if (!hasLocationConsent(input.consent)) {
    return { status: 'excluded', reason: 'no-consent', grid: null };
  }
  if (isProtectedSpecies(input.species)) {
    return { status: 'excluded', reason: 'protected-species', grid: null };
  }
  if (!isValidPlace(input.place)) {
    return { status: 'excluded', reason: 'no-place', grid: null };
  }
  const grid = toSharedGrid(input.place);
  return { status: 'grid', grid, label: formatGridLabel(grid) };
}
