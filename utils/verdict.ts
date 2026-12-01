/**
 * Verdicts d'un espace : qui doit noter, où en est le film, à quel point le
 * groupe est d'accord.
 *
 * Module pur, sans import : la fiche, la liste, le récap du mois et « Nos stats »
 * s'en servent, et les tests le chargent tel quel. Le serveur fait le même calcul
 * des personnes attendues (`private.expected_raters`, migration
 * 20261010_verdicts_des_espaces) : les deux doivent rester d'accord, sinon l'app
 * annoncerait un verdict que la notification ne confirme pas.
 */

/** Ce dont on a besoin d'une note, quelle que soit sa provenance. */
export interface VerdictRating {
  id: string;
  movie_id: string;
  profile_id: string;
  story: number | string;
  visuals: number | string;
  acting: number | string;
  sound: number | string;
  review?: string | null;
  rated_at?: string | null;
  adaptive_rating?: {
    weightedRating?: number;
    criteria?: { key: string; value: number }[];
  } | null;
}

const num = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

/**
 * Note d'un membre. La note pondérée Bitter+ prime : c'est celle que son auteur a
 * vue à l'écran. Sinon, la moyenne des quatre colonnes.
 */
export const ratingValue = (r: VerdictRating): number => {
  const weighted = r.adaptive_rating?.weightedRating;
  if (typeof weighted === 'number' && Number.isFinite(weighted)) return weighted;
  return (num(r.story) + num(r.visuals) + num(r.acting) + num(r.sound)) / 4;
};

/**
 * Qui doit noter : les participants de la séance calée s'il y en a une, sinon
 * les membres actifs ; plus quiconque a noté ; moins ceux qui ne l'ont pas vu.
 * Seuls les membres actifs comptent.
 */
export const expectedRaters = (input: {
  activeIds: string[];
  planParticipants?: string[] | null;
  raterIds: string[];
  skipIds: string[];
}): string[] => {
  const active = new Set(input.activeIds);
  const skips = new Set(input.skipIds);
  const base = input.planParticipants && input.planParticipants.length ? input.planParticipants : input.activeIds;
  const all = new Set([...base, ...input.raterIds]);
  return [...all].filter((id) => active.has(id) && !skips.has(id));
};

/**
 * Combien de notes il faut pour qu'un verdict tombe : strictement plus de la
 * moitié du groupe (2 sur 2 ou 3, 3 sur 4 ou 5, 4 sur 6), et jamais moins de
 * deux. Un « pas vu » ne compte pas comme une note et ne réduit pas le groupe.
 * Même règle côté serveur : `private.verdict_reached` (migration
 * 20261129120000_verdict_majorite).
 */
export const verdictThreshold = (groupSize: number): number => Math.max(2, Math.floor(groupSize / 2) + 1);

/**
 * Notes nécessaires pour ce film : le seuil du groupe, ou moins quand une
 * séance calée n'avait que quelques participants (une séance à deux dans un
 * espace de six se conclut à deux). Les « pas vu » ne baissent rien.
 */
export const notesNeeded = (groupSize: number, planSize?: number | null): number =>
  Math.max(2, Math.min(planSize && planSize > 0 ? planSize : Infinity, verdictThreshold(groupSize)));

/**
 * Où en est un film, de mon point de vue.
 *
 * - `turn` : on attend ma note ; celles des autres restent scellées ;
 * - `wait` : le verdict n'est pas encore tombé ; les notes déjà données me
 *   sont dévoilées si j'ai noté (ou si on ne m'attend pas), la moyenne reste
 *   cachée ;
 * - `done` : plus de la moitié du groupe a noté (ou toute la séance), le
 *   verdict est tombé ;
 * - `skip` : j'ai dit ne pas l'avoir vu, le verdict se fait sans moi.
 */
export type VerdictState = 'turn' | 'wait' | 'done' | 'skip';

export const verdictState = (input: {
  me: string;
  expected: string[];
  raterIds: string[];
  skipIds: string[];
  /** Membres actifs de l'espace. Sans lui, il faut toutes les notes attendues. */
  groupSize?: number;
  /** Participants de la séance calée, s'il y en a une. */
  planSize?: number | null;
}): VerdictState => {
  const rated = new Set(input.raterIds);
  const raters = input.expected.filter((id) => rated.has(id));
  const needed =
    input.groupSize == null ? Math.max(2, input.expected.length) : notesNeeded(input.groupSize, input.planSize);
  if (raters.length >= needed) return 'done';
  if (input.skipIds.includes(input.me)) return 'skip';
  if (input.expected.includes(input.me) && !rated.has(input.me)) return 'turn';
  return 'wait';
};

/** Écart maximal entre deux notes. */
export const spreadOf = (values: number[]): number =>
  values.length < 2 ? 0 : Math.max(...values) - Math.min(...values);

export type Agreement = 'agree' | 'close' | 'split';

/** Accord parfait jusqu'à 1 point d'écart, proches jusqu'à 2,5, au-delà ça divise. */
export const agreementOf = (spread: number): Agreement => (spread <= 1 ? 'agree' : spread <= 2.5 ? 'close' : 'split');

export type BetResult = 'hit' | 'near' | 'miss';

/** Dans le mille à 0,5 près, pas loin à 1,5 près. */
export const betResult = (guess: number, actual: number): BetResult => {
  const gap = Math.abs(guess - actual);
  return gap <= 0.5 ? 'hit' : gap <= 1.5 ? 'near' : 'miss';
};

/** Les quatre critères communs à toutes les grilles, dans l'ordre d'affichage. */
export const CRITERIA = ['story', 'visuals', 'acting', 'sound'] as const;
export type CriterionKey = (typeof CRITERIA)[number];

/**
 * Clés de la grille Bitter+ pour chacun des quatre critères communs.
 *
 * Les grilles Documentaire et Spectacle ont leurs propres critères, rattachés
 * ici à la famille dont ils tiennent le rôle — même table que `FAMILY_BY_KEY`
 * dans config/ratingProfiles.ts, recopiée parce que ce module reste sans import.
 */
const ADAPTIVE_KEYS: Record<CriterionKey, string[]> = {
  story: ['scenario', 'story', 'propos', 'construction', 'contenu'],
  visuals: ['image', 'visuals', 'doc_images', 'captation', 'horror_atmosphere'],
  acting: ['interpretation', 'acting', 'parole', 'performance', 'animated_characters'],
  sound: ['sound', 'musical_sound'],
};

/** Un détail dont certains critères ont pu être mis « Sans objet ». */
export type PartialCriteria = Partial<Record<CriterionKey, number>>;

/**
 * Le détail d'une note par critère, ou null s'il n'en dit rien. Un critère absent
 * de la grille (« Sans objet ») manque simplement au résultat.
 *
 * Les colonnes ne contiennent souvent que la note globale recopiée quatre fois ;
 * le vrai détail est dans `adaptive_rating.criteria`. Une note dont les quatre
 * critères sont identiques et sans grille ne nous apprend rien : on l'écarte
 * plutôt que de conclure que tout le monde est d'accord sur tout.
 */
export const partialCriteriaOf = (r: Pick<VerdictRating, 'adaptive_rating' | 'story' | 'visuals' | 'acting' | 'sound'>): PartialCriteria | null => {
  const list = r.adaptive_rating?.criteria;
  if (Array.isArray(list) && list.length) {
    const out: PartialCriteria = {};
    for (const key of CRITERIA) {
      // Propos et Construction d'un documentaire : la moyenne des deux.
      const hits = list
        .filter((c) => ADAPTIVE_KEYS[key].includes(c.key))
        .map((c) => Number(c.value))
        .filter(Number.isFinite);
      if (hits.length) out[key] = hits.reduce((s, v) => s + v, 0) / hits.length;
    }
    return Object.keys(out).length ? out : null;
  }
  const cols = { story: num(r.story), visuals: num(r.visuals), acting: num(r.acting), sound: num(r.sound) };
  const values = Object.values(cols);
  if (values.every((v) => v === values[0])) return null;
  return cols;
};

/**
 * Le détail seulement s'il couvre les quatre critères : pour les stats qui les
 * comparent entre eux, et qui ont besoin des mêmes films sur chacun.
 */
export const criteriaOf = (r: VerdictRating): Record<CriterionKey, number> | null => {
  const c = partialCriteriaOf(r);
  return c && CRITERIA.every((key) => c[key] != null) ? (c as Record<CriterionKey, number>) : null;
};

/**
 * Le critère qui sépare le plus le groupe, et son écart, chaque critère étant
 * mesuré sur ceux qui l'ont noté. Null si aucun ne l'a été par deux personnes.
 */
export const criteriaGap = (
  detailed: PartialCriteria[]
): { key: CriterionKey; gap: number; gaps: PartialCriteria } | null => {
  const gaps: PartialCriteria = {};
  for (const key of CRITERIA) {
    const values = detailed.map((d) => d[key]).filter((v): v is number => v != null);
    if (values.length >= 2) gaps[key] = spreadOf(values);
  }
  const key = CRITERIA.filter((k) => gaps[k] != null).sort((a, b) => gaps[b]! - gaps[a]!)[0];
  return key ? { key, gap: gaps[key]!, gaps } : null;
};

/** « 6.5 » → « 6,5 », toujours une décimale : les notes du verdict s'alignent. */
export const fmt1 = (n: number): string => (Math.round(n * 10) / 10).toFixed(1).replace('.', ',');

/** Moyenne, ou null pour une liste vide. */
export const mean = (values: number[]): number | null =>
  values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;

/**
 * Qui connaît le mieux qui : l'erreur moyenne des paris résolus, par binôme
 * (celui qui parie → celui sur qui il parie).
 */
export const guessLeaderboard = (
  guesses: { movie_id: string; guesser_id: string; target_id: string; guess: number | string }[],
  actual: (movieId: string, profileId: string) => number | null
): { guesser: string; target: string; error: number; count: number }[] => {
  const pairs = new Map<string, number[]>();
  for (const g of guesses) {
    const real = actual(g.movie_id, g.target_id);
    if (real == null || actual(g.movie_id, g.guesser_id) == null) continue;
    const key = `${g.guesser_id}|${g.target_id}`;
    pairs.set(key, [...(pairs.get(key) ?? []), Math.abs(num(g.guess) - real)]);
  }
  return [...pairs.entries()]
    .map(([key, errors]) => {
      const [guesser, target] = key.split('|');
      return { guesser, target, error: mean(errors) ?? 0, count: errors.length };
    })
    .sort((a, b) => a.error - b.error || b.count - a.count);
};

/** Libellés français des genres TMDB vers leurs identifiants, pour `discover`. */
export const TMDB_GENRE_IDS: Record<string, number> = {
  Action: 28,
  Aventure: 12,
  Animation: 16,
  Comédie: 35,
  Crime: 80,
  Documentaire: 99,
  Drame: 18,
  Familial: 10751,
  Fantastique: 14,
  Histoire: 36,
  Horreur: 27,
  Musique: 10402,
  Mystère: 9648,
  Romance: 10749,
  'Science-Fiction': 878,
  Thriller: 53,
  Guerre: 10752,
  Western: 37,
};

/** « toi » → « Toi », en tête d'étiquette. */
export const cap = (s: string): string => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
