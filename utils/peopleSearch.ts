import { normalize, personMatches } from './filmPicker';

/**
 * Chercher un film par les gens qui le font : quelles personnes proposer sous la
 * barre de recherche, laquelle ouvrir d'office, et quels titres lui attribuer.
 */

export interface PersonHit {
  id: number;
  name: string;
  profile_path: string | null;
  known_for_department?: string;
  popularity: number;
}

export interface CreditItem {
  id: number;
  title?: string;
  name?: string;
  poster_path: string;
  backdrop_path: string;
  vote_average: number;
  vote_count?: number;
  release_date?: string;
  first_air_date?: string;
  popularity: number;
  genre_ids: number[];
  overview: string;
  adult?: boolean;
  character?: string;
  job?: string;
}

export interface Filmography {
  directed: CreditItem[];
  acted: CreditItem[];
}

const words = (text: string) => normalize(text).split(' ').filter(Boolean);
const isFullName = (name: string, query: string) => normalize(name) === normalize(query) && words(name).length >= 2;

/** Derrière la caméra. TMDB range les créateurs de séries (Vince Gilligan) parmi les scénaristes. */
export const isMaker = (p: PersonHit, mediaType: 'movie' | 'tv') =>
  p.known_for_department === 'Directing' || (mediaType === 'tv' && p.known_for_department === 'Writing');

/**
 * Acteurs et réalisateurs dont le nom répond à la recherche, les plus connus
 * d'abord. TMDB compte des centaines d'homonymes sans filmographie (« Joker »,
 * « Alien ») : sous ce seuil, il faut avoir tapé le nom entier.
 */
export function matchPeople(results: PersonHit[], query: string, mediaType: 'movie' | 'tv' = 'movie', max = 6): PersonHit[] {
  return results
    .filter(
      (p) =>
        (p.known_for_department === 'Acting' || isMaker(p, mediaType)) &&
        personMatches(p.name, query) &&
        (p.popularity >= 1 || isFullName(p.name, query))
    )
    .sort((a, b) => b.popularity - a.popularity)
    .slice(0, max);
}

/**
 * La personne à ouvrir sans attendre un geste : on a tapé son nom entier ou son
 * nom de famille, et aucun titre trouvé n'est plus connu qu'elle. « Nolan » ouvre
 * Christopher Nolan ; « Carrie » ou « Rocky » restent des films.
 */
export function autoPerson(people: PersonHit[], titles: { popularity?: number }[], query: string): PersonHit | null {
  const top = people[0];
  if (!top) return null;
  if (titles.length === 0) return top;
  const typed = words(query);
  const name = words(top.name);
  const isSurname = typed.length === 1 && name.length >= 2 && name[name.length - 1] === typed[0];
  if (!isSurname && !isFullName(top.name, query)) return null;
  return top.popularity > Math.max(...titles.map((t) => t.popularity ?? 0)) ? top : null;
}

const DOCUMENTARY = 99;
/** Journaux et talk-shows : on y passe en invité, on n'y joue pas. */
const GUEST_GENRES = [10763, 10767];
const AS_SELF = /\b(self|himself|herself|lui-même|elle-même)(?!\p{L})|archive footage|images d'archives/iu;

const isRole = (c: CreditItem) => {
  const character = c.character?.trim() ?? '';
  // Une silhouette non créditée (Eastwood dans « American Sniper ») n'est pas un rôle.
  if (AS_SELF.test(character) || /uncredited|non crédité/i.test(character)) return false;
  if (c.genre_ids?.some((g) => GUEST_GENRES.includes(g))) return false;
  return character !== '' || !c.genre_ids?.includes(DOCUMENTARY);
};

/** Une fois chacun, avec affiche, les plus vus d'abord. */
const tidy = (list: CreditItem[]): CreditItem[] =>
  Array.from(new Map(list.filter((c) => c.poster_path && !c.adult).map((c) => [c.id, c])).values()).sort(
    (a, b) => (b.vote_count ?? 0) - (a.vote_count ?? 0) || (b.popularity ?? 0) - (a.popularity ?? 0)
  );

/** Côté séries, qui l'a créée compte autant que qui en a réalisé un épisode. */
export function buildFilmography(
  credits: { cast?: CreditItem[]; crew?: CreditItem[] },
  mediaType: 'movie' | 'tv'
): Filmography {
  const jobs = mediaType === 'tv' ? ['Creator', 'Director'] : ['Director'];
  return {
    directed: tidy((credits.crew ?? []).filter((c) => jobs.includes(c.job ?? ''))),
    acted: tidy((credits.cast ?? []).filter(isRole)),
  };
}
