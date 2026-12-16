alter table public.digest_videos
  alter column topic set default 'Other';

alter table public.digest_videos
  drop constraint if exists digest_videos_topic_check;

alter table public.digest_videos
  add constraint digest_videos_topic_check
  check (topic in (
    'AI models',
    'AI coding tools',
    'MCP',
    'Frameworks',
    'Developer tools',
    'Other'
  ));
