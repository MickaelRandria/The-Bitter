-- Le top 5 et la tier list de l'année, gardés sur le compte.
--
-- Une ligne par personne et par année. Chaque colonne se remplit seule : le
-- Wrapped n'écrit que `top`, l'écran de tri n'écrit que `tiers` et `names`.
--   top    : jusqu'à 5 identifiants de films, dans l'ordre ;
--   prizes : { film: "Prix du scénario" }, les prix du palmarès ;
--   tiers  : { film: 0 à 4 }, la rangée choisie ;
--   names  : les cinq noms de rangées, s'ils ont été changés.
--
-- Chacun ne lit et n'écrit que les siennes. Rejouable.

create table if not exists public.year_lists (
  profile_id uuid not null references auth.users (id) on delete cascade,
  year smallint not null check (year between 2000 and 2100),
  top jsonb check (top is null or (jsonb_typeof(top) = 'array' and jsonb_array_length(top) <= 5)),
  prizes jsonb check (prizes is null or (jsonb_typeof(prizes) = 'object' and pg_column_size(prizes) < 8192)),
  tiers jsonb check (tiers is null or (jsonb_typeof(tiers) = 'object' and pg_column_size(tiers) < 65536)),
  names jsonb check (names is null or (jsonb_typeof(names) = 'array' and jsonb_array_length(names) = 5 and pg_column_size(names) < 2048)),
  updated_at timestamptz not null default now(),
  primary key (profile_id, year)
);

alter table public.year_lists enable row level security;

revoke all on public.year_lists from public, anon;
grant select, insert, update, delete on public.year_lists to authenticated;

drop policy if exists "year_lists: own rows" on public.year_lists;
create policy "year_lists: own rows" on public.year_lists
  for all to authenticated
  using (profile_id = (select auth.uid()))
  with check (profile_id = (select auth.uid()));
