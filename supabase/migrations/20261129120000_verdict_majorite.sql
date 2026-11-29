-- Verdict à la majorité : dans un espace, le verdict d'un film tombe dès que
-- strictement plus de la moitié des membres actifs l'ont noté (2 sur 2 ou 3,
-- 3 sur 4 ou 5, 4 sur 6), jamais à moins de deux notes. Une séance calée se
-- conclut toujours quand tous ses participants ont noté (une séance à deux
-- dans un espace de six). Un « pas vu » ne compte pas comme une note et ne
-- réduit pas le groupe.
--
-- Jusqu'ici il fallait la note de TOUS les membres attendus : à quatre, 13 films
-- sur 14 restaient « en attente », et chaque arrivée rouvrait les anciens
-- verdicts. L'app fait le même calcul (utils/verdict.ts, `verdictThreshold` et
-- `notesNeeded`) : si l'un change, l'autre doit suivre.
--
-- 1. `private.verdict_reached` : la règle, en un seul endroit.
-- 2. `private.check_verdict` : utilise la règle ; « Le verdict est tombé » ne
--    part qu'à ceux qui ont noté (les autres n'ont rien à découvrir encore).
--    Le reste de la fonction est inchangé (relevé en prod le 2026-11-29).
-- 3. Reprise : les verdicts déjà posés qui ne passent plus la règle sont
--    retirés, pour que la notification parte quand la note qui manque
--    arrivera ; ceux qui la passent sans avoir été posés le sont, sans
--    notification et datés de leur dernière note.
--
-- Rejouable : `create or replace`, et une reprise idempotente.

-- 1. ─────────────────────────────────────────────────────────────────────────
create or replace function private.verdict_reached(p_movie uuid)
 returns boolean
 language sql
 stable
 security definer
 set search_path to ''
as $function$
  with movie as (
    select id, space_id from public.shared_movies where id = p_movie
  ),
  active as (
    select m.profile_id from public.space_members m join movie on movie.space_id = m.space_id where m.is_active
  ),
  -- Même séance que `expected_raters` : la plus récente des séances calées.
  plan as (
    select p.participant_ids
      from public.watch_plans p
     where p.shared_movie_id = p_movie and p.status = 'agreed' and coalesce(cardinality(p.participant_ids), 0) > 0
     order by p.updated_at desc nulls last
     limit 1
  ),
  counts as (
    select
      (select count(*) from active) as group_size,
      (select count(*) from plan, unnest(plan.participant_ids) as pid where pid in (select profile_id from active)) as plan_size,
      (select count(*) from private.expected_raters(p_movie) e where private.has_rated(p_movie, e)) as rated
  )
  -- Les « pas vu » ne baissent pas le seuil ; seule une séance calée le peut.
  select rated >= greatest(2, least(case when plan_size > 0 then plan_size else group_size end, floor(group_size / 2.0)::int + 1))
    from counts;
$function$;

revoke all on function private.verdict_reached(uuid) from public;

-- 2. ─────────────────────────────────────────────────────────────────────────
create or replace function private.check_verdict(p_movie uuid, p_actor uuid)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_movie public.shared_movies;
  v_space text;
  v_rated int;
  v_avg numeric;
begin
  if exists (select 1 from public.space_verdicts where movie_id = p_movie) then
    return;
  end if;
  select * into v_movie from public.shared_movies where id = p_movie;
  if v_movie.id is null or v_movie.status <> 'watched' then
    return;
  end if;

  -- Plus de la moitié du groupe, ou toute la séance ; jamais une seule note.
  if not private.verdict_reached(p_movie) then
    return;
  end if;

  insert into public.space_verdicts (movie_id) values (p_movie) on conflict do nothing;
  if not found then
    return;
  end if;

  -- Ajout groupé de films déjà vus (add_common_films) : le verdict est posé,
  -- personne n'est prévenu film par film.
  if coalesce(current_setting('bitter.quiet_verdicts', true), '') = 'on' then
    return;
  end if;

  select count(*) into v_rated
    from private.expected_raters(p_movie) e
   where private.has_rated(p_movie, e);
  select round(avg(private.overall_rating(r.story, r.visuals, r.acting, r.sound, r.adaptive_rating)), 1)
    into v_avg
    from public.movie_ratings r
   where r.movie_id = p_movie and r.profile_id in (select private.expected_raters(p_movie));
  select name into v_space from public.shared_spaces where id = v_movie.space_id;

  -- « X a mis 7 » arrive au même moment : le verdict complet le remplace.
  update public.notifications set read_at = coalesce(read_at, now())
   where kind = 'verdict_given' and shared_movie_id = p_movie and read_at is null;

  -- Seuls ceux qui ont noté sont prévenus : les autres verront « Tu l'as vu ? ».
  insert into public.notifications (recipient_id, actor_id, kind, space_id, shared_movie_id, title, poster_url, rating, payload)
  select e, null, 'verdict_complete', v_movie.space_id, p_movie, v_movie.title, v_movie.poster_url, v_avg,
         jsonb_build_object('space', coalesce(v_space, ''), 'count', v_rated)
    from private.expected_raters(p_movie) e
   where e is distinct from p_actor
     and private.has_rated(p_movie, e);
end;
$function$;

-- 3. ─────────────────────────────────────────────────────────────────────────
delete from public.space_verdicts v
 where not private.verdict_reached(v.movie_id);

insert into public.space_verdicts (movie_id, completed_at)
select sm.id, coalesce((select max(r.rated_at) from public.movie_ratings r where r.movie_id = sm.id), now())
  from public.shared_movies sm
 where sm.status = 'watched'
   and not exists (select 1 from public.space_verdicts v where v.movie_id = sm.id)
   and private.verdict_reached(sm.id)
on conflict do nothing;
