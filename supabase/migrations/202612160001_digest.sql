create extension if not exists pgcrypto;

create table if not exists public.digest_videos (
  id uuid primary key default gen_random_uuid(),
  video_id text not null unique check (video_id ~ '^[A-Za-z0-9_-]{11}$'),
  title text not null,
  channel_name text not null,
  channel_id text not null,
  video_url text not null,
  thumbnail_url text not null,
  published_at timestamptz not null,
  tldr text,
  key_points jsonb not null default '[]'::jsonb,
  tools jsonb not null default '[]'::jsonb,
  topic text not null default 'Other'
    check (topic in ('AI models','AI coding tools','MCP','Frameworks','Developer tools','Other')),
  status text not null default 'pending'
    check (status in ('pending','summarized','needs_transcript','failed')),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  failure_reason text,
  summarized_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists digest_videos_published_idx
  on public.digest_videos(published_at desc);
create index if not exists digest_videos_status_idx
  on public.digest_videos(status, published_at desc);

alter table public.digest_videos enable row level security;
revoke all on public.digest_videos from anon, authenticated;
grant select on public.digest_videos to anon, authenticated;
grant all on public.digest_videos to service_role;

drop policy if exists "Public can read summarized digest items" on public.digest_videos;
create policy "Public can read summarized digest items"
  on public.digest_videos for select to anon, authenticated
  using (status = 'summarized');

comment on table public.digest_videos is
  'Public YouTube video metadata and verified transcript-grounded developer summaries.';
