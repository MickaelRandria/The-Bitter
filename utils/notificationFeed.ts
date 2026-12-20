/**
 * La liste de la cloche : notifications du compte et notifications de l'appareil,
 * mêlées et triées de la plus récente à la plus ancienne, rangées par filtre.
 */

/** Les filtres de la fenêtre. */
export type NotifFilter = 'spaces' | 'films' | 'seances' | 'series' | 'stats';
export const NOTIF_FILTERS: NotifFilter[] = ['spaces', 'films', 'seances', 'series', 'stats'];

/**
 * Les catégories des réglages, les mêmes que `private.notification_category`
 * côté base (migration 20261203120000). « invites » et « stats » ne se coupent pas.
 */
export type NotifPrefCategory =
  | 'invites'
  | 'spaces'
  | 'friends_ratings'
  | 'releases'
  | 'streaming'
  | 'seances'
  | 'series'
  | 'stats';
export const MUTABLE_CATEGORIES: NotifPrefCategory[] = ['spaces', 'friends_ratings', 'releases', 'streaming', 'seances', 'series'];

export const prefCategoryOf = (kind: string): NotifPrefCategory => {
  if (['watch_invite', 'plan_proposed', 'verdict_request', 'vote_reminder'].includes(kind)) return 'invites';
  if (['verdict_given', 'review_reaction'].includes(kind)) return 'friends_ratings';
  if (kind === 'release_today') return 'releases';
  if (kind === 'now_streaming') return 'streaming';
  if (kind === 'booking_check' || kind === 'screening_rate') return 'seances';
  if (['tv_episode', 'tv_season', 'tv_season_soon'].includes(kind)) return 'series';
  if (kind === 'wrapped' || kind === 'fil_daily') return 'stats';
  return 'spaces';
};

/** Le filtre d'une notification du compte. */
export const filterOfKind = (kind: string): NotifFilter => {
  if (['release_today', 'now_streaming', 'common_wish'].includes(kind)) return 'films';
  if (kind === 'booking_check' || kind === 'screening_rate') return 'seances';
  if (['tv_episode', 'tv_season', 'tv_season_soon'].includes(kind)) return 'series';
  if (kind === 'wrapped' || kind === 'fil_daily') return 'stats';
  return 'spaces';
};

/** Le filtre d'une notification de l'appareil (séance à noter, bilans). */
export const filterOfLocal = (type: string): NotifFilter => (type === 'screening' ? 'seances' : 'stats');

/** Ce qui attend une réponse : invitations, votes, verdicts, séance proposée. */
export const TODO_KINDS = ['watch_invite', 'vote_reminder', 'plan_proposed', 'verdict_request', 'plan_rate', 'screening_rate'];
export const isTodoKind = (kind: string, read: boolean): boolean => !read && TODO_KINDS.includes(kind);

export type NotifGroup = 'today' | 'week' | 'earlier';
const DAY = 24 * 3600 * 1000;
export const groupOf = (ts: number, now: number): NotifGroup => {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  if (ts >= start.getTime()) return 'today';
  if (ts >= start.getTime() - 6 * DAY) return 'week';
  return 'earlier';
};

export const isExpired = (expiresAt: string | null | undefined, now: number): boolean =>
  !!expiresAt && new Date(expiresAt).getTime() <= now;

/** Jours entiers avant l'effacement (0 = aujourd'hui), ou null sans date de fin. */
export const daysLeft = (expiresAt: string | null | undefined, now: number): number | null => {
  if (!expiresAt) return null;
  const left = new Date(expiresAt).getTime() - now;
  return left <= 0 ? 0 : Math.ceil(left / DAY);
};

export interface FeedEntry<T> {
  key: string;
  ts: number;
  filter: NotifFilter;
  todo: boolean;
  read: boolean;
  item: T;
}

/** Les plus récentes d'abord ; à date égale, l'ordre d'arrivée est gardé. */
export const sortFeed = <T>(entries: FeedEntry<T>[]): FeedEntry<T>[] =>
  entries
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) => b.entry.ts - a.entry.ts || a.index - b.index)
    .map(({ entry }) => entry);

/** Ce qu'efface « Vider » : jamais ce qui attend une réponse. */
export const clearable = <T>(entries: FeedEntry<T>[], onlyRead: boolean): FeedEntry<T>[] =>
  entries.filter((entry) => !entry.todo && (!onlyRead || entry.read));
