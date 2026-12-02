-- Annonce du Wrapped 2026 : nouvelle sorte de notification 'wrapped'.
-- Textes du push : supabase/functions/notify/messages.ts ; le toucher ouvre /?wrapped=2026.
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind = any (array[
  'watch_invite', 'watch_accepted', 'verdict_request', 'verdict_given', 'link_answered', 'link_joined',
  'plan_proposed', 'plan_agreed', 'plan_cancelled', 'plan_rate', 'common_wish', 'release_today',
  'now_streaming', 'tv_episode', 'tv_season', 'tv_season_soon', 'vote_reminder', 'rating_reminder',
  'verdict_complete', 'review_reaction', 'verdict_debate', 'running_late', 'space_ping', 'booking_check',
  'wrapped'
]::text[]));
