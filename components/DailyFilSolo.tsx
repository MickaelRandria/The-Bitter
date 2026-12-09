import React, { useEffect, useState } from 'react';
import { useLanguage } from '../contexts/LanguageContext';
import { haptics } from '../utils/haptics';
import { tmdbImage } from '../utils/tmdbImage';
import { Duel, HIGHER_ROUNDS, PoolFilm, higherBest } from '../utils/dailyFil';
import { SoloResults, fetchSoloResults } from '../services/dailyFil';

/**
 * Les deux jeux solo de la carte 1 : ils marchent sans pote et sans collection.
 *
 * - « Plus ou moins » : cinq manches, « le public a préféré lequel ? » (note
 *   moyenne TMDB figée dans la réserve). La trace : les films pas encore dans
 *   la collection, rangés en Vu ou À voir.
 * - « Le duel du jour » : deux films du même genre, « tu en gardes un seul ».
 *   La trace : le film gardé noté, l'autre en Vu ou À voir.
 *
 * Tirés de la réserve commune (utils/dailyFil) : le même jeu pour tout le monde
 * ce jour-là, d'où la comparaison avec les membres.
 */

/** Ce que la collection sait déjà d'un film. */
export type Owned = { kind: 'rated'; rating: number } | { kind: 'seen' } | { kind: 'want' } | null;

export interface CollectItem {
  tmdbId: number;
  kind: 'seen' | 'want';
  /** Une note donnée dans le jeu : le film passe en Vu avec elle. */
  rating?: number;
}

interface Common {
  /** L'en-tête du Fil (barres d'étapes, fermer), avec un ajout à droite. */
  header: (extra?: React.ReactNode) => React.ReactNode;
  owned: (tmdbId: number) => Owned;
  day: string;
  onCollect: (items: CollectItem[]) => void;
  onNext: () => void;
}

const LIME = '#D9FF00';
const ORANGE = '#F08A24';
const RISE = 'fil-rise';
const primary = 'h-14 w-full rounded-full bg-forest text-[16px] font-extrabold text-white active:scale-[0.98] transition-transform disabled:opacity-40';
const ghost = 'h-14 rounded-full border border-white/20 px-5 text-[15px] font-bold text-white active:scale-[0.98] transition-transform';
const kicker = 'text-[10px] font-extrabold uppercase tracking-[0.16em] text-[#a8a29e]';
const noteColor = (v: number) => (v >= 7 ? LIME : v >= 5 ? '#ffffff' : ORANGE);
const ease = 'cubic-bezier(.2,.7,.2,1)';

/** Les deux moitiés de l'écran : une affiche bord à bord de chaque côté. */
interface HalfProps {
  film: PoolFilm;
  side: 0 | 1;
  /** Largeur en pourcentage de l'écran (50, ou 100 / 0 quand un film prend tout). */
  width: number;
  /** Hauteur de l'affiche : elle laisse la place au texte du bas. */
  height: string;
  dim: boolean;
  disabled: boolean;
  onPick?: () => void;
  label: string;
  children?: React.ReactNode;
}

const Half: React.FC<HalfProps> = ({ film, side, width, height, dim, disabled, onPick, label, children }) => {
  const full = width >= 100;
  const left = full ? '0%' : side === 0 ? '0%' : width === 0 ? '100%' : 'calc(50% + 1px)';
  return (
    <button
      type="button"
      onClick={onPick}
      disabled={disabled}
      aria-label={label}
      className="absolute top-0 overflow-hidden bg-[#161616] p-0 text-left text-white disabled:cursor-default"
      style={{
        left,
        width: full ? '100%' : width === 0 ? '0%' : 'calc(50% - 1px)',
        height,
        transition: `left .55s ${ease}, width .55s ${ease}, height .55s ${ease}`,
      }}
    >
      <img
        src={tmdbImage(film.p, 'w780')}
        alt=""
        onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }}
        className="absolute inset-0 h-full w-full object-cover"
        style={{ objectPosition: 'center 22%', filter: dim ? 'grayscale(1) brightness(.35)' : 'none', transition: 'filter .5s ease' }}
      />
      <span className="absolute inset-0 bg-[linear-gradient(to_bottom,rgba(12,12,12,0)_50%,rgba(12,12,12,0.9)_82%,#0c0c0c_100%)]" />
      {/* Sous l'en-tête du Fil : le texte imprimé en haut des affiches ne doit pas s'y mêler. */}
      <span className="absolute inset-x-0 top-0 h-[170px] bg-[linear-gradient(to_bottom,#0c0c0c_0%,rgba(12,12,12,0.85)_45%,rgba(12,12,12,0)_100%)]" />
      {children}
    </button>
  );
};

/** Le titre et l'année en bas d'une moitié, avec ce que la révélation y ajoute. */
const HalfCaption: React.FC<{ film: PoolFilm; mine?: boolean; mineColor?: string; mineLabel: string; value?: React.ReactNode; faded?: boolean }> = ({
  film,
  mine,
  mineColor = LIME,
  mineLabel,
  value,
  faded,
}) => (
  <span className="absolute bottom-7 left-4 right-3 flex flex-col items-start">
    {mine && (
      <span className={`${RISE} rounded-full px-2.5 py-1 text-[9px] font-black uppercase tracking-[0.14em] text-[#111]`} style={{ background: mineColor }}>
        {mineLabel}
      </span>
    )}
    {value}
    <span className="mt-3 text-[19px] font-black leading-[1.05] tracking-[-0.04em]" style={{ opacity: faded ? 0.55 : 1 }}>
      {film.t}
    </span>
    <span className="mt-1 text-[12px] font-bold text-[#a8a29e]">{film.y}</span>
  </span>
);

/** Un choix « Vu / À voir » : deux boutons qui s'allument. */
const Toggle: React.FC<{ on: boolean; onClick: () => void; children: React.ReactNode; grow?: boolean }> = ({ on, onClick, children, grow }) => (
  <button
    type="button"
    onClick={onClick}
    aria-pressed={on}
    className={`h-11 shrink-0 rounded-full border px-4 text-[13px] font-extrabold transition-colors ${grow ? 'flex-1 px-2' : ''}`}
    style={on ? { background: '#fff', color: '#111', borderColor: '#fff' } : { background: 'rgba(12,12,12,0.6)', color: '#fff', borderColor: 'rgba(255,255,255,0.18)' }}
  >
    {children}
  </button>
);

const useFmt = () => {
  const { language } = useLanguage();
  return (n: number) => {
    const s = (Math.round(n * 10) / 10).toFixed(1);
    return language === 'fr' ? s.replace('.', ',') : s;
  };
};

/* ——— Plus ou moins ——— */

export const HigherGame: React.FC<Common & { rounds: [PoolFilm, PoolFilm][]; savedScore: number | null; onSave: (score: number) => Promise<unknown> }> = ({
  header,
  owned,
  day,
  onCollect,
  onNext,
  rounds,
  savedScore,
  onSave,
}) => {
  const { t, language } = useLanguage();
  const fmt = useFmt();
  const [answers, setAnswers] = useState<boolean[]>([]);
  const [choices, setChoices] = useState<PoolFilm[]>([]);
  const [picked, setPicked] = useState<0 | 1 | null>(null);
  const finished = savedScore != null || answers.length >= rounds.length;
  const score = savedScore ?? answers.filter(Boolean).length;
  const round = Math.min(answers.length, rounds.length - 1);
  const pair = rounds[round];
  const best = higherBest(pair);
  const right = picked === best;
  const gap = Math.round(Math.abs((pair[0].r ?? 0) - (pair[1].r ?? 0)) * 10) / 10;
  const plural = language === 'fr' ? gap >= 2 : gap !== 1;
  const results = picked != null ? [...answers, right] : answers;

  // La moyenne des membres : une fois sa propre partie enregistrée.
  const [members, setMembers] = useState<SoloResults['higher'] | null>(null);
  const loadMembers = () => void fetchSoloResults(day).then((r) => setMembers(r?.higher ?? null));
  useEffect(() => {
    if (savedScore != null) loadMembers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Les films du jeu absents de la collection : la trace de la partie.
  const unknown = rounds.flat().filter((f, i, all) => all.findIndex((x) => x.id === f.id) === i && !owned(f.id)).slice(0, 4);
  const [marks, setMarks] = useState<Record<number, 'seen' | 'want'>>({});
  const mark = (id: number, kind: 'seen' | 'want') => {
    haptics.soft();
    setMarks((m) => {
      const next = { ...m };
      if (next[id] === kind) delete next[id];
      else next[id] = kind;
      return next;
    });
  };
  const nSeen = Object.values(marks).filter((k) => k === 'seen').length;
  const nWant = Object.values(marks).filter((k) => k === 'want').length;
  const trace = [nSeen ? t(nSeen > 1 ? 'fil.solo.addedSeenN' : 'fil.solo.addedSeen1', { n: nSeen }) : '', nWant ? t('fil.solo.addedWant', { n: nWant }) : '']
    .filter(Boolean)
    .join(' · ');

  const pick = (i: 0 | 1) => {
    if (picked != null || finished) return;
    if (i === best) haptics.success();
    else haptics.error();
    setPicked(i);
  };
  const nextRound = () => {
    if (picked == null) return;
    haptics.soft();
    const all = [...answers, right];
    setAnswers(all);
    setChoices((c) => [...c, pair[picked]]);
    setPicked(null);
    if (all.length >= rounds.length) void onSave(all.filter(Boolean).length).then(loadMembers);
  };
  const leave = () => {
    const items = Object.entries(marks).map(([id, kind]) => ({ tmdbId: Number(id), kind }));
    if (items.length) onCollect(items);
    onNext();
  };

  if (finished) {
    const membersAvg = members && members.players >= 3 && members.avg != null ? members.avg : null;
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        {header()}
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-6 pb-[calc(env(safe-area-inset-bottom,0px)+28px)] pt-6">
          <div className={`${RISE} flex items-end justify-between gap-4`}>
            <p className="text-[136px] font-black leading-[0.78] tracking-[-0.085em] text-bitter-lime">
              {score}
              <span className="text-[56px] tracking-[-0.05em] text-[#44403c]">/{HIGHER_ROUNDS}</span>
            </p>
            {membersAvg != null && (
              <p className="mb-1 text-right text-[13px] font-bold leading-snug text-[#a8a29e]">
                {t('fil.solo.membersLine1')}
                <br />
                <span className="text-[24px] font-black tracking-[-0.04em] text-white">{fmt(membersAvg)}</span> {t('fil.solo.membersLine2')}
              </p>
            )}
          </div>

          {choices.length === rounds.length && (
            <div className={`${RISE} mt-6 grid grid-cols-5 gap-1.5 [animation-delay:.08s]`} aria-label={t('fil.solo.yourPicks')}>
              {choices.map((f, i) => (
                <div key={f.id} className="flex flex-col gap-1.5">
                  <img src={tmdbImage(f.p, 'w185')} alt={f.t} className="aspect-[2/3] w-full rounded-[10px] object-cover" style={{ opacity: answers[i] ? 1 : 0.5 }} />
                  <span className="h-[3px] rounded-full" style={{ background: answers[i] ? LIME : ORANGE }} />
                </div>
              ))}
            </div>
          )}

          {unknown.length > 0 && savedScore == null && (
            <>
              <p className={`${kicker} ${RISE} mt-7 [animation-delay:.14s]`}>{t('fil.solo.notInCollection')}</p>
              <div className={`${RISE} mt-1 flex flex-col [animation-delay:.18s]`}>
                {unknown.map((f) => (
                  <div key={f.id} className="flex h-[58px] items-center gap-2 border-b border-white/[0.08]">
                    <p className="min-w-0 flex-1 truncate text-[15px] font-extrabold tracking-[-0.02em]">{f.t}</p>
                    <Toggle on={marks[f.id] === 'seen'} onClick={() => mark(f.id, 'seen')}>
                      {t('fil.solo.seen')}
                    </Toggle>
                    <Toggle on={marks[f.id] === 'want'} onClick={() => mark(f.id, 'want')}>
                      {t('fil.solo.want')}
                    </Toggle>
                  </div>
                ))}
              </div>
              <p className="mt-3 text-[12px]" style={{ color: trace ? LIME : '#a8a29e' }}>
                {trace || t('fil.solo.sortHint')}
              </p>
            </>
          )}

          <div className="mt-auto shrink-0 pt-6">
            <button type="button" onClick={leave} className={primary}>
              {t('fil.next')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      {pair.map((f, i) => (
        <Half
          key={`${round}-${f.id}`}
          film={f}
          side={i as 0 | 1}
          width={50}
          height="76%"
          dim={picked != null && i !== best}
          disabled={picked != null}
          onPick={() => pick(i as 0 | 1)}
          label={f.t}
        >
          <HalfCaption
            film={f}
            mine={picked === i}
            mineColor={right ? LIME : ORANGE}
            mineLabel={t('fil.solo.yourPick')}
            faded={picked != null && i !== best}
            value={
              picked != null ? (
                <span className={`${RISE} mt-2 text-[84px] font-black leading-[0.82] tracking-[-0.08em] [animation-delay:.08s]`} style={{ color: i === best ? LIME : 'rgba(255,255,255,0.55)' }}>
                  {fmt(f.r ?? 0)}
                </span>
              ) : null
            }
          />
        </Half>
      ))}
      {header(
        <span className="flex gap-[5px]" aria-label={t('fil.solo.roundsScore', { n: results.filter(Boolean).length, total: rounds.length })}>
          {rounds.map((_, i) => (
            <i key={i} className="block h-[9px] w-[9px] rounded-full transition-colors" style={{ background: i < results.length ? (results[i] ? LIME : ORANGE) : 'rgba(255,255,255,0.22)' }} />
          ))}
        </span>
      )}
      <div className="absolute inset-x-6 bottom-[calc(env(safe-area-inset-bottom,0px)+28px)] z-10">
        {picked == null ? (
          <>
            <p className={kicker}>{t('fil.solo.round', { n: round + 1, total: rounds.length })}</p>
            <h1 className="mt-2.5 text-[38px] font-black leading-[0.94] tracking-[-0.06em]">{t('fil.solo.higherQuestion')}</h1>
            <p className="mt-3 text-[13px] text-[#a8a29e]">{t('fil.solo.tapPoster')}</p>
          </>
        ) : (
          <>
            <p className={`${RISE} text-[38px] font-black leading-[0.94] tracking-[-0.06em]`} style={{ color: right ? LIME : ORANGE }}>
              {right ? t(gap <= 0.2 ? 'fil.solo.rightClose' : 'fil.solo.right') : t('fil.solo.wrong')}
            </p>
            <p className={`${RISE} mt-2.5 text-[14px] font-semibold text-[#d6d3d1] [animation-delay:.06s]`}>
              {right ? t(plural ? 'fil.solo.gapRightN' : 'fil.solo.gapRight', { n: fmt(gap) }) : t(plural ? 'fil.solo.gapWrongN' : 'fil.solo.gapWrong', { title: pair[best].t, n: fmt(gap) })}
            </p>
            <button type="button" onClick={nextRound} className={`${primary} ${RISE} mt-[18px] [animation-delay:.12s]`}>
              {answers.length + 1 >= rounds.length ? t('fil.solo.seeScore') : t('fil.solo.nextRound')}
            </button>
          </>
        )}
      </div>
    </>
  );
};

/* ——— Le duel du jour ——— */

export const DuelGame: React.FC<Common & { duel: Duel; savedPick: number | null; onSave: (pick: number) => Promise<unknown> }> = ({
  header,
  owned,
  day,
  onCollect,
  onNext,
  duel,
  savedPick,
  onSave,
}) => {
  const { t } = useLanguage();
  const films: [PoolFilm, PoolFilm] = [duel.a, duel.b];
  const [step, setStep] = useState<'pick' | 'rate' | 'done'>(savedPick != null ? 'done' : 'pick');
  const [kept, setKept] = useState<number | null>(savedPick);
  const [note, setNote] = useState<number | null>(null);
  const [other, setOther] = useState<'seen' | 'want' | 'no' | null>(null);
  const [lines, setLines] = useState<{ what: string; where: string }[]>([]);

  // Les choix des membres : une fois le sien enregistré.
  const [results, setResults] = useState<SoloResults['duel'] | null>(null);
  const loadResults = () => void fetchSoloResults(day).then((r) => setResults(r?.duel ?? null));
  useEffect(() => {
    if (savedPick != null) loadResults();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const k = kept === 0 || kept === 1 ? films[kept] : null;
  const o = kept === 0 || kept === 1 ? films[1 - kept] : null;
  const keptOwned = k ? owned(k.id) : null;
  const otherOwned = o ? owned(o.id) : null;
  const keptRated = keptOwned?.kind === 'rated' ? keptOwned.rating : null;

  const pick = (i: 0 | 1) => {
    if (step !== 'pick') return;
    haptics.medium();
    setKept(i);
    setNote(null);
    setOther(null);
    setStep('rate');
  };
  const none = () => {
    haptics.soft();
    const items = films.filter((f) => !owned(f.id)).map((f) => ({ tmdbId: f.id, kind: 'want' as const }));
    if (items.length) onCollect(items);
    setLines(films.map((f) => ({ what: f.t, where: owned(f.id) ? t('fil.solo.alreadyThere') : t('fil.solo.want') })));
    setKept(-1);
    void onSave(-1).then(loadResults);
    setStep('done');
  };
  const validate = () => {
    if (!k || !o || (keptRated == null && note == null)) return;
    haptics.success();
    const items: CollectItem[] = [];
    const out: { what: string; where: string }[] = [];
    if (keptRated == null && note != null) {
      items.push({ tmdbId: k.id, kind: 'seen', rating: note });
      out.push({ what: k.t, where: t('fil.solo.seenWith', { n: note }) });
    }
    if (!otherOwned && other === 'seen') {
      items.push({ tmdbId: o.id, kind: 'seen' });
      out.push({ what: o.t, where: t('fil.solo.seenToRate') });
    }
    if (!otherOwned && other === 'want') {
      items.push({ tmdbId: o.id, kind: 'want' });
      out.push({ what: o.t, where: t('fil.solo.want') });
    }
    if (items.length) onCollect(items);
    setLines(out);
    void onSave(kept!).then(loadResults);
    setStep('done');
  };

  // Les pourcentages se lisent entre ceux qui ont gardé un film : les deux font 100.
  const players = results ? results.a + results.b : 0;
  const share = (i: 0 | 1) => (players >= 3 ? Math.round(((i === 0 ? results!.a : results!.b) / players) * 100) : null);
  const majority: 0 | 1 | null = players >= 3 ? (results!.a >= results!.b ? 0 : 1) : null;
  const verdict =
    kept === -1
      ? t('fil.solo.duelNone')
      : players < 3 || kept == null
        ? t('fil.solo.duelEarly')
        : kept === majority
          ? t('fil.solo.duelWithMost', { n: share(kept as 0 | 1)! })
          : t('fil.solo.duelWithFew', { n: share(kept as 0 | 1)! });
  const genreLabel = duel.genre != null ? t(`fil.genre.${duel.genre}`) : null;

  const width = (i: 0 | 1) => (step === 'rate' ? (kept === i ? 100 : 0) : 50);
  const height = step === 'pick' ? '71%' : step === 'rate' ? '62%' : '63%';

  return (
    <>
      {films.map((f, i) => (
        <Half
          key={f.id}
          film={f}
          side={i as 0 | 1}
          width={width(i as 0 | 1)}
          height={height}
          dim={step === 'done' && (kept === 0 || kept === 1) && kept !== i}
          disabled={step !== 'pick'}
          onPick={() => pick(i as 0 | 1)}
          label={t('fil.solo.keepThis', { title: f.t })}
        >
          {step !== 'rate' && (
            <HalfCaption
              film={f}
              mine={step === 'done' && kept === i}
              mineLabel={t('fil.solo.yourPick')}
              value={
                step === 'done' && share(i as 0 | 1) != null ? (
                  <span className={`${RISE} mt-2 text-[84px] font-black leading-[0.82] tracking-[-0.08em] [animation-delay:.08s]`} style={{ color: i === majority ? LIME : 'rgba(255,255,255,0.6)' }}>
                    {share(i as 0 | 1)}
                    <span className="text-[34px] tracking-[-0.03em]">%</span>
                  </span>
                ) : null
              }
            />
          )}
        </Half>
      ))}
      {header()}
      <div className="absolute inset-x-6 bottom-[calc(env(safe-area-inset-bottom,0px)+28px)] z-10">
        {step === 'pick' && (
          <>
            <p className={kicker}>{genreLabel ? t('fil.solo.duelKicker', { genre: genreLabel }) : t('fil.solo.duelKickerPlain')}</p>
            <h1 className="mt-2.5 text-[38px] font-black leading-[0.94] tracking-[-0.06em]">{t('fil.solo.duelQuestion')}</h1>
            <button type="button" onClick={none} className={`${ghost} mt-[18px] h-[52px] w-full`}>
              {t('fil.solo.duelNoneButton')}
            </button>
          </>
        )}

        {step === 'rate' && k && o && (
          <>
            <p className={`${RISE} text-[10px] font-extrabold uppercase tracking-[0.16em] text-bitter-lime`}>{t('fil.solo.youKeep')}</p>
            <h1 className={`${RISE} mt-2 text-[46px] font-black leading-[0.92] tracking-[-0.065em] [animation-delay:.04s]`}>{k.t}</h1>
            <div className={`${RISE} mt-5 flex items-baseline justify-between [animation-delay:.08s]`}>
              <p className={kicker}>{t('fil.solo.yourRating')}</p>
              <p className="text-[28px] font-black leading-none tracking-[-0.05em]" style={{ color: keptRated != null ? noteColor(keptRated) : note != null ? noteColor(note) : '#57534e' }}>
                {keptRated != null ? `${keptRated}/10` : note != null ? `${note}/10` : '–'}
              </p>
            </div>
            {keptRated == null ? (
              <div className={`${RISE} mt-2.5 grid grid-cols-10 gap-1 [animation-delay:.1s]`}>
                {Array.from({ length: 10 }, (_, i) => i + 1).map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => { haptics.soft(); setNote(v); }}
                    aria-label={t('fil.solo.rateN', { n: v })}
                    aria-pressed={note === v}
                    className="h-[46px] rounded-xl border p-0 text-[15px] font-black transition-colors"
                    style={note === v ? { background: noteColor(v), borderColor: noteColor(v), color: '#111' } : { background: 'rgba(12,12,12,0.6)', borderColor: 'rgba(255,255,255,0.18)', color: '#fff' }}
                  >
                    {v}
                  </button>
                ))}
              </div>
            ) : (
              <p className="mt-2 text-[13px] text-[#a8a29e]">{t('fil.solo.alreadyRated')}</p>
            )}
            {!otherOwned && (
              <>
                <div className={`${RISE} mt-4 flex items-center gap-3 border-t border-white/10 pt-3.5 [animation-delay:.14s]`}>
                  <img src={tmdbImage(o.p, 'w92')} alt="" className="h-[51px] w-[34px] shrink-0 rounded-[7px] object-cover" />
                  <p className="min-w-0 flex-1 text-[14px] font-extrabold leading-tight">{t('fil.solo.andOther', { title: o.t })}</p>
                </div>
                <div className={`${RISE} mt-2.5 flex gap-2 [animation-delay:.16s]`}>
                  {(['seen', 'want', 'no'] as const).map((key) => (
                    <Toggle key={key} grow on={other === key} onClick={() => { haptics.soft(); setOther(other === key ? null : key); }}>
                      {t(key === 'seen' ? 'fil.solo.seenToo' : key === 'want' ? 'fil.solo.want' : 'fil.solo.notForMe')}
                    </Toggle>
                  ))}
                </div>
              </>
            )}
            <button type="button" onClick={validate} disabled={keptRated == null && note == null} className={`${primary} mt-4`}>
              {t('fil.solo.validate')}
            </button>
          </>
        )}

        {step === 'done' && (
          <>
            <p className={`${RISE} text-[38px] font-black leading-[0.94] tracking-[-0.06em]`} style={{ color: kept === -1 || kept === majority ? LIME : '#fff' }}>
              {verdict}
            </p>
            {lines.length > 0 && (
              <div className={`${RISE} mt-4 [animation-delay:.08s]`}>
                {lines.map((l, i) => (
                  <p key={i} className="flex justify-between gap-3 border-t border-white/10 py-2.5 text-[14px] font-bold text-[#e7e5e4]">
                    <span className="min-w-0 truncate">{l.what}</span>
                    <span className="shrink-0 font-black text-bitter-lime">{l.where}</span>
                  </p>
                ))}
              </div>
            )}
            <button type="button" onClick={onNext} className={`${primary} ${RISE} mt-3.5 [animation-delay:.14s]`}>
              {t('fil.next')}
            </button>
          </>
        )}
      </div>
    </>
  );
};
