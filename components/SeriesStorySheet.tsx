import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, ImagePlus, Loader2, Share, X } from 'lucide-react';
import { Movie, TvEpisodeEntry } from '../types';
import { fetchTextlessSeriesPoster } from '../services/tmdb';
import { getSeasonEpisodes, TvEpisode } from '../services/tv';
import { useLanguage } from '../contexts/LanguageContext';
import { DEFAULT_FRAMING, FRAMING_MAX_ZOOM, PhotoFraming, STORY_H, STORY_W, clamp, coverRect } from '../utils/photoStory';
import { StoryPhoto, canvasToBlob, loadImage, loadPhotoFile } from '../utils/photoStoryRender';
import { Shift, bandAt, buildSeriesStory, ratedEpisodes } from '../utils/seriesStory';
import {
  bandFraming,
  ensureSeriesStoryFonts,
  episodeFraming,
  photoIsLight,
  renderEpisodeStory,
  renderPhotoSeriesStory,
  renderSeasonStory,
  seasonBands,
} from '../utils/seriesStoryRender';
import { PaperLabels, drawPaper, preparePaper } from '../utils/seriesPaperRender';
import { ANIMATED_FPS, ANIMATED_SEASONS, ANIMATED_SECONDS, animatedSeason } from '../utils/animatedStories';
import { ClipReader, openClip } from '../utils/clipReader';
import { encodeStoryVideo } from '../utils/storyVideo';
import { trackEvent } from '../utils/analytics';
import { hasRequestedStory, requestAnimatedStory } from '../utils/storyRequest';
import { getDisplayWeightedRating, hasVerdict } from '../utils/rating';
import { seasonsOf } from '../utils/workKey';
import { resizeTmdbImage } from '../utils/tmdbImage';
import { shareFile } from '../utils/shareImage';
import { btnPrimary } from '../utils/ui';
import { haptics } from '../utils/haptics';
import { useDialog } from '../utils/useDialog';

type Layout = 'season' | 'episode' | 'photo' | 'animated';
type Point = { x: number; y: number };

interface Props {
  series: Movie;
  allMovies: Movie[];
  season: number;
  onClose: () => void;
}

/**
 * La story d'une série en cours : la saison, un épisode, ses notes sur sa
 * photo, ou une page animée pour les séries qui ont leurs extraits. L'aperçu est l'image finale. Un doigt sur une image la recadre.
 */
const SeriesStorySheet: React.FC<Props> = ({ series, allMovies, season, onClose }) => {
  const { t, language } = useLanguage();
  const dialog = useDialog(onClose, t('seriesStory.title'));
  const locale = language === 'fr' ? 'fr-FR' : 'en-GB';
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const [picked, setLayout] = useState<Layout>('season');
  const [episodes, setEpisodes] = useState<TvEpisode[] | null>(null);
  /** Images par épisode. `null` : introuvable. */
  const [bandImages, setBandImages] = useState<Record<number, HTMLImageElement | null> | null>(null);
  const [cover, setCover] = useState<{ key: string; image: HTMLImageElement | null } | null>(null);
  const [shifts, setShifts] = useState<Record<string, Shift | undefined>>({});
  /** L'épisode montré par « L'épisode » ; `'season'` pour la note de la saison. */
  const [chosen, setChosen] = useState<number | 'season' | null>(null);
  const [photo, setPhoto] = useState<StoryPhoto | null>(null);
  const [framing, setFraming] = useState<PhotoFraming>(DEFAULT_FRAMING);
  const [dark, setDark] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  /** La story animée fabriquée, gardée tant que ses données ne changent pas. */
  const [film, setFilm] = useState<{ source: unknown; blob: Blob; url: string } | null>(null);
  /** Avancement de la vidéo, de 0 à 1 ; null hors fabrication. */
  const [making, setMaking] = useState<number | null>(null);
  const [requested, setRequested] = useState(() => hasRequestedStory(series.tmdbId));
  const animation = animatedSeason(series.tmdbId, season);

  useEffect(() => {
    let active = true;
    if (series.tmdbId == null) {
      setEpisodes([]);
      return;
    }
    getSeasonEpisodes(series.tmdbId, season, language === 'fr' ? 'fr-FR' : 'en-US')
      .catch(() => [] as TvEpisode[])
      .then((list) => active && setEpisodes(list));
    return () => {
      active = false;
    };
  }, [series.tmdbId, season, language]);

  const data = useMemo(() => {
    if (!episodes) return null;
    const verdict = seasonsOf(allMovies, series.tmdbId).find((m) => m.seasonNumber === season && hasVerdict(m));
    return buildSeriesStory({
      title: series.title.trim(),
      season,
      entries: Object.values<TvEpisodeEntry>(series.tvProgress?.episodes ?? {}),
      episodes,
      finished: series.tvProgress?.seasonsWatched?.includes(season),
      seasonRating: verdict ? getDisplayWeightedRating(verdict) : undefined,
      today: new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' }),
    });
  }, [episodes, allMovies, series, season]);

  /** Saison notée d'un coup : sa note plein écran remplace les bandes. */
  const onlySeason = data != null && data.seen.length === 0;
  const layout: Layout = onlySeason && picked === 'season' ? 'episode' : picked;

  const labels = useMemo<PaperLabels>(
    () => ({
      season: t('flow.season', { season }),
      progress: t('seriesStory.progress', { season, seen: data?.seenCount ?? 0, total: data?.total ?? 0 }),
      episode: (n) => t('flow.episode', { episode: n }),
      episodeShort: (n) => t('seriesStory.episodeShort', { episode: n }),
      episodeOf: (n) => t('seriesStory.episodeOf', { season, episode: n, total: data?.total ?? n }),
      seasonDone: t('seriesStory.seasonDone', { season }),
      seen: t('flow.seenShort'),
      toSee: t('seriesStory.toSee'),
      myRatings: t('seriesStory.myRatings'),
      myRating: t('seriesStory.myRating'),
      date: (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString(locale, { day: 'numeric', month: 'short' }),
      outOfTen: t('seriesStory.outOfTen'),
      seasonRating: t('seriesStory.seasonRating'),
      trailerNote: t('seriesStory.trailerNote'),
      number: (value) => value.toLocaleString(locale, { maximumFractionDigits: 1 }),
    }),
    // `t` change d'identité à chaque rendu du fournisseur : la langue suffit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [language, season, data?.seenCount, data?.total]
  );

  // Les images des bandes, et l'affiche sans texte pour un épisode sans image.
  useEffect(() => {
    if (!data) return;
    let active = true;
    (async () => {
      const needsPoster = data.seen.some((e) => !e.still);
      const posterUrl = needsPoster && series.tmdbId != null ? await fetchTextlessSeriesPoster(series.tmdbId) : null;
      const size = data.seen.length > 2 ? 'w1280' : 'original';
      const [loaded] = await Promise.all([
        Promise.all(
          data.seen.map((e) => {
            const url = e.still ? resizeTmdbImage(e.still, size) : resizeTmdbImage(posterUrl ?? series.posterUrl, 'w780');
            return url ? loadImage(url, 15000) : null;
          })
        ),
        ensureSeriesStoryFonts(data.title),
      ]);
      if (active) setBandImages(Object.fromEntries(data.seen.map((e, i) => [e.episode, loaded[i]])));
    })();
    return () => {
      active = false;
    };
  }, [data, series.tmdbId, series.posterUrl]);

  const rated = useMemo(() => (data ? ratedEpisodes(data) : []), [data]);
  const choices: (number | 'season')[] = useMemo(
    () => [...rated.map((e) => e.episode), ...(data?.seasonRating != null ? (['season'] as const) : [])],
    [rated, data?.seasonRating]
  );
  const latest = useMemo(() => {
    const entries = Object.values<TvEpisodeEntry>(series.tvProgress?.episodes ?? {});
    const at = (n: number) => entries.find((e) => e.seasonNumber === season && e.episodeNumber === n)?.updatedAt ?? 0;
    return [...rated].sort((a, b) => at(b.episode) - at(a.episode) || b.episode - a.episode)[0]?.episode;
  }, [rated, series.tvProgress, season]);
  const current = chosen ?? latest ?? choices[0] ?? null;
  /** L'épisode marquant illustre la note de la saison. */
  const best = series.tvProgress?.seasonBest?.[season];
  const bestStill = episodes?.find((e) => e.episodeNumber === best)?.still;
  const currentEpisode = typeof current === 'number' ? rated.find((e) => e.episode === current) ?? null : null;

  // L'image plein écran demande la pleine définition : on ne la charge qu'au besoin.
  useEffect(() => {
    if (layout !== 'episode' || !data || current == null) return;
    const key = String(current);
    let active = true;
    setCover((prev) => (prev?.key === key ? prev : null));
    (async () => {
      const still = current === 'season' ? bestStill : currentEpisode?.still;
      const poster = still || series.tmdbId == null ? null : await fetchTextlessSeriesPoster(series.tmdbId);
      const url = resizeTmdbImage(still ?? poster ?? series.posterUrl, 'original');
      const image = url ? await loadImage(url, 15000) : null;
      if (active) setCover({ key, image });
    })();
    return () => {
      active = false;
    };
  }, [layout, data, current, currentEpisode?.still, bestStill, series.tmdbId, series.posterUrl]);

  const ready =
    data != null &&
    bandImages != null &&
    (layout === 'season' ||
      (layout === 'animated' && animation != null) ||
      (layout === 'episode' ? cover?.key === String(current) : layout === 'photo' && photo != null));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !ready || !data) return;
    const id = requestAnimationFrame(() => {
      if (layout === 'season') renderSeasonStory(canvas, data, bandImages!, shifts, labels);
      else if (layout === 'episode')
        renderEpisodeStory(canvas, data, currentEpisode, cover!.image, shifts[`cover:${current}`], labels);
      else if (layout === 'photo') renderPhotoSeriesStory(canvas, data, photo!, framing, dark, labels);
    });
    return () => cancelAnimationFrame(id);
  }, [ready, layout, data, bandImages, shifts, labels, cover, current, currentEpisode, photo, framing, dark]);

  // ——— La story animée ———
  // Fabriquée dès l'ouverture de l'onglet : la feuille de partage exige un toucher
  // tout frais, on ne peut pas encoder après l'appui.
  const paperSource = useMemo(() => ({ data, bandImages, labels }), [data, bandImages, labels]);
  const filmReady = film?.source === paperSource;
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || layout !== 'animated' || !ready || !data || !animation) return;
    let alive = true;
    let clips: (ClipReader | null)[] = [];
    const still = preparePaper(data, labels, false);
    const photos = data.seen.map((e) => bandImages?.[e.episode]);
    drawPaper(canvas, still, photos, 0);
    if (filmReady) return;
    setMaking(0);
    setMessage(null);
    (async () => {
      try {
        clips = await Promise.all(
          data.seen.map((e) => {
            const url = animation.clips[e.episode];
            return url ? openClip(url) : null;
          })
        );
        const paper = preparePaper(data, labels, clips.some(Boolean));
        const blob = await encodeStoryVideo(
          canvas,
          async (time) => {
            const frames = await Promise.all(clips.map((clip) => clip?.at(Math.round(time * ANIMATED_FPS))));
            // L'onglet a changé pendant le décodage : ce canvas n'est plus à nous.
            if (!alive) throw new Error('annulé');
            drawPaper(canvas, paper, frames.map((f, i) => f ?? photos[i]), time);
          },
          { seconds: ANIMATED_SECONDS, fps: ANIMATED_FPS, onProgress: (share) => alive && setMaking(share) }
        );
        if (alive && blob) setFilm({ source: paperSource, blob, url: URL.createObjectURL(blob) });
        // Pas d'encodeur sur ce téléphone : la page fixe se partage.
        else if (alive) setMessage(t('seriesStory.noVideo'));
      } catch (e) {
        if (!alive) return;
        // On le dit : des photos ne passent pas pour les extraits promis.
        drawPaper(canvas, still, photos, 0);
        setMessage(t('seriesStory.clipsError'));
        trackEvent('Story', 'animated_story_failed', String(e).slice(0, 120));
      } finally {
        clips.forEach((clip) => clip?.close());
        if (alive) setMaking(null);
      }
    })();
    return () => {
      alive = false;
      setMaking(null);
    };
    // `filmReady` n'est lu qu'à l'ouverture : finir la vidéo ne relance rien.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout, ready, paperSource, animation]);
  useEffect(() => () => void (film && URL.revokeObjectURL(film.url)), [film]);

  const ask = async () => {
    haptics.medium();
    setBusy(true);
    setMessage(null);
    try {
      await requestAnimatedStory(series.tmdbId, series.title, season);
      setRequested(true);
    } catch {
      setMessage(t('seriesStory.requestError'));
    } finally {
      setBusy(false);
    }
  };

  // ——— Recadrer du doigt ———
  const pointers = useRef(new Map<number, Point>());
  const drag = useRef<{ from: Map<number, Point>; key: string; shift: Shift; framing: PhotoFraming } | null>(null);

  const toStory = (e: React.PointerEvent): Point => {
    const box = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - box.left) / box.width) * STORY_W, y: ((e.clientY - box.top) / box.height) * STORY_H };
  };
  const startDrag = (at: Point) => {
    if (!data) return;
    let key = `cover:${current}`;
    if (layout === 'season') {
      const i = bandAt(seasonBands(data), at.y);
      if (i < 0) return;
      key = String(data.seen[i].episode);
    }
    drag.current = { from: new Map(pointers.current), key, shift: shifts[key] ?? { x: 0, y: 0 }, framing };
  };
  const onPointerDown = (e: React.PointerEvent) => {
    if (!ready || !data || layout === 'animated') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const at = toStory(e);
    pointers.current.set(e.pointerId, at);
    if (layout === 'photo' || !drag.current) startDrag(at);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const g = drag.current;
    if (!g || !data || !pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, toStory(e));
    const ids = [...g.from.keys()].filter((id) => pointers.current.has(id));
    if (ids.length === 0) return;
    const mean = (map: Map<number, Point>) => ({
      x: ids.reduce((s, id) => s + map.get(id)!.x, 0) / ids.length,
      y: ids.reduce((s, id) => s + map.get(id)!.y, 0) / ids.length,
    });
    const a = mean(g.from);
    const b = mean(pointers.current);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    if (layout === 'photo') {
      if (!photo) return;
      const gap = (map: Map<number, Point>) =>
        Math.hypot(map.get(ids[0])!.x - map.get(ids[1])!.x, map.get(ids[0])!.y - map.get(ids[1])!.y);
      const ratio = ids.length > 1 ? gap(pointers.current) / Math.max(1, gap(g.from)) : 1;
      const zoom = clamp(g.framing.zoom * ratio, 1, FRAMING_MAX_ZOOM);
      setFraming(
        coverRect({ width: photo.width, height: photo.height }, { zoom, panX: g.framing.panX + dx, panY: g.framing.panY + dy }).framing
      );
      return;
    }
    const wanted = { x: g.shift.x + dx, y: g.shift.y + dy };
    // On garde le décalage réellement possible : au bord, le doigt ne « mord » pas dans le vide.
    if (layout === 'episode') {
      if (cover?.image) setShifts((s) => ({ ...s, [g.key]: episodeFraming(cover.image!, wanted).shift }));
      return;
    }
    const i = data.seen.findIndex((s) => String(s.episode) === g.key);
    const image = bandImages?.[data.seen[i]?.episode];
    if (image) {
      const bands = seasonBands(data);
      setShifts((s) => ({ ...s, [g.key]: bandFraming(image, bands[i], i, bands.length, wanted).shift }));
    }
  };
  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    drag.current = null;
    // Un doigt reste posé après un pincement : le geste repart de là.
    if (layout === 'photo' && pointers.current.size > 0) startDrag([...pointers.current.values()][0]);
  };

  const pickPhoto = async (file: File | undefined) => {
    if (!file) return;
    setMessage(null);
    try {
      const loaded = await loadPhotoFile(file);
      setFraming(DEFAULT_FRAMING);
      setDark(photoIsLight(loaded, DEFAULT_FRAMING));
      setPhoto(loaded);
    } catch {
      setMessage(t('story.composer.error'));
    }
  };

  const share = async () => {
    const canvas = canvasRef.current;
    if (!canvas || busy) return;
    haptics.medium();
    setBusy(true);
    setMessage(null);
    try {
      const video = layout === 'animated' && filmReady ? film!.blob : null;
      const blob = video ?? (await canvasToBlob(canvas, 'image/jpeg', 0.92));
      const stem = series.title.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'serie';
      const outcome = await shareFile(blob, `bitter-${stem}-s${season}.${video ? 'mp4' : 'jpg'}`, {
        title: series.title,
        text: `${series.title}, ${labels.season}`,
      });
      if (outcome === 'downloaded') setMessage(t(video ? 'seriesStory.videoDownloaded' : 'seriesStory.downloaded'));
    } catch {
      setMessage(t('seriesStory.error'));
    } finally {
      setBusy(false);
    }
  };

  const at = current == null ? -1 : choices.indexOf(current);
  const step = (by: number) => {
    const next = choices[at + by];
    if (next == null) return;
    haptics.soft();
    setChosen(next);
  };
  const tabs: Layout[] = onlySeason ? ['episode', 'photo'] : rated.length ? ['season', 'episode', 'photo'] : ['season', 'photo'];
  // Sans note ni épisode à montrer, la page animée serait vide ; ailleurs, l'onglet dit pour quelles séries elle existe.
  if (!(animation && onlySeason)) tabs.push('animated');
  const notice = layout === 'animated' && !animation;
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  const arrow = 'flex h-11 w-11 items-center justify-center disabled:opacity-25';

  return createPortal(
    <div
      {...dialog.props}
      className="fixed inset-0 z-[310] flex flex-col bg-[#0c0c0c] text-white outline-none animate-[fadeIn_0.2s_ease-out]"
      style={{
        paddingTop: 'calc(env(safe-area-inset-top, 0px) + 8px)',
        paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 16px)',
      }}
      onClick={stop}
      onTouchStart={stop}
      onTouchMove={stop}
      onTouchEnd={stop}
    >
      <div className="mx-auto flex w-full max-w-md items-center justify-between pl-5 pr-2">
        <div role="tablist" aria-label={t('story.composer.layout')} className="flex min-w-0 gap-4 overflow-x-auto [scrollbar-width:none]">
          {tabs.map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={layout === id}
              onClick={() => {
                haptics.soft();
                setMessage(null);
                setLayout(id);
              }}
              className={`h-12 shrink-0 border-b-2 text-[14px] font-bold transition-colors ${
                layout === id ? 'border-white text-white' : 'border-transparent text-white/60'
              }`}
            >
              {t(onlySeason && id === 'episode' ? 'seriesStory.season' : `seriesStory.${id}`)}
            </button>
          ))}
        </div>
        <button type="button" onClick={onClose} aria-label={t('common.close')} className="flex h-12 w-12 shrink-0 items-center justify-center">
          <X size={20} strokeWidth={2.5} />
        </button>
      </div>

      <div className="flex min-h-0 flex-1 items-center justify-center px-5 py-3 [container-type:size]">
        <div
          className="relative select-none overflow-hidden rounded-[18px] bg-[#1a1a1a]"
          // Le plus grand 9:16 qui tient : une hauteur imposée étirait l'image sur un écran étroit.
          style={{ width: 'min(100cqw, 56.25cqh)', aspectRatio: '9 / 16', touchAction: 'none' }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          <canvas
            ref={canvasRef}
            width={STORY_W}
            height={STORY_H}
            role="img"
            aria-label={t('story.composer.title')}
            className={`absolute inset-0 h-full w-full ${ready ? '' : 'invisible'}`}
          />
          {layout === 'animated' && filmReady && (
            <video
              src={film!.url}
              autoPlay
              loop
              muted
              playsInline
              aria-label={t('story.composer.title')}
              className="pointer-events-none absolute inset-0 h-full w-full"
            />
          )}
          {!ready &&
            (notice ? (
              <div className="absolute inset-0 flex flex-col justify-center px-7">
                <p className="text-[27px] font-black leading-[1.08] tracking-[-0.04em]">
                  {t('seriesStory.animatedOnly', { titles: ANIMATED_SEASONS.map((s) => s.title).join(', ') })}
                </p>
                <p className="mt-4 text-[15px] font-semibold leading-snug text-white/70">
                  {t('seriesStory.animatedAsk', { title: series.title.trim() })}
                </p>
              </div>
            ) : episodes && !data ? (
              <p className="absolute inset-0 flex items-center justify-center px-8 text-center text-[15px] font-semibold">
                {t('seriesStory.empty')}
              </p>
            ) : layout === 'photo' && data ? (
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-[16px] font-bold"
              >
                <ImagePlus size={26} />
                {t('seriesStory.addPhoto')}
              </button>
            ) : (
              <span role="status" aria-label={t('story.composer.loading')} className="absolute inset-0 flex items-center justify-center">
                <Loader2 size={24} className="animate-spin text-white/50" />
              </span>
            ))}
        </div>
      </div>

      <div className="mx-auto w-full max-w-md px-5">
        <div className="flex h-11 items-center justify-center text-[13px] font-semibold">
          {message ? (
            <p role="status">{message}</p>
          ) : notice ? null : layout === 'animated' ? (
            making != null ? (
              <div role="status" className="w-full">
                <p className="text-center text-white/60">{t('seriesStory.making')}</p>
                <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/10">
                  <div className="h-full rounded-full bg-white" style={{ width: `${Math.round(making * 100)}%` }} />
                </div>
              </div>
            ) : (
              <p className="text-white/60">
                {t('seriesStory.animatedHint', { titles: ANIMATED_SEASONS.map((s) => s.title).join(', ') })}
              </p>
            )
          ) : layout === 'episode' && choices.length > 1 ? (
            <>
              <button type="button" disabled={at <= 0} onClick={() => step(-1)} aria-label={t('seriesStory.previous')} className={arrow}>
                <ChevronLeft size={20} strokeWidth={2.5} />
              </button>
              <span className="min-w-[96px] text-center">
                {current === 'season' ? labels.season : current != null && labels.episode(current)}
              </span>
              <button
                type="button"
                disabled={at >= choices.length - 1}
                onClick={() => step(1)}
                aria-label={t('seriesStory.next')}
                className={arrow}
              >
                <ChevronRight size={20} strokeWidth={2.5} />
              </button>
            </>
          ) : layout === 'photo' && photo ? (
            <>
              <button type="button" onClick={() => setDark((v) => !v)} className="h-11 px-4">
                {t(dark ? 'seriesStory.whiteText' : 'seriesStory.blackText')}
              </button>
              <button type="button" onClick={() => fileRef.current?.click()} className="h-11 px-4">
                {t('story.composer.changePhoto')}
              </button>
            </>
          ) : (
            <p className="text-white/60">{t(layout === 'photo' ? 'story.privacy' : 'seriesStory.hint')}</p>
          )}
        </div>
        {notice ? (
          <button type="button" onClick={ask} disabled={busy || requested} className={`${btnPrimary} mt-1 w-full`}>
            {busy && <Loader2 size={16} className="animate-spin" />}
            {t(requested ? 'seriesStory.requested' : 'seriesStory.request')}
          </button>
        ) : (
          <button
            type="button"
            onClick={share}
            disabled={!ready || busy || (layout === 'animated' && making != null)}
            className={`${btnPrimary} mt-1 w-full`}
          >
            {busy ? <Loader2 size={16} className="animate-spin" /> : <Share size={16} strokeWidth={2.4} />}
            {t('seriesStory.share')}
          </button>
        )}
      </div>

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          void pickPhoto(file);
        }}
      />
    </div>,
    document.body
  );
};

export default SeriesStorySheet;
