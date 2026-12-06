import { createHash, createHmac, randomBytes, randomUUID, scrypt, scryptSync, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { promisify } from 'node:util';
import {
  STANDARD_SAFETY_NOTICE,
  containsForbiddenClaim,
  guestNameRequestSchema,
  speciesGuideSchema,
  vaultRecordSchema,
} from '../src/lib/lens/contract.ts';

const scryptAsync = promisify(scrypt);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const GUEST_OWNER_RE = /^guest:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_OBSERVATIONS_PER_OWNER = 200;
const MAX_CACHED_GUIDES = 5000;
const DEFAULT_MAX_TOTAL_PHOTO_BYTES = 512 * 1024 * 1024;
const GUEST_TOKEN_TTL_SEC = 30 * 24 * 60 * 60;
const CLAIM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function normalizeSciKey(name) {
  return String(name || '')
    .normalize('NFC')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function ownerBucketDir(photosRoot, ownerId) {
  const hash = createHash('sha256').update(ownerId).digest('hex').slice(0, 32);
  return join(photosRoot, hash);
}

function loadOrCreateSecret(vaultDir, explicitSecret, explicitSecretPath = '') {
  if (explicitSecret !== undefined && explicitSecret !== '') {
    if (String(explicitSecret).length < 32) {
      throw new Error('LENS_GUEST_AUTH_SECRET must be at least 32 characters');
    }
    return String(explicitSecret);
  }
  const secretPath = explicitSecretPath || join(vaultDir, '.guest-hmac-secret');
  mkdirSync(dirname(secretPath), { recursive: true, mode: 0o700 });
  if (existsSync(secretPath)) {
    const existing = readFileSync(secretPath, 'utf8').trim();
    if (existing.length >= 32) return existing;
  }
  const generated = randomBytes(32).toString('hex');
  writeFileSync(secretPath, generated, { mode: 0o600 });
  return generated;
}

function generateClaimCode() {
  const bytes = randomBytes(8);
  let out = '';
  for (let i = 0; i < 8; i++) {
    out += CLAIM_ALPHABET[bytes[i] % CLAIM_ALPHABET.length];
    if (i === 3) out += '-';
  }
  return out;
}

function hashClaimCode(code, salt) {
  return scryptSync(String(code || '').trim().toUpperCase(), salt, 32).toString('hex');
}

async function hashClaimCodeAsync(code, salt) {
  const derived = await scryptAsync(String(code || '').trim().toUpperCase(), salt, 32);
  return Buffer.from(derived).toString('hex');
}

function scrubStoredGuide(guide) {
  if (!guide) return null;
  const parsed = speciesGuideSchema.parse(guide);
  const sanitizeStr = (s, fallback) => (containsForbiddenClaim(s) ? fallback : s);
  const safeSci = sanitizeStr(parsed.scientificName, 'Plantae');
  return speciesGuideSchema.parse({
    ...parsed,
    scientificName: safeSci,
    koreanName: sanitizeStr(parsed.koreanName, '야외 관찰 식물'),
    familyKorean: sanitizeStr(parsed.familyKorean, '야외 관찰 식물'),
    tagline: sanitizeStr(parsed.tagline, '잎과 꽃 특징으로 구별하는 식물입니다.'),
    keyFeatures: parsed.keyFeatures.map((f) => sanitizeStr(f, '잎과 줄기 구조를 관찰해 보세요.')),
    similarSpecies: parsed.similarSpecies.map((s) => ({
      ...s,
      name: sanitizeStr(s.name, '가까운 종 식물'),
      ...(s.scientificName ? { scientificName: sanitizeStr(s.scientificName, '') || undefined } : {}),
      difference: sanitizeStr(s.difference, '잎 가장자리와 꽃 모양을 비교해 보세요.'),
    })),
    seasonStory: sanitizeStr(parsed.seasonStory, '계절에 따라 잎과 꽃의 모습이 달라집니다.'),
    growingBasics: {
      ...parsed.growingBasics,
      light: sanitizeStr(parsed.growingBasics.light, '자연광 또는 밝은 간접광'),
      water: sanitizeStr(parsed.growingBasics.water, '배수 좋은 환경에서 적정 수분'),
      soilAndTemp: sanitizeStr(parsed.growingBasics.soilAndTemp, '배수가 잘되는 토양'),
    },
    suggestedQuestions: parsed.suggestedQuestions.map((q) => sanitizeStr(q, '비슷한 식물과 어떻게 구별하나요?')),
    safetyNotice: STANDARD_SAFETY_NOTICE,
  });
}

export class LensVaultStore {
  constructor(
    vaultDir,
    { guestSecret = '', guestSecretPath = '', maxTotalPhotoBytes = DEFAULT_MAX_TOTAL_PHOTO_BYTES } = {},
  ) {
    mkdirSync(vaultDir, { recursive: true, mode: 0o700 });
    this.vaultDir = vaultDir;
    this.photosDir = join(vaultDir, 'photos');
    mkdirSync(this.photosDir, { recursive: true, mode: 0o700 });
    this.maxTotalPhotoBytes =
      Number.isFinite(maxTotalPhotoBytes) && maxTotalPhotoBytes > 0
        ? maxTotalPhotoBytes
        : DEFAULT_MAX_TOTAL_PHOTO_BYTES;
    this.secret = loadOrCreateSecret(vaultDir, guestSecret, guestSecretPath);
    this.db = new DatabaseSync(join(vaultDir, 'vault.sqlite'));
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS guest_identities (
        owner_id TEXT PRIMARY KEY,
        display_name TEXT NOT NULL,
        claim_salt TEXT NOT NULL,
        claim_hash TEXT NOT NULL,
        token_version INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS vault_observations (
        id TEXT PRIMARY KEY,
        owner_id TEXT NOT NULL,
        photo_sha256 TEXT NOT NULL,
        photo_bytes INTEGER NOT NULL DEFAULT 0,
        species_korean TEXT NOT NULL,
        scientific_name TEXT NOT NULL,
        confidence REAL NOT NULL,
        candidates_json TEXT NOT NULL,
        guide_json TEXT,
        notes TEXT NOT NULL,
        observed_on TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_vault_owner_updated
        ON vault_observations(owner_id, updated_at DESC);
      CREATE TABLE IF NOT EXISTS species_guides_cache (
        scientific_name_key TEXT PRIMARY KEY,
        scientific_name TEXT NOT NULL,
        korean_name TEXT NOT NULL,
        guide_json TEXT NOT NULL,
        source TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);
    const obsCols = this.db.prepare('PRAGMA table_info(vault_observations)').all().map((c) => c.name);
    if (!obsCols.includes('photo_bytes')) {
      this.db.exec('ALTER TABLE vault_observations ADD COLUMN photo_bytes INTEGER NOT NULL DEFAULT 0');
    }
    // Upgrade legacy Round 1 guest_identities table if claim_salt column is missing
    const cols = this.db.prepare('PRAGMA table_info(guest_identities)').all().map((c) => c.name);
    if (!cols.includes('claim_salt')) {
      this.db.exec(`
        DROP TABLE IF EXISTS guest_identities;
        CREATE TABLE guest_identities (
          owner_id TEXT PRIMARY KEY,
          display_name TEXT NOT NULL,
          claim_salt TEXT NOT NULL,
          claim_hash TEXT NOT NULL,
          token_version INTEGER NOT NULL DEFAULT 1,
          created_at TEXT NOT NULL
        );
      `);
    }
  }

  revokeGuestTokens(ownerId) {
    if (!GUEST_OWNER_RE.test(String(ownerId || ''))) return false;
    const res = this.db
      .prepare('UPDATE guest_identities SET token_version = token_version + 1 WHERE owner_id = ?')
      .run(ownerId);
    return Number(res.changes) > 0;
  }

  #finalizeGuestSession(ownerId, displayName, tokenVersion, returnedClaimCode) {
    const nowSec = Math.floor(Date.now() / 1000);
    const nowIso = new Date(nowSec * 1000).toISOString();
    const payload = Buffer.from(
      JSON.stringify({
        typ: 'lens-guest-v1',
        sub: ownerId,
        name: displayName,
        ver: tokenVersion,
        iat: nowSec,
        exp: nowSec + GUEST_TOKEN_TTL_SEC,
      }),
    ).toString('base64url');
    const sig = createHmac('sha256', this.secret).update(payload).digest('base64url');
    return {
      mode: 'guest-name',
      ownerId: String(ownerId),
      displayName: String(displayName),
      token: `lens-guest.${payload}.${sig}`,
      ...(returnedClaimCode ? { claimCode: returnedClaimCode } : {}),
      issuedAt: nowIso,
    };
  }

  issueGuestNameSession(rawDisplayName, { claimOwnerId = '', claimCode = '' } = {}) {
    const clean = guestNameRequestSchema.shape.displayName.parse(String(rawDisplayName || ''));
    const nowIso = new Date().toISOString();

    let ownerId;
    let displayName = clean;
    let tokenVersion = 1;
    let returnedClaimCode;

    if (claimOwnerId || claimCode) {
      if (!GUEST_OWNER_RE.test(claimOwnerId) || !claimCode) {
        throw new Error('guest-claim-denied');
      }
      const row = this.db
        .prepare('SELECT owner_id, display_name, claim_salt, claim_hash, token_version FROM guest_identities WHERE owner_id = ?')
        .get(claimOwnerId);
      if (!row) throw new Error('guest-claim-denied');
      const expected = Buffer.from(row.claim_hash, 'hex');
      const actual = Buffer.from(hashClaimCode(claimCode, row.claim_salt), 'hex');
      if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
        throw new Error('guest-claim-denied');
      }
      ownerId = String(row.owner_id);
      displayName = String(row.display_name);
      tokenVersion = Number(row.token_version) || 1;
    } else {
      ownerId = `guest:${randomUUID()}`;
      returnedClaimCode = generateClaimCode();
      const salt = randomBytes(16).toString('hex');
      const hash = hashClaimCode(returnedClaimCode, salt);
      this.db
        .prepare(
          'INSERT INTO guest_identities (owner_id, display_name, claim_salt, claim_hash, token_version, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        )
        .run(ownerId, clean, salt, hash, 1, nowIso);
    }

    return this.#finalizeGuestSession(ownerId, displayName, tokenVersion, returnedClaimCode);
  }

  async issueGuestNameSessionAsync(rawDisplayName, { claimOwnerId = '', claimCode = '' } = {}) {
    const clean = guestNameRequestSchema.shape.displayName.parse(String(rawDisplayName || ''));
    const nowIso = new Date().toISOString();

    let ownerId;
    let displayName = clean;
    let tokenVersion = 1;
    let returnedClaimCode;

    if (claimOwnerId || claimCode) {
      if (!GUEST_OWNER_RE.test(claimOwnerId) || !claimCode) {
        throw new Error('guest-claim-denied');
      }
      const row = this.db
        .prepare('SELECT owner_id, display_name, claim_salt, claim_hash, token_version FROM guest_identities WHERE owner_id = ?')
        .get(claimOwnerId);
      if (!row) throw new Error('guest-claim-denied');
      const expected = Buffer.from(row.claim_hash, 'hex');
      const actual = Buffer.from(await hashClaimCodeAsync(claimCode, row.claim_salt), 'hex');
      if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
        throw new Error('guest-claim-denied');
      }
      ownerId = String(row.owner_id);
      displayName = String(row.display_name);
      tokenVersion = Number(row.token_version) || 1;
    } else {
      ownerId = `guest:${randomUUID()}`;
      returnedClaimCode = generateClaimCode();
      const salt = randomBytes(16).toString('hex');
      const hash = await hashClaimCodeAsync(returnedClaimCode, salt);
      this.db
        .prepare(
          'INSERT INTO guest_identities (owner_id, display_name, claim_salt, claim_hash, token_version, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        )
        .run(ownerId, clean, salt, hash, 1, nowIso);
    }

    return this.#finalizeGuestSession(ownerId, displayName, tokenVersion, returnedClaimCode);
  }

  verifyGuestNameToken(token) {
    if (typeof token !== 'string' || !token.startsWith('lens-guest.')) return null;
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [, payload, sig] = parts;
    if (!payload || !sig) return null;
    const expected = createHmac('sha256', this.secret).update(payload).digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
    try {
      const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
      const nowSec = Math.floor(Date.now() / 1000);
      if (parsed?.typ !== 'lens-guest-v1') return null;
      if (!GUEST_OWNER_RE.test(String(parsed.sub || ''))) return null;
      if (typeof parsed.exp !== 'number' || parsed.exp <= nowSec) return null;

      const row = this.db
        .prepare('SELECT token_version, display_name FROM guest_identities WHERE owner_id = ?')
        .get(parsed.sub);
      if (!row || Number(row.token_version) !== Number(parsed.ver)) return null;

      return { id: parsed.sub, isAnonymous: true, displayName: String(row.display_name || ''), authType: 'guest-name' };
    } catch {
      return null;
    }
  }

  #rowToRecord(row) {
    return vaultRecordSchema.parse({
      id: row.id,
      ownerId: row.owner_id,
      speciesKorean: row.species_korean,
      scientificName: row.scientific_name,
      confidence: Number(row.confidence),
      candidates: JSON.parse(row.candidates_json),
      guide: row.guide_json ? speciesGuideSchema.parse(JSON.parse(row.guide_json)) : null,
      notes: row.notes,
      observedOn: row.observed_on,
      photoUrl: `/lens/vault/photo/${row.id}`,
      storageMode: 'server-vault',
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    });
  }

  #photoFilePath(ownerId, id) {
    if (!UUID_RE.test(id)) throw new Error('invalid-id');
    const dir = ownerBucketDir(this.photosDir, ownerId);
    return { dir, filePath: join(dir, `${id.toLowerCase()}.jpg`) };
  }

  createObservation(ownerId, input, jpegBuffer) {
    const id = (input.id && UUID_RE.test(input.id) ? input.id : randomUUID()).toLowerCase();
    const sha256 = createHash('sha256').update(jpegBuffer).digest('hex');
    const now = new Date().toISOString();
    const observedOn = input.observedOn || now.slice(0, 10);
    const safeGuide = scrubStoredGuide(input.guide);
    const guideJson = safeGuide ? JSON.stringify(safeGuide) : null;

    let wroteNewFile = false;
    let targetFilePath = '';
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const existing = this.db.prepare('SELECT * FROM vault_observations WHERE id = ?').get(id);
      if (existing) {
        if (existing.owner_id !== ownerId) throw new Error('id-conflict');
        this.db.exec('COMMIT');
        return this.#rowToRecord(existing);
      }

      const countRow = this.db
        .prepare('SELECT count(*) AS n FROM vault_observations WHERE owner_id = ?')
        .get(ownerId);
      if (Number(countRow?.n ?? 0) >= MAX_OBSERVATIONS_PER_OWNER) {
        throw new Error('quota-exceeded');
      }

      const bytesRow = this.db
        .prepare('SELECT COALESCE(SUM(photo_bytes), 0) AS total FROM vault_observations')
        .get();
      if (Number(bytesRow?.total ?? 0) + jpegBuffer.byteLength > this.maxTotalPhotoBytes) {
        throw new Error('storage-quota-exceeded');
      }

      const { dir, filePath } = this.#photoFilePath(ownerId, id);
      targetFilePath = filePath;
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      writeFileSync(filePath, jpegBuffer, { mode: 0o600 });
      wroteNewFile = true;

      this.db
        .prepare(
          `INSERT INTO vault_observations
           (id, owner_id, photo_sha256, photo_bytes, species_korean, scientific_name, confidence, candidates_json, guide_json, notes, observed_on, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          id,
          ownerId,
          sha256,
          jpegBuffer.byteLength,
          input.speciesKorean,
          input.scientificName,
          input.confidence,
          JSON.stringify(input.candidates),
          guideJson,
          input.notes || '',
          observedOn,
          now,
          now,
        );

      const created = this.db
        .prepare('SELECT * FROM vault_observations WHERE id = ? AND owner_id = ?')
        .get(id, ownerId);
      this.db.exec('COMMIT');
      return this.#rowToRecord(created);
    } catch (error) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // Ignore rollback failure.
      }
      if (wroteNewFile && targetFilePath) {
        rmSync(targetFilePath, { force: true });
      }
      throw error;
    }
  }

  listObservations(ownerId) {
    const rows = this.db
      .prepare('SELECT * FROM vault_observations WHERE owner_id = ? ORDER BY updated_at DESC LIMIT 500')
      .all(ownerId);
    return rows.map((row) => this.#rowToRecord(row));
  }

  getObservation(ownerId, id) {
    if (!UUID_RE.test(id)) return null;
    const row = this.db
      .prepare('SELECT * FROM vault_observations WHERE id = ? AND owner_id = ?')
      .get(id.toLowerCase(), ownerId);
    return row ? this.#rowToRecord(row) : null;
  }

  updateObservation(ownerId, id, patch) {
    if (!UUID_RE.test(id)) return null;
    const cleanId = id.toLowerCase();
    const row = this.db
      .prepare('SELECT * FROM vault_observations WHERE id = ? AND owner_id = ?')
      .get(cleanId, ownerId);
    if (!row) return null;

    const now = new Date().toISOString();
    const speciesKorean = patch.speciesKorean ?? row.species_korean;
    const scientificName = patch.scientificName ?? row.scientific_name;
    const confidence = patch.confidence !== undefined ? patch.confidence : Number(row.confidence);
    const notes = patch.notes !== undefined ? patch.notes : row.notes;
    const safeGuide = patch.guide !== undefined ? scrubStoredGuide(patch.guide) : undefined;
    const guideJson = safeGuide !== undefined ? (safeGuide ? JSON.stringify(safeGuide) : null) : row.guide_json;

    this.db
      .prepare(
        `UPDATE vault_observations
         SET species_korean = ?, scientific_name = ?, confidence = ?, notes = ?, guide_json = ?, updated_at = ?
         WHERE id = ? AND owner_id = ?`,
      )
      .run(speciesKorean, scientificName, confidence, notes, guideJson, now, cleanId, ownerId);

    const updated = this.db
      .prepare('SELECT * FROM vault_observations WHERE id = ? AND owner_id = ?')
      .get(cleanId, ownerId);
    return this.#rowToRecord(updated);
  }

  deleteObservation(ownerId, id) {
    if (!UUID_RE.test(id)) return false;
    const cleanId = id.toLowerCase();
    const result = this.db
      .prepare('DELETE FROM vault_observations WHERE id = ? AND owner_id = ?')
      .run(cleanId, ownerId);
    if (!result.changes) return false;
    const { filePath } = this.#photoFilePath(ownerId, cleanId);
    rmSync(filePath, { force: true });
    return true;
  }

  readPhoto(ownerId, id) {
    if (!UUID_RE.test(id)) return null;
    const cleanId = id.toLowerCase();
    const row = this.db
      .prepare('SELECT id FROM vault_observations WHERE id = ? AND owner_id = ?')
      .get(cleanId, ownerId);
    if (!row) return null;
    const { filePath } = this.#photoFilePath(ownerId, cleanId);
    if (!existsSync(filePath)) return null;
    return readFileSync(filePath);
  }

  getCachedGuide(scientificName) {
    const key = normalizeSciKey(scientificName);
    if (!key) return null;
    const row = this.db
      .prepare('SELECT guide_json FROM species_guides_cache WHERE scientific_name_key = ?')
      .get(key);
    if (!row) return null;
    try {
      return speciesGuideSchema.parse({
        ...JSON.parse(row.guide_json),
        source: 'gemini-cached',
      });
    } catch {
      return null;
    }
  }

  saveCachedGuide(guide) {
    const validated = scrubStoredGuide(guide);
    if (!validated) return;
    const key = normalizeSciKey(validated.scientificName);
    if (!key) return;
    const count = this.db.prepare('SELECT count(*) AS n FROM species_guides_cache').get();
    if (Number(count?.n ?? 0) >= MAX_CACHED_GUIDES) {
      this.db.exec(
        'DELETE FROM species_guides_cache WHERE scientific_name_key IN (SELECT scientific_name_key FROM species_guides_cache ORDER BY updated_at ASC LIMIT 200)',
      );
    }
    this.db
      .prepare(
        `INSERT INTO species_guides_cache (scientific_name_key, scientific_name, korean_name, guide_json, source, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(scientific_name_key) DO UPDATE SET
           korean_name = excluded.korean_name,
           guide_json = excluded.guide_json,
           source = excluded.source,
           updated_at = excluded.updated_at`,
      )
      .run(
        key,
        validated.scientificName,
        validated.koreanName,
        JSON.stringify(validated),
        validated.source,
        new Date().toISOString(),
      );
  }

  getStorageUsage() {
    const row = this.db
      .prepare('SELECT COALESCE(SUM(photo_bytes), 0) AS totalBytes, count(*) AS totalRecords FROM vault_observations')
      .get();
    return {
      totalBytes: Number(row?.totalBytes ?? 0),
      maxTotalBytes: this.maxTotalPhotoBytes,
      totalRecords: Number(row?.totalRecords ?? 0),
    };
  }

  close() {
    this.db.close();
  }
}
