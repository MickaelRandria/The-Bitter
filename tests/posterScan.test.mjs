import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

/**
 * Scan d'affiche : la lecture du modèle (fonction Edge) et le choix du film
 * parmi les résultats TMDB (module de l'application).
 *
 * Même chargeur que les autres tests : le TypeScript livré est transpilé et
 * exécuté tel quel. `posterMatch` importe `filmPicker` : il est chargé aussi.
 */
function load(relative, modules = {}) {
  const url = new URL(relative, import.meta.url);
  const compiled = ts.transpileModule(readFileSync(url, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  new Function('exports', 'require', compiled)(exports, (name) => {
    if (modules[name]) return modules[name];
    throw new Error(`Dépendance inattendue : ${name}`);
  });
  return exports;
}

const { parsePoster, isEmptyReading } = load('../supabase/functions/poster-scan/parsePoster.ts');
const filmPicker = load('../utils/filmPicker.ts', { '../types': {} });
const { posterQueries, titleSimilarity, rankPosterCandidates } = load('../utils/posterMatch.ts', {
  './filmPicker': filmPicker,
});

// ── Lecture ────────────────────────────────────────────────────────────────

test('parsePoster lit un JSON propre', () => {
  const reading = parsePoster(
    '{"kind":"film","title":"Hunger Games : Lever de soleil sur la moisson","otherTitles":[],"people":["Joseph Zada"],"year":null,"recognized":""}'
  );
  assert.equal(reading.kind, 'film');
  assert.equal(reading.title, 'Hunger Games : Lever de soleil sur la moisson');
  assert.deepEqual(reading.people, ['Joseph Zada']);
  assert.equal(reading.year, null);
  assert.equal(isEmptyReading(reading), false);
});

test('parsePoster retrouve le JSON au milieu du texte ou d’un bloc de code', () => {
  const reading = parsePoster('Voici :\n```json\n{"kind":"film","title":"« Babylon »","people":["Margot Robbie","margot robbie"]}\n```');
  assert.equal(reading.title, 'Babylon');
  assert.deepEqual(reading.people, ['Margot Robbie']);
  assert.deepEqual(reading.otherTitles, []);
});

test('parsePoster rejette les valeurs du mauvais type et les années absurdes', () => {
  const reading = parsePoster('{"kind":"poster","title":42,"people":"Brad Pitt","year":"3000","recognized":null}');
  assert.equal(reading.kind, 'aucun');
  assert.equal(reading.title, '');
  assert.deepEqual(reading.people, []);
  assert.equal(reading.year, null);
  assert.equal(isEmptyReading(reading), true);
});

test('parsePoster accepte une année écrite en texte', () => {
  assert.equal(parsePoster('{"kind":"film","title":"Seven","year":"1995"}').year, 1995);
});

test('parsePoster : réponse illisible = rien lu', () => {
  const reading = parsePoster('désolé, je ne vois pas');
  assert.equal(isEmptyReading(reading), true);
  assert.equal(reading.kind, 'aucun');
});

test('parsePoster : le titre reconnu identique au titre lu est ignoré, les autres titres sans doublon', () => {
  const reading = parsePoster('{"kind":"film","title":"Dune","otherTitles":["DUNE","Dune: Part Two"],"recognized":"dune"}');
  assert.deepEqual(reading.otherTitles, ['Dune: Part Two']);
  assert.equal(reading.recognized, '');
});

// ── Recherche et choix ─────────────────────────────────────────────────────

const NOW = Date.UTC(2026, 11, 8, 12);
const reading = (extra = {}) => ({ title: '', otherTitles: [], people: [], year: null, recognized: '', ...extra });

const HG = [
  { id: 1, title: 'Hunger Games', originalTitle: 'The Hunger Games', releaseDate: '2012-03-21', popularity: 60 },
  { id: 2, title: 'Hunger Games : La Révolte, partie 2', originalTitle: 'The Hunger Games: Mockingjay - Part 2', releaseDate: '2015-11-18', popularity: 50 },
  { id: 3, title: 'Hunger Games : Lever de soleil sur la moisson', originalTitle: 'The Hunger Games: Sunrise on the Reaping', releaseDate: '2026-11-18', popularity: 90 },
];

test('posterQueries : titre, autres titres, titre reconnu, puis la première partie du titre', () => {
  assert.deepEqual(
    posterQueries(reading({ title: 'Hunger Games : Lever de soleil sur la moisson', recognized: 'Hunger Games 5' })),
    ['Hunger Games : Lever de soleil sur la moisson', 'Hunger Games 5', 'Hunger Games']
  );
  assert.deepEqual(posterQueries(reading({ title: 'Babylon', otherTitles: ['BABYLON'] })), ['Babylon']);
});

test('titleSimilarity : exact, tronqué, mots en commun', () => {
  assert.equal(titleSimilarity('BABYLON', 'Babylon'), 1);
  assert.equal(titleSimilarity('Hunger Games', 'Hunger Games : La Révolte, partie 2'), 0.7);
  assert.ok(titleSimilarity('Dune deuxième partie', 'Dune : Deuxième partie') === 1);
  assert.equal(titleSimilarity('Seven', 'Babylon'), 0);
});

test('titre complet lu : la fiche s’ouvre directement', () => {
  const match = rankPosterCandidates(reading({ title: 'Hunger Games : Lever de soleil sur la moisson' }), HG, NOW);
  assert.equal(match.ranked[0].candidate.id, 3);
  assert.equal(match.confident, true);
  assert.equal(match.ranked[0].nowShowing, true);
});

test('titre tronqué : on demande, et le film à l’affiche passe devant', () => {
  const match = rankPosterCandidates(reading({ title: 'HUNGER GAMES' }), HG, NOW);
  assert.equal(match.confident, false);
  assert.equal(match.ranked[0].candidate.id, 3);
  assert.equal(match.ranked.length >= 2, true);
});

test('un nom lu au générique départage deux titres identiques', () => {
  const dunes = [
    { id: 10, title: 'Dune', releaseDate: '1984-12-14', directors: ['David Lynch'], cast: ['Kyle MacLachlan'] },
    { id: 11, title: 'Dune', releaseDate: '2021-09-15', directors: ['Denis Villeneuve'], cast: ['Timothée Chalamet', 'Zendaya'] },
  ];
  const lynch = rankPosterCandidates(reading({ title: 'Dune', people: ['Kyle MacLachlan'] }), dunes, NOW);
  assert.equal(lynch.ranked[0].candidate.id, 10);
  assert.equal(lynch.confident, true);
  const alone = rankPosterCandidates(reading({ title: 'Dune' }), dunes, NOW);
  assert.equal(alone.confident, false);
});

test('une année imprimée départage aussi', () => {
  const dunes = [
    { id: 10, title: 'Dune', releaseDate: '1984-12-14' },
    { id: 11, title: 'Dune', releaseDate: '2021-09-15' },
  ];
  const match = rankPosterCandidates(reading({ title: 'Dune', year: 2021 }), dunes, NOW);
  assert.equal(match.ranked[0].candidate.id, 11);
});

test('les films sans rapport sont écartés, les doublons fusionnés', () => {
  const match = rankPosterCandidates(
    reading({ title: 'Babylon' }),
    [
      { id: 20, title: 'Babylon', releaseDate: '2022-12-23' },
      { id: 20, title: 'Babylon', releaseDate: '2022-12-23' },
      { id: 21, title: 'Seven', releaseDate: '1995-09-22' },
    ],
    NOW
  );
  assert.deepEqual(match.ranked.map((r) => r.candidate.id), [20]);
  assert.equal(match.confident, true);
});

test('rien qui corresponde : aucun candidat, pas de fiche ouverte', () => {
  const match = rankPosterCandidates(reading({ title: 'Zzz' }), [{ id: 30, title: 'Seven' }], NOW);
  assert.deepEqual(match.ranked, []);
  assert.equal(match.confident, false);
});

test('titre reconnu sans être lu : retrouvé, mais un cran sous une lecture', () => {
  const read = rankPosterCandidates(reading({ title: 'Seven' }), [{ id: 40, title: 'Seven', releaseDate: '1995-09-22' }], NOW);
  const guessed = rankPosterCandidates(reading({ recognized: 'Seven' }), [{ id: 40, title: 'Seven', releaseDate: '1995-09-22' }], NOW);
  assert.equal(guessed.ranked[0].candidate.id, 40);
  assert.ok(guessed.ranked[0].score < read.ranked[0].score);
  assert.equal(guessed.confident, false);
});
