// Run with PGLITE_MODULE pointing at an independently installed @electric-sql/pglite.
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const { PGlite } = await import(process.env.PGLITE_MODULE);
const db = new PGlite();
const uid = '11111111-1111-4111-8111-111111111111';
const id = (n) => `22222222-2222-4222-8222-22222222222${n}`;
const feed = async () => (await db.query('select * from homepage_stories order by id')).rows;
const as = (role, sql) => db.exec(`set role ${role}; ${sql}`).finally(() => db.exec('reset role'));
try {
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls; create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    create function auth.jwt() returns jsonb language sql stable as $$select '{}'::jsonb$$;
    grant usage on schema auth to anon,authenticated,service_role;`);
  for (const f of ['20260929000000_community_pilot', '20261118000000_expert_species', '20261226000000_homepage_stories'])
    await db.exec(await readFile(`supabase/migrations/${f}.sql`, 'utf8'));
  await db.exec(`insert into auth.users values ('${uid}'); insert into profiles(user_id,alias) values ('${uid}','tester');`);
  for (const n of [1, 2, 3])
    await db.exec(`insert into community_submissions(id,owner_id,title,species,scientific_name,observed_on,notes,habitat,taxon_group,protection,photo,consent_upload,no_people,ai_assisted,status,approved_at)
      values ('${id(n)}','${uid}','t','name','Submitted name','2026-01-01','private note','','plant','unknown','data:image/jpeg;base64,AA==',true,true,false,'${n === 3 ? 'pending' : 'approved'}',${n === 3 ? 'null' : 'now()'});`);
  assert.equal((await feed()).length, 0, 'approval without an expert review is not a story');
  for (const n of [1, 3])
    await db.exec(`insert into expert_species_reviews(submission_id,scientific_name,expert_id,rationale) values ('${id(n)}','Reviewed name','expert-1','secret rationale')`);
  let rows = await feed();
  assert.deepEqual(rows.map((r) => r.id), [id(1)], 'only the approved and reviewed one');
  assert.equal(rows[0].scientific_name, 'Reviewed name', 'the expert name wins');
  assert.doesNotMatch(JSON.stringify(rows), /private note|secret rationale|expert-1|11111111/);

  await db.exec(`insert into homepage_observation_settings(submission_id,hidden) values ('${id(1)}',true)`);
  assert.equal((await feed()).length, 0, 'takedown removes it');
  await db.exec(`update homepage_observation_settings set hidden=false, visibility='class'`);
  assert.equal((await feed()).length, 0, 'non-public stays out');
  await db.exec(`update homepage_observation_settings set visibility='public'`);
  assert.equal((await feed()).length, 1);

  const post = (extra) => `insert into species_posts(scientific_name,korean_name,title,body,author_name${extra[0]}) values ('Acer palmatum','단풍나무','제목','본문','뉴리프 연구팀'${extra[1]})`;
  await db.exec(post(['', '']));
  assert.equal((await feed()).length, 1, 'drafts stay out');
  await assert.rejects(db.exec(post([',status,published_at', ",'published',now()"])), 'a published post needs a source');
  await db.exec(post([',status,published_at,sources', `,'published',now(),'[{"title":"s","url":"https://example.org"}]'`]));
  await db.exec(post([',status,published_at,sources', `,'published',now()+interval '1 day','[{"title":"s","url":"https://example.org"}]'`]));
  assert.equal((await feed()).filter((r) => r.kind === 'post').length, 1, 'future posts wait');

  for (const role of ['anon', 'authenticated']) {
    await as(role, 'select * from homepage_stories');
    for (const sql of ['select * from species_posts', 'select * from homepage_observation_settings', post(['', '']), `update homepage_observation_settings set hidden=false`])
      await assert.rejects(as(role, sql), `${role}: ${sql}`);
  }
  await db.exec(`update species_posts set hidden=true; delete from community_submissions where id='${id(1)}'`);
  assert.equal((await feed()).length, 0, 'withdrawal and takedown empty the feed');
  console.log('homepage stories isolation: passed');
} finally {
  await db.close();
}
