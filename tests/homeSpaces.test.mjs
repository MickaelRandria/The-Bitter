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

const { HOME_SPACES_OPEN_KEY, readSpacesOpen, sortSpaces, summarizeSpaces, writeSpacesOpen } = load('../utils/homeSpaces.ts');

const pending = { cine: 2, famille: 0, boulot: 0, potes: 1 };
const spaces = ['famille', 'cine', 'boulot', 'potes'];
const pendingOf = (s) => pending[s];

test('le résumé compte les espaces et ceux qui t’attendent', () => {
  assert.deepEqual(summarizeSpaces(spaces, pendingOf), { total: 4, waiting: 2 });
  assert.deepEqual(summarizeSpaces([], pendingOf), { total: 0, waiting: 0 });
});

test('les espaces qui t’attendent passent devant, l’ordre est gardé sinon', () => {
  assert.deepEqual(sortSpaces(spaces, pendingOf), ['cine', 'potes', 'famille', 'boulot']);
});

test('plié par défaut, puis le dernier choix est gardé', () => {
  const data = new Map();
  const store = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) };
  assert.equal(readSpacesOpen(store), false);
  writeSpacesOpen(store, true);
  assert.equal(data.get(HOME_SPACES_OPEN_KEY), '1');
  assert.equal(readSpacesOpen(store), true);
  writeSpacesOpen(store, false);
  assert.equal(readSpacesOpen(store), false);
});

test('sans stockage, ça reste plié sans planter', () => {
  const broken = { getItem: () => { throw new Error('x'); }, setItem: () => { throw new Error('x'); } };
  assert.equal(readSpacesOpen(broken), false);
  assert.equal(readSpacesOpen(undefined), false);
  writeSpacesOpen(broken, true);
});
