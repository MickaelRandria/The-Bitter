import type { UserProfile } from '../types';
import { GENRES, TMDB_BASE_URL, TMDB_API_KEY, TMDB_IMAGE_URL } from '../constants';
import { ADVENT_PROGRAM, MIN_FILMS, asFilm, isFilm, personalCase, type AdventCase, type AdventFilm } from '../utils/advent';
import type { AdventEntry } from '../utils/adventProgress';
import { cinemasOf } from '../utils/favoriteCinemas';
import { calendarDay, calendarHistory } from '../utils/calendarAgenda';
import { listPastScreenings } from './screenings';
import { getSoundtrack } from './soundtrack';
import { trackWeight } from './blindTest';
import { providerQuery } from '../utils/platforms';
import { ratingValue } from '../utils/verdict';
import { fetchCinemaProgramme } from './cinemaDirectory';
import { getChristmasMovies, getRecommendations, getRecommendationsByGenres, searchPerson } from './tmdb';
import { getSpaceMovies, getSpaceRatings, type SharedSpace } from './supabase';
import { loadVerdictExtras } from './verdicts';

interface CatalogueFilm { id: number; title: string; year?: number; poster?: string }
const classics: CatalogueFilm[] = [
  { id: 771, title: 'Maman, j’ai raté l’avion !', year: 1990 },
  { id: 508965, title: 'Klaus', year: 2019 },
  { id: 1581, title: 'The Holiday', year: 2006 },
  { id: 9479, title: 'L’Étrange Noël de monsieur Jack', year: 1993 },
  { id: 5255, title: 'Le Pôle Express', year: 2004 },
  { id: 10719, title: 'Elfe', year: 2003 },
];
const fromCatalogue = (f: CatalogueFilm): AdventFilm => ({ ...f, id: 'tmdb-' + f.id, tmdbId: f.id });
const fromTmdb = (f: { id: number; title: string; release_date?: string; poster_path?: string }): AdventFilm =>
  fromCatalogue({ id: f.id, title: f.title, year: Number(f.release_date?.slice(0, 4)) || undefined, poster: f.poster_path ? TMDB_IMAGE_URL + f.poster_path : undefined });

function rotate<T>(list: T[], offset: number): T[] {
  return list.length ? list.slice(offset % list.length).concat(list.slice(0, offset % list.length)) : [];
}

export async function christmasPicks(platforms: string[] | undefined, day: number): Promise<AdventFilm[]> {
  const options = await getChristmasMovies(providerQuery(platforms));
  return rotate(options, day - 1).slice(0, 3).map(fromCatalogue);
}

async function blind(day: number, profile: UserProfile, entries: AdventEntry[]): Promise<AdventCase> {
  const pool = new Map<number, AdventFilm>();
  for (const f of [...profile.movies.filter(m => isFilm(m) && m.status === 'watched').map(asFilm), ...classics.map(fromCatalogue)]) {
    if (f.tmdbId && !pool.has(f.tmdbId)) pool.set(f.tmdbId, f);
  }
  const used = new Set(entries.filter(e => e.content.kind === 'blind').map(e => e.content.film?.tmdbId));
  const films = [...pool.values()];
  const own = films.filter(f => !f.id.startsWith('tmdb-') && !used.has(f.tmdbId));
  const choices = own.length ? own : films.filter(f => !used.has(f.tmdbId));
  const shortlist = rotate(choices.length ? choices : films, day).slice(0, 3);
  const classic = rotate(classics.map(fromCatalogue).filter(f => !used.has(f.tmdbId)), day)[0];
  if (classic && !shortlist.some(f => f.tmdbId === classic.tmdbId)) shortlist.push(classic);
  // Un seul extrait suffit. Choisir une BO réellement jouable, et garder son identifiant :
  // les URL d'écoute expirent. Hors ligne, la même case peut retrouver l'extrait plus tard.
  const available = Promise.any(shortlist.map(async film => {
    const albums = await getSoundtrack(film.tmdbId!, film.title);
    const track = albums.flatMap(a => a.tracks).filter(v => v.preview)
      .sort((a, b) => trackWeight(b, film.title) - trackWeight(a, film.title))[0];
    if (!track) throw Error('no-preview');
    return { film, trackId: track.id };
  })).catch(() => null);
  let timeout: ReturnType<typeof setTimeout>;
  const playable = await Promise.race([available, new Promise<null>(r => { timeout = setTimeout(() => r(null), 4200); })])
    .finally(() => clearTimeout(timeout));
  const film = playable?.film ?? shortlist[0];
  const titles = [...new Set(rotate(films, day + 1).map(f => f.title).filter(t => t !== film.title))].slice(0, 3);
  return { day, kind: 'blind', film, trackId: playable?.trackId, correct: film.title, options: rotate([film.title, ...titles], day + Math.floor(day / 4)) };
}

async function cinema(day: number, profile: UserProfile, now: Date): Promise<AdventCase | null> {
  const date = now.toLocaleDateString('fr-FR');
  const programmes = await Promise.all(cinemasOf(profile).map(async c => ({ cinema: c, ...await fetchCinemaProgramme(c.id, date) })));
  const found = programmes.flatMap(p => (p.data?.films ?? []).flatMap(f => {
    const slots = f.showtimes.filter(s => s.startsAt > now.getTime() && new Date(s.startsAt).toLocaleDateString('fr-FR') === date);
    if (!slots.length) return [];
    const known = profile.movies.find(m => isFilm(m) && m.title.toLocaleLowerCase() === f.title.toLocaleLowerCase());
    const film: AdventFilm = known ? asFilm(known) : { id: 'ugc-' + f.filmId, title: f.title, poster: f.posterUrl };
    return [{ film, slots, cinema: p.cinema.name, preferred: known?.status === 'watchlist' }];
  }));
  const pick = found.sort((a, b) => Number(b.preferred) - Number(a.preferred))[0];
  return pick ? { day, kind: 'cinema', film: pick.film, cinema: pick.cinema, slots: pick.slots, count: pick.slots.length } : null;
}

async function socialCase(day: number, spaces: readonly SharedSpace[], userId: string, year: number): Promise<AdventCase | null> {
  const discussion = ADVENT_PROGRAM[day - 1] === 'discussion';
  const results = await Promise.all(spaces.map(async space => {
    const [movies, ratings, extras] = await Promise.all([
      getSpaceMovies(space.id), discussion ? null : getSpaceRatings(space.id), discussion ? loadVerdictExtras(space.id) : null,
    ]);
    const counts = new Map<string, number>();
    for (const message of extras?.messages ?? []) if (message.created_at.startsWith(String(year))) counts.set(message.movie_id, (counts.get(message.movie_id) ?? 0) + 1);
    const rows = new Map<string, { person: string; value: number }[]>();
    for (const r of ratings?.data ?? []) {
      if (r.profile_id !== userId && r.rated_at?.startsWith(String(year))) {
        rows.set(r.movie_id, [...(rows.get(r.movie_id) ?? []), { person: r.profile_id, value: ratingValue(r) }]);
      }
    }
    return movies.data.filter(m => m.media_type !== 'tv' && m.tmdb_id).map(m => ({
      film: fromCatalogue({ id: m.tmdb_id!, title: m.title, year: m.year, poster: m.poster_url }),
      name: space.name, spaceId: space.id, sharedId: m.id, count: counts.get(m.id) ?? 0, ratings: rows.get(m.id) ?? [],
    }));
  }));
  if (discussion) {
    const top = results.flat().sort((a, b) => b.count - a.count)[0];
    return top?.count ? { day, kind: 'discussion', film: top.film, spaceId: top.spaceId, sharedId: top.sharedId, name: top.name, count: top.count } : null;
  }
  const films = new Map<number, { film: AdventFilm; scores: Map<string, number> }>();
  for (const item of results.flat()) {
    if (!item.ratings.length) continue;
    const row = films.get(item.film.tmdbId!) ?? { film: item.film, scores: new Map<string, number>() };
    for (const r of item.ratings) row.scores.set(r.person, r.value);
    films.set(item.film.tmdbId!, row);
  }
  const top = [...films.values()].map(({ film, scores }) => ({ film, count: scores.size, average: [...scores.values()].reduce((a, b) => a + b, 0) / scores.size }))
    .sort((a, b) => b.average - a.average || b.count - a.count)[0];
  return top ? { day, kind: 'friends', ...top } : null;
}

async function nextRole(c: AdventCase, excluded: Set<number>, now: Date) {
  const id = c.personId ?? await searchPerson(c.name!);
  if (!id) return [];
  const res = await fetch(TMDB_BASE_URL + '/person/' + id + '/movie_credits?api_key=' + TMDB_API_KEY + '&language=fr-FR', { signal: AbortSignal.timeout(6000) });
  if (!res.ok) return [];
  const credits = (await res.json()).cast as { id: number; title: string; release_date?: string; poster_path?: string }[] | undefined;
  const next = credits?.filter(m => !excluded.has(m.id) && m.release_date && m.release_date >= now.toISOString().slice(0, 10))
    .sort((a, b) => a.release_date!.localeCompare(b.release_date!))[0];
  return next ? [fromTmdb(next)] : [];
}

export interface AdventSource { profile: UserProfile; spaces: readonly SharedSpace[]; userId?: string; entries: AdventEntry[] }

/** Ne prépare que le jour demandé. La feuille en conserve une photographie à la première ouverture. */
export async function resolveAdventCase(day: number, source: AdventSource, now = new Date()): Promise<AdventCase> {
  const { profile, spaces, userId, entries } = source;
  const year = now.getFullYear();
  const program = ADVENT_PROGRAM[day - 1];
  const used = new Set(entries.map(e => e.content.film?.tmdbId));
  const owned = new Set(profile.movies.filter(isFilm).flatMap(m => m.tmdbId ? [m.tmdbId] : []));
  const personal = personalCase(day, profile, year, entries);
  if (personal) {
    if (personal.kind === 'actor') personal.films = await nextRole(personal, owned, now).catch(() => []);
    if (personal.kind === 'genre') {
      const counts = new Map<string, number>();
      for (const m of profile.movies.filter(m => isFilm(m) && m.status === 'watched')) counts.set(m.genre, (counts.get(m.genre) ?? 0) + 1);
      const genre = GENRES.filter(g => g !== personal.name && g !== 'Autre').sort((a, b) => (counts.get(a) ?? 0) - (counts.get(b) ?? 0))[0];
      personal.genre = genre;
      personal.films = genre ? (await getRecommendationsByGenres([genre], owned)).slice(0, 3).map(fromTmdb) : [];
    }
    return personal;
  }
  if (program === 'blind' || program === 'quiz') return blind(day, profile, entries);
  const enoughForSocialOrOuting = ['friends','discussion','outing'].includes(program) &&
    new Set(calendarHistory(profile.movies).filter(w => w.day.startsWith(year + '-')).map(w => w.movieId)).size >= MIN_FILMS;
  if (program === 'outing' && enoughForSocialOrOuting && userId) {
    const past = await listPastScreenings(userId, new Date(year, 0, 1).toISOString());
    for (const visit of past) {
      const match = profile.movies.find(m => isFilm(m) && m.status === 'watched' && (visit.tmdbId ? m.tmdbId === visit.tmdbId : m.title === visit.title));
      if (!match) continue;
      const daySeen = calendarDay(visit.startsAt);
      const watch = match.watches?.find(w => calendarDay(w.watched_at) === daySeen);
      if (match.watches?.length && !watch) continue;
      if (!watch && calendarDay(match.dateWatched ?? match.dateAdded) !== daySeen) continue;
      return { day, kind: 'outing', cinema: visit.cinemaName, film: { ...asFilm(match), date: daySeen, watchId: watch?.id } };
    }
  }
  if (program === 'cinema' || program === 'outing') {
    const screening = await cinema(day, profile, now).catch(() => null);
    return screening ?? { day, kind: 'cinema' };
  }
  if (userId && spaces.length && (program === 'friends' || program === 'discussion') && enoughForSocialOrOuting) {
    const found = await socialCase(day, spaces, userId, year).catch(() => null);
    if (found) return found;
  }
  const watchlist = rotate(profile.movies.filter(m => isFilm(m) && m.status === 'watchlist').map(asFilm), day);
  if (program === 'tonight') {
    const favorite = profile.movies.filter(m => isFilm(m) && m.status === 'watched' && m.tmdbId).map(asFilm)
      .sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0))[0];
    if (favorite) {
      const recommendations = await getRecommendations(favorite.tmdbId!).catch(() => []);
      const fresh = rotate(recommendations, day).find(m => !owned.has(m.id) && !used.has(m.id));
      if (fresh) return { day, kind: 'tonight', film: fromTmdb(fresh) };
    }
  }
  const wantsClassic = ['month', 'best', 'actor', 'worst', 'hours', 'discussion', 'xmas', 'eve'].includes(program);
  if (!wantsClassic && watchlist.length) return { day, kind: 'tonight', film: watchlist.find(f => !used.has(f.tmdbId)) ?? watchlist[0] };
  const online = await christmasPicks(profile.streamingPlatforms, day).catch(() => []);
  const picks = online.length ? online : rotate(classics, day - 1).slice(0, 3).map(fromCatalogue);
  const film = picks.find(f => !owned.has(f.tmdbId!) && !used.has(f.tmdbId)) ?? picks[0];
  if (program === 'eve') return { day, kind: 'eve', film };
  if (program === 'xmas') return { day, kind: 'xmas', films: picks, providers: providerQuery(profile.streamingPlatforms), classic: !online.length };
  return { day, kind: 'tonight', film, classic: true };
}
