/**
 * « Scanner une affiche » : une photo, et la fiche du film s'ouvre.
 *
 * Le modèle ne fait que lire ce qui est imprimé (`poster-scan`) ; la fiche,
 * elle, vient de TMDB et s'ouvre dans la pop-in film habituelle (« À voir »,
 * « Vu »), sans écran ni chemin d'enregistrement nouveau. Quand plusieurs films
 * répondent, la personne choisit ; quand rien ne répond, elle cherche, avec ce
 * qui a été lu déjà tapé.
 *
 * La prise de vue passe par l'appareil photo du téléphone (`capture`) : il
 * marche partout, PWA iPhone et application Android comprises, sans demander
 * l'accès à la caméra.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight, ImagePlus, Loader2, ScanLine, Search, X } from 'lucide-react';
import type { Movie } from '../types';
import { useLanguage } from '../contexts/LanguageContext';
import { useDialog } from '../utils/useDialog';
import { haptics } from '../utils/haptics';
import { tmdbImage } from '../utils/tmdbImage';
import { getMovieDisplayRating } from '../utils/movieDisplay';
import { formatScore } from '../utils/guidedReview';
import type { PosterCandidate, RankedCandidate } from '../utils/posterMatch';
import {
  PosterReading,
  PosterScanError,
  matchPoster,
  readPoster,
  searchPosterFilms,
} from '../services/posterScan';

interface Props {
  movies: Movie[];
  onClose: () => void;
  /** Le film retenu : l'app ouvre sa fiche. */
  onPick: (tmdbId: number) => void;
}

type Phase =
  | { kind: 'pick' }
  | { kind: 'reading'; step: 'read' | 'match' }
  | { kind: 'choices'; reading: PosterReading; ranked: RankedCandidate[] }
  | { kind: 'search'; reason: 'unreadable' | 'notFound' | 'series' | 'manual'; reading: PosterReading | null }
  | { kind: 'error'; message: string };

const SEARCH_DEBOUNCE_MS = 350;

/** Ce qui a été lu, en une ligne : le titre, sinon le titre reconnu, sinon les noms. */
const readText = (reading: PosterReading | null): string =>
  !reading ? '' : reading.title || reading.otherTitles[0] || reading.recognized || reading.people.slice(0, 2).join(', ');

const yearOf = (candidate: PosterCandidate) => candidate.releaseDate?.slice(0, 4) ?? '';

function Corners() {
  const base = 'absolute h-9 w-9 border-bitter-lime';
  return (
    <>
      <span aria-hidden="true" className={`${base} left-0 top-0 rounded-tl-2xl border-l-4 border-t-4`} />
      <span aria-hidden="true" className={`${base} right-0 top-0 rounded-tr-2xl border-r-4 border-t-4`} />
      <span aria-hidden="true" className={`${base} bottom-0 left-0 rounded-bl-2xl border-b-4 border-l-4`} />
      <span aria-hidden="true" className={`${base} bottom-0 right-0 rounded-br-2xl border-b-4 border-r-4`} />
    </>
  );
}

export default function PosterScanModal({ movies, onClose, onPick }: Props) {
  const { t, language } = useLanguage();
  const dialog = useDialog(onClose, t('posterScan.title'));
  const cameraInput = useRef<HTMLInputElement>(null);
  const galleryInput = useRef<HTMLInputElement>(null);
  const [phase, setPhase] = useState<Phase>({ kind: 'pick' });
  const [photo, setPhoto] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PosterCandidate[]>([]);
  const [searching, setSearching] = useState(false);
  /** Une lecture en cours abandonnée (nouvelle photo, fermeture) ne doit plus rien afficher. */
  const runId = useRef(0);

  useEffect(() => () => {
    runId.current += 1;
  }, []);
  useEffect(() => () => {
    if (photo) URL.revokeObjectURL(photo);
  }, [photo]);

  /** Note affichée sur un film déjà vu, pour le reconnaître dans la liste. */
  const seenScores = useMemo(() => {
    const scores = new Map<number, number>();
    for (const movie of movies) {
      if (movie.tmdbId == null || (movie.mediaType ?? 'movie') !== 'movie' || movie.seasonNumber != null) continue;
      if (movie.status !== 'watched') continue;
      const score = getMovieDisplayRating(movie);
      if (score > 0) scores.set(movie.tmdbId, score);
    }
    return scores;
  }, [movies]);

  const openSearch = (reason: 'unreadable' | 'notFound' | 'series' | 'manual', reading: PosterReading | null) => {
    setQuery(readText(reading));
    setResults([]);
    setPhase({ kind: 'search', reason, reading });
  };

  const scan = async (file: File | undefined) => {
    if (!file) return;
    const id = ++runId.current;
    setPhoto(URL.createObjectURL(file));
    setPhase({ kind: 'reading', step: 'read' });
    haptics.soft();
    try {
      const reading = await readPoster(file);
      if (id !== runId.current) return;
      const nothing = !reading.title && !reading.recognized && !reading.otherTitles.length && !reading.people.length;
      if (reading.kind === 'serie') return openSearch('series', reading);
      if (nothing) return openSearch('unreadable', reading);
      setPhase({ kind: 'reading', step: 'match' });
      const match = await matchPoster(reading);
      if (id !== runId.current) return;
      if (match.confident && match.ranked[0]) {
        haptics.success();
        onPick(match.ranked[0].candidate.id);
        return;
      }
      if (match.ranked.length > 0) {
        setPhase({ kind: 'choices', reading, ranked: match.ranked });
        return;
      }
      openSearch('notFound', reading);
    } catch (caught) {
      if (id !== runId.current) return;
      haptics.error();
      const message =
        caught instanceof PosterScanError ? caught.message : t('posterScan.failed');
      setPhase({ kind: 'error', message });
    }
  };

  const onFile = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // Rechoisir la même photo doit relancer la lecture.
    event.target.value = '';
    void scan(file);
  };

  // Recherche manuelle, au fil de la frappe.
  const inSearch = phase.kind === 'search';
  useEffect(() => {
    if (!inSearch) return;
    const clean = query.trim();
    if (clean.length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }
    let alive = true;
    setSearching(true);
    const timer = window.setTimeout(async () => {
      const found = await searchPosterFilms(clean);
      if (!alive) return;
      setResults(found.slice(0, 8));
      setSearching(false);
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [query, inSearch]);

  const retake = () => {
    runId.current += 1;
    setPhase({ kind: 'pick' });
    cameraInput.current?.click();
  };

  const pick = (id: number) => {
    haptics.soft();
    onPick(id);
  };

  const filmRow = (candidate: PosterCandidate, extra: { nowShowing?: boolean; highlight?: boolean } = {}) => {
    const seen = seenScores.get(candidate.id);
    const director = candidate.directors?.[0];
    const meta = [yearOf(candidate), director].filter(Boolean).join(' · ');
    const poster = tmdbImage(candidate.posterPath, 'w154');
    return (
      <button
        key={candidate.id}
        type="button"
        onClick={() => pick(candidate.id)}
        className={`flex w-full items-center gap-3 rounded-[1.4rem] bg-[#1f1f1f] p-2.5 text-left transition active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bitter-lime ${
          extra.highlight ? 'ring-[1.5px] ring-bitter-lime' : ''
        }`}
      >
        <span className="h-16 w-11 shrink-0 overflow-hidden rounded-[10px] bg-[#2a2a2a]">
          {poster ? (
            <img src={poster} alt="" className="h-full w-full object-cover" loading="lazy" />
          ) : (
            <span className="grid h-full w-full place-items-center text-[10px] font-black text-stone-500">{yearOf(candidate)}</span>
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 block text-[15px] font-black leading-tight tracking-[-0.02em] text-white">{candidate.title}</span>
          {meta && <span className="mt-1 block truncate text-xs font-semibold text-stone-400">{meta}</span>}
        </span>
        {seen != null ? (
          <span className="shrink-0 rounded-md bg-[#2a2a2a] px-2 py-1 text-[10px] font-black uppercase tracking-[0.1em] text-stone-300">
            {t('posterScan.seen', { score: formatScore(seen, language) })}
          </span>
        ) : extra.nowShowing ? (
          <span className="shrink-0 rounded-md bg-bitter-lime px-2 py-1 text-[10px] font-black uppercase tracking-[0.1em] text-charcoal">
            {t('posterScan.nowShowing')}
          </span>
        ) : (
          <ChevronRight size={18} className="shrink-0 text-stone-500" aria-hidden="true" />
        )}
      </button>
    );
  };

  const closeButton = (
    <button
      type="button"
      onClick={onClose}
      aria-label={t('posterScan.close')}
      className="grid h-10 w-10 place-items-center rounded-full bg-black/55 text-white backdrop-blur focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bitter-lime"
    >
      <X size={18} />
    </button>
  );

  const searchCopy =
    phase.kind === 'search'
      ? {
          unreadable: [t('posterScan.unreadable'), t('posterScan.unreadableHint')],
          notFound: [t('posterScan.notFound'), t('posterScan.notFoundHint')],
          series: [t('posterScan.series'), t('posterScan.seriesHint')],
          manual: [t('posterScan.searchTitle'), ''],
        }[phase.reason]
      : null;

  return (
    <div {...dialog.props} className="fixed inset-0 z-[100] flex flex-col overflow-hidden bg-[#121212] text-white">
      <input ref={cameraInput} type="file" accept="image/*" capture="environment" className="hidden" onChange={onFile} />
      <input ref={galleryInput} type="file" accept="image/*" className="hidden" onChange={onFile} />

      {(phase.kind === 'pick' || phase.kind === 'reading' || phase.kind === 'error') && (
        <div className="flex flex-1 flex-col bg-black px-6 pb-[max(2rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))]">
          <div className="flex items-center justify-between">
            {closeButton}
            <span className="rounded-full bg-black/55 px-4 py-2 text-[13px] font-extrabold">
              {phase.kind === 'reading'
                ? t(phase.step === 'read' ? 'posterScan.reading' : 'posterScan.searching')
                : t('posterScan.aim')}
            </span>
            <span className="w-10" />
          </div>

          <div className="flex flex-1 items-center justify-center py-6">
            <div className="relative aspect-[2/3] w-[min(68vw,280px)] max-h-full">
              <Corners />
              <div className="absolute inset-3 overflow-hidden rounded-xl bg-[#1a1a1a]">
                {photo && phase.kind !== 'pick' ? (
                  <img src={photo} alt="" className={`h-full w-full object-cover ${phase.kind === 'reading' ? 'opacity-70' : 'opacity-40'}`} />
                ) : (
                  <span className="grid h-full w-full place-items-center text-stone-600">
                    <ScanLine size={44} strokeWidth={1.5} aria-hidden="true" />
                  </span>
                )}
                {phase.kind === 'reading' && (
                  <span className="absolute inset-0 grid place-items-center">
                    <Loader2 size={34} className="animate-spin text-bitter-lime" aria-hidden="true" />
                  </span>
                )}
              </div>
            </div>
          </div>

          {phase.kind === 'error' ? (
            <div className="space-y-3" role="alert">
              <p className="text-center text-sm font-semibold leading-relaxed text-stone-300">{phase.message}</p>
              <button
                type="button"
                onClick={retake}
                className="flex h-[52px] w-full items-center justify-center rounded-full bg-bitter-lime text-[15px] font-extrabold text-charcoal"
              >
                {t('posterScan.retry')}
              </button>
              <button
                type="button"
                onClick={() => openSearch('manual', null)}
                className="flex h-[52px] w-full items-center justify-center rounded-full bg-[#2a2a2a] text-[15px] font-extrabold text-stone-100"
              >
                {t('posterScan.searchInstead')}
              </button>
            </div>
          ) : (
            <>
              <p className="mx-auto max-w-[300px] text-center text-[13px] font-bold leading-relaxed text-stone-400">
                {t('posterScan.hint')}
              </p>
              <div className="mt-7 flex items-center justify-between">
                <button
                  type="button"
                  disabled={phase.kind === 'reading'}
                  onClick={() => galleryInput.current?.click()}
                  aria-label={t('posterScan.gallery')}
                  className="grid h-12 w-12 place-items-center rounded-xl border-2 border-[#333] bg-[#1a1a1a] text-stone-300 disabled:opacity-40"
                >
                  <ImagePlus size={20} />
                </button>
                <button
                  type="button"
                  disabled={phase.kind === 'reading'}
                  onClick={() => cameraInput.current?.click()}
                  aria-label={t('posterScan.take')}
                  className="grid h-[78px] w-[78px] place-items-center rounded-full border-4 border-white disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bitter-lime focus-visible:ring-offset-2 focus-visible:ring-offset-black"
                >
                  <span className="h-[62px] w-[62px] rounded-full bg-white" />
                </button>
                <button
                  type="button"
                  disabled={phase.kind === 'reading'}
                  onClick={() => openSearch('manual', null)}
                  aria-label={t('posterScan.searchInstead')}
                  className="grid h-12 w-12 place-items-center rounded-xl border-2 border-[#333] bg-[#1a1a1a] text-stone-300 disabled:opacity-40"
                >
                  <Search size={20} />
                </button>
              </div>
              <p className="mt-4 text-center text-[11px] font-semibold text-stone-500">{t('posterScan.privacy')}</p>
            </>
          )}
        </div>
      )}

      {phase.kind === 'choices' && (
        <div className="relative flex flex-1 flex-col">
          {photo && (
            <img src={photo} alt="" aria-hidden="true" className="absolute inset-x-0 top-0 h-[55%] w-full scale-110 object-cover opacity-50 blur-xl" />
          )}
          <div className="relative flex items-center gap-2.5 px-5 pt-[max(1rem,env(safe-area-inset-top))]">
            {closeButton}
            {readText(phase.reading) && (
              <span className="min-w-0 truncate rounded-full bg-black/55 px-4 py-2 text-[13px] font-extrabold">
                {t('posterScan.read', { text: readText(phase.reading) })}
              </span>
            )}
          </div>
          <div className="relative mt-auto space-y-4 rounded-t-[2rem] bg-[#1a1a1a] px-5 pb-[max(2rem,env(safe-area-inset-bottom))] pt-3">
            <div className="mx-auto h-[5px] w-10 rounded-full bg-[#3a3a3a]" />
            <div>
              <h2 className="text-[26px] font-black leading-none tracking-[-0.045em]">{t('posterScan.which')}</h2>
              <p className="mt-2 text-[13.5px] font-medium leading-relaxed text-stone-400">{t('posterScan.whichHint')}</p>
            </div>
            <div className="space-y-2">
              {phase.ranked.map((ranked, index) =>
                filmRow(ranked.candidate, { nowShowing: ranked.nowShowing, highlight: index === 0 })
              )}
            </div>
            <button
              type="button"
              onClick={() => openSearch('manual', phase.reading)}
              className="flex h-[52px] w-full items-center justify-center rounded-full bg-[#2a2a2a] text-[15px] font-extrabold text-stone-100"
            >
              {t('posterScan.none')}
            </button>
          </div>
        </div>
      )}

      {phase.kind === 'search' && searchCopy && (
        <div className="flex flex-1 flex-col overflow-y-auto px-5 pb-[max(2rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))]">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-[0.2em] text-stone-400">{t('posterScan.title')}</span>
            {closeButton}
          </div>
          {phase.reason !== 'manual' && (
            <div className="mt-5 flex items-start gap-3.5">
              {photo && (
                <span className="h-[104px] w-[70px] shrink-0 overflow-hidden rounded-xl bg-[#222]">
                  <img src={photo} alt="" className="h-full w-full object-cover opacity-70" />
                </span>
              )}
              <div className="min-w-0 space-y-1.5">
                <h2 className="text-[21px] font-black leading-tight tracking-[-0.04em]">{searchCopy[0]}</h2>
                <p className="text-[13px] font-medium leading-relaxed text-stone-400">{searchCopy[1]}</p>
              </div>
            </div>
          )}
          <label htmlFor="poster-scan-query" className="mt-7 text-[10px] font-black uppercase tracking-[0.2em] text-stone-400">
            {phase.reason === 'manual' ? t('posterScan.searchTitle') : t('posterScan.searchLabel')}
          </label>
          <div className="mt-2.5 flex h-[52px] items-center gap-2.5 rounded-[18px] bg-[#1b1b1b] px-3.5 ring-[1.5px] ring-forest focus-within:ring-bitter-lime">
            <Search size={19} className="shrink-0 text-stone-500" aria-hidden="true" />
            <input
              id="poster-scan-query"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              autoFocus={phase.reason === 'manual'}
              autoComplete="off"
              enterKeyHint="search"
              className="min-w-0 flex-1 bg-transparent text-[15px] font-bold text-white outline-none placeholder:text-stone-600"
              placeholder={t('posterScan.searchPlaceholder')}
            />
            {searching && <Loader2 size={17} className="shrink-0 animate-spin text-stone-500" aria-hidden="true" />}
          </div>
          {phase.reading && readText(phase.reading) && query === readText(phase.reading) && (
            <p className="mt-2 text-[11.5px] font-semibold text-stone-500">{t('posterScan.prefilled')}</p>
          )}
          <div className="mt-4 space-y-2" aria-live="polite">
            {results.map((candidate) => filmRow(candidate))}
            {!searching && query.trim().length >= 2 && results.length === 0 && (
              <p className="py-3 text-center text-sm font-semibold text-stone-500">{t('posterScan.noResults')}</p>
            )}
          </div>
          <div className="mt-auto pt-6">
            <button
              type="button"
              onClick={retake}
              className="flex h-[52px] w-full items-center justify-center gap-2 rounded-full bg-bitter-lime text-[15px] font-extrabold text-charcoal"
            >
              {t('posterScan.retake')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
