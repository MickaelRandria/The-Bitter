/**
 * Le Fil du jour, côté données : ce que chacun a répondu, et les résultats.
 *
 * Tout est d'abord gardé sur l'appareil, puis envoyé sur le compte
 * (table daily_fil_answers, migration 20261013). Tant que la migration n'est
 * pas appliquée, les envois échouent sans bruit : la série et les réponses
 * restent sur l'appareil, et les résultats de la communauté ne s'affichent pas.
 */
import { supabase } from './supabase';
import { TMDB_API_KEY, TMDB_BASE_URL } from '../constants';

export interface DayAnswer {
  tries?: number;
  found?: boolean;
  q1?: 'a' | 'b';
  q2?: 'a' | 'b';
  done?: boolean;
  /** Le pari : sur quelle note (film d'un pote, ou film des membres), combien, et la vraie. */
  betMovieId?: string | null;
  betTmdbId?: number;
  betGuess?: number;
  betActual?: number;
  /** « Tu maintiens ? » : le film, le choix, et la note avant/après. */
  keepTmdbId?: number;
  keepChoice?: 'keep' | 'change';
  keepFrom?: number;
  keepTo?: number;
  /** La carte 1 jouée ce jour-là. */
  game?: 'bet' | 'higher' | 'duel';
  /** « Plus ou moins » : bonnes réponses sur 5. */
  higherScore?: number;
  /** « Le duel du jour » : 0 ou 1 (le film gardé), -1 si aucun des deux n'est vu. */
  duelPick?: number;
}

export interface DayResults {
  q1: { a: number; b: number };
  q2: { a: number; b: number };
  players: number;
  found: number;
  friends: { name: string; avatar: string | null; q1: string | null; q2: string | null; tries: number | null; found: boolean | null; done: boolean }[];
}

const KEY = 'bitter_fil_v1';

const readLocal = (): Record<string, DayAnswer> => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}') || {};
  } catch {
    return {};
  }
};
const writeLocal = (all: Record<string, DayAnswer>) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    // Stockage plein : la série repartira du compte.
  }
};

export const localAnswer = (day: string): DayAnswer => readLocal()[day] ?? {};
export const isDoneLocally = (day: string): boolean => !!readLocal()[day]?.done;

/** Prévient l'en-tête quand le Fil du jour vient d'être terminé. */
const listeners = new Set<() => void>();
export const onFilChange = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};

const uid = async (): Promise<string | null> => {
  if (!supabase) return null;
  const { data } = await supabase.auth.getUser();
  return data?.user?.id ?? null;
};

/** Enregistre une partie des réponses du jour. */
export async function saveAnswer(day: string, patch: DayAnswer): Promise<void> {
  const all = readLocal();
  all[day] = { ...all[day], ...patch };
  writeLocal(all);
  if (patch.done) listeners.forEach((fn) => fn());
  const id = await uid();
  if (!id || !supabase) return;
  const row: Record<string, unknown> = { day, profile_id: id, updated_at: new Date().toISOString() };
  if (patch.tries != null) row.mystery_tries = patch.tries;
  if (patch.found != null) row.mystery_found = patch.found;
  if (patch.q1) row.q1 = patch.q1;
  if (patch.q2) row.q2 = patch.q2;
  if (patch.done) row.done_at = new Date().toISOString();
  if (patch.betMovieId !== undefined) row.bet_movie_id = patch.betMovieId;
  if (patch.betTmdbId != null) row.bet_tmdb_id = patch.betTmdbId;
  if (patch.betGuess != null) row.bet_guess = patch.betGuess;
  if (patch.betActual != null) row.bet_actual = patch.betActual;
  if (patch.keepTmdbId != null) row.keep_tmdb_id = patch.keepTmdbId;
  if (patch.keepChoice) row.keep_choice = patch.keepChoice;
  if (patch.keepFrom != null) row.keep_from = patch.keepFrom;
  if (patch.keepTo != null) row.keep_to = patch.keepTo;
  if (patch.game) row.game = patch.game;
  if (patch.higherScore != null) row.higher_score = patch.higherScore;
  if (patch.duelPick != null) row.duel_pick = patch.duelPick;
  const { error } = await supabase.from('daily_fil_answers').upsert(row, { onConflict: 'day,profile_id' });
  if (error) console.warn('[Fil du jour] réponse gardée sur l’appareil :', error.message);
}

/** Les jours terminés : ceux du compte, plus ceux de l'appareil. */
export async function doneDays(): Promise<Set<string>> {
  const days = new Set(Object.entries(readLocal()).filter(([, a]) => a.done).map(([d]) => d));
  const id = await uid();
  if (id && supabase) {
    const { data, error } = await supabase
      .from('daily_fil_answers')
      .select('day')
      .eq('profile_id', id)
      .not('done_at', 'is', null)
      .order('day', { ascending: false })
      .limit(400);
    if (!error) for (const row of (data ?? []) as { day: string }[]) days.add(row.day);
  }
  return days;
}

/** Les résultats d'un jour ; null sans compte ou sans la migration. */
export async function dayResults(day: string): Promise<DayResults | null> {
  if (!supabase || !(await uid())) return null;
  const { data, error } = await supabase.rpc('daily_fil_results', { p_day: day });
  if (error || !data) return null;
  return data as DayResults;
}

/* ——— Le Fil v2 ——— */

export interface FilPerson {
  id?: string;
  name: string;
  avatar: string | null;
}

/** La note à deviner : celle d'un pote, ou, sans pote, la moyenne des membres. */
export interface BetCandidate {
  kind: 'friend' | 'members';
  movie_id?: string;
  tmdb_id: number;
  title: string;
  poster_url: string | null;
  year: number | null;
  watched_at?: string;
  rating: number;
  comment?: string | null;
  friend?: FilPerson;
  /** Les critères du pote : avec un libellé (notation adaptée) ou une clé (ancienne grille). */
  criteria?: { label?: string; key?: 'story' | 'visuals' | 'acting' | 'sound'; value: number | null }[];
  /** Nombre de notes, pour la moyenne des membres. */
  count?: number;
  /** Les autres potes qui ont parié sur la même note. */
  others: (FilPerson & { guess: number })[];
}

/** « Tu maintiens ? » : ta note la plus loin de celles de tes potes (ou des membres). */
export interface KeepCandidate {
  tmdb_id: number;
  title: string;
  poster_url: string | null;
  year: number | null;
  rating: number;
  basis: 'friends' | 'members';
  gap: number;
  members: { avg: number | null; count: number; dist: number[] };
  friends: (FilPerson & { rating: number })[];
}

export interface FriendDefense extends FilPerson {
  tmdb_id: number;
  title: string;
  poster_url: string | null;
  rating: number;
  body: string;
  day: string;
}

const rpc = async <T,>(name: string, args: Record<string, unknown>): Promise<T | null> => {
  if (!supabase || !(await uid())) return null;
  try {
    const { data, error } = await supabase.rpc(name, args).abortSignal(AbortSignal.timeout(10000));
    if (error) {
      console.warn(`[Fil du jour] ${name} :`, error.message);
      return null;
    }
    return (data as T) ?? null;
  } catch {
    return null;
  }
};

export const fetchBet = (day: string) => rpc<BetCandidate>('fil_bet', { p_day: day });
export const fetchKeep = (day: string) => rpc<KeepCandidate>('fil_keep', { p_day: day });
export const fetchFriendDefenses = async (day: string): Promise<FriendDefense[]> =>
  (await rpc<FriendDefense[]>('fil_friend_defenses', { p_day: day })) ?? [];

/** Ce qu'ont fait les membres aux jeux solo du jour (sans aucun nom). */
export interface SoloResults {
  higher: { players: number; avg: number | null };
  duel: { players: number; a: number; b: number; none: number };
}
export const fetchSoloResults = (day: string) => rpc<SoloResults>('fil_solo_results', { p_day: day });

/** « Je maintiens » : la phrase part chez les potes, qui la liront dans leur Fil. */
export async function sendDefense(input: { day: string; tmdbId: number; title: string; posterUrl: string | null; rating: number; body: string }): Promise<boolean> {
  const id = await uid();
  if (!id || !supabase) return false;
  const { error } = await supabase.from('fil_defenses').upsert(
    {
      profile_id: id,
      day: input.day,
      tmdb_id: input.tmdbId,
      title: input.title.slice(0, 200),
      poster_url: input.posterUrl,
      rating: Math.round(input.rating * 10) / 10,
      body: input.body.trim().slice(0, 160),
    },
    { onConflict: 'profile_id,day' }
  );
  if (error) console.warn('[Fil du jour] défense non envoyée :', error.message);
  return !error;
}

/** Le rappel de 19 h : null quand on ne sait pas (sans compte, ou hors ligne). */
export async function readReminder(): Promise<boolean | null> {
  const id = await uid();
  if (!id || !supabase) return null;
  const { data, error } = await supabase.from('fil_reminders').select('enabled').eq('profile_id', id).maybeSingle();
  if (error) return null;
  return !!data?.enabled;
}

export async function writeReminder(enabled: boolean): Promise<boolean> {
  const id = await uid();
  if (!id || !supabase) return false;
  const { error } = await supabase
    .from('fil_reminders')
    .upsert({ profile_id: id, enabled, updated_at: new Date().toISOString() }, { onConflict: 'profile_id' });
  return !error;
}

/** Le film mystère : une image large du film (jamais l'affiche, qui donne le titre) et ses indices. */
export interface MysteryDetails {
  backdrop: string | null;
  director: string | null;
  actor: string | null;
}

export async function mysteryDetails(tmdbId: number): Promise<MysteryDetails> {
  const empty = { backdrop: null, director: null, actor: null };
  try {
    const res = await fetch(`${TMDB_BASE_URL}/movie/${tmdbId}?api_key=${TMDB_API_KEY}&language=fr-FR&append_to_response=credits,images&include_image_language=null`);
    if (!res.ok) return empty;
    const data = await res.json();
    // Une image sans texte de préférence : les « backdrops » avec titre incrusté le donneraient.
    const plain = (data.images?.backdrops ?? []).find((b: { iso_639_1: string | null }) => !b.iso_639_1)?.file_path;
    return {
      backdrop: plain ?? data.backdrop_path ?? null,
      director: data.credits?.crew?.find((p: { job: string }) => p.job === 'Director')?.name ?? null,
      actor: data.credits?.cast?.[0]?.name ?? null,
    };
  } catch {
    return empty;
  }
}

/** Ouvrir le Fil depuis n'importe où (cloche, lien du rappel). */
const openers = new Set<() => void>();
export const onOpenDailyFil = (fn: () => void) => {
  openers.add(fn);
  return () => {
    openers.delete(fn);
  };
};
export const openDailyFil = () => openers.forEach((fn) => fn());
