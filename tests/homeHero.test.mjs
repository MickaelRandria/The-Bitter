import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

function load(relative, deps = {}) {
  const url = new URL(relative, import.meta.url);
  const compiled = ts.transpileModule(readFileSync(url, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  new Function('exports', 'require', compiled)(exports, (id) => deps[id] ?? {});
  return exports;
}

const { heroPages, inYearCampaign, keepMarks, titleShare, daysUntil, splitScreenings, countdown } = load('../utils/homeHero.ts', { './yearLists': { MIN_LIST_FILMS: 3 } });
const state = (patch = {}) => ({ campaign: true, recap: false, films: 0, memo: {}, rate: false, tonight: false, vote: false, next: false, watch: true, ...patch });

test('l’année passe devant une séance du soir', () => {
  assert.deepEqual(heroPages(state({ recap: true, films: 65, tonight: true, next: true })), ['recap', 'tiers', 'tonight', 'next']);
});

test('tier list finie : les affiches, puis plus rien de l’année après « C’est fait »', () => {
  assert.deepEqual(heroPages(state({ films: 65, memo: { ranked: true } })), ['posters', 'watch']);
  assert.deepEqual(heroPages(state({ films: 65, memo: { ranked: true, shared: true } })), ['watch']);
});

test('moins de trois films : on demande ce qui a été vu', () => {
  assert.deepEqual(heroPages(state({ films: 2 })), ['pick', 'watch']);
  assert.deepEqual(heroPages(state({ films: 3 })), ['tiers', 'watch']);
});

test('« Plus tard » laisse la place trois jours, sans faire disparaître la page', () => {
  const now = Date.UTC(2027, 0, 10);
  assert.deepEqual(heroPages(state({ films: 65, next: true, memo: { laterAt: now - 3600e3 } }), now), ['next', 'tiers']);
  assert.deepEqual(heroPages(state({ films: 65, next: true, memo: { laterAt: now - 4 * 86400e3 } }), now), ['tiers', 'next']);
});

test('dates françaises pas encore connues : ni tier list ni choix des films', () => {
  assert.deepEqual(heroPages(state({ films: null, recap: true })), ['recap', 'watch']);
});

test('février : les moments seuls, et un film à voir quand rien n’est prévu', () => {
  assert.deepEqual(heroPages(state({ campaign: false, recap: true, films: 65, rate: true, vote: true })), ['rate', 'vote']);
  assert.deepEqual(heroPages(state({ campaign: false })), ['watch']);
  assert.equal(inYearCampaign(2026, new Date(2027, 0, 31, 23, 59).getTime()), true);
  assert.equal(inYearCampaign(2026, new Date(2027, 1, 1).getTime()), false);
});

test('les titres tiennent : le mot le plus long sur une ligne', () => {
  for (const title of ['Her', 'Avengers : Doomsday', 'Everything Everywhere All at Once', 'Extraordinairement']) {
    const share = titleShare(title);
    const longest = Math.max(...title.split(' ').map((w) => w.length));
    assert.ok(share * longest * 0.46 <= 1.001 || share === 0.1, title);
  }
  assert.ok(titleShare('Her') > titleShare('American Gangster'));
});

test('un deux-points ne commence jamais une ligne', () => {
  assert.equal(keepMarks('Werwulf : la bête maudite'), 'Werwulf\u00a0: la bête maudite');
  assert.equal(keepMarks('Her'), 'Her');
});

test('séances : ce soir, puis la suivante', () => {
  const now = new Date(2027, 0, 10, 18, 0).getTime();
  const at = (d, h) => ({ startsAt: new Date(2027, 0, d, h, 0).getTime() });
  const [past, soir, tard, demain] = [at(10, 14), at(10, 20), at(10, 22), at(11, 1)];
  const r = splitScreenings([demain, tard, past, soir], now);
  assert.equal(r.tonight, soir);
  assert.equal(r.next, demain);
  assert.equal(daysUntil(demain.startsAt, now), 1);
  assert.deepEqual(splitScreenings([past], now), { tonight: undefined, next: undefined });
});

test('compte à rebours lisible', () => {
  assert.equal(countdown(108 * 60e3, 0), '1 h 48');
  assert.equal(countdown(120 * 60e3, 0), '2 h');
  assert.equal(countdown(65 * 60e3, 0), '1 h 05');
  assert.equal(countdown(35 * 60e3, 0), '35 min');
  assert.equal(countdown(-1, 0), null);
  assert.equal(countdown(7 * 3600e3, 0), null);
});
