/**
 * Le Fil du jour : ce qui est le même pour tout le monde, tiré de la date.
 *
 * Pas de tâche planifiée côté serveur : le numéro du jour, le film mystère, ses
 * trois propositions trompeuses et les deux questions se déduisent de la date
 * de Paris et d'une réserve fixe (config/dailyFilms). Deux personnes qui ouvrent
 * le Fil le même jour voient donc exactement le même.
 *
 * Module pur.
 */

export interface PoolFilm {
  id: number;
  t: string;
  y: number;
  p: string;
  g: number[];
  /** Note moyenne TMDB figée dans la réserve, pour « Plus ou moins ». */
  r?: number;
}

/** Le Fil n° 1 : le jour de sa sortie. */
export const FIL_EPOCH = '2026-10-13';

/** La date du jour à Paris, AAAA-MM-JJ : le Fil change à minuit pour tout le monde. */
export const parisDay = (at: number): string => new Date(at).toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' });

/** Le numéro du Fil pour une date (1 le jour du lancement). */
export const filNumber = (day: string): number =>
  Math.round((Date.parse(`${day}T12:00:00Z`) - Date.parse(`${FIL_EPOCH}T12:00:00Z`)) / 864e5) + 1;

/** Le jour d'avant, au même format. */
export const previousDay = (day: string): string => new Date(Date.parse(`${day}T12:00:00Z`) - 864e5).toISOString().slice(0, 10);

/** Générateur pseudo-aléatoire à graine (mulberry32) : même graine, même suite. */
export const seeded = (seed: number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/** Un ordre fixe de la réserve : le film mystère n'y revient qu'après un tour complet. */
const order = (pool: PoolFilm[], seed: number): PoolFilm[] => {
  const rnd = seeded(seed);
  const out = [...pool];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

const decade = (y: number) => Math.floor(y / 10) * 10;

export interface Mystery {
  film: PoolFilm;
  /** Les quatre propositions, mélangées ; la bonne est `film`. */
  options: PoolFilm[];
}

export interface Question {
  key: 'q1' | 'q2';
  prompt: string;
  a: PoolFilm;
  b: PoolFilm;
}

export interface DailyPlan {
  day: string;
  number: number;
  mystery: Mystery;
  questions: Question[];
  /** La décennie du film mystère de demain : l'aperçu de la fin. */
  tomorrowDecade: number;
}

const mysteryFor = (pool: PoolFilm[], n: number): Mystery => {
  const film = order(pool, 142)[((n % pool.length) + pool.length) % pool.length];
  const rnd = seeded(n * 7919);
  // Des leurres plausibles : même genre principal ou même décennie, jamais trop loin.
  const close = pool.filter((f) => f.id !== film.id && (f.g[0] === film.g[0] || decade(f.y) === decade(film.y)));
  const others = (close.length >= 3 ? close : pool.filter((f) => f.id !== film.id))
    .map((f) => ({ f, k: rnd() }))
    .sort((x, y) => x.k - y.k)
    .slice(0, 3)
    .map((x) => x.f);
  const options = [film, ...others].map((f) => ({ f, k: rnd() })).sort((x, y) => x.k - y.k).map((x) => x.f);
  return { film, options };
};

export function planFor(pool: PoolFilm[], day: string): DailyPlan {
  const number = filNumber(day);
  const mystery = mysteryFor(pool, number);
  // Les questions : deux duels, sans le film mystère.
  const rest = order(pool.filter((f) => f.id !== mystery.film.id), 9000 + number);
  const sameGenre = rest.find((f, i) => i > 0 && f.g[0] === rest[0].g[0]) ?? rest[1];
  const q2a = rest.find((f) => f.id !== rest[0].id && f.id !== sameGenre.id)!;
  const q2b = rest.find((f) => ![rest[0].id, sameGenre.id, q2a.id].includes(f.id) && decade(f.y) !== decade(q2a.y)) ?? rest[5];
  const next = mysteryFor(pool, number + 1);
  return {
    day,
    number,
    mystery,
    questions: [
      { key: 'q1', prompt: 'keep', a: rest[0], b: sameGenre },
      { key: 'q2', prompt: 'tonight', a: q2a, b: q2b },
    ],
    tomorrowDecade: decade(next.film.y),
  };
}

/**
 * La série : le nombre de jours consécutifs terminés, en partant d'aujourd'hui,
 * ou d'hier si le Fil du jour n'est pas encore fait (la série n'est pas perdue
 * avant minuit).
 */
export function streakOf(doneDays: Set<string>, today: string): number {
  let day = doneDays.has(today) ? today : previousDay(today);
  let n = 0;
  while (doneDays.has(day)) {
    n += 1;
    day = previousDay(day);
  }
  return n;
}

/* ——— Le Fil v2 : le pari, « Tu maintiens ? », le film mystère ——— */

/** Trois essais : avec quatre propositions, un quatrième rendrait la victoire certaine. */
export const MAX_TRIES = 3;

/** L'écart entre un pari et la vraie note, au dixième. */
export const betGap = (guess: number, actual: number): number => Math.round(Math.abs(guess - actual) * 10) / 10;

/** Une note posée sur une réglette de 1 à 10, en pourcentage de sa largeur. */
export const rulerPos = (value: number): number => ((Math.min(10, Math.max(1, value)) - 1) / 9) * 100;

/** Le zoom de l'image mystère : serrée au départ, elle s'élargit à chaque erreur. */
export const mysteryZoom = (misses: number, over: boolean): number => (over ? 1 : [2.6, 1.9, 1.4][Math.min(Math.max(misses, 0), 2)]);

/**
 * La répartition des notes d'un film, pour l'histogramme : une colonne par note
 * entière, la hauteur rapportée à la plus haute. Les colonnes vides gardent un
 * trait, pour que l'échelle de 1 à 10 se lise toujours.
 */
export const histogram = (dist: number[]): number[] => {
  const top = Math.max(1, ...dist);
  return Array.from({ length: 10 }, (_, i) => (dist[i] ?? 0) / top);
};

export interface WeightedCriterion {
  value: number;
  weight: number;
}

const weightedOf = (criteria: WeightedCriterion[]): number => {
  const total = criteria.reduce((s, c) => s + c.weight, 0);
  if (!total) return 0;
  return Math.round((criteria.reduce((s, c) => s + c.value * c.weight, 0) / total) * 10) / 10;
};

/**
 * « Je change » : la nouvelle note sans perdre la forme de l'ancienne. Chaque
 * critère bouge du même écart (borné entre 0 et 10), et ce que la borne retient
 * est reporté sur les autres. Le détail reste donc lisible — un film fort en
 * image et faible en scénario le reste — et la note affichée devient la cible.
 */
export function shiftCriteria<T extends WeightedCriterion>(criteria: T[], target: number): { criteria: T[]; weighted: number } {
  const goal = Math.min(10, Math.max(0, target));
  let out = criteria.map((c) => ({ ...c }));
  for (let pass = 0; pass < 6; pass++) {
    const gap = goal - weightedOf(out);
    if (Math.abs(gap) < 0.05) break;
    const free = out.filter((c) => (gap > 0 ? c.value < 10 : c.value > 0));
    if (!free.length) break;
    const total = out.reduce((s, c) => s + c.weight, 0);
    const freeWeight = free.reduce((s, c) => s + c.weight, 0);
    const step = (gap * total) / (freeWeight || 1);
    out = out.map((c) =>
      free.includes(c) ? { ...c, value: Math.round(Math.min(10, Math.max(0, c.value + step)) * 10) / 10 } : c
    );
  }
  return { criteria: out, weighted: weightedOf(out) };
}

/* ——— La carte 1 : un jeu solo, ou le pari sur un pote ——— */

/**
 * Les jeux qui marchent sans pote et sans collection : ils partent de la
 * réserve commune, donc tout le monde joue le même ce jour-là.
 */
export type SoloGame = 'higher' | 'duel';
export type FirstCard = 'bet' | SoloGame;

/** Un jour « Plus ou moins », le lendemain « Le duel du jour ». */
export const soloGameFor = (n: number): SoloGame => (n % 2 === 0 ? 'higher' : 'duel');

/**
 * Un jour sur trois, le pari sur la note d'un pote prend la place du jeu solo,
 * pour qui a un pote qui vient de noter. Les autres jours, et pour tous ceux qui
 * n'ont pas de pote, la carte 1 est le jeu solo du jour.
 */
export const firstCardFor = (n: number, friendBet: boolean): FirstCard =>
  friendBet && n % 3 === 0 ? 'bet' : soloGameFor(n);

export const HIGHER_ROUNDS = 5;

/** Le film le mieux noté par le public dans une manche : 0 ou 1. */
export const higherBest = (pair: [PoolFilm, PoolFilm]): 0 | 1 => ((pair[0].r ?? 0) >= (pair[1].r ?? 0) ? 0 : 1);

/**
 * « Plus ou moins » : cinq manches de deux films, jamais deux fois le même film.
 * Les deux notes sont proches (moins d'un point) sans être égales : il faut
 * réfléchir, et il y a toujours une bonne réponse.
 */
export function higherRounds(pool: PoolFilm[], n: number, exclude: number[] = []): [PoolFilm, PoolFilm][] {
  const list = order(pool.filter((f) => f.r != null && !exclude.includes(f.id)), 31000 + n);
  const rnd = seeded(31000 + n);
  const used = new Set<number>();
  const pairs: [PoolFilm, PoolFilm][] = [];
  for (const [lo, hi] of [[0.1, 0.8], [0.1, 10]] as const) {
    for (const a of list) {
      if (pairs.length >= HIGHER_ROUNDS) break;
      if (used.has(a.id)) continue;
      const b = list.find((f) => f.id !== a.id && !used.has(f.id) && Math.abs(f.r! - a.r!) >= lo - 1e-9 && Math.abs(f.r! - a.r!) <= hi + 1e-9);
      if (!b) continue;
      used.add(a.id);
      used.add(b.id);
      pairs.push(rnd() < 0.5 ? [a, b] : [b, a]);
    }
  }
  return pairs;
}

export interface Duel {
  a: PoolFilm;
  b: PoolFilm;
  /** Le genre TMDB commun aux deux films, s'il y en a un. */
  genre: number | null;
}

/** « Le duel du jour » : deux films connus du même genre, à départager. */
export function duelFor(pool: PoolFilm[], n: number, exclude: number[] = []): Duel {
  const list = order(pool.filter((f) => !exclude.includes(f.id)), 47000 + n);
  const a = list[0];
  const b = list.find((f) => f.id !== a.id && f.g[0] === a.g[0]) ?? list[1];
  return { a, b, genre: b.g[0] === a.g[0] ? a.g[0] : null };
}
