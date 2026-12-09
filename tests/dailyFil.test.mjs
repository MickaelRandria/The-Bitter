import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

/** Le Fil du jour : le même pour tous, tiré de la date. */
function load(relative) {
  const url = new URL(relative, import.meta.url);
  const compiled = ts.transpileModule(readFileSync(url, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  new Function('exports', 'require', compiled)(exports, () => { throw new Error('dépendance'); });
  return exports;
}
const fil = load('../utils/dailyFil.ts');
const { DAILY_FILMS } = load('../config/dailyFilms.ts');

test('numéro du Fil et jour de Paris', () => {
  assert.equal(fil.filNumber('2026-10-13'), 1);
  assert.equal(fil.filNumber('2026-11-12'), 31);
  // 23h30 à Paris le 13, soit 21h30 UTC : encore le 13.
  assert.equal(fil.parisDay(Date.UTC(2026, 9, 13, 21, 30)), '2026-10-13');
  assert.equal(fil.parisDay(Date.UTC(2026, 9, 13, 22, 30)), '2026-10-14');
});

test('même jour, même Fil ; quatre propositions dont la bonne, sans doublon', () => {
  const a = fil.planFor(DAILY_FILMS, '2026-10-20');
  const b = fil.planFor(DAILY_FILMS, '2026-10-20');
  assert.equal(a.mystery.film.id, b.mystery.film.id);
  assert.equal(a.mystery.options.length, 4);
  assert.ok(a.mystery.options.some((o) => o.id === a.mystery.film.id));
  assert.equal(new Set(a.mystery.options.map((o) => o.id)).size, 4);
  const qIds = a.questions.flatMap((q) => [q.a.id, q.b.id]);
  assert.equal(new Set(qIds).size, 4);
  assert.ok(!qIds.includes(a.mystery.film.id));
});

test('le film mystère ne revient pas avant un tour complet de la réserve', () => {
  const seen = new Set();
  for (let i = 0; i < DAILY_FILMS.length; i++) {
    const day = new Date(Date.UTC(2026, 9, 13) + i * 864e5).toISOString().slice(0, 10);
    seen.add(fil.planFor(DAILY_FILMS, day).mystery.film.id);
  }
  assert.equal(seen.size, DAILY_FILMS.length);
});

test('série : comptée jusqu’à hier tant que le Fil du jour n’est pas fait', () => {
  const done = new Set(['2026-10-10', '2026-10-11', '2026-10-12']);
  assert.equal(fil.streakOf(done, '2026-10-13'), 3);
  done.add('2026-10-13');
  assert.equal(fil.streakOf(done, '2026-10-13'), 4);
  assert.equal(fil.streakOf(new Set(['2026-10-10']), '2026-10-13'), 0);
});

test('le pari : écart arrondi au dixième, réglette de 1 à 10', () => {
  assert.equal(fil.betGap(7, 7), 0);
  assert.equal(fil.betGap(6, 7.5), 1.5);
  assert.equal(fil.betGap(9, 6.3), 2.7);
  assert.equal(fil.rulerPos(1), 0);
  assert.equal(fil.rulerPos(10), 100);
  assert.equal(fil.rulerPos(0.5), 0);
  assert.equal(fil.rulerPos(5.5), 50);
});

test('film mystère : l’image s’élargit à chaque erreur, entière à la fin', () => {
  assert.equal(fil.mysteryZoom(0, false), 2.6);
  assert.equal(fil.mysteryZoom(1, false), 1.9);
  assert.equal(fil.mysteryZoom(2, false), 1.4);
  assert.equal(fil.mysteryZoom(3, false), 1.4);
  assert.equal(fil.mysteryZoom(0, true), 1);
  assert.ok(fil.mysteryZoom(0, false) > fil.mysteryZoom(1, false));
});

test('histogramme : dix colonnes rapportées à la plus haute', () => {
  const bars = fil.histogram([0, 0, 1, 2, 4, 2]);
  assert.equal(bars.length, 10);
  assert.equal(Math.max(...bars), 1);
  assert.equal(bars[3], 0.5);
  assert.equal(bars[9], 0);
  assert.deepEqual(fil.histogram([]), Array(10).fill(0));
});

test('« Je change » : la note visée, la forme du détail gardée', () => {
  const criteria = [
    { key: 'a', value: 8, weight: 2 },
    { key: 'b', value: 6, weight: 1 },
    { key: 'c', value: 4, weight: 1 },
  ];
  const down = fil.shiftCriteria(criteria, 5);
  assert.equal(down.weighted, 5);
  // L'ordre des critères ne bouge pas.
  assert.ok(down.criteria[0].value > down.criteria[1].value && down.criteria[1].value > down.criteria[2].value);
  assert.equal(down.criteria[0].key, 'a');
  // Vers le haut, la borne de 10 retient « a » et le reste est reporté.
  const up = fil.shiftCriteria(criteria, 9.5);
  assert.ok(up.criteria.every((c) => c.value <= 10 && c.value >= 0));
  assert.ok(Math.abs(up.weighted - 9.5) <= 0.1);
  // L'original n'est pas modifié.
  assert.equal(criteria[0].value, 8);
});

test('carte 1 : jeu solo en alternance, le pari d’un pote un jour sur trois', () => {
  assert.equal(fil.soloGameFor(10), 'higher');
  assert.equal(fil.soloGameFor(11), 'duel');
  assert.equal(fil.firstCardFor(9, true), 'bet');
  assert.equal(fil.firstCardFor(9, false), 'duel');
  assert.equal(fil.firstCardFor(10, true), 'higher');
  assert.equal(fil.firstCardFor(12, false), 'higher');
});

test('toute la réserve porte une note TMDB', () => {
  assert.ok(DAILY_FILMS.every((f) => typeof f.r === 'number' && f.r > 0 && f.r <= 10));
});

test('« Plus ou moins » : cinq paires distinctes, départageables, les mêmes pour tous', () => {
  for (let n = 1; n <= 120; n++) {
    const plan = fil.planFor(DAILY_FILMS, '2026-10-13');
    const exclude = plan.mystery.options.map((f) => f.id);
    const rounds = fil.higherRounds(DAILY_FILMS, n, exclude);
    assert.equal(rounds.length, fil.HIGHER_ROUNDS, `Fil ${n}`);
    const ids = rounds.flat().map((f) => f.id);
    assert.equal(new Set(ids).size, ids.length);
    assert.ok(ids.every((id) => !exclude.includes(id)));
    for (const [a, b] of rounds) {
      assert.ok(Math.abs(a.r - b.r) >= 0.1 - 1e-9, `${a.t} / ${b.t}`);
      const best = fil.higherBest([a, b]);
      assert.ok([a, b][best].r >= [a, b][1 - best].r);
    }
    assert.deepEqual(fil.higherRounds(DAILY_FILMS, n, exclude).flat().map((f) => f.id), ids);
  }
  // Pas toujours la même partie d'un jour à l'autre.
  const day1 = fil.higherRounds(DAILY_FILMS, 1).flat().map((f) => f.id).join();
  const day2 = fil.higherRounds(DAILY_FILMS, 2).flat().map((f) => f.id).join();
  assert.notEqual(day1, day2);
});

test('duel du jour : deux films différents, du même genre quand c’est possible', () => {
  let sameGenre = 0;
  for (let n = 1; n <= 120; n++) {
    const d = fil.duelFor(DAILY_FILMS, n, [DAILY_FILMS[0].id]);
    assert.notEqual(d.a.id, d.b.id);
    assert.notEqual(d.a.id, DAILY_FILMS[0].id);
    assert.notEqual(d.b.id, DAILY_FILMS[0].id);
    if (d.genre != null) {
      assert.equal(d.a.g[0], d.genre);
      assert.equal(d.b.g[0], d.genre);
      sameGenre += 1;
    }
    assert.deepEqual(fil.duelFor(DAILY_FILMS, n, [DAILY_FILMS[0].id]), d);
  }
  assert.ok(sameGenre >= 110, `${sameGenre} duels du même genre sur 120`);
});
