-- Notifications des espaces, et note à la sortie de la séance.
--
-- Demandé le 2026-12-20, après Avengers : Doomsday entré sans bruit dans
-- « Fortnite » (20261220120000) :
--
-- 1. Un film entre dans un espace quand PLUS DE LA MOITIÉ du groupe l'a noté
--    (jamais moins de deux), la même règle que le verdict (`verdict_reached`).
--    Chaque membre est prévenu : « Doomsday entre dans Fortnite, Sasa l'a vu
--    aussi » pour ceux qui l'ont noté, « Sasa et Kessiah ont vu Doomsday. Et
--    toi ? » pour les autres. Une notification encore non lue absorbe les
--    suivantes du même espace (un import Letterboxd = une notification).
-- 2. Trois niveaux par espace : tout (push + cloche), silencieux (cloche
--    seule, colonne `silent_spaces`), rien (`muted_spaces`). Les espaces déjà
--    coupés passent en silencieux : rien n'était plus reçu, pas même dans la cloche.
-- 3. Push « Alors, ce film ? » à la sortie d'une séance entrée dans l'agenda :
--    début + durée du film + 20 min. Cron toutes les 5 minutes.

-- ─── Types et catégories ────────────────────────────────────────────────────
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind = any (array[
  'watch_invite', 'watch_accepted', 'verdict_request', 'verdict_given', 'link_answered', 'link_joined',
  'plan_proposed', 'plan_agreed', 'plan_cancelled', 'plan_rate', 'common_wish', 'release_today',
  'now_streaming', 'tv_episode', 'tv_season', 'tv_season_soon', 'vote_reminder', 'rating_reminder',
  'verdict_complete', 'review_reaction', 'verdict_debate', 'running_late', 'space_ping', 'booking_check',
  'wrapped', 'fil_daily', 'space_film_added', 'screening_rate'
]::text[]));

create or replace function private.notification_category(k text)
returns text language sql immutable as $$
  select case
    when k in ('watch_invite', 'plan_proposed', 'verdict_request', 'vote_reminder') then 'invites'
    when k in ('verdict_given', 'review_reaction') then 'friends_ratings'
    when k = 'release_today' then 'releases'
    when k = 'now_streaming' then 'streaming'
    when k in ('booking_check', 'screening_rate') then 'seances'
    when k in ('tv_episode', 'tv_season', 'tv_season_soon') then 'series'
    when k = 'wrapped' then 'stats'
    else 'spaces'
  end
$$;

-- ─── 2. Espaces en silencieux ───────────────────────────────────────────────
alter table public.notification_prefs add column if not exists silent_spaces uuid[] not null default '{}';

update public.notification_prefs
   set silent_spaces = (select coalesce(array_agg(distinct x), '{}') from unnest(silent_spaces || muted_spaces) x),
       muted_spaces = '{}',
       updated_at = now()
 where cardinality(muted_spaces) > 0;

-- Le push part, sauf pour un espace en silencieux : la notification reste dans la cloche.
create or replace function private.push_new_notification()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  if new.space_id is not null and exists (
    select 1 from public.notification_prefs p
     where p.user_id = new.recipient_id and new.space_id = any(p.silent_spaces)
  ) and private.notification_category(new.kind) not in ('invites', 'stats') then
    return new;
  end if;

  begin
    perform net.http_post(
      url := 'https://tnvnmsevddvcklkitnpa.supabase.co/functions/v1/notify',
      headers := jsonb_build_object('Content-Type', 'application/json'),
      body := jsonb_build_object(
        'notificationId', new.id,
        'workerToken', (select worker_token from public.push_worker_credentials where singleton)
      )
    );
  exception when others then
    raise warning '[notify] appel impossible : %', sqlerrm;
  end;
  return new;
end;
$function$;

-- ─── 1. Film entré dans un espace : la notification ─────────────────────────
-- Prénoms des membres actifs qui ont noté le film, sauf `p_except`.
create or replace function private.film_raters_names(p_space uuid, p_tmdb integer, p_media text, p_except uuid)
 returns jsonb
 language sql
 stable
 security definer
 set search_path to ''
as $function$
  select coalesce(jsonb_agg(coalesce(nullif(btrim(p.first_name), ''), 'Un membre') order by um.rated_at nulls last, p.first_name), '[]'::jsonb)
    from public.space_members m
    join public.user_movies um
      on um.profile_id = m.profile_id and um.tmdb_id = p_tmdb and coalesce(um.media_type, 'movie') = p_media
    join public.profiles p on p.id = m.profile_id
   where m.space_id = p_space and m.is_active
     and m.profile_id is distinct from p_except
     and private.personal_verdict_is_shareable(um);
$function$;

create or replace function private.notify_space_film(p_movie uuid, p_actor uuid)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_movie public.shared_movies;
  v_space text;
  v_media text;
  v_member uuid;
  v_seen boolean;
  v_existing public.notifications;
begin
  select * into v_movie from public.shared_movies where id = p_movie;
  if v_movie.id is null then
    return;
  end if;
  v_media := coalesce(v_movie.media_type, 'movie');
  select name into v_space from public.shared_spaces where id = v_movie.space_id;

  for v_member in
    select m.profile_id from public.space_members m
     where m.space_id = v_movie.space_id and m.is_active
       and (p_actor is null or private.not_blocked(m.profile_id, p_actor))
  loop
    v_seen := exists (
      select 1 from public.user_movies um
       where um.profile_id = v_member and um.tmdb_id = v_movie.tmdb_id
         and coalesce(um.media_type, 'movie') = v_media
         and private.personal_verdict_is_shareable(um)
    );

    -- Une notification encore non lue de cet espace absorbe la suivante.
    select * into v_existing from public.notifications n
     where n.recipient_id = v_member and n.kind = 'space_film_added'
       and n.space_id = v_movie.space_id and n.read_at is null
       and n.created_at > now() - interval '3 days'
     order by n.created_at desc
     limit 1;

    if v_existing.id is not null then
      update public.notifications
         set payload = coalesce(payload, '{}'::jsonb)
                       || jsonb_build_object('count', coalesce((payload->>'count')::int, 1) + 1)
       where id = v_existing.id;
      continue;
    end if;

    insert into public.notifications (recipient_id, actor_id, kind, space_id, shared_movie_id, title, poster_url, payload)
    values (
      v_member, p_actor, 'space_film_added', v_movie.space_id, v_movie.id, v_movie.title, v_movie.poster_url,
      jsonb_build_object(
        'space', coalesce(v_space, ''),
        'seen', v_seen,
        'names', private.film_raters_names(v_movie.space_id, v_movie.tmdb_id, v_media, v_member),
        'count', 1,
        'tmdb_id', v_movie.tmdb_id,
        'media_type', v_media
      )
    );
  end loop;
end;
$function$;

-- Même ajout qu'en 20261220120000, avec la notification au bout. Rien n'est
-- envoyé pendant un ajout groupé muet (add_common_films, rattrapage).
create or replace function private.add_common_film(p_space uuid, p_um public.user_movies)
 returns uuid
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_media text := coalesce(p_um.media_type, 'movie');
  v_quiet text := current_setting('bitter.quiet_verdicts', true);
  v_id uuid;
begin
  -- Deux membres qui notent au même instant : un seul ajout.
  perform pg_advisory_xact_lock(hashtext('common_film:' || p_space::text), p_um.tmdb_id);

  if exists (
    select 1 from public.shared_movies s
     where s.space_id = p_space
       and s.tmdb_id = p_um.tmdb_id
       and coalesce(s.media_type, 'movie') = v_media
       and s.season_number is null
  ) then
    return null;
  end if;

  -- Le verdict est posé sans « verdict tombé » : la notification ci-dessous le dit.
  perform set_config('bitter.quiet_verdicts', 'on', true);

  insert into public.shared_movies (
    space_id, added_by, tmdb_id, title, director, director_id, actors, actor_ids, year,
    release_date, runtime, genre, poster_url, tmdb_rating, status, date_watched, media_type,
    production_status, number_of_seasons
  ) values (
    p_space, p_um.profile_id, p_um.tmdb_id, p_um.title, p_um.director, p_um.director_id, p_um.actors,
    p_um.actor_ids, p_um.year, p_um.release_date, p_um.runtime, p_um.genre, p_um.poster_url,
    p_um.tmdb_rating, 'watchlist', p_um.date_watched, p_um.media_type, p_um.production_status,
    p_um.number_of_seasons
  )
  returning id into v_id;

  insert into public.space_movie_skips (movie_id, profile_id)
  select v_id, m.profile_id
    from public.space_members m
   where m.space_id = p_space and m.is_active
     and not exists (
       select 1 from public.user_movies um
        where um.profile_id = m.profile_id
          and um.tmdb_id = p_um.tmdb_id
          and coalesce(um.media_type, 'movie') = v_media
          and private.personal_verdict_is_shareable(um)
     )
  on conflict do nothing;

  update public.shared_movies set status = 'watched' where id = v_id;

  update public.shared_movies s
     set added_at = coalesce((select max(r.rated_at) from public.movie_ratings r where r.movie_id = v_id), s.added_at)
   where s.id = v_id;
  update public.space_verdicts v
     set completed_at = coalesce((select max(r.rated_at) from public.movie_ratings r where r.movie_id = v_id), v.completed_at)
   where v.movie_id = v_id;

  perform set_config('bitter.quiet_verdicts', coalesce(v_quiet, ''), true);

  if coalesce(v_quiet, '') <> 'on' then
    perform private.notify_space_film(v_id, p_um.profile_id);
  end if;
  return v_id;
end;
$function$;

-- Plus de la moitié du groupe actif, jamais moins de deux.
create or replace function private.on_personal_verdict_common_film()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_space uuid;
begin
  if not private.personal_verdict_is_shareable(new) then
    return new;
  end if;
  if tg_op = 'UPDATE' and private.personal_verdict_is_shareable(old) then
    return new;
  end if;

  for v_space in
    select m.space_id
      from public.space_members m
     where m.profile_id = new.profile_id and m.is_active
       and (
         select count(distinct them.profile_id)
           from public.user_movies them
           join public.space_members o
             on o.profile_id = them.profile_id and o.space_id = m.space_id and o.is_active
          where them.tmdb_id = new.tmdb_id
            and coalesce(them.media_type, 'movie') = coalesce(new.media_type, 'movie')
            and private.personal_verdict_is_shareable(them)
            and (them.profile_id = new.profile_id or private.not_blocked(new.profile_id, them.profile_id))
       ) >= greatest(2, (
         select floor(count(*) / 2.0)::int + 1 from public.space_members a where a.space_id = m.space_id and a.is_active
       ))
  loop
    perform private.add_common_film(v_space, new);
  end loop;

  return new;
end;
$function$;

revoke all on function private.film_raters_names(uuid, integer, text, uuid) from public;
revoke all on function private.notify_space_film(uuid, uuid) from public;

-- ─── 3. Note à la sortie de la séance ───────────────────────────────────────
alter table public.cinema_screenings add column if not exists rate_pushed_at timestamptz;

create or replace function private.screening_rate_prompts()
 returns integer
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v record;
  v_count integer := 0;
begin
  for v in
    select s.*,
           coalesce(
             (select um.runtime from public.user_movies um
               where um.profile_id = s.profile_id and um.tmdb_id = s.tmdb_id and um.runtime > 0
               order by um.updated_at desc nulls last limit 1),
             120) as minutes
      from public.cinema_screenings s
     where s.status in ('scheduled', 'completed')
       and s.rate_pushed_at is null
       and s.rating_confirmed_at is null
       and s.starts_at > now() - interval '12 hours'
       and s.starts_at < now()
  loop
    if v.starts_at + make_interval(mins => v.minutes + 20) > now() then
      continue;
    end if;
    update public.cinema_screenings set rate_pushed_at = now() where id = v.id;
    -- Déjà noté (sur place, pendant le générique) : rien à demander.
    if v.tmdb_id is not null and exists (
      select 1 from public.user_movies um
       where um.profile_id = v.profile_id and um.tmdb_id = v.tmdb_id
         and coalesce(um.media_type, 'movie') = 'movie'
         and private.personal_verdict_is_shareable(um)
         and coalesce(um.rated_at, um.updated_at) > v.starts_at - interval '1 day'
    ) then
      continue;
    end if;
    insert into public.notifications (recipient_id, kind, title, poster_url, payload)
    values (
      v.profile_id, 'screening_rate', v.title, v.poster_url,
      jsonb_build_object('screening_id', v.id, 'starts_at', v.starts_at, 'cinema_name', v.cinema_name, 'tmdb_id', v.tmdb_id)
    );
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$function$;

revoke all on function private.screening_rate_prompts() from public, anon, authenticated;

-- Séance notée dans l'app : sa notification n'attend plus rien.
create or replace function private.on_screening_rated_read_notif()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  update public.notifications set read_at = coalesce(read_at, now())
   where recipient_id = new.profile_id and kind = 'screening_rate'
     and payload->>'screening_id' = new.id::text and read_at is null;
  return new;
end;
$function$;
revoke all on function private.on_screening_rated_read_notif() from public, anon, authenticated;

drop trigger if exists cinema_screenings_rated_read_notif on public.cinema_screenings;
create trigger cinema_screenings_rated_read_notif
  after update of rating_confirmed_at on public.cinema_screenings
  for each row when (new.rating_confirmed_at is not null and old.rating_confirmed_at is null)
  execute function private.on_screening_rated_read_notif();

-- Les séances passées ne déclenchent rien à la mise en place.
update public.cinema_screenings set rate_pushed_at = now() where rate_pushed_at is null and starts_at < now();

select cron.unschedule('bitter-note-sortie-seance') where exists (select 1 from cron.job where jobname = 'bitter-note-sortie-seance');
select cron.schedule('bitter-note-sortie-seance', '*/5 * * * *', $$ select private.screening_rate_prompts(); $$);
