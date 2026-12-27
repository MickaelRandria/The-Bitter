import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

/** Transpile et exécute le module livré avec ses imports relatifs, comme `seriesCompanion.test.mjs`. */
function load(relative, base = import.meta.url, cache = new Map()) {
  const url = new URL(relative.endsWith('.ts') ? relative : `${relative}.ts`, base);
  if (cache.has(url.href)) return cache.get(url.href);
  const compiled = ts.transpileModule(readFileSync(url, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  cache.set(url.href, exports);
  new Function('exports', 'require', compiled)(exports, (spec) => (spec.startsWith('.') ? load(spec, url, cache) : {}));
  return exports;
}

const { seriesAsk, isAiring, asksEpisodeRating, placeProgress, startingPlace } = load('../utils/seriesRhythm.ts');
const { nextEpisode } = load('../utils/upNext.ts');
const { updateEpisode } = load('../utils/tvProgress.ts');

const eps = (...dates) => dates.map((airDate, i) => ({ episodeNumber: i + 1, airDate }));
// Harry Potter, relevé sur TMDB : deux épisodes le 25 décembre, puis un chaque dimanche.
const weekly = eps('2026-12-25', '2026-12-25', '2027-01-03', '2027-01-10', '2027-01-17');
const seen = (seasonNumber, episodeNumber, extra = {}) => ({
  [`${seasonNumber}:${episodeNumber}`]: { seasonNumber, episodeNumber, watched: true, updatedAt: episodeNumber, ...extra },
});
const seasons = [
  { seasonNumber: 0, episodeCount: 3 },
  { seasonNumber: 1, episodeCount: 6 },
  { seasonNumber: 2, episodeCount: 22 },
  { seasonNumber: 3, episodeCount: 23 },
];
const at = (episode, season = 1) => ({ season, episode });

test('une série hebdomadaire suivie à jour demande l’épisode', () => {
  assert.equal(seriesAsk(weekly, at(3), undefined, '2027-01-04'), 'episode');
  assert.equal(seriesAsk(weekly, at(1), undefined, '2026-12-27'), 'episode');
});

test('en retard sur la diffusion, on demande d’abord la place', () => {
  assert.equal(seriesAsk(weekly, at(1), undefined, '2027-01-11'), 'place');
});

test('le final d’une saison hebdomadaire se note encore à l’épisode, puis plus', () => {
  assert.equal(seriesAsk(weekly, at(5), undefined, '2027-01-18'), 'episode');
  assert.equal(seriesAsk(weekly, at(5), undefined, '2027-03-01'), 'place');
});

test('une saison sortie d’un bloc ne demande que la place, même neuve', () => {
  const block = eps('2027-01-03', '2027-01-03', '2027-01-03');
  assert.equal(isAiring(block, '2027-01-03'), false);
  assert.equal(seriesAsk(block, at(3), undefined, '2027-01-03'), 'place');
});

test('qui note de soi-même ses épisodes se le voit proposer', () => {
  const old = eps('2005-01-01', '2005-01-08', '2005-01-15', '2005-01-22');
  const rated = { state: 'watching', updatedAt: 1, episodes: { ...seen(1, 1, { rating: 8 }), ...seen(1, 2, { rating: 7 }) } };
  assert.equal(seriesAsk(old, at(3), rated, '2027-01-04'), 'episode');
  rated.episodes = { ...rated.episodes, ...seen(1, 3) };
  assert.equal(seriesAsk(old, at(4), rated, '2027-01-04'), 'place');
});

test('deux notes passées suspendent la question, une note posée la rouvre', () => {
  const progress = { state: 'watching', updatedAt: 1, noteSkips: 2, episodes: seen(1, 1) };
  assert.equal(asksEpisodeRating({ ...progress, noteSkips: 1 }), true);
  assert.equal(asksEpisodeRating(progress), false);
  const entry = { ...progress.episodes['1:1'], updatedAt: 9 };
  assert.equal(asksEpisodeRating(updateEpisode(progress, entry)), false);
  assert.equal(asksEpisodeRating(updateEpisode(progress, { ...entry, rating: 8 })), true);
});

test('avancer coche les épisodes d’avant, sans inventer de date', () => {
  const p = placeProgress({ state: 'watching', updatedAt: 1, episodes: seen(2, 7, { rating: 8, watchedAt: '2026-10-27' }) }, at(13, 2), seasons, { ended: true, now: 5 });
  assert.deepEqual(p.seasonsWatched, [1]);
  assert.equal(Object.values(p.episodes).filter((e) => e.watched).length, 13);
  assert.equal(p.episodes['2:13'].watchedAt, undefined);
  assert.deepEqual([p.episodes['2:7'].rating, p.episodes['2:7'].watchedAt], [8, '2026-10-27']);
  assert.deepEqual(nextEpisode(p, seasons), at(14, 2));
});

test('reculer recule vraiment, et garde les notes', () => {
  const before = { state: 'watching', updatedAt: 1, seasonsWatched: [1, 2], episodes: seen(2, 9, { rating: 9 }), lastSeason: 3, lastEpisode: 4 };
  const p = placeProgress(before, at(4, 2), seasons, { ended: true, now: 5 });
  assert.deepEqual(nextEpisode(p, seasons), at(5, 2));
  assert.deepEqual([p.episodes['2:9'].watched, p.episodes['2:9'].rating], [false, 9]);
  assert.deepEqual(nextEpisode(placeProgress(before, null, seasons, { ended: true }), seasons), at(1));
});

test('finir une saison ouvre la suivante, finir la dernière termine la série', () => {
  const p = placeProgress(undefined, at(22, 2), seasons, { ended: true });
  assert.deepEqual(startingPlace(p, seasons), at(0, 3));
  assert.equal(p.state, 'watching');
  const all = placeProgress(p, at(23, 3), seasons, { ended: true });
  assert.equal(all.state, 'completed');
  assert.deepEqual(startingPlace(all, seasons), at(23, 3));
});
