// Isolated PostgreSQL (PGlite) verification for Nature Lens V2 private vault & hardened camp RLS.
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const candidatePaths = [
  process.argv[2],
  '/tmp/nature-map-pg/node_modules/@electric-sql/pglite/dist/index.js',
  '/Users/light_one/Projects/newleaf-webart-atlas/node_modules/@electric-sql/pglite/dist/index.js',
  '/Users/light_one/Projects/newleaf-motion-study/node_modules/@electric-sql/pglite/dist/index.js',
  path.resolve(process.cwd(), 'node_modules/@electric-sql/pglite/dist/index.js'),
].filter(Boolean);

const pgliteEntry = candidatePaths.find((p) => existsSync(p));
if (!pgliteEntry) {
  throw new Error(`PGlite entry not found. Checked: ${candidatePaths.join(', ')}`);
}

const { PGlite } = await import(pathToFileURL(pgliteEntry).href);
const db = new PGlite();

const userA = '00000000-0000-4000-8000-0000000000a1';
const userB = '00000000-0000-4000-8000-0000000000b2';
const userT = '00000000-0000-4000-8000-0000000000c3';
const obsId = '11111111-1111-4111-8111-111111111111';
const sha = 'a'.repeat(64);

async function setIdentity(id, anonymous = false) {
  const claims = id ? JSON.stringify({ sub: id, is_anonymous: anonymous }) : '';
  await db.query("select set_config('request.jwt.claims', $1, false)", [claims]);
}

try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.jwt() returns jsonb language sql stable as
      $$select nullif(current_setting('request.jwt.claims', true), '')::jsonb$$;
    create function auth.uid() returns uuid language sql stable as
      $$select (auth.jwt()->>'sub')::uuid$$;
    grant usage on schema auth to anon, authenticated, service_role;
    grant execute on function auth.uid(), auth.jwt() to anon, authenticated, service_role;

    create schema storage;
    create table storage.buckets (
      id text primary key,
      name text,
      public boolean,
      file_size_limit bigint,
      allowed_mime_types text[]
    );
    create table storage.objects (
      id uuid primary key default gen_random_uuid(),
      bucket_id text references storage.buckets(id),
      name text,
      unique(bucket_id, name)
    );
    alter table storage.objects enable row level security;
    grant usage on schema storage to anon, authenticated, service_role;
    grant select, insert, delete on storage.objects to authenticated;

    insert into auth.users(id) values ('${userA}'), ('${userB}'), ('${userT}');
  `);

  const sql = await readFile(
    path.resolve(process.cwd(), 'supabase/migrations/20261204000000_private_vault_and_camp_schema.sql'),
    'utf8',
  );
  await db.exec(sql);

  const campPadletSql = await readFile(
    path.resolve(process.cwd(), 'supabase/migrations/20261206000000_camp_padlet_rls.sql'),
    'utf8',
  );
  await db.exec(campPadletSql);

  await db.exec(`
    grant select, insert, update, delete on public.private_observations to authenticated;
    grant select on public.species_guides_cache to anon, authenticated;
    grant select, insert, update on public.camp_channels to authenticated;
    grant select, update, delete on public.camp_members to authenticated;
    grant select, insert, update, delete on public.camp_observations to authenticated;
    grant select, insert, delete on public.camp_reactions to authenticated;
    grant select, insert, delete on public.camp_comments to authenticated;
  `);

  // 1. Anonymous JWT must be blocked from private_observations and join_camp_by_code
  await db.exec('set role authenticated');
  await setIdentity(userA, true);
  await assert.rejects(
    () =>
      db.query(
        `insert into public.private_observations
          (id, owner_id, photo_path, photo_sha256, species_korean, scientific_name, confidence)
         values ($1::uuid, $2::uuid, $3, $4, '단풍', 'Acer', 0.9)`,
        [obsId, userA, `${userA}/${obsId}.jpg`, sha],
      ),
    /row-level security/,
  );

  // 2. Permanent User A CRUD & Storage strict regex
  await setIdentity(userA, false);
  await db.query(
    `insert into public.private_observations
      (id, owner_id, photo_path, photo_sha256, species_korean, scientific_name, confidence, notes)
     values ($1::uuid, $2::uuid, $3, $4, '단풍나무', 'Acer palmatum', 0.910, '초기 메모')`,
    [obsId, userA, `${userA}/${obsId}.jpg`, sha],
  );
  await db.query(
    `insert into storage.objects (bucket_id, name) values ('nature-lens-private-vault', $1)`,
    [`${userA}/${obsId}.jpg`],
  );

  // Bad traversal/non-UUID object name rejected even for User A
  await assert.rejects(
    () =>
      db.query(
        `insert into storage.objects (bucket_id, name) values ('nature-lens-private-vault', $1)`,
        [`${userA}/../bad.jpg`],
      ),
    /row-level security/,
  );

  // 3. User B cannot inspect or mutate User A rows
  await setIdentity(userB, false);
  assert.equal((await db.query('select id from public.private_observations')).rows.length, 0);
  assert.equal((await db.query("select name from storage.objects where bucket_id='nature-lens-private-vault'")).rows.length, 0);
  await db.query("update public.private_observations set notes = 'tampered' where id = $1::uuid", [obsId]);
  await db.query('delete from public.private_observations where id = $1::uuid', [obsId]);

  await setIdentity(userA, false);
  const afterB = await db.query('select notes from public.private_observations where id = $1::uuid', [obsId]);
  assert.equal(afterB.rows[0]?.notes, '초기 메모');
  await db.query('delete from public.private_observations where id = $1::uuid', [obsId]);
  await db.query("delete from storage.objects where bucket_id='nature-lens-private-vault' and name=$1", [`${userA}/${obsId}.jpg`]);
  assert.equal((await db.query('select id from public.private_observations')).rows.length, 0);

  // 4. Hardened Camp RLS: channel enumeration blocked, direct insert blocked, RPC + author trigger enforced
  await db.exec('reset role');
  const ch = await db.query(
    `insert into public.camp_channels (class_code, title, season) values ('NL-CAMP-01', '가을 참나무반', '가을') returning id`,
  );
  const channelId = ch.rows[0].id;

  await db.exec('set role authenticated');
  await setIdentity(userB, false);
  // Non-member User B cannot enumerate active camp_channels!
  assert.equal((await db.query('select id from public.camp_channels')).rows.length, 0);
  // Direct insert into camp_members denied
  await assert.rejects(
    () => db.query(`insert into public.camp_members (channel_id, member_id, display_name) values ($1::uuid, $2::uuid, '해커')`, [channelId, userB]),
    /permission denied/,
  );
  // Wrong class code rejected
  await assert.rejects(() => db.query("select public.join_camp_by_code('WRONG-99', '지호')"), /channel_not_found/);

  // User A joins via verified RPC and posts; author_name trigger overrides client spoof attempt
  await setIdentity(userA, false);
  await db.query("select public.join_camp_by_code('nl-camp-01', '참나무지호')");
  assert.equal((await db.query('select id from public.camp_channels')).rows.length, 1);

  await db.query(
    `insert into public.camp_observations (channel_id, author_id, author_name, species_korean, scientific_name, photo_path, note)
     values ($1::uuid, $2::uuid, '사칭선생님', '단풍나무', 'Acer palmatum', 'camp/1.jpg', '공유 테스트')`,
    [channelId, userB],
  );
  const posted = await db.query('select author_id::text, author_name from public.camp_observations where channel_id = $1::uuid', [channelId]);
  assert.equal(posted.rows[0]?.author_id, userA);
  assert.equal(posted.rows[0]?.author_name, '참나무지호');

  // Non-member User B still sees 0 posts
  await setIdentity(userB, false);
  assert.equal((await db.query('select id from public.camp_observations')).rows.length, 0);

  // Anon role cannot execute SECURITY DEFINER helper
  await db.exec('reset role; set role anon');
  await assert.rejects(() => db.query('select public.is_camp_member($1::uuid)', [channelId]), /permission denied/);
  await assert.rejects(() => db.query('select public.is_camp_teacher($1::uuid)', [channelId]), /permission denied/);

  // 5. M5 Padlet Camp RLS: creator teacher trigger, pin/hide moderation, reactions & comments isolation
  await db.exec('reset role; set role authenticated');
  await setIdentity(userT, false);
  const padletCh = await db.query(
    `insert into public.camp_channels (class_code, title, season, location, template, created_by)
     values ('PADLET-05', '오흥리 패들렛 M5', '가을', '안성 오흥리', 'children-play', $1::uuid)
     returning id`,
    [userT],
  );
  const padletId = padletCh.rows[0].id;
  assert.equal((await db.query('select public.is_camp_teacher($1::uuid)', [padletId])).rows[0]?.is_camp_teacher, true);

  // User A joins as student and cannot self-promote to teacher
  await setIdentity(userA, false);
  await db.query("select public.join_camp_by_code('PADLET-05', '학생민준')");
  await assert.rejects(
    () =>
      db.query("update public.camp_members set role = 'teacher' where channel_id = $1::uuid and member_id = $2::uuid", [
        padletId,
        userA,
      ]),
    /row-level security|camp_member_immutable_fields/,
  );

  // Non-member User B cannot infiltrate User T's channel via UPDATE camp_members SET channel_id
  await setIdentity(userB, false);
  const attackerCh = await db.query(
    `insert into public.camp_channels (class_code, title, season, created_by)
     values ('HACK-01', '공격자 방', '가을', $1::uuid)
     returning id`,
    [userB],
  );
  const attackerChId = attackerCh.rows[0].id;
  await assert.rejects(
    () =>
      db.query('update public.camp_members set channel_id = $1::uuid where channel_id = $2::uuid and member_id = $3::uuid', [
        padletId,
        attackerChId,
        userB,
      ]),
    /camp_member_immutable_fields|row-level security/,
  );

  // Teacher can still update own display_name safely without altering channel_id/role
  await setIdentity(userT, false);
  const renamedTeacher = await db.query(
    "update public.camp_members set display_name = '숲길선생님' where channel_id = $1::uuid and member_id = $2::uuid returning display_name, role",
    [padletId, userT],
  );
  assert.equal(renamedTeacher.rows[0]?.display_name, '숲길선생님');
  assert.equal(renamedTeacher.rows[0]?.role, 'teacher');
  await db.query(
    "update public.camp_members set display_name = '담당 선생님' where channel_id = $1::uuid and member_id = $2::uuid",
    [padletId, userT],
  );

  await setIdentity(userA, false);

  // Student spoofed pinned/hidden flags are forced false by trigger; student update cannot pin
  const stuCard = await db.query(
    `insert into public.camp_observations
       (channel_id, author_id, author_name, team_name, mission_id, species_korean, scientific_name, photo_path, note, one_word, pinned, hidden)
     values ($1::uuid, $2::uuid, '거짓선생', '1조 소나무', 'leaf-shape', '뽕나무', 'Morus alba', 'camp/m5.jpg', '암꽃 수꽃 관찰', '#뽕잎', true, true)
     returning id, author_name, pinned, hidden`,
    [padletId, userA],
  );
  const stuCardId = stuCard.rows[0].id;
  assert.equal(stuCard.rows[0]?.author_name, '학생민준');
  assert.equal(stuCard.rows[0]?.pinned, false);
  assert.equal(stuCard.rows[0]?.hidden, false);

  await db.query('update public.camp_observations set pinned = true where id = $1::uuid', [stuCardId]);
  assert.equal(
    (await db.query('select pinned from public.camp_observations where id = $1::uuid', [stuCardId])).rows[0]?.pinned,
    false,
  );

  // Teacher moderates (pin + hide) -> student sees 0 rows and cannot react/comment; metadata tampering blocked
  await setIdentity(userT, false);
  await db.query('update public.camp_observations set pinned = true, hidden = true where id = $1::uuid', [stuCardId]);
  assert.equal(
    (await db.query('select id from public.camp_observations where id = $1::uuid', [stuCardId])).rows.length,
    1,
  );
  await assert.rejects(
    () => db.query("update public.camp_observations set author_name = '해킹' where id = $1::uuid", [stuCardId]),
    /immutable_observation_metadata/,
  );

  await setIdentity(userA, false);
  assert.equal(
    (await db.query('select id from public.camp_observations where id = $1::uuid', [stuCardId])).rows.length,
    0,
  );
  await assert.rejects(
    () =>
      db.query(
        "insert into public.camp_reactions (observation_id, actor_id, reaction) values ($1::uuid, $2::uuid, 'sprout')",
        [stuCardId, userA],
      ),
    /row-level security/,
  );
  await assert.rejects(
    () =>
      db.query(
        "insert into public.camp_comments (observation_id, author_id, author_name, body) values ($1::uuid, $2::uuid, '민준', '숨김댓글')",
        [stuCardId, userA],
      ),
    /row-level security|not_camp_member/,
  );

  // Teacher unhides -> member can react & comment with anti-spoofing trigger; non-member User B completely isolated
  await setIdentity(userT, false);
  await db.query('update public.camp_observations set hidden = false where id = $1::uuid', [stuCardId]);
  const teacherComment = await db.query(
    `insert into public.camp_comments (observation_id, author_id, author_name, body)
     values ($1::uuid, $2::uuid, '사칭', '훌륭한 관찰이에요!')
     returning id, author_name`,
    [stuCardId, userT],
  );
  assert.equal(teacherComment.rows[0]?.author_name, '담당 선생님');

  await setIdentity(userA, false);
  await db.query(
    "insert into public.camp_reactions (observation_id, actor_id, reaction) values ($1::uuid, $2::uuid, 'heart')",
    [stuCardId, userA],
  );
  const stuComment = await db.query(
    `insert into public.camp_comments (observation_id, author_id, author_name, body)
     values ($1::uuid, $2::uuid, '교사사칭', '뽕나무 잎이 신기했어요')
     returning id, author_name`,
    [stuCardId, userA],
  );
  assert.equal(stuComment.rows[0]?.author_name, '학생민준');

  // Student cannot delete teacher's comment
  await db.query('delete from public.camp_comments where id = $1::uuid', [teacherComment.rows[0].id]);

  // Non-member User B sees 0 reactions/comments and cannot write
  await setIdentity(userB, false);
  assert.equal((await db.query('select observation_id from public.camp_reactions')).rows.length, 0);
  assert.equal((await db.query('select id from public.camp_comments')).rows.length, 0);
  await assert.rejects(
    () =>
      db.query(
        "insert into public.camp_reactions (observation_id, actor_id, reaction) values ($1::uuid, $2::uuid, 'eye')",
        [stuCardId, userB],
      ),
    /row-level security/,
  );
  await assert.rejects(
    () =>
      db.query(
        "insert into public.camp_comments (observation_id, author_id, author_name, body) values ($1::uuid, $2::uuid, '침입자', '외부 댓글')",
        [stuCardId, userB],
      ),
    /row-level security|not_camp_member/,
  );

  // Teacher verifies teacher comment survived and can delete student comment + observation
  await setIdentity(userT, false);
  assert.equal(
    (await db.query('select id from public.camp_comments where id = $1::uuid', [teacherComment.rows[0].id])).rows
      .length,
    1,
  );
  await db.query('delete from public.camp_comments where id = $1::uuid', [stuComment.rows[0].id]);
  await db.query('delete from public.camp_observations where id = $1::uuid', [stuCardId]);

  await db.exec('reset role; set role anon');
  await assert.rejects(
    () => db.query('select public.can_access_camp_observation($1::uuid)', [stuCardId]),
    /permission denied/,
  );

  console.log(
    'isolated PGlite: hardened private_observations + storage + join_camp_by_code + M5 padlet moderation/reactions/comments RLS passed',
  );
} catch (error) {
  console.error('PGlite RLS verification failed:', error);
  process.exitCode = 1;
} finally {
  await db.close();
}
