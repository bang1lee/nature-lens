-- Nature Lens V2 M5: 패들렛형 캠프 보드 템플릿·모둠·미션·고정/숨김 모더레이션·반응·댓글 및 비재귀 RLS 확장
-- 20261204000000_private_vault_and_camp_schema.sql 위에 누적 적용됩니다.

alter table public.camp_channels
  add column if not exists location text not null default '안성 오흥리 · 자연학습장',
  add column if not exists template text not null default 'children-play',
  add column if not exists teams_json jsonb not null default '["1조 소나무","2조 단풍","3조 민들레","4조 참나무","5조 들꽃"]'::jsonb,
  add column if not exists missions_json jsonb not null default '[]'::jsonb;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'camp_channels_template_check' and conrelid = 'public.camp_channels'::regclass
  ) then
    alter table public.camp_channels
      add constraint camp_channels_template_check
      check (template in ('children-play', 'field-expedition'));
  end if;
end $$;

alter table public.camp_observations
  add column if not exists team_name text not null default '1조 소나무',
  add column if not exists mission_id text not null default 'leaf-shape',
  add column if not exists one_word text not null default '',
  add column if not exists pinned boolean not null default false,
  add column if not exists hidden boolean not null default false,
  add column if not exists updated_at timestamptz not null default now();

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'camp_observations_team_name_check' and conrelid = 'public.camp_observations'::regclass
  ) then
    alter table public.camp_observations
      add constraint camp_observations_team_name_check
      check (char_length(trim(team_name)) between 1 and 32);
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'camp_observations_mission_id_check' and conrelid = 'public.camp_observations'::regclass
  ) then
    alter table public.camp_observations
      add constraint camp_observations_mission_id_check
      check (char_length(trim(mission_id)) between 1 and 40);
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'camp_observations_one_word_check' and conrelid = 'public.camp_observations'::regclass
  ) then
    alter table public.camp_observations
      add constraint camp_observations_one_word_check
      check (char_length(one_word) <= 24);
  end if;
end $$;

create index if not exists idx_camp_observations_board_order
  on public.camp_observations (channel_id, pinned desc, created_at desc);

-- 채널 개설자를 자동으로 teacher 역할 멤버로 등록 (created_by가 있는 경우에만)
create or replace function public.register_camp_channel_creator()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.created_by is not null then
    insert into public.camp_members (channel_id, member_id, display_name, role)
    values (new.id, new.created_by, '담당 선생님', 'teacher')
    on conflict (channel_id, member_id) do update
      set role = 'teacher';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_register_camp_channel_creator on public.camp_channels;
create trigger trg_register_camp_channel_creator
  after insert on public.camp_channels
  for each row execute function public.register_camp_channel_creator();

-- 비재귀 교사 여부 확인 및 카드 열람 권한 헬퍼 (search_path 잠금 + anon/public 실행 차단)
create or replace function public.is_camp_teacher(target_channel_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and coalesce((auth.jwt()->>'is_anonymous')::boolean, false) is false
    and exists (
      select 1
      from public.camp_members m
      join public.camp_channels c on c.id = m.channel_id
      where m.channel_id = target_channel_id
        and m.member_id = auth.uid()
        and m.role = 'teacher'
        and c.active = true
    );
$$;

revoke all on function public.is_camp_teacher(uuid) from public, anon;
grant execute on function public.is_camp_teacher(uuid) to authenticated;

create or replace function public.can_access_camp_observation(target_observation_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and coalesce((auth.jwt()->>'is_anonymous')::boolean, false) is false
    and exists (
      select 1
      from public.camp_observations o
      join public.camp_channels c on c.id = o.channel_id
      join public.camp_members m on m.channel_id = o.channel_id and m.member_id = auth.uid()
      where o.id = target_observation_id
        and c.active = true
        and (o.hidden = false or m.role = 'teacher')
    );
$$;

revoke all on function public.can_access_camp_observation(uuid) from public, anon;
grant execute on function public.can_access_camp_observation(uuid) to authenticated;

-- 학생이 INSERT 시 pinned/hidden을 사칭하지 못하도록 트리거 보강
create or replace function public.enforce_camp_observation_author()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_member_name text;
  v_role text;
begin
  select display_name, role into v_member_name, v_role
  from public.camp_members
  where channel_id = new.channel_id and member_id = auth.uid();

  if v_member_name is null then
    raise exception 'not_camp_member' using errcode = '42501';
  end if;

  new.author_id := auth.uid();
  new.author_name := v_member_name;
  if coalesce(v_role, 'student') <> 'teacher' then
    new.pinned := false;
    new.hidden := false;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

-- UPDATE 시 작성자/채널/생성시각 변조 방지 트리거
create or replace function public.enforce_camp_observation_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.channel_id <> old.channel_id
     or new.author_id <> old.author_id
     or new.author_name <> old.author_name
     or new.created_at <> old.created_at then
    raise exception 'immutable_observation_metadata' using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_enforce_camp_observation_update on public.camp_observations;
create trigger trg_enforce_camp_observation_update
  before update on public.camp_observations
  for each row execute function public.enforce_camp_observation_update();

-- 채널 및 관찰 카드 정책 교사 모더레이션 확장
drop policy if exists camp_channels_update_teacher on public.camp_channels;
create policy camp_channels_update_teacher
  on public.camp_channels for update to authenticated
  using (public.is_camp_teacher(id))
  with check (public.is_camp_teacher(id));

drop policy if exists camp_observations_select_member on public.camp_observations;
create policy camp_observations_select_member
  on public.camp_observations for select to authenticated
  using (
    public.is_camp_member(channel_id)
    and (hidden = false or public.is_camp_teacher(channel_id))
  );

drop policy if exists camp_observations_moderate_teacher on public.camp_observations;
create policy camp_observations_moderate_teacher
  on public.camp_observations for update to authenticated
  using (public.is_camp_teacher(channel_id))
  with check (public.is_camp_teacher(channel_id));

drop policy if exists camp_observations_delete_own on public.camp_observations;
drop policy if exists camp_observations_delete_own_or_teacher on public.camp_observations;
create policy camp_observations_delete_own_or_teacher
  on public.camp_observations for delete to authenticated
  using (author_id = auth.uid() or public.is_camp_teacher(channel_id));

-- 패들렛 이모지 반응 테이블 및 RLS
create table if not exists public.camp_reactions (
  observation_id uuid not null references public.camp_observations(id) on delete cascade,
  actor_id uuid not null references auth.users(id) on delete cascade,
  reaction text not null check (reaction in ('sprout', 'eye', 'sparkle', 'heart')),
  created_at timestamptz not null default now(),
  primary key (observation_id, actor_id, reaction)
);

alter table public.camp_reactions enable row level security;

drop policy if exists camp_reactions_select_member on public.camp_reactions;
create policy camp_reactions_select_member
  on public.camp_reactions for select to authenticated
  using (public.can_access_camp_observation(observation_id));

drop policy if exists camp_reactions_insert_own on public.camp_reactions;
create policy camp_reactions_insert_own
  on public.camp_reactions for insert to authenticated
  with check (
    actor_id = auth.uid()
    and coalesce((auth.jwt()->>'is_anonymous')::boolean, false) is false
    and public.can_access_camp_observation(observation_id)
  );

drop policy if exists camp_reactions_delete_own on public.camp_reactions;
create policy camp_reactions_delete_own
  on public.camp_reactions for delete to authenticated
  using (actor_id = auth.uid());

-- 패들렛 댓글 테이블, 사칭 방지 트리거 및 RLS
create table if not exists public.camp_comments (
  id uuid primary key default gen_random_uuid(),
  observation_id uuid not null references public.camp_observations(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  author_name text not null,
  body text not null check (char_length(trim(body)) between 1 and 200),
  created_at timestamptz not null default now()
);

create index if not exists idx_camp_comments_obs_created
  on public.camp_comments (observation_id, created_at asc);

create or replace function public.enforce_camp_comment_author()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_channel_id uuid;
  v_hidden boolean;
  v_member_name text;
  v_role text;
begin
  select channel_id, hidden into v_channel_id, v_hidden
  from public.camp_observations
  where id = new.observation_id;

  if v_channel_id is null then
    raise exception 'observation_not_found' using errcode = 'P0002';
  end if;

  select display_name, role into v_member_name, v_role
  from public.camp_members
  where channel_id = v_channel_id and member_id = auth.uid();

  if v_member_name is null or (v_hidden = true and coalesce(v_role, 'student') <> 'teacher') then
    raise exception 'not_camp_member' using errcode = '42501';
  end if;

  new.author_id := auth.uid();
  new.author_name := v_member_name;
  return new;
end;
$$;

drop trigger if exists trg_enforce_camp_comment_author on public.camp_comments;
create trigger trg_enforce_camp_comment_author
  before insert on public.camp_comments
  for each row execute function public.enforce_camp_comment_author();

alter table public.camp_comments enable row level security;

drop policy if exists camp_comments_select_member on public.camp_comments;
create policy camp_comments_select_member
  on public.camp_comments for select to authenticated
  using (public.can_access_camp_observation(observation_id));

drop policy if exists camp_comments_insert_member on public.camp_comments;
create policy camp_comments_insert_member
  on public.camp_comments for insert to authenticated
  with check (
    author_id = auth.uid()
    and coalesce((auth.jwt()->>'is_anonymous')::boolean, false) is false
    and public.can_access_camp_observation(observation_id)
  );

drop policy if exists camp_comments_delete_own_or_teacher on public.camp_comments;
create policy camp_comments_delete_own_or_teacher
  on public.camp_comments for delete to authenticated
  using (
    author_id = auth.uid()
    or exists (
      select 1
      from public.camp_observations o
      where o.id = observation_id and public.is_camp_teacher(o.channel_id)
    )
  );

-- camp_members 소속 채널·멤버 ID·역할 변조 차단 (display_name 수정만 허용)
create or replace function public.enforce_camp_member_immutable()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.channel_id <> old.channel_id or new.member_id <> old.member_id or new.role <> old.role then
    raise exception 'camp_member_immutable_fields' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function public.enforce_camp_member_immutable() from public, anon, authenticated;

drop trigger if exists trg_enforce_camp_member_immutable on public.camp_members;
create trigger trg_enforce_camp_member_immutable
  before update on public.camp_members
  for each row execute function public.enforce_camp_member_immutable();

drop policy if exists camp_members_update_self on public.camp_members;
create policy camp_members_update_self
  on public.camp_members for update to authenticated
  using (member_id = auth.uid())
  with check (member_id = auth.uid() and public.is_camp_member(channel_id));
