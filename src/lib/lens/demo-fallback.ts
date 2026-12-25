import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import {
  guestNameRequestSchema,
  guestSessionSchema,
  lensIdentifyResponseSchema,
  speciesGuideSchema,
  vaultRecordSchema,
  type GuestSession,
  type LensCandidate,
  type LensIdentifyResponse,
  type SpeciesGuide,
  type VaultRecord,
} from './contract';
import { CURATED_SPECIES_CATALOG, findCuratedGuide } from './species-catalog';

const DEMO_VAULT_DB_NAME = 'nature-lens-v2-demo-vault';
const DEMO_VAULT_DB_VERSION = 1;
const STORE_NAME = 'observations';

interface LensDemoDbSchema extends DBSchema {
  observations: {
    key: string;
    value: VaultRecord;
    indexes: {
      'by-owner': string;
    };
  };
}

const DEMO_CANDIDATE_PRESETS: Array<{ match: RegExp; candidates: LensCandidate[] }> = [
  {
    match: /dandelion|민들레/i,
    candidates: [
      { scientificName: 'Taraxacum officinale', commonName: '민들레', score: 0.89 },
      { scientificName: 'Ginkgo biloba', commonName: '은행나무', score: 0.34 },
      { scientificName: 'Cosmos bipinnatus', commonName: '코스모스', score: 0.14 },
    ],
  },
  {
    match: /maple|단풍/i,
    candidates: [
      { scientificName: 'Acer palmatum', commonName: '단풍나무', score: 0.91 },
      { scientificName: 'Ginkgo biloba', commonName: '은행나무', score: 0.34 },
      { scientificName: 'Pinus densiflora', commonName: '소나무', score: 0.12 },
    ],
  },
  {
    match: /monstera|몬스테라/i,
    candidates: [
      { scientificName: 'Monstera deliciosa', commonName: '몬스테라', score: 0.93 },
      { scientificName: 'Epipremnum aureum', commonName: '스킨답서스', score: 0.46 },
      { scientificName: 'Hibiscus syriacus', commonName: '무궁화', score: 0.11 },
    ],
  },
  {
    match: /pine|소나무/i,
    candidates: [
      { scientificName: 'Pinus densiflora', commonName: '소나무', score: 0.9 },
      { scientificName: 'Ginkgo biloba', commonName: '은행나무', score: 0.31 },
      { scientificName: 'Acer palmatum', commonName: '단풍나무', score: 0.14 },
    ],
  },
  {
    match: /cherry|벚/i,
    candidates: [
      { scientificName: 'Prunus × yedoensis', commonName: '왕벚나무', score: 0.88 },
      { scientificName: 'Rosa multiflora', commonName: '찔레꽃', score: 0.38 },
      { scientificName: 'Forsythia koreana', commonName: '개나리', score: 0.15 },
    ],
  },
  {
    match: /칠면초|suaeda|해홍|갯벌|염생/i,
    candidates: [
      { scientificName: 'Suaeda japonica', commonName: '칠면초', score: 0.9 },
      { scientificName: 'Suaeda maritima', commonName: '해홍나물', score: 0.44 },
      { scientificName: 'Phragmites australis', commonName: '갈대', score: 0.18 },
    ],
  },
  {
    match: /해당화|rugosa|갯메꽃|calystegia|해안/i,
    candidates: [
      { scientificName: 'Rosa rugosa', commonName: '해당화', score: 0.89 },
      { scientificName: 'Calystegia soldanella', commonName: '갯메꽃', score: 0.42 },
      { scientificName: 'Pinus thunbergii', commonName: '곰솔 (해송)', score: 0.17 },
    ],
  },
  {
    match: /뽕나무|morus|오디/i,
    candidates: [
      { scientificName: 'Morus alba', commonName: '뽕나무', score: 0.91 },
      { scientificName: 'Quercus variabilis', commonName: '굴참나무', score: 0.36 },
      { scientificName: 'Acer palmatum', commonName: '단풍나무', score: 0.14 },
    ],
  },
  {
    match: /굴참나무|참나무|quercus|도토리/i,
    candidates: [
      { scientificName: 'Quercus variabilis', commonName: '굴참나무', score: 0.88 },
      { scientificName: 'Pinus densiflora', commonName: '소나무', score: 0.35 },
      { scientificName: 'Morus alba', commonName: '뽕나무', score: 0.16 },
    ],
  },
  {
    match: /곰솔|해송|thunbergii/i,
    candidates: [
      { scientificName: 'Pinus thunbergii', commonName: '곰솔 (해송)', score: 0.9 },
      { scientificName: 'Pinus densiflora', commonName: '소나무', score: 0.47 },
      { scientificName: 'Rosa rugosa', commonName: '해당화', score: 0.14 },
    ],
  },
  {
    match: /갈대|억새|reed|phragmites/i,
    candidates: [
      { scientificName: 'Phragmites australis', commonName: '갈대', score: 0.89 },
      { scientificName: 'Setaria viridis', commonName: '강아지풀', score: 0.39 },
      { scientificName: 'Suaeda japonica', commonName: '칠면초', score: 0.15 },
    ],
  },
  {
    match: /제비꽃|viola/i,
    candidates: [
      { scientificName: 'Viola mandshurica', commonName: '제비꽃', score: 0.91 },
      { scientificName: 'Taraxacum officinale', commonName: '민들레', score: 0.36 },
      { scientificName: 'Trifolium repens', commonName: '토끼풀', score: 0.16 },
    ],
  },
  {
    match: /칡|pueraria/i,
    candidates: [
      { scientificName: 'Pueraria montana', commonName: '칡', score: 0.88 },
      { scientificName: 'Trifolium repens', commonName: '토끼풀', score: 0.33 },
      { scientificName: 'Quercus variabilis', commonName: '굴참나무', score: 0.15 },
    ],
  },
];

function extractSpeciesGuide(scientificName: string, commonName?: string): SpeciesGuide | null {
  const curated = findCuratedGuide(scientificName, commonName);
  if (!curated) return null;
  const { aliases: _aliases, ...rest } = curated;
  return speciesGuideSchema.parse(rest);
}

/** Static-hosting local demo identification used only when no backend endpoint is configured. */
export function identifyPlantPhotoLocalDemo(photoDataUrl: string, hintName = ''): LensIdentifyResponse {
  const hintMatch = hintName ? DEMO_CANDIDATE_PRESETS.find((preset) => preset.match.test(hintName)) : null;
  let candidates: LensCandidate[];
  if (hintMatch) {
    candidates = hintMatch.candidates;
  } else {
    let hash = 2166136261;
    const sampleLen = Math.min(photoDataUrl.length, 4096);
    for (let i = 0; i < sampleLen; i += 1) {
      hash ^= photoDataUrl.charCodeAt(i);
      hash = Math.imul(hash, 16777619) >>> 0;
    }
    const pool = CURATED_SPECIES_CATALOG;
    const idx = hash % pool.length;
    const first = pool[idx];
    const second = pool[(idx + 3) % pool.length];
    const third = pool[(idx + 7) % pool.length];
    candidates = [
      { scientificName: first.scientificName, commonName: first.koreanName, score: 0.84 },
      { scientificName: second.scientificName, commonName: second.koreanName, score: 0.41 },
      { scientificName: third.scientificName, commonName: third.koreanName, score: 0.19 },
    ];
  }

  const top = candidates[0];
  const guide = top ? extractSpeciesGuide(top.scientificName, top.commonName) : null;

  return lensIdentifyResponseSchema.parse({
    state: 'candidates',
    provider: 'local-demo',
    candidates,
    guide,
  });
}

/** Issues an isolated browser-demo guest identity when running on static hosting without an API server. */
export function createLocalDemoGuestSession(rawDisplayName: string): GuestSession {
  const { displayName } = guestNameRequestSchema.parse({ displayName: rawDisplayName });
  const rawCode = crypto.randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase();
  const claimCode = `${rawCode.slice(0, 4)}-${rawCode.slice(4, 8)}`;

  return guestSessionSchema.parse({
    mode: 'guest-name',
    ownerId: `guest:${crypto.randomUUID()}`,
    displayName,
    token: `lens-guest.browser-demo.${crypto.randomUUID().replace(/-/g, '')}`,
    claimCode,
    issuedAt: new Date().toISOString(),
  });
}

async function openDemoVaultDb(): Promise<IDBPDatabase<LensDemoDbSchema>> {
  return openDB<LensDemoDbSchema>(DEMO_VAULT_DB_NAME, DEMO_VAULT_DB_VERSION, {
    upgrade(db) {
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('by-owner', 'ownerId', { unique: false });
      }
    },
  });
}

export async function listLocalDemoVault(ownerId: string): Promise<VaultRecord[]> {
  const db = await openDemoVaultDb();
  try {
    const items = await db.getAllFromIndex(STORE_NAME, 'by-owner', ownerId);
    return items
      .map((item) => vaultRecordSchema.parse(item))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } finally {
    db.close();
  }
}

export async function saveLocalDemoVault(
  ownerId: string,
  input: {
    id?: string;
    photo: string;
    speciesKorean: string;
    scientificName: string;
    confidence: number;
    candidates: LensCandidate[];
    guide?: SpeciesGuide | null;
    notes?: string;
  },
): Promise<VaultRecord> {
  const db = await openDemoVaultDb();
  try {
    const id = input.id || crypto.randomUUID();
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const existing = await store.get(id);
    if (existing && existing.ownerId !== ownerId) {
      throw new Error('권한이 없는 기록이에요.');
    }

    const now = new Date().toISOString();
    const record = vaultRecordSchema.parse({
      id,
      ownerId,
      speciesKorean: input.speciesKorean,
      scientificName: input.scientificName,
      confidence: input.confidence,
      candidates: input.candidates,
      guide: input.guide ?? null,
      notes: (input.notes ?? '').trim(),
      observedOn: existing?.observedOn || now.slice(0, 10),
      photoUrl: input.photo,
      storageMode: 'browser-demo',
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    });
    await store.put(record);
    await tx.done;
    return record;
  } finally {
    db.close();
  }
}

export async function updateLocalDemoVault(
  ownerId: string,
  id: string,
  patch: {
    speciesKorean?: string;
    scientificName?: string;
    confidence?: number;
    notes?: string;
    guide?: SpeciesGuide | null;
  },
): Promise<VaultRecord> {
  const db = await openDemoVaultDb();
  try {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const existing = await store.get(id);
    if (!existing || existing.ownerId !== ownerId) {
      throw new Error('해당 기록을 찾을 수 없어요.');
    }

    const updated = vaultRecordSchema.parse({
      ...existing,
      speciesKorean: patch.speciesKorean ?? existing.speciesKorean,
      scientificName: patch.scientificName ?? existing.scientificName,
      confidence: patch.confidence ?? existing.confidence,
      notes: patch.notes !== undefined ? patch.notes.trim() : existing.notes,
      guide: patch.guide !== undefined ? patch.guide : existing.guide,
      updatedAt: new Date().toISOString(),
    });
    await store.put(updated);
    await tx.done;
    return updated;
  } finally {
    db.close();
  }
}

export async function deleteLocalDemoVault(ownerId: string, id: string): Promise<void> {
  const db = await openDemoVaultDb();
  try {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const existing = await store.get(id);
    if (!existing || existing.ownerId !== ownerId) {
      throw new Error('해당 기록을 찾을 수 없어요.');
    }
    await store.delete(id);
    await tx.done;
  } finally {
    db.close();
  }
}
