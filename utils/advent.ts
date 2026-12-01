import type { Movie, UserProfile, ViewingContext } from '../types';
import { withFirstWatchContext } from './cinemaSubscription';
import { getPublicRating } from './publicRating';
import { calendarHistory, type CalendarWatch } from './calendarAgenda';
import { hasVerdict } from './rating';
import { getMovieDisplayRating } from './movieDisplay';
import { partialCriteriaOf, type CriterionKey } from './verdict';
import type { AdventEntry } from './adventProgress';

export const ADVENT_PROGRAM = [
  'first', 'xmas', 'month', 'quiz', 'genre', 'cinema', 'best', 'blind',
  'criterion', 'tonight', 'actor', 'quiz', 'outing', 'tonight', 'worst', 'blind',
  'rewatch', 'tonight', 'hours', 'friends', 'cinema', 'discussion', 'eve', 'final',
] as const;
export type AdventKind = (typeof ADVENT_PROGRAM)[number];
export type AdventFilm = {
  id: string; title: string; tmdbId?: number; year?: number; poster?: string;
  director?: string; rating?: number; publicRating?: number; date?: string; watchId?: string;
};
export interface AdventCase {
  day: number;
  kind: AdventKind;
  film?: AdventFilm;
  films?: AdventFilm[];
  wall?: string[];
  name?: string;
  genre?: string;
  personId?: number;
  month?: number;
  cinemaCount?: number;
  count?: number;
  average?: number;
  percent?: number;
  criterion?: CriterionKey;
  options?: string[];
  correct?: string;
  trackId?: number;
  cinema?: string;
  slots?: { id: string; startsAt: number; version?: string; bookingUrl: string }[];
  spaceId?: string;
  sharedId?: string;
  classic?: boolean;
  providers?: string;
  firstEver?: boolean;
}

export const MIN_FILMS = 5;
const displayedRating = (m: Movie) => Number((m.adaptiveRating?.weightedRating ?? getMovieDisplayRating(m)).toFixed(1));
export const asFilm = (m: Movie): AdventFilm => ({
  id: m.id, title: m.title, tmdbId: m.tmdbId, year: m.year, director: m.director,
  poster: m.posterUrl, rating: m.status === 'watched' && hasVerdict(m) ? displayedRating(m) : undefined,
  publicRating: getPublicRating(m)?.value,
});
export const isFilm = (m: Movie) => (m.mediaType ?? 'movie') === 'movie' && m.seasonNumber == null;
export const withWatch = (m: Movie, w: CalendarWatch): AdventFilm => ({ ...asFilm(m), date: w.day, watchId: w.watchId });

/** Toujours quatre réponses distinctes, même pour une note de 0 ou de 10. */
export function ratingOptions(rating: number): string[] {
  const options = [rating];
  for (const delta of [-1, 0.5, 1.5, -0.5, 1, -1.5]) {
    const value = Math.round((rating + delta) * 10) / 10;
    if (value >= 0 && value <= 10) options.push(value);
    if (options.length === 4) break;
  }
  return options.sort((a, b) => a - b).map(String);
}

export function personalCase(day: number, profile: UserProfile, year: number, entries: AdventEntry[]): AdventCase | null {
  const kind = ADVENT_PROGRAM[day - 1];
  if (['xmas', 'cinema', 'blind', 'tonight', 'friends', 'discussion', 'eve'].includes(kind)) return null;
  const movies = profile.movies.filter(isFilm);
  const byId = new Map(movies.map(m => [m.id, m]));
  const history = calendarHistory(movies);
  const visits = history.filter(w => w.day.startsWith(year + '-'));
  const films = [...new Set(visits.map(w => w.movieId))].map(id => byId.get(id)!);
  const rated = films.filter(hasVerdict).sort((a, b) => displayedRating(b) - displayedRating(a));
  const snapshot = (m: Movie) => withWatch(m, visits.find(w => w.movieId === m.id)!);
  if (kind === 'final') {
    const favorite = entries.find(e => e.content.kind === 'month')?.choice;
    const best = films.length < MIN_FILMS ? byId.get(history[0]?.movieId) : rated.find(m => m.id === favorite) ?? rated[0] ?? films[0];
    return { day, kind, film: best && asFilm(best), count: films.length, firstEver: films.length < MIN_FILMS };
  }
  if (films.length < MIN_FILMS) return null;
  switch (kind) {
    case 'first':
      return { day, kind, film: withWatch(byId.get(visits[0].movieId)!, visits[0]), count: films.length };
    case 'best':
    case 'worst': {
      const movie = kind === 'best' ? rated[0] : rated[rated.length - 1];
      return movie ? { day, kind, film: snapshot(movie) } : null;
    }
    case 'quiz': {
      const previous = new Set(entries.filter(e => e.content.kind === kind).map(e => e.content.film?.id));
      const pool = rated.filter(m => !previous.has(m.id));
      const candidates = pool.length ? pool : rated;
      if (!candidates.length) return null;
      const film = snapshot(candidates[(year + day) % candidates.length]);
      return { day, kind, film, options: ratingOptions(film.rating!), correct: String(film.rating) };
    }
    case 'month': {
      const months = new Map<number, CalendarWatch[]>();
      for (const visit of visits) {
        const month = Number(visit.day.slice(5, 7));
        const group = months.get(month) ?? [];
        group.push(visit);
        months.set(month, group);
      }
      const [month, list] = [...months].sort((a, b) => b[1].length - a[1].length)[0];
      const choices = [...new Set(list.map(w => w.movieId))].map(id => asFilm(byId.get(id)!));
      const scores = choices.flatMap(f => f.rating == null ? [] : [f.rating]);
      const cinemaCount = list.filter(w => byId.get(w.movieId)?.watches?.find(v => v.id === w.watchId)?.viewingContext?.locationType === 'cinema').length;
      return { day, kind, month, count: choices.length, cinemaCount, films: choices,
        wall: choices.flatMap(f => f.poster ? [f.poster] : []).slice(0, 9),
        average: scores.length ? scores.reduce((s, v) => s + v, 0) / scores.length : undefined };
    }
    case 'genre': {
      const counts = new Map<string, Movie[]>();
      for (const m of films) if (m.genre) counts.set(m.genre, [...(counts.get(m.genre) ?? []), m]);
      const ranked = [...counts].sort((a, b) => b[1].length - a[1].length);
      if (!ranked.length) return null;
      const [name, list] = ranked[0];
      return { day, kind, name, film: asFilm(list[0]), percent: Math.round(100 * list.length / films.length),
        genre: ranked.length > 1 ? ranked[ranked.length - 1][0] : undefined };
    }
    case 'criterion': {
      const totals = new Map<CriterionKey, number[]>();
      const simple: AdventFilm[] = [];
      for (const m of rated) {
        const criteria = partialCriteriaOf({ ...m.ratings, adaptive_rating: m.adaptiveRating });
        if (!criteria || Object.keys(criteria).length === 0) { simple.push(asFilm(m)); continue; }
        for (const [k, value] of Object.entries(criteria)) {
          const key = k as CriterionKey;
          totals.set(key, [...(totals.get(key) ?? []), value]);
        }
      }
      const top = [...totals].map(([key, scores]) => ({ key, avg: scores.reduce((s, v) => s + v, 0) / scores.length }))
        .sort((a, b) => b.avg - a.avg)[0];
      return top ? { day, kind, criterion: top.key, average: top.avg, films: simple.slice(0, 2), film: asFilm(rated[0]) } : null;
    }
    case 'actor': {
      const cast = new Map<string, { count: number; film: Movie; personId?: number }>();
      for (const m of films) {
        const people = m.actorIds?.length ? m.actorIds : (m.actors ?? '').split(',').map(name => ({ name: name.trim(), id: undefined }));
        for (const p of new Map(people.filter(p => p.name).map(p => [p.name, p])).values()) {
          const previous = cast.get(p.name);
          cast.set(p.name, { count: (previous?.count ?? 0) + 1, film: previous?.film ?? m, personId: p.id ?? previous?.personId });
        }
      }
      const top = [...cast].sort((a, b) => b[1].count - a[1].count)[0];
      return top ? { day, kind, name: top[0], count: top[1].count, personId: top[1].personId, film: asFilm(top[1].film) } : null;
    }
    case 'outing':
    case 'rewatch': {
      const visit = visits.filter(w => kind === 'rewatch' ? w.rewatch || (byId.get(w.movieId)!.rewatch && !w.watchId) :
        byId.get(w.movieId)!.watches?.find(v => v.id === w.watchId)?.viewingContext?.locationType === 'cinema')
        .sort((a, b) => b.rating - a.rating)[0];
      if (!visit) return null;
      const m = byId.get(visit.movieId)!;
      return { day, kind, film: withWatch(m, visit), cinema: m.watches?.find(w => w.id === visit.watchId)?.viewingContext?.cinemaName,
        count: Math.max(2, m.watch_count ?? m.watches?.length ?? 2) };
    }
    case 'hours': {
      const minutes = visits.reduce((sum, w) => sum + (byId.get(w.movieId)?.runtime ?? 0), 0);
      return minutes > 0 ? { day, kind, count: Math.round(minutes / 60 * 10) / 10, film: snapshot(films[0]) } : null;
    }
    default: return null;
  }
}

/** Enrichit la séance désignée, y compris les anciens films sans ligne de visionnage. */
export function setAdventViewing(movie: Movie, film: AdventFilm, patch: Partial<ViewingContext>): Movie {
  const watch = film.watchId ? movie.watches?.find(w => w.id === film.watchId) : movie.watches?.[0];
  const context = { ...watch?.viewingContext, ...patch } as ViewingContext;
  if (!movie.watches?.length) return withFirstWatchContext(movie, context);
  if (!watch) return movie;
  return { ...movie, watches: movie.watches.map(w => w.id === watch.id ? { ...w, viewingContext: context } : w) };
}
