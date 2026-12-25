import { createHash, randomBytes, randomUUID, scrypt, scryptSync, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { promisify } from 'node:util';
import { containsForbiddenClaim } from '../src/lib/lens/contract.ts';
import {
  CAMP_CODE_RE,
  CAMP_MISSIONS,
  CAMP_REACTION_KEYS,
  DEFAULT_CAMP_TEAMS,
  PRESET_CAMP_BOARDS,
  campBoardResponseSchema,
  campBoardSummarySchema,
  campCardSchema,
  campCommentSchema,
  containsPersonalContact,
  normalizeCampCode,
} from '../src/lib/lens/camp-contract.ts';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_CARDS_PER_BOARD = 200;
const MAX_COMMENTS_PER_CARD = 100;
const DEFAULT_MAX_TOTAL_PHOTO_BYTES = 512 * 1024 * 1024;
const DEFAULT_MAX_BOARDS = 500;

const scryptAsync = promisify(scrypt);

function hashPin(pin, salt) {
  return scryptSync(String(pin || '').trim(), salt, 32).toString('hex');
}

async function hashPinAsync(pin, salt) {
  const derived = await scryptAsync(String(pin || '').trim(), salt, 32);
  return Buffer.from(derived).toString('hex');
}

function assertSafeCampText(fields) {
  for (const text of fields) {
    if (!text) continue;
    if (containsForbiddenClaim(text)) {
      throw new Error('safety-claim-blocked');
    }
    if (containsPersonalContact(text)) {
      throw new Error('personal-contact-blocked');
    }
  }
}

export class LensCampStore {
  constructor(
    vaultDir,
    { maxTotalPhotoBytes = DEFAULT_MAX_TOTAL_PHOTO_BYTES, maxBoards = DEFAULT_MAX_BOARDS } = {},
  ) {
    mkdirSync(vaultDir, { recursive: true, mode: 0o700 });
    this.photosDir = join(vaultDir, 'camp-photos');
    mkdirSync(this.photosDir, { recursive: true, mode: 0o700 });
    this.maxTotalPhotoBytes =
      Number.isFinite(maxTotalPhotoBytes) && maxTotalPhotoBytes > 0
        ? maxTotalPhotoBytes
        : DEFAULT_MAX_TOTAL_PHOTO_BYTES;
    this.maxBoards = Number.isFinite(maxBoards) && maxBoards > 0 ? maxBoards : DEFAULT_MAX_BOARDS;
    this.db = new DatabaseSync(join(vaultDir, 'camp.sqlite'));
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS camp_seeded_presets (
        class_code TEXT PRIMARY KEY,
        seeded_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS camp_boards (
        class_code TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        location TEXT NOT NULL,
        template TEXT NOT NULL,
        teams_json TEXT NOT NULL,
        missions_json TEXT NOT NULL,
        teacher_pin_salt TEXT NOT NULL,
        teacher_pin_hash TEXT NOT NULL,
        demo_pin_hint TEXT,
        creator_owner_id TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS camp_cards (
        id TEXT PRIMARY KEY,
        class_code TEXT NOT NULL,
        author_owner_id TEXT NOT NULL,
        author_name TEXT NOT NULL,
        team_name TEXT NOT NULL,
        mission_id TEXT NOT NULL,
        species_korean TEXT NOT NULL,
        scientific_name TEXT NOT NULL,
        photo_mode TEXT NOT NULL,
        preset_photo_path TEXT,
        photo_sha256 TEXT,
        photo_bytes INTEGER NOT NULL DEFAULT 0,
        note TEXT NOT NULL,
        one_word TEXT NOT NULL,
        pinned INTEGER NOT NULL DEFAULT 0,
        hidden INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_camp_cards_board
        ON camp_cards(class_code, pinned DESC, created_at DESC);
      CREATE TABLE IF NOT EXISTS camp_reactions (
        card_id TEXT NOT NULL,
        actor_id TEXT NOT NULL,
        reaction TEXT NOT NULL,
        created_at TEXT NOT NULL,
        PRIMARY KEY (card_id, actor_id, reaction)
      );
      CREATE TABLE IF NOT EXISTS camp_comments (
        id TEXT PRIMARY KEY,
        card_id TEXT NOT NULL,
        author_owner_id TEXT NOT NULL,
        author_name TEXT NOT NULL,
        text TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_camp_comments_card
        ON camp_comments(card_id, created_at ASC);
    `);
    const cardCols = this.db.prepare('PRAGMA table_info(camp_cards)').all().map((c) => c.name);
    if (!cardCols.includes('photo_bytes')) {
      this.db.exec('ALTER TABLE camp_cards ADD COLUMN photo_bytes INTEGER NOT NULL DEFAULT 0');
    }
    this.#seedPresetsOnce();
  }

  #seedPresetsOnce() {
    const now = new Date().toISOString();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      for (const preset of PRESET_CAMP_BOARDS) {
        const already = this.db
          .prepare('SELECT class_code FROM camp_seeded_presets WHERE class_code = ?')
          .get(preset.classCode);
        if (already) continue;

        const salt = randomBytes(16).toString('hex');
        const pinHash = hashPin(preset.teacherPin, salt);
        this.db
          .prepare(
            `INSERT OR IGNORE INTO camp_boards
             (class_code, title, location, template, teams_json, missions_json, teacher_pin_salt, teacher_pin_hash, demo_pin_hint, creator_owner_id, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            preset.classCode,
            preset.title,
            preset.location,
            preset.template,
            JSON.stringify(preset.teams),
            JSON.stringify(preset.missions),
            salt,
            pinHash,
            preset.demoTeacherPinHint,
            'system:preset',
            now,
            now,
          );

        for (const card of preset.cards) {
          this.db
            .prepare(
              `INSERT OR IGNORE INTO camp_cards
               (id, class_code, author_owner_id, author_name, team_name, mission_id, species_korean, scientific_name, photo_mode, preset_photo_path, photo_sha256, note, one_word, pinned, hidden, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'preset', ?, NULL, ?, ?, ?, 0, ?, ?)`,
            )
            .run(
              card.id,
              preset.classCode,
              card.authorOwnerId,
              card.authorName,
              card.teamName,
              card.missionId,
              card.speciesKorean,
              card.scientificName,
              card.photoUrl,
              card.note,
              card.oneWord,
              card.pinned ? 1 : 0,
              card.createdAt,
              card.createdAt,
            );

          for (const reaction of CAMP_REACTION_KEYS) {
            const count = Number(card.reactions[reaction] || 0);
            for (let i = 0; i < count; i += 1) {
              this.db
                .prepare(
                  'INSERT OR IGNORE INTO camp_reactions (card_id, actor_id, reaction, created_at) VALUES (?, ?, ?, ?)',
                )
                .run(card.id, `preset:fan-${i + 1}`, reaction, card.createdAt);
            }
          }

          for (const comment of card.comments) {
            this.db
              .prepare(
                `INSERT OR IGNORE INTO camp_comments (id, card_id, author_owner_id, author_name, text, created_at)
                 VALUES (?, ?, ?, ?, ?, ?)`,
              )
              .run(comment.id, card.id, comment.authorOwnerId, comment.authorName, comment.text, comment.createdAt);
          }
        }

        this.db
          .prepare('INSERT INTO camp_seeded_presets (class_code, seeded_at) VALUES (?, ?)')
          .run(preset.classCode, now);
      }
      this.db.exec('COMMIT');
    } catch (err) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // Ignore rollback failure.
      }
      throw err;
    }
  }

  #rowToBoardSummary(row) {
    return campBoardSummarySchema.parse({
      classCode: row.class_code,
      title: row.title,
      location: row.location,
      template: row.template,
      teams: JSON.parse(row.teams_json),
      missions: JSON.parse(row.missions_json),
      ...(row.demo_pin_hint ? { demoTeacherPinHint: row.demo_pin_hint } : {}),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    });
  }

  #buildCardFromMeta(row, counts, myReactions, comments) {
    const photoUrl = row.photo_mode === 'file' ? `/lens/camp/photo/${row.id}` : String(row.preset_photo_path || '');
    return campCardSchema.parse({
      id: row.id,
      classCode: row.class_code,
      authorOwnerId: row.author_owner_id,
      authorName: row.author_name,
      teamName: row.team_name,
      missionId: row.mission_id,
      speciesKorean: row.species_korean,
      scientificName: row.scientific_name,
      photoUrl,
      note: row.note,
      oneWord: row.one_word,
      reactions: counts,
      myReactions,
      pinned: Boolean(row.pinned),
      hidden: Boolean(row.hidden),
      comments,
      storageMode: 'server-camp',
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    });
  }

  #buildCardsBatch(cardRows, actorId = '') {
    if (cardRows.length === 0) return [];
    const cardIds = cardRows.map((r) => r.id);
    const placeholders = cardIds.map(() => '?').join(',');

    const countsMap = new Map();
    const myReactionsMap = new Map();
    const commentsMap = new Map();

    const countRows = this.db
      .prepare(`SELECT card_id, reaction, count(*) AS n FROM camp_reactions WHERE card_id IN (${placeholders}) GROUP BY card_id, reaction`)
      .all(...cardIds);
    for (const r of countRows) {
      let counts = countsMap.get(r.card_id);
      if (!counts) {
        counts = { sprout: 0, eye: 0, sparkle: 0, heart: 0 };
        countsMap.set(r.card_id, counts);
      }
      if (r.reaction in counts) counts[r.reaction] = Number(r.n);
    }

    if (actorId) {
      const myRows = this.db
        .prepare(`SELECT card_id, reaction FROM camp_reactions WHERE card_id IN (${placeholders}) AND actor_id = ?`)
        .all(...cardIds, actorId);
      for (const r of myRows) {
        if (!CAMP_REACTION_KEYS.includes(r.reaction)) continue;
        let list = myReactionsMap.get(r.card_id);
        if (!list) {
          list = [];
          myReactionsMap.set(r.card_id, list);
        }
        list.push(r.reaction);
      }
    }

    const commentRows = this.db
      .prepare(`SELECT * FROM camp_comments WHERE card_id IN (${placeholders}) ORDER BY created_at ASC`)
      .all(...cardIds);
    for (const c of commentRows) {
      let list = commentsMap.get(c.card_id);
      if (!list) {
        list = [];
        commentsMap.set(c.card_id, list);
      }
      if (list.length >= 120) continue;
      list.push(
        campCommentSchema.parse({
          id: c.id,
          authorOwnerId: c.author_owner_id,
          authorName: c.author_name,
          text: c.text,
          createdAt: c.created_at,
        }),
      );
    }

    return cardRows.map((row) =>
      this.#buildCardFromMeta(
        row,
        countsMap.get(row.id) || { sprout: 0, eye: 0, sparkle: 0, heart: 0 },
        myReactionsMap.get(row.id) || [],
        commentsMap.get(row.id) || [],
      ),
    );
  }

  #buildCard(row, actorId = '') {
    return this.#buildCardsBatch([row], actorId)[0];
  }

  getBoardWithCards(rawCode, actorId = '', includeHidden = false) {
    const classCode = normalizeCampCode(rawCode);
    if (!CAMP_CODE_RE.test(classCode)) return null;
    const boardRow = this.db.prepare('SELECT * FROM camp_boards WHERE class_code = ?').get(classCode);
    if (!boardRow) return null;

    const cardRows = includeHidden
      ? this.db
          .prepare('SELECT * FROM camp_cards WHERE class_code = ? ORDER BY pinned DESC, created_at DESC LIMIT 200')
          .all(classCode)
      : this.db
          .prepare(
            'SELECT * FROM camp_cards WHERE class_code = ? AND hidden = 0 ORDER BY pinned DESC, created_at DESC LIMIT 200',
          )
          .all(classCode);

    return campBoardResponseSchema.parse({
      board: this.#rowToBoardSummary(boardRow),
      cards: this.#buildCardsBatch(cardRows, actorId),
    });
  }

  boardExists(rawCode) {
    const classCode = normalizeCampCode(rawCode);
    if (!CAMP_CODE_RE.test(classCode)) return false;
    return Boolean(this.db.prepare('SELECT 1 FROM camp_boards WHERE class_code = ?').get(classCode));
  }

  getCardClassCode(cardId) {
    if (!UUID_RE.test(cardId)) return null;
    const row = this.db.prepare('SELECT class_code FROM camp_cards WHERE id = ?').get(cardId.toLowerCase());
    return row ? String(row.class_code) : null;
  }

  verifyTeacherPin(rawCode, pin) {
    const classCode = normalizeCampCode(rawCode);
    if (!CAMP_CODE_RE.test(classCode) || !pin) return false;
    const row = this.db
      .prepare('SELECT teacher_pin_salt, teacher_pin_hash FROM camp_boards WHERE class_code = ?')
      .get(classCode);
    if (!row) return false;
    const expected = Buffer.from(row.teacher_pin_hash, 'hex');
    const actual = Buffer.from(hashPin(pin, row.teacher_pin_salt), 'hex');
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  }

  async verifyTeacherPinAsync(rawCode, pin) {
    const classCode = normalizeCampCode(rawCode);
    if (!CAMP_CODE_RE.test(classCode) || !pin) return false;
    const row = this.db
      .prepare('SELECT teacher_pin_salt, teacher_pin_hash FROM camp_boards WHERE class_code = ?')
      .get(classCode);
    if (!row) return false;
    const expected = Buffer.from(row.teacher_pin_hash, 'hex');
    const actual = Buffer.from(await hashPinAsync(pin, row.teacher_pin_salt), 'hex');
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  }

  createBoard({ classCode, title, location, template, teams, teacherPin, creatorOwnerId }) {
    const code = normalizeCampCode(classCode);
    if (!CAMP_CODE_RE.test(code)) throw new Error('invalid-class-code');
    assertSafeCampText([title, location, ...(teams || [])]);

    const existing = this.db.prepare('SELECT class_code FROM camp_boards WHERE class_code = ?').get(code);
    if (existing) throw new Error('class-code-taken');
    const totalBoards = this.db.prepare('SELECT count(*) AS n FROM camp_boards').get();
    if (Number(totalBoards?.n ?? 0) >= this.maxBoards) {
      throw new Error('board-quota-exceeded');
    }

    const now = new Date().toISOString();
    const salt = randomBytes(16).toString('hex');
    const pinHash = hashPin(teacherPin, salt);
    const resolvedTeams = teams && teams.length ? teams : [...DEFAULT_CAMP_TEAMS];

    this.db
      .prepare(
        `INSERT INTO camp_boards
         (class_code, title, location, template, teams_json, missions_json, teacher_pin_salt, teacher_pin_hash, demo_pin_hint, creator_owner_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)`,
      )
      .run(
        code,
        title,
        location || '안성 오흥리 · 자연학습장',
        template || 'children-play',
        JSON.stringify(resolvedTeams),
        JSON.stringify(CAMP_MISSIONS),
        salt,
        pinHash,
        creatorOwnerId || null,
        now,
        now,
      );

    return this.getBoardWithCards(code, creatorOwnerId, false);
  }

  #photoFilePath(cardId) {
    if (!UUID_RE.test(cardId)) throw new Error('invalid-id');
    return join(this.photosDir, `${cardId.toLowerCase()}.jpg`);
  }

  /**
   * @param {{ classCode: string, actor: {id: string, displayName: string}, teamName: string,
   *   missionId: string, speciesKorean: string, scientificName: string, note: string, oneWord?: string,
   *   jpegBuffer?: Buffer | null, presetPhotoPath?: string, restoredId?: string | null,
   *   originalCardId?: string | null }} input
   */
  createCard({
    originalCardId = null,
    restoredId = null,
    classCode,
    actor,
    teamName,
    missionId,
    speciesKorean,
    scientificName,
    jpegBuffer = null,
    presetPhotoPath = '',
    note,
    oneWord = '',
  }) {
    const code = normalizeCampCode(classCode);
    const boardRow = this.db.prepare('SELECT class_code FROM camp_boards WHERE class_code = ?').get(code);
    if (!boardRow) throw new Error('board-not-found');

    assertSafeCampText([speciesKorean, scientificName, note, oneWord, teamName, missionId, actor?.displayName || '']);

    const id = restoredId || randomUUID().toLowerCase();
    const now = new Date().toISOString();
    let wroteFile = false;
    let filePath = '';

    this.db.exec('BEGIN IMMEDIATE');
    try {
      if (restoredId && this.db.prepare(
        'SELECT 1 FROM camp_cards WHERE class_code = ? AND id IN (?, ?)',
      ).get(code, restoredId, originalCardId)) {
        throw new Error('camp-card-already-restored');
      }
      const countRow = this.db
        .prepare('SELECT count(*) AS n FROM camp_cards WHERE class_code = ?')
        .get(code);
      if (Number(countRow?.n ?? 0) >= MAX_CARDS_PER_BOARD) {
        throw new Error('quota-exceeded');
      }

      let photoMode = 'preset';
      let photoSha256 = null;
      let storedPresetPath = presetPhotoPath || null;

      if (jpegBuffer) {
        const bytesRow = this.db
          .prepare('SELECT COALESCE(SUM(photo_bytes), 0) AS total FROM camp_cards')
          .get();
        if (Number(bytesRow?.total ?? 0) + jpegBuffer.byteLength > this.maxTotalPhotoBytes) {
          throw new Error('storage-quota-exceeded');
        }
        photoMode = 'file';
        storedPresetPath = null;
        photoSha256 = createHash('sha256').update(jpegBuffer).digest('hex');
        filePath = this.#photoFilePath(id);
        writeFileSync(filePath, jpegBuffer, { mode: 0o600 });
        wroteFile = true;
      }

      this.db
        .prepare(
          `INSERT INTO camp_cards
           (id, class_code, author_owner_id, author_name, team_name, mission_id, species_korean, scientific_name, photo_mode, preset_photo_path, photo_sha256, photo_bytes, note, one_word, pinned, hidden, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?)`,
        )
        .run(
          id,
          code,
          actor.id,
          actor.displayName || '탐험가',
          teamName,
          missionId,
          speciesKorean,
          scientificName || 'Plantae',
          photoMode,
          storedPresetPath,
          photoSha256,
          jpegBuffer ? jpegBuffer.byteLength : 0,
          note,
          oneWord,
          now,
          now,
        );

      this.db.prepare('UPDATE camp_boards SET updated_at = ? WHERE class_code = ?').run(now, code);
      const created = this.db.prepare('SELECT * FROM camp_cards WHERE id = ?').get(id);
      const card = this.#buildCard(created, actor.id);
      this.db.exec('COMMIT');
      return card;
    } catch (error) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // Ignore rollback failure.
      }
      if (wroteFile && filePath) rmSync(filePath, { force: true });
      throw error;
    }
  }

  readPhoto(cardId) {
    if (!UUID_RE.test(cardId)) return null;
    const cleanId = cardId.toLowerCase();
    const row = this.db
      .prepare("SELECT id FROM camp_cards WHERE id = ? AND photo_mode = 'file' AND hidden = 0")
      .get(cleanId);
    if (!row) return null;
    const filePath = this.#photoFilePath(cleanId);
    if (!existsSync(filePath)) return null;
    return readFileSync(filePath);
  }

  toggleReaction(cardId, actorId, reaction) {
    if (!UUID_RE.test(cardId)) return null;
    const cleanId = cardId.toLowerCase();
    const card = this.db.prepare('SELECT * FROM camp_cards WHERE id = ? AND hidden = 0').get(cleanId);
    if (!card) return null;
    if (!CAMP_REACTION_KEYS.includes(reaction)) throw new Error('invalid-reaction');

    const existing = this.db
      .prepare('SELECT 1 FROM camp_reactions WHERE card_id = ? AND actor_id = ? AND reaction = ?')
      .get(cleanId, actorId, reaction);
    const now = new Date().toISOString();

    if (existing) {
      this.db
        .prepare('DELETE FROM camp_reactions WHERE card_id = ? AND actor_id = ? AND reaction = ?')
        .run(cleanId, actorId, reaction);
    } else {
      this.db
        .prepare('INSERT INTO camp_reactions (card_id, actor_id, reaction, created_at) VALUES (?, ?, ?, ?)')
        .run(cleanId, actorId, reaction, now);
    }

    const updated = this.db.prepare('SELECT * FROM camp_cards WHERE id = ?').get(cleanId);
    return this.#buildCard(updated, actorId);
  }

  addComment(cardId, actor, text) {
    if (!UUID_RE.test(cardId)) return null;
    const cleanId = cardId.toLowerCase();
    const card = this.db.prepare('SELECT * FROM camp_cards WHERE id = ? AND hidden = 0').get(cleanId);
    if (!card) return null;

    assertSafeCampText([text, actor?.displayName || '']);

    const countRow = this.db
      .prepare('SELECT count(*) AS n FROM camp_comments WHERE card_id = ?')
      .get(cleanId);
    if (Number(countRow?.n ?? 0) >= MAX_COMMENTS_PER_CARD) {
      throw new Error('comment-limit-reached');
    }

    const now = new Date().toISOString();
    const commentId = randomUUID().toLowerCase();
    this.db
      .prepare(
        `INSERT INTO camp_comments (id, card_id, author_owner_id, author_name, text, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(commentId, cleanId, actor.id, actor.displayName || '탐험가', text, now);

    const updated = this.db.prepare('SELECT * FROM camp_cards WHERE id = ?').get(cleanId);
    return this.#buildCard(updated, actor.id);
  }

  moderateCard(cardId, { teacherPin, pinned, hidden }, actorId = '', { pinVerified = false } = {}) {
    if (!UUID_RE.test(cardId)) return null;
    const cleanId = cardId.toLowerCase();
    const row = this.db.prepare('SELECT * FROM camp_cards WHERE id = ?').get(cleanId);
    if (!row) return null;
    if (!pinVerified && !this.verifyTeacherPin(row.class_code, teacherPin)) {
      throw new Error('teacher-pin-denied');
    }

    const nextPinned = pinned !== undefined ? (pinned ? 1 : 0) : row.pinned;
    const nextHidden = hidden !== undefined ? (hidden ? 1 : 0) : row.hidden;
    const now = new Date().toISOString();
    this.db
      .prepare('UPDATE camp_cards SET pinned = ?, hidden = ?, updated_at = ? WHERE id = ?')
      .run(nextPinned, nextHidden, now, cleanId);

    const updated = this.db.prepare('SELECT * FROM camp_cards WHERE id = ?').get(cleanId);
    return this.#buildCard(updated, actorId);
  }

  deleteCard(cardId, { actorId = '', teacherPin = '', pinVerified = false } = {}) {
    if (!UUID_RE.test(cardId)) return false;
    const cleanId = cardId.toLowerCase();
    const row = this.db.prepare('SELECT * FROM camp_cards WHERE id = ?').get(cleanId);
    if (!row) return false;

    const isOwner = Boolean(actorId && row.author_owner_id === actorId);
    const isTeacher = Boolean(pinVerified || (teacherPin && this.verifyTeacherPin(row.class_code, teacherPin)));
    if (!isOwner && !isTeacher) {
      throw new Error('forbidden');
    }

    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db.prepare('DELETE FROM camp_reactions WHERE card_id = ?').run(cleanId);
      this.db.prepare('DELETE FROM camp_comments WHERE card_id = ?').run(cleanId);
      this.db.prepare('DELETE FROM camp_cards WHERE id = ?').run(cleanId);
      this.db.exec('COMMIT');
    } catch (err) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // Ignore rollback failure.
      }
      throw err;
    }

    if (row.photo_mode === 'file') {
      rmSync(this.#photoFilePath(cleanId), { force: true });
    }
    return true;
  }

  getStorageUsage() {
    const bytesRow = this.db
      .prepare('SELECT COALESCE(SUM(photo_bytes), 0) AS totalBytes, count(*) AS totalCards FROM camp_cards')
      .get();
    const boardsRow = this.db.prepare('SELECT count(*) AS totalBoards FROM camp_boards').get();
    return {
      totalBytes: Number(bytesRow?.totalBytes ?? 0),
      maxTotalBytes: this.maxTotalPhotoBytes,
      totalBoards: Number(boardsRow?.totalBoards ?? 0),
      totalCards: Number(bytesRow?.totalCards ?? 0),
    };
  }

  close() {
    this.db.close();
  }
}
