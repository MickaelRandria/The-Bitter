/**
 * Zest : de ce que le serveur a compris à ce que l'écran de vérification montre.
 *
 * Module pur, testé par `tests/zest.test.mjs`. Trois questions :
 * - quel jour et quelle heure (« demain à 20 h », « samedi », « le 12 décembre ») ;
 * - quelles notes, et lesquelles demandent une réponse avant d'enregistrer
 *   (deux notes pour un même critère, une note hors de l'échelle 0-10) ;
 * - quel film, en préférant ceux de la collection quand la phrase le suggère.
 *
 * Le calcul des dates est fait ici plutôt que par le modèle : « samedi » ou
 * « demain » se calculent sans erreur possible, alors qu'un modèle se trompe
 * volontiers d'un jour. La date du modèle ne sert que de repli.
 */
import { normalize } from './filmPicker';
import { MIN_SCORE, rankPosterCandidates, type PosterCandidate, type RankedCandidate } from './posterMatch';

// ── Le jour et l'heure ─────────────────────────────────────────────────────

const WEEKDAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const WEEKDAYS_EN = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = [
  'janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin',
  'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre',
];

/** Minuit local du jour `date`, décalé de `days` jours. */
const dayAt = (date: Date, days: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

/**
 * Le jour dit, en date locale ; `null` si la phrase ne se lit pas.
 * Un jour de semaine désigne le prochain (aujourd'hui compris) ; une date sans
 * année déjà passée de plus d'un jour désigne l'an prochain.
 */
export function resolveDay(spoken: string, now: Date): Date | null {
  const s = normalize(spoken);
  if (!s) return null;
  if (/\bapres demain\b/.test(s)) return dayAt(now, 2);
  if (/\b(demain|tomorrow)\b/.test(s)) return dayAt(now, 1);
  if (/\b(aujourd hui|ce soir|cet apres midi|ce midi|tout a l heure|tonight|today|this evening)\b/.test(s)) return dayAt(now, 0);

  // « le 12 décembre », « 12 décembre 2026 », « le 3 »
  const dated = /\b(\d{1,2})(?:er)?(?:\s+([a-z]+))?(?:\s+(\d{4}))?\b/.exec(s);
  if (dated) {
    const day = Number(dated[1]);
    const monthIndex = dated[2] ? MONTHS.indexOf(dated[2]) : -1;
    if (day >= 1 && day <= 31 && (!dated[2] || monthIndex >= 0)) {
      const month = monthIndex >= 0 ? monthIndex : now.getMonth();
      let year = dated[3] ? Number(dated[3]) : now.getFullYear();
      let candidate = new Date(year, month, day);
      if (candidate.getDate() !== day) return null;
      if (!dated[3] && candidate.getTime() < dayAt(now, -1).getTime()) {
        // « le 3 » alors qu'on est le 20 : le mois prochain ; « 2 janvier » en décembre : l'an prochain.
        if (monthIndex < 0) candidate = new Date(year, month + 1, day);
        else candidate = new Date((year += 1), month, day);
      }
      return candidate;
    }
  }

  const weekday = WEEKDAYS.findIndex((d) => new RegExp(`\\b${d}\\b`).test(s));
  const weekdayEn = WEEKDAYS_EN.findIndex((d) => new RegExp(`\\b${d}\\b`).test(s));
  const target = weekday >= 0 ? weekday : weekdayEn;
  if (target >= 0) {
    let delta = (target - now.getDay() + 7) % 7;
    if (/\b(prochain|next)\b/.test(s) && delta === 0) delta = 7;
    return dayAt(now, delta);
  }
  return null;
}

export interface ResolvedWhen {
  /** Le jour retenu (aaaa-mm-jj, heure locale), vide si inconnu. */
  day: string;
  /** HH:MM, vide si inconnue. */
  time: string;
  /** Les deux sont connus : l'horaire complet, en millisecondes. */
  startsAt: number | null;
}

const isoOf = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

/** Le jour et l'heure de la séance : d'abord la phrase, puis la date du modèle. */
export function resolveWhen(spokenDay: string, time: string, modelDate: string, now: Date): ResolvedWhen {
  const fromSpeech = resolveDay(spokenDay, now);
  const day = fromSpeech
    ? isoOf(fromSpeech)
    : /^\d{4}-\d{2}-\d{2}$/.test(modelDate)
      ? modelDate
      : '';
  const cleanTime = /^\d{2}:\d{2}$/.test(time) ? time : '';
  return { day, time: cleanTime, startsAt: startsAtOf(day, cleanTime) };
}

/** Un jour et une heure locaux en millisecondes ; `null` s'il manque l'un des deux. */
export function startsAtOf(day: string, time: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const [y, m, d] = day.split('-').map(Number);
  const [h, min] = time.split(':').map(Number);
  const date = new Date(y, m - 1, d, h, min);
  return Number.isFinite(date.getTime()) ? date.getTime() : null;
}

// ── Les notes ──────────────────────────────────────────────────────────────

export type ZestFamily = 'scenario' | 'image' | 'interpretation' | 'sound';
export const ZEST_FAMILIES: ZestFamily[] = ['scenario', 'image', 'interpretation', 'sound'];

export interface ZestNoteLike {
  criterion: ZestFamily;
  value: number;
  outOf: number | null;
  quote: string;
  estimated: boolean;
  viaDirection: boolean;
}

/** Une note à la demi-unité près, entre 0 et 10. */
export const toHalf = (value: number) => Math.min(10, Math.max(0, Math.round(value * 2) / 2));

export type NoteRow =
  /** Rien dit sur ce critère : laissé vide. */
  | { family: ZestFamily; state: 'empty' }
  /** Dite en chiffres, ou déduite du ressenti (`estimated`). */
  | { family: ZestFamily; state: 'set'; value: number; estimated: boolean; quote: string }
  /** Deux notes différentes pour le même critère (scénario 5, réalisation 9). */
  | { family: ZestFamily; state: 'conflict'; options: { value: number; viaDirection: boolean }[]; mean: number; quote: string }
  /** Hors de l'échelle 0-10 : `suggestion` est ce qu'elle voulait sans doute dire. */
  | { family: ZestFamily; state: 'scale'; said: number; outOf: number | null; suggestion: number; quote: string };

/** Ce qu'une note hors échelle voulait sans doute dire : sur 20, sur 100, ou l'échelle dite. */
export function scaleSuggestion(value: number, outOf: number | null): number {
  if (outOf && outOf > 0) return toHalf((value / outOf) * 10);
  if (value <= 20) return toHalf(value / 2);
  return toHalf(value / 10);
}

const needsScale = (note: ZestNoteLike) => note.value > 10 || (note.outOf != null && note.outOf !== 10);

/**
 * Les quatre lignes de l'écran de vérification, dans l'ordre de l'application.
 * Une note dite en chiffres l'emporte sur une note déduite du même critère.
 */
export function noteRows(notes: ZestNoteLike[]): NoteRow[] {
  return ZEST_FAMILIES.map((family): NoteRow => {
    const all = notes.filter((n) => n.criterion === family);
    const said = all.filter((n) => !n.estimated);
    const pool = said.length ? said : all;
    if (pool.length === 0) return { family, state: 'empty' };

    const quote = pool.map((n) => n.quote).filter(Boolean).join(' · ');
    const outOfScale = pool.find(needsScale);
    if (outOfScale) {
      return {
        family,
        state: 'scale',
        said: outOfScale.value,
        outOf: outOfScale.outOf,
        suggestion: scaleSuggestion(outOfScale.value, outOfScale.outOf),
        quote: outOfScale.quote,
      };
    }

    const distinct: { value: number; viaDirection: boolean }[] = [];
    for (const n of pool) {
      const value = toHalf(n.value);
      if (!distinct.some((d) => d.value === value)) distinct.push({ value, viaDirection: n.viaDirection });
    }
    if (distinct.length > 1) {
      const mean = toHalf(distinct.reduce((s, d) => s + d.value, 0) / distinct.length);
      return { family, state: 'conflict', options: distinct.slice(0, 3), mean, quote };
    }
    return { family, state: 'set', value: distinct[0].value, estimated: !said.length, quote };
  });
}

/** Une ligne réglée : sa valeur ; sinon `null` (vide, ou en attente de réponse). */
export const rowValue = (row: NoteRow): number | null => (row.state === 'set' ? row.value : null);

/** Ce qui reste à régler avant de pouvoir valider. */
export const pendingRows = (rows: NoteRow[]) => rows.filter((r) => r.state === 'conflict' || r.state === 'scale').length;

/** La moyenne des critères réglés, au dixième ; `null` si aucun. */
export function averageOf(rows: NoteRow[]): number | null {
  const values = rows.map(rowValue).filter((v): v is number => v != null);
  if (!values.length) return null;
  return Math.round((values.reduce((s, v) => s + v, 0) / values.length) * 10) / 10;
}

// ── Le film ────────────────────────────────────────────────────────────────

export interface CollectionFilm {
  tmdbId: number;
  title: string;
  year?: number;
  releaseDate?: string;
  posterUrl?: string;
  director?: string;
  status: 'watched' | 'watchlist';
}

export interface ZestFilmMatch {
  ranked: RankedCandidate[];
  confident: boolean;
}

/**
 * Les films qui répondent au titre dit, du plus probable au moins probable.
 *
 * La collection compte : « j'ai revu Dune » désigne d'abord un Dune déjà vu,
 * « j'ai vu Babylon » plutôt celui qui attendait dans la liste.
 */
export function rankZestFilms(
  spoken: { title: string; year: number | null },
  intent: 'rate' | 'watchlist' | 'seance',
  rewatch: boolean,
  tmdb: PosterCandidate[],
  collection: CollectionFilm[],
  now: number
): ZestFilmMatch {
  const fromCollection: PosterCandidate[] = collection.map((film) => ({
    id: film.tmdbId,
    title: film.title,
    releaseDate: film.releaseDate || (film.year ? `${film.year}-07-01` : undefined),
    posterPath: null,
    directors: film.director ? [film.director] : [],
  }));
  // TMDB d'abord : ses fiches portent le titre original et l'affiche.
  const { ranked } = rankPosterCandidates(
    { title: spoken.title, otherTitles: [], people: [], year: spoken.year, recognized: '' },
    [...tmdb, ...fromCollection],
    now
  );

  const statusOf = new Map(collection.map((film) => [film.tmdbId, film.status]));
  const preferred = new Set<number>();
  const boosted = ranked
    .map((r) => {
      const status = statusOf.get(r.candidate.id);
      let bonus = 0;
      if (intent === 'rate' && rewatch && status === 'watched') bonus = 0.4;
      else if (intent === 'rate' && !rewatch && status === 'watchlist') bonus = 0.25;
      else if (intent === 'seance' && status === 'watchlist') bonus = 0.15;
      if (bonus > 0) preferred.add(r.candidate.id);
      return { ...r, score: r.score + bonus };
    })
    .sort((a, b) => b.score - a.score);

  const kept = boosted.filter((r) => r.score >= MIN_SCORE);
  const [first, second] = kept;
  const strong = !!first && first.titleScore >= 0.95;
  const clear = !second || first.score - second.score >= 0.25;
  // Le titre exact d'un film que la phrase désigne dans la collection (« j'ai vu »
  // un film de la liste, « j'ai revu » un film vu) : c'est lui, même si TMDB
  // connaît des homonymes, tant qu'aucun autre film de la collection ne répond.
  const ownPick =
    strong &&
    preferred.has(first.candidate.id) &&
    !kept.slice(1).some((r) => r.titleScore >= 0.95 && statusOf.has(r.candidate.id));
  // Un titre exact bien plus connu que ses homonymes (un court métrage, une
  // captation) : « In the Mood for Love », c'est celui de Wong Kar-wai.
  const famous =
    strong &&
    !!second &&
    (first.candidate.popularity ?? 0) >= 5 * Math.max(1, second.candidate.popularity ?? 0);
  return { ranked: kept, confident: strong && (clear || ownPick || famous) };
}

/** La salle dite, rapprochée d'une salle connue (« ugc gambetta » → « UGC Gambetta »). */
export function matchCinema(spoken: string, known: string[]): string {
  const s = normalize(spoken);
  if (!s) return '';
  const words = s.split(' ').filter((w) => w.length > 2);
  let best = '';
  let bestScore = 0;
  for (const name of known) {
    const n = normalize(name);
    if (n === s) return name;
    const hits = words.filter((w) => n.split(' ').includes(w)).length;
    const score = words.length ? hits / words.length : 0;
    if (score > bestScore) {
      best = name;
      bestScore = score;
    }
  }
  return bestScore >= 0.5 ? best : spoken.trim();
}
