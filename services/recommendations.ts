/**
 * « Je recommande » et l'arrivée dans un espace (migration
 * 20261129130000_recommandations.sql).
 *
 * Dans un espace, les films à voir sont ceux qu'un membre recommande après les
 * avoir vus et notés : une ligne `shared_movies` « à voir » qui garde la note
 * du recommandeur (`recommended_rating`). Le serveur relit cette note dans la
 * collection : le client ne peut pas en afficher une autre.
 */
import { supabase, SharedMovie } from './supabase';
import { Movie } from '../types';
import { getDisplayWeightedRating, hasVerdict } from '../utils/rating';

/** Combien de films on recommande au plus d'un coup (le serveur refuse au-delà). */
export const RECOMMEND_MAX = 5;

export interface Recommendable {
  tmdbId: number;
  mediaType: 'movie' | 'tv';
  title: string;
  year?: number;
  genre?: string;
  posterUrl?: string;
  rating: number;
}

const workKey = (mediaType: string | null | undefined, tmdbId: number | null | undefined) => `${mediaType === 'tv' ? 'tv' : 'movie'}:${tmdbId}`;

/**
 * Mes films recommandables dans cet espace : vus, notés, partagés, œuvre
 * entière (pas une saison), et pas déjà dans l'espace. Du mieux noté au moins
 * bien noté.
 */
export function recommendable(myMovies: Movie[], spaceMovies: Pick<SharedMovie, 'tmdb_id' | 'media_type'>[]): Recommendable[] {
  const inSpace = new Set(spaceMovies.map((m) => workKey(m.media_type, m.tmdb_id)));
  const seen = new Set<string>();
  const out: Recommendable[] = [];
  for (const m of myMovies) {
    if (m.tmdbId == null || m.seasonNumber != null || m.status !== 'watched' || m.shareToFeed === false || !hasVerdict(m)) continue;
    const key = workKey(m.mediaType, m.tmdbId);
    if (inSpace.has(key) || seen.has(key)) continue;
    seen.add(key);
    out.push({
      tmdbId: m.tmdbId,
      mediaType: m.mediaType === 'tv' ? 'tv' : 'movie',
      title: m.title,
      year: m.year || undefined,
      genre: m.genre || undefined,
      posterUrl: m.posterUrl,
      rating: getDisplayWeightedRating(m),
    });
  }
  return out.sort((a, b) => b.rating - a.rating);
}

export async function recommendFilms(
  spaceId: string,
  films: Pick<Recommendable, 'tmdbId' | 'mediaType'>[]
): Promise<{ added: number } | { error: string }> {
  if (!supabase) return { error: 'Sauvegarde en ligne indisponible' };
  const { data, error } = await supabase.rpc('recommend_films', {
    p_space: spaceId,
    p_films: films.slice(0, RECOMMEND_MAX).map((f) => ({ tmdb_id: f.tmdbId, media_type: f.mediaType })),
  });
  if (error) return { error: error.message || 'La recommandation n’a pas abouti. Réessaie dans un instant.' };
  return { added: Number(data) || 0 };
}

// ─── L'arrivée ──────────────────────────────────────────────────────────────
// « Lesquels as-tu vus ? » puis « Que leur recommandes-tu ? », une fois par
// espace et par personne, dans les 30 jours qui suivent l'arrivée. Gardé sur
// l'appareil : se tromper coûte une question posée deux fois.

const ARRIVAL_DAYS = 30;
const arrivalKey = (spaceId: string, userId: string) => `bitter_space_arrival_${spaceId}_${userId}`;

export function arrivalPending(spaceId: string, userId: string, joinedAt: string | null | undefined): boolean {
  if (!userId || !joinedAt) return false;
  const joined = new Date(joinedAt).getTime();
  if (!Number.isFinite(joined) || Date.now() - joined > ARRIVAL_DAYS * 86_400_000) return false;
  try {
    return localStorage.getItem(arrivalKey(spaceId, userId)) !== '1';
  } catch {
    return false;
  }
}

export function markArrivalDone(spaceId: string, userId: string): void {
  try {
    localStorage.setItem(arrivalKey(spaceId, userId), '1');
  } catch {
    // Sans stockage, l'arrivée se reproposera : sans gravité.
  }
}

/** Les films vus de l'espace sur lesquels je n'ai encore rien dit (ni note, ni « pas vu »). */
export function unansweredFilms(
  movies: SharedMovie[],
  ratings: { movie_id: string; profile_id: string }[],
  skips: { movie_id: string; profile_id: string }[],
  userId: string
): SharedMovie[] {
  const answered = new Set([
    ...ratings.filter((r) => r.profile_id === userId).map((r) => r.movie_id),
    ...skips.filter((s) => s.profile_id === userId).map((s) => s.movie_id),
  ]);
  return movies.filter((m) => m.status === 'watched' && !answered.has(m.id));
}
