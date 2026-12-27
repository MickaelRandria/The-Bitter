import { TvEpisodeEntry, TvProgress } from '../types';
import { EpisodePosition, SeasonShape, furthestPosition } from './upNext';
import { episodeKey } from './tvProgress';
import { progressFromLastSeen } from './episodeCompanion';

/**
 * Quoi demander, et quand : le rythme appartient à la série, pas à la personne.
 *
 * Un épisode par semaine se note à sa sortie. Une saison déjà sortie se regarde
 * en rafale : on n'y demande qu'une place, et une note une fois la saison finie.
 * Rien n'est à régler : les dates de diffusion et les gestes suffisent.
 */
export type SeriesAsk = 'episode' | 'place';

interface DatedEpisode {
  episodeNumber: number;
  airDate?: string;
}

const DAY = 86_400_000;
/** Une saison dont le dernier épisode vient de sortir se note encore à l'épisode. */
const FINALE_GRACE_DAYS = 14;
/** Au-delà de deux épisodes d'avance, la personne rattrape : elle n'est plus au rythme de la diffusion. */
const MAX_BEHIND = 2;
/** Deux notes passées de suite : on ne la demande plus pour cette série. */
export const MAX_NOTE_SKIPS = 2;

/** La saison sort-elle au fil des semaines, en ce moment ? */
export function isAiring(episodes: DatedEpisode[], today: string): boolean {
  const dates = episodes.flatMap((e) => (e.episodeNumber > 0 && e.airDate ? [e.airDate] : [])).sort();
  // Tout sorti le même jour : une saison à enchaîner, même toute neuve.
  if (new Set(dates).size < 2) return false;
  const last = dates[dates.length - 1];
  return last >= today || (Date.parse(today) - Date.parse(last)) / DAY <= FINALE_GRACE_DAYS;
}

/** La personne note-t-elle d'elle-même ses épisodes ? Ses deux derniers gestes le disent. */
export function ratesEpisodes(progress: TvProgress | undefined, season: number): boolean {
  const latest = Object.values<TvEpisodeEntry>(progress?.episodes ?? {})
    .filter((e) => e.seasonNumber === season && e.watched)
    .sort((a, b) => b.updatedAt - a.updatedAt || b.episodeNumber - a.episodeNumber)
    .slice(0, 2);
  return latest.length === 2 && latest.every((e) => e.rating != null);
}

/** La note d'épisode est-elle encore proposée pour cette série ? */
export const asksEpisodeRating = (progress: TvProgress | undefined) =>
  (progress?.noteSkips ?? 0) < MAX_NOTE_SKIPS;

export function seriesAsk(
  episodes: DatedEpisode[],
  next: EpisodePosition,
  progress: TvProgress | undefined,
  today: string
): SeriesAsk {
  const waiting = episodes.filter(
    (e) => e.episodeNumber >= next.episode && e.airDate != null && e.airDate <= today
  ).length;
  if (isAiring(episodes, today) && waiting <= MAX_BEHIND) return 'episode';
  return ratesEpisodes(progress, next.season) ? 'episode' : 'place';
}

/**
 * « J'ai vu jusqu'ici » : la réponse fait foi, dans les deux sens.
 *
 * Les épisodes d'avant se cochent, sans date : on ne sait pas quand ils ont été
 * vus. Ceux d'après se décochent, sans quoi reculer ne ferait rien, puisque
 * `furthestPosition` retient toujours le point le plus avancé. Notes, avis et
 * réactions sont gardés dans tous les cas.
 */
export function placeProgress(
  progress: TvProgress | undefined,
  lastSeen: EpisodePosition | null,
  seasons: SeasonShape[],
  options: { ended: boolean; now?: number }
): TvProgress {
  const now = options.now ?? Date.now();
  const isSeen = (season: number, episode: number) =>
    lastSeen != null &&
    (season < lastSeen.season || (season === lastSeen.season && episode <= lastSeen.episode));

  const episodes: Record<string, TvEpisodeEntry> = {};
  for (const [key, entry] of Object.entries(progress?.episodes ?? {})) {
    const seen = isSeen(entry.seasonNumber, entry.episodeNumber);
    episodes[key] =
      entry.seasonNumber <= 0 || entry.watched === seen
        ? entry
        : { ...entry, watched: seen, watchedAt: undefined, updatedAt: now };
  }

  // Les épisodes spéciaux (saison 0) ne font pas partie de la place.
  const complete = new Set((progress?.seasonsWatched ?? []).filter((n) => n <= 0));
  for (const { seasonNumber, episodeCount } of seasons) {
    if (!lastSeen || seasonNumber <= 0 || episodeCount <= 0 || seasonNumber > lastSeen.season) continue;
    if (seasonNumber < lastSeen.season || lastSeen.episode >= episodeCount) {
      complete.add(seasonNumber);
      continue;
    }
    for (let n = 1; n <= lastSeen.episode; n++) {
      episodes[episodeKey(seasonNumber, n)] ??= {
        seasonNumber,
        episodeNumber: n,
        watched: true,
        updatedAt: now,
      };
    }
  }

  const base: TvProgress = {
    ...progress,
    state: 'watching',
    episodes,
    seasonsWatched: [...complete].sort((a, b) => a - b),
    lastSeason: undefined,
    lastEpisode: undefined,
    updatedAt: now,
  };
  return progressFromLastSeen(base, lastSeen, seasons, { ended: options.ended, now });
}

/** La place de départ du curseur : la dernière connue, ou le tout début. */
export function startingPlace(progress: TvProgress | undefined, seasons: SeasonShape[]): EpisodePosition {
  const regular = seasons
    .filter((s) => s.seasonNumber > 0 && s.episodeCount > 0)
    .sort((a, b) => a.seasonNumber - b.seasonNumber);
  const furthest = furthestPosition(progress, regular);
  if (!furthest) return { season: regular[0]?.seasonNumber ?? 1, episode: 0 };
  const season = regular.find((s) => s.seasonNumber === furthest.season);
  const following = regular.find((s) => s.seasonNumber > furthest.season);
  return season && furthest.episode >= season.episodeCount && following
    ? { season: following.seasonNumber, episode: 0 }
    : furthest;
}
