import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { PGlite } from '@electric-sql/pglite';

/**
 * « Ce qui ressort de vos avis » : la vérification de ce que rend le modèle
 * (module livré tel quel dans l'Edge Function `review-summary`), puis la
 * migration 20261129140000_resume_avis rejouée sur un vrai Postgres.
 */
function load(relative) {
  const compiled = ts.transpileModule(readFileSync(new URL(relative, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  new Function('exports', 'require', compiled)(exports, () => ({}));
  return exports;
}
const { usableReviews, parseGroupSummary, reviewsHash, summaryPrompt } = load('../supabase/functions/review-summary/logic.ts');

const ROWS = [
  { profile_id: 'c-florian', review: 'Trop de raccourcis, la fin tombe de nulle part. Mais quelle image.' },
  { profile_id: 'a-moi', review: 'Enfin un Spider-Man qui ose casser son héros. Le combat dans le métro, j’en reparle encore.' },
  { profile_id: 'b-mathis', review: 'Chaque plan pourrait être une affiche, et la meilleure BO Marvel depuis longtemps.' },
  { profile_id: 'd-court', review: 'top' },
  { profile_id: 'e-vide', review: null },
];
const reviews = usableReviews(ROWS);

test('garde les avis assez longs, étiquetés dans un ordre stable', () => {
  assert.deepEqual(
    reviews.map((r) => [r.label, r.profileId]),
    [
      ['P1', 'a-moi'],
      ['P2', 'b-mathis'],
      ['P3', 'c-florian'],
    ]
  );
  const { user, system } = summaryPrompt('Spider-Man', reviews, 'fr');
  assert.ok(!user.includes('a-moi'), 'le modèle ne voit pas les identifiants');
  // Écrites en anglais, les consignes faisaient répondre le modèle en anglais.
  assert.match(system, /EN FRANÇAIS/);
  assert.match(system, /Unanimes sur l’image/);
  assert.doesNotMatch(system, /Unanimous|Summarise/);
  const en = summaryPrompt('Spider-Man', reviews, 'en');
  assert.match(en.system, /IN ENGLISH/);
  assert.doesNotMatch(en.system, /Unanimes/);
  assert.ok(!en.user.includes('a-moi'));
});

test('l’empreinte change avec un avis, pas avec l’ordre des lignes', async () => {
  const a = await reviewsHash(reviews, 'fr');
  const b = await reviewsHash(usableReviews([...ROWS].reverse()), 'fr');
  const c = await reviewsHash(usableReviews([...ROWS.slice(1), { profile_id: 'c-florian', review: 'Finalement, j’ai changé d’avis sur la fin.' }]), 'fr');
  assert.equal(a, b);
  assert.notEqual(a, c);
  assert.notEqual(a, await reviewsHash(reviews, 'en'));
});

test('ne garde que les citations retrouvées dans l’avis de la bonne personne', () => {
  const summary = parseGroupSummary(
    JSON.stringify({
      headline: 'Unanimes sur l’image, **divisés** sur le scénario.',
      together: [
        { theme: 'L’image', who: ['P2', 'P3', 'P9'], quote: { who: 'P2', text: '« Chaque plan pourrait être une affiche »' }, criterion: 'visuals' },
        { theme: 'Les combats', who: ['P1'], quote: null, criterion: null },
      ],
      split: [
        {
          theme: 'Le scénario',
          criterion: 'story',
          sides: [
            { who: 'P1', stance: 'for', quote: 'Enfin un Spider-Man qui ose casser son héros' },
            { who: 'P3', stance: 'against', quote: 'la fin tombe de nulle part' },
          ],
        },
        {
          theme: 'Inventé',
          criterion: 'story',
          sides: [
            { who: 'P1', stance: 'for', quote: 'un chef-d’œuvre absolu du genre' },
            { who: 'P3', stance: 'against', quote: 'la fin tombe de nulle part' },
          ],
        },
      ],
      solo: [{ who: 'P2', point: 'P2 est la seule personne à parler de la musique', quote: 'la meilleure BO Marvel depuis longtemps', criterion: 'sound' }],
    }),
    reviews
  );
  assert.equal(summary.headline, 'Unanimes sur l’image, divisés sur le scénario.');
  assert.equal(summary.together.length, 1, 'un thème porté par une seule personne est écarté');
  assert.deepEqual(summary.together[0].who, ['b-mathis', 'c-florian'], 'étiquette inconnue ignorée');
  assert.equal(summary.together[0].quote.text, 'Chaque plan pourrait être une affiche');
  assert.equal(summary.split.length, 1, 'une citation inventée fait tomber le camp, donc le désaccord');
  assert.deepEqual(summary.split[0].sides.map((s) => s.who), ['a-moi', 'c-florian']);
  assert.equal(summary.solo[0].point, 'est la seule personne à parler de la musique');
  assert.equal(summary.solo[0].criterion, 'sound');
  assert.deepEqual(summary.reviewers, ['a-moi', 'b-mathis', 'c-florian']);
});

test('une citation prise dans l’avis de quelqu’un d’autre est refusée', () => {
  const summary = parseGroupSummary(
    {
      headline: 'Proches.',
      together: [{ theme: 'L’image', who: ['P1', 'P2'], quote: { who: 'P1', text: 'Chaque plan pourrait être une affiche' } }],
      split: [],
      solo: [{ who: 'P3', point: 'Trouve la fin bâclée', quote: 'le combat dans le métro' }],
    },
    reviews
  );
  assert.equal(summary.together[0].quote, null);
  assert.equal(summary.solo[0].quote, null);
});

test('rejette une réponse illisible ou sans phrase titre', () => {
  assert.equal(parseGroupSummary('pas du json', reviews), null);
  assert.equal(parseGroupSummary({ together: [] }, reviews), null);
});

const SCHEMA = `
create role authenticated;
create role anon;
create table public.shared_movies (id uuid primary key default gen_random_uuid(), space_id uuid);
create table public.space_members (space_id uuid, profile_id uuid, is_active boolean default true);
create function public.is_member_of_space(_space_id uuid) returns boolean language sql stable as $$
  select exists (select 1 from public.space_members where space_id = _space_id and is_active
    and profile_id = nullif(current_setting('test.uid', true), '')::uuid) $$;
`;
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const migration = readFileSync(new URL('../supabase/migrations/20261129140000_resume_avis.sql', import.meta.url), 'utf8');

test('migration : rejouable, lisible par les seuls membres, effacée avec le film', async () => {
  const db = new PGlite();
  try {
    await db.exec(SCHEMA);
    await db.exec(migration);
    await db.exec(migration);
    await db.exec(`insert into public.space_members values ('${id(1)}', '${id(11)}', true);
      insert into public.shared_movies values ('${id(5)}', '${id(1)}');
      insert into public.space_review_summaries (movie_id, language, reviews_hash, summary) values ('${id(5)}', 'fr', 'h', '{"headline":"x"}');
      grant usage on schema public to authenticated;
      grant select on public.shared_movies, public.space_members to authenticated;
      grant execute on function public.is_member_of_space(uuid) to authenticated;`);
    const read = async (who) => {
      await db.exec(`select set_config('test.uid', '${who}', false); set role authenticated;`);
      const { rows } = await db.query('select count(*)::int n from public.space_review_summaries');
      await db.exec('reset role');
      return rows[0].n;
    };
    assert.equal(await read(id(11)), 1);
    assert.equal(await read(id(12)), 0);
    await db.exec(`set role authenticated`);
    await assert.rejects(db.exec(`insert into public.space_review_summaries (movie_id, reviews_hash, summary) values ('${id(5)}', 'h', '{}')`));
    await db.exec('reset role');
    await assert.rejects(db.exec(`insert into public.space_review_summaries (movie_id, language, reviews_hash, summary) values ('${id(5)}', 'de', 'h', '{}')`));
    await db.exec(`delete from public.shared_movies where id = '${id(5)}'`);
    assert.equal((await db.query('select count(*)::int n from public.space_review_summaries')).rows[0].n, 0);
  } finally {
    await db.close();
  }
});
