/**
 * Couleurs des membres d'un espace, palette « Couleurs adoucies » validée le
 * 29/11/2026 : sauge, terre cuite, ardoise, vieux rose, ocre, lavande.
 *
 * Chaque membre garde la même couleur partout dans l'espace et pour tout le
 * monde : elle suit son ordre d'arrivée, pas « moi d'abord ». Les valeurs
 * claires et sombres sont dans index.css (`--mc-0` à `--mc-5`), avec
 * `--mc-ink`, la couleur de l'initiale posée dessus.
 */
export const MEMBER_COLOR_COUNT = 6;

/** La couleur CSS du rang `i` (0 pour le premier arrivé). */
export const memberColor = (i: number): string => `var(--mc-${((i % MEMBER_COLOR_COUNT) + MEMBER_COLOR_COUNT) % MEMBER_COLOR_COUNT})`;

/** L'initiale écrite sur une pastille de couleur. */
export const MEMBER_INK = 'var(--mc-ink)';

interface Joinable {
  profile_id: string;
  joined_at?: string | null;
}

/**
 * La couleur de chaque membre, par ordre d'arrivée (puis par identifiant, pour
 * que deux téléphones tombent d'accord à arrivée égale ou inconnue).
 */
export function memberColorMap(members: Joinable[]): Record<string, string> {
  const ordered = [...members].sort((a, b) => {
    const ta = a.joined_at ? Date.parse(a.joined_at) : Number.POSITIVE_INFINITY;
    const tb = b.joined_at ? Date.parse(b.joined_at) : Number.POSITIVE_INFINITY;
    if (ta !== tb) return ta < tb ? -1 : 1;
    return a.profile_id < b.profile_id ? -1 : a.profile_id > b.profile_id ? 1 : 0;
  });
  const colors: Record<string, string> = {};
  ordered.forEach((m, i) => {
    colors[m.profile_id] = memberColor(i);
  });
  return colors;
}
