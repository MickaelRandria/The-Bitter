import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

/**
 * Migration 20261129130000_recommandations, rejouée sur un vrai Postgres.
 * Schéma réduit relevé en prod le 2026-11-29 ; `auth.uid()` est simulé par un
 * réglage de session.
 */
const SCHEMA = `
create schema private;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create role authenticated;
create role anon;
create table public.space_members (space_id uuid, profile_id uuid, is_active boolean default true);
create table public.shared_movies (id uuid primary key default gen_random_uuid(), space_id uuid, added_by uuid, tmdb_id int, title text,
  director text, director_id int, actors text, actor_ids jsonb, year int, release_date date, runtime int, genre text, poster_url text,
  tmdb_rating numeric, status text, media_type text, production_status text, number_of_seasons int, season_number int);
create table public.user_movies (id uuid primary key default gen_random_uuid(), profile_id uuid, tmdb_id int, title text, director text,
  director_id int, actors text, actor_ids jsonb, year int, release_date date, runtime int, genre text, poster_url text, tmdb_rating numeric,
  status text, media_type text, production_status text, number_of_seasons int, story numeric, visuals numeric, acting numeric, sound numeric,
  adaptive_rating jsonb, deleted_at timestamptz, season_number int, shared_to_feed boolean, updated_at timestamptz default now());
create function private.overall_rating(a numeric, b numeric, c numeric, d numeric, x jsonb) returns numeric
  language sql immutable as $$ select coalesce((x->>'weightedRating')::numeric, (a + b + c + d) / 4) $$;
create function private.personal_verdict_is_shareable(um public.user_movies) returns boolean language sql immutable as $$
  select um.status = 'watched' and um.deleted_at is null and um.season_number is null and um.tmdb_id is not null
     and coalesce(um.shared_to_feed, true)
     and (um.adaptive_rating is not null or coalesce(um.story, 0) + coalesce(um.visuals, 0) + coalesce(um.acting, 0) + coalesce(um.sound, 0) > 0) $$;
`;

const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const SPACE = id(1);
const [ME, OTHER] = [id(11), id(12)];
const sql = readFileSync(new URL('../supabase/migrations/20261129130000_recommandations.sql', import.meta.url), 'utf8');

async function setup() {
  const db = new PGlite();
  await db.exec(SCHEMA);
  await db.exec(sql);
  await db.exec(sql); // rejouable
  await db.exec(`insert into public.space_members (space_id, profile_id) values ('${SPACE}', '${ME}'), ('${SPACE}', '${OTHER}');
    insert into public.user_movies (profile_id, tmdb_id, title, status, media_type, story, visuals, acting, sound, adaptive_rating) values
      ('${ME}', 100, 'Oppenheimer', 'watched', 'movie', 8, 8, 8, 8, '{"weightedRating": 8.54}'),
      ('${ME}', 101, 'Pas vu', 'watchlist', 'movie', 0, 0, 0, 0, null),
      ('${ME}', 102, 'Déjà là', 'watched', 'movie', 7, 7, 7, 7, null),
      ('${ME}', 103, 'Caché', 'watched', 'movie', 9, 9, 9, 9, null),
      ('${OTHER}', 104, 'Le sien', 'watched', 'movie', 9, 9, 9, 9, null);
    update public.user_movies set shared_to_feed = false where tmdb_id = 103;
    insert into public.shared_movies (space_id, added_by, tmdb_id, title, status, media_type) values ('${SPACE}', '${OTHER}', 102, 'Déjà là', 'watched', 'movie');`);
  return db;
}
const as = (db, who) => db.exec(`select set_config('test.uid', '${who}', false)`);
const recommend = async (db, films) =>
  (await db.query(`select public.recommend_films('${SPACE}', $1::jsonb) as n`, [JSON.stringify(films)])).rows[0].n;

test('recommande un film vu et noté, avec la note du recommandeur', async () => {
  const db = await setup();
  try {
    await as(db, ME);
    assert.equal(await recommend(db, [{ tmdb_id: 100 }]), 1);
    const { rows } = await db.query(`select status, added_by, recommended_rating::float r from public.shared_movies where tmdb_id = 100`);
    assert.deepEqual(rows, [{ status: 'watchlist', added_by: ME, r: 8.5 }]);
    assert.equal(await recommend(db, [{ tmdb_id: 100 }]), 0, 'pas de doublon');
  } finally {
    await db.close();
  }
});

test('ignore un film pas vu, déjà dans l’espace, non partagé ou d’un autre', async () => {
  const db = await setup();
  try {
    await as(db, ME);
    assert.equal(await recommend(db, [{ tmdb_id: 101 }, { tmdb_id: 102 }, { tmdb_id: 103 }, { tmdb_id: 104 }]), 0);
  } finally {
    await db.close();
  }
});

test('refuse un non-membre et plus de cinq films', async () => {
  const db = await setup();
  try {
    await as(db, id(99));
    await assert.rejects(recommend(db, [{ tmdb_id: 100 }]), /ne fais pas partie/);
    await as(db, ME);
    await assert.rejects(recommend(db, [1, 2, 3, 4, 5, 6].map((n) => ({ tmdb_id: n }))), /Cinq films/);
  } finally {
    await db.close();
  }
});
