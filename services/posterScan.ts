import { TMDB_API_KEY, TMDB_BASE_URL } from '../constants';
import { supabase } from './supabase';
import { prepareTicketImage } from './ticketImport';
import {
  MAX_CHOICES,
  PosterCandidate,
  PosterMatch,
  PosterReadingLike,
  posterQueries,
  rankPosterCandidates,
} from '../utils/posterMatch';

/**
 * Scan d'affiche, côté application.
 *
 * 1. `poster-scan` lit la photo : le modèle recopie le titre, les noms, une
 *    année, et ne décide rien ;
 * 2. TMDB, la source de toutes les fiches de l'app, est interrogé avec ces
 *    indices ;
 * 3. `utils/posterMatch` range les candidats et dit s'il faut demander.
 *
 * La fiche affichée ensuite est celle de TMDB, jamais un texte du modèle.
 */

export interface PosterReading extends PosterReadingLike {
  kind: 'film' | 'serie' | 'aucun';
}

export type PosterScanErrorCode = 'unauthenticated' | 'quota' | 'unavailable' | 'image';

export class PosterScanError extends Error {
  code: PosterScanErrorCode;

  constructor(code: PosterScanErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

export interface PosterScanResult {
  reading: PosterReading;
  match: PosterMatch;
}

/** Combien de candidats reçoivent leur générique (une requête TMDB chacun). */
const CREDITS_FOR = 5;
const SCAN_TIMEOUT_MS = 40_000;

const withTimeout = async <T>(promise: Promise<T>, ms: number): Promise<T> => {
  let timer: number | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = window.setTimeout(
          () => reject(new PosterScanError('unavailable', 'La lecture prend trop de temps. Réessaie.')),
          ms
        );
      }),
    ]);
  } finally {
    if (timer !== undefined) window.clearTimeout(timer);
  }
};

/** `invoke` ne remonte que le statut : le corps dit « connecte-toi », « quota » ou « panne ». */
const readFunctionError = async (error: unknown): Promise<PosterScanError> => {
  const response = (error as { context?: Response })?.context;
  if (response && typeof response.json === 'function') {
    const detail = await response.json().catch(() => null);
    const message = detail?.message ? String(detail.message) : "Le scan d'affiche est momentanément indisponible.";
    const code: PosterScanErrorCode =
      detail?.code === 'unauthenticated' ? 'unauthenticated' : detail?.code === 'quota' ? 'quota' : 'unavailable';
    return new PosterScanError(code, message);
  }
  return new PosterScanError('unavailable', "Le scan d'affiche est momentanément indisponible.");
};

/** Ce qui est imprimé sur l'affiche, lu par `poster-scan`. */
export async function readPoster(file: File): Promise<PosterReading> {
  if (!supabase) throw new PosterScanError('unauthenticated', 'Connecte-toi pour scanner une affiche.');
  let image: string;
  try {
    // La même réduction que les billets : 1 600 px suffisent à lire un titre.
    image = await prepareTicketImage(file);
  } catch {
    throw new PosterScanError('image', 'Cette photo ne peut pas être lue. Essaie avec une autre.');
  }
  const { data, error } = await withTimeout(
    supabase.functions.invoke('poster-scan', { body: { image } }),
    SCAN_TIMEOUT_MS
  );
  if (error) throw await readFunctionError(error);
  const reading = data?.reading;
  if (!reading || typeof reading !== 'object') {
    throw new PosterScanError('unavailable', "La lecture de l'affiche n'a pas abouti.");
  }
  return {
    kind: reading.kind === 'film' || reading.kind === 'serie' ? reading.kind : 'aucun',
    title: typeof reading.title === 'string' ? reading.title : '',
    otherTitles: Array.isArray(reading.otherTitles) ? reading.otherTitles.filter((t: unknown) => typeof t === 'string') : [],
    people: Array.isArray(reading.people) ? reading.people.filter((p: unknown) => typeof p === 'string') : [],
    year: typeof reading.year === 'number' ? reading.year : null,
    recognized: typeof reading.recognized === 'string' ? reading.recognized : '',
  };
}

interface TmdbMovie {
  id: number;
  title?: string;
  original_title?: string;
  release_date?: string;
  poster_path?: string | null;
  popularity?: number;
}

const toCandidate = (movie: TmdbMovie): PosterCandidate => ({
  id: movie.id,
  title: movie.title || movie.original_title || '',
  originalTitle: movie.original_title,
  releaseDate: movie.release_date,
  posterPath: movie.poster_path,
  popularity: movie.popularity,
});

const tmdb = async <T>(path: string, params: Record<string, string> = {}): Promise<T | null> => {
  const query = new URLSearchParams({ api_key: TMDB_API_KEY, language: 'fr-FR', ...params });
  try {
    const response = await fetch(`${TMDB_BASE_URL}${path}?${query}`);
    return response.ok ? ((await response.json()) as T) : null;
  } catch {
    return null;
  }
};

/** Les films TMDB qui répondent à un titre, dans l'ordre de TMDB. */
export async function searchPosterFilms(query: string): Promise<PosterCandidate[]> {
  const clean = query.trim();
  if (clean.length < 2) return [];
  const data = await tmdb<{ results?: TmdbMovie[] }>('/search/movie', { query: clean, region: 'FR', page: '1' });
  return (data?.results ?? []).filter((movie) => movie.id && (movie.title || movie.original_title)).map(toCandidate);
}

/** Les films d'une personne lue sur l'affiche, quand aucun titre n'a pu l'être. */
const filmsOfPerson = async (name: string): Promise<PosterCandidate[]> => {
  const people = await tmdb<{ results?: { id: number; name: string }[] }>('/search/person', { query: name });
  const person = people?.results?.[0];
  if (!person) return [];
  const credits = await tmdb<{ cast?: TmdbMovie[]; crew?: (TmdbMovie & { job?: string })[] }>(
    `/person/${person.id}/movie_credits`
  );
  const films = [...(credits?.cast ?? []), ...(credits?.crew ?? []).filter((movie) => movie.job === 'Director')];
  // Une affiche dans la rue : les films récents ou à venir d'abord.
  return films
    .filter((movie) => movie.id && movie.release_date)
    .sort((a, b) => (b.release_date ?? '').localeCompare(a.release_date ?? ''))
    .slice(0, 12)
    .map((movie) => ({ ...toCandidate(movie), cast: [person.name] }));
};

/** Le générique utile au classement : réalisateurs et têtes d'affiche. Zest s'en sert aussi. */
export const withCredits = async (candidate: PosterCandidate): Promise<PosterCandidate> => {
  const credits = await tmdb<{ cast?: { name: string }[]; crew?: { name: string; job?: string }[] }>(
    `/movie/${candidate.id}/credits`
  );
  if (!credits) return candidate;
  return {
    ...candidate,
    directors: (credits.crew ?? []).filter((person) => person.job === 'Director').map((person) => person.name),
    cast: [...(candidate.cast ?? []), ...(credits.cast ?? []).slice(0, 12).map((person) => person.name)],
  };
};

/** Les films qui correspondent à la lecture, rangés, avec la décision « sûr ou à choisir ». */
export async function matchPoster(reading: PosterReading, now = Date.now()): Promise<PosterMatch> {
  const queries = posterQueries(reading);
  const lists = await Promise.all(queries.map(searchPosterFilms));
  let candidates = lists.flat();
  if (candidates.length === 0 && reading.people[0]) candidates = await filmsOfPerson(reading.people[0]);
  if (candidates.length === 0) return { ranked: [], confident: false };

  // Un premier tri sans générique, pour n'en demander que pour les meilleurs.
  const first = rankPosterCandidates(reading, candidates, now).ranked.slice(0, CREDITS_FOR);
  const detailed = await Promise.all(first.map(({ candidate }) => withCredits(candidate)));
  const match = rankPosterCandidates(reading, detailed, now);
  return { ...match, ranked: match.ranked.slice(0, MAX_CHOICES) };
}

/** Lire puis chercher : tout le scan en un appel. */
export async function scanPoster(file: File): Promise<PosterScanResult> {
  const reading = await readPoster(file);
  const nothing = !reading.title && !reading.recognized && reading.otherTitles.length === 0 && reading.people.length === 0;
  // Les séries viendront plus tard : leur affiche n'est pas cherchée parmi les films.
  if (reading.kind === 'serie' || nothing) return { reading, match: { ranked: [], confident: false } };
  return { reading, match: await matchPoster(reading) };
}
