-- Le Fil du jour : deux jeux qui marchent sans pote.
--
-- Suite de 20261209120000_fil_du_jour_v2.sql (à appliquer avant celle-ci).
--
-- La carte 1 n'est plus toujours le pari sur la note d'un pote : un jour
-- « Plus ou moins » (cinq duels de notes du public), le lendemain « Le duel du
-- jour » (tu en gardes un seul). Les deux sont tirés de la réserve commune, donc
-- les mêmes pour tout le monde ce jour-là, ce qui permet de se comparer aux
-- membres. Le pari revient un jour sur trois pour qui a un pote.
--
-- 1. daily_fil_answers garde la carte 1 jouée, le score et le film gardé.
-- 2. fil_solo_results : les résultats des membres du jour, sans aucun nom.

-- 1. Les réponses ------------------------------------------------------------

alter table public.daily_fil_answers
  add column if not exists game text check (game in ('bet', 'higher', 'duel')),
  add column if not exists higher_score smallint check (higher_score between 0 and 5),
  add column if not exists duel_pick smallint check (duel_pick in (-1, 0, 1));

-- 2. Les résultats des membres ----------------------------------------------

-- Des totaux seulement : on peut les montrer à tout membre connecté, même sans
-- pote, sans rien dire de personne.
create or replace function public.fil_solo_results(p_day date)
returns jsonb
language sql
stable
security definer
set search_path to ''
as $$
  select case when (select auth.uid()) is null then null else jsonb_build_object(
    'higher', (
      select jsonb_build_object('players', count(*), 'avg', round(avg(a.higher_score), 1))
        from public.daily_fil_answers a
       where a.day = p_day and a.higher_score is not null),
    'duel', (
      select jsonb_build_object(
               'players', count(*),
               'a', count(*) filter (where a.duel_pick = 0),
               'b', count(*) filter (where a.duel_pick = 1),
               'none', count(*) filter (where a.duel_pick = -1))
        from public.daily_fil_answers a
       where a.day = p_day and a.duel_pick is not null)
  ) end;
$$;

revoke all on function public.fil_solo_results(date) from public, anon;
grant execute on function public.fil_solo_results(date) to authenticated;
