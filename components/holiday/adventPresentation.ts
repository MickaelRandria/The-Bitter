import type { AdventCase } from '../../utils/advent';
export type Translate = (key: string, params?: Record<string, string | number>) => string;

export function caseTitle(c: AdventCase, t: Translate, lang: string, revealed = true): string {
  if ((c.kind === 'quiz' || c.kind === 'blind') && !revealed) return t('advent.title.' + c.kind);
  if (c.kind === 'xmas' && c.films?.length < 3) return t(c.films.length === 1 ? 'advent.oneClassic' : 'advent.twoClassics');
  if (c.kind === 'month') {
    const month = new Intl.DateTimeFormat(lang, { month: 'long' }).format(new Date(2000, c.month! - 1, 15));
    return month.charAt(0).toLocaleUpperCase(lang) + month.slice(1);
  }
  if (c.kind === 'genre' || c.kind === 'actor') return c.name ?? '';
  if (c.kind === 'criterion') return t('criteria.' + c.criterion);
  if (c.kind === 'hours') return t('advent.hours', { n: (c.count ?? 0).toLocaleString(lang) });
  return c.film?.title ?? t('advent.title.' + c.kind);
}

export const casePoster = (c: AdventCase) => c.film?.poster ?? c.wall?.[0] ?? c.films?.find(f => f.poster)?.poster;
export const dateLabel = (day: number, lang: string) =>
  new Intl.DateTimeFormat(lang, { month: 'long', day: 'numeric' }).format(new Date(2000, 11, day));
