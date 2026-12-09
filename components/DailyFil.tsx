import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Minus, Plus, Share2, X } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { haptics } from '../utils/haptics';
import { resizeTmdbImage, tmdbImage } from '../utils/tmdbImage';
import { avatarSrc } from '../utils/avatar';
import { DAILY_FILMS } from '../config/dailyFilms';
import {
  MAX_TRIES,
  PoolFilm,
  betGap,
  duelFor,
  firstCardFor,
  higherRounds,
  soloGameFor,
  histogram,
  mysteryZoom,
  parisDay,
  planFor,
  previousDay,
  rulerPos,
  streakOf,
} from '../utils/dailyFil';
import { Movie } from '../types';
import { findCollectionWork, isWatchedWork } from '../utils/collectionRules';
import { getDisplayWeightedRating, hasVerdict } from '../utils/rating';
import { CollectItem, DuelGame, HigherGame, Owned } from './DailyFilSolo';
import {
  BetCandidate,
  DayResults,
  FilPerson,
  FriendDefense,
  KeepCandidate,
  MysteryDetails,
  dayResults,
  doneDays,
  fetchBet,
  fetchFriendDefenses,
  fetchKeep,
  localAnswer,
  mysteryDetails,
  readReminder,
  saveAnswer,
  sendDefense,
  writeReminder,
} from '../services/dailyFil';
import { enablePushNotifications, hasPushSubscription } from '../services/pushNotifications';

/**
 * Le Fil du jour : trois cartes, trois minutes.
 *
 * 1. Un jeu solo, un jour sur deux : « Plus ou moins » (le public a préféré
 *    lequel ?) ou « Le duel du jour » (tu en gardes un seul). Il marche sans
 *    pote. Un jour sur trois, quand un pote vient de noter un film, le pari
 *    prend sa place : deviner sa note.
 * 2. « Tu maintiens ? » : ta note la plus loin de celles de tes potes. On la
 *    défend en une phrase, que les potes liront, ou on la corrige.
 * 3. Le film mystère : une image du film, très serrée, qui s'élargit à chaque
 *    erreur. Le même pour tout le monde (utils/dailyFil).
 * Puis le récap : la série, les défenses des potes, le rappel de 19 h et les
 * actus du jour.
 *
 * Chaque carte laisse une trace (une note devinée, défendue ou corrigée) :
 * c'est la règle du Fil, pas un sondage de plus.
 */
interface Props {
  onClose: () => void;
  /** « Les actus du jour » : le fil d'actus ciné et séries. */
  onOpenNews: () => void;
  /** « Je change » : la nouvelle note du film, enregistrée comme depuis sa fiche. */
  onChangeRating: (tmdbId: number, rating: number) => boolean;
  /** La collection, pour savoir ce que les jeux solo peuvent y ajouter. */
  movies: Movie[];
  /** La trace des jeux solo : des films en Vu (noté ou non) ou À voir. */
  onCollect: (items: CollectItem[]) => void;
}

type Step = 'bet' | 'higher' | 'duel' | 'keep' | 'mystery' | 'end';

const LIME = '#D9FF00';
const ORANGE = '#F08A24';
const scoreColor = (v: number) => (v >= 7 ? LIME : v >= 5 ? '#ffffff' : ORANGE);
const big = (url: string | null | undefined): string | null => resizeTmdbImage(url, 'w780') ?? null;
const RISE = 'fil-rise';

/** Une pastille de personne : sa photo, ou son initiale. */
const Face: React.FC<{ person: FilPerson; size: number; bg?: string; label?: string }> = ({ person, size, bg = '#2a2a2a', label }) => {
  const src = avatarSrc(person.avatar);
  return (
    <span
      className="grid shrink-0 place-items-center overflow-hidden rounded-full font-black text-[#111] shadow-[0_0_0_3px_#0c0c0c]"
      style={{ width: size, height: size, background: src ? '#2a2a2a' : bg, fontSize: Math.round(size * 0.4) }}
      aria-hidden="true"
    >
      {src ? <img src={src} alt="" onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }} className="h-full w-full object-cover" /> : (label ?? person.name.slice(0, 1).toUpperCase())}
    </span>
  );
};

const Header: React.FC<{ count: number; at: number; label: string; onClose: () => void; closeLabel: string; done?: boolean; extra?: React.ReactNode }> = ({
  count,
  at,
  label,
  onClose,
  closeLabel,
  done,
  extra,
}) => (
  <div className="relative z-10 shrink-0 pt-[calc(env(safe-area-inset-top,0px)+10px)]">
    <div className="flex items-center gap-1.5 pl-5 pr-3">
      {Array.from({ length: count }, (_, i) => (
        <i key={i} className="block h-[3px] flex-1 rounded-full" style={{ background: done ? LIME : i <= at ? '#fff' : 'rgba(255,255,255,0.25)' }} />
      ))}
      <button type="button" onClick={onClose} aria-label={closeLabel} className="ml-1 grid h-11 w-11 place-items-center text-white">
        <X size={20} strokeWidth={2.2} />
      </button>
    </div>
    <div className="flex items-center justify-between pl-5 pr-6">
      <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-white/85">{label}</p>
      {extra}
    </div>
  </div>
);

/** L'affiche (ou l'image) en plein écran, fondue dans le noir vers le bas. */
const Backdrop: React.FC<{ src: string | null; height?: string; position?: string; zoom?: number; origin?: string }> = ({ src, height = '100%', position = 'center 20%', zoom = 1, origin }) =>
  src ? (
    <>
      <div className="absolute inset-x-0 top-0 overflow-hidden" style={{ height }}>
        <img
          src={src}
          alt=""
          onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }}
          className="h-full w-full object-cover transition-transform duration-[600ms] ease-[cubic-bezier(.2,.7,.2,1)]"
          style={{ objectPosition: position, transform: `scale(${zoom})`, transformOrigin: origin }}
        />
      </div>
      <div className="absolute inset-0 bg-[linear-gradient(to_bottom,rgba(12,12,12,0.6)_0%,rgba(12,12,12,0)_16%,rgba(12,12,12,0)_30%,rgba(12,12,12,0.92)_52%,#0c0c0c_64%)]" />
    </>
  ) : null;

const primary = 'h-14 rounded-full bg-forest text-[16px] font-extrabold text-white active:scale-[0.98] transition-transform disabled:opacity-40';
const ghost = 'h-14 rounded-full border border-white/20 px-5 text-[15px] font-bold text-white active:scale-[0.98] transition-transform';
const kicker = 'text-[10px] font-extrabold uppercase tracking-[0.16em] text-[#a8a29e]';

const DailyFil: React.FC<Props> = ({ onClose, onOpenNews, onChangeRating, movies, onCollect }) => {
  const { t, language } = useLanguage();
  const fmt = (n: number) => {
    const r = Math.round(n * 10) / 10;
    const s = Number.isInteger(r) ? String(r) : r.toFixed(1);
    return language === 'fr' ? s.replace('.', ',') : s;
  };
  const day = useMemo(() => parisDay(Date.now()), []);
  const plan = useMemo(() => planFor(DAILY_FILMS, day), [day]);
  const saved = useMemo(() => localAnswer(day), [day]);

  // Les cartes du jour : le pari et « Tu maintiens ? » viennent du compte.
  const [bet, setBet] = useState<BetCandidate | null | undefined>(undefined);
  const [keep, setKeep] = useState<KeepCandidate | null | undefined>(undefined);
  const [defenses, setDefenses] = useState<FriendDefense[]>([]);
  useEffect(() => {
    void fetchBet(day).then((b) => setBet(b ?? null));
    void fetchKeep(day).then((k) => setKeep(k ?? null));
    void fetchFriendDefenses(day).then(setDefenses);
  }, [day]);
  const ready = bet !== undefined && keep !== undefined;
  // La carte 1 : celle déjà jouée aujourd'hui, sinon celle du jour. Le pari ne
  // la prend que sur le film d'un pote : sans pote, on joue seul.
  const first = useMemo(() => {
    if (saved.game) return saved.game;
    if (saved.betGuess != null) return 'bet' as const;
    return firstCardFor(plan.number, bet?.kind === 'friend');
  }, [saved, plan, bet]);
  const steps: Step[] = useMemo(() => {
    const list: Step[] = [];
    if (first !== 'bet' || bet) list.push(first);
    if (keep) list.push('keep');
    list.push('mystery', 'end');
    return list;
  }, [first, bet, keep]);

  // On reprend là où on s'était arrêté.
  const [index, setIndex] = useState<number | null>(null);
  useEffect(() => {
    if (!ready || index !== null) return;
    const doneStep = (s: Step) =>
      s === 'bet'
        ? saved.betGuess != null
        : s === 'higher'
          ? saved.higherScore != null
          : s === 'duel'
            ? saved.duelPick != null
            : s === 'keep'
              ? !!saved.keepChoice
              : s === 'mystery'
                ? saved.found != null
                : false;
    const first = steps.findIndex((s) => !doneStep(s));
    setIndex(first < 0 ? steps.length - 1 : first);
  }, [ready, index, steps, saved]);
  const at = index ?? 0;
  const step = steps[Math.min(at, steps.length - 1)];
  const gameCount = steps.length - 1;
  const next = () => {
    haptics.soft();
    setIndex((i) => Math.min((i ?? 0) + 1, steps.length - 1));
  };

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  /* ——— 1. Le pari ——— */
  const [guess, setGuess] = useState(saved.betGuess ?? 7);
  const [locked, setLocked] = useState(saved.betGuess != null);
  const lockBet = () => {
    if (!bet) return;
    haptics.medium();
    setLocked(true);
    void saveAnswer(day, { game: 'bet', betMovieId: bet.movie_id ?? null, betTmdbId: bet.tmdb_id, betGuess: guess, betActual: bet.rating });
  };
  const gap = bet ? betGap(guess, bet.rating) : 0;
  const verdict = gap < 0.5 ? t('fil.bullseye') : t(gap < 1.5 ? 'fil.offBy1' : 'fil.offBy', { n: fmt(gap) });
  const whenSeen = (iso?: string) => {
    if (!iso) return '';
    let d = parisDay(Date.parse(iso));
    let n = 0;
    while (d < day && n < 60) {
      d = nextDay(d);
      n += 1;
    }
    return n <= 0 ? t('fil.seenToday') : n === 1 ? t('fil.seenYesterday') : t('fil.seenDaysAgo', { n });
  };

  /* ——— 1 bis. Les jeux solo ——— */
  // Ni le film mystère ni ses leurres : ils servent à la carte 3.
  const exclude = useMemo(() => plan.mystery.options.map((f) => f.id), [plan]);
  const rounds = useMemo(() => higherRounds(DAILY_FILMS, plan.number, exclude), [plan, exclude]);
  const duel = useMemo(() => duelFor(DAILY_FILMS, plan.number, exclude), [plan, exclude]);
  const owned = (tmdbId: number): Owned => {
    const work = findCollectionWork(movies, { tmdbId, mediaType: 'movie' });
    if (!work) return null;
    if (!isWatchedWork(work)) return { kind: 'want' };
    return hasVerdict(work) ? { kind: 'rated', rating: getDisplayWeightedRating(work) } : { kind: 'seen' };
  };
  const [higherScore, setHigherScore] = useState<number | null>(saved.higherScore ?? null);
  const [duelPick, setDuelPick] = useState<number | null>(saved.duelPick ?? null);
  const saveHigher = (score: number) => {
    setHigherScore(score);
    return saveAnswer(day, { game: 'higher', higherScore: score });
  };
  const saveDuel = (pick: number) => {
    setDuelPick(pick);
    return saveAnswer(day, { game: 'duel', duelPick: pick });
  };

  /* ——— 2. « Tu maintiens ? » ——— */
  type KeepMode = 'ask' | 'defend' | 'sent' | 'change' | 'changed';
  const [keepMode, setKeepMode] = useState<KeepMode>(saved.keepChoice === 'keep' ? 'sent' : saved.keepChoice === 'change' ? 'changed' : 'ask');
  const [why, setWhy] = useState('');
  const [sending, setSending] = useState(false);
  const [newNote, setNewNote] = useState<number | null>(saved.keepTo ?? null);
  const mine = keep ? (keepMode === 'changed' || keepMode === 'change') && newNote != null ? newNote : keep.rating : 0;
  const defend = async () => {
    if (!keep || !why.trim() || sending) return;
    setSending(true);
    haptics.medium();
    await sendDefense({ day, tmdbId: keep.tmdb_id, title: keep.title, posterUrl: keep.poster_url, rating: keep.rating, body: why });
    void saveAnswer(day, { keepTmdbId: keep.tmdb_id, keepChoice: 'keep', keepFrom: keep.rating, keepTo: keep.rating });
    setSending(false);
    setKeepMode('sent');
  };
  const applyChange = () => {
    if (!keep || newNote == null) return;
    if (!onChangeRating(keep.tmdb_id, newNote)) return;
    haptics.success();
    void saveAnswer(day, { keepTmdbId: keep.tmdb_id, keepChoice: 'change', keepFrom: keep.rating, keepTo: newNote });
    setKeepMode('changed');
  };

  /* ——— 3. Le film mystère ——— */
  const [details, setDetails] = useState<MysteryDetails | null>(null);
  useEffect(() => {
    void mysteryDetails(plan.mystery.film.id).then(setDetails);
  }, [plan]);
  const [wrong, setWrong] = useState<number[]>([]);
  const [solved, setSolved] = useState<boolean | null>(saved.found != null ? !!saved.found : null);
  const misses = solved == null ? wrong.length : solved ? wrong.length : MAX_TRIES;
  const over = solved != null;
  const tries = solved ? (saved.found && wrong.length === 0 ? saved.tries ?? 1 : wrong.length + 1) : MAX_TRIES;
  const guessFilm = (f: PoolFilm) => {
    if (over || wrong.includes(f.id)) return;
    if (f.id === plan.mystery.film.id) {
      haptics.success();
      setSolved(true);
      void saveAnswer(day, { tries: wrong.length + 1, found: true });
    } else {
      haptics.error();
      const now = [...wrong, f.id];
      setWrong(now);
      if (now.length >= MAX_TRIES) {
        setSolved(false);
        void saveAnswer(day, { tries: MAX_TRIES, found: false });
      }
    }
  };
  const [results, setResults] = useState<DayResults | null>(null);
  useEffect(() => {
    if (over) void dayResults(day).then(setResults);
  }, [over, day]);
  // En w1280 : l'image est d'abord agrandie 2,6 fois.
  const mysteryImage = details?.backdrop ? tmdbImage(details.backdrop, 'w1280') : null;
  const clueRows = [
    { k: t('fil.clueYear'), v: String(plan.mystery.film.y) },
    { k: t('fil.clueDirectorK'), v: details?.director ?? '—' },
    { k: t('fil.clueActorK'), v: details?.actor ?? '—' },
  ];
  const foundShare = results && results.players >= 3 ? Math.round((results.found / results.players) * 100) : null;
  const friendsFound = (results?.friends ?? []).filter((f) => f.found && f.tries);

  /* ——— Le récap ——— */
  const [streak, setStreak] = useState<number | null>(null);
  const [week, setWeek] = useState<{ label: string; done: boolean }[]>([]);
  const [reminder, setReminder] = useState<boolean | null>(null);
  const [reminderError, setReminderError] = useState<string | null>(null);
  useEffect(() => {
    if (step !== 'end') return;
    let alive = true;
    (async () => {
      await saveAnswer(day, { done: true });
      const days = await doneDays();
      days.add(day);
      const list: { label: string; done: boolean }[] = [];
      let d = day;
      for (let i = 0; i < 7; i++) {
        const label = new Date(`${d}T12:00:00Z`).toLocaleDateString(language === 'fr' ? 'fr-FR' : 'en-GB', { weekday: 'narrow', timeZone: 'UTC' });
        list.unshift({ label: label.toUpperCase(), done: days.has(d) });
        d = previousDay(d);
      }
      const on = await readReminder();
      if (!alive) return;
      setStreak(streakOf(days, day));
      setWeek(list);
      setReminder(on);
    })();
    return () => {
      alive = false;
    };
  }, [step, day, language]);
  const toggleReminder = async () => {
    if (reminder === null) return;
    haptics.soft();
    setReminderError(null);
    if (!reminder && !(await hasPushSubscription())) {
      const res = await enablePushNotifications();
      if (res.ok === false) {
        setReminderError(res.message);
        return;
      }
    }
    const nextValue = !reminder;
    setReminder(nextValue);
    if (!(await writeReminder(nextValue))) setReminder(!nextValue);
  };
  const shareText = () => {
    const parts = [
      locked && bet ? t('fil.shareBet', { v: verdict }) : null,
      first === 'higher' && higherScore != null ? t('fil.solo.shareHigher', { n: higherScore }) : null,
      first === 'duel' && duelPick != null ? (duelPick < 0 ? t('fil.solo.shareDuelNone') : t('fil.solo.shareDuel', { title: [duel.a, duel.b][duelPick].t })) : null,
      keepMode === 'sent' && keep ? t('fil.shareKept', { n: fmt(keep.rating), title: keep.title }) : null,
      solved ? t('fil.shareFoundShort', { n: tries }) : solved === false ? t('fil.shareMissedShort') : null,
    ].filter(Boolean);
    return `The Bitter · ${t('fil.number', { n: String(plan.number) })} : ${parts.join(' · ')}`;
  };
  const share = async () => {
    const text = shareText();
    try {
      if (navigator.share) await navigator.share({ text, url: 'https://thebitter.watch' });
      else await navigator.clipboard.writeText(`${text} https://thebitter.watch`);
    } catch {
      // Partage annulé.
    }
  };

  const label = (key: string) => `${t('fil.number', { n: String(plan.number) })} · ${t(key)}`;
  const soloCommon = {
    owned,
    day,
    onCollect,
    onNext: next,
  };
  const header = (key: string, extra?: React.ReactNode) => (
    <Header count={gameCount} at={at} label={label(key)} onClose={onClose} closeLabel={t('common.close')} done={step === 'end'} extra={extra} />
  );

  let body: React.ReactNode = null;

  if (!ready || index === null) {
    body = (
      <div className="flex flex-1 flex-col">
        {header('fil.title')}
        <div className="flex flex-1 items-center justify-center">
          <span className="h-8 w-8 animate-spin rounded-full border-2 border-white/20 border-t-white" aria-label={t('fil.loading')} />
        </div>
      </div>
    );
  } else if (step === 'bet' && bet) {
    const people = [
      ...bet.others.map((o) => ({ p: o as FilPerson, v: o.guess, size: 22, top: 4, bg: '#7FB2E5' })),
      ...(bet.friend ? [{ p: bet.friend, v: bet.rating, size: 28, top: 22, bg: ORANGE }] : []),
      { p: { name: t('fil.you'), avatar: null }, v: guess, size: 28, top: 22, bg: LIME, label: '★' },
    ];
    body = (
      <>
        <Backdrop src={big(bet.poster_url)} position="center 18%" zoom={locked ? 1.06 : 1} />
        {header('fil.betTitle')}
        <div className="absolute inset-x-6 bottom-[calc(env(safe-area-inset-bottom,0px)+28px)] flex flex-col">
          <div className="flex items-center gap-3">
            {bet.friend ? (
              <Face person={bet.friend} size={44} bg={ORANGE} />
            ) : (
              <span className="grid h-11 w-11 place-items-center rounded-full bg-white text-[13px] font-black text-[#111]">{bet.count}</span>
            )}
            <p className="text-[14px] font-bold leading-snug text-[#e7e5e4]">
              {bet.friend ? t('fil.friendSaw', { name: bet.friend.name, when: whenSeen(bet.watched_at) }) : t('fil.membersRated', { n: bet.count ?? 0 })}
              <br />
              <span className="font-semibold text-[#a8a29e]">{bet.friend ? t('fil.andRatedIt') : t('fil.guessAverage')}</span>
            </p>
          </div>
          <h1 className="mt-3.5 text-[40px] font-black leading-[0.94] tracking-[-0.06em]">{bet.title}</h1>

          {!locked ? (
            <>
              <p className={`${kicker} mt-6`}>{t('fil.betQuestion')}</p>
              <div className="mt-1.5 flex items-center justify-between">
                <button type="button" onClick={() => { haptics.soft(); setGuess((g) => Math.max(1, g - 1)); }} aria-label={t('fil.betLower')} className="grid h-14 w-14 place-items-center rounded-full border border-white/20 bg-[#161616]">
                  <Minus size={22} strokeWidth={2.4} />
                </button>
                <p aria-live="polite" className="text-[128px] font-black leading-[0.9] tracking-[-0.08em] tabular-nums" style={{ color: scoreColor(guess) }}>
                  {guess}
                </p>
                <button type="button" onClick={() => { haptics.soft(); setGuess((g) => Math.min(10, g + 1)); }} aria-label={t('fil.betHigher')} className="grid h-14 w-14 place-items-center rounded-full border border-white/20 bg-[#161616]">
                  <Plus size={22} strokeWidth={2.4} />
                </button>
              </div>
              <div className="mt-3.5 grid grid-cols-10 gap-1" aria-hidden="true">
                {Array.from({ length: 10 }, (_, i) => (
                  <span key={i} className="h-1.5 rounded-full transition-colors" style={{ background: i < guess ? scoreColor(guess) : 'rgba(255,255,255,0.14)' }} />
                ))}
              </div>
              <button type="button" onClick={lockBet} className={`${primary} mt-5`}>
                {t('fil.betLock', { n: guess })}
              </button>
            </>
          ) : (
            <>
              <div className={`${RISE} mt-5 flex items-end gap-4`}>
                <p className="text-[112px] font-black leading-[0.8] tracking-[-0.08em] text-bitter-lime">{fmt(bet.rating)}</p>
                <div className="min-w-0 pb-1.5">
                  <p className="text-[22px] font-black tracking-[-0.04em]" style={{ color: gap < 1.5 ? LIME : '#fff' }}>
                    {verdict}
                  </p>
                  {bet.comment && <p className="mt-1.5 line-clamp-2 text-[15px] font-bold italic text-[#e7e5e4]">« {bet.comment} »</p>}
                </div>
              </div>
              {bet.criteria && bet.criteria.some((c) => c.value != null) && (
                <div className={`${RISE} mt-4 flex gap-5 [animation-delay:.08s]`}>
                  {bet.criteria.filter((c) => c.value != null).slice(0, 4).map((c, i) => (
                    <p key={i} className="min-w-0 text-[11px] font-bold leading-tight text-[#a8a29e]">
                      <span className="block truncate">{c.label ?? t(`fil.crit.${c.key}`)}</span>
                      <b className="text-[20px] font-black text-white">{fmt(c.value!)}</b>
                    </p>
                  ))}
                </div>
              )}
              <div className={`${RISE} relative mt-5 h-[74px] [animation-delay:.16s]`}>
                <span className="absolute inset-x-0 top-[34px] h-1 rounded-full bg-white/[0.14]" />
                <span
                  className="absolute top-[34px] h-1 rounded-full bg-bitter-lime"
                  style={{ left: `${rulerPos(Math.min(guess, bet.rating))}%`, width: `${rulerPos(Math.max(guess, bet.rating)) - rulerPos(Math.min(guess, bet.rating))}%` }}
                />
                {people.map((m, i) => (
                  <span key={i} className="absolute -translate-x-1/2" style={{ left: `${rulerPos(m.v)}%`, top: m.top }}>
                    <Face person={m.p} size={m.size} bg={m.bg} label={'label' in m ? (m as { label: string }).label : undefined} />
                  </span>
                ))}
                <span className="absolute bottom-0 left-0 text-[10px] font-bold text-[#78716c]">1</span>
                <span className="absolute bottom-0 right-0 text-[10px] font-bold text-[#78716c]">10</span>
                <span className="absolute bottom-0 left-1/2 -translate-x-1/2 whitespace-nowrap text-[11px] font-bold text-[#a8a29e]">
                  {[`${t('fil.you')} ${guess}`, ...bet.others.slice(0, 2).map((o) => `${o.name} ${o.guess}`)].join(' · ')}
                </span>
              </div>
              <button type="button" onClick={next} className={`${primary} ${RISE} mt-5 [animation-delay:.24s]`}>
                {t('fil.next')}
              </button>
            </>
          )}
        </div>
      </>
    );
  } else if (step === 'higher') {
    body = (
      <HigherGame
        {...soloCommon}
        header={(extra) => header('fil.solo.higherTitle', extra)}
        rounds={rounds}
        savedScore={saved.higherScore ?? null}
        onSave={saveHigher}
      />
    );
  } else if (step === 'duel') {
    body = (
      <DuelGame
        {...soloCommon}
        header={(extra) => header('fil.solo.duelTitle', extra)}
        duel={duel}
        savedPick={saved.duelPick ?? null}
        onSave={saveDuel}
      />
    );
  } else if (step === 'keep' && keep) {
    const showHisto = keep.members.count >= 3;
    const bars = histogram(keep.members.dist);
    const myCol = Math.min(10, Math.max(1, Math.round(mine)));
    const friendsAt = (v: number) => keep.friends.filter((f) => Math.min(10, Math.max(1, Math.round(f.rating))) === v);
    const caption = [
      ...keep.friends.slice(0, 3).map((f) => `${f.name} ${fmt(f.rating)}`),
      keep.members.avg != null && keep.members.count > 0 ? t('fil.membersAvg', { n: fmt(keep.members.avg) }) : null,
    ]
      .filter(Boolean)
      .join(' · ');
    const names = keep.friends.slice(0, 3).map((f) => f.name);
    body = (
      <>
        <Backdrop src={big(keep.poster_url)} height="62%" position="center 22%" />
        {header('fil.keepTitle')}
        <div className="absolute inset-x-6 bottom-[calc(env(safe-area-inset-bottom,0px)+28px)] flex flex-col">
          <p className={kicker}>{t(keep.basis === 'friends' ? 'fil.keepFarFriends' : 'fil.keepFarMembers')}</p>
          <h1 className="mt-2.5 text-[38px] font-black leading-[0.95] tracking-[-0.06em]">
            {t('fil.youGave', { title: keep.title }).split('{n}')[0]}
            <span style={{ color: scoreColor(keep.rating) }}>{fmt(keep.rating)}</span>
            {t('fil.youGave', { title: keep.title }).split('{n}')[1]}
          </h1>

          {showHisto ? (
            <>
              <div className="mt-5 grid h-[140px] grid-cols-10 items-end gap-[5px]" aria-hidden="true">
                {bars.map((h, i) => {
                  const v = i + 1;
                  const me = v === myCol;
                  return (
                    <div key={v} className="flex h-full flex-col items-center justify-end gap-1">
                      {friendsAt(v).map((f, j) => (
                        <Face key={j} person={f} size={22} bg="#E8D5B0" />
                      ))}
                      {me && <Face person={{ name: t('fil.you'), avatar: null }} size={30} bg={LIME} label="★" />}
                      <span className="w-full rounded-t-md rounded-b-sm transition-colors" style={{ height: Math.max(3, Math.round(h * 84)), background: me ? scoreColor(mine) : 'rgba(255,255,255,0.16)' }} />
                    </div>
                  );
                })}
              </div>
              <div className="mt-1.5 grid grid-cols-10 gap-[5px]" aria-hidden="true">
                {bars.map((_, i) => (
                  <span key={i} className="text-center text-[10px] font-extrabold" style={{ color: i + 1 === myCol ? '#fff' : '#57534e' }}>
                    {i + 1}
                  </span>
                ))}
              </div>
            </>
          ) : (
            <div className="mt-5 flex flex-wrap gap-[18px]">
              <span className="flex flex-col items-center gap-1.5">
                <span className="grid h-[46px] w-[46px] place-items-center rounded-full text-[16px] font-black text-[#111]" style={{ background: scoreColor(mine) }}>
                  {fmt(mine)}
                </span>
                <span className="text-[11px] font-extrabold">{t('fil.you')}</span>
              </span>
              {keep.friends.slice(0, 4).map((f, i) => (
                <span key={i} className="flex flex-col items-center gap-1.5">
                  <span className="grid h-[46px] w-[46px] place-items-center rounded-full text-[16px] font-black text-[#111]" style={{ background: scoreColor(f.rating) }}>
                    {fmt(f.rating)}
                  </span>
                  <span className="max-w-[60px] truncate text-[11px] font-bold text-[#a8a29e]">{f.name}</span>
                </span>
              ))}
            </div>
          )}
          {caption && <p className="mt-2 text-[12px] text-[#a8a29e]">{caption}</p>}

          {keepMode === 'ask' && (
            <div className={`${RISE} mt-5 grid grid-cols-2 gap-2`}>
              <button type="button" onClick={() => { haptics.soft(); setKeepMode('defend'); }} className={primary}>
                {t('fil.keepYes')}
              </button>
              <button type="button" onClick={() => { haptics.soft(); setNewNote(Math.round(keep.rating)); setKeepMode('change'); }} className={`${ghost} px-0`}>
                {t('fil.keepNo')}
              </button>
            </div>
          )}

          {keepMode === 'defend' && (
            <div className={RISE}>
              <label htmlFor="fil-why" className={`${kicker} mt-5 block`}>
                {t('fil.defendLabel', { n: fmt(keep.rating) })}
              </label>
              <input
                id="fil-why"
                value={why}
                onChange={(e) => setWhy(e.target.value)}
                maxLength={160}
                autoFocus
                placeholder={t('fil.defendPlaceholder')}
                className="mt-2.5 h-14 w-full rounded-[18px] border border-white/20 bg-[#161616] px-4 text-[15px] font-semibold text-white placeholder:text-[#78716c] focus:border-white focus:outline-none"
              />
              <p className="mt-2 text-[12px] leading-snug text-[#a8a29e]">
                {names.length ? t('fil.defendWho', { names: names.join(', ') }) : t('fil.defendNoFriends')}
              </p>
              <div className="mt-3 flex gap-2.5">
                <button type="button" onClick={() => setKeepMode('ask')} className={ghost}>
                  {t('fil.back')}
                </button>
                <button type="button" onClick={defend} disabled={!why.trim() || sending} className={`${primary} flex-1`}>
                  {t('fil.defendSend')}
                </button>
              </div>
            </div>
          )}

          {keepMode === 'sent' && (
            <>
              <div className={`${RISE} mt-5 -rotate-[1.5deg] rounded-[24px] border border-white/10 bg-[#161616] px-4 pb-[18px] pt-4`}>
                <p className="text-[12px] font-bold text-[#a8a29e]">{t('fil.defendSent')}</p>
                <p className="mt-2.5 text-[20px] font-black leading-tight tracking-[-0.03em]">« {why.trim() || t('fil.defendDone')} »</p>
              </div>
              <button type="button" onClick={next} className={`${primary} ${RISE} mt-4 [animation-delay:.12s]`}>
                {t('fil.next')}
              </button>
            </>
          )}

          {(keepMode === 'change' || keepMode === 'changed') && (
            <div className={RISE}>
              <p className="mt-5 text-[15px] font-extrabold" style={{ color: keepMode === 'changed' ? LIME : '#a8a29e' }}>
                {keepMode === 'changed' && newNote != null ? t('fil.changed', { from: fmt(keep.rating), to: fmt(newNote) }) : t('fil.changePick')}
              </p>
              {keepMode === 'change' && (
                <div className="mt-2.5 grid grid-cols-5 gap-2">
                  {Array.from({ length: 10 }, (_, i) => i + 1).map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => { haptics.soft(); setNewNote(v); }}
                      aria-pressed={newNote === v}
                      className="h-12 rounded-2xl border text-[17px] font-black"
                      style={newNote === v ? { background: '#fff', color: '#111', borderColor: '#fff' } : { background: '#161616', color: '#fff', borderColor: 'rgba(255,255,255,0.14)' }}
                    >
                      {v}
                    </button>
                  ))}
                </div>
              )}
              <div className="mt-3.5 flex gap-2.5">
                {keepMode === 'change' && (
                  <button type="button" onClick={() => setKeepMode('ask')} className={ghost}>
                    {t('fil.back')}
                  </button>
                )}
                {keepMode === 'change' ? (
                  <button type="button" onClick={applyChange} disabled={newNote == null || Math.abs((newNote ?? 0) - keep.rating) < 0.05} className={`${primary} flex-1`}>
                    {t('fil.changeSave', { n: newNote ?? '' })}
                  </button>
                ) : (
                  <button type="button" onClick={next} className={`${primary} flex-1`}>
                    {t('fil.next')}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </>
    );
  } else if (step === 'mystery') {
    const left = MAX_TRIES - misses;
    body = (
      <>
        {mysteryImage ? (
          <Backdrop src={mysteryImage} height="64%" position="50% 50%" zoom={mysteryZoom(misses, over)} origin="52% 55%" />
        ) : (
          <div className="absolute inset-x-0 top-0 h-[64%] overflow-hidden">
            <img
              src={tmdbImage(plan.mystery.film.p, 'w500')}
              alt=""
              className="h-full w-full object-cover transition-[filter] duration-700"
              style={{ filter: over ? 'none' : `blur(${[22, 14, 8][Math.min(misses, 2)]}px)` }}
            />
            <div className="absolute inset-0 bg-[linear-gradient(to_bottom,rgba(12,12,12,0.6)_0%,rgba(12,12,12,0)_20%,rgba(12,12,12,0)_55%,#0c0c0c_100%)]" />
          </div>
        )}
        {header(
          'fil.mystery',
          !over ? (
            <span className="flex gap-[5px]" aria-label={t('fil.triesLeft', { n: String(left) })}>
              {Array.from({ length: MAX_TRIES }, (_, i) => (
                <i key={i} className="block h-[9px] w-[9px] rounded-full transition-colors" style={{ background: i < left ? LIME : 'rgba(255,255,255,0.2)' }} />
              ))}
            </span>
          ) : undefined
        )}
        <div className="absolute inset-x-6 bottom-[calc(env(safe-area-inset-bottom,0px)+28px)] flex flex-col">
          {!over ? (
            <>
              <h1 className="text-[38px] font-black leading-[0.95] tracking-[-0.06em]">{t('fil.whichFilm')}</h1>
              <div className="mt-3.5 flex flex-col border-t border-white/10">
                {clueRows.map((c, i) => (
                  <div key={i} className="flex items-baseline justify-between gap-3 border-b border-white/10 py-2.5">
                    <span className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-[#78716c]">{t('fil.clueN', { n: i + 1, what: c.k })}</span>
                    <span className="truncate text-[15px] font-extrabold" style={{ color: i < misses ? LIME : '#57534e' }}>
                      {i < misses ? c.v : t('fil.clueLocked')}
                    </span>
                  </div>
                ))}
              </div>
              <div className="mt-4 grid grid-cols-2 gap-2">
                {plan.mystery.options.map((f) => {
                  const off = wrong.includes(f.id);
                  return (
                    <button
                      key={f.id}
                      type="button"
                      disabled={off}
                      onClick={() => guessFilm(f)}
                      className="min-h-[64px] rounded-[20px] border border-white/[0.14] bg-[#161616] px-4 py-2 text-left text-[15px] font-extrabold leading-tight active:scale-[0.98] transition-transform disabled:text-[#57534e] disabled:line-through"
                    >
                      {f.t}
                    </button>
                  );
                })}
              </div>
              <p className="mt-3 text-[13px] text-[#a8a29e]">{misses === 0 ? t('fil.mysteryHint') : t('fil.triesLeft', { n: String(left) })}</p>
            </>
          ) : (
            <>
              <p className={`${RISE} text-[10px] font-extrabold uppercase tracking-[0.16em]`} style={{ color: solved ? LIME : '#fff' }}>
                {solved ? t('fil.wellDone') : t('fil.itWas')}
              </p>
              <h1 className={`${RISE} mt-2.5 text-[56px] font-black leading-[0.9] tracking-[-0.07em] [animation-delay:.06s]`}>{plan.mystery.film.t}</h1>
              <p className={`${RISE} mt-3 text-[15px] font-bold text-[#e7e5e4] [animation-delay:.12s]`}>
                {[details?.director, plan.mystery.film.y, details?.actor].filter(Boolean).join(' · ')}
              </p>
              <div className={`${RISE} mt-5 flex gap-7 [animation-delay:.18s]`}>
                <div>
                  <p className="text-[40px] font-black leading-[0.9] tracking-[-0.06em]" style={{ color: solved ? LIME : '#fff' }}>
                    {solved ? tries : '—'}
                  </p>
                  <p className="mt-1.5 text-[12px] font-bold text-[#a8a29e]">{solved ? t(tries > 1 ? 'fil.triesWord' : 'fil.firstTry') : t('fil.notFound')}</p>
                </div>
                {foundShare != null && (
                  <div>
                    <p className="text-[40px] font-black leading-[0.9] tracking-[-0.06em]">{foundShare} %</p>
                    <p className="mt-1.5 text-[12px] font-bold text-[#a8a29e]">{t('fil.membersFound')}</p>
                  </div>
                )}
              </div>
              {friendsFound.length > 0 && (
                <p className={`${RISE} mt-4 text-[13px] text-[#a8a29e] [animation-delay:.24s]`}>
                  {friendsFound.slice(0, 3).map((f) => t('fil.friendTries', { name: f.name, n: String(f.tries) })).join(', ')}
                </p>
              )}
              <button type="button" onClick={next} className={`${primary} ${RISE} mt-5 [animation-delay:.3s]`}>
                {t('fil.toRecap')}
              </button>
            </>
          )}
        </div>
      </>
    );
  } else {
    // Le récap : les cartes du jour en éventail, chacune avec son résultat.
    const cards: { img: string | null; label: string; value: string; lime?: boolean; position?: string }[] = [];
    if (first === 'bet' && bet && locked) cards.push({ img: big(bet.poster_url), label: t('fil.betTitle'), value: verdict, lime: gap < 1.5 });
    if (first === 'higher' && higherScore != null) {
      // L'affiche du film le mieux noté de la partie.
      const top = rounds.flat().reduce((a, b) => ((b.r ?? 0) > (a.r ?? 0) ? b : a), rounds[0][0]);
      cards.push({ img: tmdbImage(top.p, 'w500'), label: t('fil.solo.higherTitle'), value: `${higherScore}/${rounds.length}`, lime: higherScore >= 3 });
    }
    if (first === 'duel' && duelPick != null) {
      const keptFilm = duelPick >= 0 ? [duel.a, duel.b][duelPick] : duel.a;
      cards.push({
        img: tmdbImage(keptFilm.p, 'w500'),
        label: t('fil.solo.duelTitle'),
        value: duelPick >= 0 ? keptFilm.t : t('fil.solo.toCatchUp'),
        lime: duelPick >= 0,
      });
    }
    if (keep && (keepMode === 'sent' || keepMode === 'changed'))
      cards.push({
        img: big(keep.poster_url),
        label: t('fil.keepShort'),
        value: keepMode === 'sent' ? t('fil.keptBadge', { n: fmt(keep.rating) }) : `${fmt(keep.rating)} → ${fmt(newNote ?? keep.rating)}`,
      });
    if (over)
      cards.push({
        img: mysteryImage ?? tmdbImage(plan.mystery.film.p, 'w342'),
        label: t('fil.mystery'),
        value: solved ? t('fil.triesBadge', { n: String(tries) }) : t('fil.missedShort'),
        lime: !!solved,
        position: '56% 50%',
      });
    const center = Math.floor(cards.length / 2) - (cards.length % 2 === 0 ? 0.5 : 0);
    body = (
      <div className="flex min-h-0 flex-1 flex-col">
        {header('fil.doneLabel')}
        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-6 pb-[calc(env(safe-area-inset-bottom,0px)+28px)]">
          {cards.length > 0 && (
            <div className="relative mx-auto mt-6 h-[250px] max-w-[360px]" aria-hidden="true">
              {cards.map((c, i) => {
                const offset = i - center;
                const main = Math.abs(offset) < 0.25;
                // Les cartes de côté passent derrière : leur texte se range vers l'extérieur.
                const align = main ? 'text-left' : offset < 0 ? 'text-left pr-11' : 'text-right pl-11';
                return (
                  <div
                    key={i}
                    className="fil-fan absolute left-1/2 top-0 overflow-hidden rounded-[20px] bg-[#161616] shadow-[0_18px_40px_rgba(0,0,0,0.6)]"
                    style={{
                      width: main ? 150 : 120,
                      height: main ? 225 : 180,
                      marginLeft: (main ? -75 : -60) + offset * 112,
                      marginTop: main ? 0 : 30,
                      rotate: `${offset * 8}deg`,
                      zIndex: main ? 2 : 1,
                      animationDelay: `${i * 0.08}s`,
                    }}
                  >
                    {c.img && <img src={c.img} alt="" onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }} className="h-full w-full object-cover" style={{ objectPosition: c.position }} />}
                    <div className={`absolute inset-x-0 bottom-0 bg-[linear-gradient(to_top,rgba(0,0,0,0.85),transparent)] px-2.5 pb-2.5 pt-7 ${align}`}>
                      <p className="text-[8px] font-extrabold uppercase tracking-[0.16em] text-[#d6d3d1]">{c.label}</p>
                      <p className={`mt-1 font-black leading-tight tracking-[-0.04em] ${main ? 'text-[17px]' : 'text-[13px]'}`} style={{ color: c.lime ? LIME : '#fff' }}>
                        {c.value}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="mt-8 flex items-end gap-3">
            <p className="text-[84px] font-black leading-[0.8] tracking-[-0.075em] text-bitter-lime tabular-nums">{streak ?? '…'}</p>
            <p className="mb-0.5 whitespace-pre-line text-[18px] font-black leading-[1.05] tracking-[-0.04em]">{t(streak === 1 ? 'fil.streakDay' : 'fil.streakDays')}</p>
            <div className="ml-auto flex gap-[5px] pb-1" aria-hidden="true">
              {week.map((w, i) => (
                <span key={i} className="flex w-3.5 flex-col items-center gap-[5px] text-[9px] font-extrabold text-[#78716c]">
                  {w.label}
                  <i className="block h-[9px] w-[9px] rounded-full" style={{ background: i === week.length - 1 ? LIME : w.done ? '#fff' : 'rgba(255,255,255,0.15)' }} />
                </span>
              ))}
            </div>
          </div>

          {defenses.length > 0 ? (
            <>
              <p className={`${kicker} mt-7`}>{t('fil.friendsDefend')}</p>
              <div className="mt-2.5 flex flex-col gap-2.5">
                {defenses.slice(0, 2).map((d, i) => (
                  <div key={i} className="rounded-[24px] bg-[#161616] px-4 py-3.5">
                    <div className="flex items-center gap-2.5">
                      <Face person={d} size={26} bg="#E8D5B0" />
                      <p className="min-w-0 text-[13px] font-bold text-[#e7e5e4]">{t('fil.friendDefends', { name: d.name, n: fmt(d.rating), title: d.title })}</p>
                    </div>
                    <p className="mt-2 text-[17px] font-black leading-snug tracking-[-0.02em]">« {d.body} »</p>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <>
              <p className={`${kicker} mt-7`}>{t('fil.tomorrow')}</p>
              <p className="mt-2 text-[18px] font-extrabold leading-snug tracking-[-0.025em]">{t('fil.tomorrowLine', { decade: String(plan.tomorrowDecade), game: t(soloGameFor(plan.number + 1) === 'higher' ? 'fil.solo.higherTitle' : 'fil.solo.duelTitle') })}</p>
            </>
          )}

          {reminder !== null && (
            <div className="mt-5 flex items-center gap-3 rounded-[24px] bg-[#161616] px-4 py-3.5">
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-extrabold">{t('fil.remindTitle')}</p>
                <p className="mt-0.5 text-[12px] text-[#a8a29e]">{reminderError ?? t('fil.remindSub')}</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={reminder}
                aria-label={t('fil.remindTitle')}
                onClick={toggleReminder}
                className="relative h-8 w-[52px] shrink-0 rounded-full transition-colors"
                style={{ background: reminder ? '#3E5238' : '#3a3a3a' }}
              >
                <i className="absolute top-[3px] block h-[26px] w-[26px] rounded-full bg-white transition-[left]" style={{ left: reminder ? 23 : 3 }} />
              </button>
            </div>
          )}

          <div className="mt-5 flex gap-2.5">
            <button type="button" onClick={share} aria-label={t('fil.share')} className={`${ghost} flex items-center justify-center px-0 w-14`}>
              <Share2 size={18} />
            </button>
            <button type="button" onClick={onOpenNews} className={`${primary} flex-1`}>
              {t('fil.openNews')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return createPortal(
    <div className="fixed inset-0 z-[90] flex flex-col overflow-hidden bg-[#0c0c0c] text-white" role="dialog" aria-modal="true" aria-label={t('fil.title')}>
      <div key={step} className="relative flex min-h-0 flex-1 flex-col">
        {body}
      </div>
    </div>,
    document.body
  );
};

/** Le lendemain d'un jour AAAA-MM-JJ. */
const nextDay = (day: string): string => new Date(Date.parse(`${day}T12:00:00Z`) + 864e5).toISOString().slice(0, 10);

export default DailyFil;
