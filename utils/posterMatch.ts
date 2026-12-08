/**
 * Scan d'affiche : quel film de TMDB correspond à ce qui a été lu ?
 *
 * Module pur (aucun import à l'exécution), testé par `tests/posterScan.test.mjs`.
 * Le modèle a recopié un titre, des noms, parfois une année ; TMDB a rendu des
 * candidats. Ici, on les range, et on décide si l'un d'eux est assez sûr pour
 * ouvrir sa fiche directement ou s'il faut demander à la personne.
 *
 * Une affiche vue dans la rue annonce presque toujours un film qui sort ou vient
 * de sortir : à titre égal, celui-là passe devant (« HUNGER GAMES » sur une
 * affiche de 2026, c'est le dernier, pas celui de 2012).
 */
import { normalize } from './filmPicker';

export interface PosterReadingLike {
  title: string;
  otherTitles: string[];
  people: string[];
  year: number | null;
  recognized: string;
}

export interface PosterCandidate {
  id: number;
  title: string;
  originalTitle?: string;
  /** aaaa-mm-jj, tel que TMDB le donne ; vide si inconnu. */
  releaseDate?: string;
  posterPath?: string | null;
  popularity?: number;
  /** Rempli pour les meilleurs candidats seulement (une requête par film). */
  directors?: string[];
  cast?: string[];
}

export interface RankedCandidate {
  candidate: PosterCandidate;
  score: number;
  /** Ressemblance du titre, de 0 à 1. */
  titleScore: number;
  /** Nombre de noms lus retrouvés au générique. */
  peopleHits: number;
  /** Sort ou vient de sortir : affiché « À l'affiche ». */
  nowShowing: boolean;
}

export interface PosterMatch {
  ranked: RankedCandidate[];
  /** Le premier est assez sûr pour ouvrir sa fiche sans demander. */
  confident: boolean;
}

const DAY = 86_400_000;
/** En deçà, un candidat ne vaut pas d'être proposé. */
export const MIN_SCORE = 0.35;
/** Combien de films proposer quand on hésite. */
export const MAX_CHOICES = 3;

/** Les titres à chercher dans TMDB, du plus sûr au moins sûr, sans doublon. */
export function posterQueries(reading: PosterReadingLike): string[] {
  const out: string[] = [];
  const push = (value: string) => {
    const clean = value.trim();
    if (clean && !out.some((other) => normalize(other) === normalize(clean))) out.push(clean);
  };
  push(reading.title);
  reading.otherTitles.forEach(push);
  push(reading.recognized);
  // « Hunger Games : Lever de soleil sur la moisson » : si le titre complet ne
  // donne rien, sa première partie retrouve la saga.
  const head = reading.title.split(/\s[:–-]\s|\s*:\s*/)[0];
  if (head && head.length >= 3 && head !== reading.title) push(head);
  return out.slice(0, 4);
}

const tokens = (text: string) => normalize(text).split(' ').filter(Boolean);

/** Ressemblance de deux titres, de 0 à 1 : exact, l'un qui commence l'autre, ou mots en commun. */
export function titleSimilarity(read: string, candidate: string): number {
  const a = normalize(read);
  const b = normalize(candidate);
  if (!a || !b) return 0;
  if (a === b) return 1;
  // Titre lu tronqué (« Hunger Games » au-dessus du sous-titre) ou titre lu plus long que la fiche.
  if (b.startsWith(`${a} `) || a.startsWith(`${b} `)) return 0.7;
  const ta = tokens(a);
  const tb = new Set(tokens(b));
  const shared = ta.filter((word) => tb.has(word)).length;
  if (!shared) return 0;
  return 0.6 * (shared / Math.max(ta.length, tb.size));
}

/** Un nom lu retrouve-t-il quelqu'un du générique ? Nom complet, ou nom de famille de plus de 3 lettres. */
const personHit = (read: string, credits: string[]): boolean => {
  const r = normalize(read);
  if (!r) return false;
  const last = r.split(' ').pop() ?? '';
  return credits.some((name) => {
    const n = normalize(name);
    return n === r || (last.length > 3 && n.split(' ').pop() === last && r.split(' ').length === 1);
  });
};

const releaseTime = (date?: string): number | null => {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const time = Date.parse(`${date}T12:00:00Z`);
  return Number.isFinite(time) ? time : null;
};

export function rankPosterCandidates(reading: PosterReadingLike, candidates: PosterCandidate[], now: number): PosterMatch {
  const titles: [string, number][] = (
    [
      [reading.title, 1],
      ...reading.otherTitles.map((t): [string, number] => [t, 1]),
      // Reconnu sans être lu : un indice, pas une lecture.
      [reading.recognized, 0.9],
    ] as [string, number][]
  ).filter(([t]) => !!t.trim());

  const seen = new Set<number>();
  const ranked: RankedCandidate[] = [];
  for (const candidate of candidates) {
    if (seen.has(candidate.id)) continue;
    seen.add(candidate.id);

    let titleScore = 0;
    for (const [read, weight] of titles) {
      titleScore = Math.max(
        titleScore,
        weight * titleSimilarity(read, candidate.title),
        weight * titleSimilarity(read, candidate.originalTitle ?? '')
      );
    }

    const credits = [...(candidate.directors ?? []), ...(candidate.cast ?? [])];
    const peopleHits = reading.people.filter((name) => personHit(name, credits)).length;

    const released = releaseTime(candidate.releaseDate);
    const year = released != null ? new Date(released).getUTCFullYear() : null;
    const age = released != null ? (now - released) / DAY : null;
    const nowShowing = age != null && age >= -45 && age <= 75;

    let score = titleScore + Math.min(0.5, peopleHits * 0.25);
    if (reading.year != null && year != null) {
      const gap = Math.abs(reading.year - year);
      score += gap === 0 ? 0.2 : gap === 1 ? 0.1 : -0.15;
    }
    // Assez pour qu'un titre tronqué (« HUNGER GAMES ») désigne le film qui sort
    // plutôt que l'ancien du même nom ; jamais assez pour ouvrir l'un des deux
    // sans demander, l'écart restant sous le seuil de certitude.
    if (age != null) {
      if (age >= -120 && age <= 120) score += 0.35;
      else if (age >= -365 && age <= 365) score += 0.1;
    }
    score += Math.min(candidate.popularity ?? 0, 100) / 2000;

    // Ni le titre ni un nom : ce film n'a rien à voir avec l'affiche.
    if (titleScore === 0 && peopleHits === 0) continue;
    ranked.push({ candidate, score, titleScore, peopleHits, nowShowing });
  }

  ranked.sort((a, b) => b.score - a.score);
  const kept = ranked.filter((r) => r.score >= MIN_SCORE);
  const [first, second] = kept;
  const strong = !!first && (first.titleScore >= 0.95 || (first.titleScore >= 0.6 && first.peopleHits >= 1));
  const clear = !second || first.score - second.score >= 0.25;
  return { ranked: kept, confident: strong && clear };
}
