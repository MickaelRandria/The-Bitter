import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

/**
 * Zest : ce que la fonction Edge garde de la réponse du modèle, puis ce que
 * l'application en tire (jour de la séance, notes à vérifier, film).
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

const { parseCommand, biasWords } = load('../supabase/functions/zest/parseCommand.ts');
const filmPicker = load('../utils/filmPicker.ts', { '../types': {} });
const posterMatch = load('../utils/posterMatch.ts', { './filmPicker': filmPicker });
const zest = load('../utils/zestCommand.ts', { './filmPicker': filmPicker, './posterMatch': posterMatch });

// ── Ce que le serveur garde ────────────────────────────────────────────────

test('parseCommand : une note complète, réalisation signalée, 14 gardé tel quel', () => {
  const command = parseCommand(JSON.stringify({
    intent: 'rate',
    title: 'Dune deuxième partie',
    notes: [
      { criterion: 'scenario', value: 5, quote: '5 pour le scénario' },
      { criterion: 'scenario', value: 9, quote: '9 pour la réalisation', viaDirection: true },
      { criterion: 'image', value: '14', quote: "14 pour l'image" },
      { criterion: 'realisation', value: 8 },
      { criterion: 'sound', value: 'beaucoup' },
    ],
  }));
  assert.equal(command.intent, 'rate');
  assert.equal(command.notes.length, 3);
  assert.equal(command.notes[1].viaDirection, true);
  assert.equal(command.notes[2].value, 14);
});

test('parseCommand : sans titre, noter ou planifier ne veut rien dire', () => {
  assert.equal(parseCommand('{"intent":"rate","title":""}').intent, 'unknown');
  assert.equal(parseCommand('{"intent":"seance","title":"  "}').intent, 'unknown');
  assert.equal(parseCommand('{"intent":"scan"}').intent, 'scan');
  assert.equal(parseCommand('pas du JSON').intent, 'unknown');
});

test('parseCommand : séance, heure normalisée, date absurde jetée', () => {
  const command = parseCommand('{"intent":"seance","title":"Hunger Games","day":"demain","time":"20h","date":"2026-13-40","cinema":"UGC Gambetta"}');
  assert.equal(command.time, '20:00');
  assert.equal(command.date, '');
  assert.equal(command.cinema, 'UGC Gambetta');
  assert.equal(parseCommand('{"intent":"seance","title":"X","time":"25:00"}').time, '');
});

test('parseCommand : « sur 20 » est gardé, « sur 10 » ne dit rien de plus', () => {
  const command = parseCommand('{"intent":"rate","title":"Babylon","notes":[{"criterion":"image","value":14,"outOf":20},{"criterion":"sound","value":8,"outOf":10}]}');
  assert.equal(command.notes[0].outOf, 20);
  assert.equal(command.notes[1].outOf, null);
});

test('biasWords : les mots en capitale, sans doublon', () => {
  assert.deepEqual(biasWords(['UGC Gambetta', 'Dune : Deuxième partie', 'Dune', 'le bon']), ['UGC', 'Gambetta', 'Dune', 'Deuxième']);
});

// ── Le jour de la séance ───────────────────────────────────────────────────

// Mardi 8 décembre 2026, 15 h, heure locale.
const NOW = new Date(2026, 11, 8, 15, 0);
const iso = (d) => d && `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

test('resolveDay : demain, après-demain, ce soir, jours de la semaine', () => {
  assert.equal(iso(zest.resolveDay('demain', NOW)), '2026-12-09');
  assert.equal(iso(zest.resolveDay('après-demain', NOW)), '2026-12-10');
  assert.equal(iso(zest.resolveDay('ce soir', NOW)), '2026-12-08');
  assert.equal(iso(zest.resolveDay("aujourd'hui", NOW)), '2026-12-08');
  assert.equal(iso(zest.resolveDay('samedi', NOW)), '2026-12-12');
  assert.equal(iso(zest.resolveDay('mardi', NOW)), '2026-12-08');
  assert.equal(iso(zest.resolveDay('mardi prochain', NOW)), '2026-12-15');
});

test('resolveDay : dates dites, passées → l’an ou le mois suivant', () => {
  assert.equal(iso(zest.resolveDay('le 12 décembre', NOW)), '2026-12-12');
  assert.equal(iso(zest.resolveDay('le 1er janvier', NOW)), '2027-01-01');
  assert.equal(iso(zest.resolveDay('le 3', NOW)), '2027-01-03');
  assert.equal(iso(zest.resolveDay('le 20', NOW)), '2026-12-20');
  assert.equal(zest.resolveDay('le 31 février', NOW), null);
  assert.equal(zest.resolveDay('un de ces jours', NOW), null);
});

test('resolveWhen : la phrase d’abord, la date du modèle en repli', () => {
  const when = zest.resolveWhen('demain', '20:00', '2026-12-25', NOW);
  assert.equal(when.day, '2026-12-09');
  assert.equal(when.startsAt, new Date(2026, 11, 9, 20, 0).getTime());
  assert.equal(zest.resolveWhen('dans trois jours', '', '2026-12-11', NOW).day, '2026-12-11');
  assert.equal(zest.resolveWhen('', '20:00', '', NOW).startsAt, null);
});

// ── Les notes à vérifier ───────────────────────────────────────────────────

const note = (criterion, value, extra = {}) => ({ criterion, value, outOf: null, quote: '', estimated: false, viaDirection: false, ...extra });

test('noteRows : la maquette « notes dites en chiffres »', () => {
  const rows = zest.noteRows([
    note('scenario', 5),
    note('scenario', 9, { viaDirection: true }),
    note('image', 14),
    note('sound', 6),
  ]);
  assert.deepEqual(rows.map((r) => r.state), ['conflict', 'scale', 'empty', 'set']);
  assert.equal(rows[0].mean, 7);
  assert.deepEqual(rows[0].options.map((o) => o.value), [5, 9]);
  assert.equal(rows[1].suggestion, 7);
  assert.equal(zest.pendingRows(rows), 2);
  assert.equal(zest.averageOf(rows), 6);
});

test('noteRows : estimé gardé seulement sans chiffre dit, deux fois la même note n’est pas un conflit', () => {
  const rows = zest.noteRows([
    note('image', 9, { estimated: true, quote: 'trop beau à voir' }),
    note('image', 7),
    note('sound', 8),
    note('sound', 8),
    note('scenario', 5, { estimated: true }),
  ]);
  assert.equal(rows[1].state, 'set');
  assert.equal(rows[1].value, 7);
  assert.equal(rows[1].estimated, false);
  assert.equal(rows[3].state, 'set');
  assert.equal(rows[0].estimated, true);
});

test('scaleSuggestion : sur 20, sur 100, échelle dite', () => {
  assert.equal(zest.scaleSuggestion(14, null), 7);
  assert.equal(zest.scaleSuggestion(75, null), 7.5);
  assert.equal(zest.scaleSuggestion(4, 5), 8);
  assert.equal(zest.toHalf(7.26), 7.5);
});

// ── Le film ────────────────────────────────────────────────────────────────

const NOW_MS = Date.UTC(2026, 11, 8, 12);
const DUNES = [
  { id: 693134, title: 'Dune : Deuxième partie', releaseDate: '2024-02-28', popularity: 80 },
  { id: 438631, title: 'Dune', releaseDate: '2021-09-15', popularity: 70 },
  { id: 841, title: 'Dune', releaseDate: '1984-12-14', popularity: 20 },
];

test('rankZestFilms : titre complet → sûr', () => {
  const match = zest.rankZestFilms({ title: 'Dune deuxième partie', year: null }, 'rate', false, DUNES, [], NOW_MS);
  assert.equal(match.ranked[0].candidate.id, 693134);
  assert.equal(match.confident, true);
});

test('rankZestFilms : « Dune » seul → on demande', () => {
  const match = zest.rankZestFilms({ title: 'Dune', year: null }, 'rate', false, DUNES, [], NOW_MS);
  assert.equal(match.confident, false);
  assert.ok(match.ranked.length >= 2);
});

test('rankZestFilms : « j’ai vu » préfère le film qui attendait dans la liste', () => {
  const collection = [{ tmdbId: 841, title: 'Dune', year: 1984, status: 'watchlist' }];
  const match = zest.rankZestFilms({ title: 'Dune', year: null }, 'rate', false, DUNES, collection, NOW_MS);
  assert.equal(match.ranked[0].candidate.id, 841);
});

test('rankZestFilms : « j’ai vu » un film de la liste au titre exact → sûr malgré les homonymes', () => {
  const babylons = [
    { id: 615457, title: 'Babylon', releaseDate: '2022-12-23', popularity: 40 },
    { id: 999, title: 'Babylon', releaseDate: '2023-01-18', popularity: 42 },
    { id: 31000, title: 'Babylon', releaseDate: '1980-11-01', popularity: 5 },
  ];
  const collection = [{ tmdbId: 615457, title: 'Babylon', year: 2022, status: 'watchlist' }];
  const listed = zest.rankZestFilms({ title: 'Babylon', year: null }, 'rate', false, babylons, collection, NOW_MS);
  assert.equal(listed.ranked[0].candidate.id, 615457);
  assert.equal(listed.confident, true);
  // Sans lien avec la collection, on demande toujours.
  assert.equal(zest.rankZestFilms({ title: 'Babylon', year: null }, 'rate', false, babylons, [], NOW_MS).confident, false);
});

test('rankZestFilms : un titre exact bien plus connu que ses homonymes → sûr', () => {
  const moods = [
    { id: 843, title: 'In the Mood for Love', releaseDate: '2000-09-29', popularity: 30 },
    { id: 5000, title: '@ in the mood for love', releaseDate: '2001-01-01', popularity: 1.2 },
    { id: 6000, title: 'In the Mood for Love', releaseDate: '2015-01-01', popularity: 0.8 },
  ];
  const match = zest.rankZestFilms({ title: 'In the Mood for Love', year: null }, 'watchlist', false, moods, [], NOW_MS);
  assert.equal(match.ranked[0].candidate.id, 843);
  assert.equal(match.confident, true);
  // Dune 2021 contre Dune 1984 : trop proches en notoriété, on demande.
  assert.equal(zest.rankZestFilms({ title: 'Dune', year: null }, 'rate', false, DUNES, [], NOW_MS).confident, false);
});

test('matchCinema : rapproché d’une salle connue, sinon tel quel', () => {
  assert.equal(zest.matchCinema('ugc gambetta', ['UGC Ciné Cité Bercy', 'UGC Gambetta']), 'UGC Gambetta');
  assert.equal(zest.matchCinema('le Champo', ['UGC Gambetta']), 'le Champo');
});
