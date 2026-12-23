import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

function load(relative, deps = {}) {
  const compiled = ts.transpileModule(readFileSync(new URL(relative, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  new Function('exports', 'require', compiled)(exports, (id) => deps[id] ?? {});
  return exports;
}

const { matchPeople, autoPerson, buildFilmography } = load('../utils/peopleSearch.ts', {
  './filmPicker': load('../utils/filmPicker.ts'),
});

const person = (name, popularity, dept = 'Acting') => ({ id: name.length, name, popularity, known_for_department: dept, profile_path: null });
const credit = (id, extra = {}) => ({ id, title: `F${id}`, poster_path: '/a.jpg', genre_ids: [18], vote_count: 10, popularity: 1, ...extra });

test('matchPeople écarte les homonymes inconnus et les autres métiers', () => {
  assert.deepEqual(matchPeople([person('Joker', 0.11), person('Alien', 0.02)], 'joker'), []);
  assert.deepEqual(matchPeople([person('Jonathan Nolan', 2.6, 'Writing')], 'nolan'), []);
  assert.equal(matchPeople([person('Vince Gilligan', 2, 'Writing')], 'gilligan', 'tv').length, 1);
  assert.equal(matchPeople([person('Zoé Petit', 0.1)], 'zoe petit').length, 1);
  assert.equal(matchPeople([person('John Nolan', 1.5), person('Christopher Nolan', 9.7, 'Directing')], 'nolan')[0].name, 'Christopher Nolan');
});

test('autoPerson ouvre un nom entier ou un nom de famille plus connu que les titres', () => {
  const nolan = person('Christopher Nolan', 9.7, 'Directing');
  assert.equal(autoPerson([nolan], [{ popularity: 0.7 }], 'nolan'), nolan);
  assert.equal(autoPerson([nolan], [{ popularity: 0.7 }], 'Christopher Nolan'), nolan);
  assert.equal(autoPerson([nolan], [{ popularity: 0.7 }], 'christopher'), null);
  assert.equal(autoPerson([person('Carrie Coon', 7.4)], [{ popularity: 8.3 }], 'carrie'), null);
  assert.equal(autoPerson([person('John Wick', 1)], [{ popularity: 30 }], 'john wick'), null);
  assert.equal(autoPerson([nolan], [], 'christopher nol'), nolan);
  assert.equal(autoPerson([], [], 'xyz'), null);
});

test('buildFilmography sépare les rôles des réalisations et retire les passages en invité', () => {
  const { directed, acted } = buildFilmography(
    {
      cast: [
        credit(1, { character: 'Hugh Glass', vote_count: 5 }),
        credit(2, { character: 'Dom Cobb', vote_count: 50 }),
        credit(2, { character: 'Dom Cobb', vote_count: 50 }),
        credit(3, { character: 'Self - Actor (archive footage)' }),
        credit(4, { character: '', genre_ids: [99] }),
        credit(5, { character: 'Lui-même' }),
        credit(6, { character: 'Selfridge' }),
        credit(10, { character: 'Churchgoer (uncredited)' }),
        credit(7, { character: 'X', poster_path: null }),
      ],
      crew: [credit(8, { job: 'Director' }), credit(9, { job: 'Producer' })],
    },
    'movie'
  );
  assert.deepEqual(acted.map((c) => c.id), [2, 6, 1]);
  assert.deepEqual(directed.map((c) => c.id), [8]);
});

test('buildFilmography côté séries compte les créateurs', () => {
  const { directed } = buildFilmography({ crew: [credit(1, { job: 'Creator' }), credit(1, { job: 'Director' }), credit(2, { job: 'Writer' })] }, 'tv');
  assert.deepEqual(directed.map((c) => c.id), [1]);
});
