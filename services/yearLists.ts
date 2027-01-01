/**
 * Le top 5 et la tier list de l'année, côté données.
 *
 * Tout est d'abord gardé sur l'appareil, puis envoyé sur le compte (table
 * year_lists, migration 20270102120000). Hors ligne, ou tant que la migration
 * n'est pas appliquée, l'envoi échoue sans bruit : ce qui n'est pas parti est
 * noté (`pending`) et repart à l'ouverture suivante.
 */
import type { Movie } from '../types';
import { supabase } from './supabase';
import { frReleaseDates } from './frRelease';
import { getDisplayRatingCriteria, getDisplayWeightedRating } from '../utils/rating';
import { isSeason, isSeries } from '../utils/workKey';
import { byNote, longEnough, readLists, releasedIn, type ListFilm, type YearLists } from '../utils/yearLists';

type Field = keyof YearLists;
const FIELDS: Field[] = ['top', 'prizes', 'tiers', 'names'];
type Local = { lists: YearLists; pending: Field[] };

const keyOf = (userId: string | undefined, year: number) => `bitter_year_lists_${year}_${userId ?? 'local'}`;

const readLocal = (userId: string | undefined, year: number): Local => {
  try {
    const raw = JSON.parse(localStorage.getItem(keyOf(userId, year)) || '{}');
    return { lists: readLists(raw.lists), pending: FIELDS.filter((f) => Array.isArray(raw.pending) && raw.pending.includes(f)) };
  } catch {
    return { lists: readLists(null), pending: [] };
  }
};
const writeLocal = (userId: string | undefined, year: number, value: Local) => {
  try {
    localStorage.setItem(keyOf(userId, year), JSON.stringify(value));
  } catch {
    // Stockage plein : le compte garde la version envoyée.
  }
};

/** Un envoi à la fois : deux gestes rapprochés n'arrivent jamais dans le désordre. */
let queue: Promise<void> = Promise.resolve();

/** Regroupe les gestes rapprochés (un prix qu'on tape lettre à lettre) en un seul envoi. */
let timer: ReturnType<typeof setTimeout> | undefined;
/** Compte les gestes : une réponse du compte partie avant le dernier ne l'écrase pas. */
let edits = 0;

const push = (userId: string, year: number) => {
  queue = queue.then(async () => {
    const { lists, pending } = readLocal(userId, year);
    if (!supabase || !pending.length) return;
    const row: Record<string, unknown> = { profile_id: userId, year, updated_at: new Date().toISOString() };
    for (const f of pending) row[f] = lists[f];
    try {
      const { error } = await supabase.from('year_lists').upsert(row, { onConflict: 'profile_id,year' });
      if (error) return;
    } catch {
      return;
    }
    // Ce qui a changé pendant l'envoi reste à envoyer.
    const now = readLocal(userId, year);
    writeLocal(userId, year, {
      lists: now.lists,
      pending: now.pending.filter((f) => !pending.includes(f) || JSON.stringify(now.lists[f]) !== JSON.stringify(lists[f])),
    });
  });
  return queue;
};

export const localYearLists = (userId: string | undefined, year: number): YearLists => readLocal(userId, year).lists;

/** Enregistre une partie des listes : sur l'appareil tout de suite, sur le compte ensuite. */
export function saveYearLists(userId: string | undefined, year: number, patch: Partial<YearLists>): YearLists {
  edits += 1;
  const { lists, pending } = readLocal(userId, year);
  const next = readLists({ ...lists, ...patch });
  const changed = FIELDS.filter((f) => f in patch);
  writeLocal(userId, year, { lists: next, pending: [...new Set([...pending, ...changed])] });
  if (userId) {
    clearTimeout(timer);
    timer = setTimeout(() => void push(userId, year), 700);
  }
  return next;
}

/** Les listes du compte, complétées par ce que l'appareil n'a pas encore pu envoyer. */
export async function loadYearLists(userId: string | undefined, year: number): Promise<YearLists> {
  if (!userId || !supabase) return localYearLists(userId, year);
  await queue;
  const before = edits;
  try {
    const { data, error } = await supabase.from('year_lists').select('top, prizes, tiers, names').eq('profile_id', userId).eq('year', year).maybeSingle();
    if (!error && edits === before) {
      const { lists, pending } = readLocal(userId, year);
      const remote = readLists(data);
      const merged = { ...remote } as YearLists;
      for (const f of pending) (merged as unknown as Record<string, unknown>)[f] = lists[f];
      writeLocal(userId, year, { lists: merged, pending });
      if (pending.length) void push(userId, year);
      return merged;
    }
  } catch {
    // Hors ligne : la version de l'appareil.
  }
  return localYearLists(userId, year);
}

// ── Les films de l'année ────────────────────────────────────────────────────

export const filmKey = (f: { id: string; tmdbId?: number }) => (f.tmdbId ? String(f.tmdbId) : f.id);

const localDay = (time: number) => {
  const d = new Date(time);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Films vus et notés qui ont pu sortir en France cette année-là. Une sortie française suit parfois la première de deux ans. */
const candidates = (movies: readonly Movie[], year: number): Movie[] => {
  const seen = new Set<string>();
  return movies.filter((m) => {
    if (m.status !== 'watched' || isSeries(m) || isSeason(m) || m.mediaType === 'tv') return false;
    if (!(getDisplayWeightedRating(m) > 0) || !longEnough(m.runtime)) return false;
    if (m.year && (m.year < year - 2 || m.year > year)) return false;
    const key = filmKey(m);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

const toListFilm = (m: Movie): ListFilm => ({
  key: filmKey(m),
  tmdbId: m.tmdbId,
  title: m.title,
  posterUrl: m.posterUrl,
  note: getDisplayWeightedRating(m),
  hype: typeof m.hype === 'number' && m.hype > 0 ? m.hype : undefined,
  runtime: m.runtime,
  day: localDay(m.dateWatched || m.dateAdded),
  criteria: getDisplayRatingCriteria(m).map((c) => ({ key: c.key, value: c.value })),
});

/** Les films sortis en France dans l'année, vus et notés, du mieux noté au moins bien noté. */
export async function yearListFilms(movies: readonly Movie[], year: number): Promise<ListFilm[]> {
  const list = candidates(movies, year);
  const fr = await frReleaseDates(list.map((m) => m.tmdbId).filter((id): id is number => !!id));
  return list
    .filter((m) => releasedIn(year, m.tmdbId ? fr.get(m.tmdbId) : null, m.year))
    .map(toListFilm)
    .sort(byNote);
}

/** La même liste d'après l'année mondiale, tout de suite : ce que l'accueil montre en attendant les dates françaises. */
export const guessListFilms = (movies: readonly Movie[], year: number): ListFilm[] =>
  candidates(movies, year).filter((m) => m.year === year).map(toListFilm).sort(byNote);

/** Assez de films vus cette année-là pour proposer l'écran, sans attendre les dates françaises. */
export const mayHaveYearLists = (movies: readonly Movie[], year: number, min: number) =>
  candidates(movies, year).filter((m) => m.year === year).length >= min;
