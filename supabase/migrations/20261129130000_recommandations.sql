-- « Je recommande » : dans un espace, les films à voir sont ceux qu'un membre
-- recommande après les avoir vus et notés. Pas de table à part : une
-- recommandation est une ligne `shared_movies` au statut « à voir », qui garde
-- la note de celui qui recommande (`recommended_rating`). Les votes
-- « partant », les séances et la collecte des notes quand le film est vu
-- ensemble (trigger `shared_movies_collect_verdicts`) marchent tels quels.
--
-- 1. `shared_movies.recommended_rating` : la note du recommandeur au moment de
--    la recommandation ; nulle pour les anciennes propositions.
-- 2. `public.recommend_films(p_space, p_films)` : recommande jusqu'à 5 films
--    de MA collection (vus, notés, partageables), ignore ceux déjà dans
--    l'espace, renvoie le nombre ajouté. La note est lue côté serveur : le
--    client ne peut pas en afficher une autre.
--
-- Rejouable.

-- 1. ─────────────────────────────────────────────────────────────────────────
alter table public.shared_movies add column if not exists recommended_rating numeric(3, 1);

-- 2. ─────────────────────────────────────────────────────────────────────────
create or replace function public.recommend_films(p_space uuid, p_films jsonb)
 returns integer
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_me uuid := (select auth.uid());
  v_added integer;
begin
  if v_me is null or not exists (
    select 1 from public.space_members where space_id = p_space and profile_id = v_me and is_active
  ) then
    raise exception 'Tu ne fais pas partie de cet espace.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_films) <> 'array' or jsonb_array_length(p_films) = 0 then
    return 0;
  end if;
  if jsonb_array_length(p_films) > 5 then
    raise exception 'Cinq films au plus à la fois.' using errcode = '22023';
  end if;

  with wanted as (
    select distinct (f->>'tmdb_id')::int as tmdb_id, coalesce(f->>'media_type', 'movie') as media_type
      from jsonb_array_elements(p_films) f
     where (f->>'tmdb_id') ~ '^[0-9]+$'
  ),
  mine as (
    -- Ma note la plus récente de chaque œuvre demandée, si elle est partageable.
    select distinct on (um.tmdb_id, coalesce(um.media_type, 'movie')) um.*
      from public.user_movies um
      join wanted w on w.tmdb_id = um.tmdb_id and w.media_type = coalesce(um.media_type, 'movie')
     where um.profile_id = v_me
       and private.personal_verdict_is_shareable(um)
     order by um.tmdb_id, coalesce(um.media_type, 'movie'), um.updated_at desc nulls last
  ),
  added as (
    insert into public.shared_movies (
      space_id, added_by, tmdb_id, title, director, director_id, actors, actor_ids, year,
      release_date, runtime, genre, poster_url, tmdb_rating, status, media_type,
      production_status, number_of_seasons, recommended_rating
    )
    select p_space, v_me, m.tmdb_id, m.title, m.director, m.director_id, m.actors, m.actor_ids, m.year,
           m.release_date, m.runtime, m.genre, m.poster_url, m.tmdb_rating, 'watchlist', coalesce(m.media_type, 'movie'),
           m.production_status, m.number_of_seasons,
           round(private.overall_rating(m.story, m.visuals, m.acting, m.sound, m.adaptive_rating), 1)
      from mine m
     where not exists (
       select 1 from public.shared_movies s
        where s.space_id = p_space
          and s.tmdb_id = m.tmdb_id
          and coalesce(s.media_type, 'movie') = coalesce(m.media_type, 'movie')
          and s.season_number is null
     )
    returning id
  )
  select count(*) into v_added from added;
  return v_added;
end;
$function$;

revoke all on function public.recommend_films(uuid, jsonb) from public, anon;
grant execute on function public.recommend_films(uuid, jsonb) to authenticated;
