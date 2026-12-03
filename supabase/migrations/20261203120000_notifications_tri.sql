-- Notifications : suppression, expiration et préférences (catégories, espaces, ménage).

-- 1. Une date de fin par notification : passée, elle n'a plus d'intérêt.
alter table public.notifications add column if not exists expires_at timestamptz;

-- 2. Chacun peut supprimer ses propres notifications.
drop policy if exists "notifications: chacun supprime les siennes" on public.notifications;
create policy "notifications: chacun supprime les siennes" on public.notifications
  for delete using ((select auth.uid()) = recipient_id);

-- 3. Les préférences : catégories coupées, espaces coupés, ménage automatique.
create table if not exists public.notification_prefs (
  user_id uuid primary key references auth.users(id) on delete cascade,
  muted_categories text[] not null default '{}',
  muted_spaces uuid[] not null default '{}',
  auto_clean boolean not null default true,
  updated_at timestamptz not null default now()
);
alter table public.notification_prefs enable row level security;

drop policy if exists "notification_prefs: chacun lit les siennes" on public.notification_prefs;
create policy "notification_prefs: chacun lit les siennes" on public.notification_prefs
  for select using ((select auth.uid()) = user_id);
drop policy if exists "notification_prefs: chacun crée les siennes" on public.notification_prefs;
create policy "notification_prefs: chacun crée les siennes" on public.notification_prefs
  for insert with check ((select auth.uid()) = user_id);
drop policy if exists "notification_prefs: chacun modifie les siennes" on public.notification_prefs;
create policy "notification_prefs: chacun modifie les siennes" on public.notification_prefs
  for update using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- 4. La catégorie d'un type de notification (la même que les filtres de l'app).
create or replace function private.notification_category(k text)
returns text language sql immutable as $$
  select case
    when k in ('watch_invite', 'plan_proposed', 'verdict_request', 'vote_reminder') then 'invites'
    when k in ('verdict_given', 'review_reaction') then 'friends_ratings'
    when k = 'release_today' then 'releases'
    when k = 'now_streaming' then 'streaming'
    when k = 'booking_check' then 'seances'
    when k in ('tv_episode', 'tv_season', 'tv_season_soon') then 'series'
    when k = 'wrapped' then 'stats'
    else 'spaces'
  end
$$;

-- 5. Avant chaque envoi : on respecte les préférences et on pose la date de fin.
--    Les invitations passent toujours, même dans un espace coupé. Le Wrapped aussi.
create or replace function private.notifications_before_insert()
returns trigger language plpgsql security definer set search_path = public, private as $$
declare
  cat text := private.notification_category(new.kind);
  p public.notification_prefs;
begin
  select * into p from public.notification_prefs where user_id = new.recipient_id;
  if found and cat not in ('invites', 'stats') then
    if cat = any(p.muted_categories) then return null; end if;
    if new.space_id is not null and new.space_id = any(p.muted_spaces) then return null; end if;
  end if;

  if new.expires_at is null then
    new.expires_at := case
      when new.kind = 'release_today' then new.created_at + interval '3 days'
      when new.kind in ('now_streaming', 'tv_episode', 'tv_season_soon') then new.created_at + interval '7 days'
      when new.kind in ('vote_reminder', 'plan_proposed', 'plan_agreed', 'plan_cancelled', 'space_ping') then new.created_at + interval '7 days'
      else null
    end;
  end if;
  return new;
end
$$;

drop trigger if exists notifications_before_insert on public.notifications;
create trigger notifications_before_insert before insert on public.notifications
  for each row execute function private.notifications_before_insert();

-- 6. Les notifications déjà là reçoivent aussi leur date de fin.
update public.notifications set expires_at = case
    when kind = 'release_today' then created_at + interval '3 days'
    when kind in ('now_streaming', 'tv_episode', 'tv_season_soon') then created_at + interval '7 days'
    when kind in ('vote_reminder', 'plan_proposed', 'plan_agreed', 'plan_cancelled', 'space_ping') then created_at + interval '7 days'
  end
where expires_at is null;
