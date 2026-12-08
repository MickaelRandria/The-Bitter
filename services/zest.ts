import { supabase } from './supabase';
import { searchPosterFilms, withCredits } from './posterScan';
import { rankZestFilms, type CollectionFilm, type ZestFilmMatch } from '../utils/zestCommand';
import type { Movie } from '../types';

/**
 * Zest côté application : on enregistre (voir `voiceReview.startRecording`),
 * la fonction `zest` transcrit et comprend, puis on cherche le film dans TMDB.
 * Rien n'est écrit ici : l'écran de vérification décide, avec la personne.
 */

export type ZestIntent = 'rate' | 'watchlist' | 'seance' | 'scan' | 'unknown';

export interface ZestNote {
  criterion: 'scenario' | 'image' | 'interpretation' | 'sound';
  value: number;
  outOf: number | null;
  quote: string;
  estimated: boolean;
  viaDirection: boolean;
}

export interface ZestCommand {
  intent: ZestIntent;
  title: string;
  year: number | null;
  rewatch: boolean;
  notes: ZestNote[];
  overall: number | null;
  opinion: string;
  day: string;
  time: string;
  date: string;
  cinema: string;
}

export interface ZestReply {
  /** Ce que Zest a entendu (ou la phrase tapée). */
  heard: string;
  command: ZestCommand;
}

export type ZestErrorCode = 'unauthenticated' | 'quota' | 'unavailable';

export class ZestError extends Error {
  code: ZestErrorCode;

  constructor(code: ZestErrorCode, message?: string) {
    super(message ?? code);
    this.code = code;
  }
}

const ASK_TIMEOUT_MS = 45_000;

/** Le jour local de la personne : « demain » se compte depuis chez elle, pas depuis le serveur. */
const localToday = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

/** Les noms à faire entendre à la transcription : titres récents, liste, salles connues. */
export function zestTerms(movies: Movie[], cinemas: string[]): string[] {
  const films = movies
    .filter((m) => m.mediaType !== 'tv' && m.title)
    .sort((a, b) => (b.dateWatched ?? b.dateAdded ?? 0) - (a.dateWatched ?? a.dateAdded ?? 0))
    .slice(0, 40)
    .map((m) => m.title);
  return [...cinemas, ...films];
}

async function invoke(body: FormData | Record<string, unknown>): Promise<ZestReply> {
  if (!supabase) throw new ZestError('unavailable');
  const call = supabase.functions.invoke('zest', { body });
  let timer: number | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = window.setTimeout(() => reject(new ZestError('unavailable')), ASK_TIMEOUT_MS);
  });
  try {
    const { data, error } = await Promise.race([call, timeout]);
    if (error) {
      const response = (error as { context?: Response }).context;
      const detail =
        response && typeof response.json === 'function' ? await response.json().catch(() => null) : null;
      const code = detail?.code;
      throw new ZestError(
        code === 'unauthenticated' ? 'unauthenticated' : code === 'quota' ? 'quota' : 'unavailable',
        detail?.message
      );
    }
    return { heard: String(data?.heard ?? ''), command: data?.command as ZestCommand };
  } finally {
    window.clearTimeout(timer);
  }
}

/** Un vocal à comprendre. */
export function askZestAudio(audio: Blob, terms: string[]): Promise<ZestReply> {
  const extension = audio.type.includes('mp4') ? 'm4a' : audio.type.includes('ogg') ? 'ogg' : 'webm';
  const form = new FormData();
  form.append('audio', audio, `zest.${extension}`);
  form.append('terms', JSON.stringify(terms));
  form.append('today', localToday());
  return invoke(form);
}

/** Une phrase tapée à comprendre. */
export function askZestText(text: string): Promise<ZestReply> {
  return invoke({ text, today: localToday() });
}

const CREDITS_FOR = 3;

/** Les films de la collection, sous la forme que le classement attend. */
export const collectionFilms = (movies: Movie[]): CollectionFilm[] =>
  movies
    .filter((m) => m.mediaType !== 'tv' && m.tmdbId != null && m.seasonNumber == null)
    .map((m) => ({
      tmdbId: m.tmdbId as number,
      title: m.title,
      year: m.year,
      releaseDate: m.releaseDate,
      posterUrl: m.posterUrl,
      director: m.director && m.director !== 'Inconnu' ? m.director : undefined,
      status: m.status === 'watchlist' ? 'watchlist' : 'watched',
    }));

/** Le film dont parle la phrase : TMDB et la collection, rangés, réalisateurs des premiers. */
export async function findZestFilm(
  command: ZestCommand,
  movies: Movie[],
  now = Date.now()
): Promise<ZestFilmMatch> {
  const intent = command.intent === 'watchlist' || command.intent === 'seance' ? command.intent : 'rate';
  const tmdb = await searchPosterFilms(command.title);
  const first = rankZestFilms(command, intent, command.rewatch, tmdb, collectionFilms(movies), now);
  // Le réalisateur s'affiche sous chaque choix : on le demande pour les premiers seulement.
  const top = await Promise.all(
    first.ranked.slice(0, CREDITS_FOR).map(async (r) =>
      r.candidate.directors?.length ? r : { ...r, candidate: await withCredits(r.candidate) }
    )
  );
  return { ...first, ranked: [...top, ...first.ranked.slice(CREDITS_FOR)] };
}
