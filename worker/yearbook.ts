import {
  actionSchema,
  DAYS,
  INVITE_LIFETIME,
  type BookAction,
  type Club,
  type Reply,
} from '../src/lib/almanac';
import { sharedJpeg } from '../src/lib/almanac-photo';
import { json, readLimited, PayloadTooLarge } from './http';

type Env = { ALMANAC: DurableObjectNamespace; ASSETS: Fetcher; ADMIN_EXPORT_TOKEN?: string };
type Row = Record<string, SqlStorageValue>;
type Membership = { groupId: string; id: string; userId: string; owner: number; alias: string };
type GroupRow = { id: string; name: string; invite: string | null; until: number };
type EntryRow = {
  id: string;
  tree: string;
  author: string;
  date: string;
  phase: string;
  note: string;
  question: string;
  monthly: number;
  annual: number;
  rev: number;
};
const photoRoute = /^\/api\/book\/photo\/([a-f0-9-]{36})$/;
// Operator-only export (Banglee 12-26): group records stay out of public feeds, but an operator
// (or an agent the operator runs) can pull them to draft reviews, notices and promo material.
// Gated by a Worker secret; disabled when the secret is missing or shorter than 32 characters.
const exportRoute = '/api/book/admin/export';
const exportPhotoRoute = /^\/api\/book\/admin\/photo\/([a-f0-9-]{36})$/;
const EXPORT_PAGE = 200;
const SESSION_DAYS = 365;
const privateHeaders = {
  'Cross-Origin-Resource-Policy': 'same-origin',
  Vary: 'Cookie',
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};
const respond = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  json(body, status, { ...privateHeaders, ...headers });
const fail = (error: string, status = 400) => respond({ error }, status);
const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
const secret = () => hex(crypto.getRandomValues(new Uint8Array(24)));
const hash = async (s: string) =>
  hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))));
const uuid = () => crypto.randomUUID();
class Rejected extends Error {
  constructor(
    public status: number,
    reason: string,
  ) {
    super(reason);
  }
}
function reject(status: number, reason: string): never {
  throw new Rejected(status, reason);
}

/** True only for a Bearer token equal to the configured secret (compared as hashes). */
export async function operatorAllowed(req: Request, env: Pick<Env, 'ADMIN_EXPORT_TOKEN'>) {
  const secretValue = env.ADMIN_EXPORT_TOKEN || '';
  if (secretValue.length < 32) return false;
  const given = /^Bearer (.+)$/.exec(req.headers.get('Authorization') || '')?.[1] || '';
  if (!given) return false;
  const [a, b] = await Promise.all([hash(given), hash(secretValue)]);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0 && a.length === b.length;
}

export default {
  async fetch(req: Request, env: Env) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    if (url.pathname === '/api/book/health' && req.method === 'GET')
      return respond({ ok: true, service: 'nature-lens-yearbook' });
    if (url.pathname === exportRoute || exportPhotoRoute.test(url.pathname)) {
      if (req.method !== 'GET') return fail('method', 405);
      if (!(await operatorAllowed(req, env))) return fail('missing', 404);
      try {
        return await env.ALMANAC.get(env.ALMANAC.idFromName('yearbook-v1')).fetch(req);
      } catch {
        return fail('busy', 503);
      }
    }
    if (url.pathname !== '/api/book' && !photoRoute.test(url.pathname)) return fail('missing', 404);
    if (req.method !== 'GET' && !(req.method === 'POST' && url.pathname === '/api/book'))
      return fail('method', 405);
    const origin = req.headers.get('Origin');
    const site = req.headers.get('Sec-Fetch-Site');
    if ((origin && origin !== url.origin) || (site && !['same-origin', 'none'].includes(site)))
      return fail('origin', 403);
    if (
      req.method === 'POST' &&
      (origin !== url.origin ||
        req.headers.get('X-Yearbook') !== '1' ||
        req.headers.get('Content-Type')?.split(';')[0].trim() !== 'application/json')
    )
      return fail('origin', 403);
    if (Number(req.headers.get('Content-Length') || 0) > 530000) return fail('too-large', 413);
    try {
      const storage = env.ALMANAC.get(env.ALMANAC.idFromName('yearbook-v1'));
      return await storage.fetch(req);
    } catch {
      return fail('busy', 503);
    }
  },
};

// A single transaction domain keeps membership, revocation, and photo reads consistent.
// Identity is bound to a high-entropy, host-only cookie. Invite links never confer authorship.
export class YearbookStore {
  private sql: SqlStorage;
  constructor(private ctx: DurableObjectState) {
    this.sql = ctx.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS devices(token TEXT PRIMARY KEY, userId TEXT NOT NULL, expires INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS deviceUsers ON devices(userId);
      CREATE INDEX IF NOT EXISTS deviceExpiry ON devices(expires);
      CREATE TABLE IF NOT EXISTS recovery(keyHash TEXT PRIMARY KEY, userId TEXT UNIQUE NOT NULL);
      CREATE TABLE IF NOT EXISTS circles(id TEXT PRIMARY KEY,name TEXT NOT NULL,invite TEXT UNIQUE,until INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS members(id TEXT PRIMARY KEY,groupId TEXT NOT NULL REFERENCES circles(id) ON DELETE CASCADE,
        userId TEXT NOT NULL,alias TEXT NOT NULL,owner INTEGER NOT NULL,joined INTEGER NOT NULL,
        UNIQUE(groupId,userId),UNIQUE(groupId,alias));
      CREATE INDEX IF NOT EXISTS userCircles ON members(userId,joined);
      CREATE TABLE IF NOT EXISTS trees(id TEXT PRIMARY KEY,groupId TEXT NOT NULL REFERENCES circles(id) ON DELETE CASCADE,
        name TEXT NOT NULL,hint TEXT NOT NULL,UNIQUE(groupId,name));
      CREATE TABLE IF NOT EXISTS entries(id TEXT PRIMARY KEY,groupId TEXT NOT NULL REFERENCES circles(id) ON DELETE CASCADE,
        author TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,tree TEXT NOT NULL REFERENCES trees(id) ON DELETE CASCADE,
        date TEXT NOT NULL,phase TEXT NOT NULL,note TEXT NOT NULL,question TEXT NOT NULL,monthly INTEGER NOT NULL,annual INTEGER NOT NULL,
        rev INTEGER NOT NULL DEFAULT 1,created INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS groupDates ON entries(groupId,date,created);
      CREATE INDEX IF NOT EXISTS authorEntries ON entries(author);
      CREATE TABLE IF NOT EXISTS photos(entryId TEXT PRIMARY KEY REFERENCES entries(id) ON DELETE CASCADE,body BLOB NOT NULL);
      CREATE TABLE IF NOT EXISTS removed(id TEXT PRIMARY KEY);
      CREATE TRIGGER IF NOT EXISTS no_restore AFTER DELETE ON entries BEGIN
        INSERT OR IGNORE INTO removed(id) VALUES(old.id);
      END;
      CREATE TABLE IF NOT EXISTS quotas(bucket TEXT PRIMARY KEY,expires INTEGER NOT NULL,used INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS expiredQuotas ON quotas(expires);
    `);
  }
  private all<T extends Row>(query: string, ...args: SqlStorageValue[]): T[] {
    return this.sql.exec<T>(query, ...args).toArray();
  }
  private one<T extends Row>(query: string, ...args: SqlStorageValue[]): T | undefined {
    return this.all<T>(query, ...args)[0];
  }
  private count(query: string, ...args: SqlStorageValue[]) {
    return this.one<{ n: number }>(query, ...args)?.n || 0;
  }
  private quota(bucket: string, max: number, until: number) {
    const row = this.one<{ used: number }>(
      `INSERT INTO quotas(bucket,expires,used) VALUES(?,?,1)
      ON CONFLICT(bucket) DO UPDATE SET used=used+1 WHERE used<? RETURNING used`,
      bucket,
      until,
      max,
    );
    if (!row) reject(429, 'slow');
  }
  private groups(user: string): Club[] {
    return this.all<{ id: string; name: string; actor: string; owner: number; alias: string }>(
      `SELECT c.id,c.name,m.id AS actor,m.owner,m.alias
      FROM members m JOIN circles c ON c.id=m.groupId WHERE m.userId=? ORDER BY m.joined DESC`,
      user,
    ).map((g) => ({ ...g, owner: !!g.owner }));
  }
  private state(user: string, group: string | null) {
    const groups = this.groups(user);
    const info = group ? groups.find((g) => g.id === group) : groups[0];
    if (group && !info) reject(403, 'membership');
    if (!info) return { groups, active: null };
    const key = info.id;
    const subjects = this.all('SELECT id,name,hint FROM trees WHERE groupId=? ORDER BY rowid', key);
    const members = this.all('SELECT id,alias,owner FROM members WHERE groupId=? ORDER BY joined', key).map(
      (m) => ({ ...m, owner: !!m.owner }),
    );
    const entries = this.all<EntryRow>(
      `SELECT id,tree,author,date,phase,note,question,monthly,annual,rev FROM entries
      WHERE groupId=? ORDER BY date DESC,created DESC`,
      key,
    ).map((p) => ({ ...p, monthly: !!p.monthly, annual: !!p.annual }));
    const link = info.owner ? this.one<GroupRow>('SELECT * FROM circles WHERE id=?', key) : null;
    const invitation =
      link?.invite && link.until > Date.now() ? { code: link.invite, expires: link.until } : undefined;
    return { groups, active: { info, subjects, members, entries, invitation } };
  }
  private photo(user: string, id: string) {
    const p = this.one<{ body: ArrayBuffer }>(
      `SELECT p.body FROM photos p JOIN entries e ON p.entryId=e.id
      JOIN members m ON m.groupId=e.groupId WHERE m.userId=? AND p.entryId=?`,
      user,
      id,
    );
    return p
      ? new Response(p.body, {
          headers: {
            ...privateHeaders,
            'Content-Type': 'image/jpeg',
            'Content-Security-Policy': "default-src 'none'; sandbox",
          },
        })
      : fail('missing', 404);
  }
  private clean(user: string) {
    if (!this.count('SELECT COUNT(*) n FROM members WHERE userId=?', user)) {
      this.sql.exec('DELETE FROM devices WHERE userId=?', user);
      this.sql.exec('DELETE FROM recovery WHERE userId=?', user);
    }
  }
  private action(
    input: BookAction,
    user: string,
    now: number,
    keyHash: string,
    key: string,
    jpeg: ArrayBuffer | null,
  ): Reply {
    const sql = this.sql;
    if (input.action === 'create') {
      if (this.groups(user).length >= 12) reject(409, 'groups-full');
      if (this.sql.databaseSize > 3_200_000_000) reject(507, 'capacity');
      const group = uuid();
      sql.exec('INSERT INTO circles VALUES (?,?,?,?)', group, input.name, secret(), now + INVITE_LIFETIME);
      sql.exec('INSERT INTO members VALUES (?,?,?,?,1,?)', uuid(), group, user, input.alias, now);
      sql.exec('INSERT INTO trees VALUES (?,?,?,?)', uuid(), group, input.subject, '');
      return { group };
    }
    if (input.action === 'join' || input.action === 'preview') {
      const club = this.one<GroupRow>('SELECT * FROM circles WHERE invite=? AND until>?', input.code, now);
      if (!club) reject(404, 'invite');
      const member = this.one<Membership>(
        'SELECT * FROM members WHERE groupId=? AND userId=?',
        club.id,
        user,
      );
      if (input.action === 'preview') return { name: club.name, member: !!member };
      if (member) return { group: club.id };
      if (this.groups(user).length >= 12) reject(409, 'groups-full');
      if (this.count('SELECT COUNT(*) n FROM members WHERE groupId=?', club.id) >= 30)
        reject(409, 'members-full');
      if (this.one('SELECT 1 FROM members WHERE groupId=? AND alias=?', club.id, input.alias))
        reject(409, 'alias');
      sql.exec('INSERT INTO members VALUES (?,?,?,?,0,?)', uuid(), club.id, user, input.alias, now);
      return { group: club.id };
    }
    if (input.action === 'restore') reject(400, 'invalid');
    const me = this.one<Membership>(
      'SELECT * FROM members WHERE id=? AND groupId=? AND userId=?',
      input.actor,
      input.group,
      user,
    );
    if (!me) reject(403, 'membership');
    const group = input.group;
    if (input.action === 'recovery') {
      sql.exec('DELETE FROM recovery WHERE userId=?', user);
      sql.exec('INSERT INTO recovery VALUES(?,?)', keyHash, user);
      return { code: key };
    }
    if (input.action === 'leave') {
      if (me.owner) reject(409, 'owner');
      sql.exec('DELETE FROM members WHERE id=?', me.id);
      this.clean(user);
      return {};
    }
    if (input.action === 'post') {
      if (!jpeg) reject(400, 'photo');
      if (!this.one('SELECT id FROM trees WHERE id=? AND groupId=?', input.tree, group)) reject(400, 'tree');
      const previous = this.one<EntryRow & { groupId: string }>('SELECT * FROM entries WHERE id=?', input.id);
      if (previous) {
        if (previous.groupId !== group || previous.author !== me.id) reject(409, 'duplicate');
        // A retry after a lost response must never change newer publication choices.
        return { group, id: input.id };
      }
      if (this.one('SELECT 1 FROM removed WHERE id=?', input.id)) reject(409, 'withdrawn');
      if (
        this.sql.databaseSize > 3_500_000_000 ||
        this.count('SELECT COUNT(*) n FROM entries WHERE groupId=?', group) >= 3000
      )
        reject(507, 'capacity');
      sql.exec(
        `INSERT INTO entries(id,groupId,author,tree,date,phase,note,question,monthly,annual,created)
        VALUES(?,?,?,?,?,?,?,?,?,?,?)`,
        input.id,
        group,
        me.id,
        input.tree,
        input.date,
        input.phase,
        input.note,
        input.question,
        +input.monthly,
        +input.annual,
        now,
      );
      sql.exec('INSERT INTO photos VALUES(?,?)', input.id, jpeg);
      return { group, id: input.id };
    }
    if (input.action === 'withdraw' || input.action === 'rights') {
      const old = this.one<EntryRow>('SELECT * FROM entries WHERE id=? AND groupId=?', input.id, group);
      if (!old) reject(404, 'missing');
      if (old.author !== me.id && !(me.owner && input.action === 'withdraw')) reject(403, 'author');
      if (input.action === 'withdraw') {
        sql.exec('DELETE FROM entries WHERE id=?', input.id);
      } else {
        if (old.rev !== input.rev) reject(409, 'changed');
        sql.exec(
          'UPDATE entries SET monthly=?,annual=?,rev=rev+1 WHERE id=?',
          +input.monthly,
          +input.annual,
          input.id,
        );
      }
      return { group };
    }
    if (!me.owner) reject(403, 'owner');
    if (input.action === 'close') {
      const members = this.all<Membership>('SELECT userId FROM members WHERE groupId=?', group);
      sql.exec('DELETE FROM circles WHERE id=?', group);
      for (const m of members) this.clean(m.userId);
      return {};
    }
    if (input.action === 'invite') {
      sql.exec(
        'UPDATE circles SET invite=?,until=? WHERE id=?',
        input.enable ? secret() : null,
        input.enable ? now + INVITE_LIFETIME : 0,
        group,
      );
    }
    if (input.action === 'remove') {
      const member = this.one<Membership>(
        'SELECT * FROM members WHERE groupId=? AND id=? AND owner=0',
        group,
        input.id,
      );
      if (!member) reject(404, 'missing');
      sql.exec('DELETE FROM members WHERE id=?', input.id);
      this.clean(member.userId);
      sql.exec('UPDATE circles SET invite=NULL,until=0 WHERE id=?', group);
    }
    if (input.action === 'addSubject') {
      if (this.count('SELECT COUNT(*) n FROM trees WHERE groupId=?', group) >= 40) reject(409, 'trees-full');
      if (this.one('SELECT id FROM trees WHERE groupId=? AND name=?', group, input.name))
        reject(409, 'tree-name');
      sql.exec('INSERT INTO trees VALUES(?,?,?,?)', uuid(), group, input.name, input.hint);
    }
    return { group };
  }

  private exportPage(since: number, limit: number) {
    const rows = this.all<EntryRow & { groupId: string; groupName: string; treeName: string; alias: string; created: number }>(
      `SELECT e.id,e.groupId,c.name AS groupName,e.tree,t.name AS treeName,m.alias,e.date,e.phase,e.note,e.question,
        e.monthly,e.annual,e.rev,e.created
      FROM entries e JOIN circles c ON c.id=e.groupId JOIN trees t ON t.id=e.tree JOIN members m ON m.id=e.author
      WHERE e.created>? ORDER BY e.created ASC LIMIT ?`,
      since,
      limit,
    );
    const entries = rows.map((r) => ({
      ...r,
      monthly: !!r.monthly,
      annual: !!r.annual,
      photo: `/api/book/admin/photo/${r.id}`,
    }));
    const next = entries.length === limit ? entries[entries.length - 1].created : null;
    return { exportedAt: new Date().toISOString(), entries, next };
  }

  async fetch(req: Request) {
    try {
      const url = new URL(req.url);
      // Reached only through the operator gate in the Worker above.
      if (req.method === 'GET' && url.pathname === exportRoute) {
        const since = Math.max(0, Number(url.searchParams.get('since') || 0) || 0);
        const limit = Math.min(EXPORT_PAGE, Math.max(1, Number(url.searchParams.get('limit') || EXPORT_PAGE) || EXPORT_PAGE));
        return respond(this.exportPage(since, limit));
      }
      const adminImage = req.method === 'GET' ? exportPhotoRoute.exec(url.pathname) : null;
      if (adminImage) {
        const p = this.one<{ body: ArrayBuffer }>('SELECT body FROM photos WHERE entryId=?', adminImage[1]);
        return p
          ? new Response(p.body, {
              headers: { ...privateHeaders, 'Content-Type': 'image/jpeg', 'Content-Security-Policy': "default-src 'none'; sandbox" },
            })
          : fail('missing', 404);
      }
      const local = url.hostname === '127.0.0.1' || url.hostname === 'localhost';
      const cookieName = local ? 'nl_local_session' : '__Host-nl_yearbook';
      const cookie =
        req.headers
          .get('Cookie')
          ?.split(';')
          .map((part) => part.trim())
          .find((v) => v.startsWith(cookieName + '='))
          ?.split('=')[1] || '';
      const token = /^[a-f0-9]{48}$/.test(cookie) ? await hash(cookie) : '';
      const lookup = () =>
        token
          ? this.one<{ userId: string }>(
              'SELECT userId FROM devices WHERE token=? AND expires>?',
              token,
              Date.now(),
            )?.userId
          : undefined;
      if (req.method === 'GET') {
        const user = lookup();
        const image = photoRoute.exec(url.pathname);
        if (image) return user ? this.photo(user, image[1]) : fail('missing', 404);
        if (!user)
          return url.searchParams.has('group')
            ? fail('membership', 403)
            : respond({ groups: [], active: null });
        return respond(this.state(user, url.searchParams.get('group')));
      }

      const now = Date.now();
      const hour = Math.floor(now / 3_600_000);
      const quotaId = await hash((req.headers.get('CF-Connecting-IP') || 'local') + ':' + hour);
      const end = (hour + 1) * 3_600_000;
      this.sql.exec('DELETE FROM quotas WHERE expires<=?', now);
      this.sql.exec('DELETE FROM devices WHERE expires<=?', now);
      this.quota('write:' + quotaId, 600, end);
      const bytes = await readLimited(req.body, 530000);
      let raw: unknown;
      try {
        raw = JSON.parse(new TextDecoder().decode(bytes));
      } catch {
        return fail('invalid');
      }
      const parsed = actionSchema.safeParse(raw);
      if (!parsed.success) return fail('invalid');
      const input = parsed.data;
      if (['create', 'join', 'restore', 'preview'].includes(input.action))
        this.quota('join:' + quotaId, 100, end);
      if (input.action === 'create') this.quota('create:' + quotaId, 16, end);
      const jpeg = input.action === 'post' ? sharedJpeg(input.photo) : null;
      const fresh = secret();
      const code = input.action === 'restore' ? input.code : input.action === 'recovery' ? secret() : '';
      const [deviceKey, keyHash] = await Promise.all([hash(fresh), code ? hash(code) : Promise.resolve('')]);
      const headers: Record<string, string> = {};
      const result = this.ctx.storage.transactionSync(() => {
        const current = lookup();
        let user: string = current || uuid();
        if (input.action === 'restore') {
          if (current && this.groups(current).length) reject(409, 'linked');
          const account = this.one<{ userId: string }>(
            'SELECT userId FROM recovery WHERE keyHash=?',
            keyHash,
          );
          if (!account) reject(404, 'key');
          user = account.userId;
          this.sql.exec('DELETE FROM recovery WHERE userId=?', user);
          this.sql.exec('DELETE FROM devices WHERE userId=?', user);
        }
        const reply =
          input.action === 'restore' ? {} : this.action(input, user, Date.now(), keyHash, code, jpeg);
        if (
          (!current && (input.action === 'create' || input.action === 'join')) ||
          input.action === 'restore'
        ) {
          this.sql.exec(
            'INSERT INTO devices VALUES(?,?,?)',
            deviceKey,
            user,
            Date.now() + SESSION_DAYS * DAYS,
          );
          headers['Set-Cookie'] =
            `${cookieName}=${fresh}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${SESSION_DAYS * 86400}${local ? '' : '; Secure'}`;
        }
        return reply;
      });
      return respond(result, 200, headers);
    } catch (e) {
      if (e instanceof Rejected) return fail(e.message, e.status);
      if (e instanceof PayloadTooLarge) return fail('too-large', 413);
      return fail('busy', 503);
    }
  }
}
