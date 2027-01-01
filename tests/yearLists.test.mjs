import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { PGlite } from '@electric-sql/pglite';

/** Ton top 5 et ta tier list : films retenus, rangement de départ, prix, sauvegarde. */
const source = readFileSync(new URL('../utils/yearLists.ts', import.meta.url), 'utf8');
const L = {};
new Function('exports', 'require', ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(L, () => {
  throw new Error('Le module doit rester sans import');
});

const film = (key, note, extra = {}) => ({ key, title: key, note, day: '2026-03-10', criteria: [], ...extra });
const many = (n, day) => Array.from({ length: n }, (_, i) => film(`${day}-${i}`, 7, { day }));

test('les films de moins de 40 minutes sortent, une durée inconnue reste', () => {
  assert.equal(L.longEnough(11), false);
  assert.equal(L.longEnough(39), false);
  assert.equal(L.longEnough(40), true);
  assert.equal(L.longEnough(0), true);
  assert.equal(L.longEnough(undefined), true);
});

test('la date française décide, l’année mondiale seulement sans elle', () => {
  assert.equal(L.releasedIn(2026, '2026-02-18', 2025), true);
  assert.equal(L.releasedIn(2026, '2025-12-25', 2026), false);
  assert.equal(L.releasedIn(2026, null, 2026), true);
  assert.equal(L.releasedIn(2026, undefined, 2025), false);
});

test('les notes rangent au départ, le choix fait à la main gagne', () => {
  assert.deepEqual([8, 7.9, 6, 5, 4.9].map(L.tierOfNote), [0, 1, 2, 3, 4]);
  const films = [film('a', 9), film('b', 4)];
  const rows = L.tierRows(films, { b: 0 });
  assert.deepEqual(rows[0].map((f) => f.key), ['a', 'b']);
  assert.equal(L.tierOf(films[0], { a: 0 }), 0);
});

test('jusqu’à douze films un seul écran, au-delà un par mois, les mois maigres réunis', () => {
  assert.deepEqual(L.monthPacks([], 2026), []);
  assert.equal(L.monthPacks(many(12, '2026-05-01'), 2026).length, 1);
  const films = [...many(3, '2026-01-04'), ...many(2, '2026-02-04'), ...many(9, '2026-11-04')];
  assert.deepEqual(L.monthPacks(films, 2026).map((p) => [p.months, p.films.length]), [[[0, 1], 5], [[10], 9]]);
});

test('un film sorti dans l’année mais vu avant ou après reste dans le tri', () => {
  const films = [...many(6, '2026-06-01'), ...many(6, '2026-09-01'), film('tôt', 8, { day: '2025-12-30' }), film('tard', 8, { day: '2027-01-02' })];
  const packs = L.monthPacks(films, 2026);
  assert.equal(packs.reduce((n, p) => n + p.films.length, 0), 14);
  assert.ok(packs[0].films.some((f) => f.key === 'tôt'));
  assert.ok(packs.at(-1).films.some((f) => f.key === 'tard'));
});

test('le top choisi garde son ordre, un film disparu est remplacé', () => {
  const films = [film('a', 9), film('b', 8), film('c', 7), film('d', 6), film('e', 5), film('f', 4)];
  const keys = (lists) => L.topOf(films, { ...L.EMPTY_LISTS, ...lists }).map((f) => f.key);
  assert.deepEqual(keys({}), ['a', 'b', 'c', 'd', 'e']);
  assert.deepEqual(keys({ top: ['f', 'c', 'parti', 'a'] }), ['f', 'c', 'a', 'b', 'd']);
  assert.deepEqual(keys({ tiers: { f: 0, a: 4 } }), ['b', 'f', 'c', 'd', 'e']);
  assert.equal(L.topOf(films.slice(0, 3), L.EMPTY_LISTS).length, 3);
});

test('chaque film du palmarès a un prix différent, tiré de ses critères', () => {
  const crit = (key, value) => ({ key, value });
  const films = [
    film('a', 9, { criteria: [crit('sound', 9.5), crit('scenario', 8)] }),
    film('b', 8, { criteria: [crit('sound', 9), crit('image', 8.5)] }),
    film('c', 8),
  ];
  const name = (p) => p;
  assert.deepEqual(L.prizesFor(films, {}, name), { a: 'music', b: 'photo', c: 'grand' });
  assert.deepEqual(L.prizesFor(films, { b: 'music' }, name), { b: 'music', a: 'script', c: 'grand' });
  assert.deepEqual(L.prizesFor(films, { c: 'Prix du popcorn' }, name).c, 'Prix du popcorn');
  const same = L.prizesFor(films, { a: 'music', b: 'music' }, name);
  assert.equal(new Set(Object.values(same)).size, 3);
});

test('le générique : heures, moyenne, pire soirée à 6 ou moins, surprise', () => {
  const s = L.listSummary([film('a', 9, { runtime: 120 }), film('b', 7, { hype: 5, runtime: 60 }), film('c', 5)]);
  assert.equal(s.hours, 3);
  assert.equal(s.average, 7);
  assert.equal(s.worst.key, 'c');
  assert.equal(s.surprise.key, 'b');
  assert.equal(L.listSummary([film('a', 9), film('b', 8)]).worst, null);
});

test('une sauvegarde abîmée ne casse rien', () => {
  assert.deepEqual(L.readLists(null), L.EMPTY_LISTS);
  assert.deepEqual(L.readLists('x'), L.EMPTY_LISTS);
  const r = L.readLists({ top: ['1', 2, '1', '3'], tiers: { a: 2, b: 9 }, names: ['un'], prizes: { a: ' Prix ', b: 3 } });
  assert.deepEqual(r, { top: ['1', '3'], tiers: { a: 2 }, names: null, prizes: { a: 'Prix' } });
});

test('chaque critère de l’app mène à un prix traduit dans les deux langues', () => {
  const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
  const keys = new Set([...read('../config/ratingProfiles.ts').matchAll(/key: '([a-z_]+)'/g)].map((m) => m[1]));
  const without = [...keys].filter((k) => !L.PRIZE_OF_CRITERION[k]);
  // Ceux-là jugent le rythme ou la mise en forme : pas de prix à leur nom.
  assert.deepEqual(without.sort(), ['construction', 'historical_scope', 'live', 'pacing', 'parole']);
  for (const lang of ['fr', 'en']) {
    const text = read(`../translations/${lang}.ts`);
    for (const p of [...new Set([...Object.values(L.PRIZE_OF_CRITERION), ...L.HONOURS])]) assert.ok(text.includes(`"yearLists.prize.${p}"`), `${lang} ${p}`);
    for (const p of new Set(Object.values(L.PRIZE_OF_CRITERION))) assert.ok(text.includes(`"yearLists.criterion.${p}"`), `${lang} ${p}`);
  }
});

test('migration : rejouable, chacun ne voit que ses listes', async () => {
  const db = new PGlite();
  const A = '00000000-0000-0000-0000-00000000000a';
  const B = '00000000-0000-0000-0000-00000000000b';
  const as = (id) => db.exec(`reset role; set request.jwt.claim.sub = '${id}'; set role authenticated;`);
  try {
    await db.exec(`create role anon; create role authenticated; create schema auth;
      create table auth.users (id uuid primary key);
      insert into auth.users values ('${A}'), ('${B}');
      create function auth.uid() returns uuid language sql stable as $$ select current_setting('request.jwt.claim.sub', true)::uuid $$;
      grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;`);
    const sql = readFileSync(new URL('../supabase/migrations/20270102120000_top_et_tier_list.sql', import.meta.url), 'utf8');
    await db.exec(sql);
    await db.exec(sql);
    await as(A);
    await db.exec(`insert into public.year_lists (profile_id, year, tiers) values ('${A}', 2026, '{"1":0}')`);
    // Le Wrapped n'écrit que le top : la tier list reste.
    await db.exec(`insert into public.year_lists (profile_id, year, top) values ('${A}', 2026, '["1","2"]') on conflict (profile_id, year) do update set top = excluded.top`);
    const { rows } = await db.query('select * from public.year_lists');
    assert.deepEqual([rows[0].top, rows[0].tiers], [['1', '2'], { 1: 0 }]);
    await assert.rejects(db.exec(`update public.year_lists set top = '[1,2,3,4,5,6]'`));
    await as(B);
    assert.equal((await db.query('select * from public.year_lists')).rows.length, 0);
    await assert.rejects(db.exec(`insert into public.year_lists (profile_id, year) values ('${A}', 2025)`));
    await db.exec('reset role; set role anon;');
    await assert.rejects(db.query('select * from public.year_lists'));
  } finally {
    await db.close();
  }
});
