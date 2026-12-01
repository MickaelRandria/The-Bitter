import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

// Les lectures distantes sont les seules doublures : calcul, tirages et stockage viennent de l'application.
const today = new Date(2026, 11, 24, 12);
const classic = { id: 771, title: 'Maman, j’ai raté l’avion !' };
const stubs = {
  '../constants': { GENRES: ['Drame','Comédie'], TMDB_BASE_URL: 'https://catalogue.invalid', TMDB_IMAGE_URL: '/posters/' },
  './tmdb': { getChristmasMovies: async () => [classic], getRecommendations: async () => [],
    getRecommendationsByGenres: async () => [], searchPerson: async () => null },
  './screenings': { listPastScreenings: async () => [] },
  './cinemaDirectory': { fetchCinemaProgramme: async () => ({ data: { films: [{ title: 'En salle', filmId: 'film',
    showtimes: [{ id: 'later', startsAt: today.getTime() + 3600000, bookingUrl: 'https://cinema.invalid' }, { id: 'past', startsAt: today.getTime() - 1 }] }] } }) },
  './supabase': {
    getSpaceMovies: async () => ({ data: [{ id: 'partage', title: 'Le favori', tmdb_id: 50 }] }),
    getSpaceRatings: async () => ({ data: [
      { movie_id: 'partage', profile_id: 'ami', rated_at: '2026-03-01', story: 8, visuals: 8, acting: 8, sound: 8 },
      { movie_id: 'partage', profile_id: 'moi', rated_at: '2026-03-01', story: 1, visuals: 1, acting: 1, sound: 1 },
    ] }),
  },
  './verdicts': { loadVerdictExtras: async () => ({ messages: [{ movie_id: 'partage', created_at: '2026-02-02' }] }) },
  './soundtrack': { getSoundtrack: async () => [{ tracks: [{ id: 23, preview: 'ephemeral', rank: 1, title: 'Theme' }] }] },
  './blindTest': { trackWeight: t => t.rank },
  '../services/imdb': {},
};
const modules = new Map();
function load(path, base = import.meta.url) {
  const url = new URL(path.endsWith('.ts') ? path : path + '.ts', base);
  if (modules.has(url.href)) return modules.get(url.href);
  const compiled = ts.transpileModule(readFileSync(url, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exported = {};
  modules.set(url.href, exported);
  new Function('exports', 'require', compiled)(exported, id => stubs[id] ?? load(id, url));
  return exported;
}
const { ADVENT_PROGRAM, personalCase, ratingOptions, setAdventViewing, asFilm } = load('../utils/advent');
const { adventAvailable, readAdventEntry, saveAdventEntry, adventEntries } = load('../utils/adventProgress');
const { resolveAdventCase } = load('../services/advent');
const scores = { story: 8, visuals: 7, acting: 9, sound: 6 };
const movies = Array.from({ length: 7 }, (_,i) => ({
  id: 'm'+i, title: 'Film '+i, tmdbId: i + 1, dateAdded: Date.UTC(2026,1,i+1,12), dateWatched: Date.UTC(2026,1,i+1,12),
  year: 2020, genre: 'Drame', actors: 'Une actrice', director: '', ratings: scores, review: '', status: 'watched', runtime: 120,
}));
movies[0].watches = [{ id: 'first', watch_number: 1, watched_at: '2026-02-01T12:00Z', ratings: scores, viewingContext: { locationType:'cinema', cinemaName:'Ma salle' } },
  { id: 'again', watch_number: 2, watched_at: '2026-06-01T12:00Z', ratings: scores }];
movies[0].current_rating = 8.3; movies[0].preferred_display_mode = 'latest';
movies.push({ ...movies[2], id:'later', tmdbId: 99, status: 'watchlist' });
const profile = { id:'moi', movies, favoriteCinema: { id:'c1', name:'Ma salle', city:'Paris' } };
const source = { profile, entries:[], userId:'moi', spaces:[{ id:'e1', name:'Entre amis' }] };

test('une nouvelle case par jour du 1 au 24, rattrapage jusqu’au 31 décembre', () => {
  for (const [month, day, expected] of [[10,30,0],[11,1,1],[11,7,7],[11,24,24],[11,31,24],[0,1,0]]) {
    assert.equal(adventAvailable(new Date(2026,month,day)), expected);
  }
});

test('les 24 fiches suivent le tableau validé et les données de l’app', async () => {
  const expected = 'first xmas month quiz genre cinema best blind criterion tonight actor quiz outing tonight worst blind rewatch tonight hours friends cinema discussion eve final'.split(' ');
  assert.deepEqual(ADVENT_PROGRAM, expected);
  const entries = [];
  for (let day=1;day<=24;day++) {
    const content = await resolveAdventCase(day, { ...source, entries }, today);
    assert.equal(content.kind, expected[day-1], 'jour '+day);
    if (day === 6) assert.deepEqual(content.slots.map(s => s.id), ['later']);
    if (day === 8 || day === 16) { assert.equal(content.trackId,23); assert.equal(content.options.length,4); assert.ok(!JSON.stringify(content).includes('ephemeral')); }
    if (day === 19) assert.equal(content.count,16);
    if (day === 20) { assert.equal(content.average,8); assert.equal(content.count,1); }
    if (day === 22) assert.equal(content.sharedId,'partage');
    entries.push({ content, opened:true });
  }
  assert.notEqual(entries[3].content.film.id, entries[11].content.film.id);
  assert.notEqual(entries[7].content.film.tmdbId, entries[15].content.film.tmdbId);
});

test('le quiz suit la note affichée du rewatch, avec quatre choix même aux bornes', () => {
  assert.equal(asFilm(movies[0]).rating,8.3);
  assert.equal(personalCase(7,profile,2026,[]).film.rating,8.3);
  for (const value of [0,0.2,8.3,9.9,10]) {
    const options = ratingOptions(value);
    assert.equal(new Set(options).size,4);
    assert.ok(options.includes(String(value)));
    assert.ok(options.every(v => Number(v)>=0 && Number(v)<=10));
  }
});

test('profil neuf : tous les jours restent ouvrables, sans inventer des séances ou des notes', async () => {
  const empty = { profile:{ id:'new', movies:[] }, entries:[], spaces:[] };
  for (let day=1;day<=24;day++) {
    const c = await resolveAdventCase(day,empty,today);
    assert.equal(c.day,day);
    if ([4,8,12,16].includes(day)) assert.equal(c.kind,'blind');
    if ([6,13,21].includes(day)) { assert.equal(c.kind,'cinema'); assert.equal(c.slots,undefined); }
    if (day===24) assert.equal(c.film,undefined);
    assert.equal(c.film?.rating,undefined);
  }
});

test('la date et le film restent figés, progression et réponses sont isolées par profil et saison', () => {
  const map=new Map();
  globalThis.window={ localStorage:{ getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v) }, dispatchEvent(){} };
  const original=personalCase(7,profile,2026,[]);
  saveAdventEntry('a',2026,original);
  saveAdventEntry('a',2026,{...original,film:{id:'other',title:'Autre'}},{opened:true,answer:'8.3'});
  assert.equal(readAdventEntry('a',2026,7).content.film.id,original.film.id);
  assert.equal(readAdventEntry('a',2026,7).answer,'8.3');
  assert.equal(readAdventEntry('b',2026,7),undefined);
  assert.equal(readAdventEntry('a',2027,7),undefined);
  window.localStorage.setItem=()=>{throw Error('quota');};
  saveAdventEntry('a',2026,original,{choice:'keep'});
  assert.equal(adventEntries('a',2026)[0].choice,'keep');
});

test('le lieu enrichit seulement la séance choisie et le préféré du mois compte pour le 24', () => {
  const m=movies[0];
  const changed=setAdventViewing(m,{watchId:'again'},{locationType:'home',platformId:'arte'});
  assert.equal(changed.watches[0],m.watches[0]);
  assert.equal(changed.watches[1].viewingContext.platformId,'arte');
  assert.equal(m.watches[1].viewingContext,undefined);
  const favorite=personalCase(24,profile,2026,[{ content:{day:3,kind:'month'},choice:'m4' }]);
  assert.equal(favorite.film.id,'m4');
});
