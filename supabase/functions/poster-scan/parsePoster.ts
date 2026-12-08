/**
 * Ce que le modèle a lu sur une affiche, nettoyé.
 *
 * Module pur, sans dépendance : testé tel quel par `tests/posterScan.test.mjs`.
 * Le modèle peut répondre à côté (texte autour du JSON, bloc de code, champs
 * manquants, valeurs du mauvais type) : tout ce qui n'a pas la bonne forme est
 * ramené à « rien lu », jamais deviné.
 */

export type PosterKind = 'film' | 'serie' | 'aucun';

export interface PosterReading {
  /** Film, série, ou autre chose qu'une affiche. */
  kind: PosterKind;
  /** Le titre tel qu'il est imprimé, sous-titre compris ; vide s'il est illisible. */
  title: string;
  /** Les autres titres imprimés (titre original, titre français). */
  otherTitles: string[];
  /** Les noms imprimés en grand : acteurs, « un film de… ». */
  people: string[];
  /** Une année imprimée sur l'affiche, sinon null. */
  year: number | null;
  /** Le titre que le modèle reconnaît sans pouvoir le lire (logo stylisé) ; vide sinon. */
  recognized: string;
}

export const EMPTY_READING: PosterReading = {
  kind: 'aucun',
  title: '',
  otherTitles: [],
  people: [],
  year: null,
  recognized: '',
};

const MAX_TITLE = 120;
const MAX_NAME = 60;
const MAX_PEOPLE = 6;
const MAX_OTHER_TITLES = 3;

/** Un champ texte : une chaîne, sans espaces superflus ni guillemets décoratifs, bornée. */
const text = (value: unknown, max: number): string => {
  if (typeof value !== 'string') return '';
  const clean = value
    .replace(/\s+/g, ' ')
    .replace(/^["«»“”'\s]+|["«»“”'\s]+$/g, '')
    .trim();
  return clean.length > max ? '' : clean;
};

const sameText = (a: string, b: string) => a.localeCompare(b, 'fr', { sensitivity: 'base' }) === 0;

/** Une liste de textes, sans vides, sans doublons (accents et casse ignorés). */
const list = (value: unknown, max: number, maxItems: number, exclude: string[] = []): string[] => {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) {
    const clean = text(item, max);
    if (!clean) continue;
    if (exclude.some((other) => sameText(other, clean))) continue;
    if (out.some((other) => sameText(other, clean))) continue;
    out.push(clean);
    if (out.length >= maxItems) break;
  }
  return out;
};

const year = (value: unknown): number | null => {
  const n = typeof value === 'string' ? Number(value.trim()) : value;
  return typeof n === 'number' && Number.isInteger(n) && n >= 1895 && n <= 2100 ? n : null;
};

/** Le premier objet JSON de la réponse, même entouré de texte ou d'un bloc de code. */
const firstObject = (raw: string): Record<string, unknown> | null => {
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    const parsed = JSON.parse(raw.slice(start, end + 1));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
};

export function parsePoster(raw: string): PosterReading {
  const data = firstObject(typeof raw === 'string' ? raw : '');
  if (!data) return { ...EMPTY_READING };

  const kind: PosterKind = data.kind === 'film' || data.kind === 'serie' ? data.kind : 'aucun';
  const title = text(data.title, MAX_TITLE);
  const recognized = text(data.recognized, MAX_TITLE);
  return {
    kind,
    title,
    otherTitles: list(data.otherTitles, MAX_TITLE, MAX_OTHER_TITLES, [title]),
    people: list(data.people, MAX_NAME, MAX_PEOPLE),
    year: year(data.year),
    // Le titre reconnu ne sert que s'il apporte quelque chose de plus que le titre lu.
    recognized: recognized && !sameText(recognized, title) ? recognized : '',
  };
}

/** Une lecture dont on ne peut rien chercher : ni titre, ni titre reconnu, ni nom. */
export const isEmptyReading = (reading: PosterReading): boolean =>
  !reading.title && !reading.recognized && reading.otherTitles.length === 0 && reading.people.length === 0;
