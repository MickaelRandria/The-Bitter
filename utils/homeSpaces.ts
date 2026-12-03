/**
 * La ligne des espaces sur l'accueil : pliée, elle résume (« 4 espaces · 2
 * t'attendent ») ; dépliée, elle montre une carte par espace. Le choix plié /
 * déplié est gardé d'une visite à l'autre, plié par défaut.
 */

export const HOME_SPACES_OPEN_KEY = 'bitter_home_spaces_open';

export interface SpacesSummary {
  /** Nombre d'espaces. */
  total: number;
  /** Espaces où au moins une demande t'attend. */
  waiting: number;
}

export function summarizeSpaces<T>(spaces: T[], pendingOf: (space: T) => number): SpacesSummary {
  return { total: spaces.length, waiting: spaces.filter((s) => pendingOf(s) > 0).length };
}

/** Ceux qui t'attendent d'abord (le plus de demandes en tête), l'ordre d'origine sinon. */
export function sortSpaces<T>(spaces: T[], pendingOf: (space: T) => number): T[] {
  return spaces
    .map((space, index) => ({ space, index, pending: pendingOf(space) }))
    .sort((a, b) => b.pending - a.pending || a.index - b.index)
    .map((e) => e.space);
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;

export function readSpacesOpen(store: Store | undefined): boolean {
  try {
    return store?.getItem(HOME_SPACES_OPEN_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeSpacesOpen(store: Store | undefined, open: boolean): void {
  try {
    store?.setItem(HOME_SPACES_OPEN_KEY, open ? '1' : '0');
  } catch {
    /* stockage indisponible : le choix vaut pour la visite. */
  }
}
