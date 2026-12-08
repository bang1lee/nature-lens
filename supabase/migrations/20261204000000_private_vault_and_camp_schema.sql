-- Nature Lens V2: 개인 비공개 서버 사진 보관함, AI 심층 도감 캐시, 2차 자연캠프 학급 실시간 채널 예약 스키마
-- Security Auditor Round 1 모든 P0/P1 반영본 (채널 코드 열거 차단, join_camp_by_code RPC, 작성자 트리거, EXIF/경로 정규식, PUBLIC revoke)

create table if not exists public.private_observations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  photo_path text not null,
  photo_sha256 text not null check (photo_sha256 ~ '^[0-9a-f]{64}$'),
  species_korean text not null,
  scientific_name text not null,
  confidence numeric(4,3) not null check (confidence >= 0 and confidence <= 1),
  candidates_json jsonb not null default '[]'::jsonb,
  guide_json jsonb,
  notes text not null default '',
  observed_on date not null default current_date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, id)
);

create index if not exists idx_private_observations_owner_updated
  on public.private_observations (owner_id, updated_at desc);

alter table public.private_observations enable row level security;

drop policy if exists private_observations_select_own on public.private_observations;
create policy private_observations_select_own
  on public.private_observations for select to authenticated
  using (
    owner_id = auth.uid()
    and coalesce((auth.jwt()->>'is_anonymous')::boolean, false) is false
  );

drop policy if exists private_observations_insert_own on public.private_observations;
create policy private_observations_insert_own
  on public.private_observations for insert to authenticated
  with check (
    owner_id = auth.uid()
    and coalesce((auth.jwt()->>'is_anonymous')::boolean, false) is false
  );

drop policy if exists private_observations_update_own on public.private_observations;
create policy private_observations_update_own
  on public.private_observations for update to authenticated
  using (
    owner_id = auth.uid()
    and coalesce((auth.jwt()->>'is_anonymous')::boolean, false) is false
  )
  with check (
    owner_id = auth.uid()
    and coalesce((auth.jwt()->>'is_anonymous')::boolean, false) is false
  );

drop policy if exists private_observations_delete_own on public.private_observations;
create policy private_observations_delete_own
  on public.private_observations for delete to authenticated
  using (
    owner_id = auth.uid()
    and coalesce((auth.jwt()->>'is_anonymous')::boolean, false) is false
  );

-- AI 심층 도감 캐시(종 단위 공용 캐시, 서비스 롤만 쓰기 가능)
create table if not exists public.species_guides_cache (
  scientific_name text primary key,
  korean_name text not null,
  guide_json jsonb not null,
  source text not null default 'gemini-cached',
  updated_at timestamptz not null default now()
);

alter table public.species_guides_cache enable row level security;

drop policy if exists species_guides_cache_public_read on public.species_guides_cache;
create policy species_guides_cache_public_read
  on public.species_guides_cache for select to anon, authenticated
  using (true);

-- 비공개 개인 사진 버킷 (실제 업로드는 게이트웨이/Edge Function에서 sharp EXIF 제거 후 저장 또는 본인 경로/정규식 엄격 제한)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('nature-lens-private-vault', 'nature-lens-private-vault', false, 5000000, array['image/jpeg'])
on conflict (id) do nothing;

drop policy if exists private_vault_storage_select_own on storage.objects;
create policy private_vault_storage_select_own
  on storage.objects for select to authenticated
  using (
    bucket_id = 'nature-lens-private-vault'
    and coalesce((auth.jwt()->>'is_anonymous')::boolean, false) is false
    and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$'
    and split_part(name, '/', 1) = auth.uid()::text
  );

drop policy if exists private_vault_storage_insert_own on storage.objects;
create policy private_vault_storage_insert_own
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'nature-lens-private-vault'
    and coalesce((auth.jwt()->>'is_anonymous')::boolean, false) is false
    and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$'
    and split_part(name, '/', 1) = auth.uid()::text
  );

drop policy if exists private_vault_storage_delete_own on storage.objects;
create policy private_vault_storage_delete_own
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'nature-lens-private-vault'
    and coalesce((auth.jwt()->>'is_anonymous')::boolean, false) is false
    and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$'
    and split_part(name, '/', 1) = auth.uid()::text
  );

-- 2차 마일스톤 예약: 뉴리프 자연캠프 학급별 실시간 공유 채널
create table if not exists public.camp_channels (
  id uuid primary key default gen_random_uuid(),
  class_code text not null unique check (class_code ~ '^[A-Z0-9-]{4,16}$'),
  title text not null,
  season text not null check (season in ('봄', '여름', '가을', '겨울')),
  active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.camp_members (
  channel_id uuid not null references public.camp_channels(id) on delete cascade,
  member_id uuid not null references auth.users(id) on delete cascade,
  display_name text not null check (char_length(trim(display_name)) between 2 and 24),
  role text not null default 'student' check (role in ('student', 'teacher')),
  joined_at timestamptz not null default now(),
  primary key (channel_id, member_id)
);

create table if not exists public.camp_observations (
  id uuid primary key default gen_random_uuid(),
  channel_id uuid not null references public.camp_channels(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  author_name text not null,
  species_korean text not null,
  scientific_name text not null,
  photo_path text not null,
  note text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_camp_observations_channel_created
  on public.camp_observations (channel_id, created_at desc);

-- camp_members 자기 참조 RLS 무한 재귀를 방지하고 활성 채널만 검증하는 SECURITY DEFINER 함수
create or replace function public.is_camp_member(target_channel_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and exists (
    select 1
    from public.camp_members m
    join public.camp_channels c on c.id = m.channel_id
    where m.channel_id = target_channel_id
      and m.member_id = auth.uid()
      and c.active = true
  );
$$;

revoke all on function public.is_camp_member(uuid) from public, anon;
grant execute on function public.is_camp_member(uuid) to authenticated;

-- 학급 코드 일치 시에만 가입을 허용하는 전용 RPC (채널 열거·무단 침입 차단)
create or replace function public.join_camp_by_code(p_class_code text, p_display_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_code text := upper(trim(coalesce(p_class_code, '')));
  v_name text := trim(regexp_replace(coalesce(p_display_name, ''), '\s+', ' ', 'g'));
  v_channel_id uuid;
begin
  if v_uid is null or coalesce((auth.jwt()->>'is_anonymous')::boolean, false) then
    raise exception 'login_required' using errcode = '42501';
  end if;
  if v_code !~ '^[A-Z0-9-]{4,16}$' then
    raise exception 'invalid_class_code' using errcode = '22023';
  end if;
  if char_length(v_name) < 2 or char_length(v_name) > 24 then
    raise exception 'invalid_display_name' using errcode = '22023';
  end if;

  select id into v_channel_id
  from public.camp_channels
  where class_code = v_code and active = true;

  if v_channel_id is null then
    raise exception 'channel_not_found' using errcode = 'P0002';
  end if;

  insert into public.camp_members (channel_id, member_id, display_name, role)
  values (v_channel_id, v_uid, v_name, 'student')
  on conflict (channel_id, member_id) do update
    set display_name = excluded.display_name;

  return v_channel_id;
end;
$$;

revoke all on function public.join_camp_by_code(text, text) from public, anon;
grant execute on function public.join_camp_by_code(text, text) to authenticated;

-- camp_observations INSERT 시 author_name 사칭 방지 트리거
create or replace function public.enforce_camp_observation_author()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_member_name text;
begin
  select display_name into v_member_name
  from public.camp_members
  where channel_id = new.channel_id and member_id = auth.uid();

  if v_member_name is null then
    raise exception 'not_camp_member' using errcode = '42501';
  end if;

  new.author_id := auth.uid();
  new.author_name := v_member_name;
  return new;
end;
$$;

drop trigger if exists trg_enforce_camp_observation_author on public.camp_observations;
create trigger trg_enforce_camp_observation_author
  before insert on public.camp_observations
  for each row execute function public.enforce_camp_observation_author();

alter table public.camp_channels enable row level security;
alter table public.camp_members enable row level security;
alter table public.camp_observations enable row level security;

drop policy if exists camp_channels_select_active on public.camp_channels;
drop policy if exists camp_channels_select_member on public.camp_channels;
create policy camp_channels_select_member
  on public.camp_channels for select to authenticated
  using (created_by = auth.uid() or public.is_camp_member(id));

drop policy if exists camp_channels_insert_own on public.camp_channels;
create policy camp_channels_insert_own
  on public.camp_channels for insert to authenticated
  with check (
    created_by = auth.uid()
    and coalesce((auth.jwt()->>'is_anonymous')::boolean, false) is false
  );

drop policy if exists camp_members_select_same_channel on public.camp_members;
create policy camp_members_select_same_channel
  on public.camp_members for select to authenticated
  using (public.is_camp_member(channel_id));

-- 직접 INSERT 차단: 오직 join_camp_by_code RPC를 통해서만 가입
drop policy if exists camp_members_join_self on public.camp_members;

drop policy if exists camp_members_update_self on public.camp_members;
create policy camp_members_update_self
  on public.camp_members for update to authenticated
  using (member_id = auth.uid())
  with check (member_id = auth.uid() and role = 'student');

drop policy if exists camp_members_delete_self on public.camp_members;
create policy camp_members_delete_self
  on public.camp_members for delete to authenticated
  using (member_id = auth.uid());

drop policy if exists camp_observations_select_member on public.camp_observations;
create policy camp_observations_select_member
  on public.camp_observations for select to authenticated
  using (public.is_camp_member(channel_id));

drop policy if exists camp_observations_insert_member on public.camp_observations;
create policy camp_observations_insert_member
  on public.camp_observations for insert to authenticated
  with check (author_id = auth.uid() and public.is_camp_member(channel_id));

drop policy if exists camp_observations_delete_own on public.camp_observations;
create policy camp_observations_delete_own
  on public.camp_observations for delete to authenticated
  using (author_id = auth.uid());
