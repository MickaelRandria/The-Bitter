import { TMDB_API_KEY, TMDB_BASE_URL } from '../constants';

/**
 * La date de sortie en France d'un film, d'après les dates par pays de TMDB.
 *
 * La date « mondiale » que l'app garde est la première sortie, souvent aux
 * États-Unis ou en festival : un film vu en salle en France en janvier 2026 peut
 * y être daté de 2025. Ici on prend la sortie en salle française (types 2 et 3),
 * à défaut la sortie française en streaming ou à la télé (4 et 6).
 *
 * Gardé sur l'appareil 30 jours : une date de sortie passée ne bouge plus.
 */

const CACHE_KEY = 'bitter_fr_release_v1';
const TTL = 30 * 24 * 60 * 60 * 1000;
type Entry = { d: string | null; t: number };

const readCache = (): Record<string, Entry> => {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY) || '{}');
  } catch {
    return {};
  }
};
const writeCache = (cache: Record<string, Entry>) => {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch {
    // Stockage plein : on refera la demande la prochaine fois.
  }
};

type ReleaseDates = { results?: { iso_3166_1: string; release_dates: { release_date: string; type: number }[] }[] };

const pick = (data: ReleaseDates): string | null => {
  const fr = data.results?.find((r) => r.iso_3166_1 === 'FR')?.release_dates ?? [];
  const earliest = (types: number[]) =>
    fr
      .filter((r) => types.includes(r.type) && r.release_date)
      .map((r) => r.release_date.slice(0, 10))
      .sort()[0] ?? null;
  return earliest([2, 3]) ?? earliest([4, 6]);
};

/** Dates de sortie françaises (AAAA-MM-JJ, ou null si TMDB n'en connaît pas), par identifiant TMDB. */
export async function frReleaseDates(ids: number[]): Promise<Map<number, string | null>> {
  const cache = readCache();
  const now = Date.now();
  const out = new Map<number, string | null>();
  const missing: number[] = [];
  for (const id of new Set(ids)) {
    const hit = cache[id];
    if (hit && now - hit.t < TTL) out.set(id, hit.d);
    else missing.push(id);
  }
  if (!missing.length || !TMDB_API_KEY) return out;

  // Par paquets de huit : poli avec TMDB, et assez rapide pour une centaine de films.
  for (let i = 0; i < missing.length; i += 8) {
    await Promise.all(
      missing.slice(i, i + 8).map(async (id) => {
        try {
          const res = await fetch(`${TMDB_BASE_URL}/movie/${id}/release_dates?api_key=${TMDB_API_KEY}`);
          if (!res.ok) return;
          const date = pick((await res.json()) as ReleaseDates);
          out.set(id, date);
          cache[id] = { d: date, t: now };
        } catch {
          // Hors ligne : ce film garde son année mondiale.
        }
      })
    );
  }
  writeCache(cache);
  return out;
}
