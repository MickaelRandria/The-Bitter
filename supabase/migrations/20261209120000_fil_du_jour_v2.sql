-- Le Fil du jour, v2 : le pari sur un pote, « Tu maintiens ? », le film mystère.
--
-- Suite de 20261013_fil_du_jour.sql (à appliquer avant celle-ci).
--
-- 1. daily_fil_answers garde aussi le pari et le choix « je maintiens / je change ».
-- 2. fil_bet : la note d'un pote à deviner (sa note la plus récente, pas encore
--    pariée), ou, sans pote, la moyenne des membres sur un film très noté.
-- 3. fil_keep : ta note la plus loin de celles de tes potes (ou des membres),
--    avec la répartition des notes des membres.
-- 4. fil_defenses : « Je maintiens », en une phrase, lue le lendemain par les potes.
-- 5. fil_reminders + tâche planifiée : le rappel de 19 h (heure de Paris), pour
--    qui l'a demandé et n'a pas encore fait son Fil.
--
-- Les potes sont les co-membres d'un espace actif, hors blocages, comme partout
-- ailleurs (private.are_co_members, private.not_blocked). Une note n'est lue que
-- si son auteur la partage (private.personal_verdict_is_shareable).

-- 1. Le pari et la note maintenue -------------------------------------------

alter table public.daily_fil_answers
  add column if not exists bet_movie_id uuid,
  add column if not exists bet_tmdb_id integer,
  add column if not exists bet_guess smallint check (bet_guess between 1 and 10),
  add column if not exists bet_actual numeric(3, 1) check (bet_actual between 0 and 10),
  add column if not exists keep_tmdb_id integer,
  add column if not exists keep_choice text check (keep_choice in ('keep', 'change')),
  add column if not exists keep_from numeric(3, 1) check (keep_from between 0 and 10),
  add column if not exists keep_to numeric(3, 1) check (keep_to between 0 and 10);

create index if not exists daily_fil_answers_bet_movie on public.daily_fil_answers (bet_movie_id) where bet_movie_id is not null;

-- 2. Le pari -----------------------------------------------------------------

create or replace function public.fil_bet(p_day date)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
declare
  me uuid := (select auth.uid());
  today public.daily_fil_answers;
  target uuid;
  film record;
  result jsonb;
begin
  if me is null then return null; end if;
  select * into today from public.daily_fil_answers where profile_id = me and day = p_day;

  -- Le même film toute la journée : celui déjà parié, sinon la note la plus
  -- récente d'un pote (trois semaines au plus) sur laquelle on n'a jamais parié.
  if today.bet_movie_id is not null then
    target := today.bet_movie_id;
  elsif today.bet_tmdb_id is null then
    select m.id into target
      from public.user_movies m
     where m.profile_id <> me
       and coalesce(m.media_type, 'movie') = 'movie'
       and private.personal_verdict_is_shareable(m)
       and coalesce(m.rated_at, m.date_watched, m.created_at) > p_day::timestamptz - interval '21 days'
       and private.are_co_members(me, m.profile_id)
       and private.not_blocked(me, m.profile_id)
       and not exists (
         select 1 from public.daily_fil_answers a
          where a.profile_id = me and a.bet_movie_id = m.id and a.day <> p_day)
     order by coalesce(m.rated_at, m.date_watched, m.created_at) desc
     limit 1;
  end if;

  if target is not null then
    select m.id, m.tmdb_id, m.title, m.poster_url, m.year, m.comment, m.adaptive_rating,
           m.story, m.visuals, m.acting, m.sound,
           coalesce(m.date_watched, m.rated_at, m.created_at) as watched_at,
           private.overall_rating(m.story, m.visuals, m.acting, m.sound, m.adaptive_rating) as rating,
           p.id as friend_id, coalesce(nullif(btrim(p.first_name), ''), 'Membre') as friend_name, p.avatar_url
      into film
      from public.user_movies m
      join public.profiles p on p.id = m.profile_id
     where m.id = target
       and private.personal_verdict_is_shareable(m)
       and private.are_co_members(me, m.profile_id)
       and private.not_blocked(me, m.profile_id);
    if found then
      return jsonb_build_object(
        'kind', 'friend',
        'movie_id', film.id,
        'tmdb_id', film.tmdb_id,
        'title', film.title,
        'poster_url', film.poster_url,
        'year', film.year,
        'watched_at', film.watched_at,
        'rating', film.rating,
        'comment', nullif(left(btrim(coalesce(film.comment, '')), 160), ''),
        'friend', jsonb_build_object('id', film.friend_id, 'name', film.friend_name, 'avatar', film.avatar_url),
        'criteria', coalesce((
          select jsonb_agg(jsonb_build_object('label', c ->> 'label', 'value', (c ->> 'value')::numeric) order by i)
            from jsonb_array_elements(film.adaptive_rating -> 'criteria') with ordinality as x(c, i)
           where i <= 4 and (c ->> 'value') ~ '^[0-9]+(\.[0-9]+)?$'
        ), jsonb_build_array(
          jsonb_build_object('key', 'story', 'value', film.story),
          jsonb_build_object('key', 'visuals', 'value', film.visuals),
          jsonb_build_object('key', 'acting', 'value', film.acting),
          jsonb_build_object('key', 'sound', 'value', film.sound))),
        -- Les autres potes qui ont parié sur la même note.
        'others', coalesce((
          select jsonb_agg(jsonb_build_object('name', coalesce(nullif(btrim(p2.first_name), ''), 'Membre'), 'avatar', p2.avatar_url, 'guess', a.bet_guess) order by a.updated_at)
            from public.daily_fil_answers a
            join public.profiles p2 on p2.id = a.profile_id
           where a.bet_movie_id = film.id and a.bet_guess is not null and a.profile_id <> me
             and private.are_co_members(me, a.profile_id) and private.not_blocked(me, a.profile_id)
        ), '[]'::jsonb)
      );
    end if;
  end if;

  -- Sans pote qui a noté récemment : la moyenne des membres sur l'un des films
  -- les plus notés du mois, le même pour tous ce jour-là.
  with recent as (
    select m.tmdb_id, max(m.title) as title, max(m.poster_url) as poster_url, max(m.year) as year,
           round(avg(private.overall_rating(m.story, m.visuals, m.acting, m.sound, m.adaptive_rating)), 1) as rating,
           count(*) as n
      from public.user_movies m
     where coalesce(m.media_type, 'movie') = 'movie'
       and private.personal_verdict_is_shareable(m)
       and m.profile_id <> me
       and (today.bet_tmdb_id is not null
            or coalesce(m.rated_at, m.date_watched, m.created_at) > p_day::timestamptz - interval '30 days')
     group by m.tmdb_id
    having count(*) >= 3
  ), ranked as (
    select r.*, row_number() over (order by r.n desc, r.tmdb_id) as rk, count(*) over () as total
      from recent r
     where (today.bet_tmdb_id is not null and r.tmdb_id = today.bet_tmdb_id)
        or (today.bet_tmdb_id is null and not exists (
              select 1 from public.daily_fil_answers a
               where a.profile_id = me and a.bet_tmdb_id = r.tmdb_id and a.day <> p_day))
  )
  select jsonb_build_object(
           'kind', 'members',
           'tmdb_id', tmdb_id, 'title', title, 'poster_url', poster_url, 'year', year,
           'rating', rating, 'count', n,
           'others', coalesce((
             select jsonb_agg(jsonb_build_object('name', coalesce(nullif(btrim(p2.first_name), ''), 'Membre'), 'avatar', p2.avatar_url, 'guess', a.bet_guess) order by a.updated_at)
               from public.daily_fil_answers a
               join public.profiles p2 on p2.id = a.profile_id
              where a.day = p_day and a.bet_movie_id is null and a.bet_tmdb_id = ranked.tmdb_id
                and a.bet_guess is not null and a.profile_id <> me
                and private.are_co_members(me, a.profile_id) and private.not_blocked(me, a.profile_id)
           ), '[]'::jsonb))
    into result
    from ranked
   where rk = 1 + ((p_day - date '2026-10-13') % least(total, 5))
   limit 1;
  return result;
end;
$$;

revoke all on function public.fil_bet(date) from public, anon;
grant execute on function public.fil_bet(date) to authenticated;

-- 3. « Tu maintiens ? » ------------------------------------------------------

create or replace function public.fil_keep(p_day date)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
declare
  me uuid := (select auth.uid());
  kept integer;
  bet integer;
  result jsonb;
begin
  if me is null then return null; end if;
  select keep_tmdb_id into kept from public.daily_fil_answers where profile_id = me and day = p_day;
  -- Le film du pari du jour n'est pas aussi celui de « Tu maintiens ? ».
  bet := (public.fil_bet(p_day) ->> 'tmdb_id')::integer;

  with mine as (
    select distinct on (m.tmdb_id) m.tmdb_id, m.title, m.poster_url, m.year,
           private.overall_rating(m.story, m.visuals, m.acting, m.sound, m.adaptive_rating) as rating
      from public.user_movies m
     where m.profile_id = me
       and coalesce(m.media_type, 'movie') = 'movie'
       and private.personal_verdict_is_shareable(m)
       and (kept is null or m.tmdb_id = kept)
       and (kept is not null or bet is null or m.tmdb_id <> bet)
       -- Un film déjà défendu ou corrigé ne revient pas avant six mois.
       and (kept is not null or not exists (
             select 1 from public.daily_fil_answers a
              where a.profile_id = me and a.keep_tmdb_id = m.tmdb_id and a.day > p_day - 180))
     order by m.tmdb_id, m.updated_at desc nulls last
  ), others as (
    select distinct on (o.tmdb_id, o.profile_id) o.tmdb_id, o.profile_id,
           private.overall_rating(o.story, o.visuals, o.acting, o.sound, o.adaptive_rating) as rating,
           private.are_co_members(me, o.profile_id) and private.not_blocked(me, o.profile_id) as is_friend
      from public.user_movies o
      join mine on mine.tmdb_id = o.tmdb_id
     where o.profile_id <> me
       and coalesce(o.media_type, 'movie') = 'movie'
       and private.personal_verdict_is_shareable(o)
     order by o.tmdb_id, o.profile_id, o.updated_at desc nulls last
  ), scored as (
    select mine.*,
           (select avg(x.rating) from others x where x.tmdb_id = mine.tmdb_id and x.is_friend) as friends_avg,
           (select count(*) from others x where x.tmdb_id = mine.tmdb_id and x.is_friend) as friends_n,
           (select avg(x.rating) from others x where x.tmdb_id = mine.tmdb_id) as members_avg,
           (select count(*) from others x where x.tmdb_id = mine.tmdb_id) as members_n
      from mine
  ), picked as (
    select s.*,
           case when s.friends_n > 0 then 'friends' else 'members' end as basis,
           abs(s.rating - case when s.friends_n > 0 then s.friends_avg else s.members_avg end) as gap
      from scored s
     where s.friends_n > 0 or s.members_n >= 3
     order by abs(s.rating - case when s.friends_n > 0 then s.friends_avg else s.members_avg end) desc, s.tmdb_id
     limit 1
  )
  select jsonb_build_object(
           'tmdb_id', p.tmdb_id, 'title', p.title, 'poster_url', p.poster_url, 'year', p.year,
           'rating', p.rating, 'basis', p.basis, 'gap', round(p.gap, 1),
           'members', jsonb_build_object(
             'avg', round(p.members_avg, 1),
             'count', p.members_n,
             'dist', (select jsonb_agg((select count(*) from others x
                                         where x.tmdb_id = p.tmdb_id
                                           and least(10, greatest(1, round(x.rating)))::int = b) order by b)
                        from generate_series(1, 10) as b)),
           'friends', coalesce((
             select jsonb_agg(jsonb_build_object('name', coalesce(nullif(btrim(pr.first_name), ''), 'Membre'), 'avatar', pr.avatar_url, 'rating', x.rating) order by x.rating desc)
               from others x join public.profiles pr on pr.id = x.profile_id
              where x.tmdb_id = p.tmdb_id and x.is_friend
           ), '[]'::jsonb))
    into result
    from picked p
   -- Moins de 2 points d'écart, il n'y a rien à défendre (sauf le film déjà choisi aujourd'hui).
   where p.gap >= 2 or kept is not null;
  return result;
end;
$$;

revoke all on function public.fil_keep(date) from public, anon;
grant execute on function public.fil_keep(date) to authenticated;

-- 4. Les défenses ------------------------------------------------------------

create table if not exists public.fil_defenses (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  tmdb_id integer not null,
  title text not null check (char_length(title) between 1 and 200),
  poster_url text check (poster_url is null or char_length(poster_url) <= 500),
  rating numeric(3, 1) not null check (rating between 0 and 10),
  body text not null check (char_length(btrim(body)) between 1 and 160),
  created_at timestamptz not null default now(),
  unique (profile_id, day)
);

alter table public.fil_defenses enable row level security;

drop policy if exists "fil defense: own read" on public.fil_defenses;
create policy "fil defense: own read" on public.fil_defenses
  for select to authenticated using (profile_id = (select auth.uid()));
drop policy if exists "fil defense: own insert" on public.fil_defenses;
create policy "fil defense: own insert" on public.fil_defenses
  for insert to authenticated with check (profile_id = (select auth.uid()));
drop policy if exists "fil defense: own update" on public.fil_defenses;
create policy "fil defense: own update" on public.fil_defenses
  for update to authenticated using (profile_id = (select auth.uid())) with check (profile_id = (select auth.uid()));
drop policy if exists "fil defense: own delete" on public.fil_defenses;
create policy "fil defense: own delete" on public.fil_defenses
  for delete to authenticated using (profile_id = (select auth.uid()));

revoke all on public.fil_defenses from anon;
grant select, insert, update, delete on public.fil_defenses to authenticated;

-- Les défenses des potes, des trois derniers jours.
create or replace function public.fil_friend_defenses(p_day date)
returns jsonb
language sql
stable
security definer
set search_path to ''
as $$
  select case when (select auth.uid()) is null then null else coalesce((
    select jsonb_agg(row_to_json(x)::jsonb order by x.created_at desc)
      from (
        select coalesce(nullif(btrim(p.first_name), ''), 'Membre') as name, p.avatar_url as avatar,
               d.tmdb_id, d.title, d.poster_url, d.rating, d.body, d.day, d.created_at
          from public.fil_defenses d
          join public.profiles p on p.id = d.profile_id
         where d.day between p_day - 2 and p_day
           and d.profile_id <> (select auth.uid())
           and private.are_co_members((select auth.uid()), d.profile_id)
           and private.not_blocked((select auth.uid()), d.profile_id)
         order by d.created_at desc
         limit 5
      ) x
  ), '[]'::jsonb) end;
$$;

revoke all on function public.fil_friend_defenses(date) from public, anon;
grant execute on function public.fil_friend_defenses(date) to authenticated;

-- 5. Le rappel de 19 h -------------------------------------------------------

create table if not exists public.fil_reminders (
  profile_id uuid primary key references auth.users (id) on delete cascade,
  enabled boolean not null default true,
  updated_at timestamptz not null default now()
);

alter table public.fil_reminders enable row level security;

drop policy if exists "fil reminder: own" on public.fil_reminders;
create policy "fil reminder: own" on public.fil_reminders
  for all to authenticated
  using (profile_id = (select auth.uid()))
  with check (profile_id = (select auth.uid()));

revoke all on public.fil_reminders from anon;
grant select, insert, update, delete on public.fil_reminders to authenticated;

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind = any (array[
  'watch_invite', 'watch_accepted', 'verdict_request', 'verdict_given', 'link_answered', 'link_joined',
  'plan_proposed', 'plan_agreed', 'plan_cancelled', 'plan_rate', 'common_wish', 'release_today',
  'now_streaming', 'tv_episode', 'tv_season', 'tv_season_soon', 'vote_reminder', 'rating_reminder',
  'verdict_complete', 'review_reaction', 'verdict_debate', 'running_late', 'space_ping', 'booking_check',
  'wrapped', 'fil_daily'
]::text[]));

-- Demandé exprès dans le Fil : le rappel ne se coupe pas avec les catégories.
create or replace function private.notification_category(k text)
returns text
language sql
immutable
as $$
  select case
    when k in ('watch_invite', 'plan_proposed', 'verdict_request', 'vote_reminder') then 'invites'
    when k in ('verdict_given', 'review_reaction') then 'friends_ratings'
    when k = 'release_today' then 'releases'
    when k = 'now_streaming' then 'streaming'
    when k = 'booking_check' then 'seances'
    when k in ('tv_episode', 'tv_season', 'tv_season_soon') then 'series'
    when k in ('wrapped', 'fil_daily') then 'stats'
    else 'spaces'
  end
$$;

-- Toutes les heures ; n'agit qu'à 19 h, heure de Paris (été comme hiver).
-- L'accroche : la défense d'un pote d'hier ou du jour, s'il y en a une.
create or replace function private.fil_daily_reminders()
returns integer
language plpgsql
security definer
set search_path to ''
as $$
declare
  paris timestamp := now() at time zone 'Europe/Paris';
  today date := (now() at time zone 'Europe/Paris')::date;
  sent integer;
begin
  if extract(hour from paris) <> 19 then return 0; end if;
  insert into public.notifications (recipient_id, actor_id, kind, title, rating, payload, expires_at)
  select r.profile_id, hook.profile_id, 'fil_daily', coalesce(hook.title, 'Le Fil du jour'), hook.rating,
         jsonb_build_object('number', today - date '2026-10-12', 'text', hook.body),
         (today + 1)::timestamp at time zone 'Europe/Paris'
    from public.fil_reminders r
    left join lateral (
      select d.profile_id, d.title, d.rating, d.body
        from public.fil_defenses d
       where d.day between today - 1 and today
         and d.profile_id <> r.profile_id
         and private.are_co_members(r.profile_id, d.profile_id)
         and private.not_blocked(r.profile_id, d.profile_id)
       order by d.created_at desc
       limit 1
    ) hook on true
   where r.enabled
     and not exists (
       select 1 from public.daily_fil_answers a
        where a.profile_id = r.profile_id and a.day = today and a.done_at is not null)
     and not exists (
       select 1 from public.notifications n
        where n.recipient_id = r.profile_id and n.kind = 'fil_daily' and n.created_at > now() - interval '20 hours');
  get diagnostics sent = row_count;
  return sent;
end;
$$;

revoke all on function private.fil_daily_reminders() from public, anon, authenticated;

select cron.schedule('bitter-fil-du-jour', '0 * * * *', $$ select private.fil_daily_reminders(); $$);
