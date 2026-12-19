/**
 * Logique pure de l'import Letterboxd : reconnaître les fichiers de l'export,
 * les fusionner film par film, puis décider ce qui peut être écrit sans abîmer
 * ce que la personne a déjà dans The Bitter.
 *
 * Aucune lecture de réseau ni de stockage ici : le composant `LetterboxdImport`
 * s'en charge, ce module se teste seul (`tests/letterboxdImport.test.mjs`).
 */

export type LetterboxdFileType = 'ratings' | 'reviews' | 'diary' | 'watched' | 'watchlist' | 'unknown';

export type ImportStatus = 'watched' | 'watchlist';

export interface LetterboxdFile {
  name: string;
  rows: Record<string, string>[];
}

export interface MergedLetterboxdRow {
  /** Titre + année normalisés : la seule clé commune à tous les fichiers. */
  key: string;
  name: string;
  year: string;
  status: ImportStatus;
  /** Note Letterboxd brute (0,5 à 5), vide si le film n'est pas noté. */
  rating: string;
  /** Texte de la critique écrite sur Letterboxd. */
  review: string;
  /** Date de visionnage (journal) ou, à défaut, date d'enregistrement. AAAA-MM-JJ. */
  watchedDate: string;
}

/**
 * Le nom du fichier passe avant les colonnes : `watchlist.csv` et `watched.csv`
 * ont exactement les mêmes colonnes (Date, Name, Year, Letterboxd URI). Les
 * reconnaître aux colonnes seules faisait arriver la watchlist en « vus ».
 */
export function detectLetterboxdFile(fileName: string, rows: Record<string, string>[]): LetterboxdFileType {
  const base = (fileName.split(/[\\/]/).pop() || '').toLowerCase();
  if (/^watchlist\b/.test(base)) return 'watchlist';
  if (/^ratings\b/.test(base)) return 'ratings';
  if (/^reviews\b/.test(base)) return 'reviews';
  if (/^diary\b/.test(base)) return 'diary';
  if (/^watched\b/.test(base)) return 'watched';

  // Fichier renommé : on ne devine que ce que les colonnes disent sans ambiguïté.
  if (!rows.length) return 'unknown';
  const cols = Object.keys(rows[0]);
  if (!cols.includes('Name')) return 'unknown';
  if (cols.includes('Review')) return 'reviews';
  if (cols.includes('Watched Date')) return 'diary';
  if (cols.includes('Rating')) return 'ratings';
  // Name/Year/Date seuls : watched ou watchlist, impossible de trancher.
  return 'unknown';
}

export function letterboxdKey(name: string, year: string): string {
  const title = name
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
  return `${title}::${year.trim()}`;
}

/** Ordre de confiance pour la note : la note actuelle du film d'abord. */
const RATING_PRIORITY: LetterboxdFileType[] = ['ratings', 'diary', 'reviews', 'watched'];

/**
 * Fusionne les fichiers par titre + année. L'adresse Letterboxd n'est pas une
 * bonne clé : dans `reviews.csv` et `diary.csv` elle désigne l'entrée de journal,
 * dans `ratings.csv` le film, donc un même film donnait deux lignes.
 *
 * Un film présent dans un fichier « vu » ne reste jamais en watchlist.
 */
export function mergeLetterboxdFiles(files: { type: LetterboxdFileType; rows: Record<string, string>[] }[]): MergedLetterboxdRow[] {
  const map = new Map<string, MergedLetterboxdRow & { ratingRank: number; realDate: boolean }>();

  for (const { type, rows } of files) {
    if (type === 'unknown') continue;
    const isWatchlist = type === 'watchlist';
    const rank = isWatchlist ? Infinity : RATING_PRIORITY.indexOf(type);

    for (const row of rows) {
      const name = row.Name?.trim() || '';
      if (!name) continue;
      const year = row.Year?.trim() || '';
      const key = letterboxdKey(name, year);
      const rating = isWatchlist ? '' : row.Rating?.trim() || '';
      const review = isWatchlist ? '' : row.Review?.trim() || '';
      const realDate = isWatchlist ? '' : row['Watched Date']?.trim() || '';
      const watchedDate = isWatchlist ? '' : realDate || row.Date?.trim() || '';

      const existing = map.get(key);
      if (!existing) {
        map.set(key, {
          key,
          name,
          year,
          status: isWatchlist ? 'watchlist' : 'watched',
          rating,
          review,
          watchedDate,
          ratingRank: rating ? rank : Infinity,
          realDate: !!realDate,
        });
        continue;
      }

      if (!isWatchlist) existing.status = 'watched';
      if (rating && rank < existing.ratingRank) {
        existing.rating = rating;
        existing.ratingRank = rank;
      }
      if (review && !existing.review) existing.review = review;
      // Une vraie date de visionnage (journal, critiques) passe avant la date
      // d'enregistrement de ratings.csv ; entre deux du même genre, la plus récente.
      if (realDate && (!existing.realDate || realDate > existing.watchedDate)) {
        existing.watchedDate = realDate;
        existing.realDate = true;
      } else if (!realDate && !existing.realDate && watchedDate > existing.watchedDate) {
        existing.watchedDate = watchedDate;
      }
    }
  }

  return Array.from(map.values()).map(({ ratingRank: _rank, realDate: _real, ...row }) => row);
}

/** Note Letterboxd (0,5 à 5) convertie sur 10, `null` si absente. */
export function convertLetterboxdRating(value: string): number | null {
  const v = parseFloat(value);
  if (!value || Number.isNaN(v) || v <= 0) return null;
  return Math.round(v * 2);
}

/**
 * Deux titres Letterboxd différents peuvent mener au même film TMDB (titre
 * original et titre traduit, par exemple). Une seule ligne par `tmdbId` part
 * vers la base : deux lignes de même clé dans un même upsert font échouer
 * toute la requête.
 */
export function dedupeByTmdbId<T extends { tmdbId: number; row: MergedLetterboxdRow }>(items: T[]): T[] {
  const byId = new Map<number, T>();
  for (const item of items) {
    const kept = byId.get(item.tmdbId);
    if (!kept) {
      byId.set(item.tmdbId, { ...item, row: { ...item.row } });
      continue;
    }
    const a = kept.row;
    const b = item.row;
    if (b.status === 'watched') a.status = 'watched';
    if (!a.rating && b.rating) a.rating = b.rating;
    if (!a.review && b.review) a.review = b.review;
    if (b.watchedDate > a.watchedDate) a.watchedDate = b.watchedDate;
  }
  return Array.from(byId.values());
}

export type ImportAction = 'insert' | 'promote' | 'skip';

/**
 * Ce qu'on a le droit de faire d'un film importé, selon ce que la personne a
 * déjà pour ce film :
 * - rien → on l'ajoute ;
 * - déjà vu → on ne touche à rien (notes, avis et date restent les siens) ;
 * - à voir chez nous, vu sur Letterboxd → il passe en vu ;
 * - importé en watchlist alors qu'il existe déjà → rien.
 */
export function importActionFor(existing: ImportStatus | undefined, incoming: ImportStatus): ImportAction {
  if (!existing) return 'insert';
  if (existing === 'watchlist' && incoming === 'watched') return 'promote';
  return 'skip';
}

/**
 * Applique l'import à la collection locale avec les mêmes règles que la base.
 * `imported` porte des films complets ; renvoie la nouvelle liste et le nombre
 * de films ajoutés ou passés en vus.
 */
export function applyImportToCollection<M extends { tmdbId?: number; status: ImportStatus }>(
  current: M[],
  imported: M[],
): { movies: M[]; changed: number } {
  const statusById = new Map<number, ImportStatus>();
  for (const m of current) {
    if (!m.tmdbId) continue;
    // Un film à la fois vu et à voir compte comme vu.
    if (statusById.get(m.tmdbId) !== 'watched') statusById.set(m.tmdbId, m.status);
  }

  const toAdd: M[] = [];
  const promoted = new Set<number>();
  for (const m of imported) {
    if (!m.tmdbId) continue;
    const action = importActionFor(statusById.get(m.tmdbId), m.status);
    if (action === 'skip') continue;
    if (action === 'promote') promoted.add(m.tmdbId);
    toAdd.push(m);
    statusById.set(m.tmdbId, m.status);
  }

  const kept = current.filter((m) => !(m.status === 'watchlist' && m.tmdbId && promoted.has(m.tmdbId)));
  return { movies: [...toAdd, ...kept], changed: toAdd.length };
}
