import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

/**
 * Verdicts des espaces et « Nos stats » : les deux modules purs.
 *
 * `spaceStats.ts` importe `verdict.ts`, et lui seul : le chargeur le lui fournit.
 */
function load(relative, deps = {}) {
  const url = new URL(relative, import.meta.url);
  const compiled = ts.transpileModule(readFileSync(url, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  new Function('exports', 'require', compiled)(exports, (name) => {
    if (deps[name]) return deps[name];
    throw new Error(`Dépendance inattendue : ${name}`);
  });
  return exports;
}

const verdict = load('../utils/verdict.ts');
const stats = load('../utils/spaceStats.ts', { './verdict': verdict });
const { expectedRaters, verdictState, verdictThreshold, notesNeeded, agreementOf, betResult, criteriaOf, partialCriteriaOf, criteriaGap, guessLeaderboard, ratingValue } = verdict;

const rating = (movie, profile, value, extra = {}) => ({
  id: `${movie}-${profile}`,
  movie_id: movie,
  profile_id: profile,
  story: value,
  visuals: value,
  acting: value,
  sound: value,
  ...extra,
});

test('les verdicts reconnaissent les personnages animés, le son musical et l’atmosphère', () => {
  const criteria = [
    { key: 'scenario', value: 8 }, { key: 'image', value: 6 },
    { key: 'horror_atmosphere', value: 10 }, { key: 'animated_characters', value: 9 },
    { key: 'musical_sound', value: 7 }, { key: 'musical_pieces', value: 2 },
  ];
  assert.deepEqual(criteriaOf(rating('m', 'a', 5, { adaptive_rating: { criteria } })),
    { story: 8, visuals: 8, acting: 9, sound: 7 });
});

test('attendus : la séance calée prime sur les membres, les « pas vu » sortent', () => {
  const active = ['lea', 'mika', 'sam', 'ines'];
  assert.deepEqual(expectedRaters({ activeIds: active, raterIds: [], skipIds: ['sam'] }).sort(), ['ines', 'lea', 'mika']);
  assert.deepEqual(
    expectedRaters({ activeIds: active, planParticipants: ['lea', 'mika'], raterIds: ['ines'], skipIds: [] }).sort(),
    ['ines', 'lea', 'mika']
  );
  // Un ancien membre ne bloque jamais un verdict.
  assert.deepEqual(expectedRaters({ activeIds: ['lea', 'mika'], raterIds: ['ancien'], skipIds: [] }).sort(), ['lea', 'mika']);
});

test('état : à toi, en attente, verdict, pas vu', () => {
  const expected = ['lea', 'mika', 'sam'];
  assert.equal(verdictState({ me: 'lea', expected, raterIds: ['mika'], skipIds: [] }), 'turn');
  // À trois, deux notes suffisent (plus de la moitié du groupe).
  assert.equal(verdictState({ me: 'lea', expected, raterIds: ['mika', 'lea'], skipIds: [], groupSize: 3 }), 'done');
  assert.equal(verdictState({ me: 'lea', expected: [...expected, 'ines'], raterIds: ['mika', 'lea'], skipIds: [], groupSize: 4 }), 'wait');
  assert.equal(verdictState({ me: 'lea', expected, raterIds: ['mika', 'lea', 'sam'], skipIds: [] }), 'done');
  assert.equal(verdictState({ me: 'sam', expected: ['lea', 'mika'], raterIds: ['mika'], skipIds: ['sam'] }), 'skip');
  // Une seule note n'est pas un verdict.
  assert.equal(verdictState({ me: 'lea', expected: ['lea'], raterIds: ['lea'], skipIds: [] }), 'wait');
});

test('verdict : plus de la moitié du groupe suffit', () => {
  assert.deepEqual([2, 3, 4, 5, 6, 7].map(verdictThreshold), [2, 2, 3, 3, 4, 4]);
  const four = ['a', 'b', 'c', 'd'];
  // 2 sur 4 : en attente ; 3 sur 4 : le verdict tombe sans le quatrième.
  assert.equal(verdictState({ me: 'a', expected: four, raterIds: ['a', 'b'], skipIds: [], groupSize: 4 }), 'wait');
  assert.equal(verdictState({ me: 'a', expected: four, raterIds: ['a', 'b', 'c'], skipIds: [], groupSize: 4 }), 'done');
  assert.equal(verdictState({ me: 'd', expected: four, raterIds: ['a', 'b', 'c'], skipIds: [], groupSize: 4 }), 'done');
  // Un « pas vu » ne réduit pas le groupe : 2 notes + 2 pas vu sur 4, toujours en attente.
  assert.equal(verdictState({ me: 'a', expected: ['a', 'b'], raterIds: ['a', 'b'], skipIds: ['c', 'd'], groupSize: 4 }), 'wait');
  // Une séance à deux dans un espace de six se conclut à deux.
  assert.equal(notesNeeded(6, 2), 2);
  assert.equal(notesNeeded(6), 4);
  assert.equal(verdictState({ me: 'a', expected: ['a', 'b'], raterIds: ['a', 'b'], skipIds: [], groupSize: 6, planSize: 2 }), 'done');
});

test('accord et paris : les seuils de la maquette', () => {
  assert.equal(agreementOf(1), 'agree');
  assert.equal(agreementOf(2.5), 'close');
  assert.equal(agreementOf(2.6), 'split');
  assert.equal(betResult(7, 7.5), 'hit');
  assert.equal(betResult(7, 8.5), 'near');
  assert.equal(betResult(4, 8), 'miss');
});

test('critères : la grille Bitter+ prime, les colonnes recopiées ne disent rien', () => {
  assert.equal(criteriaOf(rating('m', 'a', 7)), null);
  const adaptive = rating('m', 'a', 7, {
    adaptive_rating: {
      weightedRating: 7.4,
      criteria: [
        { key: 'scenario', value: 8 },
        { key: 'image', value: 6 },
        { key: 'interpretation', value: 7 },
        { key: 'sound', value: 9 },
        { key: 'fear', value: 3 },
      ],
    },
  });
  assert.deepEqual(criteriaOf(adaptive), { story: 8, visuals: 6, acting: 7, sound: 9 });
  assert.equal(ratingValue(adaptive), 7.4);
  const gap = criteriaGap([
    { story: 8, visuals: 6, acting: 7, sound: 9 },
    { story: 7, visuals: 9.5, acting: 7, sound: 8 },
  ]);
  assert.equal(gap.key, 'visuals');
  assert.equal(gap.gap, 3.5);
});

test('un critère « Sans objet » ne retire pas la personne de la comparaison', () => {
  const grid = (profile, values) => rating('m', profile, 6, {
    adaptive_rating: { criteria: Object.entries(values).map(([key, value]) => ({ key, value })) },
  });
  const full = grid('a', { scenario: 8, image: 6, interpretation: 7, sound: 9 });
  const noSound = grid('b', { scenario: 4, image: 7.5, interpretation: 6 });
  assert.deepEqual(partialCriteriaOf(noSound), { story: 4, visuals: 7.5, acting: 6 });
  assert.equal(criteriaOf(noSound), null);
  const gap = criteriaGap([partialCriteriaOf(full), partialCriteriaOf(noSound)]);
  assert.equal(gap.key, 'story');
  assert.equal(gap.gap, 4);
  assert.equal(gap.gaps.sound, undefined);

  const films = ['f1', 'f2'].map((id) => ({ id, title: id, status: 'watched' }));
  const rows = stats.criteriaDivergence(films, films.flatMap((f) => [
    { ...full, id: `${f.id}-a`, movie_id: f.id },
    { ...noSound, id: `${f.id}-b`, movie_id: f.id },
  ]), 'a', 'b');
  assert.deepEqual(rows.map((r) => r.key), ['story', 'visuals', 'acting']);
});

test('qui connaît le mieux qui : seuls les paris résolus comptent', () => {
  const notes = { 'f1|mika': 8, 'f1|lea': 6, 'f2|mika': 5, 'f2|lea': 7 };
  const actual = (movie, profile) => notes[`${movie}|${profile}`] ?? null;
  const board = guessLeaderboard(
    [
      { movie_id: 'f1', guesser_id: 'lea', target_id: 'mika', guess: 7.5 },
      { movie_id: 'f2', guesser_id: 'lea', target_id: 'mika', guess: 6 },
      { movie_id: 'f1', guesser_id: 'mika', target_id: 'lea', guess: 9 },
      { movie_id: 'f3', guesser_id: 'mika', target_id: 'lea', guess: 1 },
    ],
    actual
  );
  assert.deepEqual(board.map((b) => [b.guesser, b.error, b.count]), [
    ['lea', 0.75, 2],
    ['mika', 3, 1],
  ]);
});

test('paire : écarts, accord par mois, film du tournant', () => {
  const films = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({ id, title: id, status: 'watched', genres: ['Drame'] }));
  const ratings = [
    // Mai : deux films, un seul d'accord.
    rating('a', 'lea', 8, { rated_at: '2026-05-03' }), rating('a', 'mika', 4, { rated_at: '2026-05-03' }),
    rating('b', 'lea', 7, { rated_at: '2026-05-10' }), rating('b', 'mika', 7.5, { rated_at: '2026-05-10' }),
    // Juin : trois films d'accord.
    rating('c', 'lea', 9, { rated_at: '2026-06-02' }), rating('c', 'mika', 9, { rated_at: '2026-06-02' }),
    rating('d', 'lea', 6, { rated_at: '2026-06-09' }), rating('d', 'mika', 6.5, { rated_at: '2026-06-09' }),
    rating('e', 'lea', 5, { rated_at: '2026-06-20' }), rating('e', 'mika', 5.5, { rated_at: '2026-06-20' }),
    // Noté par un seul : hors de la paire.
    rating('f', 'lea', 3, { rated_at: '2026-06-21' }),
  ];
  const rows = stats.pairRows(films, ratings, 'lea', 'mika');
  assert.equal(rows.length, 5);
  assert.deepEqual(stats.agreementSplit(rows), { close: 4, above: 0, below: 1 });
  const months = stats.agreementByMonth(rows);
  assert.deepEqual(months.map((m) => [m.month, m.pct]), [['2026-05', 50], ['2026-06', 100]]);
  const turn = stats.turningFilm(rows, months);
  assert.equal(turn.month, '2026-06');
  assert.equal(turn.row.film.id, 'c');
  const defs = stats.definers(rows);
  assert.equal(defs.worst.film.id, 'a');
  assert.equal(defs.bestAgree.film.id, 'c');
});

test('mois précédent, y compris en janvier', () => {
  assert.equal(stats.previousMonth(new Date(2026, 9, 10)), '2026-09');
  assert.equal(stats.previousMonth(new Date(2027, 0, 1)), '2026-12');
  assert.equal(stats.shiftMonth('2026-01', -1), '2025-12');
});

test('vous contre le public : tri, moyenne, porté, descendu, contre-courant', () => {
  const films = ['a', 'b', 'c', 'd'].map((id) => ({ id, title: id, status: 'watched' }));
  const ratings = [
    rating('a', 'lea', 9), rating('a', 'mika', 9),
    rating('b', 'lea', 5), rating('b', 'mika', 5),
    rating('c', 'lea', 7), rating('c', 'mika', 7),
    rating('d', 'lea', 6), rating('d', 'mika', 6),
  ];
  const rows = stats.pairRows(films, ratings, 'lea', 'mika');
  const pub = { a: 7, b: 7.5, c: 7, d: null };
  const v = stats.versusPublic(rows, (f) => pub[f.id]);
  assert.deepEqual(v.list.map((x) => x.row.film.id), ['a', 'c', 'b']);
  assert.equal(v.carried.row.film.id, 'a');
  assert.equal(v.sunk.row.film.id, 'b');
  assert.equal(v.against, 2);
  assert.equal(Math.round(v.mean * 10) / 10, -0.2);
  // Sous trois films avec une note publique, pas de graphique.
  assert.equal(stats.versusPublic(rows.slice(0, 2), (f) => pub[f.id]), null);
});
