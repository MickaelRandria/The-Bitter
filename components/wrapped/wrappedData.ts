import type { Movie } from '../../types';
import { getDisplayRatingCriteria, getDisplayWeightedRating } from '../../utils/rating';
import { isSeason, isSeries } from '../../utils/workKey';

/** L'année racontée par le Wrapped. */
export const WRAPPED_YEAR = 2026;
/** En dessous, il n'y a pas d'année à raconter : ni carte, ni lancement. */
export const WRAPPED_MIN_FILMS = 5;
/** À partir de là, le Wrapped des sorties de l'année est proposé en plus. */
export const WRAPPED_RELEASES_MIN = 10;

/** Toute l'année vue, ou seulement les films sortis en France dans l'année. */
export type WrappedScope = 'year' | 'releases';

/** Les films dont on demande la date française : une sortie en France suit parfois la première de deux ans. */
export const releaseCandidates = (movies: Movie[]) =>
  yearFilms(movies)
    .filter((m) => m.tmdbId && (m.year || 0) >= WRAPPED_YEAR - 2)
    .map((m) => m.tmdbId!);

/** Sorti en France dans l'année ; sans date française connue, l'année mondiale. */
export const releasedThisYear = (fr: Map<number, string | null>) => (m: Movie) => {
  const date = m.tmdbId ? fr.get(m.tmdbId) : null;
  return (date ? Number(date.slice(0, 4)) : m.year) === WRAPPED_YEAR;
};

export interface WrappedFilm {
  id: string;
  tmdbId?: number;
  title: string;
  year: number;
  director: string;
  poster?: string;
  note: number;
  genres: string[];
  watchedAt: number;
}

export interface WrappedStats {
  year: number;
  films: WrappedFilm[];
  hours: number;
  screenings: number | null;
  best: WrappedFilm;
  top5: WrappedFilm[];
  director: { name: string; id?: number; count: number; avg: number; film: WrappedFilm } | null;
  actor: { name: string; id?: number; count: number; film: WrappedFilm } | null;
  genre: { name: string; count: number; film: WrappedFilm } | null;
  avg: number;
  rated: number;
  signature: { key: string; label: string; avg: number }[];
  month: { index: number; count: number } | null;
}

const BASE_LABELS: Record<string, string> = {
  scenario: 'Scénario',
  image: 'Visuel',
  interpretation: 'Jeu',
  sound: 'Son',
};

const splitGenres = (genre: string) =>
  String(genre || '')
    .split(/[,/·]/)
    .map((g) => g.trim())
    .filter(Boolean);

export const filmOf = (m: Movie): WrappedFilm => ({
  id: m.id,
  tmdbId: m.tmdbId,
  title: m.title,
  year: m.year,
  director: m.director,
  poster: m.posterUrl,
  note: getDisplayWeightedRating(m),
  genres: splitGenres(m.genre),
  watchedAt: m.dateWatched || m.dateAdded,
});

/** Les films vus dans l'année : ni séries ni saisons, un seul exemplaire par film. */
export function yearFilms(movies: Movie[], year = WRAPPED_YEAR): Movie[] {
  const seen = new Set<string>();
  return movies.filter((m) => {
    if (m.status !== 'watched' || isSeries(m) || isSeason(m) || m.mediaType === 'tv') return false;
    if (new Date(m.dateWatched || m.dateAdded).getFullYear() !== year) return false;
    const key = m.tmdbId ? `t${m.tmdbId}` : m.id;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export const wrappedEligible = (movies: Movie[]) => yearFilms(movies).length >= WRAPPED_MIN_FILMS;

const top = <T,>(map: Map<string, T[]>) => [...map.entries()].sort((a, b) => b[1].length - a[1].length)[0];

export function computeWrapped(movies: Movie[], screenings: number | null, keep?: (m: Movie) => boolean): WrappedStats | null {
  const source = keep ? yearFilms(movies).filter(keep) : yearFilms(movies);
  if (source.length < WRAPPED_MIN_FILMS) return null;
  const films = source.map(filmOf).sort((a, b) => b.note - a.note);
  const byId = new Map(films.map((f) => [f.id, f]));

  // Réalisateur : le plus vu, à égalité le mieux noté.
  const directors = new Map<string, Movie[]>();
  for (const m of source) {
    const name = (m.director || '').split(',')[0].trim();
    if (!name) continue;
    directors.set(name, [...(directors.get(name) ?? []), m]);
  }
  const dirRows = [...directors.entries()]
    .map(([name, list]) => ({ name, list, avg: list.reduce((s, m) => s + getDisplayWeightedRating(m), 0) / list.length }))
    .sort((a, b) => b.list.length - a.list.length || b.avg - a.avg);
  const dirTop = dirRows[0] && dirRows[0].list.length >= 2 ? dirRows[0] : null;

  // Acteur : parmi les cinq premiers rôles de chaque film.
  const actors = new Map<string, Movie[]>();
  const actorIds = new Map<string, number>();
  for (const m of source) {
    const cast = m.actorIds?.length ? m.actorIds.slice(0, 5).map((a) => a.name) : (m.actors || '').split(',').slice(0, 5);
    for (const raw of cast) {
      const name = raw.trim();
      if (!name) continue;
      actors.set(name, [...(actors.get(name) ?? []), m]);
    }
    for (const a of m.actorIds ?? []) if (a.id) actorIds.set(a.name, a.id);
  }
  const actTop = top(actors);

  // Genre : un film peut compter dans plusieurs.
  const genres = new Map<string, Movie[]>();
  for (const m of source) for (const g of splitGenres(m.genre)) genres.set(g, [...(genres.get(g) ?? []), m]);
  const genreTop = top(genres);

  // Signature : la moyenne de chaque critère de base, les critères écartés ne comptent pas.
  const sums = new Map<string, { s: number; n: number }>();
  let withCriteria = 0;
  for (const m of source) {
    const base = getDisplayRatingCriteria(m).filter((c) => c.group === 'base' && BASE_LABELS[c.key]);
    if (!base.length) continue;
    withCriteria += 1;
    for (const c of base) {
      const row = sums.get(c.key) ?? { s: 0, n: 0 };
      row.s += c.value;
      row.n += 1;
      sums.set(c.key, row);
    }
  }
  const signature = Object.keys(BASE_LABELS)
    .filter((key) => (sums.get(key)?.n ?? 0) > 0)
    .map((key) => ({ key, label: BASE_LABELS[key], avg: sums.get(key)!.s / sums.get(key)!.n }));

  // Le mois le plus cinéphile.
  const months = new Array(12).fill(0);
  for (const f of films) months[new Date(f.watchedAt).getMonth()] += 1;
  const mIndex = months.indexOf(Math.max(...months));

  const pickFilm = (list: Movie[]) =>
    list.map((m) => byId.get(m.id)!).filter(Boolean).sort((a, b) => b.note - a.note)[0];

  return {
    year: WRAPPED_YEAR,
    films,
    hours: Math.round(source.reduce((s, m) => s + (m.runtime || 0), 0) / 60),
    screenings,
    best: films[0],
    top5: films.slice(0, 5),
    director: dirTop
      ? { name: dirTop.name, id: dirTop.list.find((m) => m.directorId)?.directorId, count: dirTop.list.length, avg: dirTop.avg, film: pickFilm(dirTop.list) }
      : null,
    actor: actTop && actTop[1].length >= 2 ? { name: actTop[0], id: actorIds.get(actTop[0]), count: actTop[1].length, film: pickFilm(actTop[1]) } : null,
    genre: genreTop ? { name: genreTop[0], count: genreTop[1].length, film: pickFilm(genreTop[1]) } : null,
    avg: films.reduce((s, f) => s + f.note, 0) / films.length,
    rated: withCriteria,
    signature,
    month: months[mIndex] > 0 ? { index: mIndex, count: months[mIndex] } : null,
  };
}

/** 9,4 */
export const fr1 = (n: number) => (Math.round(n * 10) / 10).toFixed(1).replace('.', ',');
