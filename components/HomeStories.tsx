import React, { useEffect, useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { SharedSpace } from '../services/supabase';
import { SpaceOverview } from '../services/spaceTodo';
import { haptics } from '../utils/haptics';
import { resizeTmdbImage, tmdbImage } from '../utils/tmdbImage';
import { tintOf } from '../utils/spaceLook';
import { DAILY_FILMS } from '../config/dailyFilms';
import { parisDay, planFor } from '../utils/dailyFil';
import { onCinemaFilChange, readFilLocal } from '../services/cinemaFil';

interface Props {
  profileId: string;
  onOpenFil: () => void;
  /** Sans compte : seul le Fil du jour. */
  spaces: SharedSpace[];
  overview: Map<string, SpaceOverview>;
  onOpenSpace: (space: SharedSpace) => void;
  /** Un espace où l'on t'attend : ce qui t'attend, directement. */
  onOpenWaiting: (space: SharedSpace) => void;
  onCreate?: () => void;
}

const Bubble: React.FC<{
  label: string;
  ring: boolean;
  badge?: number;
  ariaLabel: string;
  onClick: () => void;
  children: React.ReactNode;
}> = ({ label, ring, badge, ariaLabel, onClick, children }) => (
  <button
    type="button"
    onClick={() => {
      haptics.soft();
      onClick();
    }}
    aria-label={ariaLabel}
    className="flex w-[62px] shrink-0 flex-col items-center gap-1.5 active:scale-95 transition-transform"
  >
    <span
      className={`relative flex h-[56px] w-[56px] rounded-full p-[2px] ${
        ring ? 'bg-bitter-lime' : 'border-[1.5px] border-stone-200 dark:border-white/15'
      }`}
    >
      <span className="relative flex flex-1 overflow-hidden rounded-full border-2 border-cream dark:border-[#0c0c0c]">{children}</span>
      {!!badge && (
        <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-cream bg-bitter-lime px-1 text-[10px] font-black text-charcoal dark:border-[#0c0c0c]">
          {badge}
        </span>
      )}
    </span>
    <span className="max-w-[62px] truncate text-[11px] font-bold text-charcoal dark:text-stone-200">{label}</span>
  </button>
);

/**
 * La rangée de bulles sous le titre de l'accueil : le Fil du jour d'abord, puis
 * les espaces (ceux qui t'attendent en premier), puis « Créer ». Le Fil et les
 * espaces y sont au même niveau, comme des stories.
 */
const HomeStories: React.FC<Props> = ({ profileId, onOpenFil, spaces, overview, onOpenSpace, onOpenWaiting, onCreate }) => {
  const { t } = useLanguage();
  const day = parisDay(Date.now());
  const filPoster = useMemo(() => tmdbImage(planFor(DAILY_FILMS, day).mystery.film.p, 'w185'), [day]);
  const [openedAt, setOpenedAt] = useState(() => readFilLocal(profileId).openedAt);
  useEffect(() => {
    const refresh = () => setOpenedAt(readFilLocal(profileId).openedAt);
    refresh();
    return onCinemaFilChange(refresh);
  }, [profileId]);
  const filOpened = !!openedAt && parisDay(openedAt) === day;

  const pendingOf = (space: SharedSpace) => overview.get(space.id)?.pending ?? 0;
  const sorted = [...spaces].sort((a, b) => pendingOf(b) - pendingOf(a));

  return (
    <div className="-mx-6 flex gap-1.5 overflow-x-auto px-5 pb-0.5 no-scrollbar" role="list">
      <Bubble label={t('home.storyFil', { day: String(Number(day.slice(-2))) })} ring={!filOpened} ariaLabel={t('cineFil.headerLabel')} onClick={onOpenFil}>
        <span className="relative isolate flex flex-1 items-center justify-center bg-[#0b0b0b]">
          <img src={filPoster} alt="" className="absolute inset-0 -z-10 h-full w-full scale-125 object-cover blur-[3px] saturate-150 opacity-80" />
          <span className="text-[11px] font-black tracking-[0.1em] text-bitter-lime">FIL</span>
        </span>
      </Bubble>
      {sorted.map((space) => {
        const pending = pendingOf(space);
        const poster = overview.get(space.id)?.posters?.[0];
        return (
          <Bubble
            key={space.id}
            label={space.name}
            ring={pending > 0}
            badge={pending}
            ariaLabel={pending > 0 ? t('home.storyWaiting', { name: space.name, count: String(pending) }) : space.name}
            onClick={() => (pending > 0 ? onOpenWaiting(space) : onOpenSpace(space))}
          >
            {poster ? (
              <img src={resizeTmdbImage(poster, 'w92')} alt="" className="h-full w-full object-cover" />
            ) : (
              <span className="flex flex-1 items-center justify-center text-[15px] font-black text-white" style={{ background: tintOf(space) }}>
                {space.name.slice(0, 1).toUpperCase()}
              </span>
            )}
          </Bubble>
        );
      })}
      {onCreate && (
        <Bubble label={t('home.storyCreate')} ring={false} ariaLabel={t('home.storyCreate')} onClick={onCreate}>
          <span className="flex flex-1 items-center justify-center text-stone-400">
            <Plus size={22} strokeWidth={2.4} />
          </span>
        </Bubble>
      )}
    </div>
  );
};

export default HomeStories;
