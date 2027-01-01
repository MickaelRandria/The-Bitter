/**
 * L'accueil en grand : quels écrans montrer, et dans quel ordre.
 *
 * Jusqu'au 31 janvier, l'année passe devant tout le reste, même devant une
 * séance. Ensuite, l'accueil choisit ce qui compte maintenant : une note à
 * donner, ce soir, un pote qui attend, la prochaine séance, ou un film à voir.
 */
import { MIN_LIST_FILMS } from './yearLists';

export type HeroPage = 'recap' | 'tiers' | 'posters' | 'pick' | 'rate' | 'tonight' | 'vote' | 'next' | 'watch';

/** Ce que l'appareil retient de l'année, par compte. */
export interface YearHomeMemo {
  /** La tier list est allée jusqu'au classement complet. */
  ranked?: boolean;
  /** « C'est fait » sur les affiches. */
  shared?: boolean;
  /** « Plus tard » sur la tier list, ou sur le choix des films. */
  laterAt?: number;
}

/** « Plus tard » laisse passer le reste devant pendant trois jours. */
const LATER = 3 * 86_400_000;

/** L'année passe devant jusqu'au 31 janvier de l'année suivante, heure du téléphone. */
export const inYearCampaign = (year: number, now = Date.now()) => now < new Date(year + 1, 1, 1).getTime();

export interface HeroState {
  campaign: boolean;
  /** Assez de films vus pour un récap, pas encore regardé cette année, pas refusé. */
  recap: boolean;
  /** Films de l'année notés ; null tant que les dates françaises ne sont pas là. */
  films: number | null;
  memo: YearHomeMemo;
  rate: boolean;
  tonight: boolean;
  vote: boolean;
  next: boolean;
  watch: boolean;
}

export function heroPages(s: HeroState, now = Date.now()): HeroPage[] {
  const year: HeroPage[] = [];
  let later: HeroPage | null = null;
  if (s.campaign) {
    if (s.recap) year.push('recap');
    if (s.films != null) {
      const page: HeroPage | null = s.films < MIN_LIST_FILMS ? 'pick' : !s.memo.ranked ? 'tiers' : !s.memo.shared ? 'posters' : null;
      if (page && page !== 'posters' && s.memo.laterAt && now - s.memo.laterAt < LATER) later = page;
      else if (page) year.push(page);
    }
  }
  const moments: HeroPage[] = (['rate', 'tonight', 'vote', 'next'] as const).filter((k) => s[k]);
  // Un film à voir, seulement quand rien d'autre n'est prévu.
  if (!moments.length && s.watch) moments.push('watch');
  return [...year, ...moments, ...(later ? [later] : [])];
}

/** « Werwulf : la bête maudite » : le signe reste avec le mot qui le précède. */
export const keepMarks = (title: string) => title.replace(/\s+([:;!?»])/g, '\u00a0$1');

/** Largeur moyenne d'une lettre de la police des titres, par rapport à sa taille. */
const LETTER = 0.46;

/**
 * La taille d'un titre, en part de la largeur disponible : le mot le plus long
 * tient sur une ligne, et l'ensemble sur trois.
 */
export function titleShare(title: string): number {
  const words = title.trim().split(/ +/);
  const longest = Math.max(1, ...words.map((w) => w.length));
  const byWord = 1 / (longest * LETTER);
  const byLines = Math.sqrt(1 / Math.max(1, title.length * LETTER * 0.42)) * 0.98;
  return Math.max(0.1, Math.min(byWord, title.length > longest ? byLines : byWord));
}

const startOfDay = (time: number) => new Date(time).setHours(0, 0, 0, 0);
/** Jours d'écart sur le calendrier du téléphone : demain vaut 1, même dans deux heures. */
export const daysUntil = (time: number, now = Date.now()) => Math.round((startOfDay(time) - startOfDay(now)) / 86_400_000);

/** La séance du jour pas encore commencée, puis la suivante. */
export function splitScreenings<S extends { startsAt: number }>(list: readonly S[], now = Date.now()): { tonight?: S; next?: S } {
  const coming = list.filter((s) => s.startsAt > now).sort((a, b) => a.startsAt - b.startsAt);
  const tonight = coming.find((s) => daysUntil(s.startsAt, now) === 0);
  return { tonight, next: coming.find((s) => s !== tonight && daysUntil(s.startsAt, now) > 0) };
}

/** « 1 h 48 », « 35 min » ; null au-delà de six heures, où le compte à rebours n'aide pas. */
export function countdown(time: number, now = Date.now()): string | null {
  const minutes = Math.ceil((time - now) / 60_000);
  if (minutes <= 0 || minutes > 360) return null;
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${String(minutes % 60).padStart(2, '0')}` : ''}`;
}
