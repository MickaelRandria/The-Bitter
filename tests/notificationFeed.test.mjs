import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

function load(relative) {
  const url = new URL(relative, import.meta.url);
  const compiled = ts.transpileModule(readFileSync(url, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  new Function('exports', 'require', compiled)(exports, () => ({}));
  return exports;
}

const { sortFeed, clearable, groupOf, filterOfKind, filterOfLocal, prefCategoryOf, isTodoKind, isExpired, daysLeft } =
  load('../utils/notificationFeed.ts');

const entry = (key, ts, extra = {}) => ({ key, ts, filter: 'spaces', todo: false, read: false, item: key, ...extra });

test('notifications : la plus récente en haut, quelle que soit sa source', () => {
  // Le bilan de la semaine (appareil) arrivait toujours après les notifications du compte.
  const sorted = sortFeed([entry('compte-ancienne', 100), entry('compte-récente', 300), entry('bilan-semaine', 500)]);
  assert.deepEqual(sorted.map((e) => e.key), ['bilan-semaine', 'compte-récente', 'compte-ancienne']);
});

test('notifications : à date égale, l’ordre d’arrivée est gardé', () => {
  assert.deepEqual(sortFeed([entry('a', 1), entry('b', 1), entry('c', 2)]).map((e) => e.key), ['c', 'a', 'b']);
});

test('notifications : vider ne touche jamais une invitation sans réponse', () => {
  const list = [entry('invite', 1, { todo: true }), entry('lue', 2, { read: true }), entry('non-lue', 3)];
  assert.deepEqual(clearable(list, true).map((e) => e.key), ['lue']);
  assert.deepEqual(clearable(list, false).map((e) => e.key), ['lue', 'non-lue']);
});

test('notifications : rangées en aujourd’hui, cette semaine, plus tôt', () => {
  const now = new Date(2026, 11, 3, 18, 0).getTime();
  assert.equal(groupOf(new Date(2026, 11, 3, 8, 0).getTime(), now), 'today');
  assert.equal(groupOf(new Date(2026, 11, 1, 20, 0).getTime(), now), 'week');
  assert.equal(groupOf(new Date(2026, 10, 20).getTime(), now), 'earlier');
});

test('notifications : chaque type a son filtre', () => {
  assert.equal(filterOfKind('now_streaming'), 'films');
  assert.equal(filterOfKind('release_today'), 'films');
  assert.equal(filterOfKind('watch_invite'), 'spaces');
  assert.equal(filterOfKind('tv_episode'), 'series');
  assert.equal(filterOfKind('booking_check'), 'seances');
  assert.equal(filterOfKind('wrapped'), 'stats');
  assert.equal(filterOfLocal('screening'), 'seances');
  assert.equal(filterOfLocal('weekly'), 'stats');
});

test('notifications : les catégories des réglages suivent celles de la base', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261203120000_notifications_tri.sql', import.meta.url), 'utf8');
  for (const kind of ['watch_invite', 'verdict_given', 'release_today', 'now_streaming', 'booking_check', 'tv_season', 'wrapped']) {
    assert.ok(sql.includes(`'${kind}'`), kind);
  }
  assert.equal(prefCategoryOf('watch_invite'), 'invites');
  assert.equal(prefCategoryOf('verdict_given'), 'friends_ratings');
  assert.equal(prefCategoryOf('now_streaming'), 'streaming');
  assert.equal(prefCategoryOf('plan_agreed'), 'spaces');
});

test('notifications : « à faire » = une invitation ou un vote pas encore lu', () => {
  assert.equal(isTodoKind('watch_invite', false), true);
  assert.equal(isTodoKind('watch_invite', true), false);
  assert.equal(isTodoKind('now_streaming', false), false);
});

test('notifications : la date de fin', () => {
  const now = Date.UTC(2026, 11, 3, 12);
  assert.equal(isExpired('2026-12-03T11:00:00Z', now), true);
  assert.equal(isExpired('2026-12-04T11:00:00Z', now), false);
  assert.equal(isExpired(null, now), false);
  assert.equal(daysLeft('2026-12-06T12:00:00Z', now), 3);
  assert.equal(daysLeft(null, now), null);
});
