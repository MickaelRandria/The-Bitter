/**
 * Les fêtes de fin d'année : la neige et le sapin doré de l'accueil.
 *
 * Tout vit du 1er décembre au 6 janvier, puis disparaît tout seul : aucune
 * mise à jour à faire pour l'éteindre. Le choix « neige allumée / éteinte »
 * et l'intro déjà vue restent sur le téléphone.
 */

/** Vrai du 1er décembre au 6 janvier inclus. */
export function isHolidaySeason(d: Date = new Date()): boolean {
  const m = d.getMonth();
  return m === 11 || (m === 0 && d.getDate() <= 6);
}

/** L'année de décembre de la saison en cours : l'intro repasse une fois par saison. */
function seasonYear(d: Date = new Date()): number {
  return d.getMonth() === 0 ? d.getFullYear() - 1 : d.getFullYear();
}

const ON_KEY = 'bitter.fetes.on';
const introKey = () => `bitter.fetes.intro.${seasonYear()}`;
const DRAWN_KEY = 'bitter.fetes.drawn';

const read = (store: Storage | undefined, key: string): string | null => {
  try {
    return store ? store.getItem(key) : null;
  } catch {
    return null;
  }
};
const write = (store: Storage | undefined, key: string, value: string) => {
  try {
    store?.setItem(key, value);
  } catch {
    /* stockage plein ou interdit : le réglage vaudra pour cette session */
  }
};
const local = () => (typeof window !== 'undefined' ? window.localStorage : undefined);
const session = () => (typeof window !== 'undefined' ? window.sessionStorage : undefined);

/** Neige allumée par défaut ; « 0 » seulement si la personne l'a éteinte. */
export const readHolidayOn = (): boolean => read(local(), ON_KEY) !== '0';
export const writeHolidayOn = (on: boolean) => write(local(), ON_KEY, on ? '1' : '0');

export const readHolidayIntroSeen = (): boolean => read(local(), introKey()) === '1';
export const writeHolidayIntroSeen = () => write(local(), introKey(), '1');

/**
 * Le sapin se dessine une fois par session, à la première arrivée sur l'accueil ;
 * ensuite il est déjà là.
 */
export const takeHolidayDraw = (): boolean => {
  if (read(session(), DRAWN_KEY) === '1') return false;
  write(session(), DRAWN_KEY, '1');
  return true;
};

export const prefersReducedMotion = (): boolean =>
  typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
