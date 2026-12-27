import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

/** Stories d'une série en cours : quels épisodes, quelles bandes, aucun spoiler. */
const compiled = ts.transpileModule(readFileSync(new URL('../utils/seriesStory.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const m = {};
new Function('exports', 'require', compiled)(m, () => {
  throw new Error('Le module doit rester sans import');
});

const day = (d, h = 12) => new Date(2027, 0, d, h).getTime();
const seen = (episodeNumber, rating, updatedAt, seasonNumber = 1) => ({ seasonNumber, episodeNumber, watched: true, rating, updatedAt });
const weekly = ['2026-12-25', '2026-12-25', '2027-01-03', '2027-01-10', '2027-01-17', '2027-01-24', '2027-01-31', '2027-02-07'].map(
  (airDate, i) => ({ episodeNumber: i + 1, airDate, still: `s${i + 1}`, name: `Titre ${i + 1}` })
);
const build = (entries, over = {}) =>
  m.buildSeriesStory({ title: 'Harry Potter', season: 1, entries, episodes: weekly, today: '2026-12-27', ...over });

test('deux épisodes notés le même soir : à égalité, les six autres avec leur date', () => {
  const d = build([seen(2, 7, day(1, 21)), seen(1, 8, day(1, 20))]);
  assert.deepEqual(d.seen.map((e) => [e.episode, e.rating, e.fresh]), [[1, 8, true], [2, 7, true]]);
  assert.deepEqual(d.upcoming.map((e) => e.episode), [3, 4, 5, 6, 7, 8]);
  const bands = m.layoutBands(d.seen, { dates: true, seasonRating: false });
  assert.equal(bands[0].textHeight, bands[1].textHeight);
  assert.ok(bands.every((b) => !b.dimmed));
});

test('seul le dernier noté ressort, légèrement', () => {
  const d = build([seen(1, 8, day(1)), seen(2, 7, day(1)), seen(3, 8, day(4))], { today: '2027-01-04' });
  assert.deepEqual(d.seen.map((e) => e.fresh), [false, false, true]);
  const b = m.layoutBands(d.seen, { dates: true, seasonRating: false });
  assert.ok(Math.abs(b[2].textHeight / b[0].textHeight - m.FRESH_WEIGHT) < 1e-9);
  assert.deepEqual(b.map((x) => x.dimmed), [true, true, false]);
});

test('noter après coup un ancien épisode le met en valeur, lui', () => {
  const d = build([seen(1, 9, day(9)), seen(2, 7, day(1)), seen(3, 8, day(4))]);
  assert.deepEqual(d.seen.map((e) => e.fresh), [true, false, false]);
});

test('aucun titre ni image d’un épisode pas encore vu', () => {
  const d = build([seen(1, 8, day(1))], { today: '2027-01-04' });
  assert.ok(!/s[2-8]|Titre/.test(JSON.stringify(d.upcoming)));
  assert.equal(d.upcoming[0].out, true, 'l’épisode 2 est sorti : « à voir »');
  assert.equal(d.upcoming[2].out, false);
});

test('une saison déjà toute sortie n’annonce aucune date', () => {
  const d = build([seen(1, 8, day(1))], { today: '2027-06-01' });
  assert.deepEqual(d.upcoming, []);
  assert.equal(d.total, 8);
  assert.equal(d.seenCount, 1);
});

test('la note de saison n’apparaît qu’une fois tout vu', () => {
  const all = weekly.map((e, i) => seen(e.episodeNumber, 8, day(i + 1)));
  assert.equal(build(all, { seasonRating: 8 }).seasonRating, 8);
  assert.equal(build(all.slice(0, 7), { seasonRating: 8 }).seasonRating, undefined);
});

test('vu sans note : présent, jamais mis en valeur, absent de « L’épisode »', () => {
  const d = build([seen(1, undefined, day(5)), seen(2, 7, day(1))]);
  assert.deepEqual(d.seen.map((e) => e.fresh), [false, true]);
  assert.deepEqual(m.ratedEpisodes(d).map((e) => e.episode), [2]);
  assert.equal(build([{ ...seen(1, 8, day(1)), watched: false }]), null);
});

test('longue saison : les huit derniers vus, six dates au plus', () => {
  const long = Array.from({ length: 24 }, (_, i) => ({ episodeNumber: i + 1, airDate: i < 12 ? '2026-12-01' : '2027-03-01' }));
  const d = build(Array.from({ length: 12 }, (_, i) => seen(i + 1, 7, day(1))), { episodes: long });
  assert.deepEqual(d.seen.map((e) => e.episode), [5, 6, 7, 8, 9, 10, 11, 12]);
  assert.equal(d.upcoming.length, 6);
  assert.equal(d.seenCount, 12);
});

test('les bandes couvrent tout l’écran, sans trou', () => {
  for (let n = 1; n <= 8; n++)
    for (const titleLines of [1, 2]) {
      const b = m.layoutBands(Array.from({ length: n }, (_, i) => ({ fresh: i === n - 1 })), { dates: n < 8, seasonRating: n === 8, titleLines });
      assert.equal(b[0].top, 0);
      b.slice(1).forEach((x, i) => assert.ok(Math.abs(x.top - (b[i].top + b[i].height)) < 1e-6));
      assert.ok(Math.abs(b[n - 1].top + b[n - 1].height - 1920) < 1e-6);
      assert.equal(m.bandAt(b, 1919), n - 1);
    }
});

test('une image couvre toujours sa bande, même poussée au bout du doigt', () => {
  for (const image of [{ width: 1280, height: 720 }, { width: 780, height: 1170 }])
    for (const shift of [{ x: 0, y: 0 }, { x: 9999, y: 9999 }, { x: -9999, y: -9999 }]) {
      const r = m.placeStill(image, { width: 1080, height: 260 }, { x: 760, y: 120 }, shift, 1.18);
      assert.ok(r.x <= 0 && r.y <= 0 && r.x + r.width >= 1080 - 1e-6 && r.y + r.height >= 260 - 1e-6);
    }
});

test('la saison racontée est celle du dernier épisode noté', () => {
  assert.equal(m.storySeason([seen(1, 8, day(1), 1), seen(1, 7, day(3), 2), seen(2, undefined, day(9), 1)]), 2);
  assert.equal(m.storySeason([seen(4, undefined, day(1), 3)]), 3);
  assert.equal(m.storySeason([]), null);
});

test('saison finie et notée d’un coup : sa note, pas une colonne de « Vu »', () => {
  const some = [seen(1, undefined, day(1)), seen(2, undefined, day(1))];
  const d = build(some, { finished: true, seasonRating: 8 });
  assert.deepEqual([d.seen.length, d.seenCount, d.total, d.seasonRating], [0, 8, 8, 8]);
  assert.deepEqual(d.upcoming, []);
  assert.equal(build([], { finished: true, seasonRating: 8 }).seasonRating, 8);
  assert.equal(build([], { finished: true }), null);
  assert.equal(build(some, { finished: true }).seen.length, 2, 'sans aucune note, les épisodes vus restent');
  const mixed = build([...some, seen(3, 9, day(2))], { finished: true, seasonRating: 8 });
  assert.deepEqual(mixed.seen.map((e) => e.episode), [3]);
});
