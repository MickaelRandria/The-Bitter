/**
 * Ce que Zest a compris d'une phrase, nettoyé.
 *
 * Module pur, sans dépendance : testé tel quel par `tests/zest.test.mjs`.
 * Le modèle peut répondre à côté (texte autour du JSON, champs manquants,
 * valeurs du mauvais type) : ce qui n'a pas la bonne forme est jeté, jamais
 * deviné. Les notes restent telles qu'elles ont été dites, même hors échelle :
 * c'est l'application qui demande la correction, pas le serveur qui la décide.
 */

export type ZestIntent = 'rate' | 'watchlist' | 'seance' | 'scan' | 'unknown';

/** Les quatre familles de critères de l'application (voir config/ratingProfiles.ts). */
export type ZestCriterion = 'scenario' | 'image' | 'interpretation' | 'sound';

export interface ZestNote {
  criterion: ZestCriterion;
  /** Le nombre tel qu'il a été dit : 14 reste 14, l'application demandera. */
  value: number;
  /** « sur 20 » quand la personne l'a dit, sinon null. */
  outOf: number | null;
  /** Les mots qui ont donné cette note. */
  quote: string;
  /** Déduite du ressenti (« trop beau à voir »), pas dite en chiffres. */
  estimated: boolean;
  /** « réalisation », « mise en scène » : compte dans le scénario, mais on le signale. */
  viaDirection: boolean;
}

export interface ZestCommand {
  intent: ZestIntent;
  /** Le titre tel qu'il a été dit ; vide si aucun. */
  title: string;
  year: number | null;
  /** « J'ai revu… » : la fiche est cherchée d'abord dans la collection. */
  rewatch: boolean;
  notes: ZestNote[];
  /** Une note globale dite sans critère (« je lui mets 8 »), sinon null. */
  overall: number | null;
  /** Les phrases d'avis de la personne, ses mots, pour l'avis joint ; vide sinon. */
  opinion: string;
  /** Le jour tel qu'il a été dit (« demain », « samedi », « le 12 décembre »). */
  day: string;
  /** L'heure au format HH:MM, sinon vide. */
  time: string;
  /** La date calculée par le modèle (aaaa-mm-jj), repli si l'application ne lit pas `day`. */
  date: string;
  cinema: string;
}

export const EMPTY_COMMAND: ZestCommand = {
  intent: 'unknown',
  title: '',
  year: null,
  rewatch: false,
  notes: [],
  overall: null,
  opinion: '',
  day: '',
  time: '',
  date: '',
  cinema: '',
};

const INTENTS: ZestIntent[] = ['rate', 'watchlist', 'seance', 'scan', 'unknown'];
const CRITERIA: ZestCriterion[] = ['scenario', 'image', 'interpretation', 'sound'];
const MAX_NOTES = 8;

const text = (value: unknown, max: number): string => {
  if (typeof value !== 'string') return '';
  const clean = value
    .replace(/\s+/g, ' ')
    .replace(/^["«»“”'\s]+|["«»“”'\s]+$/g, '')
    .trim();
  return clean.slice(0, max).trim();
};

const num = (value: unknown): number | null => {
  const n = typeof value === 'string' ? Number(value.replace(',', '.').trim()) : value;
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
};

const year = (value: unknown): number | null => {
  const n = num(value);
  return n != null && Number.isInteger(n) && n >= 1895 && n <= 2100 ? n : null;
};

/** Une note dite : un nombre positif plausible (au-delà de 100, ce n'est plus une note). */
const noteValue = (value: unknown): number | null => {
  const n = num(value);
  return n != null && n >= 0 && n <= 100 ? Math.round(n * 10) / 10 : null;
};

const time = (value: unknown): string => {
  const raw = text(value, 10);
  const match = /^(\d{1,2})[:h](\d{2})?$/i.exec(raw.replace(/\s/g, ''));
  if (!match) return '';
  const h = Number(match[1]);
  const m = Number(match[2] ?? '0');
  if (h > 23 || m > 59) return '';
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
};

const isoDate = (value: unknown): string => {
  const raw = text(value, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(raw) && Number.isFinite(Date.parse(`${raw}T12:00:00Z`)) ? raw : '';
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

const notes = (value: unknown): ZestNote[] => {
  if (!Array.isArray(value)) return [];
  const out: ZestNote[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const criterion = CRITERIA.find((c) => c === row.criterion);
    const value = noteValue(row.value);
    if (!criterion || value == null) continue;
    const outOf = noteValue(row.outOf);
    out.push({
      criterion,
      value,
      outOf: outOf != null && outOf > 0 && outOf !== 10 ? outOf : null,
      quote: text(row.quote, 160),
      estimated: row.estimated === true,
      viaDirection: row.viaDirection === true,
    });
    if (out.length >= MAX_NOTES) break;
  }
  return out;
};

export function parseCommand(raw: string): ZestCommand {
  const data = firstObject(typeof raw === 'string' ? raw : '');
  if (!data) return { ...EMPTY_COMMAND };

  const intent = INTENTS.find((i) => i === data.intent) ?? 'unknown';
  const title = text(data.title, 160);
  const command: ZestCommand = {
    intent,
    title,
    year: year(data.year),
    rewatch: data.rewatch === true,
    notes: notes(data.notes),
    overall: noteValue(data.overall),
    opinion: text(data.opinion, 1_200),
    day: text(data.day, 60),
    time: time(data.time),
    date: isoDate(data.date),
    cinema: text(data.cinema, 120),
  };
  // Noter, ranger ou planifier sans film, c'est ne rien avoir compris.
  if ((intent === 'rate' || intent === 'watchlist' || intent === 'seance') && !title) {
    command.intent = 'unknown';
  }
  return command;
}

/** Les noms à faire entendre à la transcription : titres de la collection, salles. */
export function biasWords(terms: unknown, max = 60): string[] {
  if (!Array.isArray(terms)) return [];
  const seen = new Set<string>();
  const words: string[] = [];
  for (const term of terms) {
    if (typeof term !== 'string') continue;
    for (const piece of term.split(/[\s,;:–—]+/)) {
      const word = piece.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
      if (word.length < 3 || !/^[\p{Lu}\p{N}]/u.test(word)) continue;
      const key = word.toLocaleLowerCase('fr');
      if (seen.has(key)) continue;
      seen.add(key);
      words.push(word);
      if (words.length >= max) return words;
    }
  }
  return words;
}
