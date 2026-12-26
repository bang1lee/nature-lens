import { strict as assert } from 'node:assert';
import sharp from 'sharp';
import { localBook, EXPORT_TOKEN } from './almanac-local.mjs';

const { base, close } = await localBook();
const url = base + '/api/book';
function browser() {
  let cookie = '';
  return async (input = null, expected = 200) => {
    const post = input && typeof input !== 'string';
    const r = await fetch(url + (typeof input === 'string' ? input : ''), {
      method: post ? 'POST' : 'GET',
      headers: { Cookie: cookie, Origin: base, 'Content-Type': 'application/json', 'X-Yearbook': '1' },
      body: post ? JSON.stringify(input) : undefined,
    });
    const c = r.headers.get('set-cookie');
    if (c) {
      assert.match(c, /HttpOnly/);
      assert.match(c, /SameSite=Strict/);
      cookie = c.split(';')[0];
    }
    assert.match(r.headers.get('cache-control'), /no-store/);
    const data =
      r.headers.get('content-type') === 'image/jpeg' ? Buffer.from(await r.arrayBuffer()) : await r.json();
    assert.equal(
      r.status,
      expected,
      (typeof input === 'string' ? 'get' : input?.action || 'view') + ' ' + (data.error || ''),
    );
    return data;
  };
}
try {
  const anna = browser(),
    ben = browser(),
    guest = browser();
  const empty = await guest();
  assert.equal(empty.active, null);
  const first = { action: 'create', name: '사계절 산책', subject: '벚나무 2호', alias: '솔이' };
  const { group } = await anna(first);
  const home = (await anna()).active;
  const leader = { group, actor: home.info.actor };
  const invite = home.invitation.code;
  assert.equal((await ben({ action: 'preview', code: invite })).name, first.name);
  await ben({ action: 'join', alias: first.alias, code: invite }, 409);
  await ben({ action: 'join', alias: '여울', code: invite });
  await ben({ action: 'join', alias: '여울', code: invite });
  const other = (await ben()).active;
  const writer = { group, actor: other.info.actor };
  assert.equal(other.invitation, undefined);
  assert.equal(other.members.length, 2);
  await guest('?group=' + group, 403);
  await ben({ action: 'invite', enable: false, ...writer }, 403);
  await anna({ action: 'invite', enable: true, ...leader });
  await guest({ action: 'preview', code: invite }, 404);
  const jpeg = await sharp({ create: { width: 160, height: 130, channels: 3, background: '#7fa877' } })
    .withExif({ IFD0: { ImageDescription: 'fixture private metadata' } })
    .jpeg()
    .toBuffer();
  assert(jpeg.includes('Exif'));
  const post = {
    action: 'post',
    ...writer,
    tree: home.subjects[0].id,
    id: crypto.randomUUID(),
    photo: 'data:image/jpeg;base64,' + jpeg.toString('base64'),
    date: '2026-04-12',
    phase: '꽃',
    note: '그늘 쪽 가지',
    question: '몇 송이가 남았나요?',
    monthly: true,
    annual: true,
    safe: true,
    share: true,
  };
  await ben({ ...post, share: false }, 400);
  await ben({ ...post, safe: false }, 400);
  await ben({ ...post, note: '010-1234-5678' }, 400);
  await ben({ ...post, photo: 'data:image/jpeg;base64,YWJj' }, 400);
  await ben({ ...post, tree: crypto.randomUUID() }, 400);
  await Promise.all([ben(post), ben(post)]);
  const all = (await anna()).active;
  assert.equal(all.entries.length, 1);
  assert.equal(all.entries[0].author, writer.actor);
  assert.equal(all.entries[0].annual, true);
  const path = '/photo/' + post.id;
  const delivered = await anna(path);
  assert(!delivered.includes('Exif'));
  assert.equal((await sharp(delivered).metadata()).width, 160);
  await guest(path, 404);
  // Operator-only export: hidden without the secret, complete with it.
  const exportUrl = base + '/api/book/admin/export';
  assert.equal((await fetch(exportUrl)).status, 404);
  assert.equal((await fetch(exportUrl, { headers: { Authorization: 'Bearer wrong-token-wrong-token-wrong-token' } })).status, 404);
  assert.equal((await fetch(exportUrl, { method: 'POST', headers: { Authorization: 'Bearer ' + EXPORT_TOKEN } })).status, 405);
  const dump = await (await fetch(exportUrl, { headers: { Authorization: 'Bearer ' + EXPORT_TOKEN } })).json();
  const row = dump.entries.find((e) => e.id === post.id);
  assert.equal(row.groupName, first.name);
  assert.equal(row.alias, '여울');
  assert.equal(row.photo, '/api/book/admin/photo/' + post.id);
  assert.equal(dump.next, null);
  assert.equal((await fetch(base + row.photo)).status, 404);
  const pic = await fetch(base + row.photo, { headers: { Authorization: 'Bearer ' + EXPORT_TOKEN } });
  assert.equal(pic.headers.get('content-type'), 'image/jpeg');
  assert.match(pic.headers.get('cache-control'), /no-store/);
  const later = await (await fetch(exportUrl + '?since=' + row.created, { headers: { Authorization: 'Bearer ' + EXPORT_TOKEN } })).json();
  assert(!later.entries.some((e) => e.id === post.id));
  const change = { action: 'rights', ...writer, id: post.id, monthly: true, annual: false, rev: 1 };
  await anna({ ...change, ...leader }, 403);
  await ben(change);
  await ben(post);
  await ben({ ...change, annual: true }, 409);
  const latest = (await anna()).active.entries[0];
  assert.equal(latest.monthly, true);
  assert.equal(latest.annual, false);
  await ben({ action: 'withdraw', ...writer, id: post.id });
  await anna(path, 404);
  await ben(post, 409);
  const id = crypto.randomUUID();
  await ben({ ...post, id });
  const next = browser();
  const key = (await anna({ action: 'recovery', ...leader })).code;
  await next({ action: 'restore', code: key });
  assert.equal((await anna()).active, null);
  assert.equal((await next()).active.info.owner, true);
  await guest({ action: 'restore', code: key }, 404);
  await next({ action: 'remove', id: writer.actor, ...leader });
  assert.equal((await ben()).active, null);
  assert.equal((await next()).active.entries.length, 0);
  await next('/photo/' + id, 404);
  await ben('/photo/' + id, 404);
  assert.equal((await next()).active.invitation, undefined);
  await next({ action: 'addSubject', ...leader, name: '나무 3호', hint: '나뉜 줄기' });
  assert.equal((await next()).active.subjects.length, 2);
  await next({ action: 'close', ...leader });
  assert.equal((await next()).active, null);
  console.log(
    'PASS local SQLite: operator export, join, rotation, membership, consent, JPEG metadata, atomic retries, withdrawal, recovery, removal and deletion',
  );
} finally {
  await close();
}
