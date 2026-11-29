import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

/**
 * Migration 20261129120000_verdict_majorite, rejouée sur un vrai Postgres.
 *
 * Le schéma reproduit le strict nécessaire de la prod (tables relevées le
 * 2026-11-29) ; `expected_raters` et `has_rated` sont ceux de la migration
 * 20261010_verdicts_des_espaces.
 */
const SCHEMA = `
create schema private;
create table public.shared_spaces (id uuid primary key, name text);
create table public.space_members (space_id uuid, profile_id uuid, is_active boolean default true);
create table public.shared_movies (id uuid primary key, space_id uuid, title text, poster_url text, status text);
create table public.movie_ratings (movie_id uuid, profile_id uuid, story numeric, visuals numeric, acting numeric, sound numeric,
  adaptive_rating jsonb, rated_at timestamptz default now());
create table public.watch_plans (shared_movie_id uuid, status text, participant_ids uuid[], updated_at timestamptz default now());
create table public.space_movie_skips (movie_id uuid, profile_id uuid);
create table public.space_verdicts (movie_id uuid primary key, completed_at timestamptz not null default now());
create table public.notifications (recipient_id uuid, actor_id uuid, kind text, space_id uuid, shared_movie_id uuid, title text,
  poster_url text, rating numeric, payload jsonb, read_at timestamptz);

create function private.overall_rating(a numeric, b numeric, c numeric, d numeric, x jsonb) returns numeric
  language sql immutable as $$ select (a + b + c + d) / 4 $$;
create function private.has_rated(p_movie uuid, p_profile uuid) returns boolean language sql stable as $$
  select exists (select 1 from public.movie_ratings r where r.movie_id = p_movie and r.profile_id = p_profile) $$;
create function private.expected_raters(p_movie uuid) returns setof uuid language sql stable set search_path to '' as $$
  with movie as (select id, space_id from public.shared_movies where id = p_movie),
  active as (select m.profile_id from public.space_members m join movie on movie.space_id = m.space_id where m.is_active),
  plan as (select p.participant_ids from public.watch_plans p
    where p.shared_movie_id = p_movie and p.status = 'agreed' and coalesce(cardinality(p.participant_ids), 0) > 0
    order by p.updated_at desc nulls last limit 1),
  base as (select unnest(participant_ids) as profile_id from plan
    union select profile_id from active where not exists (select 1 from plan)
    union select r.profile_id from public.movie_ratings r where r.movie_id = p_movie)
  select distinct b.profile_id from base b
   where b.profile_id in (select profile_id from active)
     and not exists (select 1 from public.space_movie_skips s where s.movie_id = p_movie and s.profile_id = b.profile_id);
$$;
`;

const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const SPACE = id(1);
const [A, B, C, D] = [id(11), id(12), id(13), id(14)];
const sql = readFileSync(new URL('../supabase/migrations/20261129120000_verdict_majorite.sql', import.meta.url), 'utf8');

async function setup() {
  const db = new PGlite();
  await db.exec(SCHEMA);
  await db.exec(`insert into public.shared_spaces values ('${SPACE}', 'Cultura');
    insert into public.space_members (space_id, profile_id) values ('${SPACE}', '${A}'), ('${SPACE}', '${B}'), ('${SPACE}', '${C}'), ('${SPACE}', '${D}');`);
  return db;
}
const movie = (db, n, title) => db.exec(`insert into public.shared_movies values ('${id(n)}', '${SPACE}', '${title}', null, 'watched')`);
const rate = (db, n, who, v) => db.exec(`insert into public.movie_ratings (movie_id, profile_id, story, visuals, acting, sound) values ('${id(n)}', '${who}', ${v}, ${v}, ${v}, ${v})`);
const reached = async (db, n) => (await db.query(`select private.verdict_reached('${id(n)}') as ok`)).rows[0].ok;

test('à quatre, le verdict tombe à trois notes ; un « pas vu » ne compte pas', async () => {
  const db = await setup();
  try {
    await db.exec(sql);
    await movie(db, 100, 'Odyssée');
    await rate(db, 100, A, 8);
    await rate(db, 100, B, 7);
    assert.equal(await reached(db, 100), false, '2 sur 4');
    await db.exec(`insert into public.space_movie_skips values ('${id(100)}', '${C}')`);
    assert.equal(await reached(db, 100), false, '2 notes + 1 pas vu sur 4');
    await rate(db, 100, D, 6);
    assert.equal(await reached(db, 100), true, '3 sur 4');
  } finally {
    await db.close();
  }
});

test('une séance à deux se conclut à deux, même à quatre', async () => {
  const db = await setup();
  try {
    await db.exec(sql);
    await movie(db, 101, 'Séance');
    await db.exec(`insert into public.watch_plans values ('${id(101)}', 'agreed', array['${A}', '${B}']::uuid[])`);
    await rate(db, 101, A, 8);
    assert.equal(await reached(db, 101), false);
    await rate(db, 101, B, 6);
    assert.equal(await reached(db, 101), true);
  } finally {
    await db.close();
  }
});

test('check_verdict pose le verdict et ne prévient que ceux qui ont noté', async () => {
  const db = await setup();
  try {
    await db.exec(sql);
    await movie(db, 102, 'Spider-Man');
    await rate(db, 102, A, 8);
    await rate(db, 102, B, 7);
    await db.exec(`select private.check_verdict('${id(102)}', '${B}')`);
    assert.equal((await db.query('select count(*)::int n from public.space_verdicts')).rows[0].n, 0);
    await rate(db, 102, C, 5);
    await db.exec(`select private.check_verdict('${id(102)}', '${C}')`);
    assert.equal((await db.query('select count(*)::int n from public.space_verdicts')).rows[0].n, 1);
    const { rows } = await db.query(`select recipient_id from public.notifications where kind = 'verdict_complete' order by recipient_id`);
    assert.deepEqual(rows.map((r) => r.recipient_id), [A, B], 'ni C (qui vient de noter) ni D (pas noté)');
  } finally {
    await db.close();
  }
});

test('reprise : retire les verdicts qui ne passent plus, pose ceux qui passent, sans notifier', async () => {
  const db = await setup();
  try {
    await movie(db, 103, 'Ancien à deux');
    await rate(db, 103, A, 8);
    await rate(db, 103, B, 7);
    await movie(db, 104, 'Trois sur quatre');
    await rate(db, 104, A, 8);
    await rate(db, 104, B, 7);
    await rate(db, 104, C, 6);
    // Avant la migration : posé à l'époque où l'espace n'avait que deux membres.
    await db.exec(`insert into public.space_verdicts (movie_id) values ('${id(103)}')`);
    await db.exec(sql);
    await db.exec(sql); // rejouée sans erreur ni doublon
    const { rows } = await db.query('select movie_id from public.space_verdicts order by movie_id');
    assert.deepEqual(rows.map((r) => r.movie_id), [id(104)]);
    assert.equal((await db.query('select count(*)::int n from public.notifications')).rows[0].n, 0);
  } finally {
    await db.close();
  }
});

test('deux « pas vu » ne font pas tomber un verdict à 2 sur 4', async () => {
  const db = await setup();
  try {
    await db.exec(sql);
    await movie(db, 105, 'Film en commun');
    await db.exec(`insert into public.space_movie_skips values ('${id(105)}', '${C}'), ('${id(105)}', '${D}')`);
    await rate(db, 105, A, 8);
    await rate(db, 105, B, 7);
    assert.equal(await reached(db, 105), false);
  } finally {
    await db.close();
  }
});
