import React, { lazy, Suspense, useEffect, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import type { Movie } from '../../types';
import { useLanguage } from '../../contexts/LanguageContext';
import { mayHaveYearLists } from '../../services/yearLists';
import { haptics } from '../../utils/haptics';
import { MIN_LIST_FILMS } from '../../utils/yearLists';

const YearListsSheet = lazy(() => import('./YearListsSheet'));

/**
 * Les portes d'entrée du top 5 et de la tier list : le calendrier (onglet
 * Année), le Profil et les Stats envoient un événement, l'app ouvre l'écran.
 */
const OPEN_EVENT = 'bitter:open-year-lists';

/** En début d'année, l'année à raconter est encore la précédente. */
export const featuredYear = (now = new Date()) => now.getFullYear() - (now.getMonth() < 6 ? 1 : 0);

export const openYearLists = (year: number) => window.dispatchEvent(new CustomEvent<number>(OPEN_EVENT, { detail: year }));

/** Trois films de l'année ne suffisent pas encore en janvier : on raconte alors celle d'avant. */
const yearToOpen = (movies: readonly Movie[], year: number) =>
  year === new Date().getFullYear() && !mayHaveYearLists(movies, year, MIN_LIST_FILMS) && mayHaveYearLists(movies, year - 1, MIN_LIST_FILMS) ? year - 1 : year;

export const YearListsHost: React.FC<{ movies: Movie[]; userId?: string; firstName?: string; onToast?: (message: string) => void }> = ({ movies, userId, firstName, onToast }) => {
  const [year, setYear] = useState<number | null>(null);
  useEffect(() => {
    const onOpen = (event: Event) => {
      haptics.medium();
      setYear(yearToOpen(movies, (event as CustomEvent<number>).detail));
    };
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_EVENT, onOpen);
  }, [movies]);
  if (year == null) return null;
  return (
    <Suspense fallback={null}>
      <YearListsSheet key={year} year={year} movies={movies} userId={userId} firstName={firstName} onToast={onToast} onClose={() => setYear(null)} />
    </Suspense>
  );
};

/** La ligne du Profil et des Stats, sous celle du Wrapped. */
export const YearListsRow: React.FC<{ movies: readonly Movie[]; year?: number; onOpen?: () => void }> = ({ movies, year = featuredYear(), onOpen }) => {
  const { t } = useLanguage();
  if (!mayHaveYearLists(movies, year, MIN_LIST_FILMS)) return null;
  return (
    <button
      type="button"
      onClick={() => {
        onOpen?.();
        // Laisse la fenêtre d'où l'on vient se refermer, sinon les deux se superposent.
        window.setTimeout(() => openYearLists(year), onOpen ? 250 : 0);
      }}
      className="flex w-full items-center gap-3 rounded-[22px] border border-sand bg-white px-4 py-3.5 text-left text-charcoal active:scale-[0.99] dark:border-white/5 dark:bg-[#1a1a1a] dark:text-white"
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-charcoal font-['Anton',Impact,sans-serif] text-[17px] text-white dark:bg-white dark:text-charcoal">5</span>
      <span className="min-w-0 flex-1">
        <b className="block text-[15px] font-black tracking-[-0.02em]">{t('yearLists.row.title', { year })}</b>
        <small className="text-[12px] font-semibold opacity-70">{t('yearLists.row.sub')}</small>
      </span>
      <ChevronRight size={18} />
    </button>
  );
};
