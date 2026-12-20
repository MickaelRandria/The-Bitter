-- Films en commun, automatiquement : dès qu'un film est noté par deux membres
-- actifs d'un espace, il entre dans l'espace avec leurs notes, sans attendre
-- personne et sans prévenir personne.
--
-- Relevé en prod le 2026-12-20 : dans « Fortnite », Sasa et Kessiah ont noté
-- Avengers : Doomsday le 19, et le film n'est jamais arrivé dans l'espace. La
-- question « films en commun » (20261127120000) ne se pose qu'à l'arrivée, puis
-- seulement quand quelqu'un rejoint l'espace ; `on_personal_verdict_to_spaces`
-- ne range une note que dans un film déjà présent. Un film vu des deux côtés
-- après l'arrivée restait donc dehors. 8 films manquaient, dans 4 espaces.
--
-- Même ajout que `add_common_films`, film par film :
-- - les membres qui ne l'ont pas noté sont « pas vu » (on n'attend pas leur note) ;
-- - le passage en « vu » rassemble les notes (trigger `shared_movies_collect_verdicts`) ;
-- - `check_verdict` se tait (`bitter.quiet_verdicts`) : un import Letterboxd de
--   300 films ne doit pas faire 300 notifications ;
-- - le film prend sa place dans l'historique, à la date de la dernière note.
--
-- Le trigger n'agit que quand une note DEVIENT partageable. Au démarrage, l'app
-- renvoie toute la collection (resyncAllMoviesToSupabase) : une note déjà là ne
-- refait rien. Un film retiré à la main de l'espace n'y revient donc pas tant
-- qu'aucun membre ne le note de nouveau.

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

  -- Les « pas vu » avant le passage en « vu », comme dans add_common_films.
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
  return v_id;
end;
$function$;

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
       and exists (
         select 1
           from public.user_movies them
           join public.space_members o
             on o.profile_id = them.profile_id and o.space_id = m.space_id and o.is_active
          where them.tmdb_id = new.tmdb_id
            and coalesce(them.media_type, 'movie') = coalesce(new.media_type, 'movie')
            and them.profile_id <> new.profile_id
            and private.personal_verdict_is_shareable(them)
            and private.not_blocked(new.profile_id, them.profile_id)
       )
  loop
    perform private.add_common_film(v_space, new);
  end loop;

  return new;
end;
$function$;

revoke all on function private.add_common_film(uuid, public.user_movies) from public;
revoke all on function private.on_personal_verdict_common_film() from public;

drop trigger if exists user_movies_common_film on public.user_movies;
create trigger user_movies_common_film
  after insert or update of status, story, visuals, acting, sound, adaptive_rating, deleted_at, shared_to_feed, season_number, tmdb_id
  on public.user_movies
  for each row execute function private.on_personal_verdict_common_film();

-- Rattrapage : les films déjà notés par deux membres d'un espace et absents
-- de cet espace. Ajoutés au nom de la note la plus récente.
do $backfill$
declare
  v record;
begin
  for v in
    select distinct on (m.space_id, um.tmdb_id, coalesce(um.media_type, 'movie')) m.space_id, um
      from public.space_members m
      join public.user_movies um on um.profile_id = m.profile_id
     where m.is_active
       and private.personal_verdict_is_shareable(um)
       and exists (
         select 1
           from public.user_movies them
           join public.space_members o
             on o.profile_id = them.profile_id and o.space_id = m.space_id and o.is_active
          where them.tmdb_id = um.tmdb_id
            and coalesce(them.media_type, 'movie') = coalesce(um.media_type, 'movie')
            and them.profile_id <> um.profile_id
            and private.personal_verdict_is_shareable(them)
            and private.not_blocked(um.profile_id, them.profile_id)
       )
     order by m.space_id, um.tmdb_id, coalesce(um.media_type, 'movie'), coalesce(um.rated_at, um.updated_at) desc nulls last
  loop
    perform private.add_common_film(v.space_id, v.um);
  end loop;
end;
$backfill$;
