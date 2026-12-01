import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

/** Fêtes : la neige et le sapin vivent du 1er décembre au 6 janvier, et le choix est gardé. */
const compiled = ts.transpileModule(readFileSync(new URL('../utils/holiday.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

const store = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
};
globalThis.window = { localStorage: store(), sessionStorage: store(), matchMedia: () => ({ matches: false }) };
const mod = {};
new Function('exports', 'require', compiled)(mod, () => ({}));

test('la saison va du 1er décembre au 6 janvier inclus', () => {
  assert.equal(mod.isHolidaySeason(new Date(2026, 10, 30)), false);
  assert.equal(mod.isHolidaySeason(new Date(2026, 11, 1)), true);
  assert.equal(mod.isHolidaySeason(new Date(2026, 11, 31, 23, 59)), true);
  assert.equal(mod.isHolidaySeason(new Date(2027, 0, 6, 22)), true);
  assert.equal(mod.isHolidaySeason(new Date(2027, 0, 7)), false);
});

test('la neige est allumée par défaut et le choix est gardé', () => {
  assert.equal(mod.readHolidayOn(), true);
  mod.writeHolidayOn(false);
  assert.equal(mod.readHolidayOn(), false);
  mod.writeHolidayOn(true);
  assert.equal(mod.readHolidayOn(), true);
});

test("l'intro n'est vue qu'une fois, et le sapin ne se dessine qu'une fois par session", () => {
  assert.equal(mod.readHolidayIntroSeen(), false);
  mod.writeHolidayIntroSeen();
  assert.equal(mod.readHolidayIntroSeen(), true);
  assert.equal(mod.takeHolidayDraw(), true);
  assert.equal(mod.takeHolidayDraw(), false);
});
