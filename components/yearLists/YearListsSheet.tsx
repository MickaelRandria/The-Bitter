import React, { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Loader2, Share2, X } from 'lucide-react';
import type { Movie } from '../../types';
import { useLanguage } from '../../contexts/LanguageContext';
import { backdropKey, useBackdrops } from '../../services/backdrops';
import { fetchTextlessPoster } from '../../services/tmdb';
import { loadYearLists, localYearLists, saveYearLists, yearListFilms } from '../../services/yearLists';
import { calendarHistory } from '../../utils/calendarAgenda';
import { haptics } from '../../utils/haptics';
import { shareFile } from '../../utils/shareImage';
import { canvasImage, resizeTmdbImage, type TmdbImageSize } from '../../utils/tmdbImage';
import { useDialog } from '../../utils/useDialog';
import {
  EMPTY_LISTS,
  HONOURS,
  listSummary,
  MIN_LIST_FILMS,
  monthPacks,
  NAME_MAX,
  PRIZE_MAX,
  prizeOffers,
  prizesFor,
  tierOf,
  tierRows,
  TIERS,
  topOf,
  type ListFilm,
  type Tier,
  type YearLists,
} from '../../utils/yearLists';
import { displayName } from '../yearStories/YearStoriesSheet';
import type { YearListsStart } from './YearListsEntry';
import { drawWreath, renderPalmares, renderSelection, renderTierList, renderTop, type Line, type PosterFilm } from './renderYearLists';
import { YEAR_LISTS_CSS } from './yearListsCss';

const YearStoriesSheet = lazy(() => import('../yearStories/YearStoriesSheet'));

/*
 * « Ton top 5 » et « Ta tier list » de l'année, sur les films sortis en France.
 *
 *   entrée → tri mois par mois → tier list → top 5 → affiches
 *
 * Les notes rangent tout d'avance, on ne fait que corriger. Chaque geste est
 * enregistré aussitôt : on peut fermer à n'importe quel moment.
 */

type Screen = 'home' | 'months' | 'tiers' | 'top' | 'compose' | 'prizes' | 'posters';
type PosterId = 'palmares' | 'selection' | 'top' | 'tiers';
const POSTERS: PosterId[] = ['palmares', 'selection', 'top', 'tiers'];
type T = (key: string, params?: Record<string, string | number>) => string;

const PRESETS = ['bitter', 'simple', 'raw'] as const;
const presetNames = (t: T, preset: string) => TIERS.map((i) => t(`yearLists.names.${preset}.${i}`));
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** La taille d'image juste au-dessus de ce que l'écran affiche vraiment. */
const sizeFor = (width: number): TmdbImageSize => {
  const px = width * Math.min(3, window.devicePixelRatio || 1);
  return px <= 185 ? 'w185' : px <= 342 ? 'w342' : px <= 500 ? 'w500' : 'w780';
};

const Poster: React.FC<{ film: ListFilm; width: number }> = ({ film, width }) => {
  const [broken, setBroken] = useState(false);
  const src = resizeTmdbImage(film.posterUrl, sizeFor(width));
  return src && !broken ? <img src={canvasImage(src)} crossOrigin="anonymous" alt="" draggable={false} onError={() => setBroken(true)} /> : <em>{film.title}</em>;
};

// ── Le tri, un mois par écran ───────────────────────────────────────────────

const AW = 92;
const AH = 138;
const LABEL = 132;
/** Plus tu as aimé, plus c'est grand : la même règle que sur l'affiche. */
const WEIGHTS = [1.3, 1.1, 1, 0.9, 0.8];
const LABEL_SIZES = [33, 28, 25, 23, 21];
const EMPTY_ROW = 52;

interface Spot {
  x: number;
  y: number;
  k: number;
  z: number;
}

/** Où va chaque affiche : rangées pleines pondérées, rangées vides repliées. */
const layoutRows = (rows: ListFilm[][], width: number, height: number) => {
  const full = rows.filter((r) => r.length).length;
  const weights = rows.map((r, i) => (r.length ? WEIGHTS[i] : 0));
  const unit = Math.min(132, (height - (5 - full) * EMPTY_ROW) / weights.reduce((a, b) => a + b, 0));
  const heights = weights.map((w) => Math.min(164, unit * w));
  const empty = full < 5 ? (height - heights.reduce((a, b) => a + b, 0)) / (5 - full) : 0;
  const room = width - LABEL - 16;
  const spots = new Map<string, Spot>();
  let y = 0;
  const bands = rows.map((list, i) => {
    const h = list.length ? heights[i] : empty;
    const n = list.length;
    const max = (h - 16) / AH;
    // Les affiches rétrécissent jusqu'à 70 % avant de se chevaucher.
    const k = Math.min(max, Math.max(max * 0.7, (room - 7 * (n - 1)) / Math.max(1, n) / AW));
    const step = Math.min(AW * k + 7, (room - AW * k) / Math.max(1, n - 1));
    list.forEach((f, j) => spots.set(f.key, { x: LABEL + j * step, y: y + (h - AH * k) / 2, k, z: 30 - j }));
    const band = { top: y, height: h };
    y += h;
    return band;
  });
  return { bands, spots };
};

const place = (s: Spot) => `translate(${s.x}px,${s.y}px) scale(${s.k})`;
/** Un mot trop long pour la colonne des noms rétrécit au lieu de passer sous les affiches. */
const labelSize = (name: string, size: number) => {
  const longest = Math.max(...name.split(' ').map((w) => w.length));
  return Math.min(size, Math.floor(108 / (longest * 0.48)));
};

interface MonthBoardProps {
  films: ListFilm[];
  tiers: YearLists['tiers'];
  names: string[];
  note: (n: number) => string;
  onMove: (film: ListFilm, tier: Tier) => void;
  onTap: (film: ListFilm) => void;
  onDrag: (film: ListFilm | null) => void;
  picked?: string;
}

const MonthBoard: React.FC<MonthBoardProps> = ({ films, tiers, names, note, onMove, onTap, onDrag, picked }) => {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [over, setOver] = useState<number | null>(null);
  const drag = useRef<{ x: number; y: number; spot: Spot; row: number; moved: boolean } | null>(null);
  const justDragged = useRef(false);

  useLayoutEffect(() => {
    const node = box.current;
    if (!node) return;
    const measure = () => setSize({ w: node.clientWidth, h: node.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const rows = useMemo(() => tierRows(films, tiers), [films, tiers]);
  const { bands, spots } = useMemo(() => layoutRows(rows, size.w, size.h), [rows, size]);

  const end = (film: ListFilm, node: HTMLElement, cancelled: boolean) => {
    const d = drag.current;
    drag.current = null;
    if (!d?.moved) return;
    node.classList.remove('dr');
    // Lâchée dans sa propre rangée, l'affiche revient à sa place d'elle-même.
    node.style.transform = place(d.spot);
    setOver(null);
    onDrag(null);
    justDragged.current = true;
    window.setTimeout(() => (justDragged.current = false), 60);
    if (!cancelled && d.row !== tierOf(film, tiers)) {
      haptics.medium();
      onMove(film, d.row as Tier);
    }
  };

  return (
    <div ref={box} className="yl-mo">
      {bands.map((b, i) => (
        <div key={i} className={`yl-rg${rows[i].length ? '' : ' vi'}${over === i ? ' on' : ''}`} style={{ top: b.top, height: b.height }}>
          <b className="ant" style={{ fontSize: rows[i].length ? labelSize(names[i], LABEL_SIZES[i]) : 20 }}>{names[i]}</b>
        </div>
      ))}
      {size.h > 0 &&
        films.map((film) => {
          const spot = spots.get(film.key)!;
          return (
            <button
              key={film.key}
              type="button"
              className={`af${picked === film.key ? ' on' : ''}`}
              aria-label={`${film.title}, ${note(film.note)}, ${names[tierOf(film, tiers)]}`}
              style={{ transform: place(spot), zIndex: spot.z }}
              onPointerDown={(e) => {
                if (e.button !== 0 || drag.current) return;
                drag.current = { x: e.clientX, y: e.clientY, spot, row: tierOf(film, tiers), moved: false };
                e.currentTarget.setPointerCapture(e.pointerId);
              }}
              onPointerMove={(e) => {
                const d = drag.current;
                if (!d) return;
                const dx = e.clientX - d.x;
                const dy = e.clientY - d.y;
                if (!d.moved) {
                  if (Math.hypot(dx, dy) < 7) return;
                  d.moved = true;
                  e.currentTarget.classList.add('dr');
                  haptics.soft();
                  onDrag(film);
                }
                // L'affiche reste entière à l'écran, même si le doigt descend sur le bouton.
                const k = d.spot.k * 1.1;
                const x = Math.max(4, Math.min(size.w - AW * k - 4, d.spot.x + dx));
                const y = Math.max(0, Math.min(size.h - AH * k, d.spot.y + dy));
                e.currentTarget.style.transform = `translate(${x}px,${y}px) scale(${k})`;
                const middle = d.spot.y + dy + (AH * d.spot.k) / 2;
                let row = 0;
                bands.forEach((b, i) => {
                  if (middle >= b.top) row = i;
                });
                if (row !== d.row) haptics.soft();
                d.row = row;
                setOver(row);
              }}
              onPointerUp={(e) => end(film, e.currentTarget, false)}
              onPointerCancel={(e) => end(film, e.currentTarget, true)}
              onClick={() => !justDragged.current && onTap(film)}
            >
              <Poster film={film} width={AW * 1.2} />
            </button>
          );
        })}
    </div>
  );
};

// ── Le top 5, à remettre dans l'ordre ───────────────────────────────────────

const TopBoard: React.FC<{ films: ListFilm[]; imageOf: (f: ListFilm) => string | undefined; onOrder: (keys: string[]) => void; hint: string }> = ({
  films,
  imageOf,
  onOrder,
  hint,
}) => {
  const box = useRef<HTMLDivElement>(null);
  const [h, setH] = useState(0);
  const [order, setOrder] = useState(() => films.map((f) => f.key));
  const orderRef = useRef(order);
  const drag = useRef<{ key: string; start: number; y: number; moved: boolean } | null>(null);
  const keys = films.map((f) => f.key).join('|');

  useEffect(() => {
    orderRef.current = keys.split('|');
    setOrder(orderRef.current);
  }, [keys]);

  useLayoutEffect(() => {
    const node = box.current;
    if (!node) return;
    const measure = () => setH(Math.min(118, Math.floor(node.clientHeight / 5)));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const move = (key: string, to: number) => {
    const next = orderRef.current.filter((k) => k !== key);
    next.splice(to, 0, key);
    orderRef.current = next;
    setOrder(next);
  };
  const end = (node: HTMLElement) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    node.classList.remove('dr');
    node.style.transform = `translateY(${orderRef.current.indexOf(d.key) * h}px)`;
    if (d.moved) onOrder(orderRef.current);
  };

  return (
    <div ref={box} className="yl-t5">
      {films.map((f) => {
        const at = order.indexOf(f.key);
        const src = imageOf(f);
        return (
          <div
            key={f.key}
            className="yl-tr5"
            role="button"
            tabIndex={0}
            aria-label={`${at + 1}. ${f.title}. ${hint}`}
            // Pendant le geste, c'est le doigt qui place la ligne.
            style={{ height: h ? h - 2 : 0, transform: `translateY(${drag.current?.key === f.key ? drag.current.y : at * h}px)` }}
            onPointerDown={(e) => {
              if (e.button !== 0 || drag.current) return;
              drag.current = { key: f.key, start: e.clientY - at * h, y: at * h, moved: false };
              e.currentTarget.setPointerCapture(e.pointerId);
              e.currentTarget.classList.add('dr');
            }}
            onPointerMove={(e) => {
              const d = drag.current;
              if (!d || d.key !== f.key || !h) return;
              const y = Math.max(0, Math.min((films.length - 1) * h, e.clientY - d.start));
              d.y = y;
              e.currentTarget.style.transform = `translateY(${y}px)`;
              const to = Math.round(y / h);
              if (to !== orderRef.current.indexOf(f.key)) {
                d.moved = true;
                haptics.soft();
                move(f.key, to);
              }
            }}
            onPointerUp={(e) => end(e.currentTarget)}
            onPointerCancel={(e) => end(e.currentTarget)}
            onKeyDown={(e) => {
              const to = at + (e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0);
              if (to === at || to < 0 || to >= films.length) return;
              e.preventDefault();
              move(f.key, to);
              onOrder(orderRef.current);
            }}
          >
            {src && <img src={canvasImage(src)} crossOrigin="anonymous" alt="" draggable={false} />}
            <b className="ant">{at + 1}</b>
            <span className="big">{f.title}</span>
          </div>
        );
      })}
    </div>
  );
};

/** La couronne du prix, tracée avec le même dessin que l'affiche. */
const Wreath: React.FC = () => {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, 720, 384);
    drawWreath(ctx, 0, 0, 720);
  }, []);
  return <canvas ref={ref} width={720} height={384} aria-hidden="true" />;
};

// ── L'écran ─────────────────────────────────────────────────────────────────

interface Props {
  year: number;
  movies: Movie[];
  userId?: string;
  firstName?: string;
  /** L'écran d'arrivée ; sans lui, le choix entre le top et la tier list. */
  start?: YearListsStart;
  onClose: () => void;
  /** La tier list est allée jusqu'au classement complet. */
  onRanked?: () => void;
  onToast?: (message: string) => void;
}

export default function YearListsSheet({ year, movies, userId, firstName, start, onClose, onRanked, onToast }: Props) {
  const { t, language } = useLanguage();
  const locale = language === 'fr' ? 'fr-FR' : 'en-US';
  const dialog = useDialog(onClose, t('yearLists.title', { year }));
  const one = useCallback((n: number) => n.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }), [locale]);
  const months = useMemo(
    () => Array.from({ length: 12 }, (_, m) => new Intl.DateTimeFormat(locale, { month: 'long' }).format(new Date(2024, m, 1))),
    [locale]
  );

  const [films, setFilms] = useState<ListFilm[] | null>(null);
  const [lists, setLists] = useState<YearLists>(EMPTY_LISTS);
  const [screen, setScreen] = useState<Screen>('home');
  const [pack, setPack] = useState(0);
  const [picked, setPicked] = useState<ListFilm | null>(null);
  const [dragged, setDragged] = useState<ListFilm | null>(null);
  const [naming, setNaming] = useState<string[] | null>(null);
  const [picks, setPicks] = useState<string[]>([]);
  const [prizeAt, setPrizeAt] = useState(0);
  const [slide, setSlide] = useState(0);
  const [classic, setClassic] = useState(false);

  // Le compte d'abord : ranger avant d'avoir la dernière version l'écraserait.
  useEffect(() => {
    let alive = true;
    Promise.all([yearListFilms(movies, year), loadYearLists(userId, year)])
      .then(([list, saved]) => {
        if (!alive) return;
        setLists(saved);
        setFilms(list);
        if (start && list.length >= MIN_LIST_FILMS) {
          // Comme le bouton « Ta tier list » : chaque film garde sa rangée dès le premier tri.
          if (!saved.tiers && start !== 'posters') setLists(saveYearLists(userId, year, { tiers: Object.fromEntries(list.map((f) => [f.key, tierOf(f, null)])) }));
          if (start === 'posters') setSlide(POSTERS.indexOf('tiers'));
          setScreen(start);
        }
      })
      .catch(() => {
        if (!alive) return;
        setLists(localYearLists(userId, year));
        setFilms([]);
      });
    return () => {
      alive = false;
    };
    // Les films sont relevés à l'ouverture : une synchro en cours ne doit pas redistribuer l'écran sous le doigt.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [year, userId]);

  const save = useCallback((patch: Partial<YearLists>) => setLists(saveYearLists(userId, year, patch)), [userId, year]);

  const all = useMemo(() => films ?? [], [films]);
  const enough = all.length >= MIN_LIST_FILMS;
  const names = useMemo(() => lists.names ?? presetNames(t, 'bitter'), [lists.names, language]); // eslint-disable-line react-hooks/exhaustive-deps
  const packs = useMemo(() => monthPacks(all, year), [all, year]);
  const rows = useMemo(() => tierRows(all, lists.tiers), [all, lists.tiers]);
  const top = useMemo(() => topOf(all, lists), [all, lists]);
  const best = useMemo(() => all.slice(0, 5), [all]);
  const prizeLabel = useCallback((p: string) => t(`yearLists.prize.${p}`), [t]);
  const named = useMemo(() => best.slice(1), [best]);
  const prizes = useMemo(() => prizesFor(named, lists.prizes, prizeLabel), [named, lists.prizes, language]); // eslint-disable-line react-hooks/exhaustive-deps

  // Images larges : tête de mois et lignes du top.
  const heads = useMemo(() => packs.map((p) => p.films.reduce((a, f) => (f.note > a.note ? f : a))), [packs]);
  const backdrops = useBackdrops(useMemo(() => [...heads, ...top].map((f) => ({ tmdbId: f.tmdbId, mediaType: 'movie' })), [heads, top]));
  const wide = useCallback(
    (f: ListFilm) => {
      const src = f.tmdbId ? backdrops.get(backdropKey({ tmdbId: f.tmdbId, mediaType: 'movie' })) : null;
      if (src) return resizeTmdbImage(src, 'w1280');
      // Pas encore de réponse : rien plutôt qu'une affiche qui serait remplacée aussitôt.
      return src === null || !f.tmdbId ? resizeTmdbImage(f.posterUrl, 'w780') : undefined;
    },
    [backdrops]
  );

  // Les affiches sans texte, demandées une fois par film montré en grand.
  const [textless, setTextless] = useState<Record<string, string | null>>({});
  const asked = useRef(new Set<string>());
  const coverFilms = useMemo(() => [...new Set([top[0], ...best])].filter(Boolean), [top, best]);
  useEffect(() => {
    for (const f of coverFilms) {
      if (asked.current.has(f.key)) continue;
      asked.current.add(f.key);
      (f.tmdbId ? fetchTextlessPoster(f.tmdbId) : Promise.resolve(null))
        .catch(() => null)
        .then((url) => setTextless((m) => ({ ...m, [f.key]: url })));
    }
  }, [coverFilms]);
  const cover = (f?: ListFilm) => (f && f.key in textless ? textless[f.key] ?? resizeTmdbImage(f.posterUrl, 'w780') : undefined);

  const go = (next: Screen) => {
    haptics.soft();
    setPicked(null);
    setScreen(next);
  };
  const startTiers = () => {
    // Dès le premier tri, chaque film garde sa rangée même si sa note change ensuite.
    if (!lists.tiers) save({ tiers: Object.fromEntries(all.map((f) => [f.key, tierOf(f, null)])) });
    setPack(0);
    go('months');
  };
  const moveTo = (film: ListFilm, tier: Tier) => {
    save({ tiers: { ...Object.fromEntries(all.map((f) => [f.key, tierOf(f, lists.tiers)])), ...lists.tiers, [film.key]: tier } });
    setPicked(null);
  };
  const toPosters = (first: PosterId) => {
    setSlide(POSTERS.indexOf(first));
    go('posters');
  };

  const back: Partial<Record<Screen, () => void>> = {
    months: () => (pack ? setPack(pack - 1) : go('home')),
    tiers: () => go('home'),
    top: () => go('home'),
    compose: () => go('top'),
    prizes: () => (prizeAt ? setPrizeAt(prizeAt - 1) : go('posters')),
    posters: () => go('home'),
  };
  const bar = (center?: React.ReactNode, action?: React.ReactNode) => (
    <div className="yl-bar">
      <button type="button" className="ic" onClick={back[screen]} aria-label={t('yearLists.back')}><ChevronLeft size={24} /></button>
      {center ?? <span className="sp" />}
      {action}
      <button type="button" className="ic" onClick={onClose} aria-label={t('yearLists.close')}><X size={22} /></button>
    </div>
  );
  const head = (title: string, sub?: string) => (
    <div className="yl-hd">
      <h2 className="big">{title}</h2>
      {sub && <p>{sub}</p>}
    </div>
  );
  const filmsCount = (n: number) => t(n === 1 ? 'yearLists.films.one' : 'yearLists.films', { n });

  let content: React.ReactNode;
  if (!films) {
    content = (
      <>
        {bar()}
        <div className="yl-wait" role="status"><Loader2 size={26} /><p>{t('yearLists.loading', { year })}</p></div>
      </>
    );
  } else if (screen === 'home') {
    const cols = all.length >= 20 ? 5 : all.length >= 8 ? 4 : 2;
    const wall = all.slice(0, cols * 4);
    content = (
      <>
      <div className="yl-ac">
        <button type="button" disabled={!enough} onClick={() => go('top')}>
          {cover(top[0]) && <img className="yl-f" src={canvasImage(cover(top[0]))} crossOrigin="anonymous" alt="" />}
          <span>
            <b className="big">{t('yearLists.home.top', { n: enough ? top.length : 5 })}</b>
            {enough ? t(lists.top ? 'yearLists.home.topKept' : 'yearLists.home.topNew') : t('yearLists.home.locked', { n: MIN_LIST_FILMS, year })}
          </span>
        </button>
        {enough && (
          <button type="button" onClick={lists.tiers ? () => go('tiers') : startTiers}>
            <i style={{ gridTemplateColumns: `repeat(${cols},1fr)` }}>
              {wall.map((f) => <img key={f.key} src={canvasImage(resizeTmdbImage(f.posterUrl, sizeFor(430 / cols)))} crossOrigin="anonymous" alt="" />)}
            </i>
            <span>
              <b className="big">{t('yearLists.home.tiers')}</b>
              {t(packs.length > 1 ? 'yearLists.home.tiersMonths' : 'yearLists.home.tiersOne', { n: all.length, year })}
            </span>
          </button>
        )}
        <button type="button" className="yl-tr" onClick={() => setClassic(true)}>
          {t('yearLists.home.classic')}<ChevronRight size={20} />
        </button>
      </div>
      <button type="button" className="yl-x" onClick={onClose} aria-label={t('yearLists.close')}><X size={24} /></button>
      </>
    );
  } else if (screen === 'months') {
    const current = packs[pack];
    const image = wide(heads[pack]);
    const nameOf = (list: number[]) =>
      list.length === 0 ? '' : list.length === 1 ? months[list[0]] : t(list.length > 2 ? 'yearLists.months.to' : 'yearLists.months.and', { a: months[list[0]], b: months[list[list.length - 1]] });
    const title = current.months.length ? capital(nameOf(current.months)) : t('yearLists.months.all');
    const next = packs[pack + 1];
    content = (
      <>
        <div className="yl-mh">
          <div className="yl-ph">{image && <img key={image} className="yl-f" src={canvasImage(image)} crossOrigin="anonymous" alt="" />}</div>
          {bar(
            current.months.length ? (
              <div className="yl-fr">
                {months.map((m, i) => {
                  const k = packs.findIndex((p) => p.months.includes(i));
                  return (
                    <button key={m} type="button" disabled={k < 0} className={k >= 0 && k < pack ? 'vu' : ''} aria-current={k === pack ? 'step' : undefined} aria-label={m} onClick={() => { haptics.soft(); setPack(k); }}>
                      {m.charAt(0).toUpperCase()}
                    </button>
                  );
                })}
              </div>
            ) : undefined
          )}
          <div className="yl-mt" aria-live="polite">
            <h2 className={dragged ? 'big ft' : `ant${title.length > 11 ? ' lo' : ''}`}>{dragged ? dragged.title : title}</h2>
            <p className={dragged ? 'nt' : undefined}>
              {dragged ? t('yearLists.rated', { n: one(dragged.note) }) : pack ? filmsCount(current.films.length) : t('yearLists.months.hint', { films: filmsCount(current.films.length) })}
            </p>
          </div>
        </div>
        <MonthBoard key={pack} films={current.films} tiers={lists.tiers} names={names} note={one} picked={picked?.key} onMove={moveTo} onTap={setPicked} onDrag={setDragged} />
        <div className="yl-pi">
          <button type="button" className="bt" onClick={() => { if (next) { haptics.soft(); setPack(pack + 1); } else { onRanked?.(); go('tiers'); } }}>
            {next ? t('yearLists.months.next', { month: nameOf(next.months) }) : t('yearLists.months.done')}
          </button>
        </div>
      </>
    );
  } else if (screen === 'tiers') {
    const widths = all.length > 12 ? [66, 55, 46, 42, 40] : [104, 92, 80, 70, 64];
    content = (
      <>
        {bar(undefined, <button type="button" className="tx" onClick={() => setNaming([...names])}>{t('yearLists.tiers.names')}</button>)}
        {head(t('yearLists.home.tiers'), t('yearLists.tiers.hint'))}
        <div className="yl-sc yl-tl">
          {rows.map((list, i) => (
            <section key={i}>
              <header className="ant"><b style={{ fontWeight: 400, fontSize: [38, 33, 29, 25, 22][i] }}>{names[i]}</b><u>{list.length}</u></header>
              <div>
                {list.length === 0 && <p>{t('yearLists.tiers.empty')}</p>}
                {list.map((f) => (
                  <button key={f.key} type="button" className={`af${picked?.key === f.key ? ' on' : ''}`} style={{ width: widths[i], height: widths[i] * 1.5 }} aria-label={f.title} onClick={() => { haptics.soft(); setPicked(f); }}>
                    <Poster film={f} width={widths[i]} />
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
        <div className="yl-pi">
          <button type="button" className="bt g" onClick={startTiers}>{t('yearLists.tiers.again')}</button>
          <button type="button" className="bt" onClick={() => toPosters('tiers')}>{t('yearLists.tiers.poster')}</button>
        </div>
      </>
    );
  } else if (screen === 'top') {
    content = (
      <>
        {bar()}
        {head(t('yearLists.home.top', { n: top.length }), t('yearLists.top.hint'))}
        <TopBoard films={top} imageOf={wide} hint={t('yearLists.top.keys')} onOrder={(keys) => save({ top: keys })} />
        <div className="yl-pi">
          {all.length > top.length && <button type="button" className="bt g" onClick={() => { setPicks([]); go('compose'); }}>{t('yearLists.top.others')}</button>}
          <button type="button" className="bt" onClick={() => { save({ top: top.map((f) => f.key) }); toPosters('top'); }}>{t('yearLists.top.keep')}</button>
        </div>
      </>
    );
  } else if (screen === 'compose') {
    const max = Math.min(5, all.length);
    content = (
      <>
        {bar()}
        {head(t('yearLists.compose.title'), t('yearLists.compose.hint', { name: names[0] }))}
        <div className="yl-sc">
          <div className="yl-gr">
            {rows.flat().map((f) => {
              const at = picks.indexOf(f.key);
              return (
                <button
                  key={f.key}
                  type="button"
                  className={`af${at >= 0 ? ' on' : ''}`}
                  aria-pressed={at >= 0}
                  aria-label={at >= 0 ? `${f.title}, ${at + 1}` : f.title}
                  onClick={() => {
                    if (at < 0 && picks.length >= max) return;
                    haptics.soft();
                    setPicks(at >= 0 ? picks.filter((k) => k !== f.key) : [...picks, f.key]);
                  }}
                >
                  <Poster film={f} width={88} />
                  {at >= 0 && <b className="ant">{at + 1}</b>}
                </button>
              );
            })}
          </div>
        </div>
        <div className="yl-pi">
          <button type="button" className="bt" disabled={picks.length < max} onClick={() => { save({ top: picks }); go('top'); }}>
            {picks.length < max ? t('yearLists.compose.count', { n: picks.length, max }) : t('yearLists.compose.done')}
          </button>
        </div>
      </>
    );
  } else if (screen === 'prizes') {
    content = (
      <PrizeStep
        key={named[prizeAt].key}
        film={named[prizeAt]}
        others={named.filter((_, i) => i !== prizeAt)}
        image={cover(named[prizeAt])}
        prizes={prizes}
        label={prizeLabel}
        t={t}
        one={one}
        bar={bar(<span className="ct">{t('yearLists.prizes.step', { n: prizeAt + 1, total: named.length })}</span>)}
        onChange={(next) => save({ prizes: next })}
        last={prizeAt === named.length - 1}
        onNext={() => {
          // « Voir mon palmarès » valide aussi les propositions laissées telles quelles.
          save({ prizes });
          if (prizeAt < named.length - 1) { haptics.soft(); setPrizeAt(prizeAt + 1); } else toPosters('palmares');
        }}
      />
    );
  } else {
    content = (
      <Posters
        year={year}
        films={all}
        best={best}
        top={top}
        rows={rows}
        names={names}
        prizes={named.map((f) => prizes[f.key])}
        cover={(f) => (f.key in textless ? [textless[f.key], resizeTmdbImage(f.posterUrl, 'original'), f.posterUrl].filter((u): u is string => !!u) : null)}
        still={(f) => wide(f)}
        firstName={displayName(firstName)}
        t={t}
        one={one}
        start={slide}
        onSlide={setSlide}
        bar={bar()}
        head={head(t('yearLists.posters.title', { year }), t('yearLists.posters.sub', { year }))}
        onPrizes={() => { setPrizeAt(0); go('prizes'); }}
        onToast={onToast}
      />
    );
  }

  return (
    <div className="yl" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <style>{YEAR_LISTS_CSS}</style>
      <div {...dialog.props} className="yl-s">
        {content}
        {picked && (
          <>
            <div className="yl-bk" onClick={() => setPicked(null)} />
            <div className="yl-fe" role="group" aria-label={picked.title}>
              <h3>{picked.title}<small>{t('yearLists.ratedLow', { n: one(picked.note) })}</small></h3>
              {TIERS.map((i) => (
                <button key={i} type="button" className="ch ant" aria-pressed={tierOf(picked, lists.tiers) === i} onClick={() => { haptics.medium(); moveTo(picked, i); }}>{names[i]}</button>
              ))}
            </div>
          </>
        )}
        {naming && (
          <>
            <div className="yl-bk" onClick={() => setNaming(null)} />
            <form
              className="yl-fe"
              onSubmit={(e) => {
                e.preventDefault();
                const base = presetNames(t, 'bitter');
                const next = naming.map((n, i) => n.trim() || base[i]);
                save({ names: next.every((n, i) => n === base[i]) ? null : next });
                setNaming(null);
              }}
            >
              <h3>{t('yearLists.names.title')}</h3>
              <div className="yl-jx">
                {PRESETS.map((p) => {
                  const list = presetNames(t, p);
                  return <button key={p} type="button" aria-pressed={list.every((n, i) => n === naming[i])} onClick={() => { haptics.soft(); setNaming(list); }}>{t(`yearLists.names.${p}`)}</button>;
                })}
              </div>
              {naming.map((n, i) => (
                <input key={i} value={n} maxLength={NAME_MAX} aria-label={t('yearLists.names.row', { n: i + 1 })} onChange={(e) => setNaming(naming.map((o, j) => (j === i ? e.target.value : o)))} />
              ))}
              <button type="submit" className="bt">{t('yearLists.names.ok')}</button>
            </form>
          </>
        )}
      </div>
      {classic && (
        <Suspense fallback={null}>
          <YearStoriesSheet year={year} history={calendarHistory(movies)} movies={movies} firstName={firstName} onClose={() => setClassic(false)} onToast={onToast} />
        </Suspense>
      )}
    </div>
  );
}

// ── Le prix d'un film ───────────────────────────────────────────────────────

interface PrizeStepProps {
  film: ListFilm;
  others: ListFilm[];
  image?: string;
  prizes: Record<string, string>;
  label: (prize: string) => string;
  t: T;
  one: (n: number) => string;
  bar: React.ReactNode;
  last: boolean;
  onChange: (prizes: Record<string, string>) => void;
  onNext: () => void;
}

const PrizeStep: React.FC<PrizeStepProps> = ({ film, others, image, prizes, label, t, one, bar, last, onChange, onNext }) => {
  const current = prizes[film.key];
  const offers = prizeOffers(film);
  const options: [string, string][] = [
    ...offers.map((o): [string, string] => [label(o.prize), `${t(`yearLists.criterion.${o.prize}`)} ${one(o.value)}`]),
    ...HONOURS.map((p): [string, string] => [label(p), '']),
  ];
  const known = options.some(([p]) => p === current);
  const [own, setOwn] = useState(known ? '' : current);

  const give = (prize: string) => {
    const next = { ...prizes, [film.key]: prize };
    // Un prix déjà remis change de film : l'autre reçoit sa propre meilleure proposition.
    const robbed = others.find((f) => prizes[f.key] === prize);
    if (robbed) {
      delete next[robbed.key];
      Object.assign(next, prizesFor([film, ...others], next, label));
    }
    onChange(next);
  };

  return (
    <>
      <div style={{ position: 'absolute', inset: '0 0 auto', zIndex: 4 }}>{bar}</div>
      <div className="yl-px">
        {image && <img className="yl-f" src={canvasImage(image)} crossOrigin="anonymous" alt="" />}
        <div>
          <div className="yl-lo">
            <Wreath />
            <b className="ant" style={{ fontSize: current.length > 18 ? 18 : current.length > 13 ? 21 : 25 }}>{current}</b>
          </div>
          <h3 className="big">{film.title}</h3>
        </div>
      </div>
      <div className="yl-sc yl-pl">
        <h4>{t('yearLists.prizes.ask')}</h4>
        {options.map(([prize, why]) => {
          const taken = others.find((f) => prizes[f.key] === prize);
          return (
            <button key={prize} type="button" aria-pressed={prize === current} onClick={() => { haptics.soft(); setOwn(''); give(prize); }}>
              <b className="ant">{prize}</b>
              <span>{taken ? t('yearLists.prizes.taken', { film: taken.title }) : why}</span>
            </button>
          );
        })}
        <input
          value={own}
          maxLength={PRIZE_MAX}
          placeholder={t('yearLists.prizes.own')}
          aria-label={t('yearLists.prizes.own')}
          onChange={(e) => {
            setOwn(e.target.value);
            const text = e.target.value.trim();
            if (text) give(text);
            else {
              const { [film.key]: _gone, ...rest } = prizes;
              onChange(prizesFor([...others, film], rest, label));
            }
          }}
        />
      </div>
      <div className="yl-pi"><button type="button" className="bt" onClick={onNext}>{t(last ? 'yearLists.prizes.done' : 'yearLists.prizes.next')}</button></div>
    </>
  );
};

// ── Les affiches ────────────────────────────────────────────────────────────

interface PostersProps {
  year: number;
  films: ListFilm[];
  best: ListFilm[];
  top: ListFilm[];
  rows: ListFilm[][];
  names: string[];
  prizes: string[];
  /** Null tant que l'affiche sans texte n'est pas connue. */
  cover: (f: ListFilm) => string[] | null;
  still: (f: ListFilm) => string | undefined;
  firstName?: string;
  t: T;
  one: (n: number) => string;
  start: number;
  onSlide: (index: number) => void;
  bar: React.ReactNode;
  head: React.ReactNode;
  onPrizes: () => void;
  onToast?: (message: string) => void;
}

const Posters: React.FC<PostersProps> = ({ year, films, best, top, rows, names, prizes, cover, still, firstName, t, one, start, onSlide, bar, head, onPrizes, onToast }) => {
  const [images, setImages] = useState<Partial<Record<PosterId, { url: string; blob: Blob }>>>({});
  const [failed, setFailed] = useState<Partial<Record<PosterId, boolean>>>({});
  const [index, setIndex] = useState(start);
  const [attempt, setAttempt] = useState(0);
  const [sharing, setSharing] = useState(false);
  const [width, setWidth] = useState(0);
  const rail = useRef<HTMLDivElement>(null);
  const urls = useRef<string[]>([]);

  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  // L'affiche entière tient toujours dans la hauteur disponible.
  useLayoutEffect(() => {
    const node = rail.current;
    if (!node) return;
    const measure = () => setWidth(Math.floor(Math.min(node.clientWidth - 72, ((node.clientHeight - 36) * 9) / 16)));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    const node = rail.current;
    if (node && width) node.scrollLeft = index * (width + 14);
    // Seulement quand la taille est connue ou change : ensuite, c'est le doigt qui défile.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width]);

  // Les images nécessaires sont connues, ou le réseau tarde trop : on dessine avec ce qu'on a.
  const [late, setLate] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setLate(true), 7000);
    return () => window.clearTimeout(timer);
  }, []);
  const ready = late || ([best[0], top[0]].every((f) => cover(f)) && top.slice(1).every((f) => still(f)));

  useEffect(() => {
    if (!ready) return;
    let alive = true;
    const upper = (s: string) => s.toUpperCase();
    const film = (f: ListFilm): PosterFilm => {
      const cov = cover(f) ?? [f.posterUrl ?? ''].filter(Boolean);
      return {
        title: f.title,
        score: one(f.note),
        cover: cov,
        still: [still(f), ...cov].filter((u): u is string => !!u),
        small: [resizeTmdbImage(f.posterUrl, 'w342')].filter((u): u is string => !!u),
        large: [resizeTmdbImage(f.posterUrl, 'w500')].filter((u): u is string => !!u),
      };
    };
    const common = {
      presents: t('yearStory.presents'),
      byline: firstName ? t('yearStory.byline', { name: firstName }) : t('yearStory.bylineAnon'),
      foot: t('yearStory.footNotes'),
    };
    const sum = listSummary(films);
    const bill: Line[] = [
      [
        [upper(t('yearStory.with')), 0], [upper(t('yearStory.films', { n: sum.count })), 1],
        ...(sum.hours > 0 ? ([[upper(t('yearStory.and')), 0], [upper(t('yearStory.hours', { n: sum.hours })), 1]] as Line) : []),
        [upper(t('yearStory.average')), 0], [one(sum.average), 1],
      ],
    ];
    const second: Line = [];
    if (sum.worst) second.push([upper(t('yearStory.worst')), 0], [upper(sum.worst.title), 1]);
    if (sum.surprise) second.push([upper(t('yearStory.bestSurprise')), 0], [upper(sum.surprise.title), 1]);
    if (second.length) bill.push(second);
    const award = { ...common, films: best.map(film), laurelLabel: t('yearStory.laurel.affiche'), bill, prizes };
    const draw: Record<PosterId, () => Promise<Blob>> = {
      palmares: () => renderPalmares({ ...award, sub: t('yearLists.poster.palmaresSub', { n: t(`yearLists.number.${best.length}`), year }), title: t('yearLists.poster.palmares') }),
      selection: () => renderSelection({ ...award, sub: t('yearLists.poster.selectionSub'), title: String(year) }),
      top: () => renderTop({ ...common, foot: '', byline: firstName ? t('yearLists.poster.topBy', { n: top.length, name: firstName }) : t('yearLists.poster.topAnon', { n: top.length }), films: top.map(film) }),
      tiers: () => renderTierList({ ...common, foot: t('yearLists.poster.tiersFoot'), hero: film(top[0]), sub: t('yearLists.poster.tiersSub', { n: films.length }), title: t('yearLists.poster.tiers'), rows: rows.map((list, i) => ({ name: names[i], films: list.map(film) })) }),
    };
    (async () => {
      // Celle qu'on regarde d'abord, puis les autres une à une : quatre grands dessins d'un coup pèsent lourd.
      for (const id of [POSTERS[start], ...POSTERS.filter((_, i) => i !== start)]) {
        try {
          const blob = await draw[id]();
          if (!alive) return;
          const url = URL.createObjectURL(blob);
          urls.current.push(url);
          setImages((m) => ({ ...m, [id]: { url, blob } }));
        } catch {
          if (!alive) return;
          setFailed((m) => ({ ...m, [id]: true }));
        }
      }
    })();
    return () => {
      alive = false;
    };
    // Rien ne change pendant que les affiches sont à l'écran : elles se dessinent une fois.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, attempt]);

  const id = POSTERS[index];
  const share = async () => {
    const image = images[id];
    if (!image || sharing) return;
    haptics.medium();
    setSharing(true);
    try {
      const outcome = await shareFile(image.blob, `the-bitter-${year}-${id}.png`, { title: t(`yearLists.poster.name.${id}`), text: t('yearStory.shareText') });
      if (outcome !== 'cancelled') onToast?.(t(outcome === 'downloaded' ? 'yearStory.downloaded' : 'yearStory.shared'));
    } catch {
      onToast?.(t('yearStory.error'));
    } finally {
      setSharing(false);
    }
  };

  return (
    <>
      {bar}
      {head}
      <div
        ref={rail}
        className="yl-cr"
        style={{ '--yl-w': `${width}px` } as React.CSSProperties}
        onScroll={(e) => {
          if (!width) return;
          const at = Math.max(0, Math.min(POSTERS.length - 1, Math.round(e.currentTarget.scrollLeft / (width + 14))));
          if (at !== index) {
            setIndex(at);
            onSlide(at);
          }
        }}
      >
        {POSTERS.map((p) => (
          <figure key={p}>
            <div>{images[p] ? <img src={images[p]!.url} alt={t(`yearLists.poster.name.${p}`)} /> : failed[p] ? t('yearStory.error') : <Loader2 size={22} />}</div>
            <figcaption>{t(`yearLists.poster.name.${p}`)}</figcaption>
          </figure>
        ))}
      </div>
      <div className="yl-pi">
        {id === 'palmares' && best.length > 1 && <button type="button" className="bt g" onClick={onPrizes}>{t('yearLists.posters.prizes')}</button>}
        {failed[id] && !images[id] ? (
          <button type="button" className="bt" onClick={() => { setFailed({}); setAttempt((n) => n + 1); }}>{t('yearLists.posters.retry')}</button>
        ) : (
          <button type="button" className="bt" disabled={!images[id] || sharing} onClick={() => void share()}><Share2 size={18} />{t('yearStory.share')}</button>
        )}
      </div>
    </>
  );
};
