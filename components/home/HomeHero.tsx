import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
import type { CinemaScreening, Movie } from '../../types';
import { useLanguage } from '../../contexts/LanguageContext';
import { backdropKey, useBackdrops } from '../../services/backdrops';
import { fetchTextlessPoster, fetchYearPicks, getTheatreReleases, type YearPick } from '../../services/tmdb';
import { markYearHome, useYearHome } from '../../services/yearHome';
import { guessListFilms, loadYearLists, localYearLists, yearListFilms } from '../../services/yearLists';
import { avatarSrc } from '../../utils/avatar';
import { haptics } from '../../utils/haptics';
import { countdown, daysUntil, heroPages, inYearCampaign, keepMarks, splitScreenings, titleShare, type HeroPage } from '../../utils/homeHero';
import { isTicketDay } from '../../utils/ticketCode';
import { resizeTmdbImage, tmdbImage } from '../../utils/tmdbImage';
import { MIN_LIST_FILMS, monthPacks, topOf, type ListFilm, type YearLists } from '../../utils/yearLists';
import type { VoteRequest } from '../HomeVoteCard';
import { WRAPPED_YEAR, computeWrapped } from '../wrapped/wrappedData';
import { openYearLists } from '../yearLists/YearListsEntry';
import { HOME_HERO_CSS } from './homeHeroCss';

/**
 * L'accueil des films : une seule chose à la fois, sur tout l'écran.
 *
 * Jusqu'au 31 janvier, l'année d'abord (récap, tier list, affiches) ; puis ce qui
 * compte maintenant. L'ordre est décidé dans utils/homeHero.ts. Les films restent
 * juste en dessous.
 */

const YEAR = WRAPPED_YEAR;
const NOTES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
/** Hauteur du titre et des boutons sous la grille « Tu as vu quoi ». */
const PICK_TEXT = 290;
type T = (key: string, params?: Record<string, string | number>) => string;

export interface HeroRating {
  screening: CinemaScreening;
  /** À noter ; déjà noté, il reste à confirmer la séance ; titre libre, sans fiche, à voir au calendrier. */
  mode: 'rate' | 'link' | 'calendar';
  busy: boolean;
  cancelling: boolean;
  cancelError: boolean;
  onKeep: (note: number) => void;
  onOpen: () => void;
  onLater: () => void;
  onCancel?: () => void;
}

interface Props {
  movies: Movie[];
  userId?: string;
  /** Le récap : assez de films, pas encore regardé cette année, pas refusé. */
  recap: boolean;
  onRecap: () => void;
  rating?: HeroRating;
  screenings: CinemaScreening[];
  onScreening: (screening: CinemaScreening) => void;
  onTicket: (screening: CinemaScreening) => void;
  onInvite?: (tmdbId: number) => void;
  votes: VoteRequest[];
  onVote: (request: VoteRequest, interested: boolean) => Promise<boolean>;
  onVoteLater: (request: VoteRequest) => void;
  onFilm: (tmdbId: number, known?: Movie) => void;
  onSearch: () => void;
  onCollect: (items: { tmdbId: number; kind: 'seen'; rating: number }[]) => Promise<void>;
  onToast: (message: string) => void;
  /** Le Fil du jour et les espaces, sous l'image. */
  children?: React.ReactNode;
}

/** L'affiche sans texte du film, sinon son affiche habituelle ; rien tant qu'on ne sait pas. */
const Cover: React.FC<{ tmdbId?: number; posterUrl?: string }> = ({ tmdbId, posterUrl }) => {
  const [src, setSrc] = useState<string | undefined>();
  useEffect(() => {
    let alive = true;
    setSrc(undefined);
    const size = window.innerWidth * (window.devicePixelRatio || 1) > 800 && window.innerWidth < 640 ? 'w1280' : 'w780';
    (tmdbId ? fetchTextlessPoster(tmdbId) : Promise.resolve(null)).then((url) => {
      if (alive) setSrc(resizeTmdbImage(url, size) ?? resizeTmdbImage(posterUrl, 'w780'));
    });
    return () => {
      alive = false;
    };
  }, [tmdbId, posterUrl]);
  return src ? <img key={src} className="hh-i" src={src} alt="" draggable={false} /> : null;
};

/** La taille suit la largeur de la page ; un navigateur trop ancien garde celle de la feuille de style. */
const sized = (title: string, max: number): React.CSSProperties => ({ fontSize: `min(${max}px, calc((100cqw - 48px) * ${titleShare(title).toFixed(3)}))` });

const Notes: React.FC<{ value: number | null; onChange: (note: number) => void; label: string }> = ({ value, onChange, label }) => (
  <div className="hh-n" role="radiogroup" aria-label={label}>
    {NOTES.map((n) => (
      <button key={n} type="button" role="radio" aria-checked={value === n} onClick={() => { haptics.soft(); onChange(n); }}>{n}</button>
    ))}
  </div>
);

// ── Noter après une séance ──────────────────────────────────────────────────

const RatePage: React.FC<{ rating: HeroRating; t: T }> = ({ rating, t }) => {
  const { screening, mode, busy, cancelling, cancelError, onKeep, onOpen, onLater, onCancel } = rating;
  const [note, setNote] = useState<number | null>(null);
  return (
    <>
      <Cover tmdbId={screening.tmdbId} posterUrl={screening.posterUrl} />
      <div className="hh-v" />
      <div className="hh-t">
        <p className="hh-k">{screening.title}</p>
        <h2 className="hh-g" style={sized(t('homeHero.rate.title'), 128)}>{t('homeHero.rate.title')}</h2>
        {mode === 'rate' ? <Notes value={note} onChange={setNote} label={t('lifecycle.hotLabel')} /> : <p className="hh-d">{t(mode === 'link' ? 'lifecycle.linkBody' : 'lifecycle.screeningBody')}</p>}
        {cancelError && <p className="hh-d" role="alert">{t('lifecycle.cancelError')}</p>}
        <div className="hh-a">
          {mode !== 'rate' ? (
            <button type="button" className="hh-b" disabled={busy} onClick={onOpen}>{t(mode === 'link' ? 'lifecycle.linkAction' : 'lifecycle.openCalendar')}</button>
          ) : note ? (
            <button type="button" className="hh-b" disabled={busy} onClick={() => onKeep(note)}>{busy && <Loader2 size={16} className="animate-spin" />}{t('lifecycle.hotKeep', { n: note })}</button>
          ) : null}
          {(mode !== 'rate' || !note) && <button type="button" className={`hh-b n${mode === 'rate' ? ' w' : ''}`} onClick={onLater}>{t('homeHero.later')}</button>}
        </div>
        {onCancel && <button type="button" className="hh-l" disabled={cancelling} onClick={onCancel}>{t('lifecycle.notAttended')}</button>}
      </div>
    </>
  );
};

// ── « Tu as vu quoi en 2026 ? » ─────────────────────────────────────────────

interface PickPageProps {
  movies: Movie[];
  have: number;
  t: T;
  language: string;
  onSearch: () => void;
  onLater: () => void;
  onCollect: Props['onCollect'];
  /** Toutes les notes sont enregistrées : la tier list peut s'ouvrir dès qu'elle a ses films. */
  onDone: () => void;
}

const PickPage: React.FC<PickPageProps> = ({ movies, have, t, language, onSearch, onLater, onCollect, onDone }) => {
  const [picks, setPicks] = useState<YearPick[] | null>(null);
  const [screen, setScreen] = useState(0);
  const [chosen, setChosen] = useState<YearPick[]>([]);
  const [step, setStep] = useState<number | null>(null);
  const [note, setNote] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const saves = useRef<Promise<void>>(Promise.resolve());
  // Deux rangées d'affiches, jamais sous le texte : plus l'écran est bas, plus il y a de colonnes.
  const mark = useRef<HTMLDivElement>(null);
  const [cols, setCols] = useState(3);
  useLayoutEffect(() => {
    const page = mark.current?.parentElement;
    if (!page) return;
    const measure = () => setCols(Math.max(3, Math.min(5, Math.ceil((3 * page.clientWidth) / Math.max(1, page.clientHeight - PICK_TEXT + 24)))));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(page);
    return () => observer.disconnect();
  }, [step]);
  const perScreen = cols * 2;

  useEffect(() => {
    let alive = true;
    void fetchYearPicks(YEAR, language === 'fr' ? 'fr-FR' : 'en-US').then((list) => alive && setPicks(list));
    return () => {
      alive = false;
    };
  }, [language]);

  const seen = useMemo(() => new Set(movies.filter((m) => m.status === 'watched' && (m.mediaType ?? 'movie') === 'movie').map((m) => m.tmdbId)), [movies]);
  // Figée pendant qu'on choisit : un film qu'on vient de noter ne doit pas décaler la grille sous le doigt.
  const offers = useMemo(() => (picks ?? []).filter((p) => !seen.has(p.id)), [picks, seen]);
  const screens = Math.max(1, Math.floor(offers.length / perScreen));
  const shown = offers.slice((screen % screens) * perScreen, ((screen % screens) + 1) * perScreen);
  const missing = Math.max(0, MIN_LIST_FILMS - have - chosen.length);

  const next = async (kept: number | null) => {
    if (step === null || saving) return;
    const film = chosen[step];
    if (kept) saves.current = saves.current.then(() => onCollect([{ tmdbId: film.id, kind: 'seen', rating: kept }])).catch(() => undefined);
    setNote(null);
    if (step < chosen.length - 1) {
      setStep(step + 1);
      return;
    }
    setSaving(true);
    await saves.current;
    setSaving(false);
    setStep(null);
    setChosen([]);
    onDone();
  };

  if (step !== null) {
    const film = chosen[step];
    return (
      <>
        <Cover tmdbId={film.id} posterUrl={tmdbImage(film.poster, 'w780')} />
        <div className="hh-v" />
        <div key={film.id} className="hh-t">
          <p className="hh-k">{film.title}</p>
          <h2 className="hh-g" style={sized(t('homeHero.rate.title'), 128)}>{t('homeHero.rate.title')}</h2>
          <Notes value={note} onChange={setNote} label={t('lifecycle.hotLabel')} />
          <div className="hh-a">
            {note || saving ? (
              <button type="button" className="hh-b" disabled={saving} onClick={() => { haptics.medium(); void next(note); }}>{saving && <Loader2 size={16} className="animate-spin" />}{t(saving ? 'homeHero.pick.saving' : 'lifecycle.hotKeep', { n: note ?? '' })}</button>
            ) : (
              <button type="button" className="hh-b n w" onClick={() => void next(null)}>{t('homeHero.pick.skip')}</button>
            )}
          </div>
          <p className="hh-l" style={{ textAlign: 'center', display: 'grid', placeItems: 'center' }}>{t('homeHero.pick.step', { n: step + 1, total: chosen.length })}</p>
        </div>
      </>
    );
  }

  const title = t('homeHero.pick.title', { year: YEAR });
  return (
    <>
      <div ref={mark} className="hh-c" style={{ gridTemplateColumns: `repeat(${cols},1fr)` }}>
        {shown.map((p) => {
          const on = chosen.some((c) => c.id === p.id);
          return (
            <button
              key={p.id}
              type="button"
              aria-pressed={on}
              aria-label={p.title}
              onClick={() => {
                haptics.soft();
                setChosen(on ? chosen.filter((c) => c.id !== p.id) : [...chosen, p]);
              }}
            >
              <img src={tmdbImage(p.poster, 'w342')} alt="" />
              {on && <Check strokeWidth={3.4} />}
            </button>
          );
        })}
      </div>
      <div className="hh-v m" />
      <div className="hh-t">
        <h2 className="hh-g" style={sized(title, cols > 4 ? 38 : cols > 3 ? 44 : 54)}>{title}</h2>
        <p className="hh-d">{missing ? t(have + chosen.length ? (missing === 1 ? 'homeHero.pick.oneMore' : 'homeHero.pick.more') : 'homeHero.pick.hint', { n: missing }) : t('homeHero.pick.ready')}</p>
        <div className="hh-a">
          {chosen.length > 0 && (
            <button type="button" className="hh-b" onClick={() => { haptics.medium(); setNote(null); setStep(0); }}>{t(chosen.length === 1 ? 'homeHero.pick.rateOne' : 'homeHero.pick.rate', { n: chosen.length })}</button>
          )}
          {screens > 1 && <button type="button" className={`hh-b n${chosen.length ? '' : ' w'}`} onClick={() => { haptics.soft(); setScreen(screen + 1); }}>{t('homeHero.pick.others')}</button>}
        </div>
        <div className="hh-q">
          <button type="button" className="hh-l" onClick={onSearch}>{t('homeHero.pick.search')}</button>
          <button type="button" className="hh-l" onClick={onLater}>{t('homeHero.later')}</button>
        </div>
      </div>
    </>
  );
};

// ── Un film à voir ──────────────────────────────────────────────────────────

interface Suggestion {
  tmdbId: number;
  title: string;
  posterUrl?: string;
  detail: string;
  known?: Movie;
}

/** Un ordre différent chaque jour, le même toute la journée. */
const dayRank = (id: number, day: string) => {
  let h = 7;
  for (const c of `${day}${id}`) h = (h * 31 + c.charCodeAt(0)) % 100_003;
  return h;
};

const useSuggestions = (movies: Movie[], wanted: boolean, t: T): { list: Suggestion[]; cinema: boolean } => {
  const [showing, setShowing] = useState<Suggestion[]>([]);
  const day = new Date().toDateString();
  const mine = useMemo(
    () =>
      movies
        .filter((m) => m.status === 'watchlist' && m.tmdbId && (m.mediaType ?? 'movie') === 'movie' && m.seasonNumber == null && !(m.year > new Date().getFullYear()))
        .sort((a, b) => dayRank(a.tmdbId!, day) - dayRank(b.tmdbId!, day))
        .map((m): Suggestion => {
          const time = m.runtime ? (m.runtime < 60 ? `${m.runtime} min` : `${Math.floor(m.runtime / 60)} h ${String(m.runtime % 60).padStart(2, '0')}`) : '';
          return { tmdbId: m.tmdbId!, title: m.title, posterUrl: m.posterUrl, known: m, detail: [m.year, m.director, time].filter(Boolean).join(', ') };
        }),
    [movies, day]
  );
  const ask = wanted && !mine.length;
  useEffect(() => {
    if (!ask) return;
    let alive = true;
    getTheatreReleases('FR')
      .then(({ thisWeek }) => {
        if (!alive) return;
        const seen = new Set(movies.map((m) => m.tmdbId));
        setShowing(
          thisWeek
            .filter((f) => f.posterPath && !seen.has(f.id))
            .sort((a, b) => b.popularity - a.popularity)
            .map((f) => ({ tmdbId: f.id, title: f.title, posterUrl: tmdbImage(f.posterPath, 'w780'), detail: t('homeHero.watch.cinema') }))
        );
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
    // La liste est relevée une fois : elle ne doit pas changer pendant qu'on la parcourt.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask]);
  return mine.length ? { list: mine, cinema: false } : { list: showing, cinema: true };
};

// ── L'accueil ───────────────────────────────────────────────────────────────

const HomeHero: React.FC<Props> = ({ movies, userId, recap, onRecap, rating, screenings, onScreening, onTicket, onInvite, votes, onVote, onVoteLater, onFilm, onSearch, onCollect, onToast, children }) => {
  const { t, language } = useLanguage();
  const locale = language === 'fr' ? 'fr-FR' : 'en-GB';
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const timer = window.setInterval(tick, 30_000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);

  const campaign = inYearCampaign(YEAR, now);
  const { memo, tick } = useYearHome(userId, YEAR);
  // « Plus tard » fait glisser vers l'écran suivant ; l'ordre, lui, ne change qu'à la visite suivante.
  const [laterAt, setLaterAt] = useState(memo.laterAt);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setLaterAt(memo.laterAt), [userId]);

  // ── Les films de l'année ──
  const guess = useMemo(() => (campaign ? guessListFilms(movies, YEAR) : []), [movies, campaign]);
  const [exact, setExact] = useState<ListFilm[] | null>(null);
  useEffect(() => {
    if (!campaign) return;
    let alive = true;
    // Réseau trop lent : on s'en tient à l'année mondiale.
    const giveUp = window.setTimeout(() => alive && setExact((v) => v ?? guess), 5000);
    yearListFilms(movies, YEAR)
      .catch(() => guess)
      .then((list) => alive && setExact(list));
    return () => {
      alive = false;
      window.clearTimeout(giveUp);
    };
  }, [movies, campaign, guess]);
  const films = exact ?? guess;
  // Trois films d'après l'année mondiale : la tier list sera là, inutile d'attendre.
  const count = exact ? exact.length : guess.length >= MIN_LIST_FILMS ? guess.length : null;

  const [lists, setLists] = useState<YearLists>(() => localYearLists(userId, YEAR));
  useEffect(() => setLists(localYearLists(userId, YEAR)), [userId, tick]);
  const enough = (count ?? 0) >= MIN_LIST_FILMS;
  useEffect(() => {
    if (!campaign || !enough || !userId) return;
    let alive = true;
    // Un classement commencé sur un autre appareil.
    void loadYearLists(userId, YEAR).then((saved) => alive && setLists(saved));
    return () => {
      alive = false;
    };
  }, [campaign, enough, userId]);

  // Les notes viennent d'être enregistrées : la tier list s'ouvre dès que les films sont là.
  const [opening, setOpening] = useState(false);
  useEffect(() => {
    if (!opening) return;
    if (exact && exact.length >= MIN_LIST_FILMS) {
      setOpening(false);
      openYearLists(YEAR, 'months');
      return;
    }
    const timer = window.setTimeout(() => setOpening(false), 6000);
    return () => window.clearTimeout(timer);
  }, [opening, exact]);

  const best = useMemo(() => (campaign && recap ? computeWrapped(movies, null) : null), [movies, campaign, recap]);
  const top = useMemo(() => (memo.ranked ? topOf(films, lists) : []), [films, lists, memo.ranked]);
  const wide = useBackdrops(useMemo(() => top.map((f) => ({ tmdbId: f.tmdbId, mediaType: 'movie' })), [top]));

  const { tonight, next } = useMemo(() => splitScreenings(screenings, now), [screenings, now]);
  const vote = votes[0];
  const calm = !rating && !tonight && !next && !vote;
  const { list: ideas, cinema } = useSuggestions(movies, calm, t);
  const [ideaAt, setIdeaAt] = useState(0);
  const idea = ideas[ideaAt % Math.max(1, ideas.length)];

  const pages = heroPages(
    { campaign, recap: recap && !!best, films: count, memo: { ...memo, laterAt }, rate: !!rating, tonight: !!tonight, vote: !!vote, next: !!next, watch: !!idea },
    now
  );

  // ── Le défilement ──
  const rail = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  const current = useRef<HeroPage | undefined>(undefined);
  const key = pages.join();
  useLayoutEffect(() => {
    const node = rail.current;
    if (!node) return;
    // Une page qui s'ajoute devant ne déplace pas celle qu'on regarde, sauf la première : l'année passe devant.
    const kept = at > 0 && current.current ? pages.indexOf(current.current) : -1;
    const to = kept >= 0 ? kept : Math.min(at, Math.max(0, pages.length - 1));
    if (to !== at) setAt(to);
    node.scrollLeft = to * node.clientWidth;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  current.current = pages[at];
  const slideTo = useCallback((i: number) => {
    const node = rail.current;
    node?.scrollTo({ left: i * node.clientWidth, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, []);

  const later = () => {
    haptics.soft();
    markYearHome(userId, YEAR, { laterAt: Date.now() });
    onToast(t('homeHero.laterToast'));
    if (at < pages.length - 1) slideTo(at + 1);
  };
  const [voting, setVoting] = useState<boolean | null>(null);
  const answer = async (interested: boolean) => {
    if (!vote || voting !== null) return;
    haptics.soft();
    setVoting(interested);
    await onVote(vote, interested);
    setVoting(null);
  };

  const hour = (time: number) => new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(time);
  const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  const title = (text: string, max: number) => <h2 className="hh-g" style={sized(keepMarks(text), max)}>{keepMarks(text)}</h2>;
  const place = (s: CinemaScreening) => [s.cinemaName, s.format].filter(Boolean).join(', ');

  const render: Record<HeroPage, () => React.ReactNode> = {
    recap: () =>
      best && (
        <>
          <Cover tmdbId={best.best.tmdbId} posterUrl={best.best.poster} />
          <div className="hh-v" />
          <div className="hh-t">
            <h2>
              <span className="hh-k g">{t('homeHero.your')}</span>
              <span className="hh-g y" style={{ display: 'block', fontSize: 'min(200px, calc((100cqw - 48px) * .57))' }}>{YEAR}</span>
            </h2>
            <p className="hh-d">{t('homeHero.recap.text', { n: best.films.length, film: best.best.title })}</p>
            <div className="hh-a">
              <button type="button" className="hh-b" onClick={onRecap}>{t('homeHero.recap.go')}</button>
              {enough && <button type="button" className="hh-b n" onClick={() => openYearLists(YEAR, memo.ranked ? 'tiers' : 'months')}>{t('homeHero.recap.tiers')}</button>}
            </div>
          </div>
        </>
      ),
    tiers: () => {
      const cols = films.length >= 20 ? 5 : films.length >= 8 ? 4 : 2;
      return (
        <>
          <div className="hh-w" style={{ gridTemplateColumns: `repeat(${cols},1fr)` }}>
            {films.slice(0, cols * (cols === 2 ? 2 : cols)).map((f) => f.posterUrl && <img key={f.key} src={resizeTmdbImage(f.posterUrl, cols === 2 ? 'w780' : 'w342')} alt="" loading="lazy" />)}
          </div>
          <div className="hh-v m" />
          <div className="hh-t">
            {title(t('homeHero.tiers.title'), 65)}
            <p className="hh-d">{t(monthPacks(films, YEAR).length > 1 ? 'homeHero.tiers.months' : 'homeHero.tiers.one', { n: films.length, year: YEAR })}</p>
            <div className="hh-a">
              <button type="button" className="hh-b" onClick={() => openYearLists(YEAR, 'months')}>{t(lists.tiers ? 'homeHero.tiers.resume' : 'homeHero.tiers.go')}</button>
              <button type="button" className="hh-b n" onClick={later}>{t('homeHero.later')}</button>
            </div>
          </div>
        </>
      );
    },
    posters: () => (
      <>
        <div className="hh-s">
          {top.map((f, i) => {
            const image = f.tmdbId ? wide.get(backdropKey({ tmdbId: f.tmdbId, mediaType: 'movie' })) : null;
            const src = resizeTmdbImage(image, i ? 'w780' : 'w1280') ?? (image === null || !f.tmdbId ? resizeTmdbImage(f.posterUrl, 'w780') : undefined);
            return (
              <div key={f.key}>
                {src && <img src={src} alt="" />}
                {i > 0 && <><b>{i + 1}</b><span>{f.title}</span></>}
              </div>
            );
          })}
        </div>
        <div className="hh-v b" />
        <div className="hh-t">
          {title(t('homeHero.mine', { year: YEAR }), 88)}
          <p className="hh-d">{t('homeHero.posters.text')}</p>
          <div className="hh-a">
            <button type="button" className="hh-b" onClick={() => openYearLists(YEAR, 'posters')}>{t('homeHero.posters.go')}</button>
            <button type="button" className="hh-b n" onClick={() => { haptics.soft(); markYearHome(userId, YEAR, { shared: true }); onToast(t('homeHero.laterToast')); }}>{t('homeHero.posters.done')}</button>
          </div>
        </div>
      </>
    ),
    pick: () => (
      <PickPage movies={movies} have={count ?? 0} t={t} language={language} onSearch={onSearch} onLater={later} onCollect={onCollect} onDone={() => setOpening(true)} />
    ),
    rate: () => rating && <RatePage key={rating.screening.id} rating={rating} t={t} />,
    tonight: () => {
      if (!tonight) return null;
      const left = countdown(tonight.startsAt, now);
      const start = hour(tonight.startsAt);
      return (
        <>
          <Cover tmdbId={tonight.tmdbId} posterUrl={tonight.posterUrl} />
          <div className="hh-v" />
          <div className="hh-t">
            <p className="hh-k">{t(new Date(tonight.startsAt).getHours() >= 18 ? 'lifecycle.tonight' : 'lifecycle.today')}{left && ` ${t('homeHero.in', { time: left })}`}</p>
            {title(start, 150)}
            <p className="hh-d f">{tonight.title}</p>
            {place(tonight) && <p className="hh-d">{place(tonight)}</p>}
            <div className="hh-a">
              {tonight.ticketCode && isTicketDay(tonight.startsAt, now) ? (
                <button type="button" className="hh-b" onClick={() => { haptics.medium(); onTicket(tonight); }}>{t('homeHero.ticket')}</button>
              ) : (
                <button type="button" className="hh-b" onClick={() => onScreening(tonight)}>{t('homeHero.screening')}</button>
              )}
              {onInvite && tonight.tmdbId && <button type="button" className="hh-b n" onClick={() => onInvite(tonight.tmdbId!)}>{t('homeHero.invite')}</button>}
            </div>
          </div>
        </>
      );
    },
    vote: () => {
      if (!vote) return null;
      const name = vote.proposer?.first_name || t('shared.member');
      const avatar = avatarSrc(vote.proposer?.avatar_url ?? null);
      const days = Math.max(0, Math.floor((now - new Date(vote.movie.added_at).getTime()) / 86_400_000));
      return (
        <>
          <Cover tmdbId={(vote.movie.media_type ?? 'movie') === 'movie' ? vote.movie.tmdb_id : undefined} posterUrl={vote.movie.poster_url} />
          <div className="hh-v" />
          <div className="hh-t" key={vote.movie.id}>
            <p className="hh-k">{avatar ? <img src={avatar} alt="" /> : <i>{name[0].toUpperCase()}</i>}{t('homeHero.vote.by', { name })}</p>
            {title(vote.movie.title, 150)}
            <p className="hh-d">{t(days === 0 ? 'homeHero.vote.today' : days === 1 ? 'homeHero.vote.yesterday' : 'homeHero.vote.days', { space: vote.space.name, n: days })}</p>
            <div className="hh-a">
              <button type="button" className="hh-b" disabled={voting !== null} onClick={() => void answer(true)}>{voting === true && <Loader2 size={16} className="animate-spin" />}{t('votes.yes')}</button>
              <button type="button" className="hh-b n" disabled={voting !== null} onClick={() => void answer(false)}>{voting === false && <Loader2 size={16} className="animate-spin" />}{t('votes.no')}</button>
              <button type="button" className="hh-b n" disabled={voting !== null} onClick={() => { haptics.soft(); onVoteLater(vote); }}>{t('votes.later')}</button>
            </div>
          </div>
        </>
      );
    },
    next: () => {
      if (!next) return null;
      const days = daysUntil(next.startsAt, now);
      const day = days === 1 ? t('homeHero.tomorrow') : capital(new Intl.DateTimeFormat(locale, days < 7 ? { weekday: 'long' } : { day: 'numeric', month: 'short' }).format(next.startsAt));
      return (
        <>
          <Cover tmdbId={next.tmdbId} posterUrl={next.posterUrl} />
          <div className="hh-v" />
          <div className="hh-t">
            <p className="hh-k">{t('homeHero.next')}</p>
            {title(day, 164)}
            <p className="hh-d f">{next.title}, {hour(next.startsAt)}</p>
            {place(next) && <p className="hh-d">{place(next)}</p>}
            <div className="hh-a">
              <button type="button" className="hh-b" onClick={() => onScreening(next)}>{t('homeHero.screening')}</button>
              {onInvite && next.tmdbId && <button type="button" className="hh-b n" onClick={() => onInvite(next.tmdbId!)}>{t('homeHero.invite')}</button>}
            </div>
          </div>
        </>
      );
    },
    watch: () =>
      idea && (
        <>
          <Cover tmdbId={idea.tmdbId} posterUrl={idea.posterUrl} />
          <div className="hh-v" />
          <div className="hh-t" key={idea.tmdbId}>
            <p className="hh-k">{t(cinema ? 'homeHero.watch.now' : 'homeHero.watch.tonight')}</p>
            {title(idea.title, 150)}
            <p className="hh-d">{idea.detail}</p>
            <div className="hh-a">
              <button type="button" className="hh-b" onClick={() => onFilm(idea.tmdbId, idea.known)}>{t(cinema ? 'homeHero.watch.see' : 'homeHero.watch.where')}</button>
              {ideas.length > 1 && <button type="button" className="hh-b n" onClick={() => { haptics.soft(); setIdeaAt(ideaAt + 1); }}>{t('homeHero.watch.other')}</button>}
            </div>
          </div>
        </>
      ),
  };

  return (
    <section className="hh dark" aria-label={t('homeHero.label')}>
      <style>{HOME_HERO_CSS}</style>
      <div
        ref={rail}
        className="hh-r"
        tabIndex={pages.length > 1 ? 0 : -1}
        aria-label={t('homeHero.screens')}
        role="group"
        onScroll={(e) => {
          const i = Math.round(e.currentTarget.scrollLeft / Math.max(1, e.currentTarget.clientWidth));
          if (i !== at) setAt(Math.max(0, Math.min(pages.length - 1, i)));
        }}
      >
        {pages.map((p) => <div key={p} className="hh-p" data-page={p}>{render[p]()}</div>)}
      </div>
      <div className="hh-x">
        {pages.length > 1 && pages.map((p, i) => <button key={p} type="button" aria-current={i === at ? 'true' : undefined} aria-label={t('homeHero.goTo', { n: i + 1, total: pages.length })} onClick={() => slideTo(i)} />)}
      </div>
      {children && <div className="hh-f">{children}</div>}
      <div className="hh-e" aria-hidden="true" />
    </section>
  );
};

export default HomeHero;
