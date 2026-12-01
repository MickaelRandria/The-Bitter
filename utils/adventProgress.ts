import type { AdventCase } from './advent';

/** Une case ne devient disponible qu'à minuit, heure locale du téléphone. */
export const adventAvailable = (date = new Date()) =>
  date.getMonth() === 11 ? Math.min(date.getDate(), 24) : 0;

export interface AdventEntry {
  content: AdventCase;
  opened?: boolean;
  answer?: string;
  choice?: string;
}

// Une clé par case pour que deux onglets ouvrant des jours différents ne s'écrasent pas.
const memory = new Map<string, AdventEntry>();
const prefix = (profile: string, year: number) => `bitter.avent.v1.${encodeURIComponent(profile)}.${year}.`;
export const adventEvent = 'bitter:avent';

export function readAdventEntry(profile: string, year: number, day: number): AdventEntry | undefined {
  const key = prefix(profile, year) + day;
  if (memory.has(key)) return memory.get(key);
  try {
    const raw = window.localStorage.getItem(key);
    if (raw) {
      const entry = JSON.parse(raw) as AdventEntry;
      if (entry?.content?.day === day && typeof entry.content.kind === 'string') return entry;
    }
  } catch { /* Le stockage peut être indisponible en navigation privée. */ }
  return memory.get(key);
}

export function saveAdventEntry(profile: string, year: number, content: AdventCase, patch: Partial<Omit<AdventEntry, 'content'>> = {}) {
  const entry = { ...readAdventEntry(profile, year, content.day), ...patch };
  const next = { ...entry, content: entry.content ?? content };
  const key = prefix(profile, year) + content.day;
  try {
    window.localStorage.setItem(key, JSON.stringify(next));
    memory.delete(key);
  } catch { memory.set(key, next); }
  window.dispatchEvent(new Event(adventEvent));
  return next;
}

export function adventEntries(profile: string, year: number): AdventEntry[] {
  return Array.from({ length: 24 }, (_, i) => readAdventEntry(profile, year, i + 1)).filter((entry): entry is AdventEntry => !!entry);
}
