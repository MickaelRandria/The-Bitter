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

const { findShowing, resolveCinema, isGenericCinemaName } = load('../supabase/functions/cinema-directory/ticketMatch.ts');
const { MK2_CINEMAS, isMk2Name, mk2BookingUrl, mk2ShowingsOn, parseMk2Sessions } = load('../supabase/functions/cinema-directory/mk2.ts');

/** Un extrait réel de `cinema-complex/mk2-nation/sessions` : Camembert, le 4 décembre 2026. */
const fixture = JSON.parse(readFileSync(new URL('./fixtures/mk2-nation-sessions.json', import.meta.url), 'utf8'));

test('la grille mk2 se lit à l’heure de Paris, avec la version et la salle', () => {
  const showings = parseMk2Sessions(fixture);
  assert.equal(showings.length, 7);
  const last = showings.at(-1);
  assert.equal(last.title, 'Camembert');
  assert.equal(last.date, '04/12/2026');
  assert.equal(last.time, '22:00');
  assert.equal(last.endTime, '23:32');
  assert.equal(last.version, 'VF');
  assert.match(last.room, /^Salle \d+$/);
  assert.equal(last.bookingUrl, mk2BookingUrl('0007', last.sessionId));
  assert.match(last.bookingUrl, /^https:\/\/www\.mk2\.com\/panier\/seance\/tarifs\?cinemaId=0007&sessionId=\d+$/);
});

test('une réponse illisible ne donne aucune séance', () => {
  assert.deepEqual(parseMk2Sessions(null), []);
  assert.deepEqual(parseMk2Sessions({ films: [], sessions: [{ filmId: 'x', showTime: 'demain' }] }), []);
});

test('le billet du pass Wallet est retrouvé : MK2 NATION, Camembert, 04/12/2026 22:00, VF', () => {
  assert.equal(isMk2Name('MK2 NATION'), true);
  assert.equal(isMk2Name('UGC Ciné Cité Les Halles'), false);
  const cinema = resolveCinema('MK2 NATION', MK2_CINEMAS);
  assert.equal(cinema?.id, 'mk2-0007');
  const day = mk2ShowingsOn(parseMk2Sessions(fixture), '0007', '04/12/2026');
  const result = findShowing({ title: 'Camembert', cinema: 'MK2 NATION', date: '2026-12-04', time: '22:00', version: 'VF' }, day);
  assert.equal(result.status, 'matched');
  assert.equal(result.showing.time, '22:00');
});

test('une heure mal lue propose les horaires du jour, le plus proche d’abord', () => {
  const day = mk2ShowingsOn(parseMk2Sessions(fixture), '0007', '04/12/2026');
  const result = findShowing({ title: 'Camembert', cinema: 'MK2 NATION', date: '2026-12-04', time: '21:50', version: 'VF' }, day);
  assert.equal(result.status, 'time-mismatch');
  assert.equal(result.alternatives[0].time, '22:00');
});

test('les salles mk2 ne se confondent pas entre elles', () => {
  assert.equal(resolveCinema('MK2 BIBLIOTHEQUE', MK2_CINEMAS)?.id, 'mk2-0004');
  assert.equal(resolveCinema('mk2 Quai de Loire', MK2_CINEMAS)?.id, 'mk2-0012');
  assert.equal(resolveCinema('MK2 ODEON ST MICHEL', MK2_CINEMAS)?.id, 'mk2-0009');
  assert.equal(resolveCinema('MK2 Gambeta', MK2_CINEMAS)?.id, 'mk2-0006');
  assert.equal(isGenericCinemaName('MK2'), true);
});
