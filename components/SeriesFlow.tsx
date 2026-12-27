import React, { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Loader2, Minus, Plus, Share, X } from 'lucide-react';
import { Movie, TvEpisodeEntry, TvProgress } from '../types';
import { fetchTextlessSeriesPoster, getSeriesDetails, TmdbSeasonSummary, TmdbSeriesDetails } from '../services/tmdb';
import { getSeasonEpisodes, TvEpisode } from '../services/tv';
import { RatingProfileId } from '../config/ratingProfiles';
import { markEpisodeWatched } from '../utils/episodeCompanion';
import { MAX_NOTE_SKIPS, placeProgress, seriesAsk, startingPlace } from '../utils/seriesRhythm';
import { EpisodePosition, formatDuration, nextEpisode, remainingInSeason } from '../utils/upNext';
import { episodeKey } from '../utils/tvProgress';
import { hasVerdict } from '../utils/rating';
import { seasonsOf } from '../utils/workKey';
import { resizeTmdbImage } from '../utils/tmdbImage';
import { btnPrimary } from '../utils/ui';
import { haptics } from '../utils/haptics';
import { useDialog } from '../utils/useDialog';
import { useLanguage } from '../contexts/LanguageContext';
import EpisodeRatingSheet from './EpisodeRatingSheet';
import ImageRating from './ImageRating';

const SeriesStorySheet = lazy(() => import('./SeriesStorySheet'));

export type SeriesFlowStart =
  | { kind: 'episode'; position: EpisodePosition }
  | { kind: 'place' }
  | { kind: 'season'; season: number };

interface Props {
  /** La ligne-série, tenue à jour par l'app. */
  series: Movie;
  allMovies: Movie[];
  start: SeriesFlowStart;
  onUpdateProgress: (progress: TvProgress) => void;
  /** Enregistre la note de la saison, sans ouvrir la grille. */
  onQuickRateSeason: (season: TmdbSeasonSummary, rating: number) => void;
  /** Ouvre la grille complète des films sur la saison. */
  onDetailSeason: (season: TmdbSeasonSummary) => void;
  onClose: () => void;
}

type Step =
  | { name: 'rate'; position: EpisodePosition }
  | { name: 'noted'; position: EpisodePosition; before: TvProgress | undefined; skipped: boolean }
  | { name: 'place' }
  | { name: 'placed'; position: EpisodePosition | null }
  | { name: 'season'; season: number }
  | { name: 'best'; season: number }
  | { name: 'card'; season: number };

const todayInParis = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' });

const headline = 'text-[clamp(32px,10.5vw,42px)] font-black leading-[0.97] tracking-[-0.05em] text-balance';
const quiet = 'h-12 w-full text-[14px] font-bold text-white';
const footer = 'absolute inset-x-6 bottom-[calc(1rem+env(safe-area-inset-bottom))] animate-[fadeIn_0.35s_ease-out]';

/**
 * Le suivi d'une série, une question par écran.
 *
 * - Un épisode de la semaine : sa note, d'une touche sur l'image.
 * - Une saison déjà sortie : « Tu en es où ? », sans aucune note.
 * - Une saison finie : sa note, puis l'épisode qui a marqué.
 *
 * Laquelle poser se décide dans `utils/seriesRhythm.ts`. Noter en détail reste
 * possible partout : la grille complète est à une touche, et la fiche de la
 * série permet de noter n'importe quel épisode.
 *
 * Toujours sombre, comme le mode épisode : l'image de la série fait l'écran.
 */
const SeriesFlow: React.FC<Props> = ({
  series,
  allMovies,
  start,
  onUpdateProgress,
  onQuickRateSeason,
  onDetailSeason,
  onClose,
}) => {
  const { t, language } = useLanguage();
  const dialog = useDialog(onClose, series.title);
  const locale = language === 'fr' ? 'fr-FR' : 'en-US';
  const today = todayInParis();

  const [details, setDetails] = useState<TmdbSeriesDetails | null | undefined>(undefined);
  const [image, setImage] = useState<string | undefined>(undefined);
  const [step, setStep] = useState<Step>(() =>
    start.kind === 'episode'
      ? { name: 'rate', position: start.position }
      : start.kind === 'season'
        ? { name: 'season', season: start.season }
        : { name: 'place' }
  );
  /** Les épisodes de chaque saison consultée. `null` : TMDB n'a pas répondu. */
  const [bySeason, setBySeason] = useState<Record<number, TvEpisode[] | null>>({});
  const [place, setPlace] = useState<EpisodePosition | null>(null);
  const [titleShown, setTitleShown] = useState(false);
  const [gridOpen, setGridOpen] = useState(false);
  const [storySeason, setStorySeason] = useState<number | null>(null);
  const [seasonRating, setSeasonRating] = useState<number | null>(null);

  const progress = series.tvProgress;

  useEffect(() => {
    let active = true;
    const id = series.tmdbId;
    Promise.all([
      id != null ? getSeriesDetails(id).catch(() => null) : null,
      id != null ? fetchTextlessSeriesPoster(id) : null,
    ]).then(([loaded, poster]) => {
      if (!active) return;
      setDetails(loaded);
      setImage(poster ?? loaded?.backdropUrl ?? series.posterUrl);
      if (loaded) setPlace(startingPlace(series.tvProgress, loaded.seasons));
    });
    return () => {
      active = false;
    };
    // La place de départ se lit une fois, à l'ouverture.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [series.tmdbId]);

  const activeSeason =
    step.name === 'place'
      ? place?.season
      : 'season' in step
        ? step.season
        : step.position?.season;
  const loadedSeason = activeSeason != null && activeSeason in bySeason;

  useEffect(() => {
    if (series.tmdbId == null || activeSeason == null || loadedSeason) return;
    let active = true;
    getSeasonEpisodes(series.tmdbId, activeSeason, locale)
      .catch(() => null)
      .then((list) => active && setBySeason((prev) => ({ ...prev, [activeSeason]: list })));
    return () => {
      active = false;
    };
  }, [series.tmdbId, activeSeason, loadedSeason, locale]);

  const episodes = (activeSeason != null && bySeason[activeSeason]) || [];
  const seasons = details?.seasons ?? [];
  const seasonOf = (n: number) => seasons.find((s) => s.seasonNumber === n);
  const ended = details?.productionStatus === 'Ended' || details?.productionStatus === 'Canceled';
  const number = (value: number) => value.toLocaleString(locale, { maximumFractionDigits: 1 });
  const day = (date: string) =>
    new Date(`${date}T12:00:00`).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' });

  const storySeasonHasEpisodes = (season: number) =>
    Object.values<TvEpisodeEntry>(progress?.episodes ?? {}).some((e) => e.seasonNumber === season && e.watched);

  const isRated = (season: number) =>
    seasonsOf(allMovies, series.tmdbId).some((m) => m.seasonNumber === season && hasVerdict(m));
  /** Une saison finie appelle sa note, si elle n'en a pas encore. */
  const finishes = ({ season, episode }: EpisodePosition) => {
    const count = seasonOf(season)?.episodeCount;
    return count != null && episode >= count && !isRated(season);
  };

  // ——— L'épisode de la semaine ———
  const watch = (position: EpisodePosition, extra: Partial<TvEpisodeEntry> | undefined) => {
    const marked = markEpisodeWatched(progress, position, seasons, {
      ended,
      runtime: episodes.find((e) => e.episodeNumber === position.episode)?.runtime,
      extra,
    });
    onUpdateProgress({ ...marked, noteSkips: extra ? 0 : (progress?.noteSkips ?? 0) + 1 });
    setStep({ name: 'noted', position, before: progress, skipped: !extra });
  };

  const redo = () => {
    if (step.name !== 'noted') return;
    haptics.soft();
    onUpdateProgress({ state: 'watching', ...step.before, updatedAt: Date.now() });
    if (step.skipped) onClose();
    else setStep({ name: 'rate', position: step.position });
  };

  // ——— La place ———
  const savePlace = (value: EpisodePosition) => {
    haptics.success();
    const previous = seasons
      .filter((s) => s.seasonNumber > 0 && s.episodeCount > 0 && s.seasonNumber < value.season)
      .sort((a, b) => b.seasonNumber - a.seasonNumber)[0];
    const lastSeen =
      value.episode > 0
        ? value
        : previous
          ? { season: previous.seasonNumber, episode: previous.episodeCount }
          : null;
    onUpdateProgress(placeProgress(progress, lastSeen, seasons, { ended }));
    setStep(
      value.episode > 0 && finishes(value)
        ? { name: 'season', season: value.season }
        : { name: 'placed', position: value }
    );
  };

  // ——— La saison finie ———
  const chooseBest = (season: number, episode: number) => {
    haptics.success();
    onUpdateProgress({
      state: 'watching',
      ...progress,
      seasonBest: { ...progress?.seasonBest, [season]: episode },
      updatedAt: Date.now(),
    });
    setStep({ name: 'card', season });
  };

  const background = (src: string | undefined, shade: string) => (
    <>
      {src && (
        <img
          src={resizeTmdbImage(src, 'w780')}
          alt=""
          className="absolute inset-0 h-full w-full object-cover animate-[fadeIn_0.35s_ease-out]"
        />
      )}
      <div className={`absolute inset-0 bg-gradient-to-b ${shade}`} />
    </>
  );

  /** Partager reste second : la suite du parcours garde le bouton principal. */
  const storyButton = (season: number) => (
    <button
      onClick={() => {
        haptics.soft();
        setStorySeason(season);
      }}
      className="inline-flex h-12 shrink-0 items-center gap-2 rounded-full bg-white/15 px-5 text-[14px] font-bold transition active:scale-95"
    >
      <Share size={16} strokeWidth={2.4} />
      {t('seriesStory.open')}
    </button>
  );

  const question = (text: string) => (
    <h2
      key={text}
      className={`pointer-events-none absolute inset-x-6 top-[calc(4.75rem+env(safe-area-inset-top))] z-10 animate-[fadeIn_0.35s_ease-out] ${headline}`}
    >
      {text}
    </h2>
  );

  let kicker = series.title;
  let body: React.ReactNode;

  if (details === undefined || (activeSeason != null && !loadedSeason && step.name !== 'place')) {
    body = (
      <div className="absolute inset-0 flex items-center justify-center">
        <Loader2 className="animate-spin text-white/40" size={24} />
      </div>
    );
  } else if (!details || (step.name === 'place' && !place)) {
    body = (
      <>
        {background(image, 'from-black/70 via-black/40 to-black')}
        <div className={footer}>
          <p className="mb-5 text-[15px] font-semibold">{t('bookmark.unavailable')}</p>
          <button onClick={onClose} className={`${btnPrimary} w-full`}>
            {t('common.close')}
          </button>
        </div>
      </>
    );
  } else if (step.name === 'rate') {
    kicker = `${series.title} · ${t('flow.episode', { episode: step.position.episode })}`;
    body = (
      <>
        <ImageRating
          key={episodeKey(step.position.season, step.position.episode)}
          image={image}
          question={t('flow.rateEpisode')}
          skipLabel={t('flow.seenNoRating')}
          onRate={(rating) =>
            watch(step.position, { rating, ratingMode: 'global', adaptiveRating: undefined })
          }
          onSkip={() => {
            haptics.soft();
            watch(step.position, undefined);
          }}
        />
        {question(t('flow.rateEpisode'))}
      </>
    );
  } else if (step.name === 'noted') {
    const { season, episode } = step.position;
    const last = episodes
      .filter(
        (e) => e.episodeNumber <= episode && progress?.episodes?.[episodeKey(season, e.episodeNumber)]?.watched
      )
      .slice(-3);
    const following = nextEpisode(progress, seasons);
    const nextUp = following?.season === season ? episodes.find((e) => e.episodeNumber === following.episode) : undefined;
    const ready = nextUp?.airDate != null && nextUp.airDate <= today;
    const chain = ready && following && !step.skipped && seriesAsk(episodes, following, progress, today) === 'episode';
    const stopped = step.skipped && progress?.noteSkips === MAX_NOTE_SKIPS;
    body = (
      <>
        {background(image, 'from-black/70 via-black/20 to-black')}
        {question(t(step.skipped ? 'flow.seen' : 'flow.noted'))}
        <div className={footer}>
          <ul className="mb-5 flex border-t border-white/25 pt-3.5">
            {last.map((e) => {
              const rating = progress?.episodes?.[episodeKey(season, e.episodeNumber)]?.rating;
              return (
                <li key={e.id} className={`flex-1 text-[13px] font-semibold ${e.episodeNumber === episode ? '' : 'text-white/60'}`}>
                  <span className="block text-[42px] font-black leading-[1.1] tracking-[-0.05em] tabular-nums">
                    {rating != null ? number(rating) : t('flow.seenShort')}
                  </span>
                  {t('flow.episode', { episode: e.episodeNumber })}
                </li>
              );
            })}
          </ul>
          {(stopped || (nextUp?.airDate && !ready)) && (
            <p className="mb-5 text-[15px] font-semibold">
              {stopped ? t('flow.stopAsking') : t('flow.nextOn', { date: day(nextUp!.airDate!) })}
            </p>
          )}
          <div className="flex gap-2">
            <button
              onClick={() => {
                haptics.soft();
                if (finishes(step.position)) setStep({ name: 'season', season });
                else if (chain) setStep({ name: 'rate', position: following });
                else onClose();
              }}
              className={`${btnPrimary} min-w-0 flex-1 !px-3`}
            >
              {finishes(step.position)
                ? t('flow.toSeason')
                : chain
                  ? t('flow.rateNext', { episode: following.episode })
                  : t('flow.done')}
            </button>
            {!step.skipped && storyButton(season)}
          </div>
          <div className="flex">
            <button onClick={redo} className={quiet}>
              {t(step.skipped ? 'upNext.undo' : 'flow.changeRating')}
            </button>
            <button
              onClick={() => {
                haptics.soft();
                setGridOpen(true);
              }}
              className={quiet}
            >
              {t(step.skipped ? 'flow.rateAnyway' : 'flow.detail')}
            </button>
          </div>
        </div>
      </>
    );
  } else if (step.name === 'place' && place) {
    const total = seasonOf(place.season)?.episodeCount ?? 0;
    const dated = episodes.filter((e) => e.airDate);
    const aired = dated.length ? dated.filter((e) => e.airDate! <= today).length : total;
    const choices = seasons
      .filter((s) => s.seasonNumber > 0 && s.episodeCount > 0 && s.airDate != null && s.airDate <= today)
      .map((s) => s.seasonNumber)
      .sort((a, b) => a - b);
    const known = startingPlace(progress, seasons);
    const n = Math.min(place.episode, aired);
    const move = (value: number) => {
      const episode = Math.max(0, Math.min(aired, Math.round(value)));
      if (episode === n) return;
      haptics.soft();
      setTitleShown(false);
      setPlace({ season: place.season, episode });
    };
    const goToSeason = (season: number | undefined) => {
      if (season == null) return;
      haptics.soft();
      setTitleShown(false);
      setPlace({
        season,
        episode: season < known.season ? seasonOf(season)?.episodeCount ?? 0 : season === known.season ? known.episode : 0,
      });
    };
    const at = choices.indexOf(place.season);
    const title = episodes.find((e) => e.episodeNumber === n)?.name;
    const alreadySeen = place.season < known.season || (place.season === known.season && n <= known.episode);
    const ahead = place.season === known.season ? n - known.episode : 0;
    const finished = total > 0 && n >= total;
    body = (
      <PlaceStep
        image={image}
        total={total}
        value={n}
        max={aired}
        label={t('flow.lastSeen')}
        onMove={move}
      >
        {question(t('flow.lastSeen'))}
        <div className={`${footer} pointer-events-none`}>
          <div className="flex items-end justify-between">
            <span className="text-[clamp(84px,28vw,112px)] font-black leading-[0.95] tracking-[-0.05em] tabular-nums">{n}</span>
            <span className="pointer-events-auto -mr-3 flex items-center text-[15px] font-bold">
              {choices.length > 1 && (
                <button
                  disabled={at <= 0}
                  onClick={() => goToSeason(choices[at - 1])}
                  aria-label={t('flow.previousSeason')}
                  className="flex h-11 w-11 items-center justify-center disabled:opacity-25"
                >
                  <ChevronLeft size={20} strokeWidth={2.5} />
                </button>
              )}
              <span className={choices.length > 1 ? '' : 'mr-3'}>{t('flow.season', { season: place.season })}</span>
              {choices.length > 1 && (
                <button
                  disabled={at < 0 || at >= choices.length - 1}
                  onClick={() => goToSeason(choices[at + 1])}
                  aria-label={t('flow.nextSeason')}
                  className="flex h-11 w-11 items-center justify-center disabled:opacity-25"
                >
                  <ChevronRight size={20} strokeWidth={2.5} />
                </button>
              )}
            </span>
          </div>
          <p className="mb-3 mt-1.5 text-[14px] font-semibold">
            {finished
              ? t('flow.seasonFinished')
              : n === 0
                ? t('flow.nothingSeen')
                : ahead > 0
                  ? t(ahead === 1 ? 'flow.oneMore' : 'flow.more', { count: ahead })
                  : place.season === known.season && ahead === 0
                    ? t('flow.lastKnown')
                    : t('flow.outOf', { count: total })}
          </p>
          <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-white/25">
            <div className="h-full rounded-full bg-white" style={{ width: `${total ? (n / total) * 100 : 0}%` }} />
          </div>
          <div className="pointer-events-auto -mx-2 my-2 flex items-center">
            <button
              disabled={n <= 0}
              onClick={() => move(n - 1)}
              aria-label={t('flow.oneLess')}
              className="flex h-12 w-12 items-center justify-center disabled:opacity-25"
            >
              <Minus size={20} strokeWidth={2.5} />
            </button>
            {/* Un titre pas encore vu peut en dire trop : il attend qu'on le demande. */}
            {n > 0 && title ? (
              alreadySeen || titleShown ? (
                <p className="min-w-0 flex-1 truncate text-center text-[15px] font-bold">{title}</p>
              ) : (
                <button onClick={() => setTitleShown(true)} className="h-12 min-w-0 flex-1 text-[15px] font-bold">
                  {t('flow.showTitle')}
                </button>
              )
            ) : (
              <span className="flex-1" />
            )}
            <button
              disabled={n >= aired}
              onClick={() => move(n + 1)}
              aria-label={t('flow.oneMoreAria')}
              className="flex h-12 w-12 items-center justify-center disabled:opacity-25"
            >
              <Plus size={20} strokeWidth={2.5} />
            </button>
          </div>
          <button
            onClick={() => savePlace({ season: place.season, episode: n })}
            className={`${btnPrimary} pointer-events-auto w-full`}
          >
            {t(finished ? 'flow.savePlaceDone' : n === 0 ? 'flow.savePlaceNone' : 'flow.savePlace')}
          </button>
        </div>
      </PlaceStep>
    );
  } else if (step.name === 'placed') {
    const position = step.position!;
    const recap = episodes.filter((e) => e.episodeNumber <= position.episode).slice(-3);
    const left = remainingInSeason(episodes, position.episode + 1, today);
    const next = nextEpisode(progress, seasons);
    const upcoming = episodes.find((e) => e.airDate != null && e.airDate > today);
    body = (
      <>
        {background(image, 'from-black/70 via-black/30 to-black to-75%')}
        {question(
          left.count > 0
            ? t('flow.whenever', { episode: position.episode + 1 })
            : next && next.season > position.season
              ? t('flow.seasonNext', { season: next.season })
              : t('flow.upToDate')
        )}
        <div className={footer}>
          {recap.length > 0 && (
            <>
              <p className="text-[14px] font-bold">{t('flow.beforeResuming')}</p>
              <ul className="mb-5 mt-3 grid grid-cols-3 gap-2">
                {recap.map((e) => (
                  <li key={e.id} className="min-w-0 text-[12.5px] font-semibold leading-tight text-white/80">
                    <span className="mb-1.5 block h-[70px] overflow-hidden rounded-[14px] bg-white/10">
                      {e.still && <img src={resizeTmdbImage(e.still, 'w342')} alt="" className="h-full w-full object-cover" />}
                    </span>
                    <span className="line-clamp-2">{e.name}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          {left.count > 0 ? (
            <p className="mb-5 text-[15px] font-semibold">
              {t(left.count === 1 ? 'flow.leftOne' : 'flow.left', { count: left.count })}
              {left.minutes > 0 ? t('flow.leftTime', { duration: formatDuration(left.minutes) }) : ''}. {t('flow.askThen')}
            </p>
          ) : (
            upcoming && <p className="mb-5 text-[15px] font-semibold">{t('flow.nextOn', { date: day(upcoming.airDate!) })}</p>
          )}
          <button onClick={onClose} className={`${btnPrimary} w-full`}>
            {t('flow.done')}
          </button>
          <button
            onClick={() => {
              haptics.soft();
              setStep({ name: 'place' });
            }}
            className={quiet}
          >
            {t('flow.changePlace')}
          </button>
        </div>
      </>
    );
  } else if (step.name === 'season') {
    const { season } = step;
    const text = t('flow.rateSeason', { season });
    const goOn = () => setStep(episodes.length > 1 ? { name: 'best', season } : { name: 'card', season });
    body = (
      <>
        <ImageRating
          image={image}
          question={text}
          skipLabel={t('flow.noRating')}
          onRate={(rating) => {
            const summary = seasonOf(season);
            if (summary) onQuickRateSeason(summary, rating);
            setSeasonRating(rating);
            goOn();
          }}
          onSkip={() => {
            haptics.soft();
            setSeasonRating(null);
            goOn();
          }}
        />
        {question(text)}
      </>
    );
  } else if (step.name === 'best') {
    const { season } = step;
    kicker = t('flow.season', { season }) + (seasonRating != null ? ` · ${number(seasonRating)}` : '');
    body = (
      <>
        <ul className="no-scrollbar absolute inset-0 overflow-y-auto overscroll-contain pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-[calc(12.5rem+env(safe-area-inset-top))]">
          {episodes.map((e) => (
            <li key={e.id} className="mb-[3px]">
              <button
                onClick={() => chooseBest(season, e.episodeNumber)}
                className="relative block h-[136px] w-full overflow-hidden bg-[#161616] text-left transition-opacity active:opacity-70"
              >
                {e.still && (
                  <img
                    src={resizeTmdbImage(e.still, 'w500')}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    className="absolute inset-0 h-full w-full object-cover"
                  />
                )}
                <span className="absolute inset-0 bg-gradient-to-t from-black/85 to-black/5" />
                <span className="absolute inset-x-6 bottom-3">
                  <span className="mb-1 block text-[13px] font-semibold text-white/80">
                    {t('flow.episode', { episode: e.episodeNumber })}
                  </span>
                  <span className="line-clamp-2 block text-[26px] font-black leading-none tracking-[-0.04em]">{e.name}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[calc(13rem+env(safe-area-inset-top))] bg-gradient-to-b from-[#0c0c0c] from-75% to-transparent" />
        {question(t('flow.best'))}
      </>
    );
  } else if (step.name === 'card') {
    const { season } = step;
    const best = progress?.seasonBest?.[season];
    const episode = episodes.find((e) => e.episodeNumber === best);
    const summary = seasonOf(season);
    const next = nextEpisode(progress, seasons);
    const nextSeason = next && next.season > season ? seasonOf(next.season) : undefined;
    const ready = nextSeason?.airDate != null && nextSeason.airDate <= today;
    body = (
      <>
        {background(episode?.still ?? image, 'from-black/50 via-black/10 to-black')}
        <div className={footer}>
          <p className={headline}>{t('flow.season', { season })}</p>
          {seasonRating != null && (
            <p className="mb-5 mt-1.5 text-[clamp(96px,33vw,132px)] font-black leading-[0.95] tracking-[-0.05em] tabular-nums">
              {number(seasonRating)}
            </p>
          )}
          <p className="mb-6 mt-3 text-[16px] font-semibold">
            {episode ? t('flow.bestIs', { title: episode.name }) : t('flow.stored')}
          </p>
          <div className="flex gap-2">
            <button
              onClick={() => {
                haptics.soft();
                onClose();
              }}
              className={`${btnPrimary} min-w-0 flex-1 !px-3`}
            >
              {ready ? t('flow.startSeason', { season: nextSeason!.seasonNumber }) : t('flow.done')}
            </button>
            {(seasonRating != null || storySeasonHasEpisodes(season)) && storyButton(season)}
          </div>
          {summary && (
            <button onClick={() => onDetailSeason(summary)} className={quiet}>
              {t(seasonRating != null ? 'flow.detail' : 'flow.addRating')}
            </button>
          )}
        </div>
      </>
    );
  }

  const gridEpisode =
    gridOpen && step.name === 'noted' ? episodes.find((e) => e.episodeNumber === step.position.episode) : undefined;

  return (
    <div
      {...dialog.props}
      className="fixed inset-0 z-[290] flex justify-center bg-black/85 text-white outline-none animate-[fadeIn_0.25s_ease-out] sm:items-center sm:p-6"
    >
      <div className="relative h-full w-full select-none overflow-hidden bg-[#0c0c0c] sm:max-h-[860px] sm:max-w-md sm:rounded-[2.5rem]">
        {body}
        <div className="absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-3 pl-6 pr-3 pt-[calc(0.75rem+env(safe-area-inset-top))]">
          <p className="min-w-0 truncate text-[14px] font-bold">{kicker}</p>
          <div className="flex shrink-0 items-center">
            {step.name === 'best' && (
              <button
                onClick={() => {
                  haptics.soft();
                  setStep({ name: 'card', season: step.season });
                }}
                className="h-12 px-3 text-[14px] font-bold"
              >
                {t('flow.pass')}
              </button>
            )}
            <button
              onClick={onClose}
              aria-label={t('common.close')}
              className="flex h-12 w-12 items-center justify-center transition-transform active:scale-90"
            >
              <X size={20} strokeWidth={2.5} />
            </button>
          </div>
        </div>
      </div>

      {storySeason != null && (
        <Suspense fallback={null}>
          <SeriesStorySheet series={series} allMovies={allMovies} season={storySeason} onClose={() => setStorySeason(null)} />
        </Suspense>
      )}

      {gridEpisode && step.name === 'noted' && (
        <EpisodeRatingSheet
          series={series}
          episode={gridEpisode}
          entry={
            progress?.episodes?.[episodeKey(step.position.season, step.position.episode)] ?? {
              seasonNumber: step.position.season,
              episodeNumber: step.position.episode,
              watched: true,
              updatedAt: 0,
            }
          }
          seasonProfileId={
            Object.values<TvEpisodeEntry>(progress?.episodes ?? {})
              .filter((e) => e.seasonNumber === step.position.season && e.adaptiveRating)
              .sort((a, b) => b.updatedAt - a.updatedAt)[0]?.adaptiveRating?.profile.id as RatingProfileId | undefined
          }
          onSave={(entry) => {
            onUpdateProgress({
              state: 'watching',
              ...progress,
              noteSkips: 0,
              episodes: {
                ...progress?.episodes,
                [episodeKey(entry.seasonNumber, entry.episodeNumber)]: { ...entry, watched: true },
              },
              updatedAt: Date.now(),
            });
            setStep({ ...step, skipped: false });
          }}
          onClose={() => setGridOpen(false)}
        />
      )}
    </div>
  );
};

/** L'image se colore de gauche à droite, jusqu'au dernier épisode vu. */
const PlaceStep: React.FC<{
  image?: string;
  total: number;
  value: number;
  max: number;
  label: string;
  onMove: (episode: number) => void;
  children: React.ReactNode;
}> = ({ image, total, value, max, label, onMove, children }) => {
  const dragging = useRef(false);
  const src = image ? resizeTmdbImage(image, 'w780') : undefined;
  const follow = (e: React.PointerEvent) => {
    const box = e.currentTarget.getBoundingClientRect();
    onMove(Math.ceil(((e.clientX - box.left) / box.width) * total));
  };
  return (
    <div className="absolute inset-0">
      {src && (
        <>
          <img src={src} alt="" className="absolute inset-0 h-full w-full object-cover brightness-[.36] grayscale" />
          <img
            src={src}
            alt=""
            className="absolute inset-0 h-full w-full object-cover"
            style={{ clipPath: `inset(0 ${total ? 100 - (value / total) * 100 : 100}% 0 0)` }}
          />
        </>
      )}
      <div className="absolute inset-0 bg-gradient-to-b from-black/75 via-black/10 to-black to-90%" />
      <div
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={value}
        className="absolute inset-0 cursor-pointer touch-none outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-bitter-lime"
        onPointerDown={(e) => {
          dragging.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          follow(e);
        }}
        onPointerMove={(e) => dragging.current && follow(e)}
        onPointerUp={() => (dragging.current = false)}
        onPointerCancel={() => (dragging.current = false)}
        onKeyDown={(e) => {
          const step = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key];
          if (!step) return;
          e.preventDefault();
          onMove(value + step);
        }}
      />
      {children}
    </div>
  );
};

export default SeriesFlow;
