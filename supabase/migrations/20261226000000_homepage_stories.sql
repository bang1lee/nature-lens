-- Homepage story feed (IDEA-4848b61f, ADR 0004). Not applied automatically: an operator applies it.
-- Two sources only: expert-reviewed community observations and research-team species posts.
-- Yearbook group records live in a separate Worker and are never read here.
begin;
-- Research-team posts. Written only by a trusted operator (service_role), never by browser roles.
create table public.species_posts (
 id uuid primary key default gen_random_uuid(),
 scientific_name text not null check(length(trim(scientific_name)) between 1 and 140),
 korean_name text not null check(length(trim(korean_name)) between 1 and 100),
 title text not null check(length(trim(title)) between 1 and 120),
 body text not null check(length(trim(body)) between 1 and 4000),
 author_name text not null check(length(trim(author_name)) between 1 and 60),
 sources jsonb not null default '[]'::jsonb check(jsonb_typeof(sources)='array' and octet_length(sources::text)<=10000),
 status text not null default 'draft' check(status in ('draft','published')),
 visibility text not null default 'public' check(visibility in ('public','class','private')),
 hidden boolean not null default false,
 published_at timestamptz,
 created_at timestamptz not null default now(),
 -- A published post names its evidence and its publication time.
 check(status<>'published' or (published_at is not null and jsonb_array_length(sources)>0))
);
-- Per-observation homepage switch. No row means the default: public and not hidden.
create table public.homepage_observation_settings (
 submission_id uuid primary key references public.community_submissions(id) on delete cascade,
 visibility text not null default 'public' check(visibility in ('public','class','private')),
 hidden boolean not null default false,
 updated_at timestamptz not null default now()
);
alter table public.species_posts enable row level security;
alter table public.homepage_observation_settings enable row level security;
revoke all on public.species_posts, public.homepage_observation_settings from public,anon,authenticated;
grant all on public.species_posts, public.homepage_observation_settings to service_role;
-- Intentional definer view: approved public fields only. No owner id, expert id, rationale,
-- observer notes, habitat or location. The species name is the expert's, not the submitter's.
create view public.homepage_stories with (security_barrier=true) as
 select s.id, 'observation'::text as kind, r.scientific_name, s.species as korean_name,
  null::text as title, null::text as body, s.photo, p.alias as author_name, '[]'::jsonb as sources,
  s.observed_on, greatest(r.reviewed_at,s.approved_at) as published_at,
  coalesce(h.visibility,'public') as visibility, coalesce(h.hidden,false) as hidden
 from public.expert_species_reviews r
 join public.community_submissions s on s.id=r.submission_id
 join public.profiles p on p.user_id=s.owner_id
 left join public.homepage_observation_settings h on h.submission_id=s.id
 where s.status='approved' and s.approved_at is not null and s.consent_upload and s.no_people
  and coalesce(h.visibility,'public')='public' and not coalesce(h.hidden,false)
 union all
 select t.id, 'post', t.scientific_name, t.korean_name, t.title, t.body, null, t.author_name, t.sources,
  null, t.published_at, t.visibility, t.hidden
 from public.species_posts t
 where t.status='published' and t.published_at<=now() and t.visibility='public' and not t.hidden;
revoke all on public.homepage_stories from public,anon,authenticated;
grant select on public.homepage_stories to anon,authenticated;
commit;
