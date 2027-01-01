/**
 * « Ton top 5 » et « Ta tier list » de l'année : quels films comptent, comment
 * ils sont rangés au départ, mois par mois, et quels prix on propose.
 *
 * Module pur, sans import : les tests le chargent tel quel. L'écran est dans
 * components/yearLists/, la sauvegarde dans services/yearLists.ts.
 */

/** De 0 (tout en haut) à 4 (tout en bas). */
export type Tier = 0 | 1 | 2 | 3 | 4;
export const TIERS: Tier[] = [0, 1, 2, 3, 4];

export interface ListFilm {
  /** Clé stable d'un appareil à l'autre : l'identifiant TMDB, sinon celui du film. */
  key: string;
  tmdbId?: number;
  title: string;
  posterUrl?: string;
  /** Note affichée sur 10. */
  note: number;
  hype?: number;
  /** Durée en minutes, absente ou 0 si TMDB ne la connaît pas. */
  runtime?: number;
  /** Jour de visionnage, AAAA-MM-JJ. */
  day: string;
  criteria: { key: string; value: number }[];
}

/** Ce qu'on garde sur le compte, pour une année. */
export interface YearLists {
  /** Clés du top choisi à la main, du premier au cinquième. Null : jamais choisi. */
  top: string[] | null;
  /** Prix remis à chaque film du palmarès. */
  prizes: Record<string, string>;
  /** Rangée choisie pour chaque film. Null : jamais rangé. */
  tiers: Record<string, Tier> | null;
  /** Noms des cinq rangées. Null : ceux de The Bitter. */
  names: string[] | null;
}

export const EMPTY_LISTS: YearLists = { top: null, prizes: {}, tiers: null, names: null };

/** En dessous, il n'y a ni classement ni tier list à faire. */
export const MIN_LIST_FILMS = 3;
/** Les films plus courts que ça (courts-métrages, clips) ne comptent pas. */
export const MIN_RUNTIME = 40;
/** Jusqu'à ce nombre de films, tout tient sur un seul écran. */
export const ONE_SCREEN = 12;
/** Un écran de mois ne dépasse pas ce nombre de films quand on réunit des mois. */
const MERGE_MAX = 9;
/** Un mois plus maigre que ça se joint à son voisin. */
const MERGE_UNDER = 4;
export const NAME_MAX = 16;
export const PRIZE_MAX = 24;

/** Une durée inconnue ne retire pas le film : TMDB ne les a pas toutes. */
export const longEnough = (runtime?: number) => !runtime || runtime >= MIN_RUNTIME;

/**
 * Sorti dans l'année en France. Sans date française connue, on se rabat sur
 * l'année mondiale du film.
 */
export const releasedIn = (year: number, frDate: string | null | undefined, filmYear?: number) =>
  (frDate ? Number(frDate.slice(0, 4)) : filmYear) === year;

/** Du mieux noté au moins bien noté ; à égalité, le plus récemment vu d'abord. */
export const byNote = (a: ListFilm, b: ListFilm) => b.note - a.note || b.day.localeCompare(a.day) || a.key.localeCompare(b.key);

/** La rangée de départ, d'après la note. */
export const tierOfNote = (note: number): Tier => (note >= 8 ? 0 : note >= 7 ? 1 : note >= 6 ? 2 : note >= 5 ? 3 : 4);

export const tierOf = (film: ListFilm, tiers: YearLists['tiers']): Tier => tiers?.[film.key] ?? tierOfNote(film.note);

/** Les cinq rangées, films dans l'ordre des notes. */
export const tierRows = (films: ListFilm[], tiers: YearLists['tiers']): ListFilm[][] =>
  TIERS.map((t) => films.filter((f) => tierOf(f, tiers) === t));

export interface MonthPack {
  /** Mois de l'écran (0 = janvier). Vide : toute l'année sur un seul écran. */
  months: number[];
  films: ListFilm[];
}

/**
 * Les écrans de tri : un par mois de visionnage, deux mois maigres réunis. Un
 * film sorti dans l'année mais vu avant ou après se range au premier ou au
 * dernier mois. Jusqu'à douze films, un seul écran suffit.
 */
export function monthPacks(films: ListFilm[], year: number): MonthPack[] {
  if (films.length <= ONE_SCREEN) return films.length ? [{ months: [], films }] : [];
  const monthOf = (f: ListFilm) => {
    const y = Number(f.day.slice(0, 4));
    return y < year ? 0 : y > year ? 11 : Number(f.day.slice(5, 7)) - 1;
  };
  const packs: MonthPack[] = [];
  for (let month = 0; month < 12; month++) {
    const list = films.filter((f) => monthOf(f) === month);
    if (!list.length) continue;
    const last = packs[packs.length - 1];
    if (last && Math.min(last.films.length, list.length) < MERGE_UNDER && last.films.length + list.length <= MERGE_MAX) {
      last.months.push(month);
      last.films.push(...list);
    } else packs.push({ months: [month], films: list });
  }
  return packs;
}

/**
 * Le « vrai » top : celui choisi à la main, dans son ordre. Un film retiré de la
 * collection en sort, et les places libres reviennent aux mieux rangés.
 */
export function topOf(films: ListFilm[], lists: YearLists): ListFilm[] {
  const size = Math.min(5, films.length);
  const byKey = new Map(films.map((f) => [f.key, f]));
  const chosen = [...new Set(lists.top ?? [])].map((k) => byKey.get(k)).filter((f): f is ListFilm => !!f);
  const rest = films
    .filter((f) => !chosen.includes(f))
    .sort((a, b) => tierOf(a, lists.tiers) - tierOf(b, lists.tiers) || byNote(a, b));
  return [...chosen, ...rest].slice(0, size);
}

// ── Les prix du palmarès ────────────────────────────────────────────────────

/** Critère de l'app → prix. Plusieurs critères peuvent mener au même prix. */
export const PRIZE_OF_CRITERION: Record<string, string> = {
  scenario: 'script',
  contenu: 'script',
  investigation: 'script',
  suspense: 'suspense',
  image: 'photo',
  doc_images: 'photo',
  captation: 'photo',
  animation: 'animation',
  interpretation: 'acting',
  performance: 'acting',
  animated_characters: 'characters',
  chemistry: 'duo',
  sound: 'music',
  musical_sound: 'music',
  musical_pieces: 'music',
  songs: 'music',
  universe: 'universe',
  imaginary: 'universe',
  horror_atmosphere: 'scare',
  fear: 'scare',
  humor: 'laugh',
  action: 'action',
  adventure: 'action',
  impact: 'documentary',
  propos: 'documentary',
  emotional_truth: 'emotion',
};
/** Les prix qu'on peut remettre à n'importe quel film, proposés après les siens. */
export const HONOURS = ['grand', 'jury', 'directing', 'emotion', 'discovery'];

/** Les prix que les critères d'un film suggèrent, du mieux noté au moins bien noté. */
export function prizeOffers(film: ListFilm, max = 3): { prize: string; criterion: string; value: number }[] {
  const seen = new Set<string>();
  const offers: { prize: string; criterion: string; value: number }[] = [];
  for (const c of [...film.criteria].sort((a, b) => b.value - a.value)) {
    const prize = PRIZE_OF_CRITERION[c.key];
    if (!prize || seen.has(prize) || !(c.value > 0)) continue;
    seen.add(prize);
    offers.push({ prize, criterion: c.key, value: c.value });
    if (offers.length === max) break;
  }
  return offers;
}

/**
 * Les prix des films 2 à 5. Ce qui est déjà choisi reste ; les autres reçoivent
 * leur meilleure proposition encore libre. `label` donne le nom écrit du prix.
 */
export function prizesFor(films: ListFilm[], chosen: Record<string, string>, label: (prize: string) => string): Record<string, string> {
  const out: Record<string, string> = {};
  const taken = new Set<string>();
  for (const f of films) {
    const prize = chosen[f.key]?.trim();
    if (!prize || taken.has(prize)) continue;
    out[f.key] = prize;
    taken.add(prize);
  }
  for (const f of films) {
    if (out[f.key]) continue;
    const options = [...prizeOffers(f).map((o) => o.prize), ...HONOURS].map(label);
    const prize = options.find((p) => !taken.has(p)) ?? options[0];
    out[f.key] = prize;
    taken.add(prize);
  }
  return out;
}

// ── Les chiffres du générique ───────────────────────────────────────────────

export interface ListSummary {
  count: number;
  hours: number;
  average: number;
  /** Le moins bien noté, seulement à 6 ou moins. */
  worst: ListFilm | null;
  /** Le film qui a le plus dépassé l'attente, d'au moins un point. */
  surprise: ListFilm | null;
}

export function listSummary(films: ListFilm[]): ListSummary {
  const ranked = [...films].sort(byNote);
  const last = ranked[ranked.length - 1];
  const surprise = ranked
    .slice(1)
    .filter((f) => f.hype && f.note - f.hype >= 1)
    .sort((a, b) => b.note - b.hype! - (a.note - a.hype!))[0];
  return {
    count: films.length,
    hours: Math.round(films.reduce((n, f) => n + (f.runtime ?? 0), 0) / 60),
    average: films.length ? films.reduce((n, f) => n + f.note, 0) / films.length : 0,
    worst: ranked.length > 1 && last.note <= 6 ? last : null,
    surprise: surprise ?? null,
  };
}

// ── Lecture d'une sauvegarde ────────────────────────────────────────────────

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

/** Remet d'équerre ce qui vient du compte ou de l'appareil : rien d'inattendu n'atteint l'écran. */
export function readLists(raw: unknown): YearLists {
  const r = record(raw);
  const top = Array.isArray(r.top) ? [...new Set(r.top.filter((k): k is string => typeof k === 'string'))].slice(0, 5) : null;
  const prizes: Record<string, string> = {};
  for (const [k, v] of Object.entries(record(r.prizes))) if (typeof v === 'string' && v.trim()) prizes[k] = v.trim().slice(0, PRIZE_MAX + 6);
  let tiers: YearLists['tiers'] = null;
  if (r.tiers && typeof r.tiers === 'object') {
    tiers = {};
    for (const [k, v] of Object.entries(record(r.tiers))) if (TIERS.includes(v as Tier)) tiers[k] = v as Tier;
  }
  const names =
    Array.isArray(r.names) && r.names.length === 5 && r.names.every((n) => typeof n === 'string' && n.trim())
      ? r.names.map((n: string) => n.trim().slice(0, NAME_MAX))
      : null;
  return { top: top?.length ? top : null, prizes, tiers, names };
}
