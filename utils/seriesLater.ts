/**
 * « Pas encore » : la question d'une carte « À suivre », remise à demain.
 *
 * Gardé sur l'appareil et non dans le compte : c'est un geste du jour, et
 * l'écrire dans la progression ferait passer la série pour avancée.
 */
const KEY = 'bitter.seriesLater';

const read = (): Record<string, string> => {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return value && typeof value === 'object' ? value : {};
  } catch {
    return {};
  }
};

export const isPutOff = (seriesId: string, today: string): boolean => read()[seriesId] === today;

export function putOff(seriesId: string, today: string): void {
  try {
    // Seul le jour même compte : les réponses des jours passés s'effacent au passage.
    const kept = Object.entries(read()).filter(([, day]) => day === today);
    localStorage.setItem(KEY, JSON.stringify({ ...Object.fromEntries(kept), [seriesId]: today }));
  } catch {
    /* Navigation privée : la question reviendra à la prochaine ouverture. */
  }
}
