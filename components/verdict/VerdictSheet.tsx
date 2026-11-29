import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Flag, Send, Share2, Trash2, X } from 'lucide-react';
import { SharedMovie, MovieRating } from '../../services/supabase';
import {
  DEBATE_MAX,
  RATING_REMINDER_DAYS,
  REACTIONS,
  ReactionEmoji,
  VerdictExtras,
  deleteDebate,
  placeGuess,
  postDebate,
  remindRating,
  setReaction,
  setSkipped,
} from '../../services/verdicts';
import { ReportTarget } from '../../services/moderation';
import { PublicRating, ratingSourceLabel } from '../../utils/publicRating';
import {
  CRITERIA,
  CriterionKey,
  PartialCriteria,
  VerdictState,
  agreementOf,
  betResult,
  cap,
  fmt1,
  mean,
  partialCriteriaOf,
  ratingValue,
  spreadOf,
} from '../../utils/verdict';
import { haptics } from '../../utils/haptics';
import { btnPrimary, btnSecondary } from '../../utils/ui';
import { useLanguage } from '../../contexts/LanguageContext';
import { Avatar, Poster, VerdictPerson } from './VerdictBits';
import GroupStorySheet from './GroupStorySheet';
import ReviewSummaryTile from './ReviewSummaryTile';
import { GroupSummary, MIN_REVIEW_CHARS, loadReviewSummary, summaryKey } from '../../services/reviewSummary';

/**
 * La fiche d'un film dans un espace, d'après la maquette D (« Les barres,
 * allégées ») validée le 29/11/2026.
 *
 * Une seule mise en page pour les quatre états : l'affiche et un grand chiffre
 * dans une tuile en tête, puis ce que l'état demande.
 * - `turn` : « Tu l'as vu ? » ; les notes des autres restent scellées ;
 * - `wait` / `skip` : le verdict n'est pas tombé ; on voit les notes données ;
 * - `done` : « Vos notes », une barre par personne avec la note du groupe en
 *   pointillé, puis critère par critère en quatre petites tuiles. Toucher
 *   quelqu'un le met en avant et le compare à moi.
 */
interface VerdictSheetProps {
  movie: SharedMovie;
  currentUserId: string;
  spaceName: string;
  /** Membres actifs, moi d'abord. */
  people: VerdictPerson[];
  /** Notes des membres actifs sur ce film. */
  ratings: MovieRating[];
  expected: string[];
  /** Notes qu'il faut pour le verdict (plus de la moitié du groupe, ou toute la séance). */
  needed: number;
  skipIds: string[];
  state: VerdictState;
  extras: VerdictExtras;
  publicRating: PublicRating | null;
  blocked: Set<string>;
  /** Membres qui reçoivent les notifications : les autres sont relancés par message. */
  pushIds: Set<string>;
  canDelete: boolean;
  onRate: () => void;
  onDelete: () => void;
  onReport: (target: ReportTarget) => void;
  /** Relire les compléments (pas vu, paris, réactions…) après une écriture. */
  onChanged: () => void;
  onToast?: (message: string) => void;
  onClose: () => void;
}

const SEEN_KEY = (userId: string) => `bitter_verdict_seen_${userId}`;
const readSeen = (userId: string): Set<string> => {
  try {
    return new Set(JSON.parse(localStorage.getItem(SEEN_KEY(userId)) || '[]'));
  } catch {
    return new Set();
  }
};
const markSeen = (userId: string, movieId: string) => {
  try {
    const seen = readSeen(userId);
    seen.add(movieId);
    localStorage.setItem(SEEN_KEY(userId), JSON.stringify([...seen].slice(-400)));
  } catch {
    // Sans stockage, la révélation se rejoue : ce n'est pas grave.
  }
};

const reducedMotion = () =>
  typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** La note du groupe compte de 0 jusqu'à sa valeur, une fois. */
const CountUp: React.FC<{ value: number; run: boolean }> = ({ value, run }) => {
  const [shown, setShown] = useState(run ? 0 : value);
  useEffect(() => {
    if (!run || reducedMotion()) {
      setShown(value);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const step = (t: number) => {
      const p = Math.min(1, (t - t0) / 700);
      setShown(value * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, run]);
  return <>{fmt1(shown)}</>;
};

/** « Léa », « Léa et Tom », « Léa, Tom et Sam ». */
const listNames = (names: string[], t: (k: string) => string) =>
  names.length <= 1 ? names[0] ?? '' : `${names.slice(0, -1).join(', ')} ${t('spaceSync.and')} ${names[names.length - 1]}`;

const label = 'text-[22px] font-black tracking-[-0.04em] text-charcoal dark:text-white';
const tile = 'rounded-[28px] bg-white dark:bg-[#161616]';
const accent = 'text-forest dark:text-bitter-lime';
const track = 'bg-[#EDE8DE] dark:bg-[#262626]';
const muted = 'text-stone-500 dark:text-stone-400';
const secondary = `${btnSecondary} w-full normal-case tracking-normal text-[13px] font-extrabold`;

const VerdictSheet: React.FC<VerdictSheetProps> = (props) => {
  const { movie, currentUserId, people, ratings, expected, skipIds, state, extras } = props;
  const { t, language } = useLanguage();
  const personById = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  const nameOf = (id: string) => (id === currentUserId ? cap(t('spaces.you')) : personById.get(id)?.name || t('shared.member'));
  const ratingOf = (id: string) => ratings.find((r) => r.profile_id === id);
  const myRating = ratingOf(currentUserId);
  const raterIds = expected.filter((id) => ratingOf(id));
  const missing = expected.filter((id) => !ratingOf(id));
  const values = raterIds.map((id) => ratingValue(ratingOf(id)!));
  const avg = mean(values) ?? 0;
  const myGuess = (target: string) =>
    extras.guesses.find((g) => g.movie_id === movie.id && g.guesser_id === currentUserId && g.target_id === target)?.guess;

  /** Le chiffre et la réglette s'animent une seule fois par film et par personne. */
  const [revealing, setRevealing] = useState(() => state === 'done' && !readSeen(currentUserId).has(movie.id));
  const prevState = useRef(state);
  useEffect(() => {
    // Le verdict tombe pendant que la fiche est ouverte : on révèle sur place.
    if (prevState.current !== 'done' && state === 'done' && !readSeen(currentUserId).has(movie.id)) setRevealing(true);
    prevState.current = state;
  }, [state, currentUserId, movie.id]);
  useEffect(() => {
    if (!revealing) return;
    const timer = window.setTimeout(
      () => {
        setRevealing(false);
        markSeen(currentUserId, movie.id);
        haptics.success();
      },
      reducedMotion() ? 0 : 900
    );
    return () => clearTimeout(timer);
  }, [revealing, currentUserId, movie.id]);

  // ─── Pari, pas vu, relance ──────────────────────────────────────────────────
  const [guessFor, setGuessFor] = useState<string | null>(null);
  const [guessValue, setGuessValue] = useState(7);
  const [busy, setBusy] = useState<string | null>(null);

  const openGuess = (target: string) => {
    haptics.soft();
    setGuessValue(myGuess(target) ?? 7);
    setGuessFor(target);
  };
  const submitGuess = async () => {
    if (!guessFor) return;
    setBusy('guess');
    const res = await placeGuess(movie.id, currentUserId, guessFor, guessValue);
    setBusy(null);
    if (!res.ok) {
      haptics.error();
      props.onToast?.(t('verdict.guessFailed'));
      return;
    }
    haptics.success();
    setGuessFor(null);
    props.onToast?.(t('verdict.guessPlaced', { name: nameOf(guessFor) }));
    props.onChanged();
  };

  const toggleSkip = async (skip: boolean) => {
    setBusy('skip');
    const res = await setSkipped(movie.id, currentUserId, skip);
    setBusy(null);
    if (!res.ok) {
      haptics.error();
      props.onToast?.(t('verdict.skipFailed'));
      return;
    }
    haptics.medium();
    props.onToast?.(skip ? t('verdict.skipped') : t('verdict.unskipped'));
    props.onChanged();
  };

  /** Relancer : par notification si la personne les a, sinon par un message à envoyer. */
  const remind = async (target: string) => {
    setBusy(`remind-${target}`);
    const channel = props.pushIds.has(target) ? 'push' : 'message';
    const { results, error } = await remindRating(movie.id, [target], channel);
    setBusy(null);
    const status = results[0]?.status;
    if (error || !status) {
      haptics.error();
      props.onToast?.(t('verdict.remindFailed'));
      return;
    }
    if (status === 'too_soon') {
      props.onToast?.(t('verdict.remindTooSoon', { name: nameOf(target), days: String(RATING_REMINDER_DAYS) }));
      props.onChanged();
      return;
    }
    if (status !== 'sent') {
      props.onChanged();
      return;
    }
    haptics.success();
    if (channel === 'message') {
      // Le lien ouvre l'espace sur ce film (`?space=&movie=`), pas l'accueil.
      const link = new URL('https://thebitter.watch/');
      link.searchParams.set('space', movie.space_id);
      link.searchParams.set('movie', movie.id);
      const text = `${t('verdict.remindMessage', { title: movie.title, space: props.spaceName })} ${link.href}`;
      try {
        if (typeof navigator.share === 'function') await navigator.share({ text });
        else {
          await navigator.clipboard.writeText(text);
          props.onToast?.(t('verdict.remindCopied'));
        }
      } catch {
        // Partage annulé : la relance est comptée, le message reste à envoyer à la main.
      }
    } else {
      props.onToast?.(t('verdict.remindSent', { name: nameOf(target) }));
    }
    props.onChanged();
  };

  const reminderDaysLeft = (target: string): number | null => {
    const last = extras.reminders.get(`${movie.id}:${target}`);
    if (!last) return null;
    const left = RATING_REMINDER_DAYS - Math.floor((Date.now() - last.getTime()) / 86_400_000);
    return left > 0 ? left : null;
  };

  // ─── Une ligne par personne (états turn, wait, skip) ────────────────────────
  /** `sealed` : les notes des autres restent cachées (je n'ai pas encore noté). */
  const personRows = (sealed: boolean) => (
    <div className="flex flex-col">
      {people.map((p) => {
        const r = ratingOf(p.id);
        const skipped = skipIds.includes(p.id);
        const hidden = sealed && !p.isMe;
        const guess = myGuess(p.id);
        const left = reminderDaysLeft(p.id);
        const canRemind = !!myRating && !r && !skipped && !p.isMe && expected.includes(p.id);
        return (
          <div key={p.id} className="flex items-center gap-3 min-h-[60px] border-t border-sand dark:border-white/10">
            <Avatar person={p} size={34} dashed={!r} />
            <span className={`w-[84px] shrink-0 truncate text-[14px] font-extrabold ${r ? 'text-charcoal dark:text-white' : muted}`}>
              {nameOf(p.id)}
            </span>
            {r ? (
              <>
                <span className="relative flex-1 h-[60px]" aria-hidden>
                  <span className="absolute inset-x-0 top-[29px] h-[2px] rounded bg-sand dark:bg-white/10" />
                  {!hidden && (
                    <span
                      className="absolute top-[23px] -ml-[7px] w-[14px] h-[14px] rounded-full"
                      style={{ left: `${ratingValue(r) * 10}%`, background: p.color }}
                    />
                  )}
                </span>
                <b className="w-[64px] shrink-0 text-right text-[18px] font-black tabular-nums text-charcoal dark:text-white">
                  {hidden ? (
                    guess != null ? (
                      <span className={`text-[11px] font-extrabold ${muted}`}>{t('verdict.yourGuess', { value: fmt1(guess) })}</span>
                    ) : (
                      <span className="blur-[6px] select-none" aria-label={t('verdict.sealed')}>
                        0,0
                      </span>
                    )
                  ) : (
                    fmt1(ratingValue(r))
                  )}
                </b>
              </>
            ) : (
              <>
                <span className={`flex-1 min-w-0 text-[12px] font-semibold ${muted}`}>
                  {skipped ? t('verdict.cardSkipped') : t('verdict.notSaidYet')}
                </span>
                {canRemind && (
                  <button
                    onClick={() => remind(p.id)}
                    disabled={left != null || busy === `remind-${p.id}`}
                    className="shrink-0 h-10 px-3.5 rounded-full border border-stone-300 dark:border-white/15 text-[11px] font-extrabold text-charcoal dark:text-white disabled:opacity-50 active:scale-95 transition-transform"
                  >
                    {left != null ? t('verdict.remindIn', { days: String(left) }) : t('verdict.remind')}
                  </button>
                )}
              </>
            )}
          </div>
        );
      })}
      <span className="border-t border-sand dark:border-white/10" />
    </div>
  );

  const betsBlock = (who: string[]) => {
    const targets = who.filter((id) => id !== currentUserId);
    if (!targets.length) return null;
    return (
      <div className="space-y-2.5">
        <p className="text-[13px] font-extrabold text-charcoal dark:text-white">{t('verdict.guessTitle')}</p>
        <div className="flex flex-wrap gap-2">
          {targets.map((id) => {
            const g = myGuess(id);
            const p = personById.get(id);
            return (
              <button
                key={id}
                onClick={() => openGuess(id)}
                className={`h-11 pl-1.5 pr-3.5 rounded-full flex items-center gap-2 text-xs font-black active:scale-95 transition-transform ${
                  g != null
                    ? 'bg-forest/10 dark:bg-bitter-lime/10 text-forest dark:text-bitter-lime'
                    : 'border border-stone-300 dark:border-white/15 text-charcoal dark:text-white'
                }`}
              >
                {p && <Avatar person={p} size={30} />}
                {g != null ? t('verdict.yourGuess', { value: fmt1(g) }) : t('verdict.guessOn', { name: nameOf(id) })}
              </button>
            );
          })}
        </div>
        <p className={`text-[11.5px] font-semibold ${muted}`}>{t('verdict.guessHint')}</p>
      </div>
    );
  };

  // ─── En-tête ────────────────────────────────────────────────────────────────
  const others = raterIds.filter((id) => id !== currentUserId);
  const hero = (() => {
    if (state === 'done')
      return {
        big: revealing ? <CountUp value={avg} run /> : fmt1(avg),
        sub: [
          t('verdict.heroDone', { n: String(raterIds.length), total: String(people.length) }),
          props.publicRating
            ? t('verdict.heroPublic', { source: ratingSourceLabel(props.publicRating.source), value: fmt1(props.publicRating.value) })
            : null,
        ],
      };
    if (state === 'turn')
      return {
        big: <span className="text-[38px] leading-[0.95] tracking-[-0.05em]">{t('verdict.heroTurn')}</span>,
        sub: [
          others.length
            ? `${t(others.length > 1 ? 'verdict.ratedMany' : 'verdict.ratedOne', { names: listNames(others.map(nameOf), t) })} ${t('verdict.sealedExplain')}`
            : t('verdict.firstToRate'),
        ],
      };
    return {
      big: (
        <span className="flex items-baseline gap-1.5">
          {raterIds.length}
          <span className={`text-[22px] tracking-[-0.03em] ${muted}`}>{t('verdict.heroOutOf', { n: String(props.needed) })}</span>
        </span>
      ),
      sub: [t('verdict.heroWait', { needed: String(props.needed), total: String(people.length) })],
    };
  })();

  return (
    <div
      className="fixed inset-0 z-[145] bg-cream dark:bg-[#0c0c0c] overflow-y-auto overscroll-contain animate-[fadeIn_0.2s_ease-out]"
      role="dialog"
      aria-modal="true"
      aria-label={movie.title}
    >
      <div className={`max-w-2xl mx-auto px-3 pt-[calc(env(safe-area-inset-top,0px)+1rem)] pb-[calc(env(safe-area-inset-bottom,0px)+2.5rem)] flex flex-col ${state === 'done' ? 'gap-3' : 'gap-8'}`}>
        <div className="flex items-center justify-between px-1 pb-1">
          <button
            onClick={props.onClose}
            aria-label={t('common.back')}
            className="w-11 h-11 rounded-2xl bg-white dark:bg-[#161616] text-charcoal dark:text-white flex items-center justify-center active:scale-90 transition-transform"
          >
            <ArrowLeft size={20} strokeWidth={3} />
          </button>
          <span className={`text-[13px] font-extrabold truncate px-3 ${muted}`}>{props.spaceName}</span>
          <span className="w-11" />
        </div>

        <header className={`${tile} flex gap-[18px] p-3.5 items-stretch`}>
          <Poster url={movie.poster_url} size="w342" className="w-[104px] h-[156px] shrink-0 rounded-2xl" />
          <div className="min-w-0 flex-1 flex flex-col justify-between gap-3 pt-1.5 pb-1">
            <h2 className="text-[17px] leading-[1.15] font-black tracking-[-0.03em] text-charcoal dark:text-white line-clamp-3">{movie.title}</h2>
            <div className="flex flex-col gap-2">
              <b className="text-[72px] leading-[0.8] font-black tracking-[-0.07em] tabular-nums text-charcoal dark:text-white">{hero.big}</b>
              <p className={`text-[12px] leading-[1.45] font-bold ${muted}`}>
                {hero.sub.filter(Boolean).map((line, i) => (
                  <span key={i} className="block">
                    {line}
                  </span>
                ))}
              </p>
            </div>
          </div>
        </header>

        {state === 'turn' && (
          <div className="flex flex-col gap-8 px-2 pt-5">
            {others.length > 0 && personRows(true)}
            {others.length > 0 && betsBlock(others)}
            <div className="flex flex-col gap-2">
              <button onClick={props.onRate} className={`${btnPrimary} w-full`}>
                {t('verdict.rateThis')}
              </button>
              {people.length > 2 && (
                <button onClick={() => toggleSkip(true)} disabled={busy === 'skip'} className={secondary}>
                  {t('verdict.notSeenReveal')}
                </button>
              )}
            </div>
          </div>
        )}

        {(state === 'wait' || state === 'skip') && (
          <div className="flex flex-col gap-8 px-2 pt-5">
            {personRows(!myRating && state !== 'skip')}
            {myRating && missing.some((id) => id !== currentUserId) && betsBlock(missing)}
            <p className={`text-[14px] leading-relaxed font-semibold ${muted}`}>
              {state === 'skip' ? t('verdict.youSkipped') : t('verdict.noAverageYet')}
            </p>
            {state === 'skip' ? (
              <button onClick={() => toggleSkip(false)} disabled={busy === 'skip'} className={secondary}>
                {t('verdict.actuallySeen')}
              </button>
            ) : (
              <button onClick={props.onRate} className={myRating ? secondary : `${btnPrimary} w-full`}>
                {myRating ? t('shared.editVerdict') : t('verdict.seenItToo')}
              </button>
            )}
          </div>
        )}

        {state === 'done' && (
          <VerdictBody
            {...props}
            t={t}
            language={language === 'en' ? 'en' : 'fr'}
            nameOf={nameOf}
            personById={personById}
            raterIds={raterIds}
            avg={avg}
            revealing={revealing}
            myRating={myRating}
            myGuess={myGuess}
          />
        )}

        {props.canDelete && (
          <button
            onClick={props.onDelete}
            className="w-full h-11 rounded-2xl text-stone-500 font-black text-[11px] flex items-center justify-center gap-2 active:scale-95 transition-transform hover:text-orange-600"
          >
            <Trash2 size={13} />
            {t('shared.removeSuggestion')}
          </button>
        )}
      </div>

      {guessFor && (
        <div className="fixed inset-0 z-[150] bg-black/45 flex items-end justify-center" onClick={() => setGuessFor(null)}>
          <div
            role="dialog"
            aria-label={t('verdict.guessSheet', { name: nameOf(guessFor), title: movie.title })}
            className="w-full max-w-md rounded-t-[2rem] bg-cream dark:bg-[#141414] p-6 pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] space-y-4 animate-[slideUp_0.3s_cubic-bezier(0.16,1,0.3,1)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <b className="text-lg font-black tracking-tight text-charcoal dark:text-white leading-tight">
                {t('verdict.guessSheet', { name: nameOf(guessFor), title: movie.title })}
              </b>
              <button
                onClick={() => setGuessFor(null)}
                aria-label={t('common.close')}
                className="w-9 h-9 shrink-0 rounded-full bg-sand dark:bg-[#222] flex items-center justify-center text-charcoal dark:text-white"
              >
                <X size={15} />
              </button>
            </div>
            <div className="text-center text-[56px] font-black tracking-[-0.06em] tabular-nums text-charcoal dark:text-white leading-none">{fmt1(guessValue)}</div>
            <input
              type="range"
              min={0}
              max={10}
              step={0.5}
              value={guessValue}
              onChange={(e) => setGuessValue(Number(e.target.value))}
              aria-label={t('verdict.guessSlider')}
              className="w-full"
            />
            <p className={`text-[12px] font-semibold ${muted}`}>{t('verdict.guessSecret')}</p>
            <button onClick={submitGuess} disabled={busy === 'guess'} className={`${btnPrimary} w-full`}>
              {t('verdict.guessSubmit')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

interface VerdictBodyProps extends VerdictSheetProps {
  t: (key: string, params?: Record<string, string | number>) => string;
  language: 'fr' | 'en';
  nameOf: (id: string) => string;
  personById: Map<string, VerdictPerson>;
  raterIds: string[];
  avg: number;
  revealing: boolean;
  myRating?: MovieRating;
  myGuess: (target: string) => number | undefined;
}

/** Le verdict tombé : la réglette de tous, qui met quoi, critère par critère, paris, avis, débat. */
const VerdictBody: React.FC<VerdictBodyProps> = (p) => {
  const { t, movie, currentUserId, ratings, extras, raterIds, avg, revealing, nameOf, personById } = p;
  const ratingOf = (id: string) => ratings.find((r) => r.profile_id === id);
  const valueOf = (id: string) => ratingValue(ratingOf(id)!);
  const spread = spreadOf(raterIds.map(valueOf));
  const agreement = agreementOf(spread);
  const iRated = !!p.myRating;
  /** Personne mise en avant ; les autres s'estompent (moi, jamais). */
  const [focus, setFocus] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const dim = (id: string) => (focus === null || focus === id || id === currentUserId ? 1 : 0.22);
  /** « 0,8 point », « 2,2 points » : le pluriel français commence à 2. */
  const pts = (n: number) => t(n >= 2 ? 'verdict.ptMany' : 'verdict.ptOne', { gap: fmt1(n) });

  /** Du plus haut au plus bas : la première barre est la plus longue. */
  const sorted = [...raterIds].sort((a, b) => valueOf(a) - valueOf(b));
  const byNote = [...sorted].reverse();
  /** Membres attendus qui n'ont pas encore noté (ceux qui passent sont cités plus bas). */
  const notYet = p.expected.filter((id) => !ratingOf(id) && !p.skipIds.includes(id));
  const lo = Math.min(...raterIds.map(valueOf));
  const hi = Math.max(...raterIds.map(valueOf));
  /** Deux lettres sous chaque petite barre : « Florian T. » → FT, « Mathis » → MA. */
  const baseInitials = (id: string) => {
    const words = nameOf(id).trim().split(/\s+/).filter(Boolean);
    const two = words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? '?').slice(0, 2);
    return two.toUpperCase();
  };
  /** Deux homonymes (deux « Florian ») deviennent F1 et F2, dans l'ordre de l'espace. */
  const initials = (id: string) => {
    const mine = baseInitials(id);
    const twins = p.people.filter((x) => baseInitials(x.id) === mine);
    if (twins.length < 2) return mine;
    return `${mine[0]}${twins.findIndex((x) => x.id === id) + 1}`;
  };

  // Critères : seules les notes vraiment détaillées, un critère « Sans objet » en moins.
  const detailed = raterIds
    .map((id) => ({ id, c: partialCriteriaOf(ratingOf(id)!) }))
    .filter((x): x is { id: string; c: PartialCriteria } => !!x.c);
  const undetailed = raterIds.filter((id) => !detailed.some((d) => d.id === id));
  const someMissing = detailed.some((d) => CRITERIA.some((k) => d.c[k] == null));

  /** La phrase sous la réglette : le groupe, ou la personne touchée face à moi. */
  const phrase = (() => {
    if (focus === null) {
      if (agreement === 'agree') return t('verdict.phraseAgree', { gap: pts(spread) });
      if (agreement === 'close') return t('verdict.phraseClose', { gap: pts(spread) });
      const inText = (id: string) => (id === currentUserId ? t('spaces.you') : nameOf(id));
      return t('verdict.phraseSplit', { lo: fmt1(lo), loName: inText(sorted[0]), hi: fmt1(hi), hiName: inText(sorted[sorted.length - 1]) });
    }
    const r = ratingOf(focus);
    if (!r) return t('verdict.phraseMissing', { name: nameOf(focus) });
    if (focus === currentUserId) {
      const othersAvg = mean(raterIds.filter((id) => id !== currentUserId).map(valueOf)) ?? avg;
      const d = valueOf(focus) - othersAvg;
      if (Math.abs(d) < 0.05) return t('verdict.phraseMeEqual');
      return t(d > 0 ? 'verdict.phraseMeAbove' : 'verdict.phraseMeBelow', { gap: pts(Math.abs(d)) });
    }
    if (!p.myRating) return t('verdict.phraseOnly', { name: nameOf(focus), value: fmt1(valueOf(focus)) });
    const d = valueOf(focus) - ratingValue(p.myRating);
    let line =
      Math.abs(d) < 0.05
        ? t('verdict.phraseSame', { name: nameOf(focus) })
        : t(d > 0 ? 'verdict.phraseMore' : 'verdict.phraseLess', { name: nameOf(focus), gap: pts(Math.abs(d)) });
    const mine = partialCriteriaOf(p.myRating);
    const theirs = partialCriteriaOf(r);
    if (mine && theirs) {
      const best = CRITERIA.filter((k) => mine[k] != null && theirs[k] != null).sort(
        (a, b) => Math.abs(theirs[b]! - mine[b]!) - Math.abs(theirs[a]! - mine[a]!)
      )[0];
      if (best && Math.abs(theirs[best]! - mine[best]!) >= 1)
        line += ` ${t('verdict.phraseCriterion', { criterion: t(`criteria.${best}`).toLowerCase(), mine: fmt1(mine[best]!), theirs: fmt1(theirs[best]!) })}`;
    }
    return line;
  })();

  const bets = raterIds
    .filter((id) => id !== currentUserId && p.myGuess(id) != null)
    .map((id) => {
      const g = p.myGuess(id)!;
      const real = valueOf(id);
      return { id, g, real, res: betResult(g, real) };
    });

  const messages = extras.messages.filter((m) => m.movie_id === movie.id);
  const showDebate = agreement === 'split' || messages.length > 0;
  const reviewers = raterIds.filter((id) => ratingOf(id)?.review);

  // « Ce qui ressort de vos avis » : dès deux avis assez longs, résumés côté serveur.
  const summarized = raterIds
    .map((id) => ({ id, text: (ratingOf(id)?.review ?? '').trim() }))
    .filter((r) => r.text.length >= MIN_REVIEW_CHARS);
  const silent = raterIds.filter((id) => !summarized.some((r) => r.id === id));
  const key = summarized.length >= 2 ? summaryKey(movie.id, p.language, summarized) : null;
  const [summary, setSummary] = useState<GroupSummary | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  useEffect(() => {
    if (!key) {
      setSummary(null);
      return;
    }
    let alive = true;
    setSummaryLoading(true);
    loadReviewSummary(movie.id, p.language, key).then((result) => {
      if (!alive) return;
      setSummary(result);
      setSummaryLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [key, movie.id, p.language]);
  const reviewsRef = useRef<HTMLElement>(null);

  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const send = async () => {
    if (!draft.trim()) return;
    setSending(true);
    const res = await postDebate(movie.id, currentUserId, draft);
    setSending(false);
    if (!res.ok) {
      haptics.error();
      p.onToast?.(t('verdict.debateFailed'));
      return;
    }
    haptics.soft();
    setDraft('');
    p.onChanged();
  };

  const toggleReaction = async (ratingId: string, emoji: ReactionEmoji, on: boolean) => {
    haptics.soft();
    const res = await setReaction(ratingId, currentUserId, emoji, on);
    if (!res.ok) p.onToast?.(t('verdict.reactionFailed'));
    p.onChanged();
  };

  const skippedNames = p.skipIds.map(nameOf);

  return (
    <>
      <section aria-label={t('verdict.groupNotes')} className={`${tile} px-3.5 pt-[18px] pb-3.5 flex flex-col gap-1`}>
        <div className="flex justify-between items-baseline gap-3 px-1 pb-2.5">
          <h3 className={label}>{t('verdict.yourNotes')}</h3>
          <span className={`text-[12px] font-bold ${muted}`}>{t('verdict.tapSomeone')}</span>
        </div>
        <div role="group" aria-label={t('verdict.focusGroup')} className="flex flex-col gap-1">
          {byNote.map((id) => {
            const person = personById.get(id);
            const v = valueOf(id);
            const on = focus === id;
            return (
              <button
                key={id}
                onClick={() => {
                  haptics.soft();
                  setFocus(on ? null : id);
                }}
                aria-pressed={on}
                className={`grid grid-cols-[34px_74px_minmax(0,1fr)_44px] gap-2.5 items-center min-h-[52px] px-1.5 rounded-2xl text-left transition-[opacity,background-color] duration-300 ${
                  on ? 'bg-[#F7F4EE] dark:bg-[#1D1D1D]' : ''
                }`}
                style={{ opacity: dim(id) }}
              >
                {person ? <Avatar person={person} size={34} /> : <span />}
                <b className="truncate text-[13px] font-extrabold text-charcoal dark:text-white">{nameOf(id)}</b>
                <span className={`relative block h-3 rounded-full ${track}`} aria-hidden>
                  <span
                    className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-700 ease-out"
                    style={{ width: `${revealing ? 0 : v * 10}%`, background: person?.color }}
                  />
                  <span
                    className="absolute -top-1.5 -bottom-1.5 border-l-2 border-dashed border-charcoal/55 dark:border-white/55"
                    style={{ left: `${avg * 10}%` }}
                  />
                </span>
                <b
                  className={`text-right text-[20px] font-black tracking-[-0.03em] tabular-nums ${
                    v === hi ? accent : 'text-charcoal dark:text-white'
                  }`}
                >
                  {fmt1(v)}
                </b>
              </button>
            );
          })}
          {notYet.map((id) => {
            const person = personById.get(id);
            return (
              <div key={id} className="grid grid-cols-[34px_74px_minmax(0,1fr)] gap-2.5 items-center min-h-[52px] px-1.5">
                {person ? <Avatar person={person} size={34} dashed /> : <span />}
                <b className={`truncate text-[13px] font-extrabold ${muted}`}>{nameOf(id)}</b>
                <span className={`text-[12px] font-semibold ${muted}`}>{t('verdict.notSaidYet')}</span>
              </div>
            );
          })}
        </div>
        <span className={`mx-1.5 mt-1.5 text-[12px] font-semibold ${muted}`}>{t('verdict.dashedIsGroup')}</span>
        {detailed.length === 0 && (
          <p
            key={focus ?? 'tous'}
            className="vd-rise mx-1.5 mt-3 pt-3.5 border-t border-sand dark:border-white/10 text-[15px] leading-[1.4] font-extrabold text-charcoal dark:text-white"
          >
            {phrase}
          </p>
        )}
      </section>

      {detailed.length > 0 && (
        <section aria-label={t('verdict.criteriaTitle')} className={`${tile} px-4 pt-[18px] pb-4 flex flex-col gap-3.5`}>
          <h3 className={label}>{t('verdict.criteriaTitle')}</h3>
          <div className="grid grid-cols-2 gap-x-[18px] gap-y-5">
            {CRITERIA.map((key: CriterionKey) => {
              const present = detailed.filter((d) => d.c[key] != null).map((d) => d.c[key]!);
              const avgK = mean(present);
              const hiK = present.length ? Math.max(...present) : null;
              return (
                <div key={key} className="flex flex-col gap-2 min-w-0">
                  <div className="flex justify-between items-baseline gap-2">
                    <span className="truncate text-[13px] font-extrabold text-charcoal dark:text-white">{t(`criteria.${key}`)}</span>
                    <b className="text-[18px] font-black tracking-[-0.03em] tabular-nums text-charcoal dark:text-white">{avgK != null ? fmt1(avgK) : '–'}</b>
                  </div>
                  {detailed.map((d) => {
                    const v = d.c[key];
                    return (
                      <div
                        key={d.id}
                        className="grid grid-cols-[18px_minmax(0,1fr)_26px] gap-1.5 items-center transition-opacity duration-300"
                        style={{ opacity: dim(d.id) }}
                        aria-label={`${nameOf(d.id)} ${v != null ? fmt1(v) : '–'}`}
                      >
                        <span className={`text-[10px] font-black ${muted}`} aria-hidden>
                          {initials(d.id)}
                        </span>
                        <span className={`block h-1.5 rounded-full overflow-hidden ${track}`} aria-hidden>
                          <span
                            className="block h-full rounded-full transition-[width] duration-700 ease-out"
                            style={{ width: `${revealing || v == null ? 0 : v * 10}%`, background: personById.get(d.id)?.color }}
                          />
                        </span>
                        <span
                          className={`text-right text-[12px] font-extrabold tabular-nums ${
                            v == null ? muted : v === hiK && present.length > 1 ? accent : 'text-charcoal dark:text-white'
                          }`}
                          aria-hidden
                        >
                          {v != null ? fmt1(v) : '–'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
          {(someMissing || undetailed.length > 0) && (
            <p className={`text-[12px] leading-relaxed font-semibold ${muted}`}>
              {[
                someMissing ? t('verdict.criteriaHintMissing') : null,
                undetailed.length
                  ? t(undetailed.length > 1 ? 'verdict.criteriaNoDetailMany' : 'verdict.criteriaNoDetailOne', { names: listNames(undetailed.map(nameOf), t) })
                  : null,
              ]
                .filter(Boolean)
                .join(' ')}
            </p>
          )}
          <p
            key={focus ?? 'tous'}
            className="vd-rise mt-1 pt-3.5 border-t border-sand dark:border-white/10 text-[15px] leading-[1.4] font-extrabold text-charcoal dark:text-white"
          >
            {phrase}
          </p>
        </section>
      )}

      {key && (
        <ReviewSummaryTile
          summary={summary}
          loading={summaryLoading}
          t={t}
          nameOf={nameOf}
          personById={personById}
          valueOf={valueOf}
          detailed={detailed}
          dim={dim}
          blocked={p.blocked}
          silent={silent}
          onReadReviews={() => reviewsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
        />
      )}

      <button
        onClick={() => {
          haptics.soft();
          setSharing(true);
        }}
        className={`${btnPrimary} w-full gap-2 mt-2`}
      >
        <Share2 size={16} strokeWidth={2.4} />
        {t('groupStory.open')}
      </button>

      {sharing && (
        <GroupStorySheet
          spaceName={p.spaceName}
          title={movie.title}
          posterUrl={movie.poster_url}
          note={fmt1(avg)}
          countLine={t('groupStory.count', { n: String(raterIds.length), total: String(p.people.length) })}
          raters={[...raterIds]
            .sort((a, b) => valueOf(b) - valueOf(a))
            .map((id) => {
              const person = personById.get(id);
              return {
                name: person?.name || t('shared.member'),
                note: fmt1(valueOf(id)),
                value: valueOf(id),
                color: person?.color ?? '#3E5238',
                avatarUrl: person?.avatarUrl,
              };
            })}
          onClose={() => setSharing(false)}
          onToast={p.onToast}
        />
      )}


      <div className="flex flex-col gap-8 px-2 pt-6">
      {bets.length > 0 && !revealing && (
        <section className="flex flex-col gap-2.5">
          <h3 className={label}>{t('verdict.yourBets')}</h3>
          {bets.map((b) => {
            const person = personById.get(b.id);
            return (
              <div key={b.id} className="flex items-center gap-2.5">
                {person && <Avatar person={person} size={26} />}
                <span className="flex-1 min-w-0 text-[12.5px] font-semibold text-charcoal dark:text-white">
                  {t('verdict.betLine', { guess: fmt1(b.g), name: nameOf(b.id), real: fmt1(b.real) })}
                </span>
                <em
                  className={`not-italic shrink-0 text-[10.5px] font-black px-2 py-1 rounded-lg ${
                    b.res === 'hit'
                      ? 'bg-forest text-white dark:bg-bitter-lime dark:text-charcoal'
                      : b.res === 'near'
                        ? 'bg-forest/10 text-forest dark:bg-bitter-lime/10 dark:text-bitter-lime'
                        : 'bg-sand text-stone-600 dark:bg-white/10 dark:text-stone-300'
                  }`}
                >
                  {t(`verdict.bet.${b.res}`)}
                </em>
              </div>
            );
          })}
        </section>
      )}

      <section ref={reviewsRef} aria-label={t('verdict.quotesTitle')} className="scroll-mt-4 flex flex-col gap-3 pt-7 border-t border-sand dark:border-white/10">
        <h3 className={label}>{t('verdict.quotesTitle')}</h3>
        {reviewers.length === 0 && <p className={`text-[14px] leading-relaxed font-semibold ${muted}`}>{t('verdict.noReview')}</p>}
        {reviewers.map((id) => {
          const r = ratingOf(id)!;
          const person = personById.get(id);
          const isMe = id === currentUserId;
          const hidden = p.blocked.has(id);
          const reactions = extras.reactions.filter((x) => x.rating_id === r.id);
          return (
            <div key={id} className="space-y-1.5">
              <div className="flex gap-2.5 items-start">
                {person && <Avatar person={person} size={30} />}
                <div className="flex-1 min-w-0 rounded-[4px_18px_18px_18px] bg-sand dark:bg-[#1a1a1a] px-3.5 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <b className="text-[12px] font-black text-charcoal dark:text-white">
                      {nameOf(id)} · {fmt1(ratingValue(r))}
                    </b>
                    {!isMe && (
                      <button
                        onClick={() => p.onReport({ contentType: 'review', contentId: r.id, reportedUserId: id, reportedName: nameOf(id), snapshot: r.review })}
                        aria-label={t('moderation.report')}
                        className="w-7 h-7 -mr-1.5 -my-1 flex items-center justify-center text-stone-400 dark:text-stone-500"
                      >
                        <Flag size={11} />
                      </button>
                    )}
                  </div>
                  <p className={`mt-1 text-[14px] leading-relaxed font-medium ${hidden ? 'italic text-stone-500' : 'text-charcoal dark:text-stone-200'}`}>
                    {hidden ? t('moderation.hiddenReview') : r.review}
                  </p>
                </div>
              </div>
              {!hidden && (
                <div className="flex flex-wrap gap-1.5 pl-[40px]">
                  {REACTIONS.map((emoji) => {
                    const who = reactions.filter((x) => x.emoji === emoji).map((x) => x.profile_id);
                    const mine = who.includes(currentUserId);
                    if (isMe && !who.length) return null;
                    if (!isMe && !iRated && !who.length) return null;
                    return (
                      <button
                        key={emoji}
                        disabled={isMe || !iRated}
                        onClick={() => toggleReaction(r.id, emoji, !mine)}
                        aria-pressed={mine}
                        className={`h-8 px-2.5 rounded-full text-[11px] font-extrabold flex items-center gap-1 transition-colors ${
                          mine
                            ? 'bg-charcoal text-white dark:bg-white dark:text-charcoal'
                            : 'bg-white dark:bg-[#161616] border border-sand dark:border-white/10 text-stone-600 dark:text-stone-300'
                        }`}
                      >
                        <span className="text-[13px]">{emoji}</span>
                        {who.length > 0 && who.map(nameOf).join(', ')}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
        {iRated && !p.myRating?.review && (
          <button onClick={p.onRate} className={`${btnPrimary} w-full mt-1`}>
            {t('verdict.writeReview')}
          </button>
        )}
      </section>

      {showDebate && (
        <section className="flex flex-col gap-3 pt-7 border-t border-sand dark:border-white/10">
          <h3 className={label}>{t('verdict.debateTitle')}</h3>
          {messages.length === 0 && <p className={`text-[13px] font-semibold ${muted}`}>{t('verdict.debateEmpty')}</p>}
          {messages.map((m) => {
            const mine = m.profile_id === currentUserId;
            const person = personById.get(m.profile_id);
            const hidden = p.blocked.has(m.profile_id);
            return (
              <div key={m.id} className={`flex gap-2 items-end ${mine ? 'flex-row-reverse' : ''}`}>
                {person && <Avatar person={person} size={24} />}
                <div
                  className={`max-w-[78%] rounded-2xl px-3 py-2 text-[13px] font-medium leading-snug ${
                    mine ? 'bg-charcoal text-white dark:bg-white dark:text-charcoal rounded-br-[4px]' : 'bg-sand dark:bg-[#1a1a1a] text-charcoal dark:text-stone-200 rounded-bl-[4px]'
                  }`}
                >
                  {hidden ? <i className="text-stone-500">{t('moderation.hiddenReview')}</i> : m.body}
                </div>
                {mine ? (
                  <button
                    onClick={async () => {
                      await deleteDebate(m.id);
                      p.onChanged();
                    }}
                    aria-label={t('verdict.debateDelete')}
                    className="w-7 h-7 flex items-center justify-center text-stone-400"
                  >
                    <X size={12} />
                  </button>
                ) : (
                  <button
                    onClick={() =>
                      p.onReport({ contentType: 'debate_message', contentId: m.id, reportedUserId: m.profile_id, reportedName: nameOf(m.profile_id), snapshot: m.body })
                    }
                    aria-label={t('moderation.report')}
                    className="w-7 h-7 flex items-center justify-center text-stone-400"
                  >
                    <Flag size={11} />
                  </button>
                )}
              </div>
            );
          })}
          {iRated && (
            <div className="flex gap-2 items-center pt-1">
              <input
                value={draft}
                onChange={(e) => setDraft(e.target.value.slice(0, DEBATE_MAX))}
                onKeyDown={(e) => e.key === 'Enter' && send()}
                maxLength={DEBATE_MAX}
                placeholder={t('verdict.debatePlaceholder')}
                aria-label={t('verdict.debatePlaceholder')}
                className="flex-1 min-w-0 h-11 rounded-2xl bg-sand dark:bg-[#1a1a1a] px-3.5 text-[13px] font-semibold text-charcoal dark:text-white placeholder:text-stone-500 outline-none focus:ring-2 focus:ring-forest/30"
              />
              <button
                onClick={send}
                disabled={sending || !draft.trim()}
                aria-label={t('verdict.debateSend')}
                className="w-11 h-11 rounded-2xl bg-charcoal dark:bg-white text-white dark:text-charcoal flex items-center justify-center disabled:opacity-40 active:scale-95 transition-transform"
              >
                <Send size={15} />
              </button>
            </div>
          )}
          {iRated && draft.length > DEBATE_MAX - 30 && <p className="text-right text-[10px] font-bold text-stone-500">{DEBATE_MAX - draft.length}</p>}
        </section>
      )}

      {skippedNames.length > 0 && <p className={`text-[12px] font-semibold ${muted}`}>{t('verdict.skippedOut', { names: listNames(skippedNames, t) })}</p>}

      <button onClick={p.onRate} className={secondary}>
        {p.myRating ? t('shared.editVerdict') : t('verdict.seenItToo')}
      </button>
      </div>
    </>
  );
};

export default VerdictSheet;
