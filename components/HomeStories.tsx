import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, Plus } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { SharedSpace } from '../services/supabase';
import { SpaceOverview } from '../services/spaceTodo';
import { haptics } from '../utils/haptics';
import { resizeTmdbImage, tmdbImage } from '../utils/tmdbImage';
import { tintOf } from '../utils/spaceLook';
import { DAILY_FILMS } from '../config/dailyFilms';
import { parisDay, planFor } from '../utils/dailyFil';
import { onCinemaFilChange, readFilLocal } from '../services/cinemaFil';
import { readSpacesOpen, sortSpaces, summarizeSpaces, writeSpacesOpen } from '../utils/homeSpaces';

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

const ANTON = "font-['Anton',Impact,sans-serif]";
const storage = (): Storage | undefined => (typeof window === 'undefined' ? undefined : window.localStorage);

/** La pastille du Fil : une mini affiche floutée, « FIL » dessus. */
const FilChip: React.FC<{ poster: string }> = ({ poster }) => (
  <span className="relative isolate flex h-[30px] w-[22px] shrink-0 items-end justify-center overflow-hidden rounded-[4px] bg-[#0b0b0b] ring-[1.5px] ring-charcoal dark:ring-bitter-lime">
    <img src={poster} alt="" className="absolute inset-0 -z-10 h-full w-full scale-125 object-cover blur-[1.5px] saturate-[1.3] opacity-85" />
    <b className={`${ANTON} mb-[3px] text-[8px] font-normal tracking-[0.06em] text-bitter-lime`}>FIL</b>
  </span>
);

/** Le nom d'un espace tient sur la carte sans couper un mot : plus il est long, plus il est petit. */
const titleSize = (title: React.ReactNode): number => {
  const longest = typeof title === 'string' ? Math.max(0, ...title.split(/\s+/).map((w) => w.length)) : 0;
  if (longest <= 6) return 21;
  if (longest <= 8) return 17;
  if (longest <= 10) return 14;
  return 12;
};

/** Une grande carte affiche, avec du grain : le Fil, ou un espace. */
const BigCard: React.FC<{
  image?: string;
  tint?: string;
  blur?: boolean;
  big?: boolean;
  title: React.ReactNode;
  sub: string;
  hot: boolean;
  play?: boolean;
  ariaLabel: string;
  onClick: () => void;
}> = ({ image, tint, blur, big, title, sub, hot, play, ariaLabel, onClick }) => (
  <button
    type="button"
    role="listitem"
    aria-label={ariaLabel}
    onClick={() => {
      haptics.soft();
      onClick();
    }}
    className={`relative isolate shrink-0 snap-start overflow-hidden rounded-[20px] bg-[#151515] text-left shadow-[0_10px_24px_rgba(0,0,0,0.2)] transition-transform active:scale-[0.97] dark:shadow-[0_10px_24px_rgba(0,0,0,0.5)] ${
      big ? 'h-[236px] w-[160px]' : 'h-[208px] w-[104px]'
    }`}
    style={tint && !image ? { background: tint } : undefined}
  >
    {image && (
      <img
        src={image}
        alt=""
        loading="lazy"
        className={`absolute inset-0 -z-10 h-full w-full object-cover ${blur ? 'scale-110 blur-[5px] saturate-[1.2]' : ''}`}
      />
    )}
    <span className="absolute inset-0 bg-[linear-gradient(180deg,rgba(0,0,0,0)_35%,rgba(0,0,0,0.55)_62%,rgba(0,0,0,0.88))]" />
    <span className="film-grain absolute inset-0" />
    <span className="absolute inset-x-3 bottom-3 flex flex-col">
      <span className={`${ANTON} line-clamp-3 break-words uppercase leading-[0.95] text-[#F1EDE1]`} style={{ fontSize: big ? 34 : titleSize(title) }}>
        {title}
      </span>
      <i className="mb-2 mt-2.5 block h-px bg-white/35" />
      <span className="flex items-center justify-between gap-2">
        <span
          className={`font-extrabold uppercase tracking-[0.2em] ${big ? 'text-[11px]' : 'text-[9.5px]'} ${hot ? 'text-bitter-lime' : 'text-white/80'}`}
        >
          {sub}
        </span>
        {play && (
          <span className="flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full bg-bitter-lime">
            <svg width="10" height="12" viewBox="0 0 10 12" aria-hidden="true">
              <path d="M1 1l8 5-8 5z" fill="#111" />
            </svg>
          </span>
        )}
      </span>
    </span>
  </button>
);

/**
 * Le Fil du jour et les espaces, sous le titre de l'accueil. Pliée (par défaut) :
 * une ligne, « Fil du jour | 4 espaces · 2 t'attendent ⌄ ». Dépliée : de grandes
 * cartes affiches, le Fil en premier. Le choix est gardé d'une visite à l'autre.
 */
const HomeStories: React.FC<Props> = ({ profileId, onOpenFil, spaces, overview, onOpenSpace, onOpenWaiting, onCreate }) => {
  const { t } = useLanguage();
  const day = parisDay(Date.now());
  const plan = useMemo(() => planFor(DAILY_FILMS, day), [day]);
  const filChipPoster = useMemo(() => tmdbImage(plan.mystery.film.p, 'w92'), [plan]);
  const filCardPoster = useMemo(() => tmdbImage(plan.mystery.film.p, 'w342'), [plan]);
  const [openedAt, setOpenedAt] = useState(() => readFilLocal(profileId).openedAt);
  useEffect(() => {
    const refresh = () => setOpenedAt(readFilLocal(profileId).openedAt);
    refresh();
    return onCinemaFilChange(refresh);
  }, [profileId]);
  const filOpened = !!openedAt && parisDay(openedAt) === day;

  const [open, setOpen] = useState(() => readSpacesOpen(storage()));
  const toggle = () => {
    haptics.soft();
    setOpen((was) => {
      writeSpacesOpen(storage(), !was);
      return !was;
    });
  };

  const pendingOf = (space: SharedSpace) => overview.get(space.id)?.pending ?? 0;
  const sorted = sortSpaces(spaces, pendingOf);
  const summary = summarizeSpaces(spaces, pendingOf);
  const canFold = summary.total > 0;
  const expanded = open && canFold;

  return (
    <div>
      <div className="flex h-[38px] items-center gap-2.5 whitespace-nowrap text-[13.5px] font-bold text-stone-500 dark:text-stone-400">
        <button
          type="button"
          onClick={() => {
            haptics.soft();
            onOpenFil();
          }}
          aria-label={t('cineFil.headerLabel')}
          className="flex shrink-0 items-center gap-2 font-black text-charcoal transition-transform active:scale-95 dark:text-white"
        >
          <FilChip poster={filChipPoster} />
          {t('home.filLine')}
          {!filOpened && <span className="h-1.5 w-1.5 rounded-full bg-bitter-lime" aria-hidden="true" />}
        </button>
        {(canFold || onCreate) && <span className="h-4 w-px shrink-0 bg-stone-200 dark:bg-white/15" aria-hidden="true" />}
        {canFold ? (
          <button
            type="button"
            onClick={toggle}
            aria-expanded={expanded}
            aria-controls="home-spaces-cards"
            aria-label={t(expanded ? 'home.spacesHide' : 'home.spacesShow')}
            className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
          >
            <span className="min-w-0 flex-1 truncate">
              {t(summary.total === 1 ? 'home.spacesOne' : 'home.spacesMany', { count: String(summary.total) })}
              {summary.waiting > 0 && (
                <>
                  {' · '}
                  <b className="font-black text-charcoal dark:text-white">
                    {t(summary.waiting === 1 ? 'home.spacesWaitingOne' : 'home.spacesWaitingMany', { count: String(summary.waiting) })}
                  </b>
                </>
              )}
            </span>
            <span className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-full bg-stone-100 text-charcoal dark:bg-white/10 dark:text-white">
              <ChevronDown size={16} strokeWidth={2.6} className={`transition-transform duration-300 ${expanded ? 'rotate-180' : ''}`} />
            </span>
          </button>
        ) : (
          onCreate && (
            <button
              type="button"
              onClick={() => {
                haptics.soft();
                onCreate();
              }}
              className="flex min-w-0 flex-1 items-center gap-1 truncate text-left"
            >
              {t('home.spacesNone')} <span aria-hidden="true">›</span>
            </button>
          )
        )}
      </div>

      {canFold && (
        <div
          id="home-spaces-cards"
          className={`-mx-6 grid transition-[grid-template-rows,opacity] duration-300 ease-out ${expanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}
          aria-hidden={!expanded}
          inert={!expanded}
        >
          <div className="overflow-hidden">
            <div className="flex snap-x items-end gap-2 overflow-x-auto px-6 pb-3 pt-3 no-scrollbar scroll-px-6" role="list">
              <BigCard
                big
                blur
                image={filCardPoster}
                title={
                  <>
                    {t('home.filCardTop')}
                    <br />
                    {t('home.filCardBottom')}
                  </>
                }
                sub={t('home.filSession', { n: String(plan.number) })}
                hot={!filOpened}
                play
                ariaLabel={t('cineFil.headerLabel')}
                onClick={onOpenFil}
              />
              {sorted.map((space) => {
                const pending = pendingOf(space);
                const poster = overview.get(space.id)?.posters?.[0];
                return (
                  <BigCard
                    key={space.id}
                    image={poster ? resizeTmdbImage(poster, 'w342') : undefined}
                    tint={tintOf(space)}
                    title={space.name}
                    sub={pending > 0 ? t('home.spaceCardWaiting', { count: String(pending) }) : t('home.spaceCardAdmit')}
                    hot={pending > 0}
                    ariaLabel={pending > 0 ? t('home.storyWaiting', { name: space.name, count: String(pending) }) : space.name}
                    onClick={() => (pending > 0 ? onOpenWaiting(space) : onOpenSpace(space))}
                  />
                );
              })}
              {onCreate && (
                <button
                  type="button"
                  role="listitem"
                  onClick={() => {
                    haptics.soft();
                    onCreate();
                  }}
                  className="flex h-[208px] w-[104px] shrink-0 snap-start flex-col items-center justify-center gap-2 rounded-[20px] border-[1.5px] border-dashed border-stone-300 text-stone-500 transition-transform active:scale-[0.97] dark:border-white/20 dark:text-stone-400"
                >
                  <Plus size={22} strokeWidth={2.4} />
                  <span className="text-[11px] font-black uppercase tracking-[0.14em]">{t('home.storyCreate')}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default HomeStories;
