-- « Ce qui ressort de vos avis » : le résumé des avis d'un film dans un espace.
--
-- Écrit par l'Edge Function `review-summary` (clé de service), une ligne par
-- film d'espace et par langue. `reviews_hash` est l'empreinte des avis résumés :
-- tant qu'elle ne change pas, la fonction relit ce résumé sans appeler l'IA.
-- Les membres de l'espace peuvent le lire ; personne ne l'écrit depuis l'app.

create table if not exists public.space_review_summaries (
  movie_id uuid not null references public.shared_movies(id) on delete cascade,
  language text not null default 'fr' check (language in ('fr', 'en')),
  reviews_hash text not null,
  summary jsonb not null,
  created_at timestamptz not null default now(),
  primary key (movie_id, language)
);

alter table public.space_review_summaries enable row level security;

drop policy if exists space_review_summaries_view on public.space_review_summaries;
create policy space_review_summaries_view on public.space_review_summaries
  for select to authenticated
  using (
    exists (
      select 1 from public.shared_movies sm
      where sm.id = space_review_summaries.movie_id
        and public.is_member_of_space(sm.space_id)
    )
  );

revoke insert, update, delete on public.space_review_summaries from anon, authenticated;
grant select on public.space_review_summaries to authenticated;
