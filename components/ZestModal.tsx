/**
 * Zest, l'agent de l'application : on lui parle, il prépare, on valide.
 *
 * Quatre choses à dire : noter un film vu, le mettre dans sa liste, ajouter
 * une séance au calendrier, scanner une affiche. Le serveur (`zest`) transcrit
 * et comprend ; le film vient de TMDB ; RIEN n'est enregistré ici sans un
 * geste de validation :
 * - une note ouvre la grille de notation habituelle, déjà remplie (même
 *   enregistrement que d'habitude, donc bibliothèque, espaces et synchro
 *   inchangés ; le critère du genre et ce qui n'a pas été dit restent à noter) ;
 * - la liste passe par l'ajout rapide existant ;
 * - la séance par `createScreening`, comme le calendrier.
 *
 * Au premier appui, trois pages expliquent à quoi sert Zest, comment s'en
 * servir et quoi lui dire (maquette validée le 2026-12-08).
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarDays,
  Check,
  ChevronRight,
  Keyboard,
  Loader2,
  Mic,
  Plus,
  ScanLine,
  Search,
  Send,
  X,
} from 'lucide-react';
import type { CinemaScreeningInput, Movie } from '../types';
import { useLanguage } from '../contexts/LanguageContext';
import { useDialog } from '../utils/useDialog';
import { haptics } from '../utils/haptics';
import { tmdbImage } from '../utils/tmdbImage';
import { getMovieDisplayRating } from '../utils/movieDisplay';
import { formatScore } from '../utils/guidedReview';
import { searchPosterFilms } from '../services/posterScan';
import { canDictate, DictationError, startRecording, type Recording } from '../services/voiceReview';
import {
  askZestAudio,
  askZestText,
  findZestFilm,
  zestTerms,
  ZestError,
  type ZestCommand,
} from '../services/zest';
import {
  averageOf,
  matchCinema,
  noteRows,
  pendingRows,
  resolveWhen,
  scaleSuggestion,
  startsAtOf,
  toHalf,
  type NoteRow,
  type ZestFamily,
} from '../utils/zestCommand';
import type { PosterCandidate, RankedCandidate } from '../utils/posterMatch';
import type { ZestPrefill } from './AddMovieModal';

export const ZEST_INTRO_KEY = 'bitter.zest.introSeen';

const readIntroSeen = () => {
  try {
    return localStorage.getItem(ZEST_INTRO_KEY) === '1';
  } catch {
    return true;
  }
};
const markIntroSeen = () => {
  try {
    localStorage.setItem(ZEST_INTRO_KEY, '1');
  } catch {
    /* mode privé : l'intro reviendra, rien de grave */
  }
};

interface Props {
  movies: Movie[];
  /** Salles suivies et retenues : la salle dite y est rapprochée. */
  knownCinemas: string[];
  onClose: () => void;
  /** Ouvre la grille de notation habituelle, remplie. */
  onRate: (prefill: ZestPrefill) => void;
  onWatchlist: (tmdbId: number) => Promise<boolean>;
  onSeance: (input: CinemaScreeningInput) => Promise<boolean>;
  onScan: () => void;
}

/** Un film tel que Zest l'affiche. */
interface ZFilm {
  id: number;
  title: string;
  year: string;
  director?: string;
  poster?: string;
  nowShowing?: boolean;
}

type Goal = 'rate' | 'watchlist' | 'seance';

type Phase =
  | { kind: 'intro'; page: 0 | 1 | 2 }
  | { kind: 'listen' }
  | { kind: 'type' }
  | { kind: 'think'; step: 'heard' | 'film'; heard: string }
  | { kind: 'lost'; heard: string; message: string }
  | { kind: 'pick'; heard: string; command: ZestCommand; ranked: RankedCandidate[] }
  | { kind: 'search'; heard: string; command: ZestCommand; reason: 'notFound' | 'manual' }
  | { kind: 'rate'; heard: string; command: ZestCommand; film: ZFilm; others: RankedCandidate[] }
  | { kind: 'watchlist'; heard: string; command: ZestCommand; film: ZFilm; others: RankedCandidate[] }
  | { kind: 'seance'; heard: string; command: ZestCommand; film: ZFilm; others: RankedCandidate[] };

const goalOf = (command: ZestCommand): Goal =>
  command.intent === 'watchlist' || command.intent === 'seance' ? command.intent : 'rate';

const yearOf = (candidate: PosterCandidate) => candidate.releaseDate?.slice(0, 4) ?? '';

/** « **gras** » des textes traduits, sans HTML dans les traductions. */
function Rich({ text }: { text: string }) {
  return (
    <>
      {text.split('**').map((part, i) =>
        i % 2 ? (
          <b key={i} className="font-extrabold text-stone-100">
            {part}
          </b>
        ) : (
          <React.Fragment key={i}>{part}</React.Fragment>
        )
      )}
    </>
  );
}

const WaveIcon = ({ size = 19 }: { size?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" aria-hidden="true">
    <path d="M4 10v4M8 7v10M12 4v16M16 7v10M20 10v4" />
  </svg>
);

export default function ZestModal({ movies, knownCinemas, onClose, onRate, onWatchlist, onSeance, onScan }: Props) {
  const { t, language } = useLanguage();
  const dialog = useDialog(onClose, t('zest.open'));
  const dictation = useMemo(() => canDictate(), []);
  const [phase, setPhase] = useState<Phase>(() =>
    readIntroSeen() ? { kind: dictation ? 'listen' : 'type' } : { kind: 'intro', page: 0 }
  );
  const runId = useRef(0);
  useEffect(() => () => {
    runId.current += 1;
  }, []);

  // ── Films de la collection : affiches pour l'intro, pastilles « Déjà vu » ─
  const collection = useMemo(() => {
    const byId = new Map<number, Movie>();
    for (const m of movies) {
      if (m.tmdbId == null || (m.mediaType ?? 'movie') !== 'movie' || m.seasonNumber != null) continue;
      byId.set(m.tmdbId, m);
    }
    return byId;
  }, [movies]);
  const introPosters = useMemo(
    () =>
      movies
        .filter((m) => (m.mediaType ?? 'movie') === 'movie' && m.posterUrl && m.status === 'watched')
        .sort((a, b) => (b.dateWatched ?? 0) - (a.dateWatched ?? 0))
        .slice(0, 3),
    [movies]
  );
  /** Les exemples parlent de tes films : les titres courts d'abord, ils tiennent dans les cartes. */
  const introExamples = useMemo(() => {
    const films = movies
      .filter((m) => (m.mediaType ?? 'movie') === 'movie' && m.posterUrl && m.title.length <= 18)
      .slice(0, 40)
      .sort((a, b) => a.title.length - b.title.length)
      .slice(0, 2)
      .map((m) => ({ title: m.title, poster: m.posterUrl as string }));
    const fallback = [{ title: 'Babylon', poster: '' }, { title: 'Hunger Games', poster: '' }];
    return [films[0] ?? fallback[0], films[1] ?? films[0] ?? fallback[1]];
  }, [movies]);
  const terms = useMemo(() => zestTerms(movies, knownCinemas), [movies, knownCinemas]);

  const toFilm = (candidate: PosterCandidate, nowShowing?: boolean): ZFilm => {
    const known = collection.get(candidate.id);
    return {
      id: candidate.id,
      title: candidate.title || known?.title || '',
      year: yearOf(candidate) || (known?.year ? String(known.year) : ''),
      director: candidate.directors?.[0] || (known?.director && known.director !== 'Inconnu' ? known.director : undefined),
      poster: tmdbImage(candidate.posterPath, 'w342') || known?.posterUrl || undefined,
      nowShowing,
    };
  };

  // ── Comprendre une phrase, puis trouver le film ──────────────────────────
  const understood = async (id: number, heard: string, command: ZestCommand | undefined) => {
    if (!command || command.intent === 'unknown' || !heard) {
      haptics.error();
      setPhase({ kind: 'lost', heard, message: heard ? t('zest.notUnderstood') : t('zest.nothingHeard') });
      return;
    }
    if (command.intent === 'scan') {
      onScan();
      return;
    }
    setPhase({ kind: 'think', step: 'film', heard });
    const match = await findZestFilm(command, movies);
    if (id !== runId.current) return;
    const [first, ...rest] = match.ranked;
    if (!first) {
      setPhase({ kind: 'search', heard, command, reason: 'notFound' });
      return;
    }
    if (!match.confident) {
      setPhase({ kind: 'pick', heard, command, ranked: match.ranked });
      return;
    }
    haptics.success();
    showGoal(heard, command, toFilm(first.candidate, first.nowShowing), rest);
  };

  const showGoal = (heard: string, command: ZestCommand, film: ZFilm, others: RankedCandidate[]) => {
    const goal = goalOf(command);
    setPhase({ kind: goal, heard, command, film, others });
  };

  const failWith = (caught: unknown) => {
    haptics.error();
    const message =
      caught instanceof DictationError
        ? caught.code === 'denied'
          ? t('zest.micDenied')
          : caught.code === 'no_mic'
            ? t('zest.noMic')
            : t('zest.failed')
        : caught instanceof ZestError && caught.message && caught.message !== caught.code
          ? caught.message
          : t('zest.failed');
    setPhase({ kind: 'lost', heard: '', message });
  };

  // ── Écoute ───────────────────────────────────────────────────────────────
  const recording = useRef<Recording | null>(null);
  const [micReady, setMicReady] = useState(false);
  const [levels, setLevels] = useState<number[]>(() => Array(14).fill(0));
  const [elapsed, setElapsed] = useState(0);
  const listening = phase.kind === 'listen';

  const finishListening = async () => {
    const rec = recording.current;
    recording.current = null;
    if (!rec) return;
    const id = ++runId.current;
    haptics.soft();
    setPhase({ kind: 'think', step: 'heard', heard: '' });
    try {
      const audio = await rec.stop();
      if (!audio) {
        setPhase({ kind: 'lost', heard: '', message: t('zest.nothingHeard') });
        return;
      }
      const reply = await askZestAudio(audio, terms);
      if (id !== runId.current) return;
      await understood(id, reply.heard, reply.command);
    } catch (caught) {
      if (id === runId.current) failWith(caught);
    }
  };
  const finishRef = useRef(finishListening);
  finishRef.current = finishListening;

  useEffect(() => {
    if (!listening) return;
    let alive = true;
    let frame = 0;
    const started = Date.now();
    setMicReady(false);
    setElapsed(0);
    startRecording(() => void finishRef.current())
      .then((rec) => {
        if (!alive) {
          rec.cancel();
          return;
        }
        recording.current = rec;
        setMicReady(true);
        const tick = () => {
          if (!alive) return;
          const level = rec.level();
          setLevels((prev) => [...prev.slice(1), level]);
          setElapsed(Math.floor((Date.now() - started) / 1000));
          frame = window.setTimeout(tick, 90);
        };
        tick();
      })
      .catch((caught) => {
        if (alive) failWith(caught);
      });
    return () => {
      alive = false;
      window.clearTimeout(frame);
      // Quitter l'écoute autrement que par « J'ai fini » abandonne le vocal.
      if (recording.current) {
        recording.current.cancel();
        recording.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listening]);

  // ── Saisie au clavier ────────────────────────────────────────────────────
  const [typed, setTyped] = useState('');
  const sendTyped = async () => {
    const text = typed.trim();
    if (!text) return;
    const id = ++runId.current;
    setPhase({ kind: 'think', step: 'heard', heard: text });
    try {
      const reply = await askZestText(text);
      if (id !== runId.current) return;
      await understood(id, reply.heard || text, reply.command);
    } catch (caught) {
      if (id === runId.current) failWith(caught);
    }
  };

  // ── Recherche manuelle du film ───────────────────────────────────────────
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PosterCandidate[]>([]);
  const [searching, setSearching] = useState(false);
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
    }, 350);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [query, inSearch]);

  const openSearch = (heard: string, command: ZestCommand, reason: 'notFound' | 'manual') => {
    setQuery(command.title);
    setResults([]);
    setPhase({ kind: 'search', heard, command, reason });
  };

  const restart = () => {
    runId.current += 1;
    setTyped('');
    setPhase({ kind: dictation ? 'listen' : 'type' });
  };

  // ── Rendu ────────────────────────────────────────────────────────────────
  const closeButton = (
    <button
      type="button"
      onClick={onClose}
      aria-label={t('zest.close')}
      className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#1f1f1f] text-stone-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bitter-lime"
    >
      <X size={18} />
    </button>
  );

  const topBar = (label: string, lime = true) => (
    <div className="flex h-11 items-center justify-between">
      <p className={`text-[10px] font-black uppercase tracking-[0.2em] ${lime ? 'text-bitter-lime' : 'text-stone-400'}`}>{label}</p>
      {closeButton}
    </div>
  );

  const filmBadge = (id: number, nowShowing?: boolean) => {
    const known = collection.get(id);
    if (known?.status === 'watched') {
      const score = getMovieDisplayRating(known);
      return (
        <span className="shrink-0 rounded-md bg-[#2a2a2a] px-2 py-1 text-[10px] font-black uppercase tracking-[0.1em] text-stone-300">
          {score > 0 ? t('zest.seen', { score: formatScore(score, language) }) : t('zest.alreadySeen')}
        </span>
      );
    }
    if (known) {
      return (
        <span className="shrink-0 rounded-md bg-[#2a2a2a] px-2 py-1 text-[10px] font-black uppercase tracking-[0.1em] text-stone-300">
          {t('zest.inList')}
        </span>
      );
    }
    if (nowShowing) {
      return (
        <span className="shrink-0 rounded-md bg-bitter-lime px-2 py-1 text-[10px] font-black uppercase tracking-[0.1em] text-charcoal">
          {t('zest.nowShowing')}
        </span>
      );
    }
    return <ChevronRight size={18} className="shrink-0 text-stone-500" aria-hidden="true" />;
  };

  const filmRow = (film: ZFilm, onPick: () => void, highlight = false) => (
    <button
      key={film.id}
      type="button"
      onClick={onPick}
      className={`flex w-full items-center gap-3 rounded-[1.4rem] bg-[#1f1f1f] p-2.5 text-left transition active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bitter-lime ${
        highlight ? 'ring-[1.5px] ring-bitter-lime' : ''
      }`}
    >
      <span className="h-16 w-11 shrink-0 overflow-hidden rounded-[10px] bg-[#2a2a2a]">
        {film.poster ? (
          <img src={film.poster} alt="" className="h-full w-full object-cover" loading="lazy" />
        ) : (
          <span className="grid h-full w-full place-items-center text-[10px] font-black text-stone-500">{film.year}</span>
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 block text-[15px] font-black leading-tight tracking-[-0.02em] text-white">{film.title}</span>
        <span className="mt-1 block truncate text-xs font-semibold text-stone-400">
          {[film.year, film.director].filter(Boolean).join(' · ')}
        </span>
      </span>
      {filmBadge(film.id, film.nowShowing)}
    </button>
  );

  const filmCard = (film: ZFilm, onChange: () => void, right?: React.ReactNode) => (
    <div className="flex items-center gap-3 rounded-[1.4rem] bg-[#1f1f1f] p-2.5">
      <span className="h-16 w-11 shrink-0 overflow-hidden rounded-[10px] bg-[#2a2a2a]">
        {film.poster && <img src={film.poster} alt="" className="h-full w-full object-cover" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 block text-[15px] font-black leading-tight tracking-[-0.02em]">{film.title}</span>
        <span className="mt-1 block truncate text-xs font-semibold text-stone-400">
          {[film.year, film.director].filter(Boolean).join(' · ')}
        </span>
      </span>
      {right ?? (
        <button
          type="button"
          onClick={onChange}
          className="shrink-0 rounded-full bg-[#2a2a2a] px-3.5 py-2 text-xs font-extrabold text-stone-100"
        >
          {t('zest.change')}
        </button>
      )}
    </div>
  );

  const said = (heard: string) =>
    heard ? <p className="mt-2 text-[14px] font-semibold italic leading-snug text-stone-400">« {heard} »</p> : null;

  const primaryButton = (label: string, onClick: () => void, disabled = false, icon?: React.ReactNode) => (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="flex h-[56px] w-full items-center justify-center gap-2 rounded-full bg-bitter-lime text-[15.5px] font-extrabold text-charcoal transition active:scale-[0.99] disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
    >
      {icon}
      {label}
    </button>
  );
  const secondaryButton = (label: string, onClick: () => void, icon?: React.ReactNode) => (
    <button
      type="button"
      onClick={onClick}
      className="flex h-[52px] w-full items-center justify-center gap-2 rounded-full bg-[#2a2a2a] text-[15px] font-extrabold text-stone-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bitter-lime"
    >
      {icon}
      {label}
    </button>
  );

  const shell = 'fixed inset-0 z-[100] flex flex-col overflow-hidden bg-[#121212] text-white';
  const pad = 'px-5 pb-[max(2rem,env(safe-area-inset-bottom))] pt-[max(0.75rem,env(safe-area-inset-top))]';

  return (
    <div {...dialog.props} className={shell}>
      {phase.kind === 'intro' && (
        <ZestIntro
          page={phase.page}
          posters={introPosters.map((m) => m.posterUrl as string)}
          examples={introExamples}
          onPage={(page) => setPhase({ kind: 'intro', page })}
          onDone={() => {
            markIntroSeen();
            haptics.soft();
            setPhase({ kind: dictation ? 'listen' : 'type' });
          }}
          onClose={onClose}
        />
      )}

      {phase.kind === 'listen' && (
        <div className={`flex flex-1 flex-col ${pad}`}>
          {topBar(t('zest.listening'))}
          <p className="mt-12 text-[30px] font-black leading-[1.12] tracking-[-0.05em]">
            {micReady ? t('zest.listenTitle') : t('zest.starting')}
          </p>
          <div className="mt-8 flex h-14 items-center gap-[5px]" aria-hidden="true">
            {levels.map((level, i) => (
              <i
                key={i}
                className={`block w-[5px] rounded-[3px] transition-[height] duration-100 ${level > 0.25 ? 'bg-bitter-lime' : level > 0.05 ? 'bg-forest' : 'bg-[#2a2a2a]'}`}
                style={{ height: `${Math.max(8, Math.round(level * 56))}px` }}
              />
            ))}
            <span className="ml-auto text-[13px] font-extrabold tabular-nums text-stone-500">
              {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, '0')}
            </span>
          </div>
          <div className="mt-auto space-y-2.5">
            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-stone-400">{t('zest.examples')}</p>
            <p className="text-[14px] font-semibold leading-snug text-stone-300">{t('zest.ex.rate')}</p>
            <p className="text-[14px] font-semibold leading-snug text-stone-300">{t('zest.ex.seance')}</p>
            <p className="text-[14px] font-semibold leading-snug text-stone-300">{t('zest.ex.list')}</p>
          </div>
          <div className="mt-8 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setPhase({ kind: 'type' })}
              aria-label={t('zest.typeInstead')}
              className="grid h-[52px] w-[52px] place-items-center rounded-full bg-[#1f1f1f] text-stone-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bitter-lime"
            >
              <Keyboard size={21} />
            </button>
            <button
              type="button"
              onClick={() => void finishListening()}
              disabled={!micReady}
              aria-label={t('zest.stop')}
              className="grid h-[84px] w-[84px] place-items-center rounded-full bg-bitter-lime shadow-[0_0_0_8px_rgba(217,255,0,0.12)] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <span className="h-[26px] w-[26px] rounded-[7px] bg-charcoal" />
            </button>
            <button
              type="button"
              onClick={onScan}
              aria-label={t('zest.scan')}
              className="grid h-[52px] w-[52px] place-items-center rounded-full bg-[#1f1f1f] text-stone-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bitter-lime"
            >
              <ScanLine size={21} />
            </button>
          </div>
          <p className="mt-3 text-center text-xs font-bold text-stone-500">{t('zest.listenFoot')}</p>
        </div>
      )}

      {phase.kind === 'type' && (
        <div className={`flex flex-1 flex-col ${pad}`}>
          {topBar('Zest')}
          <label htmlFor="zest-typed" className="mt-10 text-[24px] font-black leading-tight tracking-[-0.04em]">
            {t('zest.typeLabel')}
          </label>
          <textarea
            id="zest-typed"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                void sendTyped();
              }
            }}
            autoFocus
            rows={3}
            maxLength={600}
            enterKeyHint="send"
            placeholder={t('zest.typePlaceholder')}
            className="mt-4 w-full resize-none rounded-[18px] bg-[#1b1b1b] px-4 py-3.5 text-[16px] font-bold leading-snug text-white outline-none ring-[1.5px] ring-forest placeholder:text-stone-600 focus:ring-bitter-lime"
          />
          <div className="mt-3 space-y-2">
            <p className="text-[13px] font-semibold text-stone-500">{t('zest.ex.seance')}</p>
          </div>
          <div className="mt-auto space-y-2.5 pt-6">
            {primaryButton(t('zest.send'), () => void sendTyped(), !typed.trim(), <Send size={18} />)}
            {dictation && secondaryButton(t('zest.speakInstead'), () => setPhase({ kind: 'listen' }), <Mic size={18} />)}
          </div>
        </div>
      )}

      {phase.kind === 'think' && (
        <div className={`flex flex-1 flex-col ${pad}`}>
          {topBar('Zest')}
          {phase.heard && (
            <>
              <p className="mt-12 text-[10px] font-black uppercase tracking-[0.2em] text-stone-400">{t('zest.heard')}</p>
              <p className="mt-2.5 text-[24px] font-black leading-[1.15] tracking-[-0.04em]">« {phase.heard} »</p>
            </>
          )}
          <div className="flex flex-1 flex-col items-center justify-center gap-4" role="status">
            <Loader2 size={34} className="animate-spin text-bitter-lime" aria-hidden="true" />
            <p className="text-sm font-bold text-stone-400">{phase.step === 'heard' ? t('zest.thinking') : t('zest.finding')}</p>
          </div>
        </div>
      )}

      {phase.kind === 'lost' && (
        <div className={`flex flex-1 flex-col ${pad}`}>
          {topBar('Zest', false)}
          {phase.heard && (
            <>
              <p className="mt-12 text-[10px] font-black uppercase tracking-[0.2em] text-stone-400">{t('zest.heard')}</p>
              <p className="mt-2.5 text-[22px] font-extrabold leading-tight tracking-[-0.03em] text-stone-500">« {phase.heard} »</p>
            </>
          )}
          <div className={`${phase.heard ? 'mt-8' : 'mt-14'} space-y-2 rounded-[1.4rem] bg-[#1f1f1f] p-[18px]`} role="alert">
            <p className="text-[19px] font-black leading-tight tracking-[-0.035em]">{phase.message}</p>
            {phase.message === t('zest.notUnderstood') && (
              <>
                <p className="text-[13.5px] font-medium leading-relaxed text-stone-400">{t('zest.notUnderstoodHint')}</p>
                <p className="text-[14px] font-bold text-bitter-lime">{t('zest.notUnderstoodEx')}</p>
              </>
            )}
          </div>
          <div className="mt-auto space-y-2.5 pt-6">
            {dictation && primaryButton(t('zest.retry'), restart, false, <WaveIcon />)}
            {dictation
              ? secondaryButton(t('zest.typeInstead'), () => setPhase({ kind: 'type' }))
              : primaryButton(t('zest.retry'), () => setPhase({ kind: 'type' }))}
          </div>
        </div>
      )}

      {phase.kind === 'pick' && (
        <div className="relative flex flex-1 flex-col">
          <div className="px-6 pt-[max(1rem,env(safe-area-inset-top))]">
            <div className="flex justify-end">{closeButton}</div>
            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-bitter-lime">{t('zest.heard')}</p>
            <p className="mt-3 text-[22px] font-black leading-[1.15] tracking-[-0.04em]">« {phase.heard} »</p>
          </div>
          <div className="mt-auto max-h-[78%] space-y-4 overflow-y-auto rounded-t-[2rem] bg-[#1a1a1a] px-5 pb-[max(2rem,env(safe-area-inset-bottom))] pt-3">
            <div className="mx-auto h-[5px] w-10 rounded-full bg-[#3a3a3a]" />
            <div>
              <h2 className="text-[26px] font-black leading-none tracking-[-0.045em]">{t('zest.which', { title: phase.command.title })}</h2>
              <p className="mt-2 text-[13.5px] font-medium leading-relaxed text-stone-400">
                {goalOf(phase.command) === 'rate' ? t('zest.whichRate') : t('zest.whichOther')}
              </p>
            </div>
            <div className="space-y-2">
              {phase.ranked.slice(0, 4).map((r, index) => {
                const film = toFilm(r.candidate, r.nowShowing);
                const others = phase.ranked.filter((o) => o.candidate.id !== r.candidate.id);
                return filmRow(film, () => {
                  haptics.soft();
                  showGoal(phase.heard, phase.command, film, others);
                }, index === 0);
              })}
            </div>
            {phase.command.rewatch && goalOf(phase.command) === 'rate' && (
              <p className="text-xs font-semibold leading-relaxed text-stone-500">{t('zest.rewatchHint')}</p>
            )}
            {secondaryButton(t('zest.none'), () => openSearch(phase.heard, phase.command, 'manual'))}
          </div>
        </div>
      )}

      {phase.kind === 'search' && (
        <div className={`flex flex-1 flex-col overflow-y-auto ${pad}`}>
          {topBar(t('zest.searchTitle'), false)}
          {phase.reason === 'notFound' && (
            <div className="mt-4 space-y-1.5">
              <h2 className="text-[21px] font-black leading-tight tracking-[-0.04em]">{t('zest.notFound', { title: phase.command.title })}</h2>
              <p className="text-[13px] font-medium leading-relaxed text-stone-400">{t('zest.notFoundHint')}</p>
            </div>
          )}
          <div className="mt-5 flex h-[52px] items-center gap-2.5 rounded-[18px] bg-[#1b1b1b] px-3.5 ring-[1.5px] ring-forest focus-within:ring-bitter-lime">
            <Search size={19} className="shrink-0 text-stone-500" aria-hidden="true" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              aria-label={t('zest.searchTitle')}
              autoComplete="off"
              enterKeyHint="search"
              className="min-w-0 flex-1 bg-transparent text-[15px] font-bold text-white outline-none placeholder:text-stone-600"
              placeholder={t('zest.searchPlaceholder')}
            />
            {searching && <Loader2 size={17} className="shrink-0 animate-spin text-stone-500" aria-hidden="true" />}
          </div>
          <div className="mt-4 space-y-2" aria-live="polite">
            {results.map((candidate) => {
              const film = toFilm(candidate);
              return filmRow(film, () => {
                haptics.soft();
                showGoal(phase.heard, phase.command, film, []);
              });
            })}
            {!searching && query.trim().length >= 2 && results.length === 0 && (
              <p className="py-3 text-center text-sm font-semibold text-stone-500">{t('zest.noResults')}</p>
            )}
          </div>
          <div className="mt-auto pt-6">{secondaryButton(t('zest.retry'), restart, <WaveIcon />)}</div>
        </div>
      )}

      {phase.kind === 'rate' && (
        <ZestRate
          filmKey={phase.film.id}
          heard={phase.heard}
          command={phase.command}
          film={phase.film}
          topBar={topBar}
          said={said}
          filmCard={filmCard}
          primaryButton={primaryButton}
          onChange={() => setPhase({ kind: 'pick', heard: phase.heard, command: phase.command, ranked: phase.others.length ? phase.others : [] })}
          onSearch={() => openSearch(phase.heard, phase.command, 'manual')}
          hasOthers={phase.others.length > 0}
          onValidate={(prefill) => {
            haptics.success();
            onRate({ ...prefill, tmdbId: phase.film.id });
          }}
        />
      )}

      {phase.kind === 'watchlist' && (
        <ZestWatchlist
          film={phase.film}
          heard={phase.heard}
          status={collection.get(phase.film.id)?.status}
          topBar={topBar}
          said={said}
          primaryButton={primaryButton}
          secondaryButton={secondaryButton}
          onChange={() =>
            phase.others.length
              ? setPhase({ kind: 'pick', heard: phase.heard, command: phase.command, ranked: phase.others })
              : openSearch(phase.heard, phase.command, 'manual')
          }
          onAdd={async () => {
            const ok = await onWatchlist(phase.film.id);
            if (ok) onClose();
            return ok;
          }}
        />
      )}

      {phase.kind === 'seance' && (
        <ZestSeance
          filmKey={phase.film.id}
          film={phase.film}
          heard={phase.heard}
          command={phase.command}
          othersCount={phase.others.length}
          knownCinemas={knownCinemas}
          topBar={topBar}
          said={said}
          primaryButton={primaryButton}
          onOthers={() =>
            phase.others.length
              ? setPhase({ kind: 'pick', heard: phase.heard, command: phase.command, ranked: phase.others })
              : openSearch(phase.heard, phase.command, 'manual')
          }
          onSave={async (input) => {
            const ok = await onSeance(input);
            if (ok) onClose();
            return ok;
          }}
        />
      )}
    </div>
  );
}

// ── Les trois pages de présentation ────────────────────────────────────────

function ZestIntro({
  page,
  posters,
  examples,
  onPage,
  onDone,
  onClose,
}: {
  page: 0 | 1 | 2;
  posters: string[];
  examples: { title: string; poster: string }[];
  onPage: (page: 0 | 1 | 2) => void;
  onDone: () => void;
  onClose: () => void;
}) {
  const { t } = useLanguage();
  const [p0, p1, p2] = [posters[0], posters[1] ?? posters[0], posters[2] ?? posters[0]];
  const backdrop = [p0, p1, p2][page];
  const [ex1, ex2] = examples;
  const glass =
    'absolute flex h-[42px] items-center gap-2 whitespace-nowrap rounded-full border border-white/10 bg-[#121212]/80 pl-2 pr-[15px] text-[13.5px] font-extrabold shadow-[0_10px_24px_rgba(0,0,0,0.4)] backdrop-blur-md';
  const poster = 'absolute overflow-hidden rounded-3xl bg-[#222] shadow-[0_24px_50px_rgba(0,0,0,0.55)]';
  const card =
    'absolute flex flex-col gap-2.5 rounded-3xl border border-white/[0.08] bg-[#1b1b1b] p-3.5 shadow-[0_22px_44px_rgba(0,0,0,0.55)]';
  const num = 'grid h-7 w-7 shrink-0 place-items-center rounded-full bg-bitter-lime text-sm font-black text-charcoal';
  const img = (src?: string) => (src ? <img src={src} alt="" className="h-full w-full object-cover" /> : null);

  return (
    <div className="relative flex flex-1 flex-col">
      <div aria-hidden="true" className="absolute inset-x-0 top-0 h-[72%] overflow-hidden">
        {backdrop && <img src={backdrop} alt="" className="h-full w-full scale-[1.4] object-cover opacity-55 blur-[42px] saturate-[1.2]" />}
        <i className="absolute inset-0 bg-gradient-to-b from-[#121212]/15 via-[#121212]/55 to-[#121212]" />
      </div>

      <div className="relative z-[2] flex items-center justify-between px-5 pt-[max(1rem,env(safe-area-inset-top))]">
        <span className="text-[22px] font-black tracking-[-0.06em] text-bitter-lime">Zest</span>
        {page < 2 ? (
          <button
            type="button"
            onClick={() => onPage(2)}
            className="h-[34px] rounded-full border border-white/10 bg-[#121212]/60 px-3.5 text-xs font-extrabold uppercase tracking-[0.06em] text-stone-300"
          >
            {t('zest.intro.skip')}
          </button>
        ) : (
          <button type="button" onClick={onClose} aria-label={t('zest.close')} className="grid h-[34px] w-[34px] place-items-center rounded-full border border-white/10 bg-[#121212]/60 text-stone-300">
            <X size={16} />
          </button>
        )}
      </div>

      {/* Le visuel de chaque page, sur un plan de 390 de large. */}
      <div aria-hidden="true" className="relative mx-auto h-[360px] w-[390px] max-w-full shrink-0">
        {page === 0 && (
          <>
            <div className={poster} style={{ left: 22, top: 50, width: 150, height: 222, transform: 'rotate(-10deg)', opacity: 0.85 }}>{img(p1)}</div>
            <div className={poster} style={{ left: 218, top: 30, width: 150, height: 222, transform: 'rotate(9deg)', opacity: 0.85 }}>{img(p2)}</div>
            <div className={poster} style={{ left: 100, top: 20, width: 190, height: 282, transform: 'rotate(-2deg)' }}>{img(p0)}</div>
            <span className={glass} style={{ left: 196, top: 76 }}>
              <span className="grid h-7 w-7 place-items-center rounded-full bg-bitter-lime text-charcoal"><Check size={15} strokeWidth={3} /></span>
              {t('zest.intro.g1')}
            </span>
            <span className={glass} style={{ left: 14, top: 198 }}>
              <span className="grid h-7 w-7 place-items-center rounded-full bg-forest text-bitter-lime"><CalendarDays size={15} /></span>
              {t('zest.intro.g2')}
            </span>
            <span className={glass} style={{ left: 136, top: 300 }}>
              <span className="grid h-7 w-7 place-items-center rounded-full bg-[#2a2a2a] text-bitter-lime"><ScanLine size={15} /></span>
              {t('zest.intro.g3')}
            </span>
          </>
        )}
        {page === 1 && (
          <>
            <div className={card} style={{ left: 14, top: 26, width: 178, height: 186, transform: 'rotate(-6deg)' }}>
              <span className={num}>1</span>
              <div className="mt-1 flex items-center gap-2.5">
                <span className="text-xl font-black tracking-[-0.05em]">Films</span>
                <span className="ml-auto grid h-9 w-9 place-items-center rounded-full bg-bitter-lime text-charcoal shadow-[0_0_0_2px_#D9FF00,0_0_0_7px_rgba(217,255,0,0.18)]"><WaveIcon size={18} /></span>
              </div>
              <div className="flex items-center gap-2">
                <span className="grid h-[30px] w-[30px] shrink-0 place-items-center rounded-full bg-forest text-white"><Plus size={16} /></span>
                <span className="text-[11px] font-bold leading-tight text-stone-500">{t('zest.intro.s1b')}</span>
              </div>
              <p className="mt-auto text-[15px] font-black tracking-[-0.03em]">{t('zest.intro.s1')}</p>
            </div>
            <div className={card} style={{ left: 198, top: 8, width: 178, height: 186, transform: 'rotate(6deg)' }}>
              <span className={num}>2</span>
              <div className="flex h-7 items-center gap-1">
                {[10, 20, 28, 16, 24, 12, 8].map((h, i) => (
                  <i key={i} className={`block w-1 rounded-sm ${i > 0 && i < 5 ? 'bg-bitter-lime' : 'bg-forest'}`} style={{ height: h }} />
                ))}
              </div>
              <p className="text-[12.5px] font-bold leading-snug text-stone-200">{t('zest.intro.s2q', { title: ex1.title })}</p>
              <p className="mt-auto text-[15px] font-black tracking-[-0.03em]">{t('zest.intro.s2')}</p>
            </div>
            <div className={card} style={{ left: 96, top: 200, width: 198, height: 156, transform: 'rotate(-2deg)', borderColor: 'rgba(217,255,0,0.4)' }}>
              <span className={num}>3</span>
              <div className="flex items-center gap-2.5">
                <span className="h-[46px] w-8 shrink-0 overflow-hidden rounded-lg bg-[#2a2a2a]">{img(ex1.poster)}</span>
                <span className="text-[12.5px] font-extrabold leading-snug">
                  {t('zest.crit.image')} <span className="text-bitter-lime">9</span> · {t('zest.crit.sound').split(' ')[0]} <span className="text-bitter-lime">9</span>
                  <br />
                  <span className="font-bold text-stone-500">{t('zest.crit.scenario')} 5</span>
                </span>
              </div>
              <span className="flex h-[30px] items-center justify-center rounded-full bg-bitter-lime text-xs font-black text-charcoal">{t('zest.validateRate')}</span>
              <p className="mt-auto text-[15px] font-black tracking-[-0.03em]">{t('zest.intro.s3')}</p>
            </div>
          </>
        )}
        {page === 2 && (
          <>
            {[
              { top: 14, rot: -2, left: 18, src: ex1.poster, q: t('zest.intro.ex1', { title: ex1.title }), r: t('zest.intro.r1') },
              { top: 122, rot: 2, left: 28, src: ex2.poster, q: t('zest.intro.ex2', { title: ex2.title }), r: t('zest.intro.r2') },
              { top: 240, rot: -1, left: 18, src: undefined, q: t('zest.intro.ex3'), r: t('zest.intro.r3') },
            ].map((ex, i) => (
              <div
                key={i}
                className={`${card} !flex-row items-center gap-3 !p-3`}
                style={{ left: ex.left, top: ex.top, width: 'min(344px, calc(100% - 36px))', transform: `rotate(${ex.rot}deg)` }}
              >
                {ex.src ? (
                  <span className="h-16 w-11 shrink-0 overflow-hidden rounded-[10px] bg-[#2a2a2a]">{img(ex.src)}</span>
                ) : (
                  <span className="relative grid h-16 w-11 shrink-0 place-items-center rounded-[10px] border-[2.5px] border-bitter-lime text-bitter-lime"><ScanLine size={18} /></span>
                )}
                <span className="flex flex-col gap-1.5">
                  <span className="text-[13.5px] font-extrabold leading-snug">{ex.q}</span>
                  <span className="text-xs font-extrabold text-bitter-lime">{ex.r}</span>
                </span>
              </div>
            ))}
          </>
        )}
      </div>

      <div className="relative mt-auto px-[26px] pb-[max(2.5rem,env(safe-area-inset-bottom))]">
        <p className="mb-3 text-center text-[10px] font-black uppercase tracking-[0.2em] text-bitter-lime">{t(`zest.intro.k${page + 1}`)}</p>
        <h2 className="whitespace-pre-line text-center text-[33px] font-black leading-none tracking-[-0.055em]">{t(`zest.intro.h${page + 1}`)}</h2>
        <p className="mx-auto mt-3.5 max-w-[310px] text-center text-[14.5px] leading-[1.45] text-stone-400">
          <Rich text={t(`zest.intro.b${page + 1}`)} />
        </p>
        <div className="my-6 flex justify-center gap-1.5" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <i key={i} className={`block h-2 rounded ${i === page ? 'w-[26px] bg-bitter-lime' : 'w-2 bg-[#3a3a3a]'}`} />
          ))}
        </div>
        <button
          type="button"
          onClick={() => (page < 2 ? onPage((page + 1) as 1 | 2) : onDone())}
          className="flex h-[58px] w-full items-center justify-center rounded-full bg-bitter-lime text-base font-extrabold text-charcoal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          {page < 2 ? t('zest.intro.next') : t('zest.intro.try')}
        </button>
      </div>
    </div>
  );
}

// ── Vérifier une note ──────────────────────────────────────────────────────

type Helpers = {
  topBar: (label: string, lime?: boolean) => React.ReactNode;
  said: (heard: string) => React.ReactNode;
  primaryButton: (label: string, onClick: () => void, disabled?: boolean, icon?: React.ReactNode) => React.ReactNode;
};

function ZestRate(props: RateProps & { filmKey: number }) {
  // Un autre film choisi : l'écran repart de ce qui a été dit.
  return (
    <div key={props.filmKey} className="flex min-h-0 flex-1 flex-col">
      <ZestRateInner {...props} />
    </div>
  );
}

type RateProps = Parameters<typeof ZestRateInner>[0];

function ZestRateInner({
  heard,
  command,
  film,
  topBar,
  said,
  filmCard,
  primaryButton,
  onChange,
  onSearch,
  hasOthers,
  onValidate,
}: Helpers & {
  heard: string;
  command: ZestCommand;
  film: ZFilm;
  filmCard: (film: ZFilm, onChange: () => void, right?: React.ReactNode) => React.ReactNode;
  onChange: () => void;
  onSearch: () => void;
  hasOthers: boolean;
  onValidate: (prefill: Omit<ZestPrefill, 'tmdbId'>) => void;
}) {
  const { t, language } = useLanguage();
  const [rows, setRows] = useState<NoteRow[]>(() => noteRows(command.notes));
  const [editing, setEditing] = useState<ZestFamily | null>(null);
  const [withOpinion, setWithOpinion] = useState(!!command.opinion);
  const pending = pendingRows(rows);
  const average = averageOf(rows);
  const anyEstimated = rows.some((r) => r.state === 'set' && r.estimated);
  const overall = command.overall != null ? (command.overall > 10 ? scaleSuggestion(command.overall, null) : toHalf(command.overall)) : null;
  const emptyCount = rows.filter((r) => r.state === 'empty').length;
  const fmt = (v: number) => formatScore(v, language);

  const setValue = (family: ZestFamily, value: number, estimated = false) =>
    setRows((prev) =>
      prev.map((r) => (r.family === family ? { family, state: 'set', value: toHalf(value), estimated, quote: r.state === 'empty' ? '' : r.quote } : r))
    );

  const chip = (label: string, onClick: () => void, lime = false) => (
    <button
      key={label}
      type="button"
      onClick={() => {
        haptics.soft();
        onClick();
      }}
      className={`rounded-full px-3 py-1.5 text-xs font-extrabold ${lime ? 'bg-bitter-lime text-charcoal' : 'bg-[#2a2a2a] text-stone-100'}`}
    >
      {label}
    </button>
  );

  const slider = (family: ZestFamily, value: number) => (
    <div className="flex items-center gap-3 pt-1">
      <input
        type="range"
        min={0}
        max={10}
        step={0.5}
        value={value}
        onChange={(event) => setValue(family, Number(event.target.value))}
        aria-label={t(`zest.crit.${family}`)}
        className="h-2 flex-1 accent-[#D9FF00]"
      />
      <button type="button" onClick={() => setEditing(null)} className="rounded-full bg-bitter-lime px-3 py-1.5 text-xs font-black text-charcoal">
        OK
      </button>
    </div>
  );

  return (
    <div className="flex flex-1 flex-col overflow-y-auto px-5 pb-[max(2rem,env(safe-area-inset-bottom))] pt-[max(0.75rem,env(safe-area-inset-top))]">
      {topBar(anyEstimated && !rows.some((r) => r.state === 'set' && !r.estimated) ? t('zest.deduced') : t('zest.verify'))}
      {said(heard)}
      <div className="mt-3.5">
        {filmCard(
          film,
          hasOthers ? onChange : onSearch,
          average != null && pending === 0 && !editing ? (
            <span className="flex items-center gap-2">
              <span className="text-[30px] font-black tracking-[-0.06em] text-bitter-lime">{fmt(average)}</span>
              <button type="button" onClick={hasOthers ? onChange : onSearch} className="rounded-full bg-[#2a2a2a] px-3 py-1.5 text-[11px] font-extrabold text-stone-100">
                {t('zest.change')}
              </button>
            </span>
          ) : undefined
        )}
      </div>

      <div className="mt-3.5 space-y-2">
        {rows.map((row) => {
          const label = t(`zest.crit.${row.family}`);
          const isEditing = editing === row.family;
          if (row.state === 'conflict') {
            const [a, b] = row.options;
            return (
              <div key={row.family} className="space-y-2 rounded-[1.2rem] bg-[#1b1b1b] p-3.5 ring-[1.5px] ring-[#F5A04A]">
                <div className="flex items-center">
                  <span className="text-[15px] font-black tracking-[-0.02em]">{label}</span>
                  <span className="ml-auto text-[19px] font-black text-[#F5A04A]">{t('zest.conflictTitle', { a: fmt(a.value), b: fmt(b.value) })}</span>
                </div>
                <p className="text-[12.5px] font-medium leading-snug text-stone-300">
                  {a.viaDirection !== b.viaDirection
                    ? t('zest.conflictDirection', {
                        a: fmt((a.viaDirection ? b : a).value),
                        b: fmt((a.viaDirection ? a : b).value),
                      })
                    : t('zest.conflict')}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {row.options.map((o) => chip(t('zest.keep', { value: fmt(o.value) }), () => setValue(row.family, o.value)))}
                  {chip(t('zest.mean', { value: fmt(row.mean) }), () => setValue(row.family, row.mean), true)}
                </div>
              </div>
            );
          }
          if (row.state === 'scale') {
            return (
              <div key={row.family} className="space-y-2 rounded-[1.2rem] bg-[#1b1b1b] p-3.5 ring-[1.5px] ring-[#F5A04A]">
                <div className="flex items-center">
                  <span className="text-[15px] font-black tracking-[-0.02em]">{label}</span>
                  <span className="ml-auto text-[19px] font-black text-[#F5A04A]">{t('zest.scaleTitle', { value: fmt(row.said) })}</span>
                </div>
                <p className="text-[12.5px] font-medium leading-snug text-stone-300">
                  {t('zest.scale', { value: fmt(row.said), outOf: row.outOf ?? (row.said <= 20 ? 20 : 100) })}
                </p>
                {isEditing ? (
                  slider(row.family, row.suggestion)
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {chip(t('zest.put', { value: fmt(row.suggestion) }), () => setValue(row.family, row.suggestion), true)}
                    {chip(t('zest.fix'), () => {
                      setValue(row.family, row.suggestion);
                      setEditing(row.family);
                    })}
                  </div>
                )}
              </div>
            );
          }
          if (row.state === 'empty') {
            return (
              <button
                key={row.family}
                type="button"
                onClick={() => {
                  setValue(row.family, 5);
                  setEditing(row.family);
                }}
                className="block w-full space-y-1 rounded-[1.2rem] bg-[#1b1b1b] p-3.5 text-left"
              >
                <span className="flex items-center">
                  <span className="text-[15px] font-black tracking-[-0.02em]">{label}</span>
                  <span className="ml-auto text-[19px] font-black text-stone-600">—</span>
                </span>
                <span className="block text-[12.5px] font-medium italic text-stone-500">{t('zest.empty')}</span>
              </button>
            );
          }
          return (
            <div key={row.family} className="space-y-2 rounded-[1.2rem] bg-[#1b1b1b] p-3.5">
              <button type="button" onClick={() => setEditing(isEditing ? null : row.family)} className="flex w-full items-center text-left">
                <span className="text-[15px] font-black tracking-[-0.02em]">{label}</span>
                <span
                  className={`ml-2 rounded-md px-1.5 py-0.5 text-[9.5px] font-black uppercase tracking-[0.1em] ${
                    row.estimated ? 'bg-[#2a2a2a] text-stone-300' : 'bg-bitter-lime text-charcoal'
                  }`}
                >
                  {row.estimated ? t('zest.estimated') : t('zest.said')}
                </span>
                <span className="ml-auto text-[19px] font-black">{fmt(row.value)}</span>
              </button>
              {isEditing ? (
                slider(row.family, row.value)
              ) : (
                <div className="h-1.5 overflow-hidden rounded-full bg-[#2a2a2a]" aria-hidden="true">
                  <i className="block h-full rounded-full bg-bitter-lime" style={{ width: `${row.value * 10}%` }} />
                </div>
              )}
              {row.estimated && row.quote && <p className="text-[12.5px] font-medium italic text-stone-500">« {row.quote} »</p>}
            </div>
          );
        })}
      </div>

      {overall != null && emptyCount > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-2 rounded-[1.2rem] bg-[#1b1b1b] p-3.5">
          <span className="text-[13px] font-bold text-stone-300">{t('zest.overall', { value: fmt(overall) })}</span>
          {chip(t('zest.overallFill', { value: fmt(overall) }), () =>
            setRows((prev) => prev.map((r) => (r.state === 'empty' ? { family: r.family, state: 'set', value: overall, estimated: false, quote: '' } : r))), true)}
        </div>
      )}

      {command.opinion && (
        <button
          type="button"
          onClick={() => setWithOpinion((v) => !v)}
          aria-pressed={withOpinion}
          className="mt-2 block w-full space-y-1.5 rounded-[1.2rem] bg-[#1b1b1b] p-3.5 text-left"
        >
          <span className="flex items-center">
            <span className="text-[10px] font-black uppercase tracking-[0.2em] text-stone-400">{t('zest.opinion')}</span>
            <span className={`ml-auto text-xs font-extrabold ${withOpinion ? 'text-bitter-lime' : 'text-stone-500'}`}>
              {withOpinion ? t('zest.attached') : t('zest.notAttached')}
            </span>
          </span>
          <span className={`block text-[13px] leading-snug ${withOpinion ? 'text-stone-200' : 'text-stone-500 line-through'}`}>{command.opinion}</span>
        </button>
      )}

      <div className="mt-auto space-y-2 pt-5">
        {primaryButton(t('zest.validateRate'), () => {
          const families: ZestPrefill['families'] = {};
          for (const row of rows) if (row.state === 'set') families[row.family] = row.value;
          onValidate({ families, comment: withOpinion ? command.opinion : undefined });
        }, pending > 0)}
        <p className={`text-center text-xs font-bold ${pending > 0 ? 'text-[#F5A04A]' : 'text-stone-500'}`}>
          {pending > 0
            ? pending === 1
              ? t('zest.pendingOne')
              : t('zest.pendingMany', { count: pending })
            : t('zest.rateNext')}
        </p>
      </div>
    </div>
  );
}

// ── Mettre dans la liste ───────────────────────────────────────────────────

function ZestWatchlist({
  film,
  heard,
  status,
  topBar,
  said,
  primaryButton,
  secondaryButton,
  onChange,
  onAdd,
}: Helpers & {
  film: ZFilm;
  heard: string;
  status?: 'watched' | 'watchlist';
  secondaryButton: (label: string, onClick: () => void, icon?: React.ReactNode) => React.ReactNode;
  onChange: () => void;
  onAdd: () => Promise<boolean>;
}) {
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex flex-1 flex-col px-5 pb-[max(2rem,env(safe-area-inset-bottom))] pt-[max(0.75rem,env(safe-area-inset-top))]">
      {topBar(t('zest.listTitle'))}
      {said(heard)}
      <div className="mt-6 flex flex-1 flex-col items-center justify-center gap-4">
        <span className="h-[270px] w-[182px] overflow-hidden rounded-[1.4rem] bg-[#1f1f1f] shadow-[0_24px_50px_rgba(0,0,0,0.55)]">
          {film.poster && <img src={film.poster} alt="" className="h-full w-full object-cover" />}
        </span>
        <div className="text-center">
          <p className="text-[24px] font-black leading-tight tracking-[-0.045em]">{film.title}</p>
          <p className="mt-1 text-[13px] font-semibold text-stone-400">{[film.year, film.director].filter(Boolean).join(' · ')}</p>
        </div>
      </div>
      <div className="space-y-2.5 pt-6">
        {primaryButton(
          status === 'watchlist' ? t('zest.alreadyList') : status === 'watched' ? t('zest.alreadySeen') : t('zest.addList'),
          async () => {
            if (busy) return;
            setBusy(true);
            const ok = await onAdd();
            if (!ok) setBusy(false);
          },
          busy || !!status,
          busy ? <Loader2 size={18} className="animate-spin" /> : <Plus size={18} strokeWidth={2.6} />
        )}
        {secondaryButton(t('zest.change'), onChange)}
      </div>
    </div>
  );
}

// ── Ajouter une séance ─────────────────────────────────────────────────────

function ZestSeance(props: SeanceProps & { filmKey: number }) {
  return (
    <div key={props.filmKey} className="flex min-h-0 flex-1 flex-col">
      <ZestSeanceInner {...props} />
    </div>
  );
}

type SeanceProps = Parameters<typeof ZestSeanceInner>[0];

function ZestSeanceInner({
  film,
  heard,
  command,
  othersCount,
  knownCinemas,
  topBar,
  said,
  primaryButton,
  onOthers,
  onSave,
}: Helpers & {
  film: ZFilm;
  heard: string;
  command: ZestCommand;
  othersCount: number;
  knownCinemas: string[];
  onOthers: () => void;
  onSave: (input: CinemaScreeningInput) => Promise<boolean>;
}) {
  const { t, language } = useLanguage();
  const initial = useMemo(() => resolveWhen(command.day, command.time, command.date, new Date()), [command]);
  const [day, setDay] = useState(initial.day);
  const [time, setTime] = useState(initial.time);
  const [cinema, setCinema] = useState(() => matchCinema(command.cinema, knownCinemas));
  const [busy, setBusy] = useState(false);
  const startsAt = startsAtOf(day, time);
  const past = startsAt != null && startsAt < Date.now() - 60_000;
  const dateLabel = startsAt
    ? new Intl.DateTimeFormat(language === 'fr' ? 'fr-FR' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(startsAt))
    : '';
  const field = 'h-12 min-w-0 flex-1 rounded-xl bg-[#262626] px-3 text-[14px] font-bold text-white outline-none ring-[1.5px] ring-transparent focus:ring-bitter-lime [color-scheme:dark]';

  return (
    <div className="flex flex-1 flex-col overflow-y-auto px-5 pb-[max(2rem,env(safe-area-inset-bottom))] pt-[max(0.75rem,env(safe-area-inset-top))]">
      {topBar(t('zest.seanceTitle'))}
      {said(heard)}
      <div className="relative mt-4 h-[260px] shrink-0 overflow-hidden rounded-[28px] bg-[#111]">
        {film.poster && <img src={film.poster} alt="" aria-hidden="true" className="absolute inset-0 h-full w-full scale-[1.2] object-cover opacity-55 blur-[18px]" />}
        {film.poster && (
          <span className="absolute right-5 top-5 h-[178px] w-[120px] rotate-[4deg] overflow-hidden rounded-2xl shadow-[0_16px_32px_rgba(0,0,0,0.5)]">
            <img src={film.poster} alt="" className="h-full w-full object-cover" />
          </span>
        )}
        <div className="absolute bottom-5 left-5 top-5 flex w-[170px] flex-col">
          {film.nowShowing && <p className="text-[10px] font-black uppercase tracking-[0.12em] text-bitter-lime">{t('zest.nowShowing')}</p>}
          <p className="mt-2 line-clamp-4 text-[22px] font-black leading-none tracking-[-0.05em]">{film.title}</p>
          <p className={`mt-auto text-[44px] font-black leading-[0.9] tracking-[-0.06em] ${time ? 'text-bitter-lime' : 'text-stone-600'}`}>{time || '--:--'}</p>
          <p className="mt-1.5 text-[13px] font-extrabold first-letter:uppercase">{dateLabel || '—'}</p>
        </div>
      </div>

      <div className="mt-3 space-y-0 rounded-[1.4rem] bg-[#1b1b1b] px-3.5 py-1">
        <label className="flex h-[60px] items-center gap-3 border-b border-[#262626]">
          <span className="w-[54px] shrink-0 text-xs font-semibold text-stone-400">{t('zest.cinema')}</span>
          <input
            value={cinema}
            onChange={(event) => setCinema(event.target.value)}
            list="zest-cinemas"
            placeholder={t('zest.cinemaPlaceholder')}
            className={field}
          />
          <datalist id="zest-cinemas">
            {knownCinemas.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        </label>
        <div className="flex h-[60px] items-center gap-3 border-b border-[#262626]">
          <span className="w-[54px] shrink-0 text-xs font-semibold text-stone-400">{t('zest.day')}</span>
          <input type="date" value={day} onChange={(event) => setDay(event.target.value)} aria-label={t('zest.day')} className={`${field} !px-2`} />
          <input type="time" value={time} onChange={(event) => setTime(event.target.value)} aria-label={t('zest.time')} className={`${field} max-w-[92px] !flex-none !px-2`} />
        </div>
        <button type="button" onClick={onOthers} className="flex h-[52px] w-full items-center gap-3 border-b border-[#262626] text-left">
          <span className="w-[54px] shrink-0 text-xs font-semibold text-stone-400">{t('zest.film')}</span>
          <span className="text-[13px] font-extrabold">
            {othersCount === 0 ? t('zest.change') : othersCount === 1 ? t('zest.othersOne') : t('zest.othersMany', { count: othersCount })}
          </span>
          <ChevronRight size={18} className="ml-auto text-stone-500" aria-hidden="true" />
        </button>
        <div className="flex h-[52px] items-center gap-3">
          <span className="w-[54px] shrink-0 text-xs font-semibold text-stone-400">{t('zest.reminder')}</span>
          <span className="text-[13px] font-extrabold">{t('zest.reminderValue')}</span>
        </div>
      </div>

      <div className="mt-auto space-y-2 pt-5">
        {primaryButton(
          t('zest.addCalendar'),
          async () => {
            if (busy || startsAt == null || past) return;
            setBusy(true);
            const ok = await onSave({
              title: film.title,
              tmdbId: film.id,
              posterUrl: film.poster,
              startsAt,
              cinemaName: cinema.trim() || undefined,
              reminderOffsetsMinutes: [2_880, 30],
            });
            if (!ok) setBusy(false);
          },
          busy || startsAt == null || past,
          busy ? <Loader2 size={18} className="animate-spin" /> : <CalendarDays size={18} />
        )}
        {(startsAt == null || past) && (
          <p className="text-center text-xs font-bold text-[#F5A04A]">{past ? t('zest.past') : t('zest.whenMissing')}</p>
        )}
      </div>
    </div>
  );
}
