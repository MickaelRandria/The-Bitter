import { TMDB_API_KEY, TMDB_BASE_URL, TMDB_IMAGE_URL, GENRES, TMDB_GENRE_MAP } from '../constants';
import { MovieFormData } from '../types';
import { getCachedData, setCachedData } from '../utils/cache';
import { buildCinemaWeek, CinemaWeek, cinemaWeekStart, FrReleaseDates, parisToday, shiftIso, STILL_SHOWING_WEEKS } from '../utils/cinemaWeek';

interface TMDBRecommendation {
  id: number;
  title: string;
  poster_path: string;
  release_date: string;
  vote_average: number;
}

export const getRecommendations = async (tmdbId: number): Promise<TMDBRecommendation[]> => {
  const key = `recommendations:${tmdbId}`;
  const cached = getCachedData<TMDBRecommendation[]>(key);
  if (cached) return cached;
  try {
    const res = await fetch(
      `${TMDB_BASE_URL}/movie/${tmdbId}/recommendations?api_key=${TMDB_API_KEY}&language=fr-FR&page=1`
    );
    const data = await res.json();
    const results = data.results || [];
    setCachedData(key, results);
    return results;
  } catch (error) {
    if (import.meta.env.DEV) console.error('Error fetching recommendations:', error);
    return [];
  }
};

export const getTopRatedRecommendations = async (
  topMovies: { tmdbId: number }[],
  existingTmdbIds: Set<number>
): Promise<(TMDBRecommendation & { _score: number })[]> => {
  const allResults = await Promise.all(topMovies.map((m) => getRecommendations(m.tmdbId)));

  const map = new Map<number, { movie: TMDBRecommendation; freq: number }>();
  allResults.forEach((results) => {
    results.forEach((movie) => {
      if (!movie.poster_path || existingTmdbIds.has(movie.id)) return;
      const entry = map.get(movie.id);
      if (entry) entry.freq++;
      else map.set(movie.id, { movie, freq: 1 });
    });
  });

  return Array.from(map.values())
    .map(({ movie, freq }) => ({
      ...movie,
      _score: (freq / topMovies.length) * 6 + (movie.vote_average / 10) * 4,
    }))
    .sort((a, b) => b._score - a._score)
    .slice(0, 5);
};

export const getDirectorMovies = async (directorId: number): Promise<any[]> => {
  const key = `director:${directorId}`;
  const cached = getCachedData<any[]>(key);
  if (cached) return cached;
  try {
    const res = await fetch(
      `${TMDB_BASE_URL}/person/${directorId}/movie_credits?api_key=${TMDB_API_KEY}&language=fr-FR`
    );
    const data = await res.json();
    const directed = data.crew?.filter((m: any) => m.job === 'Director') || [];
    const results = directed
      .sort(
        (a: any, b: any) =>
          b.vote_average * b.vote_count - a.vote_average * a.vote_count ||
          b.popularity - a.popularity
      )
      .slice(0, 10);
    setCachedData(key, results);
    return results;
  } catch (error) {
    if (import.meta.env.DEV) console.error('Error fetching director movies:', error);
    return [];
  }
};

/** Les films les mieux notés d'un acteur ou d'une actrice : ses rôles au cinéma, avec assez de votes pour compter. */
export const getActorMovies = async (personId: number): Promise<any[]> => {
  const key = `actor:${personId}`;
  const cached = getCachedData<any[]>(key);
  if (cached) return cached;
  try {
    const res = await fetch(`${TMDB_BASE_URL}/person/${personId}/movie_credits?api_key=${TMDB_API_KEY}&language=fr-FR`);
    const data = await res.json();
    const seen = new Set<number>();
    const results = (data.cast || [])
      .filter((m: any) => m.vote_count >= 50 && !seen.has(m.id) && seen.add(m.id))
      .sort((a: any, b: any) => b.vote_average * Math.log10(b.vote_count + 1) - a.vote_average * Math.log10(a.vote_count + 1))
      .slice(0, 12);
    setCachedData(key, results);
    return results;
  } catch (error) {
    if (import.meta.env.DEV) console.error('Error fetching actor movies:', error);
    return [];
  }
};

export const searchPerson = async (query: string): Promise<number | null> => {
  const key = `person:${query}`;
  const cached = getCachedData<number>(key);
  if (cached) return cached;
  try {
    const res = await fetch(
      `${TMDB_BASE_URL}/search/person?api_key=${TMDB_API_KEY}&query=${encodeURIComponent(query)}&language=fr-FR`
    );
    const data = await res.json();
    const id = data.results?.[0]?.id || null;
    if (id) setCachedData(key, id);
    return id;
  } catch (error) {
    if (import.meta.env.DEV) console.error('Error searching person:', error);
    return null;
  }
};

/**
 * Traduit la liste de genres TMDB vers l'un des genres de l'application.
 *
 * Extrait de `getMovieDetailsForAdd`, où il vivait en ligne : l'ajout rapide
 * d'une série ne l'appelait pas et posait `GENRES[0]`, c'est-à-dire « Action »,
 * sur **toutes** les séries. Le profil de notation, qui se déduit du genre, se
 * trompait donc systématiquement. Un seul endroit pour cette traduction évite
 * que le prochain parcours d'ajout refasse la même chose.
 */
export const mapTmdbGenre = (tmdbGenres?: { name: string }[]): string => {
  const first = tmdbGenres?.[0]?.name;
  if (!first) return GENRES[0];
  return (
    GENRES.find((g) => g.toLowerCase() === first.toLowerCase()) ||
    GENRES.find((g) => first.includes(g)) ||
    GENRES[0]
  );
};

/** Réponse HTTP en erreur de TMDB ; `status` 429 = trop de requêtes, à retenter. */
export class TmdbHttpError extends Error {
  constructor(public status: number) {
    super(`TMDB ${status}`);
    this.name = 'TmdbHttpError';
  }
}

export const getMovieDetailsForAdd = async (tmdbId: number): Promise<MovieFormData | null> => {
  const key = `movieDetails:${tmdbId}`;
  const cached = getCachedData<MovieFormData>(key);
  if (cached) return cached;
  try {
    const res = await fetch(
      `${TMDB_BASE_URL}/movie/${tmdbId}?api_key=${TMDB_API_KEY}&append_to_response=credits&language=fr-FR`
    );
    // Une réponse en erreur (429 surtout) n'a ni titre ni id : la mettre en
    // cache figerait une fiche vide pour ce film.
    if (!res.ok) throw new TmdbHttpError(res.status);
    const data = await res.json();

    const directorObj = data.credits?.crew?.find((p: any) => p.job === 'Director');
    const actorItems = data.credits?.cast?.slice(0, 3) || [];

    const genre = mapTmdbGenre(data.genres);

    const result: MovieFormData = {
      title: data.title,
      tmdbId: data.id,
      director: directorObj?.name || 'Inconnu',
      directorId: directorObj?.id,
      actors: actorItems.map((p: any) => p.name).join(', ') || '',
      actorIds: actorItems.map((p: any) => ({ id: p.id, name: p.name })),
      year: data.release_date
        ? parseInt(data.release_date.split('-')[0])
        : new Date().getFullYear(),
      releaseDate: data.release_date || '',
      runtime: data.runtime || 0,
      genre,
      ratings: { story: 0, visuals: 0, acting: 0, sound: 0 }, // Default for watchlist
      review: data.overview || '',
      theme: 'black',
      posterUrl: data.poster_path ? `${TMDB_IMAGE_URL}${data.poster_path}` : '',
      status: 'watchlist',
      dateWatched: Date.now(), // Will be overwritten by logic if needed
      tmdbRating: data.vote_average ? Number(data.vote_average.toFixed(1)) : 0,
      rewatch: false,
      tags: [],
      smartphoneFactor: 0,
      hype: 5,
    };
    setCachedData(key, result);
    return result;
  } catch (error) {
    if (import.meta.env.DEV) console.error('Error fetching movie details:', error);
    return null;
  }
};

/** Une saison telle que TMDB la décrit sur la fiche série. */
export interface TmdbSeasonSummary {
  /** Identifiant TMDB **de la saison**, distinct de celui de la série. */
  id: number;
  seasonNumber: number;
  name: string;
  episodeCount: number;
  airDate?: string;
  posterUrl?: string;
}

export interface TmdbSeriesDetails {
  tmdbId: number;
  title: string;
  creator: string;
  creatorId?: number;
  actors: string;
  actorIds: { id: number; name: string }[];
  year: number;
  firstAirDate?: string;
  /** Durée d'UN épisode. La durée d'une saison s'en déduit. */
  episodeRuntime: number;
  genre: string;
  genres: string[];
  synopsis: string;
  posterUrl?: string;
  /** L'image large de la série (16/9), sans rien d'un épisode : elle ne dévoile rien. */
  backdropUrl?: string;
  tmdbRating: number;
  numberOfSeasons: number;
  /** Diffusion en cours, terminée, annulée — ce que TMDB en sait. */
  productionStatus?: string;
  seasons: TmdbSeasonSummary[];
}

/**
 * Fiche d'une série, saisons comprises.
 *
 * Les **épisodes ne sont pas chargés** : une série longue en compte plusieurs
 * centaines, et les télécharger à l'ouverture de la fiche coûterait cher pour
 * une information que la V1 n'affiche pas. `/tv/{id}` rend déjà la liste des
 * saisons, ce qui suffit à la progression et aux verdicts de saison.
 *
 * Les saisons 0 (épisodes spéciaux) sont conservées : les écarter ici
 * empêcherait de les noter plus tard, alors que TMDB les expose comme les
 * autres. C'est à l'affichage de décider de les ranger à part.
 */
export const getSeriesDetails = async (tmdbId: number): Promise<TmdbSeriesDetails | null> => {
  const key = `seriesDetails:${tmdbId}`;
  const cached = getCachedData<TmdbSeriesDetails>(key);
  if (cached) return cached;
  try {
    const res = await fetch(
      `${TMDB_BASE_URL}/tv/${tmdbId}?api_key=${TMDB_API_KEY}&append_to_response=credits&language=fr-FR`
    );
    if (!res.ok) return null;
    const data = await res.json();

    const creator = data.created_by?.[0] || data.credits?.crew?.find((p: any) => p.job === 'Director');
    const actorItems = data.credits?.cast?.slice(0, 3) || [];

    const result: TmdbSeriesDetails = {
      tmdbId: data.id,
      title: data.name || '',
      creator: creator?.name || 'Inconnu',
      creatorId: creator?.id,
      actors: actorItems.map((p: any) => p.name).join(', '),
      actorIds: actorItems.map((p: any) => ({ id: p.id, name: p.name })),
      year: data.first_air_date ? parseInt(data.first_air_date.split('-')[0]) : new Date().getFullYear(),
      firstAirDate: data.first_air_date || undefined,
      episodeRuntime: data.episode_run_time?.[0] || 0,
      genre: mapTmdbGenre(data.genres),
      genres: (data.genres || []).map((g: any) => g.name),
      synopsis: data.overview || '',
      posterUrl: data.poster_path ? `${TMDB_IMAGE_URL}${data.poster_path}` : undefined,
      backdropUrl: data.backdrop_path ? `${TMDB_IMAGE_URL}${data.backdrop_path}` : undefined,
      tmdbRating: data.vote_average ? Number(data.vote_average.toFixed(1)) : 0,
      numberOfSeasons: data.number_of_seasons ?? 0,
      productionStatus: data.status || undefined,
      seasons: (data.seasons || []).map((s: any): TmdbSeasonSummary => ({
        id: s.id,
        seasonNumber: s.season_number,
        name: s.name,
        episodeCount: s.episode_count ?? 0,
        airDate: s.air_date || undefined,
        posterUrl: s.poster_path ? `${TMDB_IMAGE_URL}${s.poster_path}` : undefined,
      })),
    };

    setCachedData(key, result);
    return result;
  } catch (error) {
    if (import.meta.env.DEV) console.error('Error fetching series details:', error);
    return null;
  }
};

/**
 * Des films de Noël (mot-clé TMDB « christmas »), les plus populaires, disponibles
 * en France sur les plateformes données (identifiants TMDB séparés par « | »).
 * Sans plateforme, les classiques les plus vus. Sert aux cases « Noël » de l'avent.
 */
export const getChristmasMovies = async (providers: string): Promise<{ id: number; title: string; year?: number; poster?: string }[]> => {
  const key = `xmas:${providers || 'all'}`;
  const cached = getCachedData<{ id: number; title: string; year?: number; poster?: string }[]>(key);
  if (cached) return cached;
  try {
    const res = await fetch(
      `${TMDB_BASE_URL}/discover/movie?api_key=${TMDB_API_KEY}&language=fr-FR&with_keywords=207317` +
        `&sort_by=popularity.desc&vote_count.gte=150&page=1` +
        (providers ? `&watch_region=FR&with_watch_monetization_types=flatrate&with_watch_providers=${encodeURIComponent(providers)}` : ''),
      { signal: AbortSignal.timeout(6000) }
    );
    if (!res.ok) return [];
    const data = await res.json();
    const list = (data.results || [])
      .filter((m: any) => m.poster_path)
      .slice(0, 12)
      .map((m: any) => ({
        id: m.id,
        title: m.title,
        year: m.release_date ? Number(String(m.release_date).slice(0, 4)) : undefined,
        poster: `${TMDB_IMAGE_URL}${m.poster_path}`,
      }));
    setCachedData(key, list);
    return list;
  } catch (error) {
    if (import.meta.env.DEV) console.error('Error fetching Christmas movies:', error);
    return [];
  }
};

export const getRecommendationsByGenres = async (
  genreNames: string[],
  existingTmdbIds: Set<number>
): Promise<any[]> => {
  const genreIds = genreNames.map((n) => TMDB_GENRE_MAP[n]).filter(Boolean);
  if (genreIds.length === 0) return [];
  const key = `byGenres:${genreIds.join(',')}`;
  const cached = getCachedData<any[]>(key);
  if (cached) return cached.filter((m) => !existingTmdbIds.has(m.id));
  try {
    const res = await fetch(
      `${TMDB_BASE_URL}/discover/movie?api_key=${TMDB_API_KEY}&language=fr-FR` +
        `&with_genres=${genreIds.join(',')}` +
        `&vote_average.gte=7.0&sort_by=popularity.desc&page=1`
    );
    const data = await res.json();
    const results = (data.results || []).filter((m: any) => m.poster_path);
    setCachedData(key, results);
    return results.filter((m: any) => !existingTmdbIds.has(m.id)).slice(0, 12);
  } catch (error) {
    if (import.meta.env.DEV) console.error('Error fetching by genres:', error);
    return [];
  }
};

export const getRecommendationsByDirectors = async (
  directorNames: string[],
  existingTmdbIds: Set<number>
): Promise<any[]> => {
  const recommendations: any[] = [];
  for (const name of directorNames) {
    try {
      const id = await searchPerson(name);
      if (!id) continue;
      const res = await fetch(
        `${TMDB_BASE_URL}/person/${id}/movie_credits?api_key=${TMDB_API_KEY}&language=fr-FR`
      );
      const data = await res.json();
      const directed = (data.crew || [])
        .filter((m: any) => m.job === 'Director' && m.poster_path)
        .sort((a: any, b: any) => b.vote_average - a.vote_average)
        .slice(0, 6);
      recommendations.push(...directed);
    } catch (error) {
      if (import.meta.env.DEV) console.error(`Error fetching director ${name}:`, error);
    }
  }
  const unique = Array.from(new Map(recommendations.map((m) => [m.id, m])).values());
  return unique.filter((m) => !existingTmdbIds.has(m.id)).slice(0, 12);
};

export const getRecommendationsByDecades = async (
  decades: number[],
  existingTmdbIds: Set<number>
): Promise<any[]> => {
  const recommendations: any[] = [];
  for (const decade of decades) {
    try {
      const res = await fetch(
        `${TMDB_BASE_URL}/discover/movie?api_key=${TMDB_API_KEY}&language=fr-FR` +
          `&primary_release_date.gte=${decade}-01-01` +
          `&primary_release_date.lte=${decade + 9}-12-31` +
          `&vote_average.gte=7.5&sort_by=vote_average.desc&page=1`
      );
      const data = await res.json();
      recommendations.push(...(data.results || []).slice(0, 6));
    } catch (error) {
      if (import.meta.env.DEV) console.error(`Error fetching decade ${decade}:`, error);
    }
  }
  const unique = Array.from(new Map(recommendations.map((m) => [m.id, m])).values());
  return unique
    .filter((m) => m.poster_path && !existingTmdbIds.has(m.id))
    .slice(0, 12);
};

export const getHiddenGems = async (
  genreNames: string[],
  existingTmdbIds: Set<number>
): Promise<any[]> => {
  const genreIds = genreNames.map((n) => TMDB_GENRE_MAP[n]).filter(Boolean);
  if (genreIds.length === 0) return [];
  const key = `gems:${genreIds.join(',')}`;
  const cached = getCachedData<any[]>(key);
  if (cached) return cached.filter((m) => !existingTmdbIds.has(m.id));
  try {
    const res = await fetch(
      `${TMDB_BASE_URL}/discover/movie?api_key=${TMDB_API_KEY}&language=fr-FR` +
        `&with_genres=${genreIds.join(',')}` +
        `&vote_average.gte=7.5&vote_count.gte=100&vote_count.lte=5000` +
        `&sort_by=vote_average.desc&page=1`
    );
    const data = await res.json();
    const results = (data.results || []).filter((m: any) => m.poster_path);
    setCachedData(key, results);
    return results.filter((m: any) => !existingTmdbIds.has(m.id)).slice(0, 12);
  } catch (error) {
    if (import.meta.env.DEV) console.error('Error fetching hidden gems:', error);
    return [];
  }
};

/**
 * Recherche d'un film importé (Letterboxd, calendrier de l'avent).
 * `strict` : une panne réseau ou une réponse en erreur lève une exception au
 * lieu de renvoyer `null`, pour ne pas la confondre avec « film introuvable ».
 */
export async function searchMovieForImport(
  title: string,
  year?: string,
  { strict = false }: { strict?: boolean } = {},
): Promise<MovieFormData | null> {
  const search = async (withYear: boolean) => {
    let url = `${TMDB_BASE_URL}/search/movie?api_key=${TMDB_API_KEY}&query=${encodeURIComponent(title)}&language=fr-FR`;
    if (withYear && year) url += `&year=${year}`;
    const res = await fetch(url);
    if (!res.ok) throw new TmdbHttpError(res.status);
    return res.json();
  };
  try {
    let data = await search(true);
    // Nouvel essai sans l'année si rien ne sort
    if (!data.results?.length && year) data = await search(false);
    if (!data.results?.length) return null;
    const details = await getMovieDetailsForAdd(data.results[0].id);
    // La fiche a échoué alors que la recherche a répondu : souvent un 429, à retenter.
    if (!details && strict) throw new TmdbHttpError(429);
    return details;
  } catch (err) {
    if (strict) throw err;
    return null;
  }
}

export const getSharedMovieDetails = async (tmdbId: number): Promise<{
  synopsis?: string;
  runtime?: number;
  genres?: string[];
  actors?: string;
  trailer_key?: string;
  tmdb_rating?: number;
}> => {
  try {
    const res = await fetch(
      `${TMDB_BASE_URL}/movie/${tmdbId}?api_key=${TMDB_API_KEY}&append_to_response=credits,videos&language=fr-FR`
    );
    const data = await res.json();
    const trailer = data.videos?.results?.find(
      (v: any) => v.type === 'Trailer' && v.site === 'YouTube'
    );
    return {
      synopsis: data.overview || undefined,
      runtime: data.runtime || undefined,
      genres: data.genres?.map((g: any) => g.name) || undefined,
      actors: data.credits?.cast?.slice(0, 5).map((a: any) => a.name).join(', ') || undefined,
      trailer_key: trailer?.key || undefined,
      tmdb_rating: data.vote_average || undefined,
    };
  } catch (error) {
    if (import.meta.env.DEV) console.error('Error fetching shared movie details:', error);
    return {};
  }
};

// ===============================================
// SORTIES EN SALLE
// ===============================================

export interface TheatreRelease {
  id: number;
  title: string;
  posterPath: string | null;
  releaseDate: string;
  overview: string;
  voteAverage: number;
  genreIds: number[];
  popularity?: number;
  /** Image large du film, pour un décor plein écran. */
  backdropPath?: string | null;
  /** Titre d'origine : UGC programme parfois sous celui-ci. */
  originalTitle?: string;
}

export interface TheatreReleases {
  thisWeek: TheatreRelease[];
  upcoming: TheatreRelease[];
}

const RELEASES_CACHE_KEY = 'bitter_theatre_releases_v5';
/** Les sorties changent une fois par semaine : rappeler TMDB plus souvent ne sert à rien. */
const RELEASES_TTL_MS = 6 * 60 * 60 * 1000;

const isoDay = (date: Date) => date.toISOString().split('T')[0];

/**
 * Une reprise porte la date de sa sortie d'origine, pas celle de sa ressortie.
 *
 * TMDB renvoie Matrix, Alien ou 2001 dans la fenêtre parce qu'ils ont bien une
 * sortie en salle française récente. Affichés au milieu des nouveautés avec leur
 * année d'origine, ils donnent l'impression d'une liste cassée. On les écarte
 * plutôt que de les expliquer.
 */
const isRecent = (film: TheatreRelease, from: Date) => {
  const year = Number((film.releaseDate || '').slice(0, 4));
  if (!Number.isFinite(year)) return false;
  return year >= from.getFullYear() - 1;
};

const toRelease = (row: any): TheatreRelease => ({
  id: row.id,
  title: row.title,
  posterPath: row.poster_path ?? null,
  releaseDate: row.release_date || '',
  overview: row.overview || '',
  voteAverage: row.vote_average || 0,
  genreIds: row.genre_ids || [],
  popularity: Number(row.popularity) || 0,
  backdropPath: row.backdrop_path ?? null,
  originalTitle: row.original_title || undefined,
});

const fetchWindow = async (
  region: string,
  gte: string,
  lte: string,
  language = 'fr-FR'
): Promise<TheatreRelease[]> => {
  // Trois choix qui décident entièrement de la pertinence de la liste :
  //
  // `release_date` et non `primary_release_date`. Le second est la date de première
  // MONDIALE : filtrer dessus écarte tous les films étrangers qui sortent en France
  // cette semaine, et ne laisse que ceux dont la première mondiale tombe dans la
  // fenêtre, c'est-à-dire surtout de petites productions locales. Couplé à `region`,
  // `release_date` donne bien la date de sortie française.
  //
  // `popularity.desc` et non un tri par date. TMDB publie des centaines de sorties
  // par semaine, documentaires et reprises comprises ; sans hiérarchie, la liste est
  // un inventaire, pas une sélection. La popularité vaut aussi pour un film sans
  // aucune note, elle vient des consultations et pas des votes.
  //
  // `with_runtime.gte=60` écarte les courts métrages, qui ne sortent pas en salle
  // au sens où l'entend quelqu'un qui cherche quoi aller voir.
  const url =
    `${TMDB_BASE_URL}/discover/movie?api_key=${TMDB_API_KEY}&language=${language}` +
    `&region=${region}&with_release_type=2|3` +
    `&release_date.gte=${gte}&release_date.lte=${lte}` +
    `&sort_by=popularity.desc&with_runtime.gte=60&page=1`;

  const res = await fetch(url);
  if (!res.ok) throw new Error(`TMDB ${res.status}`);
  const data = await res.json();
  return (data.results || []).map(toRelease);
};


/**
 * Date de sortie dans le pays, et non date de première mondiale.
 *
 * `discover` renvoie `release_date`, qui est la date de première MONDIALE : Matrix
 * y apparaît en 1999 alors qu'il ressort en salle cette semaine. La date qui compte
 * pour quelqu'un qui cherche quoi aller voir n'est disponible que par cet appel,
 * un par film. Le coût est acceptable parce qu'il n'a lieu qu'au renouvellement du
 * cache, soit toutes les six heures au plus.
 *
 * Type 3 est la sortie en salle, type 2 la première limitée. On préfère la première.
 */
export const fetchLocalReleaseDate = async (
  movieId: number,
  region: string
): Promise<string | null> => {
  const key = `bitter_release_date_v1_${region}_${movieId}`;
  try {
    const cached = JSON.parse(localStorage.getItem(key) || 'null');
    if (cached && Date.now() - cached.at < RELEASES_TTL_MS) return cached.date;
  } catch { /* Un cache refusé ne bloque pas la recherche. */ }
  try {
    const res = await fetch(
      `${TMDB_BASE_URL}/movie/${movieId}/release_dates?api_key=${TMDB_API_KEY}`
    );
    if (!res.ok) return null;
    const data = await res.json();
    const country = (data.results || []).find((r: any) => r.iso_3166_1 === region);
    const dates: any[] = country?.release_dates || [];
    const firstOfType = (type: number) => dates.filter((d) => d.type === type && /^\d{4}-\d{2}-\d{2}/.test(d.release_date)).map((d) => d.release_date.slice(0, 10)).sort()[0];
    const date = firstOfType(3) ?? firstOfType(2) ?? null;
    try { localStorage.setItem(key, JSON.stringify({ at: Date.now(), date })); } catch { /* La date fraîche reste utilisable. */ }
    return date;
  } catch {
    return null;
  }
};

/** Remplace la date mondiale par la date locale, quand celle-ci existe. */
const withLocalDates = async (
  films: TheatreRelease[],
  region: string
): Promise<TheatreRelease[]> => {
  const dates = await Promise.all(films.map((f) => fetchLocalReleaseDate(f.id, region)));
  return films.map((film, i) => (dates[i] ? { ...film, releaseDate: dates[i] as string } : film));
};

/**
 * Sorties de la semaine et sorties à venir, pour une région donnée.
 *
 * `now_playing` et `upcoming` de TMDB seraient plus courts à écrire, mais ils sont
 * flous : `upcoming` contient des films déjà sortis ailleurs, et le résultat bouge
 * d'un jour à l'autre sans raison. `discover` avec une fenêtre de dates explicite
 * donne une liste stable, dont on peut expliquer le contenu.
 */
export const getTheatreReleases = async (
  region: string,
  { force = false, horizonDays = 45, language = 'fr-FR' }: { force?: boolean; horizonDays?: number; language?: string } = {}
): Promise<TheatreReleases> => {
  const cacheKey = `${RELEASES_CACHE_KEY}_${region}_${horizonDays}_${language}`;

  if (!force) {
    try {
      const cached = JSON.parse(localStorage.getItem(cacheKey) || 'null');
      if (cached && Date.now() - cached.at < RELEASES_TTL_MS) {
        return cached.data as TheatreReleases;
      }
    } catch {
      // Un cache illisible n'est pas une erreur : on le remplace.
    }
  }

  const today = new Date();
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const horizon = new Date(today);
  horizon.setDate(horizon.getDate() + horizonDays);

  /**
   * Cinq semaines et non une.
   *
   * « Au cinéma » veut dire ce qu'on peut aller voir ce soir, pas ce qui est sorti
   * mercredi. Une semaine française compte une dizaine de sorties dont deux ou trois
   * notables : la liste était juste, et vide de sens. Sur cinq semaines, un film reste
   * à l'affiche, et la sélection ressemble enfin à un programme.
   */
  const showingSince = new Date(today);
  showingSince.setDate(showingSince.getDate() - 35);

  const [thisWeek, upcoming] = await Promise.all([
    fetchWindow(region, isoDay(showingSince), isoDay(today), language),
    fetchWindow(region, isoDay(horizonDays === 90 ? today : tomorrow), isoDay(horizon), language),
  ]);

  const showing = thisWeek.filter((f) => isRecent(f, today)).slice(0, 12);
  const soon = upcoming.filter((f) => isRecent(f, today)).slice(0, 20);

  // Les dates locales ne sont demandées que pour les films réellement affichés :
  // les récupérer avant le découpage multiplierait les appels par cinq pour rien.
  const [showingDated, soonDated] = await Promise.all([
    withLocalDates(showing, region),
    withLocalDates(soon, region),
  ]);

  const data: TheatreReleases = {
    // La popularité décide de ce qui entre dans la liste, la date de l'ordre dans
    // lequel on la lit : à venir, on veut savoir ce qui arrive en premier.
    // Triée par date de sortie décroissante : le plus récemment sorti d'abord,
    // c'est celui qu'on a le plus de chances de ne pas avoir encore vu.
    thisWeek: [...showingDated].sort((a, b) => b.releaseDate.localeCompare(a.releaseDate)),
    upcoming: [...soonDated].sort((a, b) => a.releaseDate.localeCompare(b.releaseDate)),
  };

  try {
    localStorage.setItem(cacheKey, JSON.stringify({ at: Date.now(), data }));
  } catch {
    // Stockage plein ou refusé : on sert la donnée fraîche sans la mémoriser.
  }

  return data;
};

/**
 * Une affiche sans texte du film, en grand, pour les affiches « Mon année » :
 * le titre du film ne se bat pas avec le nôtre. TMDB les range sous la langue
 * nulle. Null quand il n'y en a pas, l'appelant retombe sur l'affiche habituelle.
 */
export const fetchTextlessPoster = async (tmdbId: number): Promise<string | null> => {
  const key = `textless-poster:${tmdbId}`;
  const cached = getCachedData<string>(key);
  if (cached !== null) return cached || null;
  try {
    const res = await fetch(
      `${TMDB_BASE_URL}/movie/${tmdbId}/images?api_key=${TMDB_API_KEY}&include_image_language=null`
    );
    if (!res.ok) return null;
    const data = await res.json();
    const posters: { file_path: string; iso_639_1: string | null; vote_average: number }[] = data.posters || [];
    const best = posters.filter((p) => !p.iso_639_1).sort((a, b) => b.vote_average - a.vote_average)[0];
    const url = best ? `https://image.tmdb.org/t/p/w1280${best.file_path}` : '';
    setCachedData(key, url);
    return url || null;
  } catch {
    return null;
  }
};

export interface YearPick {
  id: number;
  title: string;
  poster: string;
}

/**
 * Les films les plus vus de l'année au cinéma en France, pour « Tu as vu quoi en
 * 2026 ? ». La première mondiale est bornée aussi : sans cela, les ressorties
 * (Matrix, La La Land) se glissent parmi les films de l'année.
 */
export const fetchYearPicks = async (year: number, language: string): Promise<YearPick[]> => {
  const key = `year-picks:${year}:${language}`;
  const cached = getCachedData<YearPick[]>(key);
  if (cached) return cached;
  const page = async (n: number): Promise<any[]> => {
    const res = await fetch(
      `${TMDB_BASE_URL}/discover/movie?api_key=${TMDB_API_KEY}&language=${language}&region=FR&with_release_type=2|3` +
        `&release_date.gte=${year}-01-01&release_date.lte=${year}-12-31&primary_release_date.gte=${year - 1}-01-01` +
        `&with_runtime.gte=40&sort_by=revenue.desc&page=${n}`,
      { signal: AbortSignal.timeout(8000) }
    );
    return res.ok ? (await res.json()).results || [] : [];
  };
  try {
    const rows = (await Promise.all([page(1), page(2), page(3)])).flat();
    const list = [...new Map(rows.filter((m) => m.poster_path).map((m) => [m.id, { id: m.id, title: m.title, poster: m.poster_path }])).values()] as YearPick[];
    if (list.length) setCachedData(key, list);
    return list;
  } catch {
    return [];
  }
};

/**
 * La même affiche sans texte, pour une série : elle remplit les écrans « Tu en
 * es où ? » et la note, où un titre imprimé se battrait avec la question.
 */
export const fetchTextlessSeriesPoster = async (tmdbId: number): Promise<string | null> => {
  const key = `textless-tv-poster:${tmdbId}`;
  const cached = getCachedData<string>(key);
  if (cached !== null) return cached || null;
  try {
    const res = await fetch(
      `${TMDB_BASE_URL}/tv/${tmdbId}/images?api_key=${TMDB_API_KEY}&include_image_language=null`,
      { signal: AbortSignal.timeout(6000) }
    );
    if (!res.ok) return null;
    const data = await res.json();
    const posters: { file_path: string; iso_639_1: string | null; vote_average: number }[] = data.posters || [];
    const best = posters.filter((p) => !p.iso_639_1).sort((a, b) => b.vote_average - a.vote_average)[0];
    const url = best ? `${TMDB_IMAGE_URL}${best.file_path}` : '';
    setCachedData(key, url);
    return url || null;
  } catch {
    return null;
  }
};

/**
 * Toutes les dates de sortie françaises d'un film : sorties en salle (type 3)
 * et premières limitées (type 2). Une ressortie a deux dates en salle, une
 * sortie restreinte n'a parfois que la seconde.
 */
export const fetchFrReleaseDates = async (movieId: number, region = 'FR'): Promise<FrReleaseDates | null> => {
  const key = `bitter_release_dates_v1_${region}_${movieId}`;
  try {
    const cached = JSON.parse(localStorage.getItem(key) || 'null');
    if (cached && Date.now() - cached.at < RELEASES_TTL_MS) return cached.dates;
  } catch { /* Un cache refusé ne bloque pas la recherche. */ }
  try {
    const res = await fetch(`${TMDB_BASE_URL}/movie/${movieId}/release_dates?api_key=${TMDB_API_KEY}`);
    if (!res.ok) return null;
    const data = await res.json();
    const country = (data.results || []).find((r: any) => r.iso_3166_1 === region);
    const list: any[] = country?.release_dates || [];
    const ofType = (type: number) =>
      [...new Set(list.filter((d) => d.type === type && /^\d{4}-\d{2}-\d{2}/.test(d.release_date)).map((d) => String(d.release_date).slice(0, 10)))].sort();
    const dates: FrReleaseDates = { theatrical: ofType(3), limited: ofType(2) };
    try { localStorage.setItem(key, JSON.stringify({ at: Date.now(), dates })); } catch { /* La date fraîche reste utilisable. */ }
    return dates;
  } catch {
    return null;
  }
};

const CINEMA_WEEK_CACHE_KEY = 'bitter_cinema_week_v1';

/**
 * « Sortis mercredi » et « Toujours à l'affiche » : la semaine de cinéma en
 * cours et les cinq précédentes, d'après les vraies dates de sortie en salle
 * françaises (voir utils/cinemaWeek).
 */
export const getCinemaWeek = async (
  { force = false, language = 'fr-FR', region = 'FR' }: { force?: boolean; language?: string; region?: string } = {}
): Promise<CinemaWeek<TheatreRelease>> => {
  const today = parisToday();
  const cacheKey = `${CINEMA_WEEK_CACHE_KEY}_${region}_${language}`;
  if (!force) {
    try {
      const cached = JSON.parse(localStorage.getItem(cacheKey) || 'null');
      if (cached && cached.today === today && Date.now() - cached.at < RELEASES_TTL_MS) return cached.data;
    } catch { /* Un cache illisible se remplace. */ }
  }
  const weekStart = cinemaWeekStart(today);
  const from = shiftIso(weekStart, -7 * STILL_SHOWING_WEEKS);
  const to = shiftIso(weekStart, 6);
  const page = async (gte: string, lte: string, n: number) => {
    const res = await fetch(
      `${TMDB_BASE_URL}/discover/movie?api_key=${TMDB_API_KEY}&language=${language}` +
        `&region=${region}&with_release_type=2|3&release_date.gte=${gte}&release_date.lte=${lte}` +
        `&sort_by=popularity.desc&with_runtime.gte=60&page=${n}`
    );
    if (!res.ok) throw new Error(`TMDB ${res.status}`);
    return ((await res.json()).results || []).map(toRelease) as TheatreRelease[];
  };
  // La semaine en cours a sa propre requête : sur six semaines, les petites
  // sorties du mercredi passeraient sous les 40 films les plus consultés.
  const films = (
    await Promise.all([page(weekStart, to, 1), page(from, shiftIso(weekStart, -1), 1), page(from, shiftIso(weekStart, -1), 2)])
  )
    .flat()
    .filter((film) => film.posterPath);
  const dates = new Map<number, FrReleaseDates | null>();
  for (let i = 0; i < films.length; i += 8) {
    await Promise.all(films.slice(i, i + 8).map(async (film) => dates.set(film.id, await fetchFrReleaseDates(film.id, region))));
  }
  const data = buildCinemaWeek(films, (id) => dates.get(id), today);
  try { localStorage.setItem(cacheKey, JSON.stringify({ at: Date.now(), today, data })); } catch { /* Le résultat reste utilisable. */ }
  return data;
};
