import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

/** Transpile et exécute le module livré, comme `tests/cinemaSubscription.test.mjs`. */
function load(relative) {
  const url = new URL(relative, import.meta.url);
  const compiled = ts.transpileModule(readFileSync(url, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  new Function('exports', 'require', compiled)(exports, () => ({}));
  return exports;
}

const {
  detectLetterboxdFile,
  mergeLetterboxdFiles,
  convertLetterboxdRating,
  dedupeByTmdbId,
  importActionFor,
  applyImportToCollection,
} = load('../utils/letterboxdImport.ts');

// Colonnes réelles d'un export Letterboxd.
const watchedRow = (Name, Year, Date = '2024-01-02') => ({ Date, Name, Year, 'Letterboxd URI': `https://boxd.it/f-${Name}` });
const ratingRow = (Name, Year, Rating, Date = '2024-01-02') => ({ ...watchedRow(Name, Year, Date), Rating });
const reviewRow = (Name, Year, Rating, Review, WatchedDate = '2024-01-01') => ({
  Date: '2024-01-03', Name, Year, 'Letterboxd URI': `https://boxd.it/r-${Name}`, Rating, Rewatch: '', Review, Tags: '', 'Watched Date': WatchedDate,
});

const typed = (name, rows) => ({ type: detectLetterboxdFile(name, rows), rows });

test('watchlist.csv est reconnu par son nom, pas comme des films vus', () => {
  const rows = [watchedRow('Dune', '2021')];
  assert.equal(detectLetterboxdFile('watchlist.csv', rows), 'watchlist');
  assert.equal(detectLetterboxdFile('watchlist (1).csv', rows), 'watchlist');
  assert.equal(detectLetterboxdFile('watched.csv', rows), 'watched');
  assert.equal(detectLetterboxdFile('ratings.csv', [ratingRow('Dune', '2021', '4')]), 'ratings');
});

test('un fichier renommé sans note ni avis n’est pas deviné', () => {
  assert.equal(detectLetterboxdFile('export.csv', [watchedRow('Dune', '2021')]), 'unknown');
  assert.equal(detectLetterboxdFile('export.csv', [ratingRow('Dune', '2021', '4')]), 'ratings');
});

test('ratings.csv seul : un film vu par ligne, note convertie sur 10', () => {
  const merged = mergeLetterboxdFiles([typed('ratings.csv', [ratingRow('Dune', '2021', '4.5'), ratingRow('Heat', '1995', '3')])]);
  assert.equal(merged.length, 2);
  assert.ok(merged.every((r) => r.status === 'watched'));
  assert.equal(convertLetterboxdRating(merged[0].rating), 9);
  assert.equal(convertLetterboxdRating(''), null);
});

test('watchlist.csv : aucun film en « vu », ni note ni date', () => {
  const merged = mergeLetterboxdFiles([typed('watchlist.csv', [watchedRow('Dune', '2021')])]);
  assert.deepEqual(merged.map((r) => [r.status, r.rating, r.watchedDate]), [['watchlist', '', '']]);
});

test('un film à la fois en watchlist et noté reste vu', () => {
  const merged = mergeLetterboxdFiles([
    typed('watchlist.csv', [watchedRow('Dune', '2021')]),
    typed('ratings.csv', [ratingRow('Dune', '2021', '4')]),
  ]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].status, 'watched');
});

test('ratings.csv + reviews.csv avec des adresses différentes : une seule ligne, note et avis', () => {
  const merged = mergeLetterboxdFiles([
    typed('ratings.csv', [ratingRow('Dune', '2021', '4')]),
    typed('reviews.csv', [reviewRow('Dune', '2021', '3.5', 'Le son !', '2021-09-20')]),
  ]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].rating, '4', 'la note actuelle (ratings.csv) prime sur celle du journal');
  assert.equal(merged[0].review, 'Le son !');
  assert.equal(merged[0].watchedDate, '2021-09-20');
});

test('deux titres qui mènent au même film TMDB : une seule ligne envoyée', () => {
  const rows = mergeLetterboxdFiles([
    typed('ratings.csv', [ratingRow('Le Samouraï', '1967', '5')]),
    typed('reviews.csv', [reviewRow('Le Samourai', '1967', '', 'Delon.')]),
  ]);
  const out = dedupeByTmdbId(rows.map((row) => ({ tmdbId: 5511, row })));
  assert.equal(out.length, 1);
  assert.equal(out[0].row.rating, '5');
  assert.equal(out[0].row.review, 'Delon.');
});

test('règles d’écriture : un film déjà vu n’est jamais modifié', () => {
  assert.equal(importActionFor(undefined, 'watched'), 'insert');
  assert.equal(importActionFor(undefined, 'watchlist'), 'insert');
  assert.equal(importActionFor('watched', 'watched'), 'skip');
  assert.equal(importActionFor('watched', 'watchlist'), 'skip');
  assert.equal(importActionFor('watchlist', 'watched'), 'promote');
  assert.equal(importActionFor('watchlist', 'watchlist'), 'skip');
});

test('réimport d’un film noté 9, 6, 8, 5 : notes intactes dans la collection', () => {
  const mine = { tmdbId: 1, status: 'watched', ratings: { story: 9, visuals: 6, acting: 8, sound: 5 } };
  const imported = { tmdbId: 1, status: 'watched', ratings: { story: 4, visuals: 4, acting: 4, sound: 4 } };
  const { movies, changed } = applyImportToCollection([mine], [imported]);
  assert.equal(changed, 0);
  assert.deepEqual(movies, [mine]);
});

test('deux imports de suite : aucun doublon', () => {
  const imported = [{ tmdbId: 1, status: 'watched' }, { tmdbId: 2, status: 'watchlist' }];
  const first = applyImportToCollection([], imported);
  const second = applyImportToCollection(first.movies, imported);
  assert.equal(second.changed, 0);
  assert.equal(second.movies.length, 2);
});

test('un film à voir chez nous et vu sur Letterboxd passe en vu, sans doublon', () => {
  const { movies, changed } = applyImportToCollection(
    [{ tmdbId: 1, status: 'watchlist' }, { tmdbId: 3, status: 'watched' }],
    [{ tmdbId: 1, status: 'watched' }, { tmdbId: 3, status: 'watchlist' }],
  );
  assert.equal(changed, 1);
  assert.deepEqual(movies.map((m) => [m.tmdbId, m.status]).sort(), [[1, 'watched'], [3, 'watched']]);
});
